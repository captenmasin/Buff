<?php

namespace App\Http\Controllers;

use App\Models\HealthConnectIgnoredWorkout;
use App\Models\WorkoutEntry;
use App\Services\AnalyticsEventService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class WorkoutController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'date' => ['required', 'date'],
            'title' => ['required', 'string', 'max:120'],
            'calories_burned' => ['required', 'integer', 'min:1', 'max:10000'],
            'time' => ['required', 'date_format:H:i'],
            'workout_type' => ['nullable', 'string', Rule::in(WorkoutEntry::TYPES)],
            'duration_seconds' => ['nullable', 'integer', 'between:1,604800'],
            'effort' => ['nullable', 'string', Rule::in(WorkoutEntry::EFFORTS)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ], [
            'calories_burned.required' => 'Enter calories burned.',
            'duration_seconds.between' => 'Enter a duration from 1 second to 7 days.',
            'time.date_format' => 'Enter a valid time.',
        ], [
            'title' => 'workout name',
            'calories_burned' => 'calories burned',
            'workout_type' => 'workout type',
            'duration_seconds' => 'duration',
        ]);

        WorkoutEntry::query()->create([
            ...Arr::only($validated, ['workout_type', 'duration_seconds', 'effort', 'notes']),
            'date' => $validated['date'],
            'title' => $validated['title'],
            'calories_burned' => $validated['calories_burned'],
            'logged_at' => Carbon::parse("{$validated['date']} {$validated['time']}"),
            'source_type' => WorkoutEntry::SOURCE_MANUAL,
        ]);

        return redirect()->route('workouts.index', ['date' => $validated['date']])->with('message', 'Workout added.');
    }

    public function update(Request $request, WorkoutEntry $workoutEntry, AnalyticsEventService $analytics): RedirectResponse
    {
        $validated = $request->validate([
            'date' => ['required', 'date'],
            'title' => ['required', 'string', 'max:120'],
            'calories_burned' => ['required', 'integer', 'min:1', 'max:10000'],
            'time' => ['required', 'date_format:H:i'],
            'workout_type' => ['nullable', 'string', Rule::in(WorkoutEntry::TYPES)],
            'duration_seconds' => ['nullable', 'integer', 'between:1,604800'],
            'effort' => ['nullable', 'string', Rule::in(WorkoutEntry::EFFORTS)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ], [
            'calories_burned.required' => 'Enter calories burned.',
            'duration_seconds.between' => 'Enter a duration from 1 second to 7 days.',
            'time.date_format' => 'Enter a valid time.',
        ], [
            'title' => 'workout name',
            'calories_burned' => 'calories burned',
            'workout_type' => 'workout type',
            'duration_seconds' => 'duration',
        ]);

        DB::transaction(function () use ($validated, $workoutEntry): void {
            $this->ignoreImportedWorkout($workoutEntry);

            $workoutEntry->update([
                ...Arr::only($validated, ['workout_type', 'duration_seconds', 'effort', 'notes']),
                'date' => $validated['date'],
                'title' => $validated['title'],
                'calories_burned' => $validated['calories_burned'],
                'logged_at' => Carbon::parse("{$validated['date']} {$validated['time']}"),
                'source_type' => WorkoutEntry::SOURCE_MANUAL,
            ]);
        });

        $analytics->record('workout_updated');

        return redirect()->route('workouts.index', ['date' => $validated['date']])->with('message', 'Workout updated.');
    }

    public function destroy(WorkoutEntry $workoutEntry, AnalyticsEventService $analytics): RedirectResponse
    {
        $date = $workoutEntry->date->toDateString();

        $this->ignoreImportedWorkout($workoutEntry);

        $workoutEntry->delete();

        $analytics->record('workout_deleted');

        return redirect()->route('workouts.index', ['date' => $date])->with('message', 'Workout removed.');
    }

    private function ignoreImportedWorkout(WorkoutEntry $workoutEntry): void
    {
        if ($workoutEntry->isImportedHealth() && $workoutEntry->external_id) {
            HealthConnectIgnoredWorkout::query()->firstOrCreate(
                [
                    'source_type' => $workoutEntry->source_type,
                    'external_id' => $workoutEntry->external_id,
                ],
                ['ignored_at' => now()],
            );
        }
    }
}
