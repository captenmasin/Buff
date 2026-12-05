import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {computed, createSSRApp, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {workoutTypes, workoutTypeIcons, workoutEfforts, totalWorkoutMinutes} from '../resources/js/workoutLogging.ts';

const source = readFileSync(new URL('../resources/js/Pages/Today.vue', import.meta.url), 'utf8');
const start = source.indexOf('<section v-if="workoutsOnly"');
const template = source.slice(start, source.indexOf('<Link v-if="!workoutsOnly"', start));
const effortIconSource = readFileSync(new URL('../resources/js/Components/WorkoutEffortIcon.vue', import.meta.url), 'utf8');
const effortIconTemplate = effortIconSource.match(/<template>([^]*?)<\/template>/)?.[1];
assert.ok(effortIconTemplate);
const detailsSource = readFileSync(new URL('../resources/js/Components/WorkoutDetailsSheet.vue', import.meta.url), 'utf8');
const detailsTemplate = detailsSource.match(/<template>([^]*?)<\/template>/)?.[1];
assert.ok(detailsTemplate);

const WorkoutEffortIcon = {
    props: ['effort'],
    template: effortIconTemplate,
    setup: props => ({effortIndex: computed(() => workoutEfforts.findIndex(effort => effort.value === props.effort))}),
};

async function renderWorkouts(workouts: object[], health: {available: boolean; connected: boolean} | null = null, buttonHandlers = new Map<string, () => void>(), workoutActions = {
    openWorkoutDetails: (..._args: unknown[]) => {},
    close: () => {},
    startEditingWorkout: (..._args: unknown[]) => {},
    requestDelete: (..._args: unknown[]) => {},
}): Promise<string> {
    return renderToString(createSSRApp({
        template,
        components: {
            Button: {
                template: '<button><slot /></button>',
                setup: (_props, {attrs}) => {
                    buttonHandlers.set(String(attrs['aria-label'] ?? ''), attrs.onClick as () => void);
                },
            },
            SwipeActions: {
                props: ['label'],
                template: '<div><slot /><slot name="actions" :close="close" :drawer="false" :run="action => action()" /></div>',
                setup: () => workoutActions,
            },
            WorkoutEffortIcon,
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
            workoutTypeIcons,
            workoutEfforts,
            totalWorkoutMinutes,
            summary: {log: {burned_calories: 350}, workouts},
            showHealthConnect: health !== null,
            healthImport: health ? {name: 'Apple Health', state: health} : null,
            canSyncHealthConnect: health?.connected ?? false,
            healthConnectLoading: false,
            syncHealthConnect: () => {},
            connectHealthConnect: () => {},
            ...workoutActions,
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

    assert.match(html, /18:00 · 45 min/);
    assert.match(html, /<span aria-hidden="true">·<\/span>/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<script>/);
});

test('shows effort labels beside their icons while preserving accessible type descriptions', async () => {
    for (const [index, effort] of workoutEfforts.entries()) {
        const html = await renderWorkouts([{id: 'run', title: 'Morning run', calories_burned: 200, workout_type: 'running', effort: effort.value}]);
        const row = html.match(/<li>[^]*?<\/li>/)?.[0];
        assert.ok(row);
        assert.match(row, /<svg[^>]*aria-hidden="true"/);
        assert.match(row, /aria-describedby="workout-labels-run"/);
        assert.ok(row.includes(`id="workout-labels-run" class="sr-only">Running, ${effort.label}</span>`));
        const visible = row.replace(/<span[^>]*class="sr-only"[^>]*>[^]*?<\/span>/g, '').replace(/<[^>]+>/g, '');
        assert.ok(visible.includes(effort.label));
        assert.doesNotMatch(visible, /Running/);
        assert.doesNotMatch(visible, /·/);
        assert.equal((row.match(/\bbg-current\b(?!\/)/g) ?? []).length, index + 1);
        assert.equal((row.match(/bg-current\/15/g) ?? []).length, 2 - index);
    }

    const withoutDetails = await renderWorkouts([{id: 'manual', title: 'Manual workout', calories_burned: 200}]);
    assert.doesNotMatch(withoutDetails, /bg-current|Easy|Moderate|Hard|Not set/);
});

test('opens workout details from the row and keeps swipe editing and delete confirmation wired to that workout', async () => {
    const workout = {id: 'walk', title: 'Evening walk', calories_burned: 200};
    const buttons = new Map<string, () => void>();
    const opened: unknown[][] = [];
    const deletions: unknown[][] = [];
    const viewed: unknown[][] = [];
    let closes = 0;
    const close = () => { closes++; };
    const html = await renderWorkouts([workout], null, buttons, {
        openWorkoutDetails: (...args: unknown[]) => { viewed.push(args); },
        close,
        startEditingWorkout: (...args: unknown[]) => { opened.push(args); },
        requestDelete: (...args: unknown[]) => { deletions.push(args); },
    });

    const row = {id: 'run-row'};
    (buttons.get('View Evening walk') as (event: unknown) => void)({currentTarget: row});
    assert.deepEqual(viewed, [[workout, row]]);
    assert.deepEqual(opened, []);
    assert.deepEqual(deletions, []);

    buttons.get('Edit Evening walk')!();
    assert.deepEqual(opened, [[workout, close, undefined]]);

    buttons.get('Delete Evening walk')!();
    assert.equal(closes, 1);
    assert.deepEqual(deletions, [['workout', 'walk', 'Delete Evening walk?']]);

    assert.match(html, /<button[^>]*aria-label="View Evening walk"[^>]*aria-haspopup="dialog"/);
    for (const label of ['Edit Evening walk', 'Delete Evening walk']) {
        const action = html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>[^]*?<\\/button>`))?.[0];
        assert.ok(action);
        assert.match(action, /size="icon"/);
        assert.match(action, /\brounded-full\b/);
        assert.equal(action.replace(/<[^>]+>/g, '').trim(), '');
    }
    assert.equal((html.match(/<button\b/g) ?? []).length, 3);
});

async function renderWorkoutDetails(workout: object | null, buttons = new Map<string, () => void>(), events: unknown[][] = []): Promise<string> {
    const declarations = detailsSource.slice(detailsSource.indexOf('const props'), detailsSource.indexOf('</script>'));
    const details = new Function('defineProps', 'defineEmits', 'useId', 'computed', 'ref', 'workoutTypes', 'workoutEfforts', `${stripTypeScriptTypes(declarations)}; return {titleId, workoutType, effort, emit, requestEdit, finishClose};`)(
        () => ({workout}), () => (...event: unknown[]) => events.push(event), () => 'workout-details-title', computed, ref, workoutTypes, workoutEfforts,
    );

    return renderToString(createSSRApp({
        template: detailsTemplate,
        components: {
            AppSheet: {
                props: ['open', 'labelledBy'],
                template: '<section v-if="open" role="dialog" :aria-labelledby="labelledBy"><slot /></section>',
                setup: (_props, {attrs}) => {
                    buttons.set('after-close', () => {
                        const event = new Event('closeAutoFocus', {cancelable: true});
                        (attrs.onCloseAutoFocus as (event: Event) => void)(event);
                        assert.ok(event.defaultPrevented);
                    });
                },
            },
            Button: {
                template: '<button><slot /></button>',
                setup: (_props, {attrs}) => { buttons.set(String(attrs['aria-label'] ?? ''), attrs.onClick as () => void); },
            },
            CloseButton: {
                template: '<button />',
                setup: (_props, {attrs}) => { buttons.set(String(attrs['aria-label']), attrs.onClick as () => void); },
            },
            WorkoutEffortIcon,
            Pencil: {template: '<svg />'},
            Trash2: {template: '<svg />'},
        },
        setup: () => ({workout, workoutTypeIcons, ...details}),
    }));
}

test('shows workout details with full notes and routes its controls to the selected workout', async () => {
    const workout = {id: 'run', title: 'Morning run', calories_burned: 320, logged_time: '07:30', workout_type: 'running', duration_seconds: 2700, effort: 'hard', notes: 'Hill repeats\n<script>keep as text</script>'};
    const buttons = new Map<string, () => void>();
    const events: unknown[][] = [];
    const html = await renderWorkoutDetails(workout, buttons, events);

    assert.match(html, /role="dialog" aria-labelledby="workout-details-title"/);
    for (const text of ['Morning run', 'Running', '07:30', '320', 'Duration', '45', 'min', 'Effort', 'Hard', 'Notes', 'Hill repeats']) assert.ok(html.includes(text), text);
    assert.match(html, /&lt;script&gt;keep as text&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<script>|line-clamp/);

    buttons.get('Edit workout')!();
    assert.deepEqual(events, [['close']]);
    buttons.get('after-close')!();
    buttons.get('Delete workout')!();
    buttons.get('Close workout details')!();
    assert.deepEqual(events, [['close'], ['edit', workout], ['delete', workout], ['close']]);
});

test('omits missing workout details and keeps the details card closed without a selection', async () => {
    const html = await renderWorkoutDetails({id: 'manual', title: 'Manual workout', calories_burned: 100, workout_type: null, logged_time: null, duration_seconds: null, effort: null, notes: null});
    assert.match(html, /Manual workout/);
    assert.match(html, /100/);
    assert.doesNotMatch(html, /Duration|Effort|Notes|Not set|<dl/);
    assert.doesNotMatch(await renderWorkoutDetails(null), /role="dialog"/);
});

test('opens details before editing and closes the details card when switching to the editor', () => {
    const viewedWorkout = ref(null);
    const selectedWorkout = ref(null);
    const workoutEditBusy = ref(false);
    const declarations = ['openWorkoutDetails', 'closeWorkoutDetails', 'startEditingWorkout', 'closeWorkoutEditor'].map(name => source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0]).join('\n');
    const controls = new Function('viewedWorkout', 'selectedWorkout', 'workoutEditBusy', 'hapticImpact', `let workoutRowTrigger = null; ${stripTypeScriptTypes(declarations)}; return {openWorkoutDetails, closeWorkoutDetails, startEditingWorkout, closeWorkoutEditor};`)(viewedWorkout, selectedWorkout, workoutEditBusy, () => {});
    const workout = {id: 'run', title: 'Morning run'};

    controls.openWorkoutDetails(workout);
    assert.equal(viewedWorkout.value?.id, 'run');
    assert.equal(selectedWorkout.value, null);

    controls.startEditingWorkout(viewedWorkout.value, controls.closeWorkoutDetails);
    assert.equal(viewedWorkout.value, null);
    assert.equal(selectedWorkout.value?.id, 'run');
    controls.closeWorkoutEditor();
    assert.equal(selectedWorkout.value, null);
});

test('keeps workout details open after a failed deletion and closes them only after success', () => {
    const requests: {url: string; options: any}[] = [];
    const pendingDelete = ref({kind: 'workout', id: 'run', title: 'Delete Morning run?'});
    const deleteProcessing = ref(false);
    const deleteError = ref('');
    let closes = 0;
    const declaration = source.match(/function confirmDelete\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const confirmDelete = new Function('pendingDelete', 'deleteProcessing', 'deleteError', 'hapticImpact', 'router', 'closeMeal', 'closeWorkoutDetails', `${stripTypeScriptTypes(declaration)}; return confirmDelete;`)(
        pendingDelete, deleteProcessing, deleteError, () => {}, {delete: (url, options) => requests.push({url, options})}, () => assert.fail('Unexpected meal close'), () => { closes++; },
    );

    confirmDelete();
    assert.equal(requests[0].url, '/workouts/run');
    requests[0].options.onError();
    requests[0].options.onFinish();
    assert.equal(closes, 0);
    assert.equal(pendingDelete.value?.id, 'run');
    assert.match(deleteError.value, /Couldn’t delete/);

    confirmDelete();
    requests[1].options.onSuccess();
    requests[1].options.onFinish();
    assert.equal(closes, 1);
    assert.equal(pendingDelete.value, null);
    assert.equal(deleteError.value, '');
    assert.equal(deleteProcessing.value, false);
});

test('summarizes recorded duration without treating missing durations as zero', () => {
    assert.equal(totalWorkoutMinutes([]), 0);
    assert.equal(totalWorkoutMinutes([{duration_seconds: null}]), null);
    assert.equal(totalWorkoutMinutes([{duration_seconds: 30}, {duration_seconds: 30}]), 1);
    assert.equal(totalWorkoutMinutes([{duration_seconds: 2700}, {duration_seconds: null}, {duration_seconds: 120}]), 47);
});

test('shows recorded duration in the summary and retains the workout count in the list heading', async () => {
    const html = await renderWorkouts([{id: 'run', title: 'Run', calories_burned: 200, duration_seconds: 2700}]);
    assert.match(html, /Recorded duration<\/dt>[^]*?45[^]*?min/);
    assert.match(html, /Today’s workouts<span[^>]*>1<\/span>/);
    const missing = await renderWorkouts([{id: 'manual', title: 'Manual workout', calories_burned: 100, duration_seconds: null}]);
    assert.match(missing, /Recorded duration<\/dt>[^]*?—/);
});
