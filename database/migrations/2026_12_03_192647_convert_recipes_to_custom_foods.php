<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Artisan;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (Artisan::call('buff:convert-recipes-to-custom-foods', ['--no-interaction' => true]) !== 0) {
            throw new RuntimeException('Recipe conversion failed.');
        }
    }

    /**
     * Keep converted meals intact on rollback; the original recipes remain archived.
     */
    public function down(): void {}
};
