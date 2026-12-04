import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createSSRApp} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {workoutTypes, workoutEfforts} from '../resources/js/workoutLogging.ts';

const source = readFileSync(new URL('../resources/js/Pages/Today.vue', import.meta.url), 'utf8');
const start = source.indexOf('<section v-if="workoutsOnly"');
const template = source.slice(start, source.indexOf('<Link v-if="!workoutsOnly"', start));

async function renderWorkouts(workouts: object[], health: {available: boolean; connected: boolean} | null = null): Promise<string> {
    return renderToString(createSSRApp({
        template,
        components: {
            Button: {template: '<button><slot /></button>'},
            Popover: {template: '<div><slot :close="() => {}" /></div>'},
            PopoverTrigger: {template: '<div><slot /></div>'},
            PopoverContent: {template: '<div><slot /></div>'},
            EllipsisVertical: {template: '<svg />'},
            Pencil: {template: '<svg />'},
            Trash2: {template: '<svg />'},
            RefreshCw: {template: '<svg />'},
            Barbell: {template: '<svg />'},
            Plus: {template: '<svg />'},
        },
        setup: () => ({
            workoutsOnly: true,
            isToday: true,
            workoutTypes,
            workoutEfforts,
            summary: {log: {burned_calories: 350}, workouts},
            showHealthConnect: health !== null,
            healthImport: health ? {name: 'Apple Health', state: health} : null,
            canSyncHealthConnect: health?.connected ?? false,
            healthConnectLoading: false,
            syncHealthConnect: () => {},
            connectHealthConnect: () => {},
            startEditingWorkout: () => {},
            requestDelete: () => {},
            openWorkout: () => {},
        }),
    }));
}

test('shows stored workout durations in minutes without inventing missing durations', async () => {
    const html = await renderWorkouts([
        {id: 'walk', title: 'Evening walk', logged_time: '18:00', calories_burned: 200, duration_seconds: 2700},
        {id: 'manual', title: 'Manual workout', logged_time: null, calories_burned: 150, duration_seconds: null},
        {id: 'short', title: 'Short workout', logged_time: null, calories_burned: 1, duration_seconds: 20},
    ]);

    assert.match(html, /18:00[^]*45 min/);
    assert.match(html, /Short workout[^]*1 min/);
    const manualRow = html.slice(html.indexOf('Manual workout'), html.indexOf('</li>', html.indexOf('Manual workout')));
    assert.doesNotMatch(manualRow, /\d+ min/);
});

test('only offers health actions when the provider is available', async () => {
    for (const health of [null, {available: false, connected: false}]) {
        assert.doesNotMatch(await renderWorkouts([], health), /Apple Health|>\s*Connect\s*<|Sync health workouts/);
    }
    const disconnected = await renderWorkouts([], {available: true, connected: false});
    assert.match(disconnected, /Apple Health/);
    assert.match(disconnected, />\s*Connect\s*</);
    const connected = await renderWorkouts([], {available: true, connected: true});
    assert.match(connected, /Sync health workouts/);
    assert.doesNotMatch(connected, />\s*Connect\s*</);
});

test('keeps the empty day clear without an empty workout row', async () => {
    const html = await renderWorkouts([]);

    assert.match(html, /No workouts logged/);
    assert.match(html, /<button[^]*?>[^]*?Log workout[^]*?<\/button>/);
    assert.doesNotMatch(html, /<li\b/);
});

test('shows optional workout details and renders notes as text', async () => {
    const html = await renderWorkouts([{id: 'walk', title: 'Evening walk', logged_time: '18:00', calories_burned: 200, duration_seconds: 2700, workout_type: 'walking', effort: 'moderate', notes: '<script>alert(1)</script>'}]);

    assert.match(html, /Walking · 18:00 · 45 min · Moderate/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<script>/);
});
