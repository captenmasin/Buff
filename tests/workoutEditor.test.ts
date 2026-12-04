import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {router, useForm} from '@inertiajs/vue3';
import {compileTemplate, parse} from 'vue/compiler-sfc';
import {computed} from 'vue';

const source = readFileSync(new URL('../resources/js/Components/Add/WorkoutEditor.vue', import.meta.url), 'utf8');

test('submits the selected workout date, retains validation errors, and signals only successful saves', async context => {
    const requests: {url: string; data: any; options: any}[] = [];
    context.mock.method(router, 'post', (url, data, options) => requests.push({url, data, options}));
    const events: unknown[][] = [];
    const declarations = source.slice(source.indexOf('const workoutForm'), source.indexOf('</script>'));
    const controls = new Function('useForm', 'props', 'emit', 'hapticImpact', 'computed', `${stripTypeScriptTypes(declarations)}; return {workoutForm, addWorkout, durationMinutes};`)(
        useForm, {date: '2026-11-28'}, (...event: unknown[]) => events.push(event), () => {}, computed,
    );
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
    const declarations = source.slice(source.indexOf('const workoutForm'), source.indexOf('</script>'));
    const workout = {id: 'workout-1', title: 'Run', calories_burned: 200, logged_time: '07:30', duration_seconds: 125, workout_type: 'running', effort: 'hard', notes: 'Hills'};
    const controls = new Function('useForm', 'props', 'emit', 'hapticImpact', 'computed', `${stripTypeScriptTypes(declarations)}; return {workoutForm, addWorkout, durationMinutes};`)(useForm, {date: '2026-11-28', workout}, () => {}, () => {}, computed);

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

test('compiles the same workout fields used by the page and drawer', () => {
    const {descriptor} = parse(source);

    assert.deepEqual(compileTemplate({source: descriptor.template!.content, filename: 'WorkoutEditor.vue', id: 'workout-editor'}).errors, []);
    const addPage = readFileSync(new URL('../resources/js/Pages/Add.vue', import.meta.url), 'utf8');
    assert.match(addPage, /<WorkoutEditor :date="date"/);
});
