import {router} from '@inertiajs/vue3';

let settingsReturnUrl = '/';

function isSettings(url: string): boolean {
    const path = new URL(url, 'http://localhost').pathname;

    return path === '/settings' || path.startsWith('/settings/');
}

export function installSettingsNavigation(initialUrl: string): () => void {
    let currentUrl = initialUrl;
    settingsReturnUrl = '/';

    const updateUrl = (nextUrl: string) => {
        if (!isSettings(currentUrl) && isSettings(nextUrl)) {
            settingsReturnUrl = currentUrl;
        }
        currentUrl = nextUrl;
    };
    const removeNavigate = router.on('navigate', (event) => updateUrl(event.detail.page.url));
    const removeSuccess = router.on('success', (event) => updateUrl(event.detail.page.url));

    return () => {
        removeNavigate();
        removeSuccess();
    };
}

export function backFromSettings(fallback: string = '/settings'): void {
    router.visit(fallback === '/' ? settingsReturnUrl : fallback, {replace: true});
}
