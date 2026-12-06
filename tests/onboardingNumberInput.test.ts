import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { ref } from 'vue';

const source = readFileSync(new URL('../resources/js/Components/OnboardingNumberInput.vue', import.meta.url), 'utf8');

function numberInput(initial: number | string = '', options: Record<string, number> = {}) {
    const model = ref(initial);
    const props = { min: 13, max: 120, step: 1, startingValue: 28, ...options };
    const mounted: Array<() => void> = [], unmounted: Array<() => void> = [];
    const listeners = new Map<string, () => void>();
    const document = { hidden: false, addEventListener: (name: string, callback: () => void) => listeners.set(name, callback), removeEventListener: (name: string) => listeners.delete(name) };
    const window = { addEventListener: document.addEventListener, removeEventListener: document.removeEventListener };
    const timers = new Map<number, { at: number; callback: () => void }>();
    let nextTimer = 0, now = 0;
    const script = source.match(/<script setup lang="ts">([^]*?)<\/script>/)![1].replace(/^import .*;$/gm, '');
    const state = new Function('defineModel', 'defineProps', 'withDefaults', 'onMounted', 'onBeforeUnmount', 'setTimeout', 'clearTimeout', 'window', 'document', `
        ${stripTypeScriptTypes(script)}
        return {startHold, moveHold, releaseHold, activate, preventNonNumericInput};
    `)(() => model, () => props, (value: unknown) => value, (callback: () => void) => mounted.push(callback), (callback: () => void) => unmounted.push(callback),
        (callback: () => void, delay: number) => { timers.set(++nextTimer, { at: now + delay, callback }); return nextTimer; }, (id: number) => timers.delete(id), window, document);
    const captures = new Set<number>();
    const button = { focus() {}, setPointerCapture: (id: number) => captures.add(id), hasPointerCapture: (id: number) => captures.has(id), releasePointerCapture: (id: number) => captures.delete(id), getBoundingClientRect: () => ({ left: 0, right: 46, top: 0, bottom: 46 }) };
    const pointer = (overrides = {}) => ({ button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: 23, clientY: 23, currentTarget: button, preventDefault() {}, ...overrides });
    function advance(duration: number): void {
        const until = now + duration;
        while (timers.size) {
            const [id, timer] = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
            if (timer.at > until) break;
            now = timer.at;
            timers.delete(id);
            timer.callback();
        }
        now = until;
    }
    mounted.forEach(callback => callback());
    return { ...state, model, timers, captures, pointer, advance, listeners, document, unmount: () => unmounted.forEach(callback => callback()) };
}

test('a quick pointer click changes the value exactly once', () => {
    const state = numberInput();
    state.startHold(1, state.pointer());
    state.advance(100);
    state.releaseHold(state.pointer());
    state.activate(1, { detail: 1 });
    state.advance(1000);
    assert.equal(state.model.value, 29);
    assert.equal(state.timers.size, 0);
    assert.equal(state.captures.size, 0);
});

test('holding repeats after a delay and speeds up without changing step size', () => {
    const state = numberInput(28);
    state.startHold(1, state.pointer());
    state.advance(399);
    assert.equal(state.model.value, 29);
    state.advance(1);
    assert.equal(state.model.value, 30);
    state.advance(400);
    assert.equal(state.model.value, 34);
    state.releaseHold(state.pointer());
    state.advance(1000);
    assert.equal(state.model.value, 34);
});

test('holding a decimal decrement stops at the minimum and clears its timer', () => {
    const state = numberInput(20.2, { min: 20, max: 1000, step: 0.1, startingValue: 75 });
    state.startHold(-1, state.pointer());
    assert.equal(state.model.value, 20.1);
    state.advance(2000);
    assert.equal(state.model.value, 20);
    assert.equal(state.timers.size, 0);
});

test('holding increment cannot exceed the maximum', () => {
    const state = numberInput(119);
    state.startHold(1, state.pointer());
    state.advance(2000);
    assert.equal(state.model.value, 120);
    assert.equal(state.timers.size, 0);
});

test('moving off the button or moving a touch too far cancels repetition', () => {
    for (const movement of [{ clientX: 50 }, { pointerType: 'touch', clientY: 35 }]) {
        const state = numberInput(28);
        state.startHold(1, state.pointer());
        state.moveHold(state.pointer(movement));
        state.advance(2000);
        assert.equal(state.model.value, 29);
        assert.equal(state.captures.size, 0);
    }
});

test('blur, a hidden page, and unmount each stop pending repetition', () => {
    for (const reason of ['blur', 'hidden', 'unmount']) {
        const state = numberInput(28);
        state.startHold(1, state.pointer());
        if (reason === 'blur') state.listeners.get('blur')!();
        if (reason === 'hidden') { state.document.hidden = true; state.listeners.get('visibilitychange')!(); }
        if (reason === 'unmount') state.unmount();
        state.advance(2000);
        assert.equal(state.model.value, 29, reason);
        assert.equal(state.timers.size, 0, reason);
    }
});

test('another pointer and right click cannot start or stop a hold', () => {
    const state = numberInput(28);
    state.startHold(1, state.pointer({ button: 2 }));
    assert.equal(state.model.value, 28);
    state.startHold(1, state.pointer({ isPrimary: false }));
    assert.equal(state.model.value, 28);
    state.startHold(1, state.pointer());
    state.releaseHold(state.pointer({ pointerId: 2 }));
    state.advance(400);
    assert.equal(state.model.value, 30);
    state.releaseHold(state.pointer());
});

test('keyboard and assistive activation still apply a single step', () => {
    const state = numberInput(28);
    state.activate(1, { detail: 0 });
    assert.equal(state.model.value, 29);
    state.activate(-1, { detail: 0 });
    assert.equal(state.model.value, 28);
    assert.equal(state.timers.size, 0);
});

test('whole-number answers reject letters, signs, exponents, and decimal separators', () => {
    const state = numberInput(28);

    for (const value of ['e', 'E', '+', '-', '.', ',', 'abc', '2e3', '28.5']) {
        let prevented = false;
        state.preventNonNumericInput({data: value, preventDefault() { prevented = true; }});
        assert.equal(prevented, true, value);
    }
    for (const value of ['0', '28', '', null]) {
        state.preventNonNumericInput({data: value, preventDefault() { assert.fail(`Rejected ${value}`); }});
    }
    assert.equal(state.model.value, 28);
});

test('decimal measurements accept numeric typing and paste while rejecting nonnumeric paste', () => {
    const state = numberInput(165, {step: 0.1});

    for (const paste of [false, true]) {
        for (const value of ['165', '165.5', '165,5', '165.', '.5', '']) {
            const event = {data: value, preventDefault() { assert.fail(`Rejected ${value}`); }};
            state.preventNonNumericInput(paste ? {...event, clipboardData: {getData: () => value}} : event);
        }
        for (const value of ['165 lb', 'abc', '1e3', '-165', '+165', '165.5.2']) {
            let prevented = false;
            const event = {data: value, preventDefault() { prevented = true; }};
            state.preventNonNumericInput(paste ? {...event, clipboardData: {getData: () => value}} : event);
            assert.equal(prevented, true, value);
        }
    }
    assert.equal(state.model.value, 165);
});
