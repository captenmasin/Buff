import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {computed, createSSRApp} from 'vue';
import {parse} from 'vue/compiler-sfc';
import {renderToString} from 'vue/server-renderer';
import {calorieRemainingAriaLabel} from '../resources/js/calorieRing.ts';

test('renders compact calorie progress with an accessible label and clamps the ring', async () => {
    const source = readFileSync(new URL('../resources/js/Components/HeaderCalorieProgress.vue', import.meta.url), 'utf8');
    const {descriptor} = parse(source);
    const declarations = descriptor.scriptSetup!.content.slice(descriptor.scriptSetup!.content.indexOf('const progress ='));

    for (const [consumed, goal, fraction, label] of [
        [0, 2000, 0, '0 of 2000 calories, 2000 remaining'],
        [500, 2000, 0.25, '500 of 2000 calories, 1500 remaining'],
        [2500, 2000, 1, '2500 of 2000 calories, 500 over'],
    ] as const) {
        const props = {consumed, goal};
        const state = new Function('computed', 'props', 'calorieRemainingAriaLabel', `${declarations}; return {progress, label};`)(computed, props, calorieRemainingAriaLabel);
        const html = await renderToString(createSSRApp({template: descriptor.template!.content, setup: () => ({...props, ...state})}));

        assert.match(html, new RegExp(`<progress[^>]*value="${fraction}"[^>]*max="1"`));
        assert.ok(html.includes(`aria-valuetext="${label}"`));
        assert.ok(html.includes(`stroke-dashoffset="${1 - fraction}"`));
        assert.match(html, /aria-hidden="true"/);
    }

    const props = {consumed: 500, goal: 0};
    const state = new Function('computed', 'props', 'calorieRemainingAriaLabel', `${declarations}; return {progress, label};`)(computed, props, calorieRemainingAriaLabel);
    const html = await renderToString(createSSRApp({template: descriptor.template!.content, setup: () => ({...props, ...state})}));
    assert.doesNotMatch(html, /<progress|<svg/);
});
