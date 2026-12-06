<?php

use App\Http\Middleware\HandleInertiaRequests;
use App\Models\MealEntry;
use Illuminate\Http\Request;
use Inertia\Testing\AssertableInertia as Assert;

it('requires seven distinct food logging days and ignores future dates', function (): void {
    $this->travelTo('2026-12-06 12:00:00');

    foreach (['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-06', '2026-12-07'] as $date) {
        MealEntry::query()->create([
            'date' => $date,
            'meal_type' => 'breakfast',
            'source_type' => MealEntry::SOURCE_CUSTOM,
            'name' => 'Breakfast',
            'calories' => 200,
            'protein_g' => 10,
            'carbs_g' => 20,
            'fat_g' => 5,
        ]);
    }

    $this->get('/?skip_onboarding=1')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('reviewPromptEligible', false));

    MealEntry::query()->whereDate('date', '2026-12-07')->update(['date' => '2026-11-30']);

    $this->withHeaders([
        'X-Inertia' => 'true',
        'X-Inertia-Version' => app(HandleInertiaRequests::class)->version(Request::create('/')),
        'X-Inertia-Partial-Component' => 'Today',
        'X-Inertia-Partial-Data' => 'summary',
    ])->get('/?skip_onboarding=1')
        ->assertOk()
        ->assertJsonPath('props.reviewPromptEligible', true);
});
