<?php

use App\BuffApiStatus;
use App\Models\AppPreference;
use App\Models\BodyMetric;
use App\Models\BodyProfile;
use App\Models\DailyLog;
use App\Models\HealthConnectIgnoredWorkout;
use App\Models\MealEntry;
use App\Models\SyncOutbox;
use App\Models\SyncState;
use App\Models\WorkoutEntry;
use App\Services\BuffCredentialStore;
use App\Services\BuffSyncService;
use App\Services\MealReminderBridge;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function (): void {
    $account = [
        'id' => '10000000-0000-4000-8000-000000000001',
        'name' => 'Mason',
        'email' => 'mason@example.com',
        'timezone' => 'Europe/London',
        'email_verified' => true,
    ];
    app(BuffCredentialStore::class)->store('sync-token', $account);
    SyncState::current($account['id']);
});

afterEach(function (): void {
    Date::setTestNow();
});

it('applies workout details from sync without dropping them from subsequent local edits', function (): void {
    $id = fake()->uuid();
    $details = ['workout_type' => 'running', 'duration_seconds' => 125, 'effort' => 'easy', 'notes' => 'Warm up'];
    Http::fake(['*/sync' => Http::response([
        'acknowledged' => [],
        'changes' => [[
            'type' => 'workout_entries', 'id' => $id, 'updated_at' => '2026-12-04T07:45:00.000000Z', 'deleted' => false,
            'data' => ['date' => '2026-12-04', 'title' => 'Run', 'calories_burned' => 20, 'logged_at' => '2026-12-04T07:45:00Z', 'source_type' => 'manual', ...$details],
        ]],
        'cursor' => 1, 'has_more' => false,
    ])]);

    app(BuffSyncService::class)->sync();
    $this->assertDatabaseHas('workout_entries', ['id' => $id, ...$details]);
    WorkoutEntry::query()->findOrFail($id)->update(['title' => 'Warm-up run']);

    expect(SyncOutbox::query()->where('record_id', $id)->sole()->payload)->toMatchArray($details);
});

it('leaves changes queued without attempting sync or token rotation while offline', function (string $endpoint): void {
    Http::preventStrayRequests();
    Http::fake();
    $log = DailyLog::query()->create(['date' => '2026-12-04', 'burned_calories' => 250]);
    $this->travel(2)->days();

    $this->withHeaders(['X-Buff-Online' => 'false'])->postJson($endpoint)
        ->assertOk()
        ->assertJsonPath('skipped', 'offline');

    Http::assertNothingSent();
    $this->assertDatabaseHas('sync_outboxes', ['record_id' => $log->id]);
    expect(SyncState::current()->last_attempted_at)->toBeNull()
        ->and(SyncState::current()->last_succeeded_at)->toBeNull()
        ->and(SyncState::current()->last_error)->toBeNull();
})->with(['/sync', '/sync/resume']);

it('keeps changes queued without a sync error if the connection drops during sync', function (): void {
    Http::preventStrayRequests();
    Http::fake(['*/sync' => Http::failedConnection()]);
    $log = DailyLog::query()->create(['date' => '2026-12-04', 'burned_calories' => 250]);

    $result = app(BuffSyncService::class)->sync();

    expect($result->status)->toBe(BuffApiStatus::ConnectionFailed)
        ->and(SyncState::current()->cursor)->toBe(0)
        ->and(SyncState::current()->last_error)->toBeNull()
        ->and(SyncState::current()->last_succeeded_at)->toBeNull();
    $this->assertDatabaseHas('sync_outboxes', ['record_id' => $log->id]);
});

it('still records server errors when a network connection is available', function (): void {
    Http::preventStrayRequests();
    Http::fake(['*/sync' => Http::response(['message' => 'Temporarily unavailable.'], 500)]);

    $result = app(BuffSyncService::class)->sync();

    expect($result->status)->toBe(BuffApiStatus::Failed)
        ->and(SyncState::current()->last_error)->toBe('Temporarily unavailable.');
    Http::assertSentCount(1);
});

it('explains and logs sync errors without a server message and keeps changes for retry', function (string $body, int $status): void {
    Http::preventStrayRequests();
    Http::fake(['*/sync' => Http::response($body, $status)]);
    Log::spy();
    $log = DailyLog::query()->create(['date' => '2026-12-04', 'burned_calories' => 250]);

    $this->postJson('/sync')->assertServiceUnavailable()->assertJsonPath('status', BuffApiStatus::Failed->name);

    $this->assertDatabaseHas('sync_states', [
        'cursor' => 0,
        'last_error' => "Buff returned HTTP {$status}. Try again.",
        'last_succeeded_at' => null,
    ]);
    $this->assertDatabaseHas('sync_outboxes', ['record_id' => $log->id]);
    Log::shouldHaveReceived('warning')->once()->with('Buff sync request failed.', [
        'status' => BuffApiStatus::Failed->name,
        'http_status' => $status,
        'code' => null,
    ]);
    Http::assertSentCount(1);
})->with([
    'gateway HTML' => ['<html>Bad Gateway</html>', 502],
    'empty response' => ['', 503],
]);

it('shares pending and failed sync state with the app shell', function (): void {
    AppPreference::withoutEvents(fn () => AppPreference::current());
    SyncState::current()->update([
        'last_succeeded_at' => '2026-09-02T12:00:00Z',
        'last_error' => 'Network unavailable.',
    ]);
    MealEntry::query()->create([
        'date' => '2026-09-02',
        'meal_type' => 'lunch',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Pending meal',
        'calories' => 300,
        'protein_g' => 20,
        'carbs_g' => 40,
        'fat_g' => 6.67,
    ]);

    $this->get('/settings')->assertInertia(fn (Assert $page) => $page
        ->where('buff.sync.last_error', 'Network unavailable.')
        ->where('buff.sync.pending', 1)
        ->where('buff.sync.last_succeeded_at', '2026-09-02T12:00:00.000000Z'));
});

it('retries pending changes through the sync resume endpoint', function (): void {
    $meal = MealEntry::query()->create([
        'date' => '2026-09-02',
        'meal_type' => 'lunch',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Retry meal',
        'calories' => 300,
        'protein_g' => 20,
        'carbs_g' => 40,
        'fat_g' => 6.67,
    ]);
    SyncState::current()->update(['last_error' => 'Network unavailable.']);
    Http::fake(['*/sync' => Http::response([
        'acknowledged' => [[
            'type' => 'meal_entries',
            'id' => $meal->id,
            'accepted' => true,
        ]],
        'changes' => [],
        'cursor' => 1,
        'has_more' => false,
    ])]);

    $this->postJson('/sync/resume')
        ->assertOk()
        ->assertJsonPath('status', BuffApiStatus::Success->name);

    expect(SyncState::current()->last_error)->toBeNull()
        ->and(SyncState::current()->last_succeeded_at)->not->toBeNull();
    $this->assertDatabaseMissing('sync_outboxes', ['record_id' => $meal->id]);
});

it('captures complete normalized snapshots and fresh delete tombstones', function (): void {
    Date::setTestNow('2026-08-15T10:00:00.123456Z');
    $log = DailyLog::query()->create([
        'date' => '2026-08-15',
        'burned_calories' => 250,
    ]);

    $outbox = SyncOutbox::query()->where('record_id', $log->id)->firstOrFail();

    expect($outbox->payload)->toBe([
        'date' => '2026-08-15',
        'burned_calories' => 250,
    ])->and($outbox->client_updated_at->format('Y-m-d\TH:i:s.u\Z'))
        ->toMatch('/\.\d{6}Z$/');

    $snapshotTimestamp = $outbox->client_updated_at->copy();
    $log->delete();
    $outbox->refresh();
    Date::setTestNow();

    expect($outbox->is_deleted)->toBeTrue()
        ->and($outbox->payload)->toBeNull()
        ->and($outbox->client_updated_at->greaterThan($snapshotTimestamp))->toBeTrue();
});

it('queues a large local history in batches while preserving snapshots and tombstones', function (): void {
    Http::preventStrayRequests();
    $this->travelTo('2026-12-04T12:00:00Z');
    $workouts = [];

    for ($index = 1; $index <= 2100; $index++) {
        $workouts[] = [
            'id' => sprintf('10000000-0000-4000-8000-%012d', $index),
            'date' => '2026-12-03',
            'title' => 'Imported workout',
            'calories_burned' => 250,
            'source_type' => WorkoutEntry::SOURCE_APPLE_HEALTH,
            'logged_at' => '2026-12-03 10:00:00.123456',
            'created_at' => '2026-12-03 10:00:00.123456',
            'updated_at' => '2026-12-03 11:00:00.654321',
        ];
    }

    foreach (array_chunk($workouts, 100) as $batch) {
        WorkoutEntry::query()->insert($batch);
    }

    $deleted = DailyLog::query()->create(['date' => '2026-12-02', 'burned_calories' => 100]);
    $deleted->delete();
    SyncOutbox::query()->create([
        'record_type' => 'workout_entries',
        'record_id' => $workouts[0]['id'],
        'payload' => null,
        'client_updated_at' => '2026-12-03 10:00:00.123456',
        'is_deleted' => true,
    ]);
    $queries = 0;
    DB::listen(function (QueryExecuted $query) use (&$queries): void {
        $queries++;
    });

    app(BuffSyncService::class)->queueExistingRecords();

    expect($queries)->toBeLessThan(100);
    $this->assertDatabaseCount('sync_outboxes', 2101);
    $this->assertDatabaseHas('sync_outboxes', ['record_id' => $deleted->id, 'is_deleted' => true]);
    foreach ([$workouts[0]['id'], $workouts[2099]['id']] as $id) {
        $snapshot = SyncOutbox::query()->where('record_id', $id)->sole();
        expect($snapshot->is_deleted)->toBeFalse();
        expect($snapshot->payload)->toMatchArray([
            'date' => '2026-12-03',
            'title' => 'Imported workout',
            'calories_burned' => 250,
            'source_type' => WorkoutEntry::SOURCE_APPLE_HEALTH,
            'logged_at' => '2026-12-03T10:00:00.123456Z',
        ]);
        expect($snapshot->client_updated_at->format('Y-m-d H:i:s.u'))->toBe('2026-12-03 11:00:00.654321');
    }
    Http::assertNothingSent();
});

it('pushes local changes, applies remote changes, and advances the cursor atomically', function (): void {
    AppPreference::withoutEvents(fn () => AppPreference::current());
    $meal = MealEntry::query()->create([
        'date' => '2026-08-15',
        'meal_type' => 'lunch',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Local meal',
        'portion_quantity' => 100,
        'portion_unit' => 'g',
        'calories' => 400,
        'protein_g' => 30,
        'carbs_g' => 40,
        'fat_g' => 13.33,
    ]);

    Http::fake(function (ClientRequest $request) use ($meal) {
        if (str_ends_with($request->url(), '/analytics/events')) {
            return Http::response(['accepted' => 1]);
        }

        return Http::response([
            'acknowledged' => [[
                'type' => 'meal_entries',
                'id' => $meal->id,
                'accepted' => true,
                'event_id' => 4,
            ]],
            'changes' => [[
                'type' => 'body_metrics',
                'id' => '20000000-0000-4000-8000-000000000002',
                'updated_at' => '2026-08-15T10:00:00.123456Z',
                'source_device_id' => '30000000-0000-4000-8000-000000000003',
                'deleted' => false,
                'data' => [
                    'date' => '2026-08-15',
                    'weight_kg' => 80,
                    'body_fat_percent' => 15,
                    'chest_cm' => 102.5,
                    'waist_cm' => 84.2,
                    'hips_cm' => null,
                    'upper_arm_cm' => 35.1,
                    'thigh_cm' => 58.4,
                    'notes' => null,
                ],
            ]],
            'cursor' => 9,
            'has_more' => false,
        ]);
    });

    $result = app(BuffSyncService::class)->sync();

    expect($result->successful())->toBeTrue()
        ->and(SyncState::current()->cursor)->toBe(9)
        ->and(BodyMetric::query()->find('20000000-0000-4000-8000-000000000002')?->weight_kg)->toBe('80.00')
        ->and(BodyMetric::query()->find('20000000-0000-4000-8000-000000000002')?->chest_cm)->toBe('102.50');
    $this->assertDatabaseMissing('sync_outboxes', ['record_id' => $meal->id]);

    Http::assertSent(fn (ClientRequest $request): bool => str_ends_with($request->url(), '/sync')
        && $request->hasHeader('Authorization', 'Bearer sync-token')
        && $request['changes'][0]['data']['date'] === '2026-08-15');
});

it('applies the server record after a stale local conflict', function (): void {
    $meal = MealEntry::query()->create([
        'date' => '2026-08-15',
        'meal_type' => 'dinner',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Losing edit',
        'portion_quantity' => 100,
        'portion_unit' => 'g',
        'calories' => 400,
        'protein_g' => 30,
        'carbs_g' => 40,
        'fat_g' => 13.33,
    ]);

    Http::fake(['*/sync' => Http::response([
        'acknowledged' => [[
            'type' => 'meal_entries',
            'id' => $meal->id,
            'accepted' => false,
            'server_record' => [
                'type' => 'meal_entries',
                'id' => $meal->id,
                'updated_at' => now()->addMinute()->utc()->format('Y-m-d\TH:i:s.u\Z'),
                'source_device_id' => 'ffffffff-ffff-4fff-8fff-ffffffffffff',
                'deleted' => false,
                'data' => [
                    'date' => '2026-08-15',
                    'meal_type' => 'dinner',
                    'source_type' => 'custom',
                    'food_product_id' => null,
                    'name' => 'Server winner',
                    'portion_quantity' => 100,
                    'portion_unit' => 'g',
                    'calories' => 500,
                    'protein_g' => 35,
                    'carbs_g' => 50,
                    'fat_g' => 17.78,
                ],
            ],
        ]],
        'changes' => [],
        'cursor' => 10,
        'has_more' => false,
    ])]);

    app(BuffSyncService::class)->sync();

    expect($meal->refresh()->name)->toBe('Server winner');
    $this->assertDatabaseMissing('sync_outboxes', ['record_id' => $meal->id]);
});

it('reconciles concurrent body metrics by date and accepts meals whose catalogue item is not cached', function (): void {
    BodyMetric::query()->create([
        'date' => '2026-08-15',
        'weight_kg' => 80,
    ]);
    SyncOutbox::query()->delete();
    $remoteMetricId = '20000000-0000-4000-8000-000000000002';
    $remoteMealId = '30000000-0000-4000-8000-000000000003';

    Http::fake(['*/sync' => Http::response([
        'acknowledged' => [],
        'changes' => [
            [
                'type' => 'body_metrics',
                'id' => $remoteMetricId,
                'updated_at' => '2026-08-15T10:00:00.123456Z',
                'source_device_id' => '40000000-0000-4000-8000-000000000004',
                'deleted' => false,
                'data' => ['date' => '2026-08-15', 'weight_kg' => 81, 'body_fat_percent' => null, 'notes' => null],
            ],
            [
                'type' => 'meal_entries',
                'id' => $remoteMealId,
                'updated_at' => '2026-08-15T10:01:00.123456Z',
                'source_device_id' => '40000000-0000-4000-8000-000000000004',
                'deleted' => false,
                'data' => [
                    'date' => '2026-08-15',
                    'meal_type' => 'lunch',
                    'source_type' => 'barcode',
                    'food_product_id' => '50000000-0000-4000-8000-000000000005',
                    'name' => 'Remote food',
                    'portion_quantity' => 100,
                    'portion_unit' => 'g',
                    'calories' => 300,
                    'protein_g' => 20,
                    'carbs_g' => 40,
                    'fat_g' => 6.67,
                ],
            ],
        ],
        'cursor' => 2,
        'has_more' => false,
    ])]);

    expect(app(BuffSyncService::class)->sync()->successful())->toBeTrue();
    $this->assertDatabaseCount('body_metrics', 1);
    $this->assertDatabaseHas('body_metrics', [
        'id' => $remoteMetricId,
        'weight_kg' => 81,
    ]);
    $this->assertDatabaseHas('meal_entries', [
        'id' => $remoteMealId,
        'food_product_id' => '50000000-0000-4000-8000-000000000005',
    ]);
});

it('applies recipe meals even when the recipe arrives later in the same page', function (): void {
    $recipeId = '60000000-0000-4000-8000-000000000006';
    $mealId = '70000000-0000-4000-8000-000000000007';

    Http::fake(['*/sync' => Http::response([
        'acknowledged' => [],
        'changes' => [
            [
                'type' => 'meal_entries',
                'id' => $mealId,
                'updated_at' => '2026-08-15T10:01:00.123456Z',
                'source_device_id' => '40000000-0000-4000-8000-000000000004',
                'deleted' => false,
                'data' => [
                    'date' => '2026-08-15',
                    'meal_type' => 'lunch',
                    'source_type' => MealEntry::SOURCE_RECIPE,
                    'food_product_id' => null,
                    'recipe_id' => $recipeId,
                    'name' => 'Chicken bowl',
                    'portion_quantity' => 1,
                    'portion_unit' => 'g',
                    'calories' => 200,
                    'protein_g' => 30,
                    'carbs_g' => 0,
                    'fat_g' => 8,
                ],
            ],
            [
                'type' => 'recipes',
                'id' => $recipeId,
                'updated_at' => '2026-08-15T10:00:00.123456Z',
                'source_device_id' => '40000000-0000-4000-8000-000000000004',
                'deleted' => false,
                'data' => [
                    'name' => 'Chicken bowl',
                    'servings' => 1,
                    'items' => [[
                        'name' => 'Chicken',
                        'food_product_id' => null,
                        'portion_quantity' => 100,
                        'portion_unit' => 'g',
                        'calories' => 200,
                        'protein_g' => 30,
                        'carbs_g' => 0,
                        'fat_g' => 8,
                    ]],
                ],
            ],
        ],
        'cursor' => 3,
        'has_more' => false,
    ])]);

    expect(app(BuffSyncService::class)->sync()->successful())->toBeTrue()
        ->and(SyncState::current()->last_error)->toBeNull();
    $this->assertDatabaseHas('recipes', ['id' => $recipeId, 'name' => 'Chicken bowl']);
    $this->assertDatabaseHas('meal_entries', ['id' => $mealId, 'recipe_id' => null, 'source_type' => MealEntry::SOURCE_CUSTOM, 'calories' => 200]);
    $this->assertDatabaseHas('custom_foods', ['id' => $recipeId, 'name' => 'Chicken bowl']);
});

it('reconciles ignored health workouts that share a source and external id', function (): void {
    HealthConnectIgnoredWorkout::query()->create([
        'source_type' => WorkoutEntry::SOURCE_HEALTH_CONNECT,
        'external_id' => 'health-workout-1',
        'ignored_at' => '2026-08-15 10:00:00',
    ]);
    SyncOutbox::query()->delete();
    $remoteId = '80000000-0000-4000-8000-000000000008';

    Http::fake(['*/sync' => Http::response([
        'acknowledged' => [],
        'changes' => [[
            'type' => 'health_connect_ignored_workouts',
            'id' => $remoteId,
            'updated_at' => '2026-08-15T10:00:00.123456Z',
            'source_device_id' => '40000000-0000-4000-8000-000000000004',
            'deleted' => false,
            'data' => [
                'source_type' => WorkoutEntry::SOURCE_HEALTH_CONNECT,
                'external_id' => 'health-workout-1',
                'ignored_at' => '2026-08-15T10:05:00.000000Z',
            ],
        ]],
        'cursor' => 4,
        'has_more' => false,
    ])]);

    expect(app(BuffSyncService::class)->sync()->successful())->toBeTrue()
        ->and(SyncState::current()->last_error)->toBeNull();
    $this->assertDatabaseCount('health_connect_ignored_workouts', 1);
    $this->assertDatabaseHas('health_connect_ignored_workouts', [
        'id' => $remoteId,
        'external_id' => 'health-workout-1',
    ]);
});

it('moves a body metric onto a date that already has a local row', function (): void {
    $kept = BodyMetric::query()->create([
        'date' => '2026-08-14',
        'weight_kg' => 80,
    ]);
    BodyMetric::query()->create([
        'date' => '2026-08-15',
        'weight_kg' => 81,
    ]);
    SyncOutbox::query()->delete();

    Http::fake(['*/sync' => Http::response([
        'acknowledged' => [],
        'changes' => [[
            'type' => 'body_metrics',
            'id' => $kept->id,
            'updated_at' => '2026-08-15T10:00:00.123456Z',
            'source_device_id' => '40000000-0000-4000-8000-000000000004',
            'deleted' => false,
            'data' => [
                'date' => '2026-08-15',
                'weight_kg' => 79.5,
                'body_fat_percent' => null,
                'notes' => null,
            ],
        ]],
        'cursor' => 5,
        'has_more' => false,
    ])]);

    expect(app(BuffSyncService::class)->sync()->successful())->toBeTrue()
        ->and(SyncState::current()->last_error)->toBeNull();
    $this->assertDatabaseCount('body_metrics', 1);
    $this->assertDatabaseHas('body_metrics', [
        'id' => $kept->id,
        'weight_kg' => 79.5,
    ]);
});

it('does not acknowledge an edit made while its older snapshot is in flight', function (): void {
    $meal = MealEntry::query()->create([
        'date' => '2026-08-15',
        'meal_type' => 'breakfast',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Sent snapshot',
        'portion_quantity' => 100,
        'portion_unit' => 'g',
        'calories' => 400,
        'protein_g' => 30,
        'carbs_g' => 40,
        'fat_g' => 13.33,
    ]);

    Http::fake(function () use ($meal) {
        usleep(1000);
        $meal->update(['name' => 'Newer local edit']);

        return Http::response([
            'acknowledged' => [[
                'type' => 'meal_entries',
                'id' => $meal->id,
                'accepted' => true,
            ]],
            'changes' => [],
            'cursor' => 3,
            'has_more' => false,
        ]);
    });

    app(BuffSyncService::class)->sync();

    expect($meal->refresh()->name)->toBe('Newer local edit');
    $this->assertDatabaseHas('sync_outboxes', ['record_id' => $meal->id]);
});

it('pulls every page with an empty second push', function (): void {
    Http::fakeSequence()
        ->push([
            'acknowledged' => [],
            'changes' => [],
            'cursor' => 10,
            'has_more' => true,
        ])
        ->push([
            'acknowledged' => [],
            'changes' => [],
            'cursor' => 11,
            'has_more' => false,
        ]);

    app(BuffSyncService::class)->sync();

    expect(SyncState::current()->cursor)->toBe(11);
    Http::assertSentCount(2);
    $requests = Http::recorded();
    expect($requests[1][0]['changes'])->toBe([]);
});

it('restores onboarding before deferring the remaining history and resumes from its cursor', function (int $goalPage): void {
    Http::preventStrayRequests();
    $sequence = Http::sequence();
    for ($page = 1; $page <= 3; $page++) {
        $changes = [];
        if ($page === $goalPage) {
            $changes[] = [
                'type' => 'daily_goals',
                'id' => '20000000-0000-4000-8000-000000000001',
                'updated_at' => '2026-12-03T10:00:00Z',
                'deleted' => false,
                'data' => ['calories' => 2000, 'protein_g' => 150, 'carbs_g' => 200, 'fat_g' => 60, 'macro_calories' => 2000],
            ];
        }
        if ($page === 3) {
            $changes[] = [
                'type' => 'body_metrics',
                'id' => '20000000-0000-4000-8000-000000000002',
                'updated_at' => '2026-12-03T10:00:00Z',
                'deleted' => false,
                'data' => ['date' => '2026-12-03', 'weight_kg' => 80],
            ];
        }
        $sequence->push(['acknowledged' => [], 'changes' => $changes, 'cursor' => $page * 10, 'has_more' => $page < 3]);
    }
    Http::fake(['*/sync' => $sequence]);

    $result = app(BuffSyncService::class)->sync(stopAfterOnboarding: true);

    expect($result->status)->toBe(BuffApiStatus::Success);
    expect(SyncState::current()->cursor)->toBe($goalPage * 10);
    $this->assertDatabaseHas('daily_goals', ['calories' => 2000]);
    $this->assertDatabaseEmpty('body_metrics');
    Http::assertSentCount($goalPage);

    defer()->invoke();

    expect(SyncState::current()->cursor)->toBe(30);
    $this->assertDatabaseHas('body_metrics', ['weight_kg' => 80]);
    Http::assertSentCount(3);
    expect(Http::recorded()[$goalPage][0]['cursor'])->toBe($goalPage * 10);
})->with(['goals in the first page' => 1, 'goals in a later page' => 2]);

it('restores one page per resume request and continues from its saved cursor', function (): void {
    Http::preventStrayRequests();
    $mealId = fake()->uuid();
    Http::fake(['*/sync' => Http::sequence()
        ->push(['acknowledged' => [], 'changes' => [[
            'type' => 'meal_entries', 'id' => $mealId, 'updated_at' => '2026-12-07T12:00:00Z', 'deleted' => false,
            'data' => ['date' => '2026-12-07', 'meal_type' => 'lunch', 'source_type' => 'manual', 'name' => 'Lunch', 'portion_quantity' => 1, 'portion_unit' => 'serving', 'calories' => 450, 'protein_g' => 20, 'carbs_g' => 50, 'fat_g' => 15],
        ]], 'cursor' => 500, 'has_more' => true])
        ->push(['acknowledged' => [], 'changes' => [], 'cursor' => 501, 'has_more' => false]),
    ]);

    $this->postJson('/sync/resume')->assertOk()->assertJsonPath('has_more', true)->assertJsonPath('cursor', 500);
    $this->assertDatabaseHas('meal_entries', ['id' => $mealId, 'name' => 'Lunch']);
    Http::assertSentCount(1);

    $this->postJson('/sync/resume')->assertOk()->assertJsonPath('has_more', false)->assertJsonPath('cursor', 501);
    Http::assertSentCount(2);
    expect(Http::recorded()[1][0]['cursor'])->toBe(500);
});

it('drops an in-flight response after local logout removes the device state', function (): void {
    Http::fake(function () {
        SyncState::query()->delete();

        return Http::response([
            'acknowledged' => [],
            'changes' => [[
                'type' => 'body_metrics',
                'id' => '20000000-0000-4000-8000-000000000002',
                'updated_at' => '2026-08-15T10:00:00.123456Z',
                'source_device_id' => '30000000-0000-4000-8000-000000000003',
                'deleted' => false,
                'data' => ['date' => '2026-08-15', 'weight_kg' => 80, 'body_fat_percent' => null, 'notes' => null],
            ]],
            'cursor' => 1,
            'has_more' => false,
        ]);
    });

    $result = app(BuffSyncService::class)->sync();

    expect($result->status)->toBe(BuffApiStatus::Unauthenticated);
    $this->assertDatabaseEmpty('body_metrics');
    $this->assertDatabaseEmpty('sync_states');
});

it('keeps the cursor and outbox when the server response is malformed', function (): void {
    $meal = MealEntry::query()->create([
        'date' => '2026-08-15',
        'meal_type' => 'lunch',
        'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Pending meal',
        'calories' => 300,
        'protein_g' => 20,
        'carbs_g' => 40,
        'fat_g' => 6.67,
    ]);
    Http::fake(['*/sync' => Http::response([
        'acknowledged' => [[
            'type' => 'meal_entries',
            'id' => $meal->id,
            'accepted' => true,
        ]],
        'changes' => [['type' => 'unknown']],
        'cursor' => 99,
        'has_more' => false,
    ])]);

    expect(app(BuffSyncService::class)->sync()->status)->toBe(BuffApiStatus::Failed)
        ->and(SyncState::current()->cursor)->toBe(0);
    $this->assertDatabaseHas('sync_outboxes', ['record_id' => $meal->id]);
});

it('applies sync safely when another connection tries to write during apply', function (bool $useDeferredTransaction): void {
    $database = tempnam(sys_get_temp_dir(), 'buff-sync-');
    $originalConnection = DB::getDefaultConnection();
    $connectionConfig = config('database.connections.sqlite');
    $connectionConfig['database'] = $database;
    $connectionConfig['journal_mode'] = 'WAL';

    if ($useDeferredTransaction) {
        $connectionConfig['transaction_mode'] = 'DEFERRED';
    }

    config(['database.connections.sync_contention' => $connectionConfig]);
    DB::setDefaultConnection('sync_contention');
    $writer = null;

    try {
        $this->artisan('migrate', ['--database' => 'sync_contention', '--force' => true, '--no-interaction' => true])->assertExitCode(0);
        SyncState::current(app(BuffCredentialStore::class)->account()['id']);
        $meal = MealEntry::query()->create([
            'date' => '2026-12-02',
            'meal_type' => 'lunch',
            'source_type' => MealEntry::SOURCE_CUSTOM,
            'name' => 'Pending meal',
            'calories' => 300,
            'protein_g' => 20,
            'carbs_g' => 40,
            'fat_g' => 6.67,
        ]);
        Http::preventStrayRequests();
        Http::fake(['*/sync' => Http::response([
            'acknowledged' => [['type' => 'meal_entries', 'id' => $meal->id, 'accepted' => true]],
            'changes' => [[
                'type' => 'body_metrics',
                'id' => '20000000-0000-4000-8000-000000000002',
                'updated_at' => '2026-12-02T10:00:00Z',
                'deleted' => false,
                'data' => ['date' => '2026-12-02', 'weight_kg' => 80],
            ]],
            'cursor' => 9,
            'has_more' => false,
        ])]);
        $writer = new PDO('sqlite:'.$database);
        $writer->exec('PRAGMA busy_timeout = 0');
        $writeAttempted = false;
        $writeSucceeded = false;

        DB::listen(function (QueryExecuted $query) use ($writer, &$writeAttempted, &$writeSucceeded): void {
            if ($writeAttempted || $query->connectionName !== 'sync_contention'
                || $query->connection->transactionLevel() !== 1
                || ! str_starts_with($query->sql, 'select * from "sync_states"')) {
                return;
            }

            $writeAttempted = true;

            try {
                $writer->exec("UPDATE sync_states SET last_error = 'Concurrent write'");
                $writeSucceeded = true;
            } catch (PDOException $exception) {
                expect($exception->errorInfo[1])->toBe(5);
            }
        });

        $result = app(BuffSyncService::class)->sync();

        expect($result->status)->toBe(BuffApiStatus::Success);
        expect($writeAttempted)->toBeTrue();
        expect($writeSucceeded)->toBe($useDeferredTransaction);
        $this->assertDatabaseHas('sync_states', ['cursor' => 9, 'last_error' => null]);
        $this->assertDatabaseHas('body_metrics', ['id' => '20000000-0000-4000-8000-000000000002', 'weight_kg' => 80]);
        $this->assertDatabaseMissing('sync_outboxes', ['record_id' => $meal->id]);
        Http::assertSentCount(1);
    } finally {
        DB::purge('sync_contention');
        DB::setDefaultConnection($originalConnection);
        $writer = null;

        foreach (glob($database.'*') as $file) {
            unlink($file);
        }
    }
})->with(['configured locking' => false, 'retry after a stale read snapshot' => true]);

it('applies assistant preferences and preserves reminder options in the next local sync snapshot', function (): void {
    $id = AppPreference::ID;
    $options = ['breakfast' => ['days' => [1, 3, 5]], 'supplements' => ['enabled' => true, 'name' => 'Creatine', 'time' => '09:00', 'days' => [1, 2, 3, 4, 5, 6, 7]]];
    $bridge = new MealReminderBridge(fn (string $method, string $payload): string => json_encode(['status' => 'configured']));
    app()->instance(MealReminderBridge::class, $bridge);
    Http::fake(['*/sync' => Http::response([
        'acknowledged' => [], 'changes' => [[
            'type' => 'app_preferences', 'id' => $id, 'updated_at' => '2026-12-05T12:00:00Z', 'deleted' => false,
            'data' => ['weight_unit' => 'lb', 'weight_display_unit' => 'st_lb', 'height_unit' => 'cm', 'reminder_options' => $options],
        ]], 'cursor' => 1, 'has_more' => false,
    ])]);

    expect(app(BuffSyncService::class)->sync()->successful())->toBeTrue();
    $preferences = AppPreference::current();
    expect($preferences->displayWeightUnit())->toBe('st_lb')
        ->and($preferences->reminders()['supplements']['name'])->toBe('Creatine');
    $preferences->update(['eat_back' => 'half']);
    expect(SyncOutbox::query()->where('record_id', $id)->sole()->payload)
        ->toMatchArray(['weight_display_unit' => 'st_lb', 'reminder_options' => $options]);
});

it('applies an assistant body profile to the app singleton used by settings', function (): void {
    Http::fake(['*/sync' => Http::response([
        'acknowledged' => [], 'changes' => [[
            'type' => 'body_profiles', 'id' => BodyProfile::ID, 'updated_at' => '2026-12-05T12:00:00Z', 'deleted' => false,
            'data' => ['height_cm' => 180, 'age' => 30, 'sex' => 'male', 'activity_level' => 'active'],
        ]], 'cursor' => 1, 'has_more' => false,
    ])]);

    expect(app(BuffSyncService::class)->sync()->successful())->toBeTrue();

    expect(BodyProfile::current()->age)->toBe(30)
        ->and(BodyProfile::query()->count())->toBe(1);
});
