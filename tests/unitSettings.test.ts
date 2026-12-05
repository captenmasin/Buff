import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {useForm} from '@inertiajs/vue3';
import {createSSRApp, nextTick} from 'vue';
import {renderToString} from 'vue/server-renderer';

const source = readFileSync(new URL('../resources/js/Pages/Settings/Units.vue', import.meta.url), 'utf8');

function unitsEditor() {
    const script = source.slice(source.indexOf('const unitForm ='), source.indexOf('</script>'));
    const notifications: string[] = [];
    const editor = new Function('useForm', 'props', 'toast', `
        ${stripTypeScriptTypes(script)}
        return {unitForm, unitFields, saveUnits};
    `)(useForm, {preferences: {weight_unit: 'kg', height_unit: 'cm', measurement_unit: 'cm'}}, {success: (message: string) => notifications.push(message)});

    return {...editor, notifications};
}

test('unit changes wait for Save and Reset discards all changes and errors', async (context) => {
    const {unitForm, notifications} = unitsEditor();
    const put = context.mock.method(unitForm, 'put', () => {});
    Object.assign(unitForm, {weight_unit: 'lb', height_unit: 'in', measurement_unit: 'in'});
    await nextTick();

    assert.equal(unitForm.isDirty, true);
    assert.equal(put.mock.callCount(), 0);
    assert.deepEqual(notifications, []);

    unitForm.setError('height_unit', 'Could not save.');
    unitForm.resetAndClearErrors();
    await nextTick();

    assert.deepEqual(unitForm.data(), {weight_unit: 'kg', height_unit: 'cm', measurement_unit: 'cm'});
    assert.equal(unitForm.isDirty, false);
    assert.deepEqual(unitForm.errors, {});
    assert.equal(put.mock.callCount(), 0);
});

test('saving sends all units and updates the reset baseline only after success', async (context) => {
    const {unitForm, saveUnits, notifications} = unitsEditor();
    const put = context.mock.method(unitForm, 'put', () => {});
    Object.assign(unitForm, {weight_unit: 'lb', height_unit: 'in'});
    await nextTick();

    saveUnits();

    assert.equal(put.mock.callCount(), 1);
    const [path, options] = put.mock.calls[0].arguments;
    assert.equal(path, '/settings/units');
    assert.deepEqual(unitForm.data(), {weight_unit: 'lb', height_unit: 'in', measurement_unit: 'cm'});
    assert.equal(options.preserveScroll, true);
    assert.equal(unitForm.isDirty, true);
    assert.deepEqual(notifications, []);

    options.onSuccess();
    await nextTick();

    assert.equal(unitForm.isDirty, false);
    assert.deepEqual(notifications, ['Saved']);

    Object.assign(unitForm, {weight_unit: 'kg', height_unit: 'cm', measurement_unit: 'in'});
    unitForm.resetAndClearErrors();
    assert.deepEqual(unitForm.data(), {weight_unit: 'lb', height_unit: 'in', measurement_unit: 'cm'});
});

test('unchanged or currently saving units cannot trigger another request', async (context) => {
    const {unitForm, saveUnits} = unitsEditor();
    const put = context.mock.method(unitForm, 'put', () => {});

    saveUnits();
    unitForm.weight_unit = 'st_lb';
    await nextTick();
    unitForm.processing = true;
    saveUnits();

    assert.equal(put.mock.callCount(), 0);
});

test('unit groups expose separately named radios and label the selected units', async () => {
    const template = source.match(/<fieldset[^]*?<\/fieldset>/)?.[0];
    assert.ok(template);
    const editor = unitsEditor();

    const html = await renderToString(createSSRApp({
        template,
        components: {Check: {template: '<svg></svg>'}},
        setup: () => editor,
    }));

    const groups = [...html.matchAll(/<fieldset\b[^]*?<\/fieldset>/g)].map(([group]) => group);
    assert.equal(groups.length, 3);
    for (const [index, group] of groups.entries()) {
        assert.match(group, new RegExp(`<legend[^>]*>${editor.unitFields[index].label}</legend>`));
        const radios = [...group.matchAll(/<input\b[^>]*>/g)].map(([input]) => input);
        assert.equal(radios.length, index === 0 ? 3 : 2);
        assert.equal(radios.filter(input => /\bchecked\b/.test(input)).length, 1);
        for (const input of radios) {
            assert.match(input, new RegExp(`name="${editor.unitFields[index].key}"`));
            const id = input.match(/id="([^"]+)"/)?.[1];
            assert.ok(id);
            assert.ok(group.includes(`for="${id}"`));
        }
    }
});
