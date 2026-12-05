import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { ref } from 'vue';

const source = readFileSync(new URL('../resources/js/Components/OnboardingDisclosure.vue', import.meta.url), 'utf8');

function disclosure({ native = false, reduced = false } = {}) {
    const animations: Array<{ frames: Keyframe[]; cancelled: boolean; onfinish?: () => void; cancel: () => void }> = [];
    let cleanup = () => {};
    let visibleHeight: number | null = null;
    const details = {
        open: false,
        getBoundingClientRect: () => ({ height: visibleHeight ?? (details.open ? 160 : 57) }),
        animate(frames: Keyframe[]) {
            const animation = { frames, cancelled: false, cancel() { this.cancelled = true; } };
            animations.push(animation);
            return animation;
        },
    };
    const summary = { parentElement: details, getBoundingClientRect: () => ({ height: 56 }) };
    const script = source.match(/<script setup lang="ts">([^]*?)<\/script>/)![1].replace(/^import .*;$/gm, '');
    const toggle = new Function('ref', 'onBeforeUnmount', 'defineProps', 'CSS', 'window', 'document', 'getComputedStyle', `
        ${stripTypeScriptTypes(script)}
        return toggleFallback;
    `)(ref, callback => cleanup = callback, () => ({}), { supports: () => native }, { matchMedia: () => ({ matches: reduced }) }, { documentElement: { hasAttribute: () => false } }, () => ({ getPropertyValue: () => 'ease-out' }));
    return {
        details, animations, cleanup: () => cleanup(),
        click(detail = 1) { let prevented = false; toggle({ detail, currentTarget: summary, preventDefault() { prevented = true; } }); return prevented; },
        setVisibleHeight(height: number | null) { visibleHeight = height; },
    };
}

test('supported browsers keep native disclosure behavior', () => {
    const state = disclosure({ native: true });
    assert.equal(state.click(), false);
    assert.equal(state.animations.length, 0);
});

test('the Safari fallback can reverse a collapse without jumping or hiding the content', () => {
    const state = disclosure();
    state.click();
    state.animations[0].onfinish!();
    state.click();
    state.setVisibleHeight(100);
    state.click();
    assert.equal(state.animations[1].cancelled, true);
    assert.equal(state.details.open, true);
    assert.deepEqual(state.animations[2].frames[0], { height: '100px' });
    state.animations[2].onfinish!();
    assert.equal(state.details.open, true);
    state.setVisibleHeight(null);
    state.click();
    state.animations[3].onfinish!();
    assert.equal(state.details.open, false);
});

test('reduced motion and keyboard activation toggle instantly', () => {
    for (const state of [disclosure({ reduced: true }), disclosure()]) {
        state.click(0);
        assert.equal(state.details.open, true);
        state.click(0);
        assert.equal(state.details.open, false);
        assert.equal(state.animations.length, 0);
    }
});

test('leaving the page cancels an unfinished disclosure animation', () => {
    const state = disclosure();
    state.click();
    state.cleanup();
    assert.equal(state.animations[0].cancelled, true);
});
