import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { parseDate } from '@internationalized/date';
import { computed, createSSRApp, reactive, ref, unref } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { formatChartTickDate, formatDisplayDate, parseLocalDate } from '../resources/js/dateFormat.ts';
import { dayStatusLabel } from '../resources/js/dayStatus.ts';
import { formFeedback } from '../resources/js/formFeedback.ts';

const source = readFileSync(new URL('../resources/js/Pages/Weekly.vue', import.meta.url), 'utf8');
const definitions = source.slice(source.indexOf('const hasRangeError ='), source.indexOf('</script>'));
const template = source.slice(source.indexOf('<template>') + '<template>'.length, source.lastIndexOf('</template>'));

function weeklyState(mode: 'week' | 'range' = 'week', rejectedControls: Record<string, string | null> = {}, errors: Record<string, string> = {}) {
    const props = reactive({
        mode, selectedDate: '2026-10-15',
        controls: { date: '2026-10-15', start_date: '2026-10-12', end_date: '2026-10-18' }, rejectedControls,
        week: Array.from({length: 7}, (_, index) => ({
            date: `2026-10-${12 + index}`, consumed_calories: index < 2 ? 100 : 0,
            effective_target: 2000, burned_calories: 0, protein_g: 10, carbs_g: 20, fat_g: 5,
            status: index < 2 ? 'under' : 'neutral', is_today: index === 3, is_selected: index === 3,
        })),
        roundup: {
            start_date: '2026-10-12', end_date: '2026-10-18',
            average_calories: 100 as number | null, calories: 200, burned_calories: 0,
            average_target: 2000 as number | null, effective_target: 14000,
            protein_g: 20, protein_goal_g: 700 as number | null,
            carbs_g: 40, carbs_goal_g: 1400 as number | null,
            fat_g: 10, fat_goal_g: 420 as number | null,
        }, insights: [],
    });
    const page = { props: { errors } };
    const visits: Array<[string, unknown]> = [];
    const router = { visit: (url: string, options: unknown) => visits.push([url, options]) };
    const state = new Function('props', 'page', 'ref', 'computed', 'router', 'parseDate', 'formatChartTickDate', 'parseLocalDate', `${stripTypeScriptTypes(definitions)}
        return { dateModes, selectedMode, weekDate, startDate, endDate, dateDrawerOpen, pendingDestination, loggedDays, macroCards, heroCalories, heroTarget, periodLabel, chartMaximum, weekdayFormatter, progress, shiftWeek, applySelection, finishDateDrawerClose };`)(
        props, page, ref, computed, router, parseDate, formatChartTickDate, parseLocalDate,
    );

    return { props, page, visits, ...state };
}

function render(state: ReturnType<typeof weeklyState>) {
    return renderToString(createSSRApp({
        template,
        directives: {'form-feedback': formFeedback},
        components: {
            Head: {template: '<span />'},
            Link: {props: ['href'], template: '<a :href="href"><slot /></a>'},
            Input: {props: ['modelValue'], template: '<input :value="modelValue">'},
            Button: {props: ['href'], template: '<button :data-href="href"><slot /></button>'},
            Tabs: {props: ['modelValue', 'options', 'label'], template: '<div role="group" :aria-label="label"><button v-for="option in options" :aria-pressed="modelValue === option.value">{{ option.label }}</button></div>'},
            AppSheet: {props: ['open'], template: '<aside v-if="open"><slot /></aside>'},
            CloseButton: {template: '<button />'},
            PageHeader: {template: '<header><slot name="leading" /><h1><slot /></h1></header>'},
            Calendar: {template: '<div data-calendar />'},
            Progress: {template: '<div />'},
            DayStatusIndicator: {template: '<span />'},
            ...Object.fromEntries(['ChevronLeft', 'ChevronRight', 'CalendarIcon'].map(name => [name, {template: '<svg />'}])),
        },
        setup: () => ({...state.props, ...state, formatChartTickDate, parseLocalDate, formatDisplayDate, dayStatusLabel}),
    }));
}

for (const [name, startDate, endDate, field, message] of [
    ['reversed dates', '2026-10-19', '2026-10-18', 'end_date', 'The end date field must be a date after or equal to start date.'],
    ['more than 90 days', '2026-01-01', '2026-04-01', 'end_date', 'Choose a range of 90 days or less.'],
    ['a missing start date', null, '2026-10-18', 'start_date', 'The start date field is required when end date is present.'],
] as const) {
    test(`reopens Range with the attempted dates and visible error after ${name}`, async () => {
        const state = weeklyState('week', { start_date: startDate, end_date: endDate }, { [field]: message });
        const html = await render(state);

        assert.equal(unref(state.selectedMode), 'range');
        assert.equal(unref(state.dateDrawerOpen), true);
        assert.ok(html.includes(`role="alert">${message}</span>`));
        assert.ok(html.includes(`value="${endDate}"`));
        assert.equal(unref(state.startDate), startDate ?? '');
        assert.match(html, /aria-invalid="true" aria-describedby="roundup-(start|end)-error"/);
        assert.doesNotMatch(html, /data-calendar/);
    });
}

test('keeps the successful selection mode and hides the date controls until requested', async () => {
    for (const mode of ['week', 'range'] as const) {
        const state = weeklyState(mode);
        const html = await render(state);

        assert.equal(unref(state.selectedMode), mode);
        assert.equal(unref(state.startDate), '2026-10-12');
        assert.equal(unref(state.endDate), '2026-10-18');
        assert.doesNotMatch(html, /<aside/);
        assert.match(html, /12 Oct – 18 Oct/);
        assert.equal(html.includes('aria-label="Previous week"'), mode === 'week');
    }
});

test('refreshes calorie and daily macro averages when resume sync replaces props without remounting', () => {
    const state = weeklyState();

    assert.equal(unref(state.heroCalories), 100);
    assert.equal(unref(state.macroCards)[0].consumed, 10);

    Object.assign(state.props.roundup, {
        average_calories: 300, calories: 600, average_target: 2100,
        protein_g: 80, protein_goal_g: 980, carbs_g: 120, carbs_goal_g: 1750, fat_g: 30, fat_goal_g: 490,
    });

    assert.equal(unref(state.heroCalories), 300);
    assert.equal(unref(state.heroTarget), 2100);
    assert.deepEqual(unref(state.macroCards).map((card: {consumed: number; goal: number}) => [card.consumed, card.goal]), [[40, 140], [60, 250], [15, 70]]);

    state.props.week[2].consumed_calories = 400;
    assert.deepEqual(unref(state.macroCards).map((card: {consumed: number}) => card.consumed), [27, 40, 10]);
});

test('shows missing averages and no invented macro goals for an empty period without goals', async () => {
    const state = weeklyState();
    state.props.week.forEach(day => { day.consumed_calories = 0; day.effective_target = 0; });
    Object.assign(state.props.roundup, {average_calories: null, average_target: null, calories: 0, protein_goal_g: null, carbs_goal_g: null, fat_goal_g: null});
    const html = await render(state);

    assert.match(html, /No food logged in this period/);
    assert.equal(unref(state.heroCalories), null);
    assert.equal(unref(state.heroTarget), null);
    assert.deepEqual(unref(state.macroCards).map((card: {consumed: number | null; goal: number | null}) => [card.consumed, card.goal]), [[null, null], [null, null], [null, null]]);
    assert.doesNotMatch(html, /NaN|Infinity|0 g target/);
});

test('keeps daily details and target status readable and opens each day in the diary', async () => {
    const state = weeklyState();
    state.props.week[0].consumed_calories = 12500;
    state.props.week[0].protein_g = 1200;
    state.props.week[0].burned_calories = 2300;
    const html = await render(state);

    assert.match(html, /href="\/\?date=2026-10-12"/);
    assert.match(html, /P 1200g · C 20g · F 5g/);
    assert.match(html, /2300 kcal burned/);
    assert.match(html, /12,500/);
    assert.match(html, /class="sr-only">under target<\/span>/);
    assert.match(html, /aria-current="date"/);
    assert.match(html, /whitespace-normal/);
    assert.match(html, /role="region" aria-label="Daily calorie chart[^>]+tabindex="0"/);
});

test('scales the chart above both intake and exercise-adjusted targets', () => {
    const state = weeklyState();
    state.props.week[0].consumed_calories = 3000;
    state.props.week[1].effective_target = 4000;

    assert.equal(unref(state.chartMaximum), 4400);
    assert.equal(state.progress(5000, 2000), 100);
    assert.equal(state.progress(null, 2000), 0);
    assert.equal(state.progress(2000, null), 0);
});

test('navigates to adjacent weeks across year boundaries', () => {
    const state = weeklyState();
    state.props.controls.date = '2026-12-30';

    state.shiftWeek(1);
    state.shiftWeek(-1);

    assert.deepEqual(state.visits, [
        ['/weekly?date=2027-01-06', {preserveScroll: true}],
        ['/weekly?date=2026-12-23', {preserveScroll: true}],
    ]);
});

for (const mode of ['week', 'range'] as const) {
    test(`applies ${mode} dates once after the drawer finishes closing`, () => {
        const state = weeklyState(mode);
        state.dateDrawerOpen.value = true;
        state.weekDate.value = '2026-10-14';
        const event = new Event('close', {cancelable: true});

        state.applySelection();
        assert.equal(state.dateDrawerOpen.value, false);
        assert.equal(state.visits.length, 0);
        state.finishDateDrawerClose(event);
        state.finishDateDrawerClose(event);

        assert.equal(event.defaultPrevented, true);
        assert.deepEqual(state.visits, [[mode === 'week' ? '/weekly?date=2026-10-14' : '/weekly?start_date=2026-10-12&end_date=2026-10-18', {preserveScroll: true}]]);
    });
}
