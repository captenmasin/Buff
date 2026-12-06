import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {compile, createSSRApp} from 'vue';
import {renderToString} from 'vue/server-renderer';

const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');

test('keeps Settings without a developer tools button', async () => {
    const header = shell.match(/<div class="ml-auto flex items-center gap-1">[^]*?<\/div>/)?.[0];
    assert.ok(header);

    for (const url of [null, '/dev']) {
        const html = await renderToString(createSSRApp({
            components: {
                Link: {props: ['href'], template: '<a :href="href"><slot /></a>'},
                OfflineStatus: {template: '<span />'},
                HeaderCalorieProgress: {template: '<span />'},
                Settings: {template: '<svg />'},
            },
            setup: () => ({page: {props: {buff: {dev_url: url}}}, showsHeaderSettings: true, headerCalorieProgress: null}),
            render: compile(header),
        }));

        assert.equal(html.includes('aria-label="Developer tools"'), false);
        assert.match(html, /aria-label="Settings"/);
        assert.doesNotMatch(html, /href="\/dev"/);
    }
});
