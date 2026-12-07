<?php

namespace App\Services;

use App\Models\MealEntry;
use Carbon\CarbonInterface;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class MealRoutineService
{
    public function __construct(private RecentFoodService $foods) {}

    /** @return list<array{id: string, meal_type: string, name: string, reason: string, calories: int, protein_g: float, entries: list<array<string, mixed>>}> */
    public function forDate(CarbonInterface $date): array
    {
        if (! $date->isSameDay(today())) {
            return [];
        }

        $loggedMeals = MealEntry::query()->whereDate('date', $date)->pluck('meal_type')->all();
        $history = MealEntry::query()
            ->where('date', '>=', $date->copy()->subWeeks(8)->toDateString())
            ->where('date', '<', $date->toDateString())
            ->whereNotIn('meal_type', $loggedMeals)
            ->orderByDesc('date')->orderBy('created_at')->orderBy('id')
            ->get()
            ->filter(fn (MealEntry $entry): bool => $entry->date->isoWeekday() === $date->isoWeekday())
            ->groupBy(fn (MealEntry $entry): string => $entry->date->toDateString().'|'.$entry->meal_type);

        $meals = $history->map(fn (Collection $entries): array => [
            'key' => $this->key($entries),
            'type' => $entries->first()->meal_type,
            'date' => $entries->first()->date,
            'entries' => $entries,
        ])->groupBy('type');

        $candidates = $meals->map(function (Collection $meals) use ($date): ?array {
            $latest = $meals->first();
            $matches = $meals->where('key', $latest['key'])->count();

            if ($matches < 3 || $matches / $meals->count() < 0.6
                || $latest['date']->lt($date->copy()->subWeeks(3))
                || $latest['entries']->count() > 50) {
                return null;
            }

            return [...$latest, 'matches' => $matches, 'frequency' => $matches / $meals->count(), 'order' => array_search($latest['type'], MealEntry::MEAL_TYPES, true)];
        })->filter();

        if ($candidates->isEmpty()) {
            return [];
        }

        $dismissed = DB::table('meal_routine_dismissals')
            ->whereIn('routine_key', $candidates->pluck('key'))
            ->where(fn (Builder $query): Builder => $query->whereNull('dismissed_on')->orWhere('dismissed_on', $date->toDateString()))
            ->pluck('routine_key')->all();

        return $candidates->reject(fn (array $meal): bool => in_array($meal['key'], $dismissed, true))
            ->sortBy([['frequency', 'desc'], ['matches', 'desc'], ['order', 'asc']])
            ->take(2)
            ->sortBy(fn (array $meal): int => array_search($meal['type'], MealEntry::MEAL_TYPES, true))
            ->map(function (array $meal) use ($date): array {
                $entries = $meal['entries'];
                $entries->load('foodProduct');
                $names = $entries->pluck('name');
                $name = $names->take(2)->implode(' + ');

                return [
                    'id' => $meal['key'],
                    'meal_type' => $meal['type'],
                    'name' => $name.($names->count() > 2 ? ' + '.($names->count() - 2).' more' : ''),
                    'reason' => 'Logged on '.$meal['matches'].' '.$date->englishDayOfWeek.'s',
                    'calories' => (int) $entries->sum('calories'),
                    'protein_g' => round((float) $entries->sum('protein_g'), 2),
                    'entries' => $entries->map(fn (MealEntry $entry): array => $this->foods->payload($entry))->all(),
                ];
            })->values()->all();
    }

    /** @param Collection<int, MealEntry> $entries */
    private function key(Collection $entries): string
    {
        $foods = $entries->map(fn (MealEntry $entry): string => json_encode([
            $entry->source_type,
            $entry->food_product_id ?? $entry->recipe_id ?? Str::lower(Str::squish($entry->name)),
        ], JSON_THROW_ON_ERROR))->sort()->values()->all();

        return hash('sha256', json_encode([$entries->first()->meal_type, $foods], JSON_THROW_ON_ERROR));
    }
}
