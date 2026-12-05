import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { ref } from 'vue';

test('onboarding toasts clear the measured footer, track its resizing, and release the offset on leaving', () => {
    const source = readFileSync(new URL('../resources/js/Components/OnboardingFlow.vue', import.meta.url), 'utf8');
    const script = source.match(/<script setup lang="ts">([^]*?)<\/script>/)![1].replace(/^import .*;$/gm, '');
    let mount!: () => void, unmount!: () => void, resize!: () => void;
    let observed: unknown, disconnected = false, height = 90.25;
    const properties: Record<string, string> = {};
    const footer = new Function('ref', 'onMounted', 'onUnmounted', 'watch', 'defineProps', 'defineEmits', 'document', 'ResizeObserver', `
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
    });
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
