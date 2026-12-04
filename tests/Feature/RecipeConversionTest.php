<?php

use App\Models\MealEntry;
use App\Models\Recipe;
use App\Models\SyncOutbox;
use App\Models\SyncState;
use App\Services\BuffCredentialStore;
use App\Services\BuffSyncService;
use App\Services\LocalAccountData;
use App\Services\RecipeToCustomFoodConverter;
use Illuminate\Support\Facades\Http;

function conversionRecipe(float $servings = 4): Recipe
{
    return Recipe::query()->create([
        'name' => 'Oat bowl',
        'servings' => $servings,
        'items' => [[
            'name' => 'Oats', 'food_product_id' => null, 'portion_quantity' => 200, 'portion_unit' => 'g',
            'calories' => 800, 'protein_g' => 40, 'carbs_g' => 100, 'fat_g' => 24,
        ]],
    ]);
}

it('runs the update migration without inventing diary entries and can safely run again', function (): void {
    $recipe = conversionRecipe();
    $migration = require database_path('migrations/2026_12_03_192647_convert_recipes_to_custom_foods.php');

    $migration->up();

    $this->assertDatabaseHas('custom_foods', [
        'id' => $recipe->id, 'name' => 'Oat bowl', 'portion_quantity' => 50, 'portion_unit' => 'g',
        'calories' => 200, 'protein_g' => 10, 'carbs_g' => 25, 'fat_g' => 6,
    ]);
    $this->assertDatabaseEmpty('meal_entries');
    $this->assertModelExists($recipe);

    $this->artisan('buff:convert-recipes-to-custom-foods')
        ->expectsOutput('Converted 0 saved foods and 0 logged meals.')
        ->assertSuccessful();
    $this->assertDatabaseCount('custom_foods', 1);
});

it('converts logged recipe meals while preserving historical nutrition dates and amounts', function (): void {
    $recipe = conversionRecipe();
    $meal = MealEntry::query()->create([
        'date' => '2026-05-19', 'meal_type' => 'lunch', 'source_type' => MealEntry::SOURCE_RECIPE,
        'recipe_id' => $recipe->id, 'name' => 'Previously logged bowl', 'portion_quantity' => 1.5,
        'portion_unit' => null, 'calories' => 301, 'protein_g' => 15.12, 'carbs_g' => 37.5, 'fat_g' => 9,
    ]);
    $createdAt = $meal->getRawOriginal('created_at');
    $recipePayload = $recipe->toPayload();

    $this->artisan('buff:convert-recipes-to-custom-foods')->assertSuccessful();

    $this->assertDatabaseHas('meal_entries', [
        'id' => $meal->id, 'date' => $meal->getRawOriginal('date'), 'meal_type' => 'lunch', 'source_type' => 'custom',
        'recipe_id' => null, 'name' => 'Previously logged bowl', 'portion_quantity' => 75,
        'portion_unit' => 'g', 'calories' => 301, 'protein_g' => 15.12, 'carbs_g' => 37.5, 'fat_g' => 9,
        'created_at' => $createdAt,
    ]);
    expect($recipe->fresh()->toPayload())->toBe($recipePayload);
    $outbox = SyncOutbox::query()->where('record_type', 'meal_entries')->where('record_id', $meal->id)->sole();
    expect($outbox->payload['source_type'])->toBe('custom');
    expect($outbox->payload['calories'])->toBe(301);
    expect($outbox->payload['recipe_id'])->toBeNull();

    $this->getJson('/add?mode=custom&date=2026-12-03')
        ->assertOk()->assertJsonPath('props.previousCustomMeals.0.name', 'Oat bowl');
});

it('converts fractional yields and recipes without any ingredients', function (float $yield, array $items, int $calories, float $protein): void {
    $recipe = Recipe::query()->create(['name' => 'Saved food', 'servings' => $yield, 'items' => $items]);

    app(RecipeToCustomFoodConverter::class)->convert();

    $this->assertDatabaseHas('custom_foods', ['id' => $recipe->id, 'calories' => $calories, 'protein_g' => $protein]);
    $this->assertDatabaseEmpty('meal_entries');
})->with([
    'fractional yield' => [0.5, [['calories' => 125, 'protein_g' => 3.25, 'carbs_g' => 10, 'fat_g' => 2]], 250, 6.5],
    'empty recipe' => [1, [], 0, 0.0],
]);

it('does not change ordinary custom meals or require recipes on fresh installs', function (): void {
    $meal = MealEntry::query()->create([
        'date' => '2026-05-19', 'meal_type' => 'dinner', 'source_type' => 'custom',
        'name' => 'Existing food', 'calories' => 123, 'protein_g' => 10, 'carbs_g' => 10, 'fat_g' => 2,
    ]);
    $before = $meal->fresh()->getRawOriginal();

    $this->artisan('buff:convert-recipes-to-custom-foods')
        ->expectsOutput('Converted 0 saved foods and 0 logged meals.')->assertSuccessful();

    expect($meal->fresh()->getRawOriginal())->toBe($before);
    $this->assertDatabaseEmpty('custom_foods');
});

it('uses physical ingredient amounts when known and leaves mixed units unassigned', function (array $items, ?float $quantity, ?string $unit): void {
    $recipe = Recipe::query()->create(['name' => 'Converted food', 'servings' => 2, 'items' => $items]);

    app(RecipeToCustomFoodConverter::class)->convert();

    $this->assertDatabaseHas('custom_foods', ['id' => $recipe->id, 'portion_quantity' => $quantity, 'portion_unit' => $unit]);
    $this->assertDatabaseEmpty('meal_entries');
})->with([
    'grams' => [[['portion_quantity' => 200, 'portion_unit' => 'g'], ['portion_quantity' => 100, 'portion_unit' => 'g']], 150.0, 'g'],
    'millilitres' => [[['portion_quantity' => 500, 'portion_unit' => 'ml']], 250.0, 'ml'],
    'mixed mass and volume' => [[['portion_quantity' => 100, 'portion_unit' => 'g'], ['portion_quantity' => 200, 'portion_unit' => 'ml']], null, null],
    'missing amount' => [[['portion_unit' => 'g']], null, null],
]);

it('recreates converted foods when legacy recipes are restored from sync', function (): void {
    Http::preventStrayRequests();
    $account = ['id' => '10000000-0000-4000-8000-000000000001', 'name' => 'Mason', 'email' => 'mason@example.com'];
    app(BuffCredentialStore::class)->store('sync-token', $account);
    SyncState::current($account['id']);
    $id = '10000000-0000-4000-8000-000000000002';
    Http::fake(['*/sync' => Http::response([
        'acknowledged' => [], 'cursor' => 1, 'has_more' => false,
        'changes' => [[
            'type' => 'recipes', 'id' => $id, 'updated_at' => '2026-05-19T12:00:00Z', 'deleted' => false,
            'data' => ['name' => 'Restored bowl', 'servings' => 2, 'items' => [['calories' => 600, 'protein_g' => 30, 'carbs_g' => 80, 'fat_g' => 16]]],
        ]],
    ])]);

    expect(app(BuffSyncService::class)->sync()->successful())->toBeTrue();

    $this->assertDatabaseHas('custom_foods', ['id' => $id, 'name' => 'Restored bowl', 'calories' => 300, 'protein_g' => 15]);
    $this->assertDatabaseEmpty('meal_entries');
    Http::assertSent(fn ($request): bool => str_ends_with($request->url(), '/sync') && $request['changes'] === []);
});

it('clears converted saved foods when local account data is wiped', function (): void {
    conversionRecipe();
    app(RecipeToCustomFoodConverter::class)->convert();

    app(LocalAccountData::class)->wipe();

    $this->assertDatabaseEmpty('custom_foods');
    $this->assertDatabaseEmpty('recipes');
});

it('opens legacy recipe links as custom food while keeping the selected day and meal', function (): void {
    $this->getJson('/add?mode=recipe&date=2026-05-19&meal=lunch')
        ->assertOk()->assertJsonPath('props.mode', 'custom')
        ->assertJsonPath('props.date', '2026-05-19')->assertJsonPath('props.meal', 'lunch')
        ->assertJsonMissingPath('props.recipes');
});
