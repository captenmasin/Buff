<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('meal_routine_dismissals', function (Blueprint $table): void {
            $table->string('routine_key', 64)->primary();
            $table->date('dismissed_on')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('meal_routine_dismissals');
    }
};
