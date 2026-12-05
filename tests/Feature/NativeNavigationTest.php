<?php

use App\Events\NativeNavigationChanged;
use App\NativeComponents\Layouts\AppLayout;
use App\NativeComponents\NavigationShell;
use Illuminate\Support\Facades\Event;
use Inertia\Testing\AssertableInertia as Assert;
use Native\Mobile\Edge\NativeComponent;
use Native\Mobile\Icon\Svg\NormalisedSvgWriter;
use Native\Mobile\Icon\Svg\SvgParser;
use Native\Mobile\Support\Lane;
use Native\Mobile\Testing\Native;
use Symfony\Component\Process\PhpProcess;

it('renders iOS tabs and keeps the web content inside the native shell', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->assertHasTabBar()
        ->assertHasTab('Home')->assertHasTab('Progress')->assertHasTab('Workouts')
        ->assertElement('bottom_nav_item', fn (array $node): bool => $node['props']['label'] === 'Add'
            && $node['props']['url'] === '' && ! $node['props']['active'])
        ->assertMissingElement('pressable')
        ->assertMissingElement('bottom_nav_item', fn (array $node): bool => ($node['props']['label'] ?? null) === 'Settings')
        ->assertTabBarHidden()
        ->assertElement('webview', fn (array $node): bool => $node['props']['php']
            && $node['props']['fullscreen']
            && $node['props']['src'] === '/?native_shell=1&native_view=0')
        ->assertElement('native_root_tabs', fn (array $node): bool => $node['props']['tab_presentation_id'] === 'buff:glass'
            && json_decode($node['props']['tab_presentation_configuration'], true)['selectedColor'] === '#0F1125'
            && $node['props']['active_color'] === '#0F1125'
            && $node['props']['edge_blur'] === 'none'
            && ! isset($node['props']['background_color']));
});

it('uses bundled Phosphor icons for iOS navigation and the separate add button', function (string $label, string $icon): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => false])
        ->assertElement('bottom_nav_item', fn (array $node): bool => $node['props']['label'] === $label
            && $node['props']['icon'] === 'custom:'.$icon);

    $path = resource_path('icons/'.$icon.'.svg');
    $svg = NormalisedSvgWriter::write(SvgParser::parse(file_get_contents($path), $path));

    expect($svg)->toContain('width="24"', 'height="24"');

    if ($icon !== 'add') {
        expect($svg)->toContain('fill-opacity="0.2"');
    } else {
        expect($svg)->not->toContain('fill-opacity="0.2"');
    }
})->with([
    'Home' => ['Home', 'home'],
    'Progress' => ['Progress', 'progress'],
    'Workouts' => ['Workouts', 'workouts'],
    'Add' => ['Add', 'add'],
]);

it('tints the selected iOS tab acid green in dark mode', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => true])
        ->assertElement('native_root_tabs', fn (array $node): bool => $node['props']['active_color'] === '#B6FF51'
            && json_decode($node['props']['tab_presentation_configuration'], true)['selectedColor'] === '#B6FF51');
});

it('keeps native tab selection and visibility aligned with the web page and overlays', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class)
        ->emitNative(NativeNavigationChanged::class, ['path' => '/progress', 'visible' => true, 'dark' => true, 'date' => '2026-11-30', 'view_id' => 0])
        ->assertTabBarVisible()->assertTabActive('Progress')->assertSet('dark', true)
        ->emitNative(NativeNavigationChanged::class, ['path' => '/settings', 'visible' => true, 'dark' => false])
        ->assertTabBarHidden()->assertTabActive('Progress')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/settings/goals', 'visible' => true, 'dark' => false])
        ->assertTabBarHidden()->assertTabActive('Progress')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => false, 'dark' => false])
        ->assertTabBarHidden()->assertTabActive('Home');
});

it('opens each destination through the native tab callbacks', function (string $label, string $path): void {
    Native::test(NavigationShell::class, layout: AppLayout::class)
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => false, 'view_id' => 0])
        ->tap($label)
        ->assertSet('source', $path.'?native_shell=1&native_view=1');
})->with(['Home' => ['Home', '/'], 'Progress' => ['Progress', '/progress'], 'Workouts' => ['Workouts', '/workouts']]);

it('opens the existing add chooser with the selected day', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/progress', 'visible' => true, 'dark' => false, 'date' => '2026-11-30'])
        ->tap('Add')
        ->assertTabActive('Progress')
        ->assertSet('source', '/add?date=2026-11-30&native_shell=1&native_view=2');
});

it('hides the iOS glass navigation and add action on settings and overlays', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->assertTabBarHidden()
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => false])
        ->assertTabBarVisible()->assertHasTab('Add')
        ->assertAccessible()
        ->emitNative(NativeNavigationChanged::class, ['path' => '/settings', 'visible' => true, 'dark' => false])
        ->assertTabBarHidden()
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => false, 'dark' => false])
        ->assertTabBarHidden();
});

it('keeps the meal when reopening the iOS add chooser and clears it after leaving food logging', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/add', 'url' => '/add?mode=food&meal=lunch', 'visible' => true, 'dark' => false, 'date' => '2026-11-30', 'viewId' => 0])
        ->tap('Add')
        ->assertSet('source', '/add?date=2026-11-30&meal=lunch&native_shell=1&native_view=1')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => false, 'date' => '2026-11-30', 'viewId' => 1])
        ->tap('Add')
        ->assertSet('source', '/add?date=2026-11-30&native_shell=1&native_view=2');
});

it('does not let browser query parameters hide the web navigation', function (): void {
    $this->get('/account/login?native_shell=1')->assertDontSee('data-native-navigation');
    $this->postJson('/native/navigation', ['path' => '/', 'visible' => true, 'dark' => false, 'view_id' => 0])->assertForbidden();
});

it('enables native navigation for embedded native requests across page loads', function (): void {
    NativeComponent::restoreActive(null);
    Lane::dedicateToWebView();
    try {
        $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
            ->get('/account/login?native_shell=1')->assertSee('data-native-navigation');
        $this->get('/account/login')->assertSee('data-native-navigation');
    } finally {
        Lane::reset();
    }
});

it('sends validated navigation state from the embedded web view to the live native shell', function (): void {
    Event::fake([NativeNavigationChanged::class]);
    $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'ios'])
        ->withSession(['buff.native_navigation' => true])
        ->postJson('/native/navigation', ['path' => '/progress', 'visible' => true, 'dark' => true, 'date' => '2026-11-30', 'view_id' => 0])
        ->assertNoContent();
    Event::assertDispatched(NativeNavigationChanged::class, fn ($event): bool => $event->path === '/progress'
        && $event->visible && $event->dark && $event->date === '2026-11-30');
});

it('rejects malformed navigation state before broadcasting it', function (array $input, string $error): void {
    Event::fake([NativeNavigationChanged::class]);
    $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'ios'])
        ->withSession(['buff.native_navigation' => true])
        ->postJson('/native/navigation', [...['path' => '/', 'visible' => true, 'dark' => false, 'view_id' => 0], ...$input])
        ->assertUnprocessable()->assertJsonValidationErrors($error);
    Event::assertNotDispatched(NativeNavigationChanged::class);
})->with([
    'external URL' => [['path' => '//example.com'], 'path'],
    'invalid date' => [['date' => 'tomorrow'], 'date'],
    'invalid visibility' => [['visible' => 'sometimes'], 'visible'],
]);

it('ignores late state updates from a previously displayed web view', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class)
        ->call('workouts')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/workouts', 'visible' => true, 'dark' => false, 'viewId' => 1])
        ->assertTabActive('Workouts')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => true, 'viewId' => 0])
        ->assertTabActive('Workouts')->assertSet('dark', false);
});

it('opens shortcuts in the existing native shell without dropping its navigation', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class)
        ->emitNative('__deeplink', ['uri' => '/add?mode=food&scan=1'])
        ->assertSet('source', '/add?mode=food&scan=1&native_shell=1&native_view=1')
        ->assertNoNavigation();
});

it('forwards Android back to the active embedded page', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'android')
        ->call('onBackPressed')
        ->assertNativeCalled('BuffNavigation.Back');
});

it('forwards Android back using the required device bridge arguments', function (): void {
    $process = new PhpProcess(<<<'PHP'
<?php
function nativephp_call(string $method, string $parameters): ?string
{
    echo json_encode(['method' => $method, 'parameters' => $parameters], JSON_THROW_ON_ERROR);

    return null;
}

require 'vendor/autoload.php';
(new App\NativeComponents\NavigationShell)->onBackPressed();
PHP, base_path());

    $process->mustRun();

    expect(json_decode($process->getOutput(), true, flags: JSON_THROW_ON_ERROR))
        ->toBe(['method' => 'BuffNavigation.Back', 'parameters' => '{}']);
});

it('routes cold native page links through the native shell', function (): void {
    $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
        ->withHeaders(['Accept' => 'text/html'])
        ->get('/add?mode=workout')
        ->assertRedirect('/native?destination=%2Fadd%3Fmode%3Dworkout');
});

it('keeps iOS food links in the selected tab without reloading the web view', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/add', 'url' => '/add?mode=food&scan=1', 'visible' => true, 'dark' => false])
        ->assertTabActive('Home')
        ->assertSet('source', '/?native_shell=1&native_view=0');
});

it('keeps iOS Settings in the current web view so Back can return to Workouts', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/workouts', 'url' => '/workouts?date=2026-11-30', 'visible' => true, 'dark' => false])
        ->assertTabActive('Workouts')->assertTabBarVisible()
        ->assertSet('source', '/workouts?date=2026-11-30&native_shell=1&native_view=1')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/settings', 'visible' => true, 'dark' => false, 'viewId' => 1])
        ->assertTabActive('Workouts')->assertTabBarHidden()
        ->assertSet('source', '/workouts?date=2026-11-30&native_shell=1&native_view=1')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/workouts', 'visible' => true, 'dark' => false, 'viewId' => 1])
        ->assertTabActive('Workouts')->assertTabBarVisible()
        ->assertSet('viewId', 1);
});

it('applies explicit appearance changes to the native controls', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class)
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => true, 'appearance' => 'dark'])
        ->assertNativeCalled('System.SetAppearance', fn (array $parameters): bool => $parameters['mode'] === 'dark');
});

it('loads the requested destination when a cold shortcut enters the native shell', function (): void {
    Native::visit('/native?destination=%2Fadd%3Fmode%3Dworkout', platform: 'android')
        ->assertElement('webview', fn (array $node): bool => $node['props']['src'] === '/add?mode=workout&native_shell=1&native_view=1'
            && ! ($node['props']['fullscreen'] ?? false))
        ->assertMissingElement('native_root_tabs');
});

it('keeps embedded navigation working after logout replaces the session', function (): void {
    NativeComponent::restoreActive(null);
    Lane::dedicateToWebView();
    try {
        $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
            ->get('/account/login?native_shell=1&native_view=7')
            ->assertSee('data-native-view="7"', false);
        $this->flushSession();
        $this->get('/account/login')->assertSee('data-native-view="7"', false);
    } finally {
        Lane::reset();
    }
});

it('keeps Android food logging in the same embedded view', function (string $entryPoint): void {
    Native::visit('/native', platform: 'android')
        ->assertMissingElement('native_root_tabs')
        ->emitNative(NativeNavigationChanged::class, [
            'path' => '/add', 'url' => '/add?mode=food&'.$entryPoint, 'visible' => true, 'dark' => false, 'viewId' => 0,
        ])
        ->assertElement('webview', fn (array $node): bool => $node['props']['src'] === '/?native_shell=1&native_view=0')
        ->assertNoNavigation();
})->with(['focus=search', 'scan=1']);

it('loads the requested food logging mode in the Android embedded runtime', function (string $entryPoint, bool $autoScan): void {
    NativeComponent::restoreActive(null);
    Lane::dedicateToWebView();
    try {
        $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
            ->get('/account/login?native_shell=1&native_view=0')
            ->assertSee('data-native-platform="android"', false);

        $this->get('/add?mode=food&date=2026-11-30&meal=lunch&'.$entryPoint)
            ->assertInertia(fn (Assert $page) => $page->component('Add')
                ->where('mode', 'food')->where('date', '2026-11-30')->where('meal', 'lunch')->where('autoScan', $autoScan));
    } finally {
        Lane::reset();
    }
})->with([['focus=search', false], ['scan=1', true]]);

it('returns native appearance to the system without pinning the tab container dark', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => true, 'appearance' => 'dark'])
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => true, 'appearance' => 'system'])
        ->assertNativeCalled('System.SetAppearance', fn (array $parameters): bool => $parameters['mode'] === 'system')
        ->assertElement('native_root_tabs', fn (array $node): bool => ! ($node['props']['dark'] ?? false));
});
