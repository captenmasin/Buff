<?php

use App\Http\Middleware\EnsureBuffAccount;
use App\Models\MealEntry;
use App\Services\MealRoutineService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

function routineFood(string $date, array $attributes = []): MealEntry
{
    return MealEntry::query()->create([
        'date' => $date, 'meal_type' => 'breakfast', 'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Oats', 'portion_quantity' => 60, 'portion_unit' => 'g',
        'calories' => 228, 'protein_g' => 8, 'carbs_g' => 38, 'fat_g' => 4,
        ...$attributes,
    ]);
}

function mondayRoutine(array $attributes = []): void
{
    foreach (['2026-11-16', '2026-11-23', '2026-11-30'] as $date) {
        routineFood($date, $attributes);
    }
}

it('keeps quick actions empty until a meal repeats on three matching weekdays', function (): void {
    $this->travelTo('2026-12-07 12:00:00');
    routineFood('2026-11-23');
    routineFood('2026-11-30');
    foreach (['2026-12-01', '2026-12-02', '2026-12-03'] as $date) {
        routineFood($date);
    }

    $this->get('/?skip_onboarding=1')->assertOk()
        ->assertInertia(fn (Assert $page) => $page->has('mealRoutines', 0));
});

it('suggests complete weekday meals using the latest exact portions despite portion and ordering changes', function (): void {
    $this->travelTo('2026-12-07 12:00:00');
    foreach (['2026-11-16', '2026-11-23'] as $date) {
        routineFood($date);
        routineFood($date, ['name' => 'Milk', 'portion_quantity' => 100, 'portion_unit' => 'ml', 'calories' => 50]);
    }
    $milk = routineFood('2026-11-30', ['name' => 'Milk', 'portion_quantity' => 200, 'portion_unit' => 'ml', 'calories' => 100, 'created_at' => '2026-11-30 12:00:00']);
    $oats = routineFood('2026-11-30', ['portion_quantity' => 80, 'calories' => 304, 'created_at' => '2026-11-30 12:01:00']);

    $this->get('/?skip_onboarding=1')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->has('mealRoutines', 1)
        ->where('mealRoutines.0.meal_type', 'breakfast')
        ->where('mealRoutines.0.name', 'Milk + Oats')
        ->where('mealRoutines.0.reason', 'Logged on 3 Mondays')
        ->where('mealRoutines.0.calories', 404)
        ->has('mealRoutines.0.entries', 2)
        ->where('mealRoutines.0.entries.0.id', $milk->id)
        ->where('mealRoutines.0.entries.0.portion_quantity', 200)
        ->where('mealRoutines.0.entries.1.id', $oats->id)
        ->where('mealRoutines.0.entries.1.portion_quantity', 80));
    $this->assertDatabaseCount('meal_entries', 6);
});

it('does not show actions on other dates or the workouts destination', function (string $path): void {
    $this->travelTo('2026-12-07 12:00:00');
    mondayRoutine();

    $this->get($path)->assertOk()->assertInertia(fn (Assert $page) => $page->has('mealRoutines', 0));
})->with(['past diary' => '/?date=2026-11-30&skip_onboarding=1', 'future diary' => '/?date=2026-12-14&skip_onboarding=1', 'workouts' => '/workouts?skip_onboarding=1']);

it('hides a suggestion when any food has already been logged for that meal today', function (): void {
    $this->travelTo('2026-12-07 12:00:00');
    mondayRoutine();
    routineFood('2026-12-07', ['name' => 'Different breakfast']);

    $this->get('/?skip_onboarding=1')->assertInertia(fn (Assert $page) => $page->has('mealRoutines', 0));
});

it('does not suggest inconsistent or recently replaced routines', function (string $scenario): void {
    $this->travelTo('2026-12-07 12:00:00');
    mondayRoutine();
    if ($scenario === 'inconsistent') {
        foreach (['2026-11-09', '2026-11-02', '2026-10-26'] as $date) {
            routineFood($date, ['name' => 'Toast']);
        }
    } else {
        routineFood('2026-11-30', ['name' => 'Banana']);
    }

    $this->get('/?skip_onboarding=1')->assertInertia(fn (Assert $page) => $page->has('mealRoutines', 0));
})->with(['inconsistent', 'recently replaced']);

it('does not suggest a routine that has not been logged for more than three weeks', function (): void {
    $this->travelTo('2026-12-07 12:00:00');
    foreach (['2026-10-26', '2026-11-02', '2026-11-09'] as $date) {
        routineFood($date);
    }

    $this->get('/?skip_onboarding=1')->assertInertia(fn (Assert $page) => $page->has('mealRoutines', 0));
});

it('limits quick actions to two distinct meals', function (): void {
    $this->travelTo('2026-12-07 12:00:00');
    foreach (['breakfast', 'lunch', 'dinner'] as $type) {
        mondayRoutine(['meal_type' => $type]);
    }

    $this->get('/?skip_onboarding=1')->assertInertia(fn (Assert $page) => $page
        ->has('mealRoutines', 2)
        ->where('mealRoutines.0.meal_type', 'breakfast')
        ->where('mealRoutines.1.meal_type', 'lunch'));
});

it('persists temporary and permanent dismissals without changing food history', function (bool $permanent): void {
    $this->travelTo('2026-12-07 12:00:00');
    mondayRoutine();
    $key = app(MealRoutineService::class)->forDate(today())[0]['id'];

    $this->postJson('/meal-routines/'.$key.'/dismiss', ['permanent' => $permanent])->assertOk();

    $this->assertDatabaseHas('meal_routine_dismissals', ['routine_key' => $key, 'dismissed_on' => $permanent ? null : '2026-12-07']);
    $this->assertDatabaseCount('meal_entries', 3);
    $this->get('/?skip_onboarding=1')->assertInertia(fn (Assert $page) => $page->has('mealRoutines', 0));

    $this->travelTo('2026-12-14 12:00:00');
    $this->get('/?skip_onboarding=1')->assertInertia(fn (Assert $page) => $page->has('mealRoutines', $permanent ? 0 : 1));
})->with(['today' => false, 'permanently' => true]);

it('rejects invalid dismissal requests and unknown patterns', function (): void {
    $this->travelTo('2026-12-07 12:00:00');
    mondayRoutine();
    $key = app(MealRoutineService::class)->forDate(today())[0]['id'];

    $this->postJson('/meal-routines/'.$key.'/dismiss', ['permanent' => 'yes'])->assertUnprocessable()->assertJsonValidationErrors('permanent');
    $this->postJson('/meal-routines/'.str_repeat('a', 64).'/dismiss', ['permanent' => true])->assertNotFound();
    $this->assertDatabaseEmpty('meal_routine_dismissals');
});

it('requires sign in before dismissing meal suggestions', function (): void {
    $this->withMiddleware(EnsureBuffAccount::class);
    Http::preventStrayRequests();

    $this->postJson('/meal-routines/'.str_repeat('a', 64).'/dismiss', ['permanent' => true])->assertRedirect('/account/login');
    $this->assertDatabaseEmpty('meal_routine_dismissals');
    Http::assertNothingSent();
});

it('clears local routine dismissals when device account data is removed', function (): void {
    DB::table('meal_routine_dismissals')->insert(['routine_key' => str_repeat('a', 64), 'dismissed_on' => null]);

    $this->delete('/account/local-data')->assertRedirect('/account/register');

    $this->assertDatabaseEmpty('meal_routine_dismissals');
});

it('adds a routine once with its known nutrition and restores it after undo', function (): void {
    $this->travelTo('2026-12-07 12:00:00');
    $this->withCredentials()->withCookie(config('session.cookie'), Str::random(40));
    mondayRoutine();
    $routine = app(MealRoutineService::class)->forDate(today())[0];
    $payload = ['date' => '2026-12-07', 'meal_type' => 'breakfast', 'meal_ids' => array_column($routine['entries'], 'id'), 'require_empty_meal' => true];

    $response = $this->postJson('/meals/quick-log', $payload)->assertCreated()->assertJsonPath('entries.0.calories', 228);

    $this->get('/?skip_onboarding=1')->assertInertia(fn (Assert $page) => $page->has('mealRoutines', 0));
    $this->postJson('/meals/quick-log', $payload)->assertUnprocessable()->assertJsonValidationErrors('meal_type');
    $this->assertDatabaseCount('meal_entries', 4);
    $this->deleteJson('/meals/quick-log/'.$response->json('undo_token'))->assertOk();
    $this->assertDatabaseCount('meal_entries', 3);
    $this->get('/?skip_onboarding=1')->assertInertia(fn (Assert $page) => $page->has('mealRoutines', 1));
});

it('adjusts several routine portions atomically without altering their source records', function (): void {
    $oats = routineFood('2026-11-30');
    $milk = routineFood('2026-11-30', ['name' => 'Milk', 'portion_quantity' => 200, 'portion_unit' => 'ml', 'calories' => 100]);

    $this->postJson('/meals/quick-log', [
        'date' => '2026-12-07', 'meal_type' => 'breakfast', 'meal_ids' => [$oats->id, $milk->id],
        'portion_quantities' => [$oats->id => 80, $milk->id => 100],
    ])->assertCreated()->assertJsonPath('entries.0.calories', 304)->assertJsonPath('entries.1.calories', 50);

    $this->assertDatabaseHas('meal_entries', ['id' => $oats->id, 'portion_quantity' => 60]);
    $this->assertDatabaseHas('meal_entries', ['id' => $milk->id, 'portion_quantity' => 200]);
    $this->assertDatabaseCount('meal_entries', 4);
});

it('rejects invalid group portion adjustments without adding any foods', function (string $scenario): void {
    $source = routineFood('2026-11-30', ['portion_quantity' => $scenario === 'missing portion' ? null : 60]);
    $payload = ['date' => '2026-12-07', 'meal_ids' => [$source->id], 'portion_quantities' => [$source->id => 80]];
    $field = 'portion_quantities';
    if ($scenario === 'unknown food') {
        $payload['portion_quantities'] = [(string) Str::uuid() => 80];
    } elseif ($scenario === 'zero') {
        $payload['portion_quantities'][$source->id] = 0;
        $field = 'portion_quantities.'.$source->id;
    } elseif ($scenario === 'both methods') {
        $payload['portion_quantity'] = 90;
    } else {
        $field = 'portion_quantity';
    }

    $this->postJson('/meals/quick-log', $payload)->assertUnprocessable()->assertJsonValidationErrors($field);
    $this->assertDatabaseCount('meal_entries', 1);
})->with(['unknown food', 'zero', 'both methods', 'missing portion']);

it('rejects a stale suggested meal destination without writing food', function (): void {
    $this->travelTo('2026-12-07 12:00:00');
    $source = routineFood('2026-11-30');

    $this->postJson('/meals/quick-log', ['date' => '2026-12-06', 'meal_type' => 'breakfast', 'meal_ids' => [$source->id], 'require_empty_meal' => true])
        ->assertUnprocessable()->assertJsonValidationErrors('meal_type');
    $this->assertDatabaseCount('meal_entries', 1);
});
