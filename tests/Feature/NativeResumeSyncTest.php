<?php

use App\Services\BuffCredentialStore;
use App\Services\BuffSyncService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;
use Native\Mobile\AsyncTask;
use Native\Mobile\Edge\NativeComponent;
use Native\Mobile\Support\Lane;

it('runs native resume sync on the background lane and returns its task id', function (): void {
    Http::preventStrayRequests();
    Http::fake(['*/sync' => Http::response(['changes' => [], 'acknowledged' => [], 'cursor' => 1, 'has_more' => false])]);
    app(BuffCredentialStore::class)->store('sync-token', ['id' => '10000000-0000-4000-8000-000000000001']);
    $async = AsyncTask::fake();

    try {
        $response = $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
            ->withSession(['buff.native_navigation' => true])
            ->postJson('/sync/resume', ['background' => true]);

        $response->assertAccepted()->assertJsonPath('task_id', $async->dispatched[0]['id']);
        $async->assertDispatchedTimes(1);
        Http::assertSentCount(1);
        $this->assertDatabaseHas('sync_states', ['cursor' => 1, 'last_error' => null]);
    } finally {
        AsyncTask::clearFake();
    }
});

it('keeps browser and offline resume requests synchronous', function (bool $native, bool $online): void {
    Http::preventStrayRequests();
    $async = AsyncTask::fake();

    try {
        if ($native) {
            $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
                ->withSession(['buff.native_navigation' => true]);
        }
        $response = $this->withHeader('X-Buff-Online', $online ? 'true' : 'false')
            ->postJson('/sync/resume', ['background' => true]);

        if ($online) {
            $response->assertUnauthorized()->assertJsonPath('status', 'Unauthenticated');
        } else {
            $response->assertOk()->assertJsonPath('skipped', 'offline');
        }
        $async->assertNotDispatched();
        Http::assertNothingSent();
    } finally {
        AsyncTask::clearFake();
    }
})->with([[false, true], [true, false]]);

it('returns a retryable failure when the native background lane cannot start', function (): void {
    Http::preventStrayRequests();

    $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
        ->withSession(['buff.native_navigation' => true])
        ->postJson('/sync/resume', ['background' => true])
        ->assertServiceUnavailable()->assertJsonPath('message', 'Background sync could not start.');

    Http::assertNothingSent();
});

it('syncs fresh-install defaults in the background only when online', function (bool $online): void {
    Http::preventStrayRequests();
    Http::fake(['*/sync' => Http::response(['changes' => [], 'acknowledged' => [], 'cursor' => 1, 'has_more' => false])]);
    app(BuffCredentialStore::class)->store('sync-token', ['id' => '10000000-0000-4000-8000-000000000001']);
    $async = AsyncTask::fake();
    NativeComponent::restoreActive(null);
    Lane::dedicateToWebView();

    try {
        $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
            ->withSession(['buff.native_navigation' => true])
            ->withHeader('X-Buff-Online', $online ? 'true' : 'false')
            ->get('/progress')
            ->assertOk()->assertInertia(fn (Assert $page) => $page->component('Progress')->where('latest', null)->has('history', 0));

        $async->assertDispatchedTimes($online ? 1 : 0);
        Http::assertSentCount($online ? 1 : 0);
        $this->assertDatabaseCount('body_profiles', 1);
        $this->assertDatabaseCount('app_preferences', 1);
    } finally {
        AsyncTask::clearFake();
        Lane::reset();
    }
})->with([true, false]);

it('drops background sync if the account changes before the task runs', function (): void {
    Http::preventStrayRequests();
    $credentials = app(BuffCredentialStore::class);
    $credentials->store('first-token', ['id' => 'first-account']);
    $task = app(BuffSyncService::class)->backgroundTask(resume: true);
    $credentials->store('second-token', ['id' => 'second-account']);
    $async = AsyncTask::fake();

    try {
        expect($task->start())->toBeTrue();

        $async->assertDispatchedTimes(1);
        Http::assertNothingSent();
    } finally {
        AsyncTask::clearFake();
    }
});

it('returns pagination and lock contention through native completion results', function (): void {
    Http::preventStrayRequests();
    Http::fake(['*/sync' => Http::response(['changes' => [], 'acknowledged' => [], 'cursor' => 500, 'has_more' => true])]);
    app(BuffCredentialStore::class)->store('sync-token', ['id' => 'account']);
    $async = AsyncTask::fake();
    $lock = Cache::lock('buff-sync', 120);

    try {
        $result = null;
        app(BuffSyncService::class)->backgroundTask(resume: true)
            ->finished(function (array $data) use (&$result): void {
                $result = $data;
            })->start();
        expect($result)->toMatchArray(['status' => 'Success', 'cursor' => 500, 'has_more' => true]);
        Http::assertSentCount(1);

        $lock->get();
        app(BuffSyncService::class)->backgroundTask(resume: true)
            ->finished(function (array $data) use (&$result): void {
                $result = $data;
            })->start();
        expect($result)->toBe(['status' => 'Success', 'busy' => true]);
        Http::assertSentCount(1);
    } finally {
        $lock->release();
        AsyncTask::clearFake();
    }
});
