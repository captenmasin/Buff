<?php

namespace App\Services;

use App\Models\MealEntry;
use Illuminate\Support\Collection;

class RecentFoodService
{
    /** @return array<int, array<string, mixed>> */
    public function entries(?string $search = null): array
    {
        return MealEntry::query()
            ->with('foodProduct')
            ->whereIn('source_type', [MealEntry::SOURCE_CUSTOM, MealEntry::SOURCE_BARCODE, MealEntry::SOURCE_RECIPE])
            ->when($search !== null, fn ($query) => $query->where('name', 'like', "%{$search}%"))
            ->latest()
            ->limit(200)
            ->get()
            ->unique(fn (MealEntry $entry): string => implode('|', [
                $entry->source_type,
                (string) $entry->food_product_id,
                mb_strtolower($entry->name),
                (string) $entry->recipe_id,
            ]))
            ->take($search !== null ? 8 : 12)
            ->map(fn (MealEntry $entry): array => $this->payload($entry))
            ->values()
            ->all();
    }

    /** @return array<int, array<string, mixed>> */
    public function meals(string $beforeDate): array
    {
        $groups = MealEntry::query()
            ->select('date', 'meal_type')
            ->where('date', '<', $beforeDate)
            ->distinct()
            ->orderByDesc('date')
            ->orderBy('meal_type')
            ->limit(6)
            ->get();

        if ($groups->isEmpty()) {
            return [];
        }

        return MealEntry::query()
            ->with('foodProduct')
            ->where(function ($query) use ($groups): void {
                foreach ($groups as $group) {
                    $query->orWhere(fn ($meal) => $meal->where('date', $group->date)->where('meal_type', $group->meal_type));
                }
            })
            ->orderByDesc('date')
            ->orderBy('created_at')
            ->get()
            ->groupBy(fn (MealEntry $entry): string => $entry->date->toDateString().'|'.$entry->meal_type)
            ->map(fn (Collection $entries, string $key): array => [
                'id' => $key,
                'date' => $entries->first()->date->toDateString(),
                'meal_type' => $entries->first()->meal_type,
                'name' => ucfirst($entries->first()->meal_type),
                'calories' => $entries->sum('calories'),
                'entries' => $entries->map(fn (MealEntry $entry): array => $this->payload($entry))->all(),
            ])
            ->values()
            ->all();
    }

    /** @return array<string, mixed> */
    public function payload(MealEntry $entry): array
    {
        return [
            'type' => 'previous_meal',
            'id' => $entry->id,
            'source_type' => $entry->source_type,
            'name' => $entry->name,
            'date' => $entry->date->toDateString(),
            'meal_type' => $entry->meal_type,
            'brand' => $entry->foodProduct?->brand ?: 'Previous item',
            'image_url' => $entry->foodProduct?->image_url,
            'portion_quantity' => $entry->portion_quantity !== null ? (float) $entry->portion_quantity : null,
            'portion_unit' => $entry->portion_unit,
            'calories' => $entry->calories,
            'protein_g' => (float) $entry->protein_g,
            'carbs_g' => (float) $entry->carbs_g,
            'fat_g' => (float) $entry->fat_g,
            'last_used_at' => $entry->created_at?->toDateTimeString(),
        ];
    }
}
