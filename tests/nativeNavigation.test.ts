import assert from 'node:assert/strict';
import test from 'node:test';
import {nativeNavigationState} from '../resources/js/nativeNavigation.ts';

function documentState(shell: boolean, overlay: boolean, dark = false): Document {
    return {
        querySelector: (selector: string) => (selector === '.app-shell' ? shell : overlay) ? {} : null,
        documentElement: {dataset: {nativeView: '3'}, classList: {contains: (name: string) => name === 'dark' && dark}},
    } as unknown as Document;
}

test('synchronizes the current destination date and appearance with native navigation', () => {
    assert.deepEqual(nativeNavigationState({url: '/progress?date=2026-11-30', props: {summary: {date: '2026-11-30'}}}, documentState(true, false, true)), {
        url: '/progress?date=2026-11-30', appearance: 'system', view_id: 3, path: '/progress', visible: true, dark: true, date: '2026-11-30',
    });
});

test('hides native navigation on account screens and while a web overlay is open', () => {
    for (const [shell, overlay] of [[false, false], [true, true]]) {
        assert.equal(nativeNavigationState({url: '/', props: {}}, documentState(shell, overlay)).visible, false);
    }
    assert.equal(nativeNavigationState({url: '/', props: {}}, documentState(true, false)).visible, true);
});

test('hides native tabs on the weekly roundup and restores them on primary destinations', () => {
    for (const url of ['/weekly', '/weekly?date=2026-12-02', '/weekly?start_date=2026-11-30&end_date=2026-12-06']) {
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, false)).visible, false);
    }
    for (const url of ['/', '/progress', '/workouts']) {
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, false)).visible, true);
    }
});

test('hides native tabs on every macro detail page while preserving the selected date and web view', () => {
    for (const macro of ['protein', 'carbs', 'fat']) {
        const state = nativeNavigationState({url: `/macros/${macro}?date=2026-12-02`, props: {date: '2026-12-02'}}, documentState(true, false));

        assert.equal(state.visible, false, macro);
        assert.equal(state.date, '2026-12-02');
        assert.equal(state.view_id, 3);
    }

    assert.equal(nativeNavigationState({url: '/?date=2026-12-02', props: {summary: {date: '2026-12-02'}}}, documentState(true, false)).visible, true);
});

for (const platform of ['ios', 'android']) {
    test(`sends only the current native state needed on ${platform}`, async (context) => {
        const {default: axios} = await import('axios');
        const {router} = await import('@inertiajs/vue3');
        const {installNativeNavigation} = await import('../resources/js/nativeNavigation.ts');
        const requests: unknown[] = [];
        const listeners = new Map<string, (event: {detail: {page: {url: string; props: {}}}}) => void>();
        let release!: () => void;
        let observe!: () => void;
        let overlay = false;
        let appearance = 'system';
        const document = documentState(true, false);
        document.documentElement.dataset.nativePlatform = platform;
        document.documentElement.hasAttribute = () => true;
        document.getElementById = () => ({}) as HTMLElement;
        document.querySelector = ((selector: string) => selector === '.app-shell' || overlay ? {} : null) as Document['querySelector'];
        const window = Object.assign(new EventTarget(), {localStorage: {getItem: () => appearance}});
        for (const [key, value] of Object.entries({document, window, MutationObserver: class {
            constructor(callback: () => void) { observe = callback; }
            observe() {}
        }})) {
            const previous = Object.getOwnPropertyDescriptor(globalThis, key);
            Object.defineProperty(globalThis, key, {value, configurable: true});
            context.after(() => {
                if (previous) Object.defineProperty(globalThis, key, previous);
                else Reflect.deleteProperty(globalThis, key);
            });
        }
        const on = context.mock.method(router, 'on', (event, callback) => {
            listeners.set(event, callback);
            return () => {};
        });
        context.mock.method(axios, 'post', (_url, state) => {
            requests.push(state);
            return requests.length === 1 ? new Promise<void>((resolve) => { release = resolve; }) : Promise.resolve();
        });

        installNativeNavigation({url: '/', props: {}});
        overlay = true;
        observe();
        observe();
        assert.equal(requests.length, 1);
        release();
        await new Promise(setImmediate);

        if (platform === 'android') {
            assert.equal(on.mock.callCount(), 0);
            assert.equal(requests.length, 1);
            appearance = 'light';
            window.dispatchEvent(new Event('buff:appearance-changed'));
            await new Promise(setImmediate);
            assert.equal(requests.length, 2);
            assert.equal((requests[1] as {appearance: string}).appearance, 'light');
            return;
        }

        assert.equal(requests.length, 2);
        assert.equal((requests[0] as {visible: boolean}).visible, true);
        assert.equal((requests[1] as {visible: boolean}).visible, false);
        observe();
        await new Promise(setImmediate);
        assert.equal(requests.length, 2);

        overlay = false;
        listeners.get('navigate')!({detail: {page: {url: '/settings', props: {}}}});
        await new Promise(setImmediate);
        assert.equal((requests.at(-1) as {path: string}).path, '/settings');

        // Settings Back replaces history, so Inertia emits success without navigate.
        listeners.get('success')!({detail: {page: {url: '/progress', props: {}}}});
        await new Promise(setImmediate);
        assert.equal((requests.at(-1) as {path: string}).path, '/progress');
        assert.equal((requests.at(-1) as {visible: boolean}).visible, true);
    });
}
