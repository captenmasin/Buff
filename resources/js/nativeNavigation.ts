import axios from 'axios';
import {storedAppearance, type Appearance} from './appearance.ts';
import {router} from '@inertiajs/vue3';

interface NavigationPage {
    url: string;
    props: {date?: string; summary?: {date: string}; [key: string]: unknown};
}

export function nativeNavigationState(page: NavigationPage, document: Document, appearance: Appearance = 'system') {
    const path = new URL(page.url, 'http://localhost').pathname;
    const usesRightRail = document.documentElement.dataset.nativePlatform === 'ios'
        && (document.querySelector('.right-rail-navigation') !== null
            || document.querySelector('.expanded-phone-layout') !== null);
    const usesTabletSettingsNavigation = document.documentElement.dataset.nativePlatform === 'ios'
        && document.querySelector('.tablet-settings-navigation') !== null;
    const isSettings = path === '/settings' || path.startsWith('/settings/');
    const usesUnfoldedRail = document.documentElement.dataset.nativePlatform === 'ios'
        && document.querySelector('.unfolded-phone-layout') !== null;
    const keepsTabsBehindCards = document.documentElement.dataset.nativePlatform === 'ios';

    return {
        appearance,
        view_id: Number(document.documentElement.dataset.nativeView ?? 0),
        url: page.url,
        path,
        visible: (path !== '/weekly' || usesRightRail || usesUnfoldedRail || usesTabletSettingsNavigation)
            && !path.startsWith('/macros/') && path !== '/account/forgot-password'
            && (!isSettings || usesRightRail || usesUnfoldedRail || usesTabletSettingsNavigation)
            && document.querySelector('.app-shell') !== null
            && document.querySelector('.app-sidebar') === null
            && document.querySelector(keepsTabsBehindCards ? '[data-native-overlay]'
                : '[data-slot="sheet-overlay"], [data-slot="dialog-overlay"], [data-slot="alert-dialog-overlay"], [data-native-overlay]') === null,
        dark: document.documentElement.classList.contains('dark'),
        date: page.props.summary?.date ?? page.props.date ?? null,
    };
}

export function installNativeNavigation(initialPage: NavigationPage): void {
    if (!document.documentElement.hasAttribute('data-native-navigation')) {
        return;
    }

    const usesNativeTabs = document.documentElement.dataset.nativePlatform !== 'android';
    let page = initialPage;
    let pending: ReturnType<typeof nativeNavigationState> | null = null;
    let sent = '';
    let sending = false;

    const tabPaths = ['/', '/workouts', '/progress'];
    function prefetchTabs() {
        if (!nativeNavigationState(page, document).visible) return;

        for (const path of tabPaths) {
            if (page.url === path) continue;
            router.prefetch(path, {}, {cacheFor: ['5s', '1m']});
        }
    }

    async function sync() {
        pending = nativeNavigationState(page, document, storedAppearance());

        if (sending) return;
        sending = true;

        try {
            while (pending !== null) {
                const state = pending;
                pending = null;
                const key = JSON.stringify(usesNativeTabs ? state : {viewId: state.view_id, appearance: state.appearance});
                if (key === sent) continue;
                await axios.post('/native/navigation', state);
                sent = key;
            }
        } catch {
            sent = '';
        } finally {
            sending = false;
        }
    }

    const observer = new MutationObserver(() => { void sync(); });
    if (usesNativeTabs) {
        const updatePage = (nextPage: NavigationPage) => {
            page = nextPage;
            void sync();
            prefetchTabs();
        };
        router.on('navigate', (event) => updatePage(event.detail.page as NavigationPage));
        // History-replacement visits (including Settings Back) skip navigate.
        router.on('success', (event) => updatePage(event.detail.page as NavigationPage));
        router.on('before', (event) => {
            if (event.detail.visit.method !== 'get') router.flushAll();
        });
        document.addEventListener('native-event', (event) => {
            const detail = (event as CustomEvent<{event: string; payload: {path: string; viewId: number}}>).detail;
            if (detail?.event !== 'App\\Events\\NavigateToTab'
                || detail.payload?.viewId !== Number(document.documentElement.dataset.nativeView ?? 0)
                || (!tabPaths.includes(detail.payload.path) && detail.payload.path !== '/settings')
                || detail.payload.path === page.url) return;

            router.visit(detail.payload.path);
        });
        observer.observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
        prefetchTabs();
    }
    observer.observe(document.documentElement, {attributes: true, attributeFilter: ['class']});
    window.addEventListener('buff:appearance-changed', () => { void sync(); });
    window.addEventListener('focus', () => { void sync(); });
    void sync();
}
