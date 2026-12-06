import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {computed, nextTick, ref, watch} from 'vue';

const source = readFileSync(new URL('../resources/js/Pages/Settings/OfflineBarcodes.vue', import.meta.url), 'utf8');
const catalogue = {country: 'GB', status: 'ready', version: 'v1', products: 100, snapshot: {bytes: 2000}};

test('native downloads stay busy until background completion or failure', async () => {
    for (const failed of [false, true]) {
        const state = editor(true, 'GB', true);
        const downloadId = '60000000-0000-4000-8000-000000000006';
        state.client.post = async () => ({data: {pending: true, download_id: downloadId}});
        await state.catalogueAction('download');
        assert.equal(state.busy.value, 'download');
        assert.deepEqual(state.notifications, []);
        state.client.get = async () => ({data: failed
            ? {stage: 'failed', percent: 0, error: 'Download interrupted'}
            : {stage: 'finished', percent: 100, manifest: catalogue, catalogues: [catalogue]}});
        await state.pollDownloadProgress(downloadId);
        assert.equal(state.busy.value, null);
        assert.equal(state.timers.size, 0);
        assert.deepEqual(state.notifications, failed ? [] : ['Items downloaded']);
        assert.equal(state.error.value, failed ? 'Download interrupted' : '');
        assert.equal(state.installed.value.length, failed ? 0 : 1);
    }
});

test('automatic updates queue the latest value while saving and expose failures for retry', async () => {
    const state = editor(true, 'GB', true);
    let finish!: () => void;
    const saved: boolean[] = [];
    state.client.patch = async (_url: string, payload: {automatic_updates: boolean}) => {
        saved.push(payload.automatic_updates);
        if (saved.length === 1) await new Promise<void>(resolve => { finish = resolve; });
        return {data: {}};
    };
    state.automaticUpdates.value = false;
    await nextTick();
    assert.equal(state.preferenceStatus.value, 'saving');
    state.automaticUpdates.value = true;
    await nextTick();
    finish();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(saved, [false, true]);
    assert.equal(state.preferenceStatus.value, 'saved');
    assert.deepEqual(state.notifications, []);
    state.client.patch = async () => { throw new Error('offline'); };
    state.automaticUpdates.value = false;
    await nextTick();
    assert.equal(state.preferenceStatus.value, 'error');
    state.client.patch = async () => ({data: {}});
    await state.saveAutomaticUpdates();
    assert.equal(state.preferenceStatus.value, 'saved');
});

function editor(available = true, initialCountry: string | null = null, nativeDownloads = false) {
    const script = source.slice(source.indexOf('const country ='), source.indexOf('</script>'));
    const requests: unknown[] = [];
    const notifications: string[] = [];
    let mount: () => void = () => {};
    let unmount: () => void = () => {};
    const progressRequests: string[] = [];
    let timerId = 0;
    const timers = new Map<number, {callback: () => void; delay: number}>();
    const response = {data: {manifest: catalogue, catalogues: [] as typeof catalogue[]}};
    const client = {
        get: async (url: string) => { progressRequests.push(url); return {data: {stage: 'downloading', percent: 37}}; },
        post: async (url: string, payload: unknown) => { requests.push([url, payload]); return response; },
        delete: async (url: string, options: unknown) => { requests.push([url, options]); return response; },
        patch: async (url: string, payload: unknown) => { requests.push([url, payload]); return {data: {}}; },
        isAxiosError: (exception: unknown) => Boolean(exception && typeof exception === 'object' && 'response' in exception),
    };
    const state = new Function('props', 'computed', 'ref', 'watch', 'onMounted', 'onBeforeUnmount', 'axios', 'toast', 'crypto', 'document', 'setTimeout', 'clearTimeout', `
        ${stripTypeScriptTypes(script)}
        return {country, installed, manifest, busy, error, current, canDownload, downloadBytes, downloadProgress, catalogueAction, pollDownloadProgress, automaticUpdates, preferenceStatus, saveAutomaticUpdates};
    `)({downloadCountry: initialCountry, installedCatalogues: [], browserDownloadsAvailable: available, nativeDownloads, automaticUpdates: true}, computed, ref, watch, (callback: () => void) => { mount = callback; }, (callback: () => void) => { unmount = callback; }, client, {success: (message: string) => notifications.push(message)}, {randomUUID: () => '60000000-0000-4000-8000-000000000006'}, {visibilityState: 'visible'}, (callback: () => void, delay: number) => { timers.set(++timerId, {callback, delay}); return timerId; }, (id: number) => timers.delete(id));
    return {...state, requests, notifications, response, client, progressRequests, mount, unmount, timers};
}

test('selecting a country checks availability automatically without installing foods', async () => {
    const state = editor();
    state.country.value = 'GB';
    await nextTick();
    assert.deepEqual(state.installed.value, []);
    assert.equal(state.canDownload.value, true);
    assert.equal(state.downloadBytes.value, 2000);
    assert.deepEqual(state.notifications, []);

    state.response.data.catalogues = [catalogue];
    await state.catalogueAction('download');
    assert.equal(state.current.value, true);
    assert.equal(state.canDownload.value, false);
    assert.deepEqual(state.notifications, ['Items downloaded']);

    state.response.data.catalogues = [];
    await state.catalogueAction('remove');
    assert.deepEqual(state.installed.value, []);
    assert.equal(state.canDownload.value, true);
    assert.deepEqual(state.requests, [
        ['/settings/offline-barcodes/check', {country: 'GB'}],
        ['/settings/offline-barcodes/download', {country: 'GB', download_id: '60000000-0000-4000-8000-000000000006'}],
        ['/settings/offline-barcodes/download', {data: {country: 'GB'}}],
    ]);
});

test('download progress uses the server percentage while installation remains pending', async () => {
    const state = editor(true, 'GB');
    let finish!: (value: typeof state.response) => void;
    state.client.post = () => new Promise(resolve => { finish = resolve; });
    const downloading = state.catalogueAction('download');
    await nextTick();
    assert.equal(state.busy.value, 'download');
    assert.deepEqual(state.downloadProgress.value, {stage: 'downloading', percent: 37});
    assert.deepEqual(state.progressRequests, ['/settings/offline-barcodes/progress/60000000-0000-4000-8000-000000000006']);
    state.response.data.catalogues = [catalogue];
    finish(state.response);
    await downloading;
    assert.equal(state.busy.value, null);
    assert.deepEqual(state.notifications, ['Items downloaded']);
});

test('late progress responses are ignored after leaving the page', async () => {
    const state = editor(true, 'GB');
    let finishProgress!: (value: {data: {stage: string; percent: number}}) => void;
    state.client.get = () => new Promise(resolve => { finishProgress = resolve; });
    let finish!: (value: typeof state.response) => void;
    state.client.post = () => new Promise(resolve => { finish = resolve; });
    const downloading = state.catalogueAction('download');
    state.unmount();
    finishProgress({data: {stage: 'downloading', percent: 89}});
    await nextTick();
    assert.equal(state.downloadProgress.value.percent, 0);
    finish(state.response);
    await downloading;
});

test('preparing downloads do not show a success toast and country changes discard stale manifests', async () => {
    const state = editor();
    state.country.value = 'GB';
    await nextTick();
    Object.assign(state.response.data, {manifest: {country: 'GB', status: 'preparing'}});
    await state.catalogueAction('download');
    assert.equal(state.canDownload.value, false);
    assert.deepEqual(state.notifications, []);
    state.country.value = 'FR';
    await nextTick();
    assert.deepEqual(state.requests.at(-1), ['/settings/offline-barcodes/check', {country: 'FR'}]);
});

test('page load checks the saved country without downloading or showing a success toast', async () => {
    const state = editor(true, 'GB');
    assert.deepEqual(state.requests, []);
    state.mount();
    await nextTick();
    assert.deepEqual(state.requests, [['/settings/offline-barcodes/check', {country: 'GB'}]]);
    assert.equal(state.canDownload.value, true);
    assert.equal(state.busy.value, null);
    assert.deepEqual(state.notifications, []);
});

test('page load with no country or browser support does not make a request', async () => {
    for (const state of [editor(), editor(false, 'GB')]) {
        state.mount();
        await nextTick();
        assert.deepEqual(state.requests, []);
    }
});

test('failed downloads preserve installed foods and clear the busy state for retry', async () => {
    const state = editor();
    state.country.value = 'GB';
    state.installed.value = [catalogue];
    state.client.post = async () => { throw {response: {data: {errors: {catalogue: ['The download was incomplete. Try again.']}}}}; };
    await state.catalogueAction('download');
    assert.equal(state.installed.value[0].version, 'v1');
    assert.equal(state.error.value, 'The download was incomplete. Try again.');
    assert.equal(state.busy.value, null);
    assert.deepEqual(state.notifications, []);
});

test('unsupported environments, missing countries and busy requests cannot start downloads', async () => {
    const unsupported = editor(false);
    unsupported.country.value = 'GB';
    await unsupported.catalogueAction('download');
    assert.deepEqual(unsupported.requests, []);
    const state = editor();
    await state.catalogueAction('check');
    state.country.value = 'GB';
    state.busy.value = 'download';
    await state.catalogueAction('download');
    assert.deepEqual(state.requests, []);
});

test('adding a country keeps existing downloads and removing another country targets its own row', async () => {
    const state = editor(true, 'FR');
    const france = {...catalogue, country: 'FR', version: 'v2'};
    state.installed.value = [catalogue];
    state.response.data.manifest = france;
    state.response.data.catalogues = [catalogue, france];
    await state.catalogueAction('download');
    assert.deepEqual(state.installed.value.map((entry: typeof catalogue) => entry.country), ['GB', 'FR']);
    assert.equal(state.current.value, true);

    state.response.data.catalogues = [france];
    await state.catalogueAction('remove', 'GB');
    assert.deepEqual(state.requests.at(-1), ['/settings/offline-barcodes/download', {data: {country: 'GB'}}]);
    assert.equal(state.country.value, 'FR');
    assert.deepEqual(state.installed.value, [france]);
    assert.equal(state.current.value, true);
});

test('availability and incremental download size use the selected country among saved downloads', async () => {
    const state = editor(true, 'GB');
    state.response.data.catalogues = [catalogue, {...catalogue, country: 'FR', version: 'v2'}];
    state.response.data.manifest = {...catalogue, version: 'v3', delta: {from_version: 'v1', bytes: 200}} as typeof catalogue;
    state.mount();
    await nextTick();
    assert.equal(state.canDownload.value, true);
    assert.equal(state.current.value, false);
    assert.equal(state.downloadBytes.value, 200);
});

test('preparing countries are checked again automatically and stop polling once ready', async () => {
    const state = editor(true, 'GB');
    Object.assign(state.response.data, {manifest: {country: 'GB', status: 'preparing'}});
    state.mount();
    await nextTick();
    assert.equal(state.canDownload.value, false);
    assert.equal(state.timers.size, 1);
    const [id, timer] = [...state.timers.entries()][0];
    assert.equal(timer.delay, 10_000);
    state.response.data.manifest = catalogue;
    state.timers.delete(id);
    timer.callback();
    await nextTick();
    assert.equal(state.canDownload.value, true);
    assert.equal(state.timers.size, 0);
    assert.deepEqual(state.requests, [
        ['/settings/offline-barcodes/check', {country: 'GB'}],
        ['/settings/offline-barcodes/check', {country: 'GB'}],
    ]);
});

test('leaving a preparing country cancels its pending recheck', async () => {
    const state = editor(true, 'GB');
    Object.assign(state.response.data, {manifest: {country: 'GB', status: 'preparing'}});
    state.mount();
    await nextTick();
    assert.equal(state.timers.size, 1);
    state.unmount();
    assert.equal(state.timers.size, 0);
});
