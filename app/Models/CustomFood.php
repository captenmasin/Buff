<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CustomFood extends Model
{
    protected $table = 'custom_foods';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id', 'name', 'portion_quantity', 'portion_unit', 'calories', 'protein_g', 'carbs_g', 'fat_g',
    ];

    protected function casts(): array
    {
        return [
            'portion_quantity' => 'decimal:2',
            'calories' => 'integer',
            'protein_g' => 'decimal:2',
            'carbs_g' => 'decimal:2',
            'fat_g' => 'decimal:2',
        ];
    }

    /** @return array<string, mixed> */
    public function toPayload(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'portion_quantity' => $this->portion_quantity !== null ? (float) $this->portion_quantity : null,
            'portion_unit' => $this->portion_unit,
            'calories' => $this->calories,
            'protein_g' => (float) $this->protein_g,
            'carbs_g' => (float) $this->carbs_g,
            'fat_g' => (float) $this->fat_g,
            'last_used_at' => $this->created_at?->toDateTimeString(),
        ];
    }
}
