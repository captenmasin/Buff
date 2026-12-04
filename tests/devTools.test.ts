import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {compile, createSSRApp, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {parse} from 'vue/compiler-sfc';

const source = readFileSync(new URL('../resources/js/Pages/Dev.vue', import.meta.url), 'utf8');
const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');

test('renders the developer link beside Settings only when enabled', async () => {
    const header = shell.match(/<div class="ml-auto flex items-center gap-1">[^]*?<\/div>/)?.[0];
    assert.ok(header);

    for (const url of [null, '/dev']) {
        const html = await renderToString(createSSRApp({
            components: {
                Link: {props: ['href'], template: '<a :href="href"><slot /></a>'},
                Flask: {template: '<svg />'},
                Settings: {template: '<svg />'},
            },
            setup: () => ({page: {props: {buff: {dev_url: url}}}}),
            render: compile(header),
        }));

        assert.equal(html.includes('aria-label="Developer tools"'), url !== null);
        assert.match(html, /aria-label="Settings"/);
        if (url) assert.match(html, /href="\/dev"/);
    }
});

test('previews each status with editable text and a fallback for an empty message', () => {
    const declaration = source.match(/function showToast\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const calls: unknown[] = [];
    const message = ref(' Meal added. '), description = ref(' With lunch. ');
    const toast = Object.fromEntries(['success', 'error', 'warning', 'info', 'loading'].map(status => [status, (...args: unknown[]) => calls.push([status, ...args])]));
    const show = new Function('toast', 'message', 'description', `${stripTypeScriptTypes(declaration)}; return showToast;`)(toast, message, description);

    for (const status of ['success', 'error', 'warning', 'info', 'loading']) show(status);

    assert.deepEqual(calls, ['success', 'error', 'warning', 'info', 'loading'].map(status => [status, 'Meal added.', {description: 'With lunch.'}]));
    message.value = ' ';
    description.value = '';
    show('success');
    assert.deepEqual(calls.at(-1), ['success', 'Test notification', {description: undefined}]);
});

for (const shouldFail of [false, true]) {
    test(`simulates a loading toast that ${shouldFail ? 'fails without an unhandled rejection' : 'succeeds'}`, async () => {
        const declaration = source.match(/async function showPromise\([^]*?\n\}/)?.[0];
        assert.ok(declaration);
        let finish: () => void = () => assert.fail('The simulated request must schedule completion');
        const messages: unknown[] = [];
        const show = new Function('toast', 'window', `${stripTypeScriptTypes(declaration)}; return showPromise;`)(
            {promise: (promise: Promise<void>, options: unknown) => { messages.push(options); return promise; }},
            {setTimeout: (callback: () => void, delay: number) => { assert.equal(delay, 1500); finish = callback; }},
        );

        const result = show(shouldFail);
        finish();
        await result;

        assert.deepEqual(messages, [{loading: 'Saving test meal…', success: 'Test meal saved.', error: 'Could not save test meal.'}]);
    });
}

test('renders labelled inputs and all toast test controls', async () => {
    const template = parse(source).descriptor.template!.content;
    const html = await renderToString(createSSRApp({
        components: {
            Head: {template: '<span />'},
            PageHeader: {template: '<h1><slot /></h1>'},
            Input: {template: '<input />'},
            Button: {template: '<button><slot /></button>'},
        },
        setup: () => ({message: '', description: '', statuses: ['success', 'error', 'warning', 'info', 'loading'], showToast() {}, showPromise() {}, toast: {}}),
        render: compile(template),
    }));

    assert.match(html, /<label for="toast-message"/);
    assert.match(html, /<input[^>]*id="toast-message"/);
    assert.match(html, /<label for="toast-description"/);
    assert.match(html, /<input[^>]*id="toast-description"/);
    const buttons = [...html.matchAll(/<button\b[^>]*>([^]*?)<\/button>/g)].map(match => match[1].replace(/<!--[^]*?-->/g, '').trim());
    for (const label of ['success', 'error', 'warning', 'info', 'loading', 'Loading → success', 'Loading → error', 'Long message', 'Undo action', 'Repeated message', 'Dismiss all']) {
        assert.ok(buttons.includes(label), label);
    }
});
