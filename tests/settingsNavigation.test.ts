import assert from 'node:assert/strict';
import test from 'node:test';
import {router} from '@inertiajs/vue3';
import {backFromSettings, installSettingsNavigation} from '../resources/js/settingsNavigation.ts';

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
    assert.deepEqual(visit.mock.calls.at(-1)?.arguments, ['/settings', {replace: true}]);
    go('/settings');
    backFromSettings('/');
    assert.deepEqual(visit.mock.calls.at(-1)?.arguments, ['/workouts?date=2026-12-03', {replace: true}]);

    go('/progress?date=2026-12-04');
    go('/settings');
    backFromSettings('/');
    assert.deepEqual(visit.mock.calls.at(-1)?.arguments, ['/progress?date=2026-12-04', {replace: true}]);
});

test('falls back to Home when Settings is opened directly regardless of browser history', (context) => {
    context.mock.method(router, 'on', () => () => {});
    const visit = context.mock.method(router, 'visit', () => {});

    for (const url of ['/settings', '/settings/units']) {
        installSettingsNavigation(url);
        backFromSettings('/');
        assert.deepEqual(visit.mock.calls.at(-1)?.arguments, ['/', {replace: true}]);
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

    assert.deepEqual(visit.mock.calls.at(-1)?.arguments, ['/workouts', {replace: true}]);
    stop();
    assert.deepEqual(removed, ['navigate', 'success']);
});
