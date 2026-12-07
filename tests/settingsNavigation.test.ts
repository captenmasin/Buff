import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync, existsSync} from 'node:fs';
import {createSSRApp, h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {router} from '@inertiajs/vue3';
import {backFromSettings, installSettingsNavigation, settingsInstantProps, settingsPages} from '../resources/js/settingsNavigation.ts';

test('gives every settings destination an instant component and keeps account actions as ordinary visits', () => {
    const menu = readFileSync(new URL('../resources/js/Pages/Settings.vue', import.meta.url), 'utf8');
    const row = readFileSync(new URL('../resources/js/Components/SettingsRow.vue', import.meta.url), 'utf8');

    for (const [, href] of menu.matchAll(/<SettingsRow[^>]*href="(\/settings\/[^\"]+)"/g)) {
        assert.ok(settingsPages[href], href);
        assert.ok(existsSync(new URL(`../resources/js/Pages/${settingsPages[href].component}.vue`, import.meta.url)));
    }
    assert.equal(settingsPages['/account/logout'], undefined);
    assert.equal(settingsPages['/account/login'], undefined);
    const links = row.match(/<Link[^]*?<\/Link>/g)!;
    assert.match(links[0], /:component="settingsPages\[href\]\?\.component"/);
    assert.doesNotMatch(links[1], /:component=|:page-props=/);
});

test('carries shared account data into the instant view without carrying another editor’s form values', () => {
    const shared = {buff: {account: {id: 'account-1'}}, flash: {message: null}};
    const props = settingsInstantProps('/settings/goals', shared);

    assert.deepEqual(props, {...shared, settingsLoadingTitle: 'Goals'});
    assert.deepEqual(shared, {buff: {account: {id: 'account-1'}}, flash: {message: null}});
    assert.equal(props.goal, undefined);
    assert.equal(props.preferences, undefined);
});

test('shows the destination heading immediately and mounts its form only when server props arrive', async () => {
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const template = shell.match(/<PageTransition\b[^]*?<\/PageTransition>/)![0];
    let mounted = 0;

    for (const loading of [true, false]) {
        const view = {
            template,
            components: {
                PageTransition: {template: '<div><slot /></div>'},
                SettingsPageHeader: {template: '<h1><slot /></h1>'},
                BuffPlus: {
                    props: {text: {default: 'Buff+'}},
                    template: '<span>{{ text }}</span>',
                },
            },
            setup: () => ({
                page: {props: loading ? settingsInstantProps('/settings/goals', {}) : {goal: {calories: 2450}}},
                path: '/settings/goals', usesExpandedPhone: true, usesTabletLandscape: false,
                usesUnfoldedPhone: false, wideSettings: true, isSettingsSubpage: true,
            }),
        };
        const editor = {
            setup() {
                mounted++;
                assert.equal(loading, false, 'form setup must wait for its required props');
                return () => h('form', '2450 kcal');
            },
        };
        const html = await renderToString(createSSRApp({render: () => h(view, {}, {default: () => h(editor)})}));

        if (loading) {
            assert.match(html.replace(/<!--[^]*?-->/g, ''), /<h1>Goals<\/h1>/);
            assert.match(html, /aria-busy="true"/);
            assert.doesNotMatch(html, /<form/);
            assert.equal(mounted, 0);
        } else {
            assert.match(html, /<form>2450 kcal<\/form>/);
            assert.doesNotMatch(html, /aria-busy="true"/);
            assert.equal(mounted, 1);
        }
    }
});

test('returns to the page before Settings after visiting and backing out of subpages', (context) => {
    let navigate!: (event: {detail: {page: {url: string}}}) => void;
    context.mock.method(router, 'on', (_event, callback) => {
        navigate = callback;
        return () => {};
    });
    const visit = context.mock.method(router, 'visit', () => {});
    installSettingsNavigation('/workouts?date=2026-12-03');
    const go = (url: string) => navigate({detail: {page: {url}}});

    go('/settings');
    go('/settings/units');
    backFromSettings();
    assert.deepEqual(visit.mock.calls.at(-1)?.arguments, ['/settings', {replace: true, preserveScroll: true, onSuccess: visit.mock.calls.at(-1)?.arguments[1]?.onSuccess}]);
    go('/settings');
    backFromSettings('/');
    assert.deepEqual(visit.mock.calls.at(-1)?.arguments, ['/workouts?date=2026-12-03', {replace: true, preserveScroll: true, onSuccess: visit.mock.calls.at(-1)?.arguments[1]?.onSuccess}]);

    go('/progress?date=2026-12-04');
    go('/settings');
    backFromSettings('/');
    assert.deepEqual(visit.mock.calls.at(-1)?.arguments, ['/progress?date=2026-12-04', {replace: true, preserveScroll: true, onSuccess: visit.mock.calls.at(-1)?.arguments[1]?.onSuccess}]);
});

test('falls back to Home when Settings is opened directly regardless of browser history', (context) => {
    context.mock.method(router, 'on', () => () => {});
    const visit = context.mock.method(router, 'visit', () => {});

    for (const url of ['/settings', '/settings/units']) {
        installSettingsNavigation(url);
        backFromSettings('/');
        assert.deepEqual(visit.mock.calls.at(-1)?.arguments, ['/', {replace: true, preserveScroll: true, onSuccess: visit.mock.calls.at(-1)?.arguments[1]?.onSuccess}]);
    }
});

test('tracks replacement visits before opening Settings again and removes both listeners', (context) => {
    const listeners = new Map<string, (event: {detail: {page: {url: string}}}) => void>();
    const removed: string[] = [];
    context.mock.method(router, 'on', (event, callback) => {
        listeners.set(event, callback);
        return () => { removed.push(event); };
    });
    const visit = context.mock.method(router, 'visit', () => {});
    const stop = installSettingsNavigation('/progress');
    const go = (event: string, url: string) => listeners.get(event)!({detail: {page: {url}}});

    go('navigate', '/settings');
    go('success', '/settings');
    go('success', '/progress');
    go('success', '/workouts');
    go('navigate', '/settings');
    go('success', '/settings');
    backFromSettings('/');

    assert.deepEqual(visit.mock.calls.at(-1)?.arguments, ['/workouts', {replace: true, preserveScroll: true, onSuccess: visit.mock.calls.at(-1)?.arguments[1]?.onSuccess}]);
    stop();
    assert.deepEqual(removed, ['before', 'navigate', 'success']);
});


test('restores the menu scroll after returning from a settings detail, ignoring background requests', (context) => {
    const listeners = new Map<string, Function>();
    const scrolling: unknown[] = [];
    const window = {scrollX: 0, scrollY: 640, scrollTo: (position: unknown) => scrolling.push(position)};
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', {value: window, configurable: true});
    context.after(() => {
        if (previous) Object.defineProperty(globalThis, 'window', previous);
        else Reflect.deleteProperty(globalThis, 'window');
    });
    context.mock.method(router, 'on', (event, callback) => {
        listeners.set(event, callback);
        return () => {};
    });
    const visit = context.mock.method(router, 'visit', (_url, options) => options.onSuccess?.({} as never));
    installSettingsNavigation('/settings');
    listeners.get('before')!({detail: {visit: {async: false}}});
    listeners.get('navigate')!({detail: {page: {url: '/settings/units'}}});
    window.scrollY = 0;
    listeners.get('before')!({detail: {visit: {async: true}}});

    backFromSettings();

    assert.equal(visit.mock.calls[0].arguments[0], '/settings');
    assert.deepEqual(scrolling, [{left: 0, top: 640}]);
});
