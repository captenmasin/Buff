import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {computed, nextTick, reactive, ref, watch} from 'vue';
import {compileTemplate, parse} from 'vue/compiler-sfc';
import {isProgressPhotoPose, progressPhotoLabels, progressPhotoPoses} from '../resources/js/progressPhotos.ts';
import {formatDisplayDate, parseLocalDate} from '../resources/js/dateFormat.ts';

const source = readFileSync(new URL('../resources/js/Components/ProgressPhotoViewer.vue', import.meta.url), 'utf8');
const photo = (id: string, pose: string | null) => ({id, pose, url: `/${id}.jpg`});

function viewer() {
    const props = reactive({metricId: 'today', date: '2026-12-04', photos: [photo('front', 'front'), photo('side', 'side')],
        groups: [
            {id: 'today', date: '2026-12-04', photos: [photo('front', 'front')]},
            {id: 'previous', date: '2026-11-01', photos: [photo('previous-front', 'front')]},
            {id: 'side-only', date: '2026-10-01', photos: [photo('previous-side', 'side')]},
        ], loading: false, error: ''});
    const script = source.match(/<script setup lang="ts">([^]*?)<\/script>/)![1].replace(/^import .*;$/gm, '');
    const state = new Function('defineProps', 'defineEmits', 'computed', 'ref', 'watch', 'isProgressPhotoPose', 'progressPhotoLabels', 'formatDisplayDate', `
        ${stripTypeScriptTypes(script)}
        return {selectedId, compareId, zoom, active, comparisonGroups, missingPoses};
    `)(() => props, () => () => {}, computed, ref, watch, isProgressPhotoPose, progressPhotoLabels, formatDisplayDate);
    return {...state, props};
}

test('compiles the mobile viewer template', () => {
    const {descriptor} = parse(source);
    assert.deepEqual(compileTemplate({source: descriptor.template!.content, filename: 'ProgressPhotoViewer.vue', id: 'viewer'}).errors, []);
});

test('compares the same pose on another date and never offers the current date', () => {
    const state = viewer();
    assert.equal(state.active.value.id, 'front');
    assert.deepEqual(state.comparisonGroups.value.map(group => group.id), ['previous']);
    state.compareId.value = 'previous';
    assert.equal(state.comparisonGroups.value[0].photos[0].id, 'previous-front');
    state.selectedId.value = 'side';
    assert.deepEqual(state.comparisonGroups.value.map(group => group.id), ['side-only']);
    assert.ok(!state.comparisonGroups.value.some(group => group.id === state.compareId.value));
});

test('changing pose or date resets zoom and clears an incompatible comparison', async () => {
    const state = viewer();
    state.zoom.value = 3;
    state.compareId.value = 'previous';
    state.selectedId.value = 'side';
    await nextTick();
    assert.equal(state.zoom.value, 1);
    assert.equal(state.compareId.value, '');
    state.zoom.value = 2;
    state.props.metricId = 'previous';
    state.props.photos = [photo('previous-front', 'front')];
    await nextTick();
    assert.equal(state.active.value.id, 'previous-front');
    assert.equal(state.zoom.value, 1);
});

test('handles empty and legacy photo sets without comparing unrelated unlabeled images', () => {
    const state = viewer();
    assert.equal(state.missingPoses.value, true);
    state.props.photos.push(photo('back', 'back'));
    assert.equal(state.missingPoses.value, false);
    state.props.photos = [photo('legacy', null)];
    assert.deepEqual(state.comparisonGroups.value, []);
    state.props.photos = [];
    assert.equal(state.active.value, undefined);
    assert.deepEqual(state.comparisonGroups.value, []);
});

const panelSource = readFileSync(new URL('../resources/js/Components/ProgressPhotoComparePanel.vue', import.meta.url), 'utf8');
function panel(initialGroupId = 'today', initialCompareId = 'previous') {
    const props = reactive({initialGroupId, initialCompareId, initialPose: 'front', groups: [
        {id: 'today', date: '2026-12-04', photos: [photo('front', 'front'), photo('side', 'side')]},
        {id: 'previous', date: '2026-11-01', photos: [photo('previous-front', 'front')]},
        {id: 'earliest', date: '2026-10-01', photos: [photo('earliest-front', 'front'), photo('earliest-side', 'side')]},
        {id: 'legacy', date: '2026-09-01', photos: [photo('legacy', null)]},
    ]});
    const script = panelSource.match(/<script setup lang="ts">([^]*?)<\/script>/)![1].replace(/^import .*;$/gm, '');
    const state = new Function('defineProps', 'defineEmits', 'computed', 'ref', 'watch', 'onMounted', 'progressPhotoLabels', 'progressPhotoPoses', 'formatDisplayDate', 'parseLocalDate', `
        ${stripTypeScriptTypes(script)}
        return {beforeId, afterId, before, after, items, pose, poses, eligibleGroups, mode, zoom, imageFailed, selectDate, dateLabel};
    `)(() => props, () => () => {}, computed, ref, watch, () => {}, progressPhotoLabels, progressPhotoPoses, formatDisplayDate, parseLocalDate);
    return {...state, props};
}

test('compiles the Compact comparison panel template', () => {
    const {descriptor} = parse(panelSource);
    assert.deepEqual(compileTemplate({source: descriptor.template!.content, filename: 'ProgressPhotoComparePanel.vue', id: 'compare-panel'}).errors, []);
});

test('slider orders matching photos by date even when viewing the older date', () => {
    for (const state of [panel(), panel('previous', 'today')]) {
        assert.deepEqual(state.items.value.map(item => item.url), ['/previous-front.jpg', '/front.jpg']);
        assert.equal(state.mode.value, 'slider');
    }
});

test('switching comparison views resets zoom without losing the selected date', async () => {
    const state = panel();
    state.zoom.value = 2;
    state.mode.value = 'side-by-side';
    await nextTick();
    assert.equal(state.zoom.value, 1);
    assert.equal(state.beforeId.value, 'previous');
    assert.equal(state.afterId.value, 'today');
    state.mode.value = 'slider';
    await nextTick();
    assert.deepEqual(state.items.value.map(item => item.url), ['/previous-front.jpg', '/front.jpg']);
});

test('date controls reject duplicates and unavailable poses and keep before and after chronological', async () => {
    const state = panel();
    state.zoom.value = 2;
    state.imageFailed.value = true;
    state.selectDate('before', 'earliest');
    await nextTick();
    assert.equal(state.beforeId.value, 'earliest');
    assert.equal(state.afterId.value, 'today');
    assert.equal(state.zoom.value, 1);
    assert.equal(state.imageFailed.value, false);
    state.selectDate('after', 'earliest');
    state.selectDate('after', 'legacy');
    assert.equal(state.afterId.value, 'today');
    state.selectDate('after', 'previous');
    assert.equal(state.afterId.value, 'previous');
    state.selectDate('before', 'today');
    assert.equal(state.beforeId.value, 'previous');
    assert.equal(state.afterId.value, 'today');
});

test('switching poses retains available dates and chooses a matching replacement for the other date', async () => {
    const state = panel();
    assert.deepEqual(state.poses.value, ['front', 'side']);
    state.pose.value = 'side';
    await nextTick();
    assert.equal(state.beforeId.value, 'earliest');
    assert.equal(state.afterId.value, 'today');
    assert.deepEqual(state.items.value.map(item => item.url), ['/earliest-side.jpg', '/side.jpg']);
    assert.deepEqual(state.eligibleGroups.value.map(group => group.id), ['earliest', 'today']);
});

test('refreshing photo groups replaces stale dates and handles fewer than two matching photos', async () => {
    const state = panel();
    state.props.groups = state.props.groups.filter(group => group.id !== 'previous');
    await nextTick();
    assert.equal(state.beforeId.value, 'earliest');
    state.props.groups = state.props.groups.filter(group => group.id === 'today');
    await nextTick();
    assert.equal(state.items.value.length, 1);
    assert.deepEqual(state.poses.value, []);
});

test('date labels include the year when the collection crosses years', () => {
    const state = panel();
    assert.equal(state.dateLabel('2026-11-01'), '1 November');
    state.props.groups.push({id: 'last-year', date: '2025-11-01', photos: [photo('last-year-front', 'front')]});
    assert.equal(state.dateLabel('2025-11-01'), '1 November 2025');
    assert.equal(state.dateLabel('2026-11-01'), '1 November 2026');
});
