<?php

namespace App\Services;

use App\Models\CustomFood;
use App\Models\MealEntry;
use App\Models\Recipe;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

class RecipeToCustomFoodConverter
{
    /** @return array{foods: int, meals: int} */
    public function convert(): array
    {
        return DB::transaction(function (): array {
            $foods = 0;
            $meals = 0;

            Recipe::query()->chunkById(100, function (Collection $recipes) use (&$foods): void {
                $existingFoods = CustomFood::query()->whereKey($recipes->modelKeys())->get()->keyBy('id');
                foreach ($recipes as $recipe) {
                    $totals = $recipe->totals();
                    $servings = max(0.1, (float) $recipe->servings);
                    $food = $existingFoods->get($recipe->id) ?? new CustomFood(['id' => $recipe->id]);
                    $food->forceFill([
                        'name' => $recipe->name,
                        ...$this->physicalPortion($recipe),
                        'calories' => (int) round($totals['calories'] / $servings),
                        'protein_g' => round($totals['protein_g'] / $servings, 2),
                        'carbs_g' => round($totals['carbs_g'] / $servings, 2),
                        'fat_g' => round($totals['fat_g'] / $servings, 2),
                        'created_at' => $recipe->created_at,
                        'updated_at' => $recipe->updated_at,
                    ]);

                    if (! $food->exists || $food->isDirty()) {
                        $food->save();
                        $foods++;
                    }
                }
            });

            MealEntry::query()->with('recipe')->where('source_type', MealEntry::SOURCE_RECIPE)
                ->chunkById(100, function (Collection $entries) use (&$meals): void {
                    foreach ($entries as $entry) {
                        $portion = $entry->recipe ? $this->physicalPortion($entry->recipe) : null;
                        $knownAmount = $portion !== null && $portion['portion_quantity'] !== null && $entry->portion_quantity !== null;
                        $entry->forceFill([
                            'source_type' => MealEntry::SOURCE_CUSTOM,
                            'recipe_id' => null,
                            'portion_quantity' => $knownAmount ? round($portion['portion_quantity'] * (float) $entry->portion_quantity, 2) : $entry->portion_quantity,
                            'portion_unit' => $knownAmount ? $portion['portion_unit'] : $entry->portion_unit,
                        ])->save();
                        $meals++;
                    }
                });

            return ['foods' => $foods, 'meals' => $meals];
        });
    }

    /** @return array{portion_quantity: float|null, portion_unit: string|null} */
    private function physicalPortion(Recipe $recipe): array
    {
        $unknown = ['portion_quantity' => null, 'portion_unit' => null];
        $unit = null;
        $quantity = 0;

        foreach ($recipe->items ?? [] as $item) {
            $itemUnit = $item['portion_unit'] ?? null;
            $amount = $item['portion_quantity'] ?? null;
            if (! in_array($itemUnit, ['g', 'ml'], true) || ($unit !== null && $unit !== $itemUnit)
                || ! is_numeric($amount) || ! is_finite((float) $amount) || (float) $amount <= 0) {
                return $unknown;
            }
            $unit = $itemUnit;
            $quantity += (float) $amount;
        }

        $quantity = round($quantity / max(0.1, (float) $recipe->servings), 2);

        return $quantity > 0 && $unit !== null ? ['portion_quantity' => $quantity, 'portion_unit' => $unit] : $unknown;
    }
}
