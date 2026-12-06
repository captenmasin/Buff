import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {stripTypeScriptTypes} from 'node:module';
import {computed, createSSRApp, h} from 'vue';
import {renderToString} from 'vue/server-renderer';

const source = readFileSync(new URL('../resources/js/Components/Add/FoodLoggingBar.vue', import.meta.url), 'utf8');
const template = source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'));

async function renderBar(overrides = {}) {
    const bar = {
        template,
        components: {
            Link: {props: ['href'], template: '<a :href="href"><slot /></a>'},
            Button: {props: ['as', 'href', 'disabled'], template: '<component :is="as || \'button\'" :href="href" :disabled="disabled"><slot /></component>'},
            Search: {template: '<svg />'}, Camera: {template: '<svg />'}, ScanBarcode: {template: '<svg />'},
        },
        setup: () => ({searchButton: false, scanning: false, tools: true, Link: 'a', emit: () => {}, ...overrides}),
    };

    return renderToString(createSSRApp({render: () => h(bar, null, {
        default: () => h('form', {role: 'search'}, [h('input', {'aria-label': 'Search food and drinks'})]),
    })}));
}

test('keeps Today search photo and barcode destinations individually accessible', async () => {
    const html = await renderBar({searchButton: true});
    assert.doesNotMatch(html, /href=/);
    assert.match(html, /Search food and drinks/);
    assert.doesNotMatch(html, /href="[^"]*mode=photo/);
    assert.doesNotMatch(html, /href="[^"]*scan=1/);
    assert.match(html, /<button[^>]*aria-label="Scan barcode"/);
    assert.match(html, /aria-label="Log food from a photo"/);
    assert.match(html, /aria-label="Scan barcode"/);
    assert.match(html, /<button[^>]*class="[^"]*\bbg-muted\b/);
    assert.match(html, /<button[^>]*class="[^"]*\bbg-muted\b[^"]*"[^>]*aria-label="Log food from a photo"/);
    assert.match(html, /<button[^>]*class="[^"]*\bbg-muted\b[^"]*"[^>]*aria-label="Scan barcode"/);
    assert.doesNotMatch(html, /<input/);
});

test('renders the real search form and blocks duplicate scanner starts while opening', async () => {
    const html = await renderBar({scanning: true});
    assert.match(html, /<form role="search">/);
    assert.match(html, /<input aria-label="Search food and drinks">/);
    const scanner = html.match(/<button[^>]*aria-label="Scan barcode"[^>]*>/)?.[0];
    assert.ok(scanner);
    assert.match(scanner, /disabled/);
    assert.match(scanner, /aria-busy="true"/);
    assert.doesNotMatch(scanner, /href=/);
});

test('gives the search form its own full-width row above labelled photo and barcode buttons', async () => {
    const html = await renderBar();
    const formEnd = html.indexOf('</form>');

    assert.match(html, /^<div class="grid grid-cols-2 gap-3"/);
    assert.match(html.slice(0, formEnd), /class="col-span-2 flex min-h-14 min-w-0/);
    assert.doesNotMatch(html.slice(0, formEnd), /aria-label="Log food from a photo"|aria-label="Scan barcode"/);
    assert.match(html.slice(formEnd), /aria-label="Log food from a photo"[^]*?<span>Take a photo<\/span>/);
    assert.match(html.slice(formEnd), /aria-label="Scan barcode"[^]*?<span>Scan barcode<\/span>/);
});

test('shows only the search input when the chooser provides separate entry methods', async () => {
    const html = await renderBar({tools: false});
    assert.match(html, /<input aria-label="Search food and drinks">/);
    assert.doesNotMatch(html, /aria-label="Scan barcode"|aria-label="Log food from a photo"/);
});

test('focuses linked food search without opening the keyboard for barcode scanning', async () => {
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declaration = shell.match(/async function openAddFromUrl\([^]*?\n\}/)![0];
    for (const [url, expected] of [['/?add=food&focus=search', true], ['/?add=food', false], ['/?add=food&focus=search&scan=1', false]] as const) {
        const focus = {value: false};
        const open = new Function('addSearchAutoFocus', 'window', 'router', 'openAddDrawer', 'nextTick', 'openAddMode', `${stripTypeScriptTypes(declaration)}; return openAddFromUrl;`)(
            focus, {location: {origin: 'https://buff.test'}}, {replace: async () => {}}, () => {}, async () => {}, () => {},
        );

        await open(url);

        assert.equal(focus.value, expected);
    }
});
