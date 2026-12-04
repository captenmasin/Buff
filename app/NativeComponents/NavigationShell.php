<?php

namespace App\NativeComponents;

use App\Events\NativeNavigationChanged;
use App\Events\OpenOfflineFoods;
use App\Services\OfflineFoodCatalogue;
use Illuminate\View\View;
use Native\Mobile\Attributes\On;
use Native\Mobile\Edge\Layouts\Builders\TabBarOptions;
use Native\Mobile\Edge\NativeComponent;
use Native\Mobile\Facades\System;

class NavigationShell extends NativeComponent
{
    public const TABS = [
        'home' => ['label' => 'Home', 'path' => '/'],
        'progress' => ['label' => 'Progress', 'path' => '/progress'],
        'workouts' => ['label' => 'Workouts', 'path' => '/workouts'],
    ];

    public string $source = '/?native_shell=1&native_view=0';

    public int $viewId = 0;

    public string $activeTab = 'home';

    public bool $navigationVisible = false;

    public bool $dark = false;

    public string $appearance = 'system';

    public ?string $date = null;

    public ?string $meal = null;

    public function mount(): void
    {
        $destination = $this->query('destination');
        if (is_string($destination)) {
            $this->openDeepLink($destination);
        }
        $this->refreshOfflineFoods();
    }

    public function onResume(): void
    {
        $this->refreshOfflineFoods();
    }

    private function refreshOfflineFoods(): void
    {
        if (app(OfflineFoodCatalogue::class)->installed() !== null) {
            $this->async(static function (): void {
                app(OfflineFoodCatalogue::class)->refreshIfDue();
            })->timeout(1200);
        }
    }

    #[On(OpenOfflineFoods::class)]
    public function openOfflineFoods(): void
    {
        $this->source = '/settings?'.http_build_query(['native_shell' => '1', 'native_view' => $this->viewId]);
        $this->navigate('/native/offline-foods');
    }

    public function onBackPressed(): void
    {
        nativephp_call('BuffNavigation.Back', '{}');
    }

    protected function dispatchNativeEvent(array $event): void
    {
        if (($event['event'] ?? '') === '__deeplink') {
            $uri = $event['payload']['uri'] ?? null;
            if (is_string($uri) && $this->openDeepLink($uri)) {
                return;
            }
        }

        parent::dispatchNativeEvent($event);
    }

    private function openDeepLink(string $uri): bool
    {
        if (! str_starts_with($uri, '/') || str_starts_with($uri, '//') || ! static::routableDeepLink($uri)) {
            return false;
        }

        $path = parse_url($uri, PHP_URL_PATH);
        if ($path === '/native') {
            return false;
        }
        if ($path === '/native/offline-foods') {
            $this->navigate('/native/offline-foods');

            return true;
        }

        parse_str(parse_url($uri, PHP_URL_QUERY) ?? '', $query);
        unset($query['native_shell'], $query['native_view']);
        $this->open($path, $query);

        return true;
    }

    public function home(): void
    {
        $this->open('/');
    }

    public function progress(): void
    {
        $this->open('/progress');
    }

    public function workouts(): void
    {
        $this->open('/workouts');
    }

    public function showAdd(): void
    {
        $query = [];
        if ($this->date !== null) {
            $query['date'] = $this->date;
        }
        if ($this->meal !== null) {
            $query['meal'] = $this->meal;
        }
        $this->open('/add', $query);
    }

    /** @param array<string, string> $query */
    private function open(string $path, array $query = []): void
    {
        $this->selectPath($path);
        $this->viewId++;
        $this->source = $path.'?'.http_build_query([...$query, 'native_shell' => '1', 'native_view' => $this->viewId]);
    }

    #[On(NativeNavigationChanged::class)]
    public function updateNavigation(string $path, bool $visible, bool $dark, ?string $date = null, int $viewId = 0, string $appearance = 'system', ?string $url = null): void
    {
        // Only the current web view may update native appearance or chrome.
        if ($viewId !== $this->viewId) {
            return;
        }

        if ($this->appearance !== $appearance) {
            System::setAppearance($appearance);
            $this->appearance = $appearance;
        }

        if (System::isAndroid()) {
            return;
        }

        $this->navigationVisible = $visible && $path !== '/settings' && ! str_starts_with($path, '/settings/');
        $this->dark = $dark;
        $this->date = $date;
        parse_str(parse_url($url ?? $path, PHP_URL_QUERY) ?? '', $query);
        $this->meal = is_string($query['meal'] ?? null) ? $query['meal'] : null;

        $previousTab = $this->activeTab;
        $this->selectPath($path);

        if ($previousTab !== $this->activeTab && System::isIos()) {
            unset($query['native_shell'], $query['native_view']);
            $this->open($path, $query);
        }
    }

    private function selectPath(string $path): void
    {
        foreach (self::TABS as $id => $tab) {
            if ($path === $tab['path'] || ($tab['path'] !== '/' && str_starts_with($path, $tab['path'].'/'))) {
                $this->activeTab = $id;
            }
        }
    }

    public function tabBarOptions(): ?TabBarOptions
    {
        return TabBarOptions::make()->hidden(! $this->navigationVisible)->highlight($this->activeTab);
    }

    public function render(): View
    {
        return view('native.navigation-shell');
    }
}
