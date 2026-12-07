<?php

use BlessedZulu\NativePhpAdmob\Contracts\Bridge;
use BlessedZulu\NativePhpAdmob\Support\FakeBridge;

it('keeps ads disabled while allowing privacy policy setup', function (): void {
    config()->set('admob.enabled', false);
    $bridge = new FakeBridge;
    $this->app->instance(Bridge::class, $bridge);
    $this->app->forgetInstance('admob');

    $this->postJson('/_admob/call', [
        'kind' => 'lifecycle',
        'action' => 'enabled',
    ])->assertOk()
        ->assertJsonPath('enabled', false);

    $this->postJson('/_admob/call', [
        'kind' => 'lifecycle',
        'action' => 'configurePolicy',
        'under_age_of_consent' => true,
        'non_personalized' => true,
        'max_content_rating' => 'T',
    ])->assertOk()
        ->assertJsonPath('ok', true);

    $this->postJson('/_admob/call', [
        'kind' => 'lifecycle',
        'action' => 'initialize',
    ])->assertUnprocessable()
        ->assertJsonPath('error', 'admob_disabled');

    $this->postJson('/_admob/call', [
        'kind' => 'ad',
        'format' => 'interstitial',
        'slot' => 'unused',
        'action' => 'load',
    ])->assertUnprocessable()
        ->assertJsonPath('error', 'invalid_ad_request');

    $this->postJson('/_admob/call', [
        'kind' => 'ad',
        'format' => 'banner',
        'slot' => 'another_slot',
        'action' => 'load',
    ])->assertUnprocessable()
        ->assertJsonPath('error', 'invalid_ad_request');

    expect($bridge->calls)->toBe([[
        'method' => 'Admob.ConfigurePolicy',
        'params' => [
            'under_age_of_consent' => true,
            'non_personalized' => true,
            'max_content_rating' => 'T',
        ],
    ]]);
});

it('leaves banner consent enforcement to the native bridge', function (): void {
    config()->set('admob.enabled', true);
    config()->set('admob.test_mode', true);
    $bridge = new FakeBridge;
    $this->app->instance(Bridge::class, $bridge);
    $this->app->forgetInstance('admob');

    $this->postJson('/_admob/call', [
        'kind' => 'ad',
        'format' => 'banner',
        'slot' => 'app_shell',
        'action' => 'show',
        'position' => 'bottom',
        'offset' => 0,
    ])->assertOk();

    expect($bridge->calls)->toContain([
        'method' => 'Admob.ShowBanner',
        'params' => [
            'slot' => 'app_shell',
            'format' => 'banner',
            'unit_id' => 'ca-app-pub-3940256099942544/6300978111',
            'position' => 'bottom',
            'offset' => 0,
            'safe_area' => true,
            'right_inset' => 0,
        ],
    ]);
});

it('passes the content clearance to banner sizing and positioning', function (string $action, string $method): void {
    config()->set('admob.enabled', true);
    config()->set('admob.test_mode', true);
    $bridge = new FakeBridge;
    $this->app->instance(Bridge::class, $bridge);
    $this->app->forgetInstance('admob');

    $this->postJson('/_admob/call', [
        'kind' => 'ad',
        'format' => 'banner',
        'slot' => 'app_shell',
        'action' => $action,
        'right_inset' => 87.5,
    ])->assertOk();

    $call = collect($bridge->calls)->firstWhere('method', $method);

    expect($call['params']['right_inset'])->toBe(88);
})->with([
    'load' => ['load', 'Admob.LoadBanner'],
    'show' => ['show', 'Admob.ShowBanner'],
]);

it('rejects invalid banner clearance without calling the native bridge', function (mixed $inset): void {
    $bridge = new FakeBridge;
    $this->app->instance(Bridge::class, $bridge);
    $this->app->forgetInstance('admob');

    $this->postJson('/_admob/call', [
        'kind' => 'ad',
        'format' => 'banner',
        'slot' => 'app_shell',
        'action' => 'load',
        'right_inset' => $inset,
    ])->assertUnprocessable()->assertJsonPath('error', 'invalid_right_inset');

    expect($bridge->calls)->toBeEmpty();
})->with([-1, 10001, 'invalid', null]);

it('uses the iOS adaptive demo unit when loading a test banner on iOS', function (): void {
    config()->set('admob.enabled', true);
    config()->set('admob.test_mode', true);
    $bridge = (new FakeBridge)->setPlatform('ios');
    $this->app->instance(Bridge::class, $bridge);
    $this->app->forgetInstance('admob');

    $this->postJson('/_admob/call', [
        'kind' => 'ad',
        'format' => 'banner',
        'slot' => 'app_shell',
        'action' => 'load',
    ])->assertOk();

    $bridge->assertCalled('Admob.LoadBanner', fn (array $params): bool => $params['unit_id'] === 'ca-app-pub-3940256099942544/2435281174');
});

it('limits rewarded bridge access to the configured scan placement and an opaque attempt ID', function (): void {
    config()->set('admob.enabled', true);
    config()->set('admob.test_mode', true);
    config()->set('admob.rewarded_scans_enabled', true);
    $bridge = (new FakeBridge)->setPlatform('ios');
    $this->app->instance(Bridge::class, $bridge);
    $this->app->forgetInstance('admob');
    $id = '10000000-0000-4000-8000-000000000001';
    $body = ['kind' => 'ad', 'format' => 'rewarded', 'slot' => 'meal_scan', 'action' => 'load', 'custom_data' => $id];
    $this->postJson('/_admob/call', [...$body, 'custom_data' => 'private@example.com'])->assertUnprocessable()->assertJsonPath('error', 'invalid_reward_data');
    $bridge->assertNotCalled('Admob.LoadRewarded');
    $this->postJson('/_admob/call', $body)->assertOk();
    $bridge->assertCalled('Admob.LoadRewarded', fn (array $params): bool => $params['custom_data'] === $id
        && $params['unit_id'] === 'ca-app-pub-3940256099942544/1712485313');
    $this->postJson('/_admob/call', [...$body, 'action' => 'show'])->assertOk();
    $bridge->assertCalled('Admob.ShowRewarded', fn (array $params): bool => $params['custom_data'] === $id);
    config()->set('admob.rewarded_scans_enabled', false);
    $this->postJson('/_admob/call', $body)->assertUnprocessable()->assertJsonPath('error', 'rewarded_scans_disabled');
});
