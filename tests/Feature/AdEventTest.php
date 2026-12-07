<?php

use App\Http\Middleware\EnsureBuffAccount;
use App\Models\PendingAnalyticsEvent;
use App\Services\AnalyticsEventService;
use App\Services\BuffCredentialStore;
use Illuminate\Support\Facades\Http;

it('queues only ad diagnostics and app version then syncs them without health data', function (): void {
    app(BuffCredentialStore::class)->store('test-token', ['id' => 'account-one', 'email_verified' => true]);
    config()->set('nativephp.version', '2.4.0');
    config()->set('nativephp.version_code', 24);
    config()->set('admob.test_mode', true);
    Http::preventStrayRequests();
    $accept = false;
    Http::fake(['*/analytics/events' => function () use (&$accept) {
        return $accept ? Http::response(['accepted' => 1]) : Http::response(['message' => 'Offline'], 503);
    }]);
    $this->postJson('/ad-events', ['event' => 'impression', 'placement' => 'workouts', 'format' => 'banner', 'platform' => 'ios', 'meal_name' => 'Private'])
        ->assertOk();
    Http::assertNothingSent();
    $event = PendingAnalyticsEvent::query()->sole();
    expect($event->name)->toBe('ad_impression')->and($event->metadata)->toBe([
        'placement' => 'workouts', 'format' => 'banner', 'platform' => 'ios',
        'app_version' => '2.4.0', 'app_build' => '24', 'test_mode' => true,
    ]);
    $accept = true;
    app(AnalyticsEventService::class)->flush();
    Http::assertSent(fn ($request): bool => $request['events'][0]['metadata']['placement'] === 'workouts'
        && ! isset($request['events'][0]['metadata']['meal_name']));
    $this->assertDatabaseEmpty('pending_analytics_events');
});

it('requires a signed in account and rejects arbitrary events and placements', function (): void {
    $this->withMiddleware(EnsureBuffAccount::class);
    $this->postJson('/ad-events', ['event' => 'impression'])->assertRedirect(route('account.login'));
    app(BuffCredentialStore::class)->store('test-token', ['id' => 'account-one', 'email_verified' => true]);
    $this->postJson('/ad-events', ['event' => 'private_data', 'placement' => 'settings', 'platform' => 'web', 'format' => 'popup'])->assertUnprocessable()
        ->assertJsonValidationErrors(['event', 'placement', 'platform', 'format']);
    $this->assertDatabaseEmpty('pending_analytics_events');
});

it('hides rewarded offers until both the switch and platform ad unit are configured', function (): void {
    app(BuffCredentialStore::class)->store('test-token', ['id' => 'account-one', 'email_verified' => true]);
    Http::preventStrayRequests();
    config()->set('admob.rewarded_scans_enabled', false);
    $this->getJson('/rewarded-scans?platform=ios')->assertOk()->assertExactJson(['available' => false]);
    config()->set('admob.rewarded_scans_enabled', true);
    config()->set('admob.enabled', true);
    config()->set('admob.slots.rewarded.meal_scan.ios', null);
    $this->postJson('/rewarded-scans', ['platform' => 'ios'])->assertOk()->assertExactJson(['available' => false]);
    Http::assertNothingSent();
});

it('proxies reward status and opt-in requests using the account token', function (): void {
    app(BuffCredentialStore::class)->store('reward-token', ['id' => 'account-one', 'email_verified' => true]);
    config()->set('admob.enabled', true);
    config()->set('admob.rewarded_scans_enabled', true);
    config()->set('admob.slots.rewarded.meal_scan.ios', 'ca-app-pub-1234567890123456/1234567890');
    Http::preventStrayRequests();
    $id = '10000000-0000-4000-8000-000000000001';
    Http::fake(['*/rewarded-scans*' => Http::response(['available' => true, 'id' => $id, 'verified' => false])]);
    $this->getJson('/rewarded-scans?platform=ios')->assertOk()->assertJsonPath('id', $id)->assertJsonPath('verified', false);
    $this->postJson('/rewarded-scans', ['platform' => 'ios', 'verified' => true])->assertOk()->assertJsonPath('verified', false);
    Http::assertSent(fn ($request): bool => $request->method() === 'GET' && $request['platform'] === 'ios' && $request->hasHeader('Authorization', 'Bearer reward-token'));
    Http::assertSent(fn ($request): bool => $request->method() === 'POST' && $request->data() === ['platform' => 'ios']);
    Http::assertSentCount(2);
});
