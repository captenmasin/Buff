import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {computed, createSSRApp, reactive, unref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {formatDisplayDate} from '../resources/js/dateFormat.ts';

const source = readFileSync(new URL('../resources/js/Pages/MacroBreakdown.vue', import.meta.url), 'utf8');
const definitions = source.slice(source.indexOf('const mealLabels:'), source.indexOf('</script>'));
const template = source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'));

function macroState(slug: 'protein' | 'carbs' | 'fat' = 'protein') {
    const props = reactive({
        date: '2026-12-02',
        macro: {
            slug, key: `${slug}_g`, label: {protein: 'Protein', carbs: 'Carbs', fat: 'Fat'}[slug],
            consumed_g: {protein: 40, carbs: 60, fat: 20}[slug],
            goal_g: {protein: 170, carbs: 200, fat: 70}[slug],
            current_percentage: 37, goal_percentage: 30,
        },
        entries: [
            {id: 'first', name: 'Protein bar', meal_type: 'dinner', image_url: 'https://example.com/bar.jpg', portion_quantity: 60 as number | null, portion_unit: 'g' as string | null, calories: 215, protein_g: 30, carbs_g: 10, fat_g: 8},
            {id: 'second', name: 'Rice bowl', meal_type: 'lunch', image_url: null, portion_quantity: 2, portion_unit: null, calories: 360, protein_g: 10, carbs_g: 50, fat_g: 12},
        ],
    });
    const state = new Function('props', 'computed', 'formatDisplayDate', `${stripTypeScriptTypes(definitions)}
        return {mealLabels, macroColors, displayDate, hasGoal, progressWidth, remainingGrams, grams, contribution, portionLabel};`)(props, computed, formatDisplayDate);

    return {props, ...state};
}

function render(state: ReturnType<typeof macroState>) {
    return renderToString(createSSRApp({
        template,
        components: {
            Head: {template: '<span />'},
            Link: {props: ['href'], template: '<a :href="href"><slot /></a>'},
            Button: {props: ['href'], template: '<a :href="href"><slot /></a>'},
            PageHeader: {props: ['kicker'], template: '<header><slot name="leading" /><h1><slot /></h1><p>{{ kicker }}</p></header>'},
            Progress: {props: ['modelValue', 'indicatorClass'], template: '<div role="progressbar" :aria-valuenow="modelValue" :data-indicator="indicatorClass" />'},
            FoodThumbnail: {props: ['src'], template: '<img :src="src" alt="">'},
            ChevronLeft: {template: '<svg />'},
        },
        setup: () => ({...state.props, ...state, Link: 'a'}),
    })).then(html => html.replace(/<!--[^]*?-->/g, ''));
}

for (const slug of ['protein', 'carbs', 'fat'] as const) {
    test(`shows ${slug} grams against its target and each food’s contribution`, async () => {
        const state = macroState(slug);
        const html = await render(state);

        assert.match(html, new RegExp(`<h1>\\s*${state.props.macro.label}\\s*</h1>`));
        assert.match(html, /href="\/\?date=2026-12-02"/);
        assert.match(html, /Wed, 2 December 2026/);
        assert.match(html, new RegExp(`aria-label="${state.props.macro.label} daily target"`));
        assert.match(html, new RegExp(`data-indicator="bg-${slug}"`));
        assert.match(html, /Share of food calories/);
        assert.match(html, /Target share/);
        assert.match(html, /215 kcal/);
        assert.match(html, /Dinner.*?60g/);
        assert.match(html, /Lunch.*?2 servings/);
        assert.match(html, /% of total/);
        assert.match(html, /src="https:\/\/example.com\/bar.jpg"/);
    });
}

test('uses grams towards the target for progress, keeping the calorie split separate', async () => {
    const state = macroState();
    const html = await render(state);

    assert.equal(unref(state.progressWidth), 23.52941176470588);
    assert.equal(unref(state.remainingGrams), 130);
    assert.match(html, /130 g remaining/);
    assert.match(html, /aria-valuetext="40 g of 170 g"/);
    assert.equal(state.contribution(state.props.entries[0]), 75);
    assert.equal(state.contribution(state.props.entries[1]), 25);
});

for (const [consumed, text] of [[200, '30 g over target'], [170, 'Target reached']] as const) {
    test(`keeps ${text.toLowerCase()} explicit when the progress bar is full`, async () => {
        const state = macroState();
        state.props.macro.consumed_g = consumed;
        const html = await render(state);

        assert.equal(unref(state.progressWidth), 100);
        assert.ok(html.includes(text));
        assert.doesNotMatch(html, /-30 g|remaining/);
    });
}

test('offers goals without inventing target progress when there is no goal', async () => {
    const state = macroState();
    state.props.macro.goal_g = 0;
    const html = await render(state);

    assert.match(html, /href="\/settings\/goals"[^>]*>Set goals/);
    assert.doesNotMatch(html, /daily target|Target share|remaining|Target reached|NaN|Infinity/);
    assert.equal(unref(state.progressWidth), 0);
    assert.equal(state.contribution(state.props.entries[0]), 75);
});

test('renders an empty day without food contribution bars or invalid percentages', async () => {
    const state = macroState();
    state.props.macro.consumed_g = 0;
    state.props.macro.current_percentage = 0;
    state.props.entries = [];
    const html = await render(state);

    assert.match(html, /No food logged for this day/);
    assert.match(html, /170 g remaining/);
    assert.doesNotMatch(html, /of total|Highest protein first|NaN|Infinity/);
    assert.equal(state.contribution({protein_g: 0}), 0);
});

test('refreshes totals, remaining grams and food shares when synced props change', () => {
    const state = macroState();

    state.props.macro = {...state.props.macro, consumed_g: 100, goal_g: 200};
    state.props.entries[0].protein_g = 80;

    assert.equal(unref(state.progressWidth), 50);
    assert.equal(unref(state.remainingGrams), 100);
    assert.equal(state.contribution(state.props.entries[0]), 80);
});

test('keeps long food names and missing portions readable without duplicating the macro totals', async () => {
    const state = macroState();
    state.props.entries[0].name = 'LongFoodName'.repeat(30);
    state.props.entries[0].portion_quantity = null;
    const html = await render(state);

    assert.ok(html.includes(state.props.entries[0].name));
    assert.match(html, /min-w-0 flex-1/);
    assert.match(html, /overflow-wrap:anywhere/);
    assert.match(html, /shrink-0 text-right tabular-nums/);
    assert.equal(state.portionLabel(state.props.entries[0]), '');
    assert.equal(state.portionLabel({...state.props.entries[1], portion_quantity: 1}), '1 serving');
    assert.equal(state.portionLabel({...state.props.entries[1], portion_unit: 'ml'}), '2ml');
    assert.equal((html.match(/<h1>\s*Protein\s*<\/h1>/g) ?? []).length, 1);
});
