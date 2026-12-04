import {router} from '@inertiajs/vue3';

let settingsReturnUrl = '/';

function isSettings(url: string): boolean {
    const path = new URL(url, 'http://localhost').pathname;

    return path === '/settings' || path.startsWith('/settings/');
}

export function installSettingsNavigation(initialUrl: string): () => void {
    let currentUrl = initialUrl;
    settingsReturnUrl = '/';

    return router.on('navigate', (event) => {
        const nextUrl = event.detail.page.url;
        if (!isSettings(currentUrl) && isSettings(nextUrl)) {
            settingsReturnUrl = currentUrl;
        }
        currentUrl = nextUrl;
    });
}

export function backFromSettings(fallback: string = '/settings'): void {
    router.visit(fallback === '/' ? settingsReturnUrl : fallback, {replace: true});
}
