<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('custom_foods', function (Blueprint $table): void {
            $table->decimal('portion_quantity', 8, 2)->nullable()->change();
            $table->string('portion_unit')->nullable()->change();
        });

        if (Artisan::call('buff:convert-recipes-to-custom-foods', ['--no-interaction' => true]) !== 0) {
            throw new RuntimeException('Recipe conversion failed.');
        }
    }

    /**
     * Preserve converted food and unknown amounts on rollback.
     */
    public function down(): void {}
};
