import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { ref } from 'vue';

test('submitting a numeric answer dismisses the keyboard before advancing', () => {
    const source = readFileSync(new URL('../resources/js/Components/OnboardingFlow.vue', import.meta.url), 'utf8');
    const declaration = source.match(/function next\(\): void \{[^]*?\n\}/)![0];
    const events: string[] = [];
    class Input { blur() { events.push('blur'); } }
    const next = new Function('document', 'HTMLElement', 'emit', `${stripTypeScriptTypes(declaration)}; return next;`)(
        {activeElement: new Input()}, Input, () => events.push('next'),
    );

    next();

    assert.deepEqual(events, ['blur', 'next']);
});

test('onboarding toasts clear the measured footer, track its resizing, and release the offset on leaving', () => {
    const source = readFileSync(new URL('../resources/js/Components/OnboardingFlow.vue', import.meta.url), 'utf8');
    const script = source.match(/<script setup lang="ts">([^]*?)<\/script>/)![1].replace(/^import .*;$/gm, '');
    let mount!: () => void, unmount!: () => void, resize!: () => void;
    let observed: unknown, disconnected = false, height = 90.25;
    const properties: Record<string, string> = {};
    const footer = new Function('ref', 'onMounted', 'onUnmounted', 'watch', 'defineProps', 'defineEmits', 'document', 'ResizeObserver', 'window', `
        ${stripTypeScriptTypes(script)}
        return footer;
    `)(ref, callback => mount = callback, callback => unmount = callback, () => {}, () => ({}), () => () => {}, {
        documentElement: { style: {
            setProperty: (key: string, value: string) => properties[key] = value,
            removeProperty: (key: string) => delete properties[key],
        } },
    }, class {
        constructor(callback: () => void) { resize = callback; }
        observe(element: unknown) { observed = element; }
        disconnect() { disconnected = true; }
    }, { innerHeight: 1180, addEventListener() {}, removeEventListener() {} });
    footer.value = { getBoundingClientRect: () => ({ height }) };

    mount();
    assert.equal(properties['--toast-actions-offset'], '91px');
    assert.equal(observed, footer.value);
    height = 128;
    resize();
    assert.equal(properties['--toast-actions-offset'], '128px');
    unmount();
    assert.equal(disconnected, true);
    assert.equal(properties['--toast-actions-offset'], undefined);
});

test('onboarding keeps actions and toasts above the keyboard without a negative inset after rotation', () => {
    const source = readFileSync(new URL('../resources/js/Components/OnboardingFlow.vue', import.meta.url), 'utf8');
    const declaration = source.match(/function updateKeyboardInset\(\): void \{[^]*?\n\}/)![0];
    const keyboardInset = ref(0);
    const window = { innerHeight: 1180, visualViewport: { height: 854, offsetTop: 0 } as { height: number; offsetTop: number } | undefined };
    const toastInsets: number[] = [];
    const update = new Function('window', 'keyboardInset', 'updateToastOffset', `${stripTypeScriptTypes(declaration)}; return updateKeyboardInset;`)(window, keyboardInset, () => toastInsets.push(keyboardInset.value));

    update();
    assert.equal(keyboardInset.value, 326);
    window.visualViewport!.offsetTop = 30;
    update();
    assert.equal(keyboardInset.value, 296);
    window.innerHeight = 820;
    update();
    assert.equal(keyboardInset.value, 0);
    window.visualViewport = undefined;
    update();
    assert.equal(keyboardInset.value, 0);
    assert.deepEqual(toastInsets, [326, 296, 0, 0]);
});
