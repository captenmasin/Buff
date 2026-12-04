<?php

namespace App\Console\Commands;

use App\Services\RecipeToCustomFoodConverter;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('buff:convert-recipes-to-custom-foods')]
#[Description('Convert saved recipes and logged recipe meals to custom food')]
class ConvertRecipesToCustomFoods extends Command
{
    /**
     * Execute the console command.
     */
    public function handle(RecipeToCustomFoodConverter $converter): int
    {
        $converted = $converter->convert();
        $this->info("Converted {$converted['foods']} saved foods and {$converted['meals']} logged meals.");

        return self::SUCCESS;
    }
}
