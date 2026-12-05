import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {useForm} from '@inertiajs/vue3';
import {nextTick} from 'vue';

const source = readFileSync(new URL('../resources/js/Pages/Settings/Exercise.vue', import.meta.url), 'utf8');

function exerciseEditor() {
    const declaration = source.match(/const eatBackForm = useForm\([^]*?\n\}\);/)?.[0];
    const save = source.match(/function saveEatBack\(\): void \{[^]*?\n\}/)?.[0];
    assert.ok(declaration && save);
    const form = new Function('useForm', 'props', `${declaration}; return eatBackForm;`)(useForm, {preferences: {eat_back: 'none'}});
    const notifications: string[] = [];
    const saveEatBack = new Function('eatBackForm', 'toast', `${stripTypeScriptTypes(save)}; return saveEatBack;`)(form, {success: (message: string) => notifications.push(message)});

    return {form, saveEatBack, notifications};
}

test('changing an exercise choice waits for Save and a successful save sets the reset baseline', async (t) => {
    const {form, saveEatBack, notifications} = exerciseEditor();
    const put = t.mock.method(form, 'put', () => {});

    form.eat_back = 'half';
    await nextTick();

    assert.equal(form.isDirty, true);
    assert.equal(put.mock.callCount(), 0);
    assert.deepEqual(notifications, []);

    saveEatBack();

    assert.equal(put.mock.callCount(), 1);
    const [path, options] = put.mock.calls[0].arguments;
    assert.equal(path, '/settings/eat-back');
    assert.equal(options.preserveScroll, true);
    assert.equal(form.isDirty, true);
    assert.deepEqual(notifications, []);

    options.onSuccess();
    await nextTick();

    assert.equal(form.isDirty, false);
    assert.deepEqual(notifications, ['Saved']);

    form.eat_back = 'all';
    form.setError('eat_back', 'Could not save.');
    form.resetAndClearErrors();

    assert.equal(form.eat_back, 'half');
    assert.deepEqual(form.errors, {});
});

test('exercise settings do not submit unchanged values or a second save while processing', async (t) => {
    const {form, saveEatBack, notifications} = exerciseEditor();
    const put = t.mock.method(form, 'put', () => {});

    saveEatBack();
    form.eat_back = 'all';
    await nextTick();
    form.processing = true;
    saveEatBack();

    assert.equal(put.mock.callCount(), 0);
    assert.deepEqual(notifications, []);
});
