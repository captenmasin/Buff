import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import { createSSRApp, nextTick, reactive, vModelSelect } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { useVModel } from '@vueuse/core';

const calendarSource = readFileSync(new URL('../resources/js/Components/ui/calendar/Calendar.vue', import.meta.url), 'utf8');
const calendarCellSource = readFileSync(new URL('../resources/js/Components/ui/calendar/CalendarCell.vue', import.meta.url), 'utf8');
const nativeSelectSource = readFileSync(new URL('../resources/js/Components/ui/native-select/NativeSelect.vue', import.meta.url), 'utf8');

function calendarSelect(unit: 'month' | 'year', date: { month: number; year: number }) {
    const template = unit === 'month' ? 'Month' : 'Year';
    const block = calendarSource.match(new RegExp(`<Define${template}Template[^]*?</Define${template}Template>`))?.[0] ?? '';
    const binding = block.match(/:model-value="([^"]+)"/)?.[1];
    const boundValue = (value: typeof date) => binding ? new Function('date', `return (${binding});`)(value) : undefined;
    const props = reactive({ modelValue: boundValue(date) });
    const declaration = nativeSelectSource.match(/const modelValue = useVModel[^]*?\n\}\)/)?.[0];
    assert.ok(declaration);
    const model = new Function('props', 'emit', 'useVModel', `${declaration}; return modelValue;`)(props, () => {}, useVModel);
    const values = unit === 'month' ? Array.from({ length: 12 }, (_, index) => index + 1) : Array.from({ length: 111 }, (_, index) => 1926 + index);
    const select = { multiple: false, selectedIndex: values.indexOf(date[unit]), options: values.map((value) => ({ value: String(value), _value: value })) };
    const directive = vModelSelect as {
        mounted: (element: unknown, binding: { value: unknown; modifiers: Record<string, boolean> }) => void;
        updated: (element: unknown, binding: { value: unknown; modifiers: Record<string, boolean> }) => void;
    };

    return { props, model, select, boundValue, directive };
}

test('initializes native month and year selection from the displayed calendar date', () => {
    for (const unit of ['month', 'year'] as const) {
        const state = calendarSelect(unit, { month: 9, year: 2026 });

        state.directive.mounted(state.select, { value: state.model.value, modifiers: {} });

        assert.equal(state.select.selectedIndex, unit === 'month' ? 8 : 100);
        assert.equal(state.select.options[state.select.selectedIndex]._value, unit === 'month' ? 9 : 2026);
    }
});

test('keeps native month and year selection aligned after calendar navigation', async () => {
    for (const unit of ['month', 'year'] as const) {
        const state = calendarSelect(unit, { month: 9, year: 2026 });
        state.directive.mounted(state.select, { value: state.model.value, modifiers: {} });

        state.props.modelValue = state.boundValue({ month: 10, year: 2027 });
        await nextTick();
        state.directive.updated(state.select, { value: state.model.value, modifiers: {} });

        assert.equal(state.select.selectedIndex, unit === 'month' ? 9 : 101);
        assert.equal(state.select.options[state.select.selectedIndex]._value, unit === 'month' ? 10 : 2027);
    }
});

test('uses named native fields with their own text and chevrons', () => {
    for (const label of ['Month', 'Year']) {
        const template = calendarSource.match(new RegExp(`<Define${label}Template[^]*?</Define${label}Template>`))?.[0];
        assert.ok(template);
        assert.match(template, new RegExp(`<NativeSelect\\s[^>]*aria-label="${label}"`));
        assert.doesNotMatch(template, /text-transparent|native-select-icon/);
    }
});

function calendarSwipe(direction = 'ltr', reducedMotion = false) {
    const code = calendarSource.match(/let swipeStart:[^]*?(?=<\/script>)/)?.[0];
    assert.ok(code);
    const pages: string[] = [];
    const clicks = {querySelector: (selector: string) => ({click: () => pages.push(selector)})};
    type TestAnimation = {frames: Keyframe[]; cancelled: boolean; cancel: () => void; onfinish?: () => Promise<void>};
    const animations: TestAnimation[] = [];
    const track = {
        style: {transform: ''},
        ownerDocument: {documentElement: {hasAttribute: () => reducedMotion}},
        getBoundingClientRect: () => ({left: Number.parseFloat(track.style.transform.slice(11)) || 0}),
        animate(frames: Keyframe[]) {
            const animation = {frames, cancelled: false, cancel() { this.cancelled = true; }};
            animations.push(animation);
            return animation;
        },
    };
    const handlers = new Function('navigation', 'monthTrack', 'nextTick', 'getComputedStyle', `${stripTypeScriptTypes(code)}; return {startSwipe, trackSwipe, endSwipe, preventSwipeClick};`)(
        {value: clicks}, {value: track}, nextTick, () => ({direction, getPropertyValue: () => ''}),
    );
    let captured = false;
    const grid = {
        clientWidth: 280,
        getBoundingClientRect: () => ({left: 0}),
        hasPointerCapture: () => captured,
        setPointerCapture: () => { captured = true; },
    };
    const pointer = {currentTarget: grid, pointerId: 1, isPrimary: true, button: 0};
    const start = () => handlers.startSwipe({...pointer, type: 'pointerdown', clientX: 100, clientY: 100, timeStamp: 0});
    const move = (x: number, y: number) => handlers.trackSwipe({...pointer, type: 'pointermove', clientX: x, clientY: y});
    function end(x: number, y: number, type = 'pointerup', timeStamp = 100) {
        handlers.endSwipe({...pointer, type, clientX: x, clientY: y, timeStamp});
        const wasCaptured = captured;
        captured = false;
        return wasCaptured;
    }

    function gesture(x: number, y: number, type = 'pointerup', withMove = true) {
        start();
        if (withMove) move(x, y);
        return end(x, y, type);
    }

    function suppressesClick(detail = 1) {
        let suppressed = false;
        handlers.preventSwipeClick({detail, stopPropagation: () => {}, preventDefault: () => { suppressed = true; }});
        return suppressed;
    }

    return {pages, track, animations, start, move, end, gesture, suppressesClick};
}

test('follows the finger and updates the month after the slide settles', async () => {
    const calendar = calendarSwipe();
    calendar.start();
    calendar.move(40, 103);
    assert.equal(calendar.track.style.transform, 'translateX(-60px)');
    assert.equal(calendar.end(40, 103), true);
    assert.deepEqual(calendar.pages, []);
    assert.deepEqual(calendar.animations[0].frames, [{transform: 'translateX(-60px)'}, {transform: 'translateX(-280px)'}]);
    await calendar.animations[0].onfinish?.();
    assert.equal(calendar.track.style.transform, '');

    assert.equal(calendar.gesture(160, 97), true);
    await calendar.animations[1].onfinish?.();
    assert.deepEqual(calendar.pages, ['[data-slot="calendar-next-button"]', '[data-slot="calendar-prev-button"]']);

    const rtlCalendar = calendarSwipe('rtl', true);
    rtlCalendar.gesture(40, 103);
    assert.deepEqual(rtlCalendar.pages, ['[data-slot="calendar-prev-button"]']);
    assert.deepEqual(rtlCalendar.animations, []);
});

test('leaves day taps and vertical scrolling alone and skips cancelled swipes', () => {
    const calendar = calendarSwipe();
    assert.equal(calendar.gesture(104, 102), false);
    assert.equal(calendar.suppressesClick(), false);
    assert.equal(calendar.gesture(108, 160), false);
    calendar.gesture(75, 101);
    calendar.gesture(40, 154);
    calendar.gesture(40, 103, 'pointercancel');
    assert.deepEqual(calendar.pages, []);
});

test('catches a settling grid and returns it to the current month when reversed', async () => {
    const calendar = calendarSwipe();
    calendar.gesture(40, 103);
    calendar.start();

    assert.equal(calendar.animations[0].cancelled, true);
    assert.equal(calendar.track.style.transform, 'translateX(-60px)');
    calendar.move(139, 100);
    assert.equal(calendar.track.style.transform, 'translateX(-21px)');
    calendar.end(139, 100, 'pointerup', 300);
    await calendar.animations[0].onfinish?.();
    await calendar.animations[1].onfinish?.();

    assert.deepEqual(calendar.pages, []);
    assert.equal(calendar.track.style.transform, '');
});

test('handles swipes without intermediate pointer events and suppresses the resulting click', async () => {
    const calendar = calendarSwipe();
    calendar.gesture(160, 103, 'pointerup', false);

    assert.equal(calendar.suppressesClick(0), false);
    assert.equal(calendar.suppressesClick(), true);
    await calendar.animations[0].onfinish?.();
    assert.deepEqual(calendar.pages, ['[data-slot="calendar-prev-button"]']);
});

test('does not paint outside the selected day', () => {
    assert.doesNotMatch(calendarCellSource, /has\(\[data-selected\]\).*bg-/);
});

test('marks tracked days visually and describes them on the day button', async () => {
    const template = calendarSource.match(/<CalendarGridBody>[^]*?<\/CalendarGridBody>/)?.[0];
    assert.ok(template);
    const trackedDates = ['2026-11-30'];
    const html = await renderToString(createSSRApp({
        template,
        components: {
            CalendarGridBody: {template: '<tbody><slot /></tbody>'},
            CalendarGridRow: {template: '<tr><slot /></tr>'},
            CalendarCell: {props: ['date'], template: '<td><slot /></td>'},
            CalendarCellTrigger: {props: ['day', 'month'], template: '<button>{{ day }}</button>'},
        },
        setup: () => ({
            month: {value: '2026-12-01', rows: [['2026-11-30', '2026-12-01']]},
            trackedDates,
            trackedDays: new Set(trackedDates),
            preview: false,
        }),
    }));

    const [tracked, untracked] = html.match(/<td\b[^]*?<\/td>/g) ?? [];
    assert.ok(tracked && untracked);
    assert.match(tracked, /<button aria-description="Food or workout logged">2026-11-30<\/button>/);
    assert.match(tracked, /<span[^>]*aria-hidden="true"/);
    assert.match(untracked, /<button>2026-12-01<\/button>/);
    assert.doesNotMatch(untracked, /<span/);
});
