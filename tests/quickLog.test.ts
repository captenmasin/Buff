import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {createSSRApp, nextTick, reactive, ref, watch} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {currentMealType, foodPortionLabel, portionNutrition, type RecentFood} from '../resources/js/quickLog.ts';
import {formatDisplayDate} from '../resources/js/dateFormat.ts';

const food: RecentFood = {id: 'food', name: 'Bowl', source_type: 'custom', portion_quantity: 300, portion_unit: 'g', calories: 541, protein_g: 42.35, carbs_g: 60, fat_g: 15};

test('defaults food logging to the appropriate meal at the time boundaries', () => {
    assert.deepEqual([0, 9, 10, 13, 14, 19, 20, 23].map(currentMealType), ['breakfast', 'breakfast', 'lunch', 'lunch', 'dinner', 'dinner', 'snacks', 'snacks']);
});

test('previews scaled portions with calorie and macro rounding', () => {
    assert.deepEqual(portionNutrition(food, 150), {calories: 271, protein_g: 21.18, carbs_g: 30, fat_g: 7.5});
    assert.deepEqual(portionNutrition(food, 600), {calories: 1082, protein_g: 84.7, carbs_g: 120, fat_g: 30});
});

test('labels grams, millilitres, recipe servings and missing portions', () => {
    assert.equal(foodPortionLabel(food), '300 g');
    assert.equal(foodPortionLabel({...food, portion_unit: 'ml'}), '300 ml');
    assert.equal(foodPortionLabel({...food, portion_quantity: 1, portion_unit: null}), '1 serving');
    assert.equal(foodPortionLabel({...food, portion_quantity: 1.5, portion_unit: null}), '1.5 servings');
    assert.equal(foodPortionLabel({...food, portion_quantity: null}), 'Review');
});

test('preserves the selected day and meal when switching food entry methods', () => {
    const source = readFileSync(new URL('../resources/js/Pages/Add.vue', import.meta.url), 'utf8');
    const declaration = source.match(/function addModeUrl\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const url = new Function('props', 'selectedMealType', `${stripTypeScriptTypes(declaration)}; return addModeUrl;`)(
        {date: '2026-11-28', meal: 'breakfast'}, {value: 'dinner'},
    );
    for (const mode of ['photo', 'custom', 'recipe', 'food']) {
        const params = new URL(url(mode), 'https://buff.test').searchParams;
        assert.equal(params.get('date'), '2026-11-28');
        assert.equal(params.get('meal'), 'dinner');
        assert.equal(params.get('mode'), mode);
    }
    assert.equal(new URL(url('food', {meal: 'lunch'}), 'https://buff.test').searchParams.get('meal'), 'lunch');
});

function quickLogControls(meal: string | null = null) {
    const source = readFileSync(new URL('../resources/js/Components/Add/QuickFoodLog.vue', import.meta.url), 'utf8');
    const declarations = ['add', 'repeat', 'reviewMeal', 'openPortion', 'savePortion'].map(name => {
        const declaration = source.match(new RegExp(`(?:async )?function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration, name);
        return declaration;
    });
    const selection = source.match(/const selectedMealType = ref[^]*?;\n/)?.[0];
    assert.ok(selection);
    const mealWatcher = source.match(/watch\(\(\) => props.meal,[^]*?\n\}\);/)?.[0];
    assert.ok(mealWatcher);
    const calls: {url: string; payload: Record<string, unknown>; method: string}[] = [];
    const props = reactive({date: '2026-12-01', meal});
    const controls = new Function('props', 'ref', 'watch', 'axios', `
        const currentMealType = () => 'breakfast';
        ${stripTypeScriptTypes(selection)}
        ${stripTypeScriptTypes(mealWatcher)}
        const busy = ref(false), error = ref(''), editorError = ref(''), result = ref(null), notice = ref(''), editor = ref(null), reviewingMeal = ref(null), quantity = ref(0);
        const hapticImpact = () => {}, refresh = async () => {}, responseErrorMessage = () => 'Failed';
        ${stripTypeScriptTypes(declarations.join('\n'))}
        return {selectedMealType, editor, reviewingMeal, quantity, editorError, result, openPortion, savePortion, reviewMeal, repeat};
    `)(props, ref, watch, {post: async (url: string, payload: Record<string, unknown>) => {
        calls.push({url, payload, method: 'post'});
        return {data: {entries: [], undo_token: 'undo'}};
    }, put: async (url: string, payload: Record<string, unknown>) => {
        calls.push({url, payload, method: 'put'});
        return {data: {entry: {...food, ...payload}}};
    }});
    return {controls, calls, props};
}

test('opens recent food review without logging and saves the selected meal and portion on confirmation', async () => {
    const {controls, calls} = quickLogControls();
    controls.openPortion(food);
    assert.equal(calls.length, 0);
    assert.deepEqual(controls.editor.value.food, food);
    assert.equal(controls.quantity.value, 300);
    assert.equal(controls.selectedMealType.value, 'breakfast');
    controls.selectedMealType.value = 'dinner';
    controls.quantity.value = 150;
    await controls.savePortion();
    assert.deepEqual(calls[0], {url: '/meals/quick-log', method: 'post', payload: {date: '2026-12-01', meal_type: 'dinner', meal_ids: ['food'], portion_quantity: 150}});
    assert.equal(controls.editor.value, null);
});

test('reviews a meal before repeating all its foods into the chosen meal type', async () => {
    const {controls, calls} = quickLogControls();
    controls.reviewMeal({name: 'Lunch', meal_type: 'lunch', entries: [food, {...food, id: 'other'}]});
    assert.equal(calls.length, 0);
    assert.equal(controls.selectedMealType.value, 'lunch');
    controls.selectedMealType.value = 'snacks';
    await controls.repeat();
    assert.deepEqual(calls[0], {url: '/meals/quick-log', method: 'post', payload: {date: '2026-12-01', meal_type: 'snacks', meal_ids: ['food', 'other']}});
    assert.equal(controls.reviewingMeal.value, null);
});

test('distinguishes the source date from the selected destination date before repeating', async () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/QuickFoodLog.vue', import.meta.url), 'utf8');
    const template = source.match(/<AppSheet :open="Boolean\(reviewingMeal\)"[^]*?<\/AppSheet>/)?.[0];
    assert.ok(template);
    const html = await renderToString(createSSRApp({
        template,
        directives: {formFeedback: {getSSRProps: () => ({})}},
        components: {
            AppSheet: {template: '<section><slot /></section>'}, Button: {template: '<button><slot /></button>'},
            CloseButton: {template: '<button />'}, MealTypePicker: {template: '<div />'}, Repeat2: {template: '<svg />'},
        },
        setup: () => ({reviewingMeal: {name: 'Lunch', date: '2026-11-30', calories: 541, entries: [food]}, date: '2026-12-03', busy: false, error: '', selectedMealType: 'lunch', mealTypes: ['lunch'], repeat: () => {}, formatDisplayDate, foodPortionLabel}),
    }));
    assert.ok(html.includes(`From ${formatDisplayDate('2026-11-30')}`));
    assert.ok(html.includes(`Add to ${formatDisplayDate('2026-12-03', {weekday: 'short', year: false})}`));
});

test('initializes each food dialog from its meal context', () => {
    const {controls, calls, props} = quickLogControls('lunch');
    controls.openPortion(food);
    assert.equal(controls.selectedMealType.value, 'lunch');
    props.meal = 'snacks';
    controls.openPortion(food);
    assert.equal(controls.selectedMealType.value, 'snacks');
    assert.equal(calls.length, 0);
});

test('updates the destination meal without losing an available undo', async () => {
    const {controls, props} = quickLogControls('lunch');
    controls.result.value = {entries: [food], undo_token: 'retain-undo', message: 'Food added'};
    props.meal = 'dinner';
    await nextTick();

    assert.equal(controls.selectedMealType.value, 'dinner');
    assert.equal(controls.result.value.undo_token, 'retain-undo');
});

test('keeps invalid portions in the dialog until corrected', async () => {
    const {controls, calls} = quickLogControls();
    controls.openPortion(food);
    controls.quantity.value = 0;
    await controls.savePortion();
    assert.equal(calls.length, 0);
    assert.equal(controls.editorError.value, 'Enter a portion between 0.1 and 10,000.');
    assert.ok(controls.editor.value);
    controls.quantity.value = 200;
    await controls.savePortion();
    assert.equal(calls.length, 1);
    assert.equal(controls.editor.value, null);
});

test('logs a food without a saved portion without inventing a portion', async () => {
    const {controls, calls} = quickLogControls();
    controls.openPortion({...food, portion_quantity: null});
    controls.selectedMealType.value = 'lunch';
    await controls.savePortion();
    assert.deepEqual(calls[0].payload, {date: '2026-12-01', meal_type: 'lunch', meal_ids: ['food']});
});

test('edits the logged meal type and portion without adding another food', async () => {
    const {controls, calls} = quickLogControls();
    controls.openPortion({...food, meal_type: 'dinner'}, true);
    assert.equal(controls.selectedMealType.value, 'dinner');
    controls.selectedMealType.value = 'lunch';
    controls.quantity.value = 150;
    await controls.savePortion();
    assert.equal(calls[0].method, 'put');
    assert.equal(calls[0].url, '/meals/food');
    assert.equal(calls[0].payload.meal_type, 'lunch');
    assert.equal(calls[0].payload.portion_quantity, 150);
});

test('changes the meal type for a logged food without a saved portion', async () => {
    const {controls, calls} = quickLogControls();
    controls.openPortion({...food, meal_type: 'dinner', portion_quantity: null}, true);
    controls.selectedMealType.value = 'breakfast';
    await controls.savePortion();
    assert.equal(calls[0].method, 'put');
    assert.equal(calls[0].payload.meal_type, 'breakfast');
    assert.equal(calls[0].payload.edit_mode, 'macros');
    assert.equal(calls[0].payload.protein_g, 42.35);
    assert.equal('portion_quantity' in calls[0].payload, false);
});

test('repeat buttons open the meal review instead of saving immediately', () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/QuickFoodLog.vue', import.meta.url), 'utf8');
    const buttons = source.match(/<Button\b[^>]*>[\s\S]*?<\/Button>/g) ?? [];
    const repeatButton = buttons.find(button => button.includes(':aria-label="`Repeat ${meal.name} from ${meal.date}`"'));
    assert.match(repeatButton ?? '', /@click="reviewMeal\(meal\)"/);
    assert.match(repeatButton ?? '', /size="icon"/);
    assert.match(repeatButton ?? '', /<Repeat2\b[^>]*aria-hidden="true"[^>]*\/>\s*<\/Button>/);
    assert.doesNotMatch(source, /<select/);
});

async function renderQuickLists(empty = false) {
    const source = readFileSync(new URL('../resources/js/Components/Add/QuickFoodLog.vue', import.meta.url), 'utf8');
    const template = source.slice(source.indexOf('<template>') + 10, source.indexOf('<p v-if="error"')) + '</section>';
    const meals = empty ? [] : [{id: 'previous-lunch', name: 'Lunch', date: '2026-11-30', entries: [food], calories: 541}];

    return renderToString(createSSRApp({
        template,
        components: {
            Button: {props: ['as', 'href'], template: '<component :is="as || \'button\'" :href="href"><slot /></component>'},
            Repeat2: {template: '<svg />'},
        },
        setup: () => ({
            meals, busy: false,
            foodPortionLabel, formatDisplayDate: () => 'Mon 30 November',
        }),
    }));
}

test('shows previous meals directly without a recent foods switch', async () => {
    const html = await renderQuickLists();

    assert.match(html, /<h2[^>]*>Previous meals<\/h2>/);
    assert.match(html, /aria-label="View Lunch from 2026-11-30"/);
    assert.match(html, /aria-label="Repeat Lunch from 2026-11-30"/);
    assert.match(html.replace(/<[^>]*>/g, ''), /Bowl · 541 kcal/);
    assert.doesNotMatch(html, /Recent foods|Show recent foods|Repeat a meal|role="tab/);
});

test('shows the previous meals empty state when no meals have been logged', async () => {
    const html = await renderQuickLists(true);

    assert.match(html, /Previous meals/);
    assert.match(html, /Meals from earlier days will appear here to repeat together\./);
    assert.doesNotMatch(html, /Recent foods|aria-label="Repeat Lunch/);
});
