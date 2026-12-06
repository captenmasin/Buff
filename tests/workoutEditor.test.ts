import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {router, useForm} from '@inertiajs/vue3';
import {compileTemplate, parse} from 'vue/compiler-sfc';
import {computed, nextTick, ref} from 'vue';
import {workoutDrafts, workoutTypes} from '../resources/js/workoutLogging.ts';

const source = readFileSync(new URL('../resources/js/Components/Add/WorkoutEditor.vue', import.meta.url), 'utf8');

function createEditor(props: any, events: unknown[][] = []) {
    const hooks: (() => void)[] = [];
    const declarations = source.slice(source.indexOf('const draftKey'), source.indexOf('</script>'));
    const controls = new Function('useForm', 'props', 'emit', 'hapticImpact', 'computed', 'ref', 'onBeforeUnmount', 'workoutDrafts', 'workoutTypes', 'nextTick', 'formElement', `${stripTypeScriptTypes(declarations)}; return {workoutForm, addWorkout, durationMinutes, toggleEffort, workoutTypeSelection, notesExpanded, notesOpen, importedProvider};`)(
        useForm, props, (...event: unknown[]) => events.push(event), () => {}, computed, ref, (hook: () => void) => hooks.push(hook), workoutDrafts, workoutTypes, nextTick, ref(null),
    );
    return {...controls, unmount: () => hooks.forEach(hook => hook())};
}

test('submits the selected workout date, retains validation errors, and signals only successful saves', async context => {
    const requests: {url: string; data: any; options: any}[] = [];
    context.mock.method(router, 'post', (url, data, options) => requests.push({url, data, options}));
    const events: unknown[][] = [];
    const controls = createEditor({date: '2026-11-28'}, events);
    controls.workoutForm.title = 'Evening walk';
    controls.workoutForm.calories_burned = 175;
    controls.workoutForm.time = '18:30';
    controls.workoutForm.workout_type = 'walking';
    controls.durationMinutes.value = 45;
    controls.workoutForm.effort = 'easy';
    controls.workoutForm.notes = 'Incline treadmill';

    controls.addWorkout();
    requests[0].options.onStart();
    controls.addWorkout();

    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, '/workouts');
    assert.equal(requests[0].options.replace, true);
    assert.deepEqual(requests[0].data, {date: '2026-11-28', title: 'Evening walk', calories_burned: 175, time: '18:30', workout_type: 'walking', duration_seconds: 2700, effort: 'easy', notes: 'Incline treadmill'});
    assert.deepEqual(events, [['busy', true]]);

    requests[0].options.onError({title: 'Enter a title.'});
    requests[0].options.onFinish();

    assert.equal(controls.workoutForm.errors.title, 'Enter a title.');
    assert.equal(controls.workoutForm.title, 'Evening walk');
    assert.deepEqual(events, [['busy', true], ['busy', false]]);

    controls.addWorkout();
    requests[1].options.onStart();
    await requests[1].options.onSuccess({});
    requests[1].options.onFinish();

    assert.deepEqual(events.slice(2), [['busy', true], ['saved'], ['busy', false]]);
});

test('edits the selected workout without rounding its imported duration and allows details to clear', context => {
    const requests: {url: string; data: any}[] = [];
    context.mock.method(router, 'put', (url, data) => requests.push({url, data}));
    const workout = {id: 'workout-1', title: 'Run', calories_burned: 200, logged_time: '07:30', duration_seconds: 125, workout_type: 'running', effort: 'hard', notes: 'Hills'};
    const controls = createEditor({date: '2026-11-28', workout});

    controls.addWorkout();

    assert.equal(requests[0].url, '/workouts/workout-1');
    assert.equal(requests[0].data.duration_seconds, 125);
    assert.equal(requests[0].data.notes, 'Hills');
    controls.durationMinutes.value = '';
    controls.workoutForm.workout_type = '';
    controls.workoutForm.effort = '';
    controls.workoutForm.notes = '';
    controls.addWorkout();
    assert.equal(requests[1].data.duration_seconds, null);
    assert.equal(requests[1].data.workout_type, '');
    assert.equal(requests[1].data.effort, '');
    assert.equal(requests[1].data.notes, '');
});

test('allows effort to change or clear and keeps notes collapsed until opened or invalid', () => {
    const controls = createEditor({date: '2026-12-04', workout: {notes: 'Leg day'}});

    assert.equal(controls.notesOpen.value, false);
    controls.workoutTypeSelection.value = 'cycling';
    assert.equal(controls.workoutForm.workout_type, 'cycling');
    controls.workoutTypeSelection.value = '__unset__';
    assert.equal(controls.workoutForm.workout_type, '');
    controls.workoutForm.setError('effort', 'Choose an effort.');
    controls.toggleEffort('easy');
    assert.equal(controls.workoutForm.effort, 'easy');
    assert.equal(controls.workoutForm.errors.effort, undefined);
    controls.toggleEffort('hard');
    assert.equal(controls.workoutForm.effort, 'hard');
    controls.toggleEffort('hard');
    assert.equal(controls.workoutForm.effort, '');
    controls.notesExpanded.value = true;
    assert.equal(controls.notesOpen.value, true);
    controls.notesExpanded.value = false;
    assert.equal(controls.workoutForm.notes, 'Leg day');
    controls.workoutForm.setError('notes', 'Too long.');
    assert.equal(controls.notesOpen.value, true);
    controls.durationMinutes.value = 30;
    assert.equal(controls.workoutForm.duration_seconds, 1800);
    controls.durationMinutes.value = undefined;
    assert.equal(controls.workoutForm.duration_seconds, null);
});

test('compiles the workout fields used by the shared drawer', () => {
    const {descriptor} = parse(source);

    assert.deepEqual(compileTemplate({source: descriptor.template!.content, filename: 'WorkoutEditor.vue', id: 'workout-editor'}).errors, []);
    const appShell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    assert.match(appShell, /<WorkoutEditor[^>]*:date="workoutDate" drawer/);
});

test('opens direct workout links in the shared card with the requested date', async () => {
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declarations = ['openAddFromUrl', 'openWorkout'].map(name => shell.match(new RegExp(`(?:async )?function ${name}\\([^]*?\\n\\}`))![0]).join('\n');
    const cleaned: string[] = [];
    const workoutDate = ref('');
    const open = new Function('ref', 'workoutDate', 'router', `
        const window = {location: {origin: 'https://buff.test'}};
        const barcodeDate = ref('2026-12-04'), workoutDrawerOpen = ref(false), workoutBusy = ref(false), workoutSession = ref(0), addSearchAutoFocus = ref(false);
        const hapticImpact = () => {};
        ${stripTypeScriptTypes(declarations)}
        return openAddFromUrl;
    `)(ref, workoutDate, {replace: async ({url}: {url: string}) => cleaned.push(url)});

    await open('/workouts?add=workout&date=2026-12-04');

    assert.equal(workoutDate.value, '2026-12-04');
    assert.deepEqual(cleaned, ['/workouts?date=2026-12-04']);
});

test('restores unfinished add and edit drafts without leaking them across days or workouts', () => {
    workoutDrafts.clear();
    const add = createEditor({date: '2026-12-01'});
    add.workoutForm.title = 'Hill repeats';
    add.workoutForm.date = '2026-12-02';
    add.workoutForm.calories_burned = 240;
    add.workoutForm.notes = 'Four intervals';
    add.unmount();

    const reopened = createEditor({date: '2026-12-01'});
    assert.equal(reopened.workoutForm.title, 'Hill repeats');
    assert.equal(reopened.workoutForm.date, '2026-12-02');
    assert.equal(reopened.workoutForm.calories_burned, 240);
    assert.equal(reopened.workoutForm.notes, 'Four intervals');
    assert.equal(createEditor({date: '2026-12-02'}).workoutForm.title, '');

    const workout = {id: 'first', title: 'Walk', notes: 'Original'};
    const edit = createEditor({date: '2026-12-01', workout});
    edit.workoutForm.notes = 'Edited notes';
    edit.unmount();
    assert.equal(createEditor({date: '2026-12-01', workout}).workoutForm.notes, 'Edited notes');
    assert.equal(createEditor({date: '2026-12-01', workout: {...workout, id: 'second'}}).workoutForm.notes, 'Original');
    workoutDrafts.clear();
});

test('keeps drafts on a failed save and clears them only after a successful save', async context => {
    workoutDrafts.clear();
    const requests: any[] = [];
    context.mock.method(router, 'post', (_url, _data, options) => requests.push(options));
    let editor = createEditor({date: '2026-12-01'});
    editor.workoutForm.title = 'Run';
    editor.workoutForm.calories_burned = 240;
    editor.addWorkout();
    requests[0].onError({title: 'Try again.'});
    editor.unmount();
    assert.equal(workoutDrafts.get('add:2026-12-01')?.title, 'Run');

    editor = createEditor({date: '2026-12-01'});
    editor.addWorkout();
    await requests[1].onSuccess({});
    editor.unmount();
    assert.equal(workoutDrafts.has('add:2026-12-01'), false);
    assert.equal(createEditor({date: '2026-12-01'}).workoutForm.title, '');
});

test('suggests a workout name from its type while preserving a custom name', () => {
    const editor = createEditor({date: '2026-12-01'});
    editor.workoutTypeSelection.value = 'running';
    assert.equal(editor.workoutForm.title, 'Running');
    editor.workoutTypeSelection.value = 'cycling';
    assert.equal(editor.workoutForm.title, 'Cycling');
    editor.workoutTypeSelection.value = '__unset__';
    assert.equal(editor.workoutForm.title, '');
    editor.workoutForm.title = 'Hill repeats';
    editor.workoutTypeSelection.value = 'running';
    assert.equal(editor.workoutForm.title, 'Hill repeats');
});

test('explains manual conversion only for workouts imported from a health provider', () => {
    for (const [source_type, provider] of [['health_connect', 'Health Connect'], ['apple_health', 'Apple Health'], ['manual', undefined]]) {
        const editor = createEditor({date: '2026-12-01', workout: {source_type}});
        assert.equal(editor.importedProvider.value, provider);
    }
    assert.equal(createEditor({date: '2026-12-01'}).importedProvider.value, undefined);
});
