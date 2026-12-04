<?php

use App\Http\Middleware\EnsureBuffAccount;
use App\Services\BuffCredentialStore;
use Inertia\Testing\AssertableInertia as Assert;

it('returns 404 for developer tools when disabled', function (): void {
    config(['buff.dev_tools_enabled' => false]);

    $this->get('/dev')->assertNotFound();
});

it('renders developer tools when enabled', function (): void {
    config(['buff.dev_tools_enabled' => true]);

    $this->get('/dev')->assertInertia(fn (Assert $page) => $page
        ->component('Dev')
        ->where('buff.dev_url', '/dev')
    );
});

it('shares the header link only when developer tools are enabled', function (bool $enabled, ?string $url): void {
    config(['buff.dev_tools_enabled' => $enabled]);

    $this->get('/settings/appearance')->assertInertia(fn (Assert $page) => $page
        ->where('buff.dev_url', $url)
    );
})->with([
    'disabled' => [false, null],
    'enabled' => [true, '/dev'],
]);

it('requires a signed in account even when developer tools are enabled', function (): void {
    config(['buff.dev_tools_enabled' => true]);
    $this->withMiddleware(EnsureBuffAccount::class);
    app(BuffCredentialStore::class)->clearToken();

    $this->get('/dev')->assertRedirect(route('account.login'));
});

it('does not expose the removed progress header prototype', function (): void {
    config(['buff.dev_tools_enabled' => false]);

    $this->get('/prototypes/progress-header')->assertNotFound();

    config(['buff.dev_tools_enabled' => true]);

    $this->get('/prototypes/progress-header')->assertNotFound();
});
