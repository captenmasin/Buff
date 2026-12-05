import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');
const light = css.match(/:root \{([^]*?)\n\}/)![1];
const dark = css.match(/\.dark \{([^]*?)\n\}/)![1];

for (const [name, source, expected] of [
    ['light', light, {protein: '#008cda', carbs: '#dc6509', fat: '#8854d0', success: '#00a16b', 'success-soft': '#e0f8ed'}],
    ['dark', dark, {protein: '#42bfff', carbs: '#ffa23b', fat: '#b794f4', success: '#35e59c', 'success-soft': '#153c2a'}],
] as const) {
    test(`uses the selected bright palette and tinted calorie track in ${name} mode`, () => {
        const tokens = Object.fromEntries([...source.matchAll(/--([a-z-]+):\s*(#[a-f0-9]+);/g)].map(match => [match[1], match[2]]));

        for (const [token, value] of Object.entries(expected)) {
            assert.equal(tokens[token], value, token);
        }
    });
}

test('shares the carbs colour between the macro icon and progress bar', () => {
    const source = readFileSync(new URL('../resources/js/Pages/Today.vue', import.meta.url), 'utf8');
    const carbs = source.match(/\{key: 'carbs_g',[^]*?\}/)![0];

    assert.match(carbs, /iconColor: 'text-carbs'/);
    assert.match(carbs, /color: 'bg-carbs'/);
});
