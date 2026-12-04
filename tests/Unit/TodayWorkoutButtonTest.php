<?php

it('keeps workout add actions on the Workouts tab', function (): void {
    $todayPage = file_get_contents(__DIR__.'/../../resources/js/Pages/Today.vue');

    expect($todayPage)
        ->toContain('aria-labelledby="workouts-heading"')
        ->toContain('<section v-if="workoutsOnly"')
        ->toContain('@click="openWorkout?.(summary.date)"')
        ->toContain('aria-label="Log workout"')
        ->not->toContain('group/workouts');
});

it('labels the workout sync action and matches the small action size', function (): void {
    $todayPage = file_get_contents(__DIR__.'/../../resources/js/Pages/Today.vue');

    expect($todayPage)
        ->toContain('aria-label="Sync health workouts"')
        ->toMatch('/<RefreshCw\b[^>]*:size="16"[^>]*:class="\{ \'animate-spin\': healthConnectLoading \}"/');
});

it('shows macros above the food diary without a redundant logging toolbar', function (): void {
    $todayPage = file_get_contents(__DIR__.'/../../resources/js/Pages/Today.vue');

    expect($todayPage)
        ->toContain('const isToday = computed(() => props.week.some((day) => day.is_selected && day.is_today));')
        ->toContain('aria-label="Daily macros"')
        ->toContain('aria-label="Food diary"')
        ->not->toContain('<FoodLoggingBar')
        ->not->toContain('<QuickFoodLog')
        ->not->toContain('<details')
        ->not->toContain('Today’s diary')
        ->not->toContain('mealCount');

    expect(strpos($todayPage, 'aria-label="Daily macros"'))
        ->toBeLessThan(strpos($todayPage, 'aria-label="Food diary"'));
});

it('opens the shared Add card from each meal add button', function (): void {
    $todayPage = file_get_contents(__DIR__.'/../../resources/js/Pages/Today.vue');

    expect($todayPage)
        ->toContain(':aria-label="`Add ${mealLabels[mealType].toLowerCase()}`"')
        ->toContain('@click="openAddDrawer?.(mealType)"');
});

it('shows the food logging streak at the bottom of today', function (): void {
    $todayPage = file_get_contents(__DIR__.'/../../resources/js/Pages/Today.vue');

    expect($todayPage)->toContain('🔥 {{ summary.streak }} day streak</p>');
});
