<?php

namespace App\Http\Controllers;

use App\Models\DailyGoal;
use App\Models\MealEntry;
use App\Models\WorkoutEntry;
use App\Services\DailySummaryService;
use App\Services\MealRoutineService;
use App\Services\WeekSummaryService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function __invoke(Request $request, DailySummaryService $summary, WeekSummaryService $weekSummary, MealRoutineService $routines): Response|RedirectResponse
    {
        if (DailyGoal::query()->doesntExist() && ! $request->boolean('skip_onboarding')) {
            return redirect('/onboarding');
        }

        $validated = $request->validate(['date' => ['nullable', 'date']]);
        $date = isset($validated['date'])
            ? Carbon::parse($validated['date'])
            : today();

        return Inertia::render('Today', [
            'workoutsOnly' => $request->routeIs('workouts.index'),
            'summary' => $summary->forDate($date),
            'week' => $weekSummary->forDate($date)['days'],
            'trackedDates' => fn (): array => MealEntry::query()
                ->selectRaw('date(date) as tracked_date')
                ->toBase()
                ->union(WorkoutEntry::query()->selectRaw('date(date) as tracked_date')->toBase())
                ->orderBy('tracked_date')
                ->pluck('tracked_date')
                ->all(),
            'mealTypes' => MealEntry::MEAL_TYPES,
            'mealRoutines' => fn (): array => $request->routeIs('workouts.index') ? [] : $routines->forDate($date),
            'reviewPromptEligible' => Inertia::always(fn (): bool => MealEntry::query()
                ->where('date', '<', today()->addDay()->toDateString())
                ->distinct()
                ->count('date') >= 7),
            'subscriptionPromptEligible' => MealEntry::query()
                ->where('date', '<', today()->addDay()->toDateString())
                ->distinct()
                ->count('date') >= 3,
            'healthConnect' => HealthConnectController::sharedStatus(),
            'appleHealth' => AppleHealthController::sharedStatus(),
        ]);
    }
}
