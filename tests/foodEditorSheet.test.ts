import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {ref} from 'vue';
import {compileTemplate, parse} from 'vue/compiler-sfc';

const source = readFileSync(new URL('../resources/js/Components/Add/FoodEditorSheet.vue', import.meta.url), 'utf8');

function editorControls(get: (...args: any[]) => Promise<any>) {
    const declarations = ['open', 'close', 'back', 'finish', 'loadEditorData'].map(name => {
        const declaration = source.match(new RegExp(`(?:async )?function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration, name);
        return declaration;
    }).join('\n');
    return new Function('ref', 'axios', `
        const props = {date: '2026-12-01'};
        const opened = ref(false), busy = ref(false), loading = ref(false), loaded = ref(false);
        const error = ref(''), session = ref(0), context = ref(null), previousCustomMeals = ref([]);
        const events = [], emit = event => events.push(event);
        let request = null;
        ${stripTypeScriptTypes(declarations)}
        return {open, close, back, finish, loadEditorData, opened, busy, loading, loaded, error, context, previousCustomMeals, session, events};
    `)(ref, {get});
}

test('loads the correct editor data for the selected day and meal without navigating', async () => {
    for (const meal of ['lunch', 'dinner'] as const) {
        const requests: any[] = [];
        const controls = editorControls(async (url, options) => {
            requests.push({url, options});
            return {data: {props: {previousCustomMeals: [{id: 'food'}]}}};
        });
        controls.open('custom', meal);
        await Promise.resolve();

        assert.deepEqual(controls.context.value, {mode: 'custom', date: '2026-12-01', meal});
        assert.equal(controls.opened.value, true);
        assert.equal(controls.loaded.value, true);
        assert.equal(requests[0].url, '/add');
        assert.deepEqual(requests[0].options.params, {mode: 'custom', date: '2026-12-01'});
        assert.deepEqual(requests[0].options.headers, {Accept: 'application/json'});
        assert.deepEqual(controls.previousCustomMeals.value, [{id: 'food'}]);
    }
});

test('returns to the previous dialog only when the editor is not saving', () => {
    const controls = editorControls(async () => ({data: {props: {}}}));
    controls.open('custom');
    controls.busy.value = true;
    controls.back();
    assert.equal(controls.opened.value, true);
    assert.deepEqual(controls.events, []);

    controls.busy.value = false;
    controls.back();
    assert.equal(controls.opened.value, false);
    assert.deepEqual(controls.events, ['back']);
    assert.match(source, /<BackButton :disabled="busy" @click="back"/);
});

test('retains the editor while saving and ignores data returned after closing', async () => {
    const response = Promise.withResolvers<any>();
    let signal: AbortSignal | undefined;
    const controls = editorControls((_url, options) => {signal = options.signal; return response.promise;});
    controls.open('custom');
    controls.busy.value = true;
    controls.close();
    assert.equal(controls.opened.value, true);
    controls.busy.value = false;
    controls.close();
    assert.equal(controls.opened.value, false);
    assert.equal(signal?.aborted, true);
    response.resolve({data: {props: {previousCustomMeals: [{id: 'late'}]}}});
    await response.promise;
    assert.deepEqual(controls.previousCustomMeals.value, []);
});

test('retries failed loading and retains the selected context', async () => {
    let fail = true;
    const controls = editorControls(async () => {
        if (fail) throw new Error('Offline');
        return {data: {props: {previousCustomMeals: [{id: 'food'}]}}};
    });
    controls.open('custom', 'dinner');
    await Promise.resolve();
    assert.ok(controls.error.value);
    assert.equal(controls.loading.value, false);
    fail = false;
    await controls.loadEditorData();
    assert.equal(controls.error.value, '');
    assert.equal(controls.loaded.value, true);
    assert.equal(controls.context.value.meal, 'dinner');
});

test('a superseded request cannot replace a newly opened editor', async () => {
    const responses: ReturnType<typeof Promise.withResolvers<any>>[] = [];
    const controls = editorControls(() => {
        const response = Promise.withResolvers<any>();
        responses.push(response);
        return response.promise;
    });
    controls.open('custom', 'lunch');
    controls.open('custom', 'dinner');
    responses[0].resolve({data: {props: {previousCustomMeals: [{id: 'old'}]}}});
    await responses[0].promise;
    assert.deepEqual(controls.previousCustomMeals.value, []);
    assert.equal(controls.loading.value, true);
    assert.equal(controls.loaded.value, false);
    responses[1].resolve({data: {props: {previousCustomMeals: [{id: 'current'}]}}});
    await responses[1].promise;
    assert.equal(controls.context.value.mode, 'custom');
    assert.equal(controls.context.value.meal, 'dinner');
    assert.deepEqual(controls.previousCustomMeals.value, [{id: 'current'}]);
});

test('compiles the custom food drawer view', () => {
    const {descriptor} = parse(source);
    assert.deepEqual(compileTemplate({source: descriptor.template!.content, filename: 'FoodEditorSheet.vue', id: 'food-editor-sheet'}).errors, []);
});


test('returns directly to Add options from custom food without a recipe step', () => {
    const controls = editorControls(async () => ({data: {props: {}}}));
    controls.open('custom');

    controls.back();

    assert.equal(controls.opened.value, false);
    assert.deepEqual(controls.events, ['back']);
    assert.doesNotMatch(source, /RecipeMode/);
});
