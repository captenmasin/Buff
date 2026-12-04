import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test, { mock } from 'node:test';
import axios from 'axios';
import { responseErrorMessage } from '../resources/js/foodRequests.ts';
import {
    nextProgressPhotoPose,
    overlayPhotoForPose,
    poseSortKey,
    progressPhotoCaptureLabels,
    progressPhotoPoses,
    selectPoseOverlays,
    sortProgressPhotos,
} from '../resources/js/progressPhotos.ts';

test('loads history photos only when rows approach the viewport and ignores collapsed rows', async () => {
    const source = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');
    const declaration = source.slice(source.indexOf('const historyPhotoIds'), source.indexOf('function clearSelectedPhotos'));
    const loadPhotosForMetric = mock.fn(async () => []);
    const observers: Array<{callback: Function; observe: ReturnType<typeof mock.fn>; unobserve: ReturnType<typeof mock.fn>}> = [];
    class Observer {
        callback: Function;
        observe = mock.fn();
        unobserve = mock.fn();
        constructor(callback: Function) {
            this.callback = callback;
            observers.push(this);
        }
    }
    const directive = new Function('IntersectionObserver', 'loadPhotosForMetric', `${stripTypeScriptTypes(declaration)}; return vHistoryPhotos;`)(Observer, loadPhotosForMetric);
    const visibleRow = {}, collapsedRow = {};
    directive.mounted(visibleRow, {value: 'visible'});
    directive.mounted(collapsedRow, {value: 'collapsed'});

    assert.equal(loadPhotosForMetric.mock.callCount(), 0);
    assert.equal(observers.length, 1);
    observers[0].callback([
        {target: visibleRow, isIntersecting: false, intersectionRatio: 0},
        {target: collapsedRow, isIntersecting: true, intersectionRatio: 0},
    ]);
    assert.equal(loadPhotosForMetric.mock.callCount(), 0);

    observers[0].callback([{target: visibleRow, isIntersecting: true, intersectionRatio: 0.5}]);
    await Promise.resolve();

    assert.deepEqual(loadPhotosForMetric.mock.calls.map(call => call.arguments), [['visible']]);
    assert.deepEqual(observers[0].unobserve.mock.calls[0].arguments, [visibleRow]);
    directive.unmounted(collapsedRow);
    assert.deepEqual(observers[0].unobserve.mock.calls[1].arguments, [collapsedRow]);
});

test('fetches camera overlays only while the camera is open', async () => {
    const source = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');
    const declaration = source.match(/async function loadOverlayPhotos\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const cameraOpen = {value: false};
    const overlayByPose = {value: {}};
    const loadHistoryPhotos = mock.fn(async () => {});
    const load = new Function('cameraOpen', 'overlayByPose', 'loadHistoryPhotos', 'selectPoseOverlays', `
        let overlayRequest = 0;
        const props = {history: [{id: 'previous', date: '2026-12-03'}]};
        const photoTargetMetric = {value: null}, metricForm = {date: '2026-12-04'};
        const cachedPhotos = () => [{pose: 'front', url: 'previous.jpg'}];
        ${stripTypeScriptTypes(declaration)}; return loadOverlayPhotos;
    `)(cameraOpen, overlayByPose, loadHistoryPhotos, selectPoseOverlays);

    await load();
    assert.equal(loadHistoryPhotos.mock.callCount(), 0);
    cameraOpen.value = true;
    await load();

    assert.equal(loadHistoryPhotos.mock.callCount(), 1);
    assert.deepEqual(overlayByPose.value, {front: {date: '2026-12-03', photo: {pose: 'front', url: 'previous.jpg'}}});
});

test('orders front, side, then back and leaves unlabeled photos last', () => {
    assert.deepEqual([...progressPhotoPoses], ['front', 'side', 'back']);
    assert.equal(progressPhotoCaptureLabels.front, 'Take front');
    assert.equal(poseSortKey('front'), 0);
    assert.equal(poseSortKey('side'), 1);
    assert.equal(poseSortKey('back'), 2);
    assert.equal(poseSortKey(null), 99);

    const sorted = sortProgressPhotos([
        { id: '2', pose: 'back' },
        { id: '0', pose: null },
        { id: '1', pose: 'front' },
        { id: '3', pose: 'side' },
    ]);

    assert.deepEqual(sorted.map((photo) => photo.id), ['1', '3', '2', '0']);
});

test('ghosts a matching pose and does not borrow a different labeled pose', () => {
    const photos = [
        { id: 'front', pose: 'front' },
        { id: 'back', pose: 'back' },
    ];

    assert.equal(overlayPhotoForPose(photos, 'front')?.id, 'front');
    assert.equal(overlayPhotoForPose(photos, 'side'), null);
    assert.equal(overlayPhotoForPose(photos, 'back')?.id, 'back');
});

test('falls back to photo order only when no poses are labeled', () => {
    const photos = [{ id: 'first', pose: null }, { id: 'second', pose: null }];

    assert.equal(overlayPhotoForPose(photos, 'front')?.id, 'first');
    assert.equal(overlayPhotoForPose(photos, 'side')?.id, 'second');
    assert.equal(overlayPhotoForPose(photos, 'back'), null);
});

test('ghosts each pose from the latest other day that has that pose', () => {
    const overlays = selectPoseOverlays([
        {
            date: '2026-08-20',
            photos: [
                { id: 'today-front', pose: 'front' },
                { id: 'today-back', pose: 'back' },
            ],
        },
        {
            date: '2026-08-10',
            photos: [
                { id: 'older-front', pose: 'front' },
                { id: 'older-side', pose: 'side' },
            ],
        },
    ], '2026-08-21');

    assert.equal(overlays.front?.photo.id, 'today-front');
    assert.equal(overlays.front?.date, '2026-08-20');
    assert.equal(overlays.side?.photo.id, 'older-side');
    assert.equal(overlays.side?.date, '2026-08-10');
    assert.equal(overlays.back?.photo.id, 'today-back');
    assert.equal(overlays.back?.date, '2026-08-20');
});

test('prefers another day over the current day when retaking photos', () => {
    const overlays = selectPoseOverlays([
        {
            date: '2026-08-20',
            photos: [{ id: 'same-front', pose: 'front' }],
        },
        {
            date: '2026-08-10',
            photos: [{ id: 'older-front', pose: 'front' }],
        },
    ], '2026-08-20');

    assert.equal(overlays.front?.photo.id, 'older-front');
    assert.equal(overlays.front?.date, '2026-08-10');
});

test('shows progress photos before notes and distinguishes the heading from pose labels', () => {
    const progressSource = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');

    assert.match(progressSource, /class="text-sm font-semibold text-foreground">Progress photos/);
    assert.match(progressSource, /text-center text-xs text-muted-foreground">\{\{ progressPhotoLabels\[pose\] \}\}/);
    assert.ok(progressSource.indexOf('>Progress photos<') < progressSource.indexOf('>Notes<'));
});

test('shows all three photo poses without horizontal scrolling', () => {
    const progressSource = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');
    const captureSlots = progressSource.match(
        /<div v-if="!isMobile && selectedPhotoCount" aria-label="Progress photo poses"[^]*?Continue photo session/,
    )?.[0] ?? '';

    assert.match(captureSlots, /grid-cols-3/);
    assert.doesNotMatch(captureSlots, /overflow-x-auto|grid-flow-col|auto-cols-/);
    assert.match(captureSlots, /aspect-\[3\/4\]/);
    assert.match(captureSlots, /object-contain/);
    assert.match(captureSlots, /progressPhotoCaptureLabels\[pose\]/);
    assert.match(captureSlots, /openFormCamera\(pose\)/);
    assert.match(captureSlots, /Remove/);
});

test('keeps camera controls clear of system UI and lets Android Back request a safe close', () => {
    const source = readFileSync(new URL('../resources/js/Components/ProgressPhotoSession.vue', import.meta.url), 'utf8');
    const shellSource = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');

    const sheetSource = readFileSync(new URL('../resources/js/Components/AppSheet.vue', import.meta.url), 'utf8');
    assert.match(source, /<AppSheet[\s\S]*?viewport/);
    assert.match(source, /var\(--app-inset-bottom\)/);
    assert.match(source, /aria-label="Flip camera"/);
    assert.match(sheetSource, /window\.addEventListener\('buff:android-back', handleNativeAndroidBack\)/);
    assert.match(shellSource, /new Event\('buff:android-back', \{ cancelable: true \}\)/);
});

test('offers native app settings after camera permission is denied', () => {
    const source = readFileSync(new URL('../resources/js/Components/ProgressPhotoSession.vue', import.meta.url), 'utf8');

    assert.match(source, /permissionDenied\.value = error instanceof Error/);
    assert.match(source, /await BridgeCall\('System\.OpenAppSettings'\)/);
    assert.match(source, /v-if="permissionDenied && canOpenSettings"[^>]+@click="openCameraSettings"/);
    assert.match(source, />Open Buff settings</);
});

test('hydrates dated check-ins and exposes every progress form error', () => {
    const progressSource = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');

    assert.match(progressSource, /\/progress\/body-metrics\/by-date\?\$\{params\.toString\(\)\}/);
    assert.match(progressSource, /hydrateMetricForm\(data\.metric \?\? null\)/);
    assert.match(progressSource, /type="date" :max="today"/);
    assert.match(progressSource, /metricForm\.errors\.notes/);
    assert.match(progressSource, /metricForm\.clearErrors\('notes'\)/);
});

test('keeps failed check-ins locked until a successful retry hydrates the selected date', () => {
    const progressSource = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');
    const loadMetric = progressSource.match(/async function loadMetricForDate\(date: string\): Promise<void> \{[\s\S]*?\n\}/)?.[0] ?? '';

    assert.match(progressSource, /function saveMetric\(\): void \{\s+if \(metricDateLoading\.value \|\| metricLoadError\.value \|\| metricForm\.errors\.date \|\| metricBusy\.value\) \{\s+return;/);
    assert.match(progressSource, /<fieldset :disabled="metricDateLoading \|\| Boolean\(metricLoadError\) \|\| Boolean\(metricForm\.errors\.date\) \|\| metricBusy"/);
    assert.match(progressSource, /data-measurement-footer[^]*?:disabled="metricDateLoading \|\| Boolean\(metricLoadError\) \|\| Boolean\(metricForm\.errors\.date\)"/);
    assert.match(progressSource, /@click="loadMetricForDate\(metricForm\.date\)">Retry loading check-in<\/Button>/);
    assert.match(loadMetric, /hydrateMetricForm\(data\.metric \?\? null\);\s+metricLoadError\.value = '';/);
    assert.doesNotMatch(loadMetric, /metricForm\.clearErrors\(\)|hydrateMetricForm\(null\)/);
});

function metricDateHarness(get: (url: string) => Promise<unknown>, pageData: Record<string, unknown> = {}) {
    const source = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');
    const loader = source.match(/async function loadMetricForDate\(date: string\): Promise<void> \{[\s\S]*?\n\}/)?.[0]
        .replace('(date: string): Promise<void>', '(date)');
    const dateWatcher = source.match(/watch\(\(\) => metricForm.date, \(date\) => \{[\s\S]*?\n\}\);/)?.[0]
        .replace('void loadMetricForDate(date);', 'return loadMetricForDate(date);');
    assert.ok(loader);
    assert.ok(dateWatcher);

    const http = { get: mock.fn(get), isAxiosError: axios.isAxiosError };
    const hydrateMetricForm = mock.fn();
    const clearSelectedPhotos = mock.fn();
    const loadOverlayPhotos = mock.fn();
    const form = {
        errors: {} as Record<string, string>,
        setError(field: string, message: string) { this.errors[field] = message; },
        clearErrors(field?: string) {
            if (field) { delete this.errors[field]; } else { this.errors = {}; }
        },
    };
    const harness = new Function('axios', 'responseErrorMessage', 'metricForm', 'hydrateMetricForm', 'clearSelectedPhotos', 'loadOverlayPhotos', 'pageData', `
        const props = { today: '2026-09-04', history: [], latest: null, range: '30', range_start: '2026-09-04', range_end: '2026-09-04', ...pageData };
        const metricDateLoading = { value: false };
        const metricLoadError = { value: '' };
        let metricDateRequest = 0;
        let selectDate;
        const watch = (_, callback) => { selectDate = callback; };
        ${loader}
        ${dateWatcher}
        return { props, metricDateLoading, metricLoadError, selectDate, retry: loadMetricForDate };
    `)(http, responseErrorMessage, form, hydrateMetricForm, clearSelectedPhotos, loadOverlayPhotos, pageData);

    return { ...harness, form, http, hydrateMetricForm, clearSelectedPhotos, loadOverlayPhotos };
}

test('enables known measurement dates immediately without a duplicate request', () => {
    const saved = {id: 'saved', date: '2026-09-03', weight_kg: 75};
    for (const pageData of [
        {history: [saved]},
        {latest: saved},
        {range_start: '2026-09-01'},
        {range: 'all'},
    ]) {
        const state = metricDateHarness(async () => { throw new Error('No request expected'); }, pageData);

        void state.selectDate('2026-09-03');

        assert.equal(state.metricDateLoading.value, false);
        assert.equal(state.http.get.mock.callCount(), 0);
        assert.deepEqual(state.hydrateMetricForm.mock.calls.at(-1)?.arguments, [pageData.history || pageData.latest ? saved : null]);
    }
});

test('opens a new measurement for today immediately when no reading exists', () => {
    const state = metricDateHarness(async () => { throw new Error('No request expected'); });

    void state.selectDate('2026-09-04');

    assert.equal(state.metricDateLoading.value, false);
    assert.equal(state.http.get.mock.callCount(), 0);
    assert.deepEqual(state.hydrateMetricForm.mock.calls.at(-1)?.arguments, [null]);
});

test('ignores an older lookup when switching to a date already loaded on the page', async () => {
    const response = Promise.withResolvers<unknown>();
    const state = metricDateHarness(() => response.promise);
    const previous = state.selectDate('2026-09-03');
    assert.equal(state.metricDateLoading.value, true);

    await state.selectDate('2026-09-04');
    response.resolve({data: {metric: {weight_kg: 76}}});
    await previous;

    assert.equal(state.metricDateLoading.value, false);
    assert.deepEqual(state.hydrateMetricForm.mock.calls.map(({arguments: args}) => args), [[null], [null], [null]]);
});

test('explains future and empty check-in dates without fetching or offering a network retry', async () => {
    for (const [date, expected] of [['2026-09-05', 'Choose today or an earlier date.'], ['', 'Choose a date.']]) {
        const state = metricDateHarness(async () => { throw new Error('No request expected'); });

        await state.selectDate(date);

        assert.equal(state.form.errors.date, expected);
        assert.equal(state.metricLoadError.value, '');
        assert.equal(state.metricDateLoading.value, false);
        assert.equal(state.http.get.mock.callCount(), 0);
        assert.deepEqual(state.hydrateMetricForm.mock.calls.map(({ arguments: args }) => args), [[null]]);
        assert.equal(state.clearSelectedPhotos.mock.callCount(), 1);
    }
});

test('keeps a corrected date loading until its own check-in has hydrated', async () => {
    const response = Promise.withResolvers<{ data: { metric: { weight_kg: number } } }>();
    const state = metricDateHarness(() => response.promise);
    await state.selectDate('2026-09-05');

    const loading = state.selectDate('2026-09-03');

    assert.equal(state.form.errors.date, undefined);
    assert.equal(state.metricDateLoading.value, true);
    response.resolve({ data: { metric: { weight_kg: 75 } } });
    await loading;
    assert.equal(state.metricDateLoading.value, false);
    assert.equal(state.metricLoadError.value, '');
    assert.deepEqual(state.hydrateMetricForm.mock.calls.at(-1)?.arguments, [{ weight_kg: 75 }]);
});

test('shows the server date validation error when the client date limit is stale', async () => {
    const state = metricDateHarness(async () => {
        throw { isAxiosError: true, response: { status: 422, data: { errors: { date: ['The date must be a date before or equal to today.'] } } } };
    });
    state.props.today = '2026-09-05';

    await state.selectDate('2026-09-05');

    assert.equal(state.form.errors.date, 'The date must be a date before or equal to today.');
    assert.equal(state.metricLoadError.value, '');
    assert.equal(state.metricDateLoading.value, false);
});

test('keeps connection failures retryable and clears them only after successful hydration', async () => {
    let connected = false;
    const state = metricDateHarness(async () => {
        if (!connected) { throw new Error('Offline'); }
        return { data: { metric: null } };
    });
    await state.selectDate('2026-09-03');
    assert.match(state.metricLoadError.value, /Check your connection/);
    assert.equal(state.form.errors.date, undefined);
    connected = true;

    await state.retry('2026-09-03');

    assert.equal(state.metricLoadError.value, '');
    assert.equal(state.metricDateLoading.value, false);
    assert.equal(state.http.get.mock.callCount(), 2);
});

test('reads native JSON-string date validation without presenting a connection retry', async () => {
    const state = metricDateHarness(async () => {
        throw { isAxiosError: true, response: { status: 422, data: JSON.stringify({ errors: { date: ['Choose today or an earlier date.'] } }) } };
    });
    state.props.today = '2026-09-05';

    await state.selectDate('2026-09-05');

    assert.equal(state.form.errors.date, 'Choose today or an earlier date.');
    assert.equal(state.metricLoadError.value, '');
    assert.equal(state.metricDateLoading.value, false);
});

test('ignores late check-in success and validation errors after selecting another date', async () => {
    for (const outcome of ['success', 'validation']) {
        const response = Promise.withResolvers<unknown>();
        const state = metricDateHarness(() => response.promise);
        const previous = state.selectDate('2026-09-03');
        await state.selectDate('2026-09-05');

        if (outcome === 'success') {
            response.resolve({ data: { metric: { weight_kg: 76 } } });
        } else {
            response.reject({ isAxiosError: true, response: { status: 422, data: { errors: { date: ['Stale server date error'] } } } });
        }
        await previous;

        assert.equal(state.form.errors.date, 'Choose today or an earlier date.');
        assert.equal(state.metricLoadError.value, '');
        assert.equal(state.metricDateLoading.value, false);
        assert.deepEqual(state.hydrateMetricForm.mock.calls.map(({ arguments: args }) => args), [[null], [null]]);
        assert.equal(state.loadOverlayPhotos.mock.callCount(), 0);
    }
});

test('keeps failed photo loads retryable and every pose retakeable', () => {
    const progressSource = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');

    assert.doesNotMatch(progressSource, /\.catch\(\(\) => cachePhotos\(metricId, \[\]\)\)/);
    assert.match(progressSource, /Could not load progress photos\. Check your connection and try again\./);
    const session = readFileSync(new URL('../resources/js/Components/ProgressPhotoSession.vue', import.meta.url), 'utf8');
    assert.match(session, /Could not prepare that image\. Choose another photo\./);
    assert.match(progressSource, /Retake \$\{photoPoseLabel\(photo\.pose\)\.toLowerCase\(\)\} photo/);
    assert.match(session, /<AppSheet/);
});


test('guides the next missing pose and leaves existing photos alone', () => {
    assert.equal(nextProgressPhotoPose('front', ['front']), 'side');
    assert.equal(nextProgressPhotoPose('front', ['front', 'back']), 'side');
    assert.equal(nextProgressPhotoPose('side', ['side', 'back']), 'front');
    assert.equal(nextProgressPhotoPose('back', ['front', 'side', 'back']), null);
});

test('never uses a future or same-day photo as the previous photo', () => {
    const metrics = [
        {date: '2026-12-03', photos: [{id: 'today', pose: 'front'}]},
        {date: '2026-12-04', photos: [{id: 'future', pose: 'back'}]},
        {date: '2026-12-01', photos: [{id: 'previous', pose: 'front'}]},
    ];
    assert.equal(selectPoseOverlays(metrics, '2026-12-03').front?.photo.id, 'previous');
    assert.equal(selectPoseOverlays(metrics, '2026-12-03').back, undefined);
    assert.deepEqual(selectPoseOverlays(metrics, '2026-11-30'), {});
});
