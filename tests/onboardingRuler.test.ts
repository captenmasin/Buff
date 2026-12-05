import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { computed, nextTick, ref, watch } from 'vue';
import { formatWeight } from '../resources/js/bodyUnits.ts';

const source = readFileSync(new URL('../resources/js/Components/OnboardingRuler.vue', import.meta.url), 'utf8');

function ruler(value: number | string = '', options: Record<string, unknown> = {}) {
    const model = ref(value);
    const props = { label: 'Age', unit: 'years', min: 13, max: 120, step: 1, startingValue: 28, ...options };
    const mounted: Array<() => void> = [];
    const script = source.match(/<script setup lang="ts">([^]*?)<\/script>/)![1].replace(/^import .*;$/gm, '');
    const state = new Function('ref', 'computed', 'watch', 'onMounted', 'defineModel', 'defineProps', 'withDefaults', `
        ${stripTypeScriptTypes(script)}
        return { ticks, dragging, current, valueText, startDrag, moveDrag, finishDrag, updateFromKeyboard };
    `)(ref, computed, watch, (callback: () => void) => mounted.push(callback), () => model, () => props, (values: unknown) => values);
    const captures = new Set<number>();
    const input = { value: '', focus() {}, setPointerCapture: (id: number) => captures.add(id), hasPointerCapture: (id: number) => captures.has(id), releasePointerCapture: (id: number) => captures.delete(id) };
    state.ticks.value = { style: { transform: '' } };
    mounted.forEach(callback => callback());
    const pointer = (x: number, y = 0, overrides = {}) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y, currentTarget: input, preventDefault() {}, ...overrides });
    return { ...state, model, captures, input, pointer };
}

test('dragging the ruler left increases the value and releasing keeps the chosen value', () => {
    const state = ruler();
    state.startDrag(state.pointer(100));
    assert.equal(state.model.value, '');
    state.moveDrag(state.pointer(52));
    assert.equal(state.model.value, 32);
    assert.equal(state.dragging.value, true);
    assert.equal(state.captures.has(1), true);
    state.finishDrag(state.pointer(52));
    assert.equal(state.model.value, 32);
    assert.equal(state.dragging.value, false);
    assert.equal(state.captures.size, 0);
});

test('decimal measurements move in their selected step and can reverse during the drag', () => {
    const state = ruler(75, { min: 20, max: 1000, step: 0.1, startingValue: 75, unit: 'kg' });
    state.startDrag(state.pointer(100));
    state.moveDrag(state.pointer(76));
    assert.equal(state.model.value, 75.2);
    state.moveDrag(state.pointer(124));
    assert.equal(state.model.value, 74.8);
});

test('dragging cannot exceed either measurement boundary', () => {
    const state = ruler(5, { min: 1, max: 8, startingValue: 5 });
    state.startDrag(state.pointer(100));
    state.moveDrag(state.pointer(-1000));
    assert.equal(state.model.value, 8);
    state.moveDrag(state.pointer(1000));
    assert.equal(state.model.value, 1);
});

test('a tap or vertical scrolling gesture leaves an unanswered value untouched', () => {
    const state = ruler();
    state.startDrag(state.pointer(100));
    state.moveDrag(state.pointer(102, 1));
    state.finishDrag(state.pointer(102, 1));
    assert.equal(state.model.value, '');
    state.startDrag(state.pointer(100));
    state.moveDrag(state.pointer(102, 30));
    assert.equal(state.model.value, '');
    assert.equal(state.dragging.value, false);
    assert.equal(state.captures.size, 0);
});

test('right clicks, secondary touches, and another pointer do not change the value', () => {
    const state = ruler(28);
    state.startDrag(state.pointer(100, 0, { button: 2 }));
    assert.equal(state.captures.size, 0);
    state.startDrag(state.pointer(100, 0, { isPrimary: false }));
    assert.equal(state.captures.size, 0);
    state.startDrag(state.pointer(100));
    state.moveDrag(state.pointer(0, 0, { pointerId: 2 }));
    assert.equal(state.model.value, 28);
});

test('losing pointer capture stops updates and allows a fresh drag', () => {
    const state = ruler(28);
    state.startDrag(state.pointer(100));
    state.moveDrag(state.pointer(76));
    state.finishDrag(state.pointer(76));
    state.moveDrag(state.pointer(0));
    assert.equal(state.model.value, 30);
    state.startDrag(state.pointer(100));
    state.moveDrag(state.pointer(88));
    assert.equal(state.model.value, 31);
});

test('native keyboard input updates the value and moving the ruler retains formatted units', () => {
    const state = ruler(168, { label: 'Current weight', unit: 'lb', min: 44.1, max: 2204.6, step: 0.1, formatValue: (value: number) => formatWeight(value, 'st_lb') });
    state.input.value = '168.1';
    state.updateFromKeyboard({ target: state.input });
    assert.equal(state.model.value, 168.1);
    assert.equal(state.valueText.value, '12 st 0.1 lb');
});

test('typing or pressing the number buttons updates the ruler position', async () => {
    const state = ruler(28);
    const previous = state.ticks.value.style.transform;
    state.model.value = 29;
    await nextTick();
    assert.notEqual(state.ticks.value.style.transform, previous);
    assert.equal(state.current.value, 29);
});

test('major age ticks align with multiples of five regardless of the minimum age', () => {
    for (const min of [13, 18]) {
        for (const [value, offset] of [[55, 0], [58, -36], [60, 0]]) {
            const state = ruler(value, { min });
            assert.equal(state.ticks.value.style.transform, `translateX(calc(-50% + ${offset}px))`);
        }
    }
});

test('decimal rulers align their major ticks with half units rather than their converted minimum', () => {
    const aligned = ruler(75.5, { min: 44.1, max: 2204.6, step: 0.1 });
    assert.equal(aligned.ticks.value.style.transform, 'translateX(calc(-50% + 0px))');

    const between = ruler(75.8, { min: 44.1, max: 2204.6, step: 0.1 });
    const offset = Number(between.ticks.value.style.transform.match(/\+ ([\d.-]+)px/)[1]);
    assert.ok(Math.abs(offset - -36) < 0.0001);
});
