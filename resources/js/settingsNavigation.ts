import {router} from '@inertiajs/vue3';
import type {PageProps} from '@inertiajs/core';

export const settingsPages: Record<string, {component: string; title: string}> = {
    '/settings/account': {component: 'Settings/Account', title: 'Edit profile'},
    '/settings/password': {component: 'Settings/Password', title: 'Change password'},
    '/settings/subscription': {component: 'Settings/Subscription', title: 'Buff+'},
    '/settings/goals': {component: 'Settings/Goals', title: 'Goals'},
    '/settings/body-profile': {component: 'Settings/BodyProfile', title: 'Body profile'},
    '/settings/exercise': {component: 'Settings/Exercise', title: 'Exercise calories'},
    '/settings/appearance': {component: 'Settings/Appearance', title: 'Appearance'},
    '/settings/units': {component: 'Settings/Units', title: 'Units'},
    '/settings/reminders': {component: 'Settings/Reminders', title: 'Reminders'},
    '/settings/offline-barcodes': {component: 'Settings/OfflineBarcodes', title: 'Offline barcodes'},
    '/settings/health': {component: 'Settings/Health', title: 'Health'},
    '/settings/connected-assistants': {component: 'Settings/ConnectedAssistants', title: 'Connected AI assistants'},
};

export function settingsInstantProps(href: string, sharedProps: Partial<PageProps>): PageProps {
    return {...sharedProps, settingsLoadingTitle: settingsPages[href]?.title};
}

let settingsReturnUrl = '/';
const scrollPositions = new Map<string, {left: number; top: number}>();

function isSettings(url: string): boolean {
    const path = new URL(url, 'http://localhost').pathname;

    return path === '/settings' || path.startsWith('/settings/');
}

export function installSettingsNavigation(initialUrl: string): () => void {
    let currentUrl = initialUrl;
    settingsReturnUrl = '/';
    scrollPositions.clear();

    const removeBefore = router.on('before', (event) => {
        if (!event.detail.visit.async) {
            scrollPositions.set(currentUrl, {left: window.scrollX, top: window.scrollY});
        }
    });

    const updateUrl = (nextUrl: string) => {
        if (!isSettings(currentUrl) && isSettings(nextUrl)) {
            settingsReturnUrl = currentUrl;
        }
        currentUrl = nextUrl;
    };
    const removeNavigate = router.on('navigate', (event) => updateUrl(event.detail.page.url));
    const removeSuccess = router.on('success', (event) => updateUrl(event.detail.page.url));

    return () => {
        removeBefore();
        removeNavigate();
        removeSuccess();
    };
}

export function backFromSettings(fallback: string = '/settings'): void {
    const destination = fallback === '/' ? settingsReturnUrl : fallback;
    const scroll = scrollPositions.get(destination);
    router.visit(destination, {
        replace: true,
        preserveScroll: true,
        onSuccess: () => window.scrollTo(scroll ?? {left: 0, top: 0}),
    });
}
