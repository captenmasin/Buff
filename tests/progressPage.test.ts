import {DropdownMenuRoot as DropdownMenu, DropdownMenuTrigger} from 'reka-ui';
import {PopoverRoot as Popover, PopoverContent, PopoverTrigger} from 'reka-ui';
import {parseDate} from '@internationalized/date';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {computed, createSSRApp, defineAsyncComponent, nextTick, reactive, ref, watch} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {NumberFieldRoot as NumberField, NumberFieldInput, NumberFieldDecrement, NumberFieldIncrement} from 'reka-ui';
import {formatDisplayDate, parseLocalDate} from '../resources/js/dateFormat.ts';
import {formatWeight, weightUnitLabel, formatBodyValue, measurementFromCm, weightFromKg} from '../resources/js/bodyUnits.ts';
import {measurementFields, type MeasurementKey} from '../resources/js/progressMeasurements.ts';
import {progressPhotoPoses, progressPhotoLabels, progressPhotoCaptureLabels, isProgressPhotoPose, selectPoseOverlays} from '../resources/js/progressPhotos.ts';

const source = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');
const columnsSource = readFileSync(new URL('../resources/js/Pages/ProgressColumns.vue', import.meta.url), 'utf8');
const swipeSource = readFileSync(new URL('../resources/js/Components/SwipeActions.vue', import.meta.url), 'utf8');

test('updates numeric readings and keeps cleared optional fields empty', () => {
    const declaration = source.match(/function updateMetricNumber\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const cleared: string[] = [];
    const metricForm = {weight_kg: 80, body_fat_percent: 20, chest_cm: 92, clearErrors: (field: string) => cleared.push(field)};
    const update = new Function('metricForm', `${stripTypeScriptTypes(declaration)}; return updateMetricNumber;`)(metricForm);

    update('weight_kg', 80.1);
    update('body_fat_percent', undefined);
    update('chest_cm', 92.1);

    assert.equal(metricForm.weight_kg, 80.1);
    assert.equal(metricForm.body_fat_percent, '');
    assert.equal(metricForm.chest_cm, 92.1);
    assert.deepEqual(cleared, ['weight_kg', 'body_fat_percent', 'chest_cm']);
});

test('closes revealed swipe actions with Escape without intercepting it on a closed row', () => {
    const declaration = swipeSource.match(/function handleEscape\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const events: string[] = [];
    const expanded = ref(false);
    const escape = new Function('expanded', 'closeActions', `${stripTypeScriptTypes(declaration)}; return handleEscape;`)(expanded, () => events.push('close'));
    const event = {stopPropagation: () => events.push('stop')};

    escape(event);
    assert.deepEqual(events, []);
    expanded.value = true;
    escape(event);

    assert.deepEqual(events, ['stop', 'close']);
});

function historyMonthState(history: object[]) {
    const declarations = source.slice(source.indexOf('const historyMonths = computed'), source.indexOf('const rangeOptions = ['));
    const props = reactive({history});
    const controls = new Function('props', 'computed', 'ref', 'parseLocalDate', `${stripTypeScriptTypes(declarations)}; return {months: historyMonths, collapsed: collapsedHistoryMonths, toggle: toggleHistoryMonth};`)(props, computed, ref, parseLocalDate);
    return {props, ...controls};
}

test('opens only the newest history month by default and preserves individual toggles', () => {
    const {props, collapsed, toggle} = historyMonthState([{date: '2025-12-01'}, {date: '2026-12-02'}, {date: '2026-11-30'}]);
    assert.deepEqual([...collapsed.value], ['2026-11', '2025-12']);
    toggle('2026-12');
    toggle('2025-12');
    assert.deepEqual([...collapsed.value], ['2026-12', '2026-11']);
    toggle('2026-12');
    assert.deepEqual([...collapsed.value], ['2026-11']);
    props.history = [...props.history, {date: '2026-10-01'}];
    assert.deepEqual([...collapsed.value], ['2026-11', '2026-10']);
});

test('groups history by month and year, newest first, without reordering the source', () => {
    const history = [
        {id: 'old', date: '2025-12-03'},
        {id: 'november', date: '2026-11-30'},
        {id: 'december-first', date: '2026-12-01'},
        {id: 'december-latest', date: '2026-12-03'},
    ];
    const {props, months} = historyMonthState(history);

    assert.deepEqual(months.value.map(month => [month.label, month.metrics.map(metric => metric.id)]), [
        ['December 2026', ['december-latest', 'december-first']],
        ['November 2026', ['november']],
        ['December 2025', ['old']],
    ]);
    assert.equal(history[0].id, 'old');
    props.history = [];
    assert.deepEqual(months.value, []);
});

function drawerControls(uploaded = true, photos = 0) {
    const declarations = ['closeMetricDrawer', 'saveMetric'].map(name => {
        const declaration = source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration, name);
        return declaration;
    }).join('\n');

    return new Function('ref', 'computed', 'reactive', `
        const metricDrawerOpen = ref(true), photoUploading = ref(false), photoUploadError = ref('');
        const selectedPhotoCount = ref(${photos});
        const isMobile = ref(false), pendingMetricAction = ref(null);
        const metricDateLoading = ref(false), metricLoadError = ref('');
        const props = {range: '30', history: [{id: 'check-in', date: '2026-12-03'}]};
        let callbacks, cleared = false, posts = 0;
        const metricForm = reactive({
            date: '2026-12-03', processing: false, errors: {},
            transform() {return this;},
            post(url, options) {posts++; callbacks = options;},
        });
        const metricBusy = computed(() => metricForm.processing || photoUploading.value);
        const uploadSelectedPhotos = async () => ${uploaded};
        const clearSelectedPhotos = () => {cleared = true;};
        const loadOverlayPhotos = () => {};
        ${stripTypeScriptTypes(declarations)}
        return {metricDrawerOpen, metricForm, photoUploading, photoUploadError, closeMetricDrawer, saveMetric,
            saved: () => callbacks.onSuccess({props}), cleared: () => cleared, posts: () => posts};
    `)(ref, computed, reactive);
}

test('keeps the measurement drawer open while saving or uploading photos', () => {
    const state = drawerControls();

    state.metricForm.processing = true;
    state.closeMetricDrawer();
    assert.equal(state.metricDrawerOpen.value, true);
    state.metricForm.processing = false;
    state.photoUploading.value = true;
    state.closeMetricDrawer();
    assert.equal(state.metricDrawerOpen.value, true);
    state.photoUploading.value = false;
    state.closeMetricDrawer();
    assert.equal(state.metricDrawerOpen.value, false);
});

for (const photos of [0, 2]) {
    test(`closes the drawer after the measurement and ${photos} photos save successfully`, async () => {
        const state = drawerControls(true, photos);
        state.saveMetric();
        assert.equal(state.metricDrawerOpen.value, true);

        await state.saved();

        assert.equal(state.metricDrawerOpen.value, false);
        assert.equal(state.cleared(), true);
    });
}

test('preserves the open drawer and selected photos when the upload fails', async () => {
    const state = drawerControls(false, 2);
    state.saveMetric();

    await state.saved();

    assert.equal(state.metricDrawerOpen.value, true);
    assert.equal(state.cleared(), false);
});

async function overview(latest: {date: string; weight_kg: number; body_fat_percent: number | null} | null, history: object[] = [], delta: {body_fat_percent: number | null} | null = null, targetWeight: number | null = null, collapsedMonths?: string[], photos: Record<string, {id: string; url: string; pose: string}[]> = {}) {
    const template = source.slice(source.indexOf('<template>') + 10, source.indexOf('        <ProgressDetailsSheet')) + '</section>';
    const icon = {template: '<svg />'};
    const historyState = historyMonthState(history);
    return renderToString(createSSRApp({
        template,
        directives: {'history-photos': {}},
        components: {
            Head: {template: '<span />'},
            PageHeader: {template: '<header><h1><slot /></h1><slot name="actions" /></header>'},
            ProgressColumns: {props: ['columns', 'hasLatest'], template: columnsSource.match(/<template>([^]*)<\/template>/)?.[1]},
            Button: {template: '<button><slot /></button>'},
            Tabs: {props: ['modelValue', 'options', 'label'], template: '<div role="group" :aria-label="label"><button v-for="option in options" :aria-pressed="modelValue === option.value">{{ option.label }}</button></div>'},
            Link: {props: ['href'], template: '<a :href="href"><slot /></a>'},
            ProgressTrendChart: {template: '<div>Trend chart</div>'},
            Plus: icon, Pencil: icon, CaretDown: icon, TrendingUp: icon, TrendingDown: icon, ImageIcon: icon, Trash2: icon,
            SwipeActions: {
                props: ['label'],
                components: {DropdownMenu, DropdownMenuTrigger, DropdownMenuContent: {template: '<span />'}, AppSheet: {template: '<span />'}, CloseButton: {template: '<button />'}, Button: {template: '<button><slot /></button>'}, More: icon},
                template: swipeSource.match(/<template>([^]*?)<\/template>/)?.[1],
                setup: () => ({menuOpen: false, setMenuOpen() {}, finishMenuClose() {}, openDrawer() {}, finishDrawerClose() {}, drawerOpen: false, titleId: "test-actions", runSwipeAction: action => action(), expanded: false, trigger: null, syncExpanded() {}, handleEscape() {}, handleContentFocus() {}, closeActions() {}}),
            },
            Select: {props: ['modelValue'], template: '<div><slot /></div>'},
            SelectTrigger: {template: '<button role="combobox"><slot /></button>'},
            SelectValue: {template: '<span />'},
            SelectContent: {template: '<div role="listbox"><slot /></div>'},
            SelectItem: {props: ['value'], template: '<div role="option"><slot /></div>'},
            MobileProgressPhotos: {template: '<section>Progress photos</section>'},
            BodyMeasurements: {template: '<section />'},
        },
        setup: () => ({
            isMobile: false, progressColumns: false, latest, history, historyMonths: historyMonthState(history).months, hasHistory: history.length > 0, metricDrawerOpen: false,
            collapsedHistoryMonths: collapsedMonths ? new Set(collapsedMonths) : historyState.collapsed,
            latestWeight: latest?.weight_kg, displayTargetWeight: targetWeight, hasTrendDelta: false,
            trend: null, hasDelta: delta !== null, delta, currentBmi: null, displayHeight: null,
            hasBodyFatChart: false, range: '30', rangeOptions: [{key: '30', label: '30 days', accessibleLabel: '30 days'}, {key: 'all', label: 'All time', accessibleLabel: 'All time'}],
            activeChart: 0, weightChartData: [], weightChartConfig: {}, chartDomain: [], weightChartLines: [],
            preferences: {weight_unit: 'kg', height_unit: 'cm', measurement_unit: 'cm'},
            energy: null, hasMeasurements: false, weightDeltaClass: '', bodyFatDeltaClass: '', photoCache: photos,
            photoPoseLabel: (pose: string) => progressPhotoLabels[pose] ?? 'Progress photo',
            formatDisplayDate, formatWeight, weightUnitLabel, formatBodyValue, measurementFromCm, weightFromKg,
        }),
    }));
}

test('renders compact history readings with a details action and separate swipe actions', async () => {
    const html = await overview(null, [
        {id: 'november', date: '2026-11-30', weight_kg: 81, body_fat_percent: null, notes: 'November check-in'},
        {id: 'december', date: '2026-12-02', weight_kg: 80, body_fat_percent: 20, notes: 'December check-in'},
    ]);

    assert.match(html, /<h3 id="history-2026-12"[^]*?<span>December 2026<\/span>/);
    assert.match(html, /<h3 id="history-2026-11"[^]*?<span>November 2026<\/span>/);
    assert.ok(html.indexOf('Wed 2 December') < html.indexOf('Mon 30 November'));
    assert.doesNotMatch(html, /December check-in|November check-in/);
    assert.match(html, /80<span[^>]*>kg<\/span>/);
    assert.match(html, /20% body fat/);
    assert.match(html, /Wed 2 December<\/span>/);
    assert.match(html, /aria-label="Actions for measurements on 2026-12-02" inert/);
    assert.match(html, /aria-label="View progress update from 2026-12-02" aria-haspopup="dialog"/);
    assert.match(html, /<button[^>]*aria-haspopup="menu"[^>]*aria-label="Actions for measurements on 2026-12-02"/);
    assert.match(html, /aria-expanded="false" aria-controls="history-entries-2026-11"/);
    assert.doesNotMatch(html, />Edit</);
    for (const action of ['Edit measurements for', 'View progress photos for', 'Remove progress item from']) {
        assert.ok(html.includes(`aria-label="${action} 2026-12-02"`));
    }
});

test('shows one photo preview and a count when a history entry has multiple photos', async () => {
    const photos = ['front', 'side', 'back'].map(pose => ({id: pose, pose, url: `/${pose}.jpg`}));
    const html = await overview(null, [{id: 'december', date: '2026-12-02', weight_kg: 80, body_fat_percent: null}], null, null, [], {december: photos});

    assert.match(html, /aria-label="View 3 progress photos from 2026-12-02"/);
    assert.match(html, /src="\/front.jpg"/);
    assert.doesNotMatch(html, /src="\/(?:side|back).jpg"/);
    assert.match(html, /width="48" height="48" loading="lazy"/);
    assert.match(html, /aria-hidden="true">3<\/span>/);
});

for (const collapsed of [false, true]) {
    test(`keeps month contents ${collapsed ? 'inert when collapsed' : 'accessible when expanded'}`, async () => {
        const html = await overview(null, [{id: 'december', date: '2026-12-02', weight_kg: 80, body_fat_percent: null}], null, null, collapsed ? ['2026-12'] : []);

        assert.ok(html.includes(`aria-expanded="${!collapsed}" aria-controls="history-entries-2026-12"`));
        const panel = html.match(/<div id="history-entries-2026-12"[^>]*>/)?.[0] ?? '';
        assert.ok(panel.includes('t-acc-panel'));
        assert.ok(panel.includes(`aria-hidden="${collapsed}"`));
        assert.equal(/\sinert(?:\s|>)/.test(panel), collapsed);
    });
}

test('offers measurement entry without rendering a large inline form for a new user', async () => {
    const html = await overview(null);

    assert.match(html, /aria-label="Log measurement"/);
    assert.match(html, /No measurements yet/);
    assert.doesNotMatch(html, /<form|Trend chart|Weight trend/);
});

test('retains the latest summary and range controls when the selected period has no measurements', async () => {
    const html = await overview({date: '2026-10-01', weight_kg: 82, body_fat_percent: null});

    assert.match(html, /Latest measurements/);
    assert.match(html, /82/);
    assert.match(html, /Thu, 1 October 2026/);
    assert.match(html, /No measurements in this period/);
    assert.match(html, /All time/);
    assert.doesNotMatch(html, /No measurements yet|Trend chart/);
});

test('does not claim body fat is unchanged when the previous entry has no body-fat reading', async () => {
    const html = await overview({date: '2026-12-03', weight_kg: 82, body_fat_percent: 20}, [], {body_fat_percent: null});

    assert.match(html, /Body fat/);
    assert.doesNotMatch(html, /No change/);
});

function editControls(weightUnit = 'kg', measurementUnit = 'cm') {
    const functions = ['openMetricDrawer', 'hydrateMetricForm', 'loadMetricForDate'].map(name => {
        const declaration = source.match(new RegExp(`(?:async )?function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration, name);
        return declaration;
    }).join('\n');
    const dateWatcher = source.match(/watch\(\(\) => metricForm.date, \(date\) => \{[^]*?\n\}\);/)?.[0];
    assert.ok(dateWatcher);
    const metric = {date: '2026-12-01', weight_kg: 80, body_fat_percent: 18.5, chest_cm: 100, waist_cm: 85, hips_cm: 95, upper_arm_cm: 33, thigh_cm: 55, notes: 'Morning check-in'};
    const requests: string[] = [];
    const state = new Function('ref', 'reactive', 'watch', 'weightFromKg', 'measurementFromCm', 'axios', 'props', `
        const metricDrawerOpen = ref(false), editingMetric = ref(false), metricDateLoading = ref(false);
        const photosExpanded = ref(false), notesExpanded = ref(false), formMetric = ref(null);
        const loadPhotosForMetric = async () => [];
        const metricLoadError = ref('Old error'), photoUploadError = ref('Old upload error'), cameraError = ref('Old camera error');
        let metricDateRequest = 0, clearedPhotos = 0, metricRowTrigger = null;
        const metricForm = reactive({date: props.today, errors: {weight_kg: 'Old error'},
            defaults() {}, clearErrors() {this.errors = {};}, setError(field, error) {this.errors[field] = error;}});
        const clearSelectedPhotos = () => {clearedPhotos++;};
        const loadOverlayPhotos = () => {};
        ${stripTypeScriptTypes(functions)}
        const stop = ${dateWatcher};
        return {metricDrawerOpen, editingMetric, metricDateLoading, metricLoadError, photoUploadError, cameraError, metricForm, openMetricDrawer, stop, clearedPhotos: () => clearedPhotos};
    `)(ref, reactive, watch, weightFromKg, measurementFromCm, {get: async (url: string) => {
        requests.push(url);
        return {data: {metric: url.endsWith(metric.date) ? metric : null}};
    }}, {today: '2026-12-03', history: [], latest: null, range: '30', range_start: '2026-12-03', range_end: '2026-12-03', preferences: {weight_unit: weightUnit, measurement_unit: measurementUnit}});

    return {...state, requests, metric};
}

test('opens the chosen historical entry from its edit action with saved weight, body fat, measurements and notes', async () => {
    const state = editControls();

    const rowClick = source.match(/:aria-label="`Edit measurements for \$\{metric\.date\}`"[^>]*@click="([^"]+)"/)?.[1];
    assert.ok(rowClick);
    new Function('openMetricDrawer', 'metric', 'trigger', 'run', rowClick)(state.openMetricDrawer, {date: '2026-12-01'}, undefined, action => action());
    await nextTick();

    assert.equal(state.metricDrawerOpen.value, true);
    assert.equal(state.editingMetric.value, true);
    assert.equal(state.metricForm.date, '2026-12-01');
    for (const field of ['weight_kg', 'body_fat_percent', 'chest_cm', 'waist_cm', 'hips_cm', 'upper_arm_cm', 'thigh_cm', 'notes']) {
        assert.equal(state.metricForm[field], state.metric[field]);
    }
    assert.deepEqual(state.metricForm.errors, {});
    assert.equal(state.photoUploadError.value, '');
    assert.equal(state.metricLoadError.value, '');
    assert.equal(state.requests.length, 1);
    state.stop();
});

test('opens today for a new measurement after editing a historical entry and reloads a reselected date', async () => {
    const state = editControls();
    state.openMetricDrawer('2026-12-01');
    await nextTick();
    state.openMetricDrawer('2026-12-01');
    await nextTick();
    assert.equal(state.requests.length, 2);
    assert.equal(state.metricForm.weight_kg, 80);

    state.openMetricDrawer();
    await nextTick();

    assert.equal(state.metricForm.date, '2026-12-03');
    assert.equal(state.metricForm.weight_kg, '');
    assert.equal(state.metricForm.body_fat_percent, '');
    assert.equal(state.metricForm.chest_cm, '');
    assert.equal(state.metricForm.notes, '');
    assert.equal(state.editingMetric.value, false);
    state.stop();
});

test('converts saved weight and measurements into the user’s display units before editing', async () => {
    const state = editControls('lb', 'in');

    state.openMetricDrawer('2026-12-01');
    await nextTick();

    assert.equal(state.metricForm.weight_kg, 176.4);
    assert.equal(state.metricForm.chest_cm, 39.4);
    assert.equal(state.metricForm.waist_cm, 33.5);
    assert.equal(state.metricForm.body_fat_percent, 18.5);
    state.stop();
});


test('preserves the selected metric and expanded measurements when changing the date range', () => {
    const visit = source.match(/function visitRange\(range: string\): void \{[^]*?\n\}/)?.[0];
    assert.ok(visit);
    const visits: unknown[] = [];
    const visitRange = new Function('router', `${stripTypeScriptTypes(visit)}; return visitRange;`)({visit: (...args: unknown[]) => visits.push(args)});

    visitRange('90');

    assert.deepEqual(visits, [['/progress?range=90', {preserveScroll: true, preserveState: true}]]);
});


test('shows the Compact header with one weight and body-fat summary and a target action', async () => {
    const html = await overview({date: '2026-12-03', weight_kg: 82.4, body_fat_percent: 18.5}, [], null, 80);

    assert.match(html, /Latest measurements/);
    assert.match(html, /82.4/);
    assert.match(html, /18.5/);
    assert.doesNotMatch(html, /aria-label="Edit latest measurements"/);
    assert.match(html, /Target 80 kg/);
    assert.match(html, /href="\/settings\/goals"/);
    assert.equal((html.match(/<dt[^>]*>Body fat<\/dt>/g) ?? []).length, 1);
    assert.doesNotMatch(html, /Weight trend|No change/);
});

test('prevents another measurement submission while saving or uploading photos', () => {
    const state = drawerControls();
    state.metricForm.processing = true;
    state.saveMetric();
    state.metricForm.processing = false;
    state.photoUploading.value = true;
    state.saveMetric();
    assert.equal(state.posts(), 0);

    state.photoUploading.value = false;
    state.saveMetric();
    assert.equal(state.posts(), 1);
});

async function measurementEditor(options: {mobile?: boolean; editing?: boolean; loading?: boolean; loadError?: string; dateError?: string; saving?: boolean; notesError?: string; expanded?: boolean; latestWeight?: number; weightUnit?: 'kg' | 'lb'; latestBodyFat?: number; measurementUnit?: 'cm' | 'in'; measurements?: Partial<Record<MeasurementKey, number>>} = {}) {
    const start = source.indexOf('<form', source.indexOf('labelled-by="log-measurement-title"'));
    const template = source.slice(start, source.indexOf('</form>', start) + 7);
    const icon = {template: '<svg />'};
    const metricForm = {date: '2026-12-03', weight_kg: options.editing ? 80 : '', body_fat_percent: options.editing ? 20 : '',
        ...Object.fromEntries(measurementFields.map(field => [field.key, ''])),
        notes: '', errors: {date: options.dateError, notes: options.notesError}, clearErrors() {}};
    const measurements = Object.fromEntries(measurementFields.map(field => [field.key, options.measurements?.[field.key] == null ? null : {value_cm: options.measurements[field.key]}]));
    const app = createSSRApp({
        template,
        directives: {'form-feedback': {getSSRProps: () => ({})}},
        components: {
            Popover, PopoverTrigger, PopoverContent,
            Calendar: {template: '<div />'},
            NumberField, NumberFieldInput, NumberFieldDecrement, NumberFieldIncrement,
            Textarea: {props: ['modelValue'], template: '<textarea>{{ modelValue }}</textarea>'},
            Button: {props: ['disabled', 'loading'], template: '<button :disabled="disabled || loading"><slot /></button>'},
            Camera: icon, CaretDown: icon, X: icon, ImageIcon: icon,
        },
        setup: () => ({isMobile: Boolean(options.mobile), metricDatePickerOpen: false, metricDateFormatter: new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}), parseDate, parseLocalDate, mobileFormPhotos: [], metricForm, today: '2026-12-03', metricBusy: Boolean(options.saving), editingMetric: Boolean(options.editing),
            metricDateLoading: Boolean(options.loading), metricLoadError: options.loadError ?? '', photoUploading: false,
            preferences: {weight_unit: options.weightUnit ?? 'kg', measurement_unit: options.measurementUnit ?? 'cm'}, weightMinimum: 20, weightMaximum: 1000,
            latest: options.latestBodyFat == null ? null : {body_fat_percent: options.latestBodyFat},
            previousWeight: options.latestWeight == null ? '' : String(weightFromKg(options.latestWeight, options.weightUnit ?? 'kg')), measurements, measurementFields, measurementFromCm, weightFromKg,
            formatBodyValue, formatWeight, weightUnitLabel, photosExpanded: Boolean(options.expanded), notesExpanded: Boolean(options.expanded), selectedPhotos: {}, selectedPhotoCount: 0,
            cameraError: '', photoUploadError: '', cameraPermissionDenied: false, canOpenCameraSettings: false,
            progressPhotoPoses, progressPhotoLabels, progressPhotoCaptureLabels,
        }),
    });
    return (await renderToString(app)).replace(/<!--[^]*?-->/g, '');
}

for (const measurementUnit of ['cm', 'in'] as const) {
    test(`shows previous readings as placeholders in ${measurementUnit} without filling new values`, async () => {
        const previous = {chest_cm: 92, waist_cm: 75, hips_cm: 94, upper_arm_cm: 29.8, thigh_cm: 52};
        const html = await measurementEditor({latestBodyFat: 20.2, measurementUnit, measurements: previous});
        const bodyFat = html.match(/<input[^>]*aria-label="Body fat %"[^>]*>/)?.[0] ?? '';
        assert.match(bodyFat, /placeholder="20.2"/);
        assert.match(bodyFat, /\svalue(?:="")?(?=\s|>)/);
        for (const {key, label} of measurementFields) {
            const input = html.match(new RegExp(`<input[^>]*aria-label="${label} ${measurementUnit}"[^>]*>`))?.[0] ?? '';
            assert.ok(input.includes(`placeholder="${measurementFromCm(previous[key], measurementUnit)}"`));
            assert.match(input, /\svalue(?:="")?(?=\s|>)/);
        }
    });
}

test('keeps the empty placeholder when a measurement has never been recorded', async () => {
    const html = await measurementEditor();
    for (const label of ['Body fat %', ...measurementFields.map(field => `${field.label} cm`)]) {
        const input = html.match(new RegExp(`<input[^>]*aria-label="${label}"[^>]*>`))?.[0] ?? '';
        assert.match(input, /placeholder="—"/);
    }
});

test('provides labelled increment and decrement buttons for every measurement', async () => {
    const html = await measurementEditor();
    for (const field of ['weight', 'body fat', ...measurementFields.map(field => field.label.toLowerCase())]) {
        for (const action of ['Increase', 'Decrease']) {
            assert.ok(html.includes(`aria-label="${action} ${field}"`));
        }
    }
    assert.equal((html.match(/role="spinbutton"/g) ?? []).length, 7);
});

for (const editing of [false, true]) {
    test(`keeps the ${editing ? 'save' : 'add'} action outside the scrolling fields`, async () => {
        const html = await measurementEditor({editing});

        assert.match(html, new RegExp(editing ? 'Save changes' : 'Add measurement'));
        assert.match(html, /<\/fieldset>\s*<\/div>\s*<footer[^>]*data-measurement-footer/);
        assert.match(html, /<footer[^]*?<button[^>]*type="submit"/);
        assert.match(html, /<\/footer>\s*<\/form>/);
        assert.match(html, /name="chest_cm"/);
        assert.match(html, /name="thigh_cm"/);
        assert.doesNotMatch(html, /<details[^]*?Body measurements/);
    });
}

for (const options of [{loading: true}, {loadError: 'Could not load check-in'}, {dateError: 'Choose an earlier date'}, {saving: true}]) {
    test(`disables saving while the measurement is blocked by ${Object.keys(options)[0]}`, async () => {
        const html = await measurementEditor(options);

        assert.match(html, /<footer[^]*?<button[^>]*disabled/);
        assert.match(html, /<fieldset[^>]*disabled/);
    });
}

function metricSectionControls(section: 'photos' | 'notes', appReducedMotion = false, systemReducedMotion = false) {
    const declaration = source.match(/async function toggleMetricSection\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const expanded = ref(false);
    const otherExpanded = ref(false);
    const scrolls: object[] = [];
    const animation = Promise.withResolvers<void>();
    const panel = ref({getAnimations: () => [{finished: animation.promise}], scrollIntoView: (options: object) => scrolls.push(options)});
    const document = {documentElement: {hasAttribute: () => appReducedMotion}};
    const window = {matchMedia: () => ({matches: systemReducedMotion})};
    const toggleSection = new Function('photosExpanded', 'photosPanel', 'notesExpanded', 'notesPanel', 'nextTick', 'document', 'window', `${stripTypeScriptTypes(declaration)}; return toggleMetricSection;`)(
        section === 'photos' ? expanded : otherExpanded, section === 'photos' ? panel : ref(null),
        section === 'notes' ? expanded : otherExpanded, section === 'notes' ? panel : ref(null), nextTick, document, window,
    );
    return {toggle: () => toggleSection(section), expanded, otherExpanded, panel, animation, scrolls};
}

for (const section of ['photos', 'notes'] as const) {
    for (const [appReducedMotion, systemReducedMotion] of [[false, false], [true, false], [false, true]]) {
        test(`reveals ${section} after expansion with app reduced motion ${appReducedMotion} and system reduced motion ${systemReducedMotion}`, async () => {
            const state = metricSectionControls(section, appReducedMotion, systemReducedMotion);
            const opening = state.toggle();
            await nextTick();
            assert.equal(state.expanded.value, true);
            assert.equal(state.otherExpanded.value, false);
            assert.deepEqual(state.scrolls, []);

            state.animation.resolve();
            await opening;

            assert.deepEqual(state.scrolls, [{block: 'nearest', behavior: appReducedMotion || systemReducedMotion ? 'instant' : 'smooth'}]);
            await state.toggle();
            assert.equal(state.expanded.value, false);
            assert.equal(state.scrolls.length, 1);
        });
    }

    test(`does not scroll to ${section} when expansion is cancelled or the editor closes`, async () => {
        for (const interruption of ['collapse', 'unmount', 'cancel']) {
            const state = metricSectionControls(section);
            const opening = state.toggle();
            await nextTick();

            if (interruption === 'collapse') await state.toggle();
            if (interruption === 'unmount') state.panel.value = null;
            if (interruption === 'cancel') state.animation.reject(new Error('Animation cancelled'));
            else state.animation.resolve();
            await opening;

            assert.deepEqual(state.scrolls, []);
        }
    });
}

test('opens notes and shows their validation error without requiring the user to find it', async () => {
    const html = await measurementEditor({notesError: 'Notes are too long'});

    assert.match(html, /<button[^>]*aria-expanded="true" aria-controls="metric-notes"/);
    assert.match(html, /id="metric-notes" class="t-acc-panel" aria-hidden="false"/);
    assert.match(html, /id="metric-notes-error"[^>]*role="alert">Notes are too long/);
});

for (const expanded of [false, true]) {
    test(`keeps collapsible content ${expanded ? 'available when open' : 'inert when closed'} with matching trigger state`, async () => {
        const html = await measurementEditor({expanded});
        for (const id of ['metric-progress-photos', 'metric-notes']) {
            assert.ok(html.includes(`aria-expanded="${expanded}" aria-controls="${id}"`));
            const panel = html.match(new RegExp(`<div id="${id}"[^>]*>`))?.[0] ?? '';
            assert.ok(panel.includes(`aria-hidden="${!expanded}"`));
            assert.equal(/\sinert(?:\s|>)/.test(panel), !expanded);
        }
    });
}

function mobileDraft(mobile = true) {
    const declarations = ['requestMetricDate', 'closeMetricDrawer', 'discardMetricDraft'].map(name => {
        const declaration = source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration);
        return declaration;
    }).join('\n');
    return new Function('ref', 'reactive', `
        const isMobile = ref(${mobile}), metricBusy = ref(false), metricDrawerOpen = ref(true);
        const pendingMetricAction = ref(null), metricDatePickerOpen = ref(true), selectedPhotoCount = ref(0);
        const metricForm = reactive({date: '2026-12-04', weight_kg: 82.4, notes: 'Morning', isDirty: false});
        const clearSelectedPhotos = () => {selectedPhotoCount.value = 0;};
        ${stripTypeScriptTypes(declarations)}
        return {metricForm, metricBusy, metricDrawerOpen, metricDatePickerOpen, pendingMetricAction, selectedPhotoCount, requestMetricDate, closeMetricDrawer, discardMetricDraft};
    `)(ref, reactive);
}

test('protects mobile measurement edits on close until discard is confirmed', () => {
    const state = mobileDraft();
    state.metricForm.isDirty = true;
    state.closeMetricDrawer();
    assert.equal(state.metricDrawerOpen.value, true);
    assert.equal(state.pendingMetricAction.value, 'close');
    state.pendingMetricAction.value = null;
    assert.equal(state.metricForm.weight_kg, 82.4);
    assert.equal(state.metricForm.notes, 'Morning');
    state.closeMetricDrawer();
    state.discardMetricDraft();
    assert.equal(state.metricDrawerOpen.value, false);
});

test('protects photo-only drafts and keeps the original date until discard is confirmed', () => {
    const state = mobileDraft();
    state.selectedPhotoCount.value = 2;
    state.requestMetricDate('2026-12-02');
    assert.equal(state.metricForm.date, '2026-12-04');
    assert.equal(state.selectedPhotoCount.value, 2);
    assert.equal(state.pendingMetricAction.value, '2026-12-02');
    state.pendingMetricAction.value = null;
    assert.equal(state.metricForm.date, '2026-12-04');
    state.closeMetricDrawer();
    assert.equal(state.metricDrawerOpen.value, true);
    state.discardMetricDraft();
    assert.equal(state.selectedPhotoCount.value, 0);
    assert.equal(state.metricDrawerOpen.value, false);
});

test('changes a dirty mobile date only after confirmation and leaves pristine dates immediate', () => {
    const state = mobileDraft();
    state.requestMetricDate('2026-12-03');
    assert.equal(state.metricForm.date, '2026-12-03');
    assert.equal(state.metricDatePickerOpen.value, false);
    state.metricForm.isDirty = true;
    state.metricDatePickerOpen.value = true;
    state.requestMetricDate('2026-12-02');
    assert.equal(state.metricDatePickerOpen.value, false);
    assert.equal(state.metricForm.date, '2026-12-03');
    state.discardMetricDraft();
    assert.equal(state.metricForm.date, '2026-12-02');
    assert.equal(state.pendingMetricAction.value, null);
});

test('preserves desktop dismissal and prevents date changes while saving', () => {
    const state = mobileDraft(false);
    state.metricForm.isDirty = true;
    state.requestMetricDate('2026-12-02');
    assert.equal(state.metricForm.date, '2026-12-02');
    state.closeMetricDrawer();
    assert.equal(state.metricDrawerOpen.value, false);
    state.metricBusy.value = true;
    state.requestMetricDate('2026-12-01');
    assert.equal(state.metricForm.date, '2026-12-02');
});

for (const units of [{weightUnit: 'kg', measurementUnit: 'cm'}, {weightUnit: 'lb', measurementUnit: 'in'}] as const) {
    test(`mobile uses previous ${units.weightUnit} and ${units.measurementUnit} readings as placeholders without entering them`, async () => {
        const html = await measurementEditor({mobile: true, ...units, latestWeight: 50.4, latestBodyFat: 20.2, measurements: {chest_cm: 92, upper_arm_cm: 29.8}});
        for (const [label, placeholder] of [
            [`Weight ${units.weightUnit}`, String(weightFromKg(50.4, units.weightUnit))],
            ['Body fat %', '20.2'],
            [`Chest ${units.measurementUnit}`, String(measurementFromCm(92, units.measurementUnit))],
            [`Upper arm ${units.measurementUnit}`, String(measurementFromCm(29.8, units.measurementUnit))],
            [`Waist ${units.measurementUnit}`, '—'],
        ]) {
            const input = html.match(new RegExp(`<input[^>]*aria-label="${label}"[^>]*>`))?.[0] ?? '';
            assert.ok(input.includes(`placeholder="${placeholder}"`));
            assert.match(input, /\svalue(?:="")?(?=\s|>)/);
        }
        assert.doesNotMatch(html, /Last:/);
        assert.match(html, /data-mobile-measurement-footer/);
    });
}

test('mobile weight change uses chronological readings in the selected display unit', () => {
    const declaration = source.match(/const mobileWeightChange = computed\([^]*?\n\}\);/)?.[0];
    assert.ok(declaration);
    const history = [{date: '2026-12-04', weight_kg: 80.6}, {date: '2026-11-04', weight_kg: 82.2}];
    for (const unit of ['kg', 'lb'] as const) {
        const props = reactive({history, preferences: {weight_unit: unit}});
        const change = new Function('props', 'computed', 'weightFromKg', `${stripTypeScriptTypes(declaration)}; return mobileWeightChange;`)(props, computed, weightFromKg);
        const expected = Math.round((weightFromKg(80.6, unit)! - weightFromKg(82.2, unit)!) * 10) / 10;
        assert.equal(change.value, expected);
        assert.equal(history[0].date, '2026-12-04');
        props.history = [history[0]];
        assert.equal(change.value, null);
        props.history = [];
        assert.equal(change.value, null);
    }
});

const mobilePhotoSource = readFileSync(new URL('../resources/js/Components/MobileProgressPhotos.vue', import.meta.url), 'utf8');

function mobilePhotoEntry() {
    const script = mobilePhotoSource.match(/<script setup lang="ts">([^]*?)<\/script>/)![1].replace(/^import .*;$/gm, '');
    const calls: Array<{method: string; url: string; data?: unknown}> = [];
    let available = true;
    let refreshAvailable = true;
    let response = {groups: [{id: '2026-12-03', date: '2026-12-03', photos: [{id: 'old', pose: 'front', url: '/old.jpg'}]}]};
    const axios = {
        isAxiosError: () => false,
        get: async (url: string) => {calls.push({method: 'GET', url}); if (!available || !refreshAvailable) throw new Error('Offline'); return {data: response};},
        post: async (url: string, data: unknown) => {calls.push({method: 'POST', url, data}); if (!available) throw new Error('Offline');},
        delete: async (url: string) => {calls.push({method: 'DELETE', url}); if (!available) throw new Error('Offline');},
    };
    const state = new Function('ref', 'computed', 'defineAsyncComponent', 'defineProps', 'defineExpose', 'onMounted', 'onUnmounted', 'axios', 'backgroundGet', 'photoDataUrl', 'progressPhotoPoses', 'isProgressPhotoPose', 'selectPoseOverlays', `
        ${stripTypeScriptTypes(script)}
        return {groups, loading, loadError, viewingDate, sessionOpen, sessionDate, initialPose, startAtPose, saving, saveError, pendingDelete, deleteError, showDate, startSession, changeDate, refresh, savePhotos, requestDelete, deletePhoto};
    `)(ref, computed, defineAsyncComponent, () => ({today: '2026-12-04'}), () => {}, () => {}, () => {}, axios, axios.get,
        async (file: File) => 'data:image/jpeg;base64,' + file.name, progressPhotoPoses, isProgressPhotoPose, selectPoseOverlays);
    return {...state, calls, setAvailable: (value: boolean) => {available = value;}, setRefreshAvailable: (value: boolean) => {refreshAvailable = value;}, setResponse: (value: typeof response) => {response = value;}};
}

test('photo collections load independently and keep existing photos available after a failed refresh', async () => {
    const state = mobilePhotoEntry();
    await state.refresh();
    assert.equal(state.groups.value[0].date, '2026-12-03');
    state.setAvailable(false);

    await state.refresh();

    assert.equal(state.groups.value[0].photos[0].id, 'old');
    assert.equal(state.loadError.value, 'Could not load progress photos.');
    assert.equal(state.loading.value, false);
    state.setAvailable(true);
    await state.refresh();
    assert.equal(state.loadError.value, '');
    assert.ok(state.calls.every(call => call.url === '/progress/photos'));
});

test('Add progress photos starts a dated photo session without opening or loading a measurement', () => {
    const state = mobilePhotoEntry();

    state.startSession();

    assert.equal(state.sessionOpen.value, true);
    assert.equal(state.sessionDate.value, '2026-12-04');
    assert.equal(state.startAtPose.value, false);
    assert.deepEqual(state.calls, []);
});

test('retaking a photo preserves its date and selects the requested pose', () => {
    const state = mobilePhotoEntry();

    state.startSession('2026-12-03', 'side');

    assert.equal(state.sessionOpen.value, true);
    assert.equal(state.sessionDate.value, '2026-12-03');
    assert.equal(state.initialPose.value, 'side');
    assert.equal(state.startAtPose.value, true);
    assert.deepEqual(state.calls, []);
});

test('saving photos sends only the date and images and returns to the saved collection', async () => {
    const state = mobilePhotoEntry();
    const file = new File(['photo'], 'front.jpg', {type: 'image/jpeg'});
    state.startSession();
    state.changeDate('2026-12-03');

    await state.savePhotos({front: {file, preview: 'blob:front', pose: 'front'}});

    assert.equal(state.sessionOpen.value, false);
    assert.equal(state.viewingDate.value, '2026-12-03');
    assert.equal(state.saving.value, false);
    assert.deepEqual(state.calls, [
        {method: 'POST', url: '/progress/photos', data: {date: '2026-12-03', poses: ['front'], photos: ['data:image/jpeg;base64,front.jpg']}},
        {method: 'GET', url: '/progress/photos'},
    ]);
});

test('failed standalone saves keep the session open and can be retried', async () => {
    const state = mobilePhotoEntry();
    const file = new File(['photo'], 'side.jpg', {type: 'image/jpeg'});
    const selected = {side: {file, preview: 'blob:side', pose: 'side'}};
    state.startSession();
    state.setAvailable(false);

    await state.savePhotos(selected);

    assert.equal(state.sessionOpen.value, true);
    assert.equal(state.saving.value, false);
    assert.match(state.saveError.value, /Could not save/);
    assert.equal(selected.side.file, file);
    state.setAvailable(true);
    await state.savePhotos(selected);
    assert.equal(state.sessionOpen.value, false);
});

test('future or missing photo dates cannot submit a photo', async () => {
    for (const date of ['', '2026-12-05']) {
        const state = mobilePhotoEntry();
        state.startSession();
        state.changeDate(date);

        await state.savePhotos({front: {file: new File(['photo'], 'front.jpg'), preview: 'blob:front', pose: 'front'}});

        assert.equal(state.sessionOpen.value, true);
        assert.match(state.saveError.value, /Choose today or an earlier date/);
        assert.deepEqual(state.calls, []);
    }
});

test('a failed photo deletion stays confirmable and a queued photo can be deleted on retry', async () => {
    const state = mobilePhotoEntry();
    state.requestDelete({id: 'pending:upload', pose: 'front', url: 'blob:photo', pending: true});
    state.setAvailable(false);

    await state.deletePhoto();

    assert.equal(state.pendingDelete.value.id, 'pending:upload');
    assert.match(state.deleteError.value, /Could not delete/);
    state.setAvailable(true);
    await state.deletePhoto();
    assert.equal(state.pendingDelete.value, null);
    assert.ok(state.calls.some(call => call.method === 'DELETE' && call.url === '/progress/photos/pending%3Aupload'));
});

test('a deleted photo stays removed when refreshing the gallery fails afterwards', async () => {
    const state = mobilePhotoEntry();
    const photo = {id: 'pending:upload', pose: 'front', url: 'blob:photo', pending: true};
    state.groups.value = [{id: '2026-12-04', date: '2026-12-04', photos: [photo]}];
    state.requestDelete(photo);
    state.setRefreshAvailable(false);

    await state.deletePhoto();

    assert.equal(state.pendingDelete.value, null);
    assert.equal(state.deleteError.value, '');
    assert.deepEqual(state.groups.value, []);
    assert.match(state.loadError.value, /Could not load/);
});
