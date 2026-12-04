<?php

use App\Models\WorkoutEntry;

it('removes historical calorie samples through sync while retaining sessions and user edits', function (): void {
    $samples = collect(['active-calories:sample', 'total-calories:sample'])->map(fn (string $externalId): WorkoutEntry => WorkoutEntry::query()->create([
        'date' => '2026-01-01',
        'title' => 'Health Connect workout',
        'calories_burned' => 2,
        'logged_at' => '2026-01-01 08:00:00',
        'source_type' => WorkoutEntry::SOURCE_HEALTH_CONNECT,
        'external_id' => $externalId,
    ]));
    $retained = collect([
        [WorkoutEntry::SOURCE_HEALTH_CONNECT, 'exercise-session'],
        [WorkoutEntry::SOURCE_MANUAL, 'active-calories:edited'],
        [WorkoutEntry::SOURCE_MANUAL, 'total-calories:edited'],
        [WorkoutEntry::SOURCE_MANUAL, null],
        [WorkoutEntry::SOURCE_APPLE_HEALTH, 'active-calories:apple'],
    ])->map(fn (array $source): WorkoutEntry => WorkoutEntry::query()->create([
        'date' => '2026-01-01',
        'title' => 'Short workout',
        'calories_burned' => 2,
        'logged_at' => '2026-01-01 08:00:00',
        'source_type' => $source[0],
        'external_id' => $source[1],
        'duration_seconds' => 20,
    ]));
    $migration = require database_path('migrations/2026_12_04_170135_remove_health_connect_calorie_sample_workouts.php');

    $migration->up();
    $migration->up();

    foreach ($samples as $sample) {
        $this->assertModelMissing($sample);
        $this->assertDatabaseHas('sync_outboxes', [
            'record_type' => 'workout_entries',
            'record_id' => $sample->id,
            'is_deleted' => true,
        ]);
    }
    foreach ($retained as $workout) {
        $this->assertModelExists($workout);
    }
    $this->assertDatabaseEmpty('health_connect_ignored_workouts');
});
