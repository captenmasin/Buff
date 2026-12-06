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

it('uses matching custom glass tabs on iPad and opens Add in the selected destination', function (string $label, string $path): void {
    Native::fakeBridge()->respondTo('Device.GetInfo', ['info' => json_encode(['model' => 'iPad'])]);

    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->assertElement('native_root_tabs', fn (array $node): bool => $node['props']['tab_presentation_id'] === 'buff:glass'
            && json_decode($node['props']['tab_presentation_configuration'], true)['selectedColor'] === '#0F1125'
            && json_decode($node['props']['tab_presentation_configuration'], true)['selectedBackgroundColor'] === '#B6FF51')
        ->assertHasTab('Home')->assertHasTab('Workouts')->assertHasTab('Progress')
        ->assertHasTab('Add')
        ->assertElement('bottom_nav_item', fn (array $node): bool => $node['props']['label'] === $label
            && $node['props']['icon'] === 'custom:'.strtolower($label))
        ->assertMissingNavAction('add')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => false])
        ->assertTabBarVisible()
        ->tap($label)
        ->tap('Add')
        ->assertTabActive($label)
        ->assertNativeCalled('BuffNavigation.Navigate', fn (array $parameters): bool => $parameters === ['path' => $path, 'viewId' => 0])
        ->assertSet('source', '/?native_shell=1&native_view=0')
        ->assertNativeCalled('BuffNavigation.OpenAdd', fn (array $parameters): bool => $parameters['viewId'] === 0)
        ->assertAccessible();
})->with(['Home' => ['Home', '/'], 'Workouts' => ['Workouts', '/workouts'], 'Progress' => ['Progress', '/progress']]);

it('hides the iPad glass navigation on settings and overlays and restores it on return', function (): void {
    Native::fakeBridge()->respondTo('Device.GetInfo', ['info' => json_encode(['model' => 'iPad'])]);

    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->assertTabBarHidden()
        ->emitNative(NativeNavigationChanged::class, ['path' => '/workouts', 'visible' => true, 'dark' => false])
        ->assertTabBarVisible()->assertTabActive('Workouts')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/settings', 'visible' => false, 'dark' => false, 'viewId' => 0])
        ->assertTabBarHidden()
        ->emitNative(NativeNavigationChanged::class, ['path' => '/workouts', 'visible' => false, 'dark' => false, 'viewId' => 0])
        ->assertTabBarHidden()
        ->emitNative(NativeNavigationChanged::class, ['path' => '/workouts', 'visible' => true, 'dark' => false, 'viewId' => 0])
        ->assertTabBarVisible()->assertTabActive('Workouts');
});

it('keeps the custom iPhone navigation when device information identifies a phone or is unavailable', function (?string $info): void {
    Native::fakeBridge()->respondTo('Device.GetInfo', ['info' => $info]);

    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->assertElement('native_root_tabs', fn (array $node): bool => $node['props']['tab_presentation_id'] === 'buff:glass')
        ->assertHasTab('Add')
        ->assertMissingNavAction('add');
})->with([json_encode(['model' => 'iPhone']), null]);

it('renders iOS tabs and keeps the web content inside the native shell', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->assertHasTabBar()
        ->assertHasTab('Home')->assertHasTab('Progress')->assertHasTab('Workouts')
        ->assertElement('bottom_nav_item', fn (array $node): bool => $node['props']['label'] === 'Add'
            && $node['props']['url'] === '' && ! $node['props']['active'])
        ->assertMissingElement('pressable')
        ->assertElement('bottom_nav_item', fn (array $node): bool => $node['props']['label'] === 'Settings'
            && $node['props']['url'] === '' && ! $node['props']['active'])
        ->assertTabBarHidden()
        ->assertElement('webview', fn (array $node): bool => $node['props']['php']
            && $node['props']['fullscreen']
            && $node['props']['src'] === '/?native_shell=1&native_view=0')
        ->assertElement('native_root_tabs', fn (array $node): bool => $node['props']['tab_presentation_id'] === 'buff:glass'
            && json_decode($node['props']['tab_presentation_configuration'], true)['selectedColor'] === '#0F1125'
            && json_decode($node['props']['tab_presentation_configuration'], true)['selectedBackgroundColor'] === '#B6FF51'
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
    'Settings' => ['Settings', 'settings'],
]);

it('uses an acid green selected iOS tab with dark text in either appearance', function (bool $dark): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => $dark])
        ->assertElement('native_root_tabs', fn (array $node): bool => $node['props']['active_color'] === '#0F1125'
            && json_decode($node['props']['tab_presentation_configuration'], true)['selectedColor'] === '#0F1125'
            && json_decode($node['props']['tab_presentation_configuration'], true)['selectedBackgroundColor'] === '#B6FF51');
})->with([false, true]);

it('keeps native tab selection and visibility aligned with the web page and overlays', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class)
        ->emitNative(NativeNavigationChanged::class, ['path' => '/progress', 'visible' => true, 'dark' => true, 'date' => '2026-11-30', 'view_id' => 0])
        ->assertTabBarVisible()->assertTabActive('Progress')->assertSet('dark', true)
        ->emitNative(NativeNavigationChanged::class, ['path' => '/settings', 'visible' => false, 'dark' => false])
        ->assertTabBarHidden()->assertTabActive('Progress')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/settings/goals', 'visible' => false, 'dark' => false])
        ->assertTabBarHidden()->assertTabActive('Progress')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => false, 'dark' => false])
        ->assertTabBarHidden()->assertTabActive('Home');
});

it('switches destinations in the current iOS web view through the native tab callbacks', function (string $label, string $path): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => false, 'view_id' => 0])
        ->tap($label)
        ->assertSet('source', '/?native_shell=1&native_view=0')
        ->assertNativeCalled('BuffNavigation.Navigate', fn (array $parameters): bool => $parameters === ['path' => $path, 'viewId' => 0]);
})->with(['Home' => ['Home', '/'], 'Progress' => ['Progress', '/progress'], 'Workouts' => ['Workouts', '/workouts'], 'Settings' => ['Settings', '/settings']]);

it('opens the iOS add drawer in the current web view', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/progress', 'visible' => true, 'dark' => false, 'date' => '2026-11-30'])
        ->tap('Add')
        ->assertTabActive('Progress')
        ->assertSet('source', '/?native_shell=1&native_view=0')
        ->assertNativeCalled('BuffNavigation.OpenAdd', fn (array $parameters): bool => $parameters['viewId'] === 0);
});

it('hides the iOS glass navigation and add action on settings and overlays', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->assertTabBarHidden()
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => false])
        ->assertTabBarVisible()->assertHasTab('Add')
        ->assertAccessible()
        ->emitNative(NativeNavigationChanged::class, ['path' => '/settings', 'visible' => false, 'dark' => false])
        ->assertTabBarHidden()
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => false, 'dark' => false])
        ->assertTabBarHidden();
});

it('keeps primary destinations unselected throughout Settings and restores selection on return', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/progress', 'visible' => true, 'dark' => false])
        ->emitNative(NativeNavigationChanged::class, ['path' => '/settings', 'visible' => true, 'dark' => false])
        ->assertTabBarVisible()->assertTabActive('Progress')
        ->assertElement('native_root_tabs', fn (array $node): bool => json_decode($node['props']['tab_presentation_configuration'], true)['showsSelection'] === false)
        ->emitNative(NativeNavigationChanged::class, ['path' => '/settings/goals', 'visible' => true, 'dark' => false])
        ->assertTabBarVisible()->assertTabActive('Progress')
        ->assertElement('native_root_tabs', fn (array $node): bool => json_decode($node['props']['tab_presentation_configuration'], true)['showsSelection'] === false)
        ->emitNative(NativeNavigationChanged::class, ['path' => '/workouts', 'visible' => true, 'dark' => false])
        ->assertTabActive('Workouts')
        ->assertElement('native_root_tabs', fn (array $node): bool => json_decode($node['props']['tab_presentation_configuration'], true)['showsSelection'] === true);
});

it('keeps the meal when reopening the iOS add chooser and clears it after leaving food logging', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'url' => '/?add=food&meal=lunch', 'visible' => true, 'dark' => false, 'date' => '2026-11-30', 'viewId' => 0])
        ->tap('Add')
        ->assertSet('meal', 'lunch')
        ->assertSet('source', '/?native_shell=1&native_view=0')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => false, 'date' => '2026-11-30', 'viewId' => 0])
        ->tap('Add')
        ->assertSet('meal', null)
        ->assertSet('source', '/?native_shell=1&native_view=0');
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
        ->emitNative('__deeplink', ['uri' => '/workouts'])
        ->emitNative(NativeNavigationChanged::class, ['path' => '/workouts', 'visible' => true, 'dark' => false, 'viewId' => 1])
        ->assertTabActive('Workouts')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => true, 'viewId' => 0])
        ->assertTabActive('Workouts')->assertSet('dark', false);
});

it('opens shortcuts in the existing native shell without dropping its navigation', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class)
        ->emitNative('__deeplink', ['uri' => '/?add=food&scan=1'])
        ->assertSet('source', '/?add=food&scan=1&native_shell=1&native_view=1')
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
        ->get('/workouts?add=workout')
        ->assertRedirect('/native?destination=%2Fworkouts%3Fadd%3Dworkout');
});

it('keeps iOS food links in the selected tab without reloading the web view', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'url' => '/?add=food&scan=1', 'visible' => true, 'dark' => false])
        ->assertTabActive('Home')
        ->assertSet('source', '/?native_shell=1&native_view=0');
});

it('keeps iOS Settings in the current web view so Back can return to Workouts', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/workouts', 'url' => '/workouts?date=2026-11-30', 'visible' => true, 'dark' => false])
        ->assertTabActive('Workouts')->assertTabBarVisible()
        ->assertSet('source', '/?native_shell=1&native_view=0')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/settings', 'visible' => false, 'dark' => false, 'viewId' => 0])
        ->assertTabActive('Workouts')->assertTabBarHidden()
        ->assertSet('source', '/?native_shell=1&native_view=0')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/workouts', 'visible' => true, 'dark' => false, 'viewId' => 0])
        ->assertTabActive('Workouts')->assertTabBarVisible()
        ->assertSet('viewId', 0);
});

it('applies explicit appearance changes to the native controls', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class)
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => true, 'appearance' => 'dark'])
        ->assertNativeCalled('System.SetAppearance', fn (array $parameters): bool => $parameters['mode'] === 'dark');
});

it('returns native appearance to the system without pinning the tab container dark', function (): void {
    Native::test(NavigationShell::class, layout: AppLayout::class, platform: 'ios')
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => true, 'appearance' => 'dark'])
        ->emitNative(NativeNavigationChanged::class, ['path' => '/', 'visible' => true, 'dark' => true, 'appearance' => 'system'])
        ->assertNativeCalled('System.SetAppearance', fn (array $parameters): bool => $parameters['mode'] === 'system')
        ->assertElement('native_root_tabs', fn (array $node): bool => ! ($node['props']['dark'] ?? false));
});

it('loads the requested destination when a cold shortcut enters the native shell', function (): void {
    Native::visit('/native?destination=%2Fworkouts%3Fadd%3Dworkout', platform: 'android')
        ->assertElement('webview', fn (array $node): bool => $node['props']['src'] === '/workouts?add=workout&native_shell=1&native_view=1'
            && ! ($node['props']['fullscreen'] ?? false))
        ->assertMissingElement('native_root_tabs');
});

it('opens previously issued native add links in cards without an add route', function (string $uri, string $destination): void {
    Native::visit('/native', platform: 'ios')
        ->emitNative('__deeplink', ['uri' => $uri])
        ->assertSet('source', $destination.'&native_shell=1&native_view=1');
})->with([
    ['/add', '/?add=choose'],
    ['/add?mode=workout&date=2026-12-04', '/workouts?date=2026-12-04&add=workout'],
    ['/add?mode=food&scan=1&meal=lunch', '/?scan=1&meal=lunch&add=food'],
    ['/add?mode=recipe', '/?add=custom'],
]);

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
            'path' => '/', 'url' => '/?add=food&'.$entryPoint, 'visible' => true, 'dark' => false, 'viewId' => 0,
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

        $this->get('/?add=food&date=2026-11-30&meal=lunch&skip_onboarding=1&'.$entryPoint)
            ->assertInertia(fn (Assert $page) => $page->component('Today')
                ->where('summary.date', '2026-11-30'));
    } finally {
        Lane::reset();
    }
})->with([['focus=search', false], ['scan=1', true]]);
