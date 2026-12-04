<?php

use App\Models\WorkoutEntry;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        WorkoutEntry::query()
            ->where('source_type', WorkoutEntry::SOURCE_HEALTH_CONNECT)
            ->where(function (Builder $query): void {
                $query->where('external_id', 'like', 'active-calories:%')
                    ->orWhere('external_id', 'like', 'total-calories:%');
            })
            ->lazyById(250)
            ->each->delete();
    }

    /**
     * Generated workout rows cannot be restored by rollback.
     */
    public function down(): void {}
};
