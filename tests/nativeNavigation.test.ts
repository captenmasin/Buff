import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {nativeNavigationState} from '../resources/js/nativeNavigation.ts';

function documentState(shell: boolean, overlay: boolean, dark = false, sidebar = false, rightRail = false, dialog = false, expandedPhone = false, unfoldedPhone = false, tabletLandscape = false): Document {
    return {
        querySelector: (selector: string) => (selector === '.app-shell' ? shell
            : selector === '.app-sidebar' ? sidebar
            : selector === '.right-rail-navigation' ? rightRail
            : selector === '.expanded-phone-layout' ? expandedPhone
            : selector === '.unfolded-phone-layout' ? unfoldedPhone
            : selector === '.tablet-settings-navigation' ? tabletLandscape
            : selector === '[data-native-overlay]' ? false
            : selector.includes('sheet-overlay') ? overlay || dialog : dialog) ? {} : null,
        documentElement: {dataset: {nativeView: '3', nativePlatform: 'ios'}, classList: {contains: (name: string) => name === 'dark' && dark}},
    } as unknown as Document;
}

test('synchronizes the current destination date and appearance with native navigation', () => {
    assert.deepEqual(nativeNavigationState({url: '/progress?date=2026-11-30', props: {summary: {date: '2026-11-30'}}}, documentState(true, false, true)), {
        url: '/progress?date=2026-11-30', appearance: 'system', view_id: 3, path: '/progress', visible: true, dark: true, date: '2026-11-30',
    });
});

test('hides native tabs if a custom primary sidebar is mounted', () => {
    const page = {url: '/progress', props: {}};
    assert.equal(nativeNavigationState(page, documentState(true, false, false, true)).visible, false);
    assert.equal(nativeNavigationState(page, documentState(true, false)).visible, true);
});

test('keeps native glass tabs behind cards on iPad including Settings and Weekly roundup', () => {
    for (const url of ['/', '/workouts', '/progress', '/settings', '/settings/exercise', '/weekly', '/weekly?date=2026-12-02']) {
        const document = documentState(true, false, false, false, false, false, false, false, true);
        assert.equal(nativeNavigationState({url, props: {}}, document).visible, true, url);
        for (const dialog of [false, true]) {
            assert.equal(nativeNavigationState({url, props: {}}, documentState(true, true, false, false, false, dialog, false, false, true)).visible, true, url);
        }
    }
});

test('hides navigation without an app shell but keeps bottom tabs behind a web card', () => {
    assert.equal(nativeNavigationState({url: '/', props: {}}, documentState(false, false)).visible, false);
    assert.equal(nativeNavigationState({url: '/', props: {}}, documentState(true, true)).visible, true);
    assert.equal(nativeNavigationState({url: '/', props: {}}, documentState(true, false)).visible, true);
});

test('keeps the Duo rail mounted behind sheets and visible throughout Settings', () => {
    for (const url of ['/', '/settings', '/settings/goals']) {
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, false, false, false, true)).visible, true);
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, true, false, false, true)).visible, true);
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, true, false, false, true, true)).visible, true);
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, false, false, false, false, false, true)).visible, true);
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, true, false, false, false, false, true)).visible, true);
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, true, false, false, false, true, true)).visible, true);
    }

    for (const url of ['/settings', '/settings/goals']) {
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, false)).visible, false);
    }
    const android = documentState(true, true, false, false, true);
    android.documentElement.dataset.nativePlatform = 'android';
    assert.equal(nativeNavigationState({url: '/', props: {}}, android).visible, false);
});

test('keeps the fully open Duo rail behind sheets and dialogs on Settings', () => {
    for (const url of ['/', '/settings', '/settings/goals']) {
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, false, false, false, false, false, false, true)).visible, true);
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, true, false, false, false, false, false, true)).visible, true);
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, false, false, false, false, true, false, true)).visible, true);
    }
});

test('keeps the Duo rail on Weekly roundup while preserving compact tab and overlay visibility', () => {
    for (const url of ['/weekly', '/weekly?date=2026-12-02', '/weekly?start_date=2026-11-30&end_date=2026-12-06']) {
        assert.equal(nativeNavigationState({url, props: {}}, documentState(true, false)).visible, false);
        for (const [rightRail, expandedPhone, unfoldedPhone] of [[true, false, false], [false, true, false], [false, false, true]]) {
            const document = documentState(true, false, false, false, rightRail, false, expandedPhone, unfoldedPhone);
            assert.equal(nativeNavigationState({url, props: {}}, document).visible, true);
            assert.equal(nativeNavigationState({url, props: {}}, documentState(true, false, false, false, rightRail, true, expandedPhone, unfoldedPhone)).visible, true);

            document.documentElement.dataset.nativePlatform = 'android';
            assert.equal(nativeNavigationState({url, props: {}}, document).visible, false);
        }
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

test('keeps native tabs clear of the signed-in password reset form and restores them on Home', () => {
    const state = nativeNavigationState({url: '/account/forgot-password?email=qa%40example.test', props: {}}, documentState(true, false));

    assert.equal(state.visible, false);
    assert.equal(state.view_id, 3);
    assert.equal(nativeNavigationState({url: '/', props: {}}, documentState(true, false)).visible, true);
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
        const document = Object.assign(new EventTarget(), documentState(true, false));
        const observed: unknown[] = [];
        document.body = {} as HTMLElement;
        document.documentElement.dataset.nativePlatform = platform;
        document.documentElement.hasAttribute = () => true;
        document.getElementById = () => ({}) as HTMLElement;
        document.querySelector = ((selector: string) => selector === '.app-shell'
            || (selector.includes('data-slot') && overlay) ? {} : null) as Document['querySelector'];
        const window = Object.assign(new EventTarget(), {localStorage: {getItem: () => appearance}});
        for (const [key, value] of Object.entries({document, window, MutationObserver: class {
            constructor(callback: () => void) { observe = callback; }
            observe(target: unknown) { observed.push(target); }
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
        const prefetch = context.mock.method(router, 'prefetch', () => {});
        const visit = context.mock.method(router, 'visit', () => {});
        const flush = context.mock.method(router, 'flushAll', () => {});
        context.mock.method(axios, 'post', (_url, state) => {
            requests.push(state);
            return requests.length === 1 ? new Promise<void>((resolve) => { release = resolve; }) : Promise.resolve();
        });

        installNativeNavigation({url: '/', props: {}});
        assert.equal(observed.includes(document.body), platform === 'ios');
        overlay = true;
        observe();
        observe();
        assert.equal(requests.length, 1);
        release();
        await new Promise(setImmediate);

        if (platform === 'android') {
            assert.equal(on.mock.callCount(), 0);
            assert.equal(prefetch.mock.callCount(), 0);
            assert.equal(requests.length, 1);
            appearance = 'light';
            window.dispatchEvent(new Event('buff:appearance-changed'));
            await new Promise(setImmediate);
            assert.equal(requests.length, 2);
            assert.equal((requests[1] as {appearance: string}).appearance, 'light');
            return;
        }

        assert.deepEqual(prefetch.mock.calls.map(({arguments: args}) => args), [
            ['/workouts', {}, {cacheFor: ['5s', '1m']}],
            ['/progress', {}, {cacheFor: ['5s', '1m']}],
        ]);
        const sendTab = (detail: unknown) => document.dispatchEvent(new CustomEvent('native-event', {detail}));
        for (const detail of [undefined, {event: 'other'},
            {event: 'App\\Events\\NavigateToTab', payload: {path: '/progress', viewId: 2}},
            {event: 'App\\Events\\NavigateToTab', payload: {path: 'https://example.com', viewId: 3}},
            {event: 'App\\Events\\NavigateToTab', payload: {path: '/', viewId: 3}}]) {
            sendTab(detail);
        }
        assert.equal(visit.mock.callCount(), 0);
        sendTab({event: 'App\\Events\\NavigateToTab', payload: {path: '/progress', viewId: 3}});
        assert.deepEqual(visit.mock.calls[0].arguments, ['/progress']);
        sendTab({event: 'App\\Events\\NavigateToTab', payload: {path: '/settings', viewId: 3}});
        assert.deepEqual(visit.mock.calls[1].arguments, ['/settings']);
        const before = listeners.get('before') as unknown as (event: {detail: {visit: {method: string}}}) => void;
        before({detail: {visit: {method: 'get'}}});
        assert.equal(flush.mock.callCount(), 0);
        before({detail: {visit: {method: 'post'}}});
        assert.equal(flush.mock.callCount(), 1);

        assert.equal(requests.length, 1);
        assert.equal((requests[0] as {visible: boolean}).visible, true);
        observe();
        await new Promise(setImmediate);
        assert.equal(requests.length, 1);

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

test('opens Add only for native actions addressed to the current embedded page', () => {
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const handler = shell.match(/function handleNativeAdd\([^]*?\n}/)?.[0];
    assert.ok(handler);
    let opened = 0;
    const handle = new Function('document', 'openAddDrawer', `${stripTypeScriptTypes(handler)}; return handleNativeAdd;`)(
        {documentElement: {dataset: {nativeView: '3'}}}, () => { opened++; },
    );

    for (const detail of [undefined, {event: 'other', payload: {viewId: 3}}, {event: 'App\\Events\\OpenAddDrawer', payload: {viewId: 2}}]) {
        handle({detail});
    }
    assert.equal(opened, 0);

    handle({detail: {event: 'App\\Events\\OpenAddDrawer', payload: {viewId: 3}}});
    assert.equal(opened, 1);
});
