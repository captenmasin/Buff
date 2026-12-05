import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {computed, createSSRApp, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {formatWeight, formatBodyValue, measurementFromCm, weightFromKg} from '../resources/js/bodyUnits.ts';
import {formatDisplayDate} from '../resources/js/dateFormat.ts';
import {measurementFields} from '../resources/js/progressMeasurements.ts';

const source = readFileSync(new URL('../resources/js/Components/ProgressDetailsSheet.vue', import.meta.url), 'utf8');
const page = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');
const template = source.match(/<template>([^]*?)<\/template>/)?.[1];
assert.ok(template);
const metric = {id: 'check-in', date: '2026-12-03', weight_kg: 80, body_fat_percent: 20, chest_cm: 100, waist_cm: 80, hips_cm: null, upper_arm_cm: null, thigh_cm: null, notes: 'Morning check-in\n<script>show as text</script>', trend_kg: null};

async function renderDetails(selected: object | null = metric, options = {weightUnit: 'kg', measurementUnit: 'cm', photoCount: 0}) {
    const props = {metric: selected, ...options};
    const events: unknown[][] = [];
    const buttons = new Map<string, () => void>();
    const declarations = source.slice(source.indexOf('const props'), source.indexOf('</script>'));
    const controls = new Function('withDefaults', 'defineProps', 'defineEmits', 'useId', 'computed', 'ref', 'measurementFields', 'measurementFromCm', `${stripTypeScriptTypes(declarations)}; return {titleId, measurements, requestAction, finishClose, emit};`)(
        value => value, () => props, () => (...event: unknown[]) => events.push(event), () => 'progress-details-title', computed, ref, measurementFields, measurementFromCm,
    );
    const html = await renderToString(createSSRApp({
        template,
        components: {
            AppSheet: {props: ['open', 'labelledBy'], template: '<section v-if="open" role="dialog" :aria-labelledby="labelledBy"><slot /></section>'},
            Button: {
                template: '<button><slot /></button>',
                setup: (_props, {attrs}) => { buttons.set(String(attrs['aria-label'] ?? 'View photos'), attrs.onClick as () => void); },
            },
            CloseButton: {
                template: '<button />',
                setup: (_props, {attrs}) => { buttons.set(String(attrs['aria-label']), attrs.onClick as () => void); },
            },
            Pencil: {template: '<svg />'}, ImageIcon: {template: '<svg />'}, Trash2: {template: '<svg />'},
        },
        setup: () => ({...props, ...controls, formatDisplayDate, formatWeight, formatBodyValue, weightFromKg}),
    }));

    return {html, events, buttons, ...controls};
}

test('shows saved progress readings and full notes as text in a labelled details card', async () => {
    const {html} = await renderDetails();

    assert.match(html, /role="dialog" aria-labelledby="progress-details-title"/);
    for (const text of ['Thu, 3 December 2026', '80', 'kg', 'Body fat', '20', '%', 'Chest', '100', 'Waist', 'cm', 'Notes', 'Morning check-in']) assert.ok(html.includes(text), text);
    assert.doesNotMatch(html, /Hips|Upper arm|Thigh|<form|<input|line-clamp|<script>/);
    assert.match(html, /&lt;script&gt;show as text&lt;\/script&gt;/);
});

test('uses the selected weight and measurement units and omits absent readings', async () => {
    const {html} = await renderDetails(metric, {weightUnit: 'lb', measurementUnit: 'in', photoCount: 0});
    assert.match(html, /176\.4/);
    assert.match(html, /39\.4/);
    assert.match(html, />lb</);
    assert.match(html, />in</);

    const empty = await renderDetails({...metric, body_fat_percent: null, chest_cm: null, waist_cm: null, notes: null});
    assert.doesNotMatch(empty.html, /<dl|Body fat|Chest|Waist|Notes|View \d+ progress photo/);
    assert.doesNotMatch((await renderDetails(null)).html, /role="dialog"/);
});

for (const [kind, label] of [['edit', 'Edit measurement'], ['photos', 'View photos']] as const) {
    test(`closes details before opening ${kind} for the selected update`, async () => {
        const controls = await renderDetails(metric, {weightUnit: 'kg', measurementUnit: 'cm', photoCount: 3});
        assert.match(controls.html, /View 3 progress photos/);
        controls.buttons.get(label)!();
        assert.deepEqual(controls.events, [['close']]);

        const event = new Event('closeAutoFocus', {cancelable: true});
        controls.finishClose(event);
        assert.ok(event.defaultPrevented);
        assert.deepEqual(controls.events, [['close'], [kind, metric]]);
        controls.finishClose(event);
        assert.equal(controls.events.filter(([name]) => name === kind).length, 1);
    });
}

test('routes delete to confirmation and lets a normal dismissal restore focus', async () => {
    const controls = await renderDetails();
    controls.buttons.get('Delete progress update')!();
    assert.deepEqual(controls.events, [['delete', metric]]);
    controls.buttons.get('Close progress details')!();
    const event = new Event('closeAutoFocus', {cancelable: true});
    controls.finishClose(event);
    assert.equal(event.defaultPrevented, false);
    assert.deepEqual(controls.events, [['delete', metric], ['close'], ['closeAutoFocus', event]]);
});

test('a history row selects the saved update without opening the editor', () => {
    const viewedMetric = ref(null);
    const photos: string[] = [];
    const declaration = page.match(/function openMetricDetails\([^]*?\n\}/)?.[0];
    const click = page.match(/:aria-label="`View progress update from \$\{metric\.date\}`"[^>]*@click="([^"]+)"/)?.[1];
    assert.ok(declaration);
    assert.ok(click);
    const open = new Function('viewedMetric', 'hapticImpact', 'loadPhotosForMetric', `let metricRowTrigger = null; ${stripTypeScriptTypes(declaration)}; return openMetricDetails;`)(viewedMetric, () => {}, async (id: string) => { photos.push(id); });

    new Function('openMetricDetails', 'metric', '$event', click)(open, metric, {currentTarget: null});
    assert.deepEqual(viewedMetric.value, metric);
    assert.deepEqual(photos, [metric.id]);
});

for (const mobile of [false, true]) {
    test(`opens the existing ${mobile ? 'mobile' : 'desktop'} photo viewer from details without a click event`, () => {
        const declaration = page.match(/function openPhotos\([^]*?\n\}/)?.[0];
        assert.ok(declaration);
        const viewed: unknown[][] = [];
        const open = new Function('isMobile', 'mobilePhotos', 'viewingPhotoId', 'hapticImpact', 'window', 'HTMLElement', 'showPhotos', `let photoTrigger = null; ${stripTypeScriptTypes(declaration)}; return openPhotos;`)(
            ref(mobile), {value: {showDate: (...args: unknown[]) => viewed.push(args)}}, ref(''), () => {}, {setTimeout: (callback: () => void) => callback()}, class {}, (selected: object) => viewed.push([selected]),
        );

        open(metric);
        assert.deepEqual(viewed, mobile ? [[metric.date, '']] : [[metric]]);
    });
}

test('keeps progress details open if deletion fails and dismisses the matching update after success', () => {
    const declaration = page.match(/function confirmDelete\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const viewedMetric = ref(metric);
    const pendingDelete = ref(metric);
    const deleteError = ref('');
    const deleteProcessing = ref(false);
    const requests: {url: string; options: any}[] = [];
    const confirm = new Function('pendingDelete', 'viewedMetric', 'deleteProcessing', 'deleteError', 'props', 'router', 'closeMetricDetails', `${stripTypeScriptTypes(declaration)}; return confirmDelete;`)(
        pendingDelete, viewedMetric, deleteProcessing, deleteError, {range: '30'}, {delete: (url, options) => requests.push({url, options})}, () => { viewedMetric.value = null; },
    );

    confirm();
    assert.equal(requests[0].url, '/progress/body-metrics/check-in?range=30');
    requests[0].options.onError();
    requests[0].options.onFinish();
    assert.equal(viewedMetric.value?.id, metric.id);
    assert.match(deleteError.value, /Couldn’t delete/);

    confirm();
    requests[1].options.onSuccess();
    requests[1].options.onFinish();
    assert.equal(viewedMetric.value, null);
    assert.equal(pendingDelete.value, null);
    assert.equal(deleteError.value, '');
});

test('shows stones and pounds in progress details instead of a total-pounds value', async () => {
    const {html} = await renderDetails(metric, {weightUnit: 'st_lb', measurementUnit: 'cm', photoCount: 0});

    assert.match(html, /12 st 8\.4 lb/);
    assert.doesNotMatch(html, /176\.4|st_lb/);
});
