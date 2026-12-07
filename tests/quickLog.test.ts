import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {createSSRApp, nextTick, reactive, ref, watch} from 'vue';
import {renderToString} from 'vue/server-renderer';
import type {toast} from '@yusufceng1z/ding-vue';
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

test('preserves the selected meal when switching food entry methods', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declaration = source.match(/function openAddMode\([^]*?\n\}/)![0];
    const opened: unknown[][] = [];
    const open = new Function('openFoodEditor', 'openPhotoMeal', 'openAddDrawer', `${stripTypeScriptTypes(declaration)}; return openAddMode;`)(
        (...args: unknown[]) => opened.push(args), (...args: unknown[]) => opened.push(args), (...args: unknown[]) => opened.push(args),
    );

    for (const mode of ['custom', 'recipe', 'photo', 'food']) open(mode, {meal: 'dinner'});

    assert.deepEqual(opened, [['custom', 'dinner'], ['custom', 'dinner'], ['dinner', 'meal'], ['dinner']]);
});

function quickLogControls(meal: string | null = null) {
    const source = readFileSync(new URL('../resources/js/Components/Add/QuickFoodLog.vue', import.meta.url), 'utf8');
    const declarations = ['add', 'undo', 'repeat', 'reviewMeal', 'openPortion', 'savePortion'].map(name => {
        const declaration = source.match(new RegExp(`(?:async )?function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration, name);
        return declaration;
    });
    const selection = source.match(/const selectedMealType = ref[^]*?;\n/)?.[0];
    assert.ok(selection);
    const mealWatcher = source.match(/watch\(\(\) => props.meal,[^]*?\n\}\);/)?.[0];
    assert.ok(mealWatcher);
    const calls: {url: string; payload: Record<string, unknown>; method: string}[] = [];
    const notifications: {type: string; message: string; options?: Parameters<typeof toast.success>[1]}[] = [];
    const updates: {id: string; patch: Parameters<typeof toast.update>[1]}[] = [];
    let failUndo = false;
    const props = reactive({date: '2026-12-01', meal});
    const controls = new Function('props', 'ref', 'watch', 'axios', 'toast', `
        const currentMealType = () => 'breakfast';
        ${stripTypeScriptTypes(selection)}
        ${stripTypeScriptTypes(mealWatcher)}
        const busy = ref(false), error = ref(''), editorError = ref(''), result = ref(null), editor = ref(null), reviewingMeal = ref(null), quantity = ref(0);
        const hapticImpact = () => {}, refresh = async () => {}, responseErrorMessage = () => 'Failed';
        ${stripTypeScriptTypes(declarations.join('\n'))}
        return {selectedMealType, busy, editor, reviewingMeal, quantity, editorError, result, openPortion, savePortion, reviewMeal, repeat};
    `)(props, ref, watch, {post: async (url: string, payload: Record<string, unknown>) => {
        calls.push({url, payload, method: 'post'});
        return {data: {entries: (payload.meal_ids as string[]).map(id => ({...food, id: `logged-${id}`, meal_type: payload.meal_type})), undo_token: `undo-${calls.length}`}};
    }, put: async (url: string, payload: Record<string, unknown>) => {
        calls.push({url, payload, method: 'put'});
        return {data: {entry: {...food, ...payload, id: url.split('/').at(-1)}}};
    }, delete: async (url: string) => {
        calls.push({url, payload: {}, method: 'delete'});
        if (failUndo) throw new Error('Failed');
    }}, {
        success: (message, options) => notifications.push({type: 'success', message, options}),
        error: (message, options) => notifications.push({type: 'error', message, options}),
        update: (id, patch) => updates.push({id, patch}),
    });
    return {controls, calls, props, notifications, updates, setFailUndo: (value: boolean) => {failUndo = value;}};
}

test('uses Ding actions to edit a logged food and undo its addition after saving changes', async () => {
    const {controls, calls, notifications, updates} = quickLogControls();
    controls.openPortion(food);
    await controls.savePortion();

    const notification = notifications[0];
    assert.equal(notification.message, 'Bowl added');
    assert.equal(notification.options?.action?.label, 'Undo');
    assert.equal(notification.options?.secondary?.label, 'Edit');
    assert.deepEqual(notification.options!.secondary!.onClick(), {});
    assert.equal(controls.editor.value.food.id, 'logged-food');
    controls.quantity.value = 150;
    await controls.savePortion();

    assert.equal(calls[1].url, '/meals/logged-food');
    assert.deepEqual(updates, [{id: 'quick-log:undo-1', patch: {title: 'Food updated.'}}]);
    notification.options!.secondary!.onClick();
    assert.equal(controls.quantity.value, 150);
    controls.editor.value = null;
    await notification.options!.action!.onClick();
    assert.equal(calls[2].url, '/meals/quick-log/undo-1');
    assert.equal(notifications.at(-1)?.message, 'Undone');
});

test('repeated meals offer Undo without a single-food Edit action', async () => {
    const {controls, notifications} = quickLogControls();
    controls.reviewMeal({name: 'Lunch', meal_type: 'lunch', entries: [food, {...food, id: 'other'}]});
    await controls.repeat();

    assert.equal(notifications[0].message, 'Lunch added · 2 foods');
    assert.equal(notifications[0].options?.action?.label, 'Undo');
    assert.equal(notifications[0].options?.secondary, undefined);
});

test('older Ding actions retain their own addition after another food is logged', async () => {
    const {controls, calls, notifications} = quickLogControls();
    controls.openPortion(food);
    await controls.savePortion();
    controls.openPortion({...food, id: 'other'});
    await controls.savePortion();

    controls.busy.value = true;
    assert.deepEqual(notifications[0].options!.action!.onClick(), {});
    assert.equal(calls.length, 2);
    controls.busy.value = false;
    await notifications[0].options!.action!.onClick();
    assert.equal(calls[2].url, '/meals/quick-log/undo-1');
    assert.equal(controls.result.value.undo_token, 'undo-2');
    await notifications[1].options!.action!.onClick();
    assert.equal(calls[3].url, '/meals/quick-log/undo-2');
    assert.equal(controls.result.value, null);
});

test('failed Undo offers the same action again through Ding', async () => {
    const {controls, calls, notifications, setFailUndo} = quickLogControls();
    controls.openPortion(food);
    await controls.savePortion();
    setFailUndo(true);
    await notifications[0].options!.action!.onClick();

    const retry = notifications.at(-1)!;
    assert.equal(retry.type, 'error');
    assert.equal(retry.message, 'Failed');
    assert.equal(controls.busy.value, false);
    setFailUndo(false);
    await retry.options!.action!.onClick();

    assert.deepEqual(calls.slice(1).map(call => call.url), ['/meals/quick-log/undo-1', '/meals/quick-log/undo-1']);
    assert.equal(notifications.at(-1)?.message, 'Undone');
});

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
