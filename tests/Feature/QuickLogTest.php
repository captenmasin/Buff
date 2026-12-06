<?php

use App\Models\MealEntry;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function (): void {
    $this->withCredentials()->withCookie(config('session.cookie'), Str::random(40));
});

function quickLogFood(array $attributes = []): MealEntry
{
    return MealEntry::query()->create([
        'date' => '2026-11-28',
        'meal_type' => 'lunch',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Chicken bowl',
        'portion_quantity' => 300,
        'portion_unit' => 'g',
        'calories' => 540,
        'protein_g' => 42,
        'carbs_g' => 60,
        'fat_g' => 15,
        ...$attributes,
    ]);
}

it('quick adds the saved portion and undoes only that addition', function (): void {
    $source = quickLogFood();
    $unrelated = quickLogFood(['name' => 'Unrelated food', 'date' => '2026-11-29']);

    $response = $this->postJson('/meals/quick-log', [
        'date' => '2026-11-29', 'meal_type' => 'dinner', 'meal_ids' => [$source->id],
    ])->assertCreated()->assertJsonPath('entries.0.calories', 540)
        ->assertJsonPath('entries.0.portion_quantity', 300)
        ->assertJsonPath('entries.0.meal_type', 'dinner');

    $copy = MealEntry::query()->findOrFail($response->json('entries.0.id'));
    expect($copy->id)->not->toBe($source->id)
        ->and($copy->date->toDateString())->toBe('2026-11-29')
        ->and((float) $copy->protein_g)->toBe(42.0);

    $this->deleteJson('/meals/quick-log/'.$response->json('undo_token'))->assertOk();
    $this->assertDatabaseMissing('meal_entries', ['id' => $copy->id]);
    $this->assertDatabaseHas('meal_entries', ['id' => $source->id]);
    $this->assertDatabaseHas('meal_entries', ['id' => $unrelated->id]);
    $this->deleteJson('/meals/quick-log/'.$response->json('undo_token'))->assertGone();
});

it('repeats every food in a meal and undoes the group together', function (): void {
    $foods = [quickLogFood(), quickLogFood(['name' => 'Apple', 'calories' => 80])];
    $response = $this->postJson('/meals/quick-log', [
        'date' => '2026-11-29', 'meal_ids' => array_column($foods, 'id'),
    ])->assertCreated()->assertJsonCount(2, 'entries');

    $this->assertDatabaseCount('meal_entries', 4);
    expect(collect($response->json('entries'))->sum('calories'))->toBe(620);
    $this->deleteJson('/meals/quick-log/'.$response->json('undo_token'))->assertOk();
    $this->assertDatabaseCount('meal_entries', 2);
});

it('scales a saved portion without changing the source', function (?string $unit): void {
    $source = quickLogFood(['portion_unit' => $unit]);
    $this->postJson('/meals/quick-log', [
        'date' => '2026-11-29', 'meal_ids' => [$source->id], 'portion_quantity' => 150,
    ])->assertCreated()->assertJsonPath('entries.0.calories', 270)
        ->assertJsonPath('entries.0.protein_g', 21)
        ->assertJsonPath('entries.0.portion_unit', $unit)
        ->assertJsonPath('entries.0.portion_quantity', 150);
    expect((float) $source->refresh()->portion_quantity)->toBe(300.0);
})->with(['grams' => ['g'], 'recipe servings' => [null]]);

it('rejects a missing food before adding any part of the meal', function (): void {
    $source = quickLogFood();
    $this->postJson('/meals/quick-log', [
        'date' => '2026-11-29', 'meal_ids' => [$source->id, (string) Str::uuid()],
    ])->assertUnprocessable()->assertJsonValidationErrors('meal_ids.1');
    $this->assertDatabaseCount('meal_entries', 1);
});

it('rejects duplicate foods and invalid portions', function (string $scenario): void {
    $source = quickLogFood(['portion_quantity' => $scenario === 'no saved portion' ? null : 300]);
    $payload = ['date' => '2026-11-29', 'meal_ids' => [$source->id]];
    $field = 'portion_quantity';
    if ($scenario === 'duplicate') {
        $payload['meal_ids'][] = $source->id;
        $field = 'meal_ids.0';
    } elseif ($scenario === 'group portion') {
        $payload['meal_ids'][] = quickLogFood(['name' => 'Apple'])->id;
        $payload['portion_quantity'] = 100;
    } else {
        $payload['portion_quantity'] = $scenario === 'zero' ? 0 : 100;
    }
    $count = MealEntry::query()->count();
    $this->postJson('/meals/quick-log', $payload)->assertUnprocessable()->assertJsonValidationErrors($field);
    $this->assertDatabaseCount('meal_entries', $count);
})->with(['duplicate', 'zero', 'group portion', 'no saved portion']);

it('rolls back every copy when a meal cannot be saved completely', function (bool $throws): void {
    $foods = [quickLogFood(), quickLogFood(['name' => 'Apple'])];
    $cache = Cache::shouldReceive('put')->once();
    if ($throws) {
        $cache->andThrow(new RuntimeException('Cache unavailable'));
    } else {
        $cache->andReturn(false);
    }

    $this->postJson('/meals/quick-log', [
        'date' => '2026-11-29', 'meal_ids' => array_column($foods, 'id'),
    ])->assertServerError();
    $this->assertDatabaseCount('meal_entries', 2);
})->with([true, false]);

it('does not let another session undo an addition', function (): void {
    $source = quickLogFood();
    $response = $this->postJson('/meals/quick-log', [
        'date' => '2026-11-29', 'meal_ids' => [$source->id],
    ])->assertCreated();
    $this->withCookie(config('session.cookie'), Str::random(40))
        ->deleteJson('/meals/quick-log/'.$response->json('undo_token'))->assertGone();
    $this->assertDatabaseCount('meal_entries', 2);
});

it('expires undo without removing logged food', function (): void {
    $source = quickLogFood();
    $response = $this->postJson('/meals/quick-log', [
        'date' => '2026-11-29', 'meal_ids' => [$source->id],
    ])->assertCreated();
    $this->travel(11)->minutes();
    $this->deleteJson('/meals/quick-log/'.$response->json('undo_token'))->assertGone();
    $this->assertDatabaseCount('meal_entries', 2);
});

it('provides the latest portion and complete past meals when adding food', function (): void {
    quickLogFood(['created_at' => '2026-11-27 12:00:00', 'date' => '2026-11-27']);
    $latest = quickLogFood(['portion_quantity' => 150, 'created_at' => '2026-11-28 12:00:00']);
    quickLogFood(['name' => 'Apple', 'calories' => 80, 'created_at' => '2026-11-28 12:01:00']);
    quickLogFood(['name' => 'Today food', 'date' => '2026-11-29']);

    $response = $this->getJson('/meals/recent?date=2026-11-29')->assertOk()
        ->assertJsonCount(3, 'previousFoodEntries')
        ->assertJsonCount(2, 'recentMeals')
        ->assertJsonPath('recentMeals.0.date', '2026-11-28')
        ->assertJsonPath('recentMeals.0.calories', 620)
        ->assertJsonCount(2, 'recentMeals.0.entries');
    expect(collect($response->json('previousFoodEntries'))->firstWhere('name', 'Chicken bowl')['id'])->toBe($latest->id);
});

it('shows logged food on Today without loading recent food and meal lists', function (): void {
    quickLogFood();
    quickLogFood(['name' => 'Today food', 'date' => '2026-11-29']);

    $this->get('/?date=2026-11-29&skip_onboarding=1')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('Today')
        ->where('summary.entries.lunch.0.name', 'Today food')
        ->missing('previousFoodEntries')
        ->missing('recentMeals')
    );
});

it('edits the newly logged portion without creating a second addition', function (): void {
    $source = quickLogFood();
    $response = $this->postJson('/meals/quick-log', [
        'date' => '2026-11-29', 'meal_ids' => [$source->id],
    ])->assertCreated();
    $id = $response->json('entries.0.id');
    $this->putJson('/meals/'.$id, [
        'date' => '2026-11-29', 'meal_type' => 'lunch', 'name' => $source->name,
        'edit_mode' => 'portion', 'portion_quantity' => 150, 'portion_unit' => 'g',
    ])->assertOk()->assertJsonPath('entry.calories', 270);
    $this->assertDatabaseCount('meal_entries', 2);
    expect((float) $source->refresh()->portion_quantity)->toBe(300.0);
    $this->deleteJson('/meals/quick-log/'.$response->json('undo_token'))->assertOk();
    $this->assertDatabaseCount('meal_entries', 1);
});
