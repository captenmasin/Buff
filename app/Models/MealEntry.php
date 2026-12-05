<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MealEntry extends SyncedModel
{
    public const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snacks'];

    public const SOURCE_CUSTOM = 'custom';

    public const SOURCE_BARCODE = 'barcode';

    public const SOURCE_RECIPE = 'recipe';

    protected $fillable = [
        'date',
        'meal_type',
        'source_type',
        'food_product_id',
        'recipe_id',
        'name',
        'portion_quantity',
        'portion_unit',
        'calories',
        'protein_g',
        'carbs_g',
        'fat_g',
    ];

    protected function name(): Attribute
    {
        return Attribute::make(
            get: fn (string $value, array $attributes): string => ($attributes['source_type'] ?? null) === self::SOURCE_BARCODE
                ? html_entity_decode($value, ENT_QUOTES | ENT_HTML5, 'UTF-8')
                : $value,
        );
    }

    protected function casts(): array
    {
        return [
            'date' => 'date',
            'portion_quantity' => 'decimal:2',
            'calories' => 'integer',
            'protein_g' => 'decimal:2',
            'carbs_g' => 'decimal:2',
            'fat_g' => 'decimal:2',
        ];
    }

    public function foodProduct(): BelongsTo
    {
        return $this->belongsTo(FoodProduct::class);
    }

    public function recipe(): BelongsTo
    {
        return $this->belongsTo(Recipe::class);
    }
}
