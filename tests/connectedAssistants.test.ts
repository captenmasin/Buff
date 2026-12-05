import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';

const source = readFileSync(new URL('../resources/js/Pages/Settings/ConnectedAssistants.vue', import.meta.url), 'utf8');

function clipboardActions(navigator: {clipboard?: {writeText: (text: string) => Promise<void>}}) {
    const copyStatus = {value: null as string | null};
    const notifications: string[] = [];
    const script = source.slice(source.indexOf('async function copyMcpEndpoint'), source.indexOf('async function openAssistantSetup'));
    const actions = new Function('props', 'navigator', 'window', 'CustomEvent', 'copyStatus', `
        ${stripTypeScriptTypes(script)}
        return {copyMcpEndpoint};
    `)({mcpEndpoint: 'https://api.example.test/mcp/buff'}, navigator, {
        dispatchEvent: (event: CustomEvent<string>) => notifications.push(event.detail),
    }, CustomEvent, copyStatus);

    return {...actions, copyStatus, notifications};
}

test('copying the MCP address shows a toast and clears a previous clipboard error', async () => {
    const copied: string[] = [];
    const actions = clipboardActions({clipboard: {writeText: async (text) => { copied.push(text); }}});
    actions.copyStatus.value = 'Previous failure';

    await actions.copyMcpEndpoint();

    assert.deepEqual(copied, ['https://api.example.test/mcp/buff']);
    assert.equal(actions.copyStatus.value, null);
    assert.deepEqual(actions.notifications, ['MCP address copied.']);
});

test('a denied clipboard write shows a manual-copy error without claiming success', async () => {
    const actions = clipboardActions({clipboard: {writeText: async () => { throw new Error('Clipboard denied'); }}});

    await actions.copyMcpEndpoint();

    assert.match(actions.copyStatus.value, /copy it manually/);
    assert.deepEqual(actions.notifications, []);
});

test('a missing clipboard API shows manual-copy guidance', async () => {
    const actions = clipboardActions({});

    await actions.copyMcpEndpoint();

    assert.match(actions.copyStatus.value, /copy it manually/);
    assert.deepEqual(actions.notifications, []);
});

test('copying can be retried after clipboard access fails', async () => {
    let denied = true;
    const actions = clipboardActions({clipboard: {writeText: async () => {
        if (denied) throw new Error('Clipboard denied');
    }}});
    await actions.copyMcpEndpoint();
    denied = false;

    await actions.copyMcpEndpoint();

    assert.equal(actions.copyStatus.value, null);
    assert.deepEqual(actions.notifications, ['MCP address copied.']);
});
