import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {computed, createSSRApp, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';

const source = readFileSync(new URL('../resources/js/Pages/Settings/Health.vue', import.meta.url), 'utf8');

function editor(platform: 'ios' | 'android' = 'ios', overrides: Record<string, unknown> = {}) {
    const script = source.slice(source.indexOf('const healthConnectState ='), source.indexOf('</script>'));
    const base = {available: true, supported: true, status: 'permission_required', has_permissions: false, foreground_granted: false, background_granted: false, ...overrides};
    const requests: Array<[string, string]> = [];
    const timers = new Map<number, () => Promise<void>>();
    let timerId = 0;
    let unmount = () => {};
    const response = {data: {status: 'connected', available: true, has_permissions: true} as Record<string, unknown>};
    const client = {
        get: async (path: string) => { requests.push(['get', path]); return response; },
        post: async (path: string) => { requests.push(['post', path]); return response; },
        delete: async (path: string) => { requests.push(['delete', path]); return response; },
    };
    const state = new Function('props', 'computed', 'ref', 'onMounted', 'onBeforeUnmount', 'axios', 'window', 'document', `
        ${stripTypeScriptTypes(script)}
        return {healthConnectState, appleHealthState, healthImport, healthConnectUnavailable, healthConnectError, healthConnectBusy,
            healthConnectPending, healthConnectLoading, healthConnectDisconnecting, healthConnectManaging,
            healthConnectLabel, healthConnectDetail, healthConnectButtonLabel, canSyncHealthConnect, canDisconnectHealthConnect,
            lastHealthSync, lastHealthSyncLabel, applyHealthImportState, connectHealthConnect, disconnectHealthConnect,
            manageHealthConnectAccess, scheduleHealthConnectStatusRefresh};
    `)({healthConnect: {...base, is_android: platform === 'android'}, appleHealth: {...base, is_ios: platform === 'ios'}}, computed, ref, () => {}, (callback: () => void) => { unmount = callback; }, client, {
        setTimeout: (callback: () => Promise<void>) => { timers.set(++timerId, callback); return timerId; },
        clearTimeout: (id: number) => timers.delete(id), removeEventListener: () => {},
    }, {visibilityState: 'visible', removeEventListener: () => {}});
    return {...state, requests, timers, response, client, unmount};
}

for (const [platform, prefix] of [['ios', '/apple-health'], ['android', '/health-connect']] as const) {
    test(`${platform} uses Connect before permission and Sync after connection`, async () => {
        const state = editor(platform);
        await state.connectHealthConnect();
        await state.connectHealthConnect();
        assert.deepEqual(state.requests, [['post', `${prefix}/connect`], ['post', `${prefix}/sync`]]);
        assert.equal(state.healthConnectLabel.value, 'Connected');
        assert.equal(state.healthConnectButtonLabel.value, 'Sync now');
    });
}

test('a disconnected development bridge shows a device requirement and cannot connect', async () => {
    const state = editor();
    state.applyHealthImportState({code: 'NO_DEVICE', message: 'No device connected. Make sure Jump app is running and connected.'});
    assert.equal(state.healthConnectUnavailable.value, true);
    assert.match(state.healthConnectDetail.value, /Open Buff on your iPhone/);
    assert.doesNotMatch(state.healthConnectDetail.value, /Jump/);
    await state.connectHealthConnect();
    assert.deepEqual(state.requests, []);
    state.applyHealthImportState({status: 'connected', available: true});
    assert.equal(state.healthConnectUnavailable.value, false);
});

test('sync errors stay visible even when an older connected message exists', () => {
    const state = editor('ios', {status: 'connected', message: 'Apple Health is connected.', last_error: 'Could not sync workouts.'});
    assert.equal(state.healthConnectError.value, 'Could not sync workouts.');
    assert.equal(state.healthConnectDetail.value, null);
});

test('queued syncs show pending feedback, block duplicates and resolve after polling', async () => {
    const state = editor('android', {status: 'connected'});
    state.response.data = {status: 'sync_queued'};
    await state.connectHealthConnect();
    assert.equal(state.healthConnectPending.value, true);
    await state.connectHealthConnect();
    assert.deepEqual(state.requests, [['post', '/health-connect/sync']]);
    state.response.data = {status: 'connected', last_successful_sync_at: '2026-12-05T11:30:00Z'};
    await [...state.timers.values()][0]();
    assert.equal(state.healthConnectPending.value, false);
    assert.equal(state.lastHealthSync.value, '2026-12-05T11:30:00Z');
    assert.equal(state.timers.size, 0);
});

test('after polling expires, Check status refreshes without queueing another sync', async () => {
    const state = editor('ios', {status: 'sync_queued'});
    state.scheduleHealthConnectStatusRefresh(0);
    assert.equal(state.healthConnectButtonLabel.value, 'Check status');
    await state.connectHealthConnect();
    assert.deepEqual(state.requests, [['get', '/apple-health/status']]);
    assert.equal(state.healthConnectButtonLabel.value, 'Sync now');
});

test('Android can manage and revoke access while Apple Health cannot use Android actions', async () => {
    const android = editor('android', {status: 'connected', foreground_granted: true});
    await android.manageHealthConnectAccess();
    await android.disconnectHealthConnect();
    assert.deepEqual(android.requests, [['post', '/health-connect/manage-access'], ['delete', '/health-connect']]);
    const apple = editor('ios', {status: 'connected', foreground_granted: true});
    await apple.manageHealthConnectAccess();
    await apple.disconnectHealthConnect();
    assert.deepEqual(apple.requests, []);
});

test('unmounting cancels status polling and prevents new timers', () => {
    const state = editor('ios', {status: 'sync_queued'});
    state.scheduleHealthConnectStatusRefresh();
    assert.equal(state.timers.size, 1);
    state.unmount();
    state.scheduleHealthConnectStatusRefresh();
    assert.equal(state.timers.size, 0);
});

test('connected mobile layouts show connection and last sync details with the actions at the bottom', async () => {
    const template = source.slice(source.indexOf('<template>') + '<template>'.length, source.lastIndexOf('</template>'));
    const html = await renderToString(createSSRApp({
        template,
        components: {
            Head: {template: '<span></span>'},
            SettingsPageHeader: {template: '<h1><slot /></h1>'},
            Button: {props: ['disabled', 'loading', 'loadingLabel'], template: '<button :disabled="disabled || loading"><span v-if="loading">{{ loadingLabel }}</span><slot v-else /></button>'},
        },
        setup: () => editor('android', {status: 'connected', foreground_granted: true, last_successful_sync_at: '2026-12-05T11:30:00Z'}),
    }));
    assert.match(html.replace(/<!--[\s\S]*?-->/g, ''), /<h1>Health Connect<\/h1>/);
    assert.match(html, /<dt[^>]*>Connection<\/dt>/);
    assert.match(html, /<time datetime="2026-12-05T11:30:00Z"/);
    assert.match(html, /Manage access/);
    assert.match(html, /Sync now/);
    assert.match(html, /Disconnect Health Connect/);
});
