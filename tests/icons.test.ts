import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import test from 'node:test';
import {PhCamera, PhHouse, PhSpinnerGap} from '@phosphor-icons/vue';
import * as phosphor from '@phosphor-icons/vue';
import {createSSRApp, h, type Component} from 'vue';
import {renderToString} from 'vue/server-renderer';

const source = readFileSync(new URL('../resources/js/app.ts', import.meta.url), 'utf8');
const initialization = source.match(/createApp\(\{ render: \(\) => h\(App, props\) \}\)[^]*?\.mount\(el\);/)?.[0];
assert.ok(initialization);

function appWithIcon(icon: Component, attributes: Record<string, unknown> = {}) {
    return new Function('createApp', 'h', 'App', 'props', 'plugin', 'el', `return ${initialization}`)(
        (options: Component) => {
            const app = createSSRApp(options);
            return Object.assign(app, {mount: () => app});
        },
        h,
        {render: () => h('button', {'aria-label': 'Open camera'}, [h(icon, {'aria-hidden': 'true', ...attributes})])},
        {},
        {install() {}},
        null,
    );
}

test('renders duotone icons at 24 pixels through the real application defaults', async () => {
    for (const icon of [PhHouse, PhCamera]) {
        const html = await renderToString(appWithIcon(icon));

        assert.match(html, /width="24" height="24" fill="currentColor"/);
        assert.match(html, /opacity="0.2"/);
        assert.match(html, /aria-hidden="true"/);
        assert.match(html, /<button aria-label="Open camera">/);
    }
});

test('preserves explicit icon sizing and spinner animation with the app defaults', async () => {
    const html = await renderToString(appWithIcon(PhSpinnerGap, {size: 18, class: 'animate-spin'}));

    assert.match(html, /width="18" height="18"/);
    assert.match(html, /class="animate-spin"/);
    assert.match(html, /aria-hidden="true"/);
});

test('back icons consistently use regular Phosphor chevrons', () => {
    const directory = new URL('../resources/js/', import.meta.url);

    for (const path of readdirSync(directory, {recursive: true}).filter(path => path.endsWith('.vue'))) {
        const component = readFileSync(new URL(path, directory), 'utf8');
        assert.doesNotMatch(component, /\bPhArrowLeft\b/, `${path}: back icons must use PhCaretLeft`);
        const alias = component.match(/\bPhCaretLeft\s+as\s+(\w+)/)?.[1];
        if (!alias) continue;

        for (const [tag] of component.matchAll(new RegExp(`<${alias}\\b[^]*?/>`, 'g'))) {
            assert.match(tag, /\bweight="regular"/, `${path}: back chevrons must explicitly use regular weight`);
        }
    }
});

test('open action glyphs render without shaded backgrounds throughout the interface', async () => {
    const openIcons = new Set([
        'PhPlus', 'PhMinus', 'PhX', 'PhCheck', 'PhCaretLeft', 'PhCaretRight', 'PhCaretDown', 'PhCaretUp',
        'PhArrowLeft', 'PhArrowRight', 'PhArrowSquareOut', 'PhTrendUp', 'PhTrendDown', 'PhArrowsClockwise',
        'PhArrowClockwise', 'PhRepeat', 'PhSpinnerGap', 'PhScan', 'PhDotsThreeVertical', 'PhWifiSlash',
    ]);
    const directory = new URL('../resources/js/', import.meta.url);
    let rendered = 0;

    for (const path of readdirSync(directory, {recursive: true}).filter(path => path.endsWith('.vue'))) {
        const component = readFileSync(new URL(path, directory), 'utf8');
        const imports = component.match(/import\s*\{([^}]+)\}\s*from\s*'@phosphor-icons\/vue'/)?.[1];
        if (!imports) continue;

        for (const entry of imports.split(',')) {
            const [name, alias = name] = entry.trim().split(' as ');
            if (!openIcons.has(name)) continue;

            const usages = [...component.matchAll(new RegExp(`<${alias}\\b[^]*?/>`, 'g'))];
            for (const match of component.matchAll(/<component\b[^]*?\/>/g)) {
                if (new RegExp(`:is="[^"]*\\b${alias}\\b`).test(match[0])) usages.push(match);
            }

            for (const [tag] of usages) {
                const weight = tag.match(/\bweight="([^"]+)"/)?.[1];
                const html = await renderToString(appWithIcon(phosphor[name as keyof typeof phosphor] as Component, {weight}));

                assert.doesNotMatch(html, /opacity="0.2"/, `${path}: ${alias} must stay an open glyph`);
                rendered++;
            }
        }
    }

    assert.ok(rendered > 0);
});
