<?php

use App\Models\MealEntry;
use App\Services\BuffCredentialStore;
use Illuminate\Support\Facades\Http;
use Native\Mobile\AsyncTask;

it('loads native photo and subscription responses on the background lane', function (string $path, string $endpoint, string $method, array $payload): void {
    config(['buff.plus_enabled' => false]);
    Http::preventStrayRequests();
    Http::fake(['*/'.$endpoint => Http::response($payload)]);
    app(BuffCredentialStore::class)->store('photo-token', ['id' => 'account-a']);
    $async = AsyncTask::fake();

    try {
        $response = $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
            ->withSession(['buff.native_navigation' => true])
            ->json($method, $path.'?background=1');

        $response->assertAccepted()->assertJsonPath('task_id', $async->dispatched[0]['id']);
        $async->assertDispatchedTimes(1);
        $work = $async->dispatched[0]['work']['closure'];
        // Exercise the serialization boundary used by the device, including nested closures.
        $result = unserialize(serialize($work))();
        expect($result['status'])->toBe(200);
        expect($result['data'])->toMatchArray($payload);

        app(BuffCredentialStore::class)->store('other-token', ['id' => 'account-b']);
        expect(unserialize(serialize($work))()['status'])->toBe(401);
        Http::assertSentCount(2);
    } finally {
        AsyncTask::clearFake();
    }
})->with([
    'progress photos' => ['/progress/photos', 'progress-photos', 'GET', ['groups' => []]],
    'subscription' => ['/subscription/refresh', 'subscription/refresh', 'POST', ['data' => ['id' => 'account-a', 'subscription' => ['entitled' => false]]]],
]);

it('loads meal thumbnails in the background while preserving the photos payload', function (): void {
    Http::preventStrayRequests();
    app(BuffCredentialStore::class)->store('photo-token', ['id' => 'account-a']);
    $meal = MealEntry::withoutEvents(fn () => MealEntry::query()->create([
        'date' => '2026-12-04', 'meal_type' => 'lunch', 'source_type' => MealEntry::SOURCE_CUSTOM,
        'name' => 'Lunch', 'portion_quantity' => 1, 'portion_unit' => 'portion',
        'calories' => 400, 'protein_g' => 30, 'carbs_g' => 40, 'fat_g' => 13,
    ]));
    $photos = [['id' => 'photo', 'url' => 'https://example.test/photo.jpg']];
    Http::fake(['*/meals/'.$meal->id.'/photos' => Http::response(['photos' => $photos])]);
    $async = AsyncTask::fake();

    try {
        $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
            ->withSession(['buff.native_navigation' => true])
            ->getJson('/meals/'.$meal->id.'/photos?background=1')->assertAccepted();
        $async->assertDispatchedTimes(1);
        expect(($async->dispatched[0]['work']['closure'])()['data']['photos'])->toBe($photos);
    } finally {
        AsyncTask::clearFake();
    }
});

it('keeps browser photo reads synchronous and preserves cloud errors in background results', function (): void {
    Http::preventStrayRequests();
    Http::fake(['*/progress-photos' => Http::response(['message' => 'Please retry.', 'code' => 'rate_limited'], 429)]);
    app(BuffCredentialStore::class)->store('photo-token', ['id' => 'account-a']);
    $async = AsyncTask::fake();

    try {
        $this->getJson('/progress/photos?background=1')->assertStatus(429)->assertJsonPath('code', 'rate_limited');
        $async->assertNotDispatched();

        $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
            ->withSession(['buff.native_navigation' => true])
            ->getJson('/progress/photos?background=1')->assertAccepted();
        $async->assertDispatchedTimes(1);
        $result = ($async->dispatched[0]['work']['closure'])();
        expect($result['status'])->toBe(429)->and($result['data']['code'])->toBe('rate_limited');
    } finally {
        AsyncTask::clearFake();
    }
});

it('discards a subscription response if the account changes while it is loading', function (): void {
    config(['buff.plus_enabled' => false]);
    Http::preventStrayRequests();
    $credentials = app(BuffCredentialStore::class);
    $credentials->store('first-token', ['id' => 'account-a']);
    Http::fake(['*/subscription/refresh' => function () use ($credentials) {
        $credentials->store('second-token', ['id' => 'account-b']);

        return Http::response(['data' => ['id' => 'account-a', 'subscription' => ['entitled' => true]]]);
    }]);
    $async = AsyncTask::fake();

    try {
        $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
            ->withSession(['buff.native_navigation' => true])
            ->postJson('/subscription/refresh?background=1')->assertAccepted();

        $async->assertDispatchedTimes(1);
        expect(($async->dispatched[0]['work']['closure'])()['status'])->toBe(401);
        expect($credentials->account()['id'])->toBe('account-b')->and($credentials->token())->toBe('second-token');
    } finally {
        AsyncTask::clearFake();
    }
});
