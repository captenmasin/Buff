<?php

use App\Http\Middleware\EnsureBuffAccount;
use App\Services\BuffCredentialStore;
use Inertia\Testing\AssertableInertia as Assert;

it('returns 404 for developer tools when disabled', function (): void {
    config(['buff.dev_tools_enabled' => false]);

    $this->get('/dev')->assertNotFound();
});

it('returns 404 for developer tools even with the old flag enabled', function (): void {
    config(['buff.dev_tools_enabled' => true]);

    $this->get('/dev')->assertNotFound();
});

it('does not share a developer tools link', function (): void {
    config(['buff.dev_tools_enabled' => true]);

    $this->get('/settings/appearance')->assertInertia(fn (Assert $page) => $page
        ->missing('buff.dev_url')
    );
});

it('returns 404 for developer tools when signed out', function (): void {
    $this->withMiddleware(EnsureBuffAccount::class);
    app(BuffCredentialStore::class)->clearToken();

    $this->get('/dev')->assertNotFound();
});

it('does not expose the removed progress header prototype', function (): void {
    config(['buff.dev_tools_enabled' => false]);

    $this->get('/prototypes/progress-header')->assertNotFound();

    config(['buff.dev_tools_enabled' => true]);

    $this->get('/prototypes/progress-header')->assertNotFound();
});
