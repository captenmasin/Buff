<?php

use App\Http\Middleware\EnsureBuffAccount;
use App\Models\PendingAnalyticsEvent;
use App\Services\BuffCredentialStore;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function (): void {
    config()->set('buff.plus_enabled', false);
    $this->withMiddleware(EnsureBuffAccount::class);
    Http::preventStrayRequests();
});

it('grants Plus to cached accounts only while the override is enabled', function (): void {
    storeSubscriptionAccount();
    config()->set('buff.plus_enabled', true);

    $this->get('/settings/subscription')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('buff.account.subscription.entitled', true)
            ->where('buff.account.subscription.override_enabled', true)
            ->where('buff.account.subscription.expires_at', null));

    config()->set('buff.plus_enabled', false);
    app()->forgetInstance(BuffCredentialStore::class);

    expect(app(BuffCredentialStore::class)->account()['subscription']['entitled'])->toBeFalse();
});

it('refreshes overridden Plus access without contacting the subscription provider', function (): void {
    storeSubscriptionAccount();
    config()->set('buff.plus_enabled', true);

    $this->postJson('/subscription/refresh')
        ->assertOk()
        ->assertJsonPath('data.subscription.entitled', true)
        ->assertJsonPath('data.subscription.override_enabled', true);

    Http::assertNothingSent();
});

it('requires a signed-in Buff account', function (): void {
    $this->get('/settings/subscription')->assertRedirect('/account/login');
    $this->postJson('/subscription/refresh')->assertRedirect('/account/login');
    $this->postJson('/subscription/prompt-seen')->assertRedirect('/account/login');
    $this->postJson('/subscription/checkout-started', ['kind' => 'monthly'])->assertRedirect('/account/login');
});

it('renders the subscription settings page for a signed-in account', function (): void {
    storeSubscriptionAccount();

    $this->get('/settings/subscription')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Settings/Subscription'));
});

it('records the chosen checkout plan without accepting arbitrary event names', function (): void {
    storeSubscriptionAccount();
    Http::fake(['*/sync' => Http::failedConnection()]);

    $this->postJson('/subscription/checkout-started', ['kind' => 'monthly'])->assertNoContent();
    $this->postJson('/subscription/checkout-started', ['kind' => 'annual'])->assertNoContent();
    $this->postJson('/subscription/checkout-started', ['kind' => 'other'])
        ->assertUnprocessable()->assertJsonValidationErrors('kind');

    expect(PendingAnalyticsEvent::query()->pluck('name')->all())
        ->toEqualCanonicalizing(['subscription_checkout_started_monthly', 'subscription_checkout_started_annual']);
});

it('refreshes from the API without trusting client entitlement fields', function (): void {
    storeSubscriptionAccount();
    Http::fake(['*/subscription/refresh' => Http::response([
        'data' => [
            ...subscriptionAccount(),
            'subscription' => [
                'entitled' => true,
                'expires_at' => '2026-09-29T12:00:00.000000Z',
                'product_id' => 'monthly-product',
                'store' => 'app_store',
                'management_url' => 'https://apps.apple.com/account/subscriptions',
            ],
        ],
    ])]);

    $this->postJson('/subscription/refresh', [
        'entitled' => false,
        'expires_at' => null,
        'receipt' => 'untrusted',
    ])->assertOk()
        ->assertJsonPath('data.subscription.entitled', true);

    expect(app(BuffCredentialStore::class)->account()['subscription']['product_id'])->toBe('monthly-product');
    Http::assertSent(fn (ClientRequest $request): bool => str_ends_with($request->url(), '/subscription/refresh')
        && $request->data() === []);
});

it('preserves cached state and normalized provider failures', function (): void {
    storeSubscriptionAccount();
    Http::fake(['*/subscription/refresh' => Http::response([
        'message' => 'Subscriptions are temporarily unavailable.',
        'code' => 'subscription_unavailable',
    ], 503)]);

    $this->postJson('/subscription/refresh')
        ->assertStatus(503)
        ->assertJsonPath('code', 'subscription_unavailable')
        ->assertJsonPath('message', 'Subscriptions are temporarily unavailable.');

    expect(app(BuffCredentialStore::class)->account()['subscription']['expires_at'])->toBeNull();
});

it('passes through the account-wide prompt claim without trusting client fields', function (bool $claimed): void {
    storeSubscriptionAccount();
    Http::fake(['*/subscription/prompt-seen' => Http::response(['claimed' => $claimed])]);

    $this->postJson('/subscription/prompt-seen', ['claimed' => true])
        ->assertOk()
        ->assertJsonPath('claimed', $claimed);

    Http::assertSent(fn (ClientRequest $request): bool => str_ends_with($request->url(), '/subscription/prompt-seen')
        && $request->data() === []);
})->with([
    'first claim' => [true],
    'already claimed' => [false],
]);

it('returns provider failures so the prompt can retry later', function (): void {
    storeSubscriptionAccount();
    Http::fake(['*/subscription/prompt-seen' => Http::response([
        'message' => 'Subscriptions are temporarily unavailable.',
        'code' => 'subscription_unavailable',
    ], 503)]);

    $this->postJson('/subscription/prompt-seen')
        ->assertStatus(503)
        ->assertJsonPath('code', 'subscription_unavailable');
});

/** @return array<string, mixed> */
function subscriptionAccount(): array
{
    return [
        'id' => '1',
        'name' => 'Mason',
        'email' => 'mason@example.com',
        'timezone' => 'Europe/London',
        'email_verified' => true,
        'revenuecat_app_user_id' => '10000000-0000-4000-8000-000000000001',
        'subscription' => [
            'entitled' => false,
            'expires_at' => null,
            'product_id' => null,
            'store' => null,
            'management_url' => null,
        ],
    ];
}

function storeSubscriptionAccount(): void
{
    app(BuffCredentialStore::class)->store('subscription-token', subscriptionAccount());
}
