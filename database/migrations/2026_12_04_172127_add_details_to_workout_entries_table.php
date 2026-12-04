<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('workout_entries', function (Blueprint $table) {
            Schema::table('workout_entries', function (Blueprint $table): void {
                $table->string('workout_type')->nullable();
                $table->string('effort')->nullable();
                $table->text('notes')->nullable();
            });
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('workout_entries', function (Blueprint $table) {
            Schema::table('workout_entries', function (Blueprint $table): void {
                $table->dropColumn(['workout_type', 'effort', 'notes']);
            });
        });
    }
};
