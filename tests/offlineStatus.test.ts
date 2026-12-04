import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {createSSRApp, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';

const source = readFileSync(new URL('../resources/js/Components/OfflineStatus.vue', import.meta.url), 'utf8');

function declaration(name: string): string {
    const match = source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
    assert.ok(match, name);
    return stripTypeScriptTypes(match);
}

test('shows an accessible offline icon that opens a dialog instead of a banner', async () => {
    for (const online of [true, false]) {
        const html = await renderToString(createSSRApp({
            template: source.split('<template>')[1].split('</template>')[0],
            components: {
                Dialog: {template: '<div><slot /></div>'},
                DialogTrigger: {template: '<div><slot /></div>'},
                DialogContent: {template: '<div><slot /></div>'},
                DialogTitle: {template: '<h2><slot /></h2>'},
                DialogDescription: {template: '<p><slot /></p>'},
                WifiOff: {template: '<svg />'},
            },
            setup: () => ({online, open: false, dialogId: 'offline-dialog'}),
        }));
        assert.equal(html.includes('aria-label="No internet connection"'), !online);
        assert.doesNotMatch(html, /role="(?:alert|status)"|offline-banner/);
    }
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    assert.match(shell, /<header\b[^]*?<OfflineStatus\s*\/>[^]*?aria-label="Settings"[^]*?<\/header>/);
});

test('closes the connection dialog on reconnect so it stays closed on the next disconnect', () => {
    const online = ref(false), open = ref(true);
    const setOnline = new Function('online', 'open', `${declaration('setOnline')}; return setOnline;`)(online, open);

    setOnline(true);
    assert.equal(online.value, true);
    assert.equal(open.value, false);
    setOnline(false);
    assert.equal(online.value, false);
    assert.equal(open.value, false);
});

test('Android Back dismisses the connection dialog only when it is the top dialog', () => {
    const open = ref(true);
    let topId = 'another-dialog';
    const document = {querySelectorAll: () => ({length: 1, item: () => ({id: topId})})};
    const back = new Function('open', 'document', 'dialogId', `${declaration('handleNativeAndroidBack')}; return handleNativeAndroidBack;`)(open, document, 'offline-dialog');
    const ignored = new Event('buff:android-back', {cancelable: true});
    back(ignored);
    assert.equal(open.value, true);
    assert.equal(ignored.defaultPrevented, false);

    topId = 'offline-dialog';
    const handled = new Event('buff:android-back', {cancelable: true});
    back(handled);
    assert.equal(open.value, false);
    assert.equal(handled.defaultPrevented, true);
});
