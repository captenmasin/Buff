import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {router, useForm} from '@inertiajs/vue3';
import {compileTemplate, parse} from 'vue/compiler-sfc';

const source = readFileSync(new URL('../resources/js/Components/Add/WorkoutEditor.vue', import.meta.url), 'utf8');

test('submits the selected workout date, retains validation errors, and signals only successful saves', async context => {
    const requests: {url: string; data: any; options: any}[] = [];
    context.mock.method(router, 'post', (url, data, options) => requests.push({url, data, options}));
    const events: unknown[][] = [];
    const declarations = source.slice(source.indexOf('const workoutForm'), source.indexOf('</script>'));
    const controls = new Function('useForm', 'props', 'emit', 'hapticImpact', `${stripTypeScriptTypes(declarations)}; return {workoutForm, addWorkout};`)(
        useForm, {date: '2026-11-28'}, (...event: unknown[]) => events.push(event), () => {},
    );
    controls.workoutForm.title = 'Evening walk';
    controls.workoutForm.calories_burned = 175;
    controls.workoutForm.time = '18:30';

    controls.addWorkout();
    requests[0].options.onStart();
    controls.addWorkout();

    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, '/workouts');
    assert.equal(requests[0].options.replace, true);
    assert.deepEqual(requests[0].data, {date: '2026-11-28', title: 'Evening walk', calories_burned: 175, time: '18:30'});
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

test('compiles the same workout fields used by the page and drawer', () => {
    const {descriptor} = parse(source);

    assert.deepEqual(compileTemplate({source: descriptor.template!.content, filename: 'WorkoutEditor.vue', id: 'workout-editor'}).errors, []);
    const addPage = readFileSync(new URL('../resources/js/Pages/Add.vue', import.meta.url), 'utf8');
    assert.match(addPage, /<WorkoutEditor :date="date"/);
});
