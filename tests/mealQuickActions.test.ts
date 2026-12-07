import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {computed, createSSRApp, reactive, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {foodPortionLabel, portionNutrition, type MealRoutine} from '../resources/js/quickLog.ts';
import {responseErrorMessage} from '../resources/js/foodRequests.ts';

const source = readFileSync(new URL('../resources/js/Components/MealQuickActions.vue', import.meta.url), 'utf8');
const routine: MealRoutine = {
    id: 'routine', name: 'Oats + Milk', meal_type: 'breakfast', reason: 'Logged on 3 Mondays', calories: 328, protein_g: 15,
    entries: [
        {id: 'oats', name: 'Oats', source_type: 'custom', portion_quantity: 60, portion_unit: 'g', calories: 228, protein_g: 8, carbs_g: 38, fat_g: 4},
        {id: 'milk', name: 'Milk', source_type: 'custom', portion_quantity: 200, portion_unit: 'ml', calories: 100, protein_g: 7, carbs_g: 10, fat_g: 3.6},
    ],
};

function quickActions(options: {fail?: boolean; routines?: MealRoutine[]; storage?: Pick<Storage, 'getItem' | 'setItem'>} = {}) {
    const calls: {method: string; url: string; payload?: Record<string, unknown>}[] = [];
    const notifications: {type: string; message: string; options?: {id?: string; action: {label: string; onClick: () => unknown}}}[] = [];
    const props = reactive({date: '2026-12-07', routines: options.routines ?? [structuredClone(routine)], loggedMeals: [] as string[]});
    let fail = options.fail ?? false;
    const request = async (method: string, url: string, payload?: Record<string, unknown>) => {
        calls.push({method, url, payload});
        if (fail) throw {response: {data: {message: 'Saving failed. Try again.'}}};
        return {data: {undo_token: `undo-${calls.length}`}};
    };
    const script = source.slice(source.indexOf('<script setup lang="ts">') + 24, source.indexOf('</script>')).replace(/^import .*;\n/gm, '');
    const controls = new Function('defineProps', 'ref', 'computed', 'axios', 'router', 'hapticImpact', 'portionNutrition', 'responseErrorMessage', 'toast', 'window', `
        ${stripTypeScriptTypes(script)}
        return {props, suggestions, foods, included, totals, busy, reviewing, error, announcement, labels, hidden, expanded, toggleExpanded, review, add, dismiss, undo};
    `)(() => props, ref, computed, {
        post: (url: string, payload: Record<string, unknown>) => request('post', url, payload),
        delete: (url: string) => request('delete', url),
    }, {reload: (options: {onFinish: () => void}) => options.onFinish()}, () => {}, portionNutrition, responseErrorMessage, {
        success: (message, options) => notifications.push({type: 'success', message, options}),
        error: (message, options) => notifications.push({type: 'error', message, options}),
    }, options.storage ? {localStorage: options.storage} : undefined);
    return {controls, calls, props, notifications, setFail: (value: boolean) => {fail = value;}, allowSaving: () => {fail = false;}};
}

test('reviewing a routine does not log food and previews edited portions without changing the source', () => {
    const {controls, calls, props} = quickActions();
    controls.review(props.routines[0]);
    controls.foods.value[0].quantity = 80;
    controls.foods.value[1].included = false;

    assert.equal(calls.length, 0);
    assert.equal(controls.totals.value.calories, 304);
    assert.equal(controls.totals.value.protein_g, 10.67);
    assert.equal(props.routines[0].entries[0].portion_quantity, 60);
});

test('one tap adds the known portions to today and retains undo after hiding the suggestion', async () => {
    const {controls, calls, props, notifications} = quickActions();
    await controls.add(props.routines[0]);

    assert.deepEqual(calls[0], {method: 'post', url: '/meals/quick-log', payload: {
        date: '2026-12-07', meal_type: 'breakfast', meal_ids: ['oats', 'milk'], require_empty_meal: true,
    }});
    assert.equal(controls.suggestions.value.length, 0);
    assert.equal(notifications[0].message, 'Breakfast added');
    assert.equal(notifications[0].options?.action.label, 'Undo');
    await notifications[0].options!.action.onClick();
    assert.equal(calls[1].method, 'delete');
    assert.equal(calls[1].url, '/meals/quick-log/undo-1');
    assert.equal(notifications.at(-1)?.message, 'Undone');
    assert.equal(controls.suggestions.value.length, 1);
});

test('keeps each Ding undo action tied to its own addition', async () => {
    const {controls, calls, props, notifications} = quickActions();
    await controls.add(props.routines[0]);
    await controls.add({...props.routines[0], id: 'lunch', meal_type: 'lunch'});

    controls.busy.value = 'saving';
    assert.deepEqual(notifications[0].options!.action.onClick(), {});
    assert.equal(calls.length, 2);
    controls.busy.value = null;
    await notifications[0].options!.action.onClick();
    await notifications[1].options!.action.onClick();

    assert.deepEqual(calls.slice(2).map(call => call.url), ['/meals/quick-log/undo-1', '/meals/quick-log/undo-2']);
});

test('offers a Ding undo retry after a failed request', async () => {
    const {controls, calls, props, notifications, setFail} = quickActions();
    await controls.add(props.routines[0]);
    setFail(true);
    await notifications[0].options!.action.onClick();

    const retry = notifications.at(-1)!;
    assert.equal(retry.type, 'error');
    assert.equal(retry.message, 'Saving failed. Try again.');
    assert.equal(controls.busy.value, null);
    setFail(false);
    await retry.options!.action.onClick();

    assert.deepEqual(calls.slice(1).map(call => call.url), ['/meals/quick-log/undo-1', '/meals/quick-log/undo-1']);
    assert.equal(notifications.at(-1)?.message, 'Undone');
});

test('only includes selected foods and changed quantities when confirming a review', async () => {
    const {controls, calls, props} = quickActions();
    controls.review(props.routines[0]);
    controls.foods.value[0].quantity = 80;
    controls.foods.value[1].included = false;
    await controls.add(props.routines[0], true);

    assert.deepEqual(calls[0].payload, {
        date: '2026-12-07', meal_type: 'breakfast', meal_ids: ['oats'], require_empty_meal: true, portion_quantities: {oats: 80},
    });
    assert.equal(controls.reviewing.value, null);
});

test('requires a selected food and valid portions before sending a request', async () => {
    const {controls, calls, props} = quickActions();
    controls.review(props.routines[0]);
    controls.foods.value.forEach((item: {included: boolean}) => {item.included = false;});
    await controls.add(props.routines[0], true);
    assert.equal(controls.error.value, 'Select at least one food.');
    controls.foods.value[0].included = true;
    controls.foods.value[0].quantity = '';
    await controls.add(props.routines[0], true);
    assert.equal(controls.error.value, 'Enter portions between 0.1 and 10,000.');
    assert.equal(calls.length, 0);
});

test('repeats foods with known nutrition but no portion without inventing a quantity', async () => {
    const meal = structuredClone(routine);
    meal.entries[0].portion_quantity = null;
    const {controls, calls, props} = quickActions({routines: [meal]});
    controls.review(props.routines[0]);
    assert.equal(controls.totals.value.calories, 328);
    await controls.add(props.routines[0], true);
    assert.deepEqual(calls[0].payload, {
        date: '2026-12-07', meal_type: 'breakfast', meal_ids: ['oats', 'milk'], require_empty_meal: true,
    });
});

test('preserves the review and quantities after failure and allows retry', async () => {
    const {controls, calls, props, allowSaving} = quickActions({fail: true});
    controls.review(props.routines[0]);
    controls.foods.value[0].quantity = 80;
    await controls.add(props.routines[0], true);

    assert.ok(controls.reviewing.value);
    assert.equal(controls.foods.value[0].quantity, 80);
    assert.equal(controls.suggestions.value.length, 1);
    assert.equal(controls.error.value, 'Saving failed. Try again.');
    assert.equal(controls.busy.value, null);
    allowSaving();
    await controls.add(props.routines[0], true);
    assert.equal(calls.length, 2);
    assert.equal(controls.reviewing.value, null);
});

test('prevents repeated taps while a meal is being added', async () => {
    const {controls, calls, props} = quickActions();
    await Promise.all([controls.add(props.routines[0]), controls.add(props.routines[0])]);
    assert.equal(calls.length, 1);
});

test('hides suggestions as soon as the diary contains that meal even with stale routine props', () => {
    const {controls, props} = quickActions();
    props.loggedMeals.push('breakfast');
    assert.equal(controls.suggestions.value.length, 0);
});

test('dismisses for today or permanently without logging a meal', async () => {
    for (const permanent of [false, true]) {
        const {controls, calls, props} = quickActions();
        await controls.dismiss(props.routines[0], permanent);
        assert.deepEqual(calls, [{method: 'post', url: '/meal-routines/routine/dismiss', payload: {permanent}}]);
        assert.equal(controls.suggestions.value.length, 0);
    }
});

async function renderActions(routines: MealRoutine[], expanded = true) {
    const {controls} = quickActions({routines});
    controls.expanded.value = expanded;
    return renderToString(createSSRApp({
        template: source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>')),
        setup: () => ({...controls, foodPortionLabel}),
        components: {
            Button: {props: ['variant', 'size', 'loading', 'loadingLabel'], template: '<button><slot /></button>'},
            DropdownMenu: {template: '<div><slot /></div>'},
            DropdownMenuTrigger: {template: '<span><slot /></span>'},
            DropdownMenuContent: {template: '<div><slot /></div>'},
            DropdownMenuItem: {template: '<button><slot /></button>'},
            More: {template: '<svg />'},
            Lightning: {template: '<svg />'},
            CloseButton: {template: '<button />'},
            Input: {template: '<input />'},
            MacroSummary: {template: '<div />'},
            AppSheet: {props: ['open'], template: '<div v-if="open"><slot /></div>'},
        },
    }));
}

test('renders clear add and review actions and escapes food names', async () => {
    const html = await renderActions([{...routine, name: '<script>bad</script>'}]);
    assert.match(html, /Quick actions/);
    assert.match(html, /aria-label="Add breakfast:/);
    assert.match(html, /aria-label="Review/);
    assert.match(html, /328 kcal/);
    assert.match(html, /Dismiss for today/);
    assert.match(html, /Stop suggesting this/);
    assert.doesNotMatch(html, /<script>bad/);
    assert.match(html, /&lt;script&gt;bad&lt;\/script&gt;/);
});

test('renders no quick actions heading or placeholder without useful suggestions', async () => {
    const html = await renderActions([]);
    assert.doesNotMatch(html, /Quick actions|Add breakfast|Loading|Learn/);
});

test('starts expanded and removes collapsed meal actions from keyboard and screen-reader navigation', async () => {
    const open = await renderActions([routine]);
    assert.match(open, /aria-expanded="true"/);
    assert.match(open, /aria-controls="quick-actions-meals"/);
    assert.doesNotMatch(open, /id="quick-actions-meals"[^>]*\binert\b/);

    const closed = await renderActions([routine], false);
    assert.match(closed, /aria-expanded="false"/);
    assert.match(closed, /id="quick-actions-meals"[^>]*\binert\b/);
    assert.match(closed, /id="quick-actions-meals"[^>]*aria-hidden="true"/);
    assert.match(closed, /Quick actions/);
});

test('remembers closing and reopening quick actions across fresh component instances and dates', () => {
    const values = new Map<string, string>();
    const storage = {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => {values.set(key, value);},
    };
    const first = quickActions({storage}).controls;
    assert.equal(first.expanded.value, true);
    first.toggleExpanded();
    assert.equal(first.expanded.value, false);

    const reopened = quickActions({storage}).controls;
    reopened.props.date = '2026-12-08';
    assert.equal(reopened.expanded.value, false);
    reopened.toggleExpanded();
    assert.equal(quickActions({storage}).controls.expanded.value, true);
});

test('keeps quick actions usable when preference storage is unavailable', () => {
    const {controls} = quickActions({storage: {
        getItem: () => {throw new Error('Storage unavailable');},
        setItem: () => {throw new Error('Storage unavailable');},
    }});
    assert.equal(controls.expanded.value, true);
    controls.toggleExpanded();
    assert.equal(controls.expanded.value, false);
    controls.toggleExpanded();
    assert.equal(controls.expanded.value, true);
});
