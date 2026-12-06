<?php

use App\Models\AppPreference;
use App\Models\DailyGoal;
use App\Models\MealEntry;
use App\Models\WorkoutEntry;
use Inertia\Testing\AssertableInertia as Assert;

it('opens the workouts destination with entries for the selected date', function (): void {
    foreach (['2026-05-18', '2026-05-19'] as $date) {
        WorkoutEntry::query()->create([
            'date' => $date,
            'title' => 'Evening walk',
            'calories_burned' => 200,
            'logged_at' => "$date 18:00:00",
            'duration_seconds' => 2700,
        ]);
    }

    $this->get('/workouts?date=2026-05-19&skip_onboarding=1')
        ->assertInertia(fn (Assert $page) => $page->component('Today')
            ->where('workoutsOnly', true)
            ->where('summary.date', '2026-05-19')
            ->where('summary.log.burned_calories', 200)
            ->has('summary.workouts', 1)
            ->where('summary.workouts.0.title', 'Evening walk')
            ->where('summary.workouts.0.duration_seconds', 2700));
});

it('keeps onboarding and date validation on the workouts destination', function (): void {
    $this->get('/workouts')->assertRedirect('/onboarding');
    $this->from('/workouts')->get('/workouts?date=invalid&skip_onboarding=1')
        ->assertRedirect('/workouts')->assertSessionHasErrors('date');
});

it('reports daily calorie and macro remaining totals', function (): void {
    DailyGoal::query()->create([
        'calories' => 2000,
        'protein_g' => 170,
        'carbs_g' => 195,
        'fat_g' => 60,
        'macro_calories' => 2000,
    ]);

    WorkoutEntry::query()->create([
        'date' => '2026-05-19',
        'title' => 'Bike ride',
        'calories_burned' => 300,
        'logged_at' => '2026-05-19 18:30:00',
    ]);

    MealEntry::query()->create([
        'date' => '2026-05-19',
        'meal_type' => 'breakfast',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Breakfast bowl',
        'calories' => 500,
        'protein_g' => 40,
        'carbs_g' => 60,
        'fat_g' => 10,
    ]);

    $this->get('/?date=2026-05-19')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Today')
            ->where('summary.goal.calories', 2300)
            ->where('summary.goal.protein_g', 195.5)
            ->where('summary.goal.carbs_g', 224.25)
            ->where('summary.goal.fat_g', 69)
            ->where('summary.totals.calories', 500)
            ->where('summary.totals.calories_remaining', 1800)
            ->where('summary.totals.protein_remaining', 155.5)
            ->where('summary.totals.carbs_remaining', 164.25)
            ->where('summary.totals.fat_remaining', 59)
            ->where('summary.log.burned_calories', 300)
            ->has('summary.entries.breakfast', 1)
            ->has('summary.workouts', 1)
            ->where('summary.workouts.0.title', 'Bike ride')
            ->where('summary.workouts.0.logged_time', '18:30')
            ->where('summary.workouts.0.duration_seconds', null)
        );
});

it('returns each date with a food or workout entry for the date drawer', function (): void {
    MealEntry::query()->create([
        'date' => '2026-05-19',
        'meal_type' => 'breakfast',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Black coffee',
        'calories' => 0,
        'protein_g' => 0,
        'carbs_g' => 0,
        'fat_g' => 0,
    ]);

    foreach (['2026-04-11', '2026-05-19'] as $date) {
        WorkoutEntry::query()->create([
            'date' => $date,
            'title' => 'Walk',
            'calories_burned' => 0,
            'logged_at' => "$date 09:00:00",
        ]);
    }

    $this->get('/?date=2026-05-20&skip_onboarding=1')
        ->assertInertia(fn (Assert $page) => $page
            ->component('Today')
            ->where('trackedDates', ['2026-04-11', '2026-05-19'])
        );
});

it('uses eat-back none for remaining calories while keeping burned', function (): void {
    AppPreference::current()->update(['eat_back' => 'none']);

    DailyGoal::query()->create([
        'calories' => 2000,
        'protein_g' => 170,
        'carbs_g' => 195,
        'fat_g' => 60,
        'macro_calories' => 2000,
    ]);

    WorkoutEntry::query()->create([
        'date' => '2026-05-19',
        'title' => 'Bike ride',
        'calories_burned' => 300,
        'logged_at' => '2026-05-19 18:30:00',
    ]);

    MealEntry::query()->create([
        'date' => '2026-05-19',
        'meal_type' => 'breakfast',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Breakfast bowl',
        'calories' => 500,
        'protein_g' => 40,
        'carbs_g' => 60,
        'fat_g' => 10,
    ]);

    $this->get('/?date=2026-05-19')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('summary.goal.calories', 2000)
            ->where('summary.totals.calories_remaining', 1500)
            ->where('summary.log.burned_calories', 300)
        );
});

it('uses eat-back half for remaining calories', function (): void {
    AppPreference::current()->update(['eat_back' => 'half']);

    DailyGoal::query()->create([
        'calories' => 2000,
        'protein_g' => 170,
        'carbs_g' => 195,
        'fat_g' => 60,
        'macro_calories' => 2000,
    ]);

    WorkoutEntry::query()->create([
        'date' => '2026-05-19',
        'title' => 'Bike ride',
        'calories_burned' => 300,
        'logged_at' => '2026-05-19 18:30:00',
    ]);

    MealEntry::query()->create([
        'date' => '2026-05-19',
        'meal_type' => 'breakfast',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Breakfast bowl',
        'calories' => 500,
        'protein_g' => 40,
        'carbs_g' => 60,
        'fat_g' => 10,
    ]);

    $this->get('/?date=2026-05-19')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('summary.goal.calories', 2150)
            ->where('summary.totals.calories_remaining', 1650)
        );
});

it('redirects new users to onboarding until goals exist', function (): void {
    $this->get('/')
        ->assertRedirect('/onboarding');

    $this->get('/?skip_onboarding=1')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Today')
            ->where('summary.goal', null)
        );
});

it('rejects invalid dashboard dates without a server error', function (): void {
    DailyGoal::query()->create([
        'calories' => 2000,
        'protein_g' => 170,
        'carbs_g' => 195,
        'fat_g' => 60,
        'macro_calories' => 2000,
    ]);

    $this->from('/')
        ->get('/?date=not-a-date')
        ->assertRedirect('/')
        ->assertSessionHasErrors('date');
});

it('returns only populated meal groups', function (): void {
    DailyGoal::query()->create([
        'calories' => 2000,
        'protein_g' => 170,
        'carbs_g' => 195,
        'fat_g' => 60,
        'macro_calories' => 2000,
    ]);

    MealEntry::query()->create([
        'date' => '2026-05-19',
        'meal_type' => 'dinner',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Dinner',
        'calories' => 500,
        'protein_g' => 30,
        'carbs_g' => 50,
        'fat_g' => 15,
    ]);

    $this->get('/?date=2026-05-19')
        ->assertInertia(fn (Assert $page) => $page
            ->has('summary.entries.dinner', 1)
            ->missing('summary.entries.breakfast')
            ->has('summary.workouts', 0)
        );
});

it('returns an empty goal-backed summary without meal or workout groups', function (): void {
    DailyGoal::query()->create([
        'calories' => 2000,
        'protein_g' => 170,
        'carbs_g' => 195,
        'fat_g' => 60,
        'macro_calories' => 2000,
    ]);

    $this->get('/?date=2026-05-19')
        ->assertInertia(fn (Assert $page) => $page
            ->has('summary.entries', 0)
            ->has('summary.workouts', 0)
        );
});

it('reports the current food logging streak', function (array $dates, int $streak): void {
    $this->travelTo('2026-05-22 12:00:00');

    DailyGoal::query()->create([
        'calories' => 2000,
        'protein_g' => 170,
        'carbs_g' => 195,
        'fat_g' => 60,
        'macro_calories' => 2000,
    ]);

    foreach ($dates as $date) {
        MealEntry::query()->create([
            'date' => $date,
            'meal_type' => 'breakfast',
            'source_type' => MealEntry::SOURCE_CUSTOM,
            'name' => 'Breakfast',
            'calories' => 500,
            'protein_g' => 30,
            'carbs_g' => 50,
            'fat_g' => 15,
        ]);
    }

    $this->get('/')
        ->assertInertia(fn (Assert $page) => $page
            ->where('summary.streak', $streak)
        );
})->with([
    'including today' => [['2026-05-22', '2026-05-21', '2026-05-19'], 2],
    'through yesterday' => [['2026-05-21', '2026-05-20', '2026-05-18'], 2],
    'expired' => [['2026-05-20'], 0],
    'future entries ignored' => [['2026-05-23', '2026-05-20'], 0],
]);

it('keeps legacy add shortcut queries on Today', function (): void {
    DailyGoal::query()->create([
        'calories' => 2000,
        'protein_g' => 170,
        'carbs_g' => 195,
        'fat_g' => 60,
        'macro_calories' => 2000,
    ]);

    $this->get('/?add=1')->assertOk()->assertInertia(fn (Assert $page) => $page->component('Today'));
    $this->get('/?add=1&date=2026-05-19')->assertOk()->assertInertia(fn (Assert $page) => $page->component('Today')->where('summary.date', '2026-05-19'));
});

it('becomes eligible for a subscription prompt after meals on three distinct days', function (): void {
    $this->travelTo('2026-05-22 12:00:00');

    DailyGoal::query()->create([
        'calories' => 2000,
        'protein_g' => 170,
        'carbs_g' => 195,
        'fat_g' => 60,
        'macro_calories' => 2000,
    ]);

    foreach (['2026-05-19', '2026-05-19', '2026-05-21', '2026-05-23'] as $date) {
        MealEntry::query()->create([
            'date' => $date,
            'meal_type' => 'breakfast',
            'source_type' => MealEntry::SOURCE_CUSTOM,
            'name' => 'Breakfast',
            'calories' => 500,
            'protein_g' => 30,
            'carbs_g' => 50,
            'fat_g' => 15,
        ]);
    }

    $this->get('/')
        ->assertInertia(fn (Assert $page) => $page->where('subscriptionPromptEligible', false));

    MealEntry::query()->create([
        'date' => '2026-05-22',
        'meal_type' => 'breakfast',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Breakfast',
        'calories' => 500,
        'protein_g' => 30,
        'carbs_g' => 50,
        'fat_g' => 15,
    ]);

    $this->get('/')
        ->assertInertia(fn (Assert $page) => $page->where('subscriptionPromptEligible', true));
});

it('reports monday first week statuses with burned calorie offset', function (): void {
    DailyGoal::query()->create([
        'calories' => 2000,
        'protein_g' => 170,
        'carbs_g' => 195,
        'fat_g' => 60,
        'macro_calories' => 2000,
    ]);

    WorkoutEntry::query()->create([
        'date' => '2026-05-19',
        'title' => 'Bike ride',
        'calories_burned' => 300,
        'logged_at' => '2026-05-19 18:30:00',
    ]);

    MealEntry::query()->create([
        'date' => '2026-05-18',
        'meal_type' => 'breakfast',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Under day',
        'calories' => 1800,
        'protein_g' => 1,
        'carbs_g' => 1,
        'fat_g' => 1,
    ]);

    MealEntry::query()->create([
        'date' => '2026-05-19',
        'meal_type' => 'breakfast',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Target day',
        'calories' => 2300,
        'protein_g' => 1,
        'carbs_g' => 1,
        'fat_g' => 1,
    ]);

    MealEntry::query()->create([
        'date' => '2026-05-20',
        'meal_type' => 'breakfast',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Over day',
        'calories' => 2100,
        'protein_g' => 1,
        'carbs_g' => 1,
        'fat_g' => 1,
    ]);

    $this->get('/?date=2026-05-19')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Today')
            ->has('week', 7)
            ->where('week.0.date', '2026-05-18')
            ->where('week.0.status', 'under')
            ->where('week.1.date', '2026-05-19')
            ->where('week.1.status', 'target')
            ->where('week.1.effective_target', 2300)
            ->where('week.1.protein_g', 1)
            ->where('week.1.is_selected', true)
            ->where('week.2.status', 'over')
            ->where('week.3.status', 'neutral')
            ->missing('weekRoundup')
        );
});

it('shares today calorie progress with native headers outside the diary', function (string $eatBack, int $target): void {
    $this->travelTo('2026-05-22 12:00:00');
    DailyGoal::query()->create(['calories' => 2000, 'protein_g' => 150, 'carbs_g' => 200, 'fat_g' => 66.67, 'macro_calories' => 2000]);
    AppPreference::current()->update(['eat_back' => $eatBack]);
    foreach (['2026-05-21' => 900, '2026-05-22' => 500] as $date => $calories) {
        MealEntry::query()->create(['date' => $date, 'meal_type' => 'lunch', 'source_type' => MealEntry::SOURCE_CUSTOM, 'name' => 'Lunch', 'calories' => $calories, 'protein_g' => 0, 'carbs_g' => 0, 'fat_g' => 0]);
        WorkoutEntry::query()->create(['date' => $date, 'title' => 'Walk', 'calories_burned' => $date === '2026-05-22' ? 300 : 800, 'logged_at' => $date.' 10:00:00']);
    }

    $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'ios'])
        ->withSession(['buff.native_navigation' => true])
        ->withHeader('X-Requested-With', 'XMLHttpRequest')
        ->get('/settings/appearance')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('buff.calorie_progress', ['date' => '2026-05-22', 'consumed' => 500, 'goal' => $target]));
})->with(['all' => ['all', 2300], 'half' => ['half', 2150], 'none' => ['none', 2000]]);

it('does not share calorie progress when there is no daily target', function (): void {
    $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'ios'])
        ->withSession(['buff.native_navigation' => true])
        ->withHeader('X-Requested-With', 'XMLHttpRequest')
        ->get('/settings/appearance')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('buff.calorie_progress', null));
});

it('does not load native header calorie progress for browser pages', function (): void {
    DailyGoal::query()->create(['calories' => 2000, 'protein_g' => 150, 'carbs_g' => 200, 'fat_g' => 66.67, 'macro_calories' => 2000]);

    $this->get('/settings/appearance')->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('buff.calorie_progress', null));
});
