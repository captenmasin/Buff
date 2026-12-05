import axios from 'axios';
import {storedAppearance, type Appearance} from './appearance.ts';
import {router} from '@inertiajs/vue3';

interface NavigationPage {
    url: string;
    props: {date?: string; summary?: {date: string}; [key: string]: unknown};
}

export function nativeNavigationState(page: NavigationPage, document: Document, appearance: Appearance = 'system') {
    const path = new URL(page.url, 'http://localhost').pathname;

    return {
        appearance,
        view_id: Number(document.documentElement.dataset.nativeView ?? 0),
        url: page.url,
        path,
        visible: path !== '/weekly' && !path.startsWith('/macros/')
            && document.querySelector('.app-shell') !== null
            && document.querySelector('[data-slot="sheet-overlay"], [data-slot="dialog-overlay"], [data-slot="alert-dialog-overlay"], [data-native-overlay]') === null,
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
        };
        router.on('navigate', (event) => updatePage(event.detail.page as NavigationPage));
        // History-replacement visits (including Settings Back) skip navigate.
        router.on('success', (event) => updatePage(event.detail.page as NavigationPage));
        observer.observe(document.getElementById('app')!, {childList: true, subtree: true});
    }
    observer.observe(document.documentElement, {attributes: true, attributeFilter: ['class']});
    window.addEventListener('buff:appearance-changed', () => { void sync(); });
    window.addEventListener('focus', () => { void sync(); });
    void sync();
}
