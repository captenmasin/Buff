<?php

namespace App\Services;

use App\Models\AppPreference;
use App\Models\DailyGoal;
use App\Models\MealEntry;
use App\Models\WorkoutEntry;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

class DailySummaryService
{
    public function __construct(private NutritionCalculator $calculator) {}

    /** @return array{date: string, consumed: int, goal: int}|null */
    public function calorieProgressForDate(CarbonInterface $date): ?array
    {
        $goal = DailyGoal::query()->latest('updated_at')->first();

        if ($goal === null) {
            return null;
        }

        $burned = (int) WorkoutEntry::query()->whereDate('date', $date->toDateString())->sum('calories_burned');

        return [
            'date' => $date->toDateString(),
            'consumed' => (int) MealEntry::query()->whereDate('date', $date->toDateString())->sum('calories'),
            'goal' => $goal->calories + $this->calculator->eatenBackCalories($burned, AppPreference::current()->eatBack()),
        ];
    }

    public function forDate(CarbonInterface $date): array
    {
        $goal = DailyGoal::query()
            ->latest('updated_at')
            ->first();

        $entries = MealEntry::query()
            ->with('foodProduct')
            ->whereDate('date', $date->toDateString())
            ->oldest()
            ->get();

        $workouts = WorkoutEntry::query()
            ->whereDate('date', $date->toDateString())
            ->oldest('logged_at')
            ->get();

        $totals = $this->totals($entries);

        $calorieGoal = $goal?->calories ?? 0;
        $burned = (int) $workouts->sum('calories_burned');
        $eatBack = AppPreference::current()->eatBack();
        $effectiveGoal = $goal ? $this->calculator->effectiveDailyGoal($goal, $burned, $eatBack) : null;
        $eatenBack = $this->calculator->eatenBackCalories($burned, $eatBack);

        return [
            'date' => $date->toDateString(),
            'goal' => $effectiveGoal,
            'log' => [
                'burned_calories' => $burned,
            ],
            'totals' => [
                ...$totals,
                'calories_remaining' => $calorieGoal + $eatenBack - $totals['calories'],
                'protein_remaining' => $effectiveGoal ? round($effectiveGoal['protein_g'] - $totals['protein_g'], 2) : 0,
                'carbs_remaining' => $effectiveGoal ? round($effectiveGoal['carbs_g'] - $totals['carbs_g'], 2) : 0,
                'fat_remaining' => $effectiveGoal ? round($effectiveGoal['fat_g'] - $totals['fat_g'], 2) : 0,
            ],
            'entries' => $entries
                ->groupBy('meal_type')
                ->map(fn (Collection $items): array => $items->map(fn (MealEntry $entry): array => [
                    'id' => $entry->id,
                    'name' => $entry->name,
                    'source_type' => $entry->source_type,
                    'portion_quantity' => $entry->portion_quantity !== null ? (float) $entry->portion_quantity : null,
                    'portion_unit' => $entry->portion_unit,
                    'brand' => $entry->foodProduct?->brand,
                    'image_url' => $entry->foodProduct?->image_url,
                    'serving_label' => $entry->foodProduct?->serving_label,
                    'calories' => $entry->calories,
                    'protein_g' => (float) $entry->protein_g,
                    'carbs_g' => (float) $entry->carbs_g,
                    'fat_g' => (float) $entry->fat_g,
                ])->all())
                ->all(),
            'workouts' => $workouts
                ->map(fn (WorkoutEntry $workout): array => [
                    'id' => $workout->id,
                    'title' => $workout->title,
                    'calories_burned' => $workout->calories_burned,
                    'logged_time' => $workout->logged_at?->format('H:i'),
                    'duration_seconds' => $workout->duration_seconds,
                    'workout_type' => $workout->workout_type,
                    'effort' => $workout->effort,
                    'notes' => $workout->notes,
                    'source_type' => $workout->source_type,
                    'external_source' => $workout->external_source,
                ])
                ->all(),
            'streak' => $this->currentStreak(),
        ];
    }

    private function currentStreak(): int
    {
        $expectedDate = today();
        $streak = 0;

        $loggedDays = MealEntry::query()
            ->select('date')
            ->whereDate('date', '<=', $expectedDate->toDateString())
            ->groupBy('date')
            ->havingRaw('sum(calories) > 0')
            ->latest('date')
            ->cursor();

        foreach ($loggedDays as $loggedDay) {
            if ($streak === 0 && ! $loggedDay->date->isToday()) {
                $expectedDate->subDay();
            }

            if (! $loggedDay->date->isSameDay($expectedDate)) {
                break;
            }

            $streak++;
            $expectedDate->subDay();
        }

        return $streak;
    }

    private function totals(Collection $entries): array
    {
        return [
            'calories' => (int) $entries->sum('calories'),
            'protein_g' => round((float) $entries->sum('protein_g'), 2),
            'carbs_g' => round((float) $entries->sum('carbs_g'), 2),
            'fat_g' => round((float) $entries->sum('fat_g'), 2),
        ];
    }
}
