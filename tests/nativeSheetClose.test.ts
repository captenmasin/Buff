import assert from 'node:assert/strict';
import test from 'node:test';
import {installNativeSheetClose, nativeSheetCloseState} from '../resources/js/nativeSheetClose.ts';

function harness(context: test.TestContext) {
    let clicks = 0;
    let observe = () => {};
    const button = {
        disabled: false,
        inert: false,
        closest(selector: string) { return selector === '[inert]' ? (this.inert ? {} : null) : sheet; },
        getAttribute: () => 'Close add food',
        click: () => { clicks++; },
    };
    const sheet = {id: 'dialog-id', dataset: {appSheet: 'add-drawer-title'}, matches: (_selector: string) => true, querySelectorAll: (_selector: string) => [button]};
    const sheets: unknown[] = [sheet];
    const card = {present: false, top: 0, bottom: 800, left: 0, right: 400, animating: false,
        windowTop: false,
        toggleAttribute: (_name: string, enabled: boolean) => { card.windowTop = enabled; },
        getBoundingClientRect: () => ({top: card.top, bottom: card.bottom, left: card.left, right: card.right}),
        getAnimations: () => card.animating ? [{playState: 'running'}] : [],
    };
    const frames: FrameRequestCallback[] = [];
    const covers: Record<string, number>[] = [];
    const dataset: Record<string, string> = {nativePlatform: 'ios', nativeView: '3'};
    const document = Object.assign(new EventTarget(), {
        body: {}, documentElement: {dataset, hasAttribute: (name: string) => name === 'data-native-navigation'},
        querySelector: (selector: string) => selector.includes('sheet-content') ? (card.present ? card : null) : true,
        querySelectorAll: (selector: string) => selector.includes('data-state') ? sheets : card.present ? [card] : [],
    });
    const window = Object.assign(new EventTarget(), {
        webkit: {messageHandlers: {buffNavigationCard: {postMessage: (frame: Record<string, number>) => { covers.push(frame); }}}},
        requestAnimationFrame: (callback: FrameRequestCallback) => { frames.push(callback); return frames.length; },
        cancelAnimationFrame: () => { frames.length = 0; },
    });
    for (const [key, value] of Object.entries({document, window, MutationObserver: class {
        constructor(callback: () => void) { observe = callback; }
        observe() {}
    }})) {
        const previous = Object.getOwnPropertyDescriptor(globalThis, key);
        Object.defineProperty(globalThis, key, {value, configurable: true});
        context.after(() => {
            if (previous) Object.defineProperty(globalThis, key, previous);
            else Reflect.deleteProperty(globalThis, key);
        });
    }
    return {button, sheet, sheets, card, frames, covers, dataset, document, window, clicks: () => clicks, observe: () => observe(),
        close: (sheet = 'add-drawer-title', viewId = 3) => document.dispatchEvent(new CustomEvent('native-event', {
            detail: {event: 'App\\Events\\CloseSheet', payload: {sheet, viewId}},
        })),
    };
}

test('keeps close controls inside the expanded phone sheet while saving', async context => {
    const state = harness(context);
    const calls: Record<string, unknown>[] = [];
    installNativeSheetClose(async (method, parameters) => {
        assert.equal(method, 'BuffNavigation.SetSheetClose');
        calls.push(parameters!);
        return {visible: parameters!.visible};
    });
    await new Promise(setImmediate);
    assert.deepEqual(calls[0], {visible: false});
    assert.equal(state.dataset.nativeSheetClose, undefined);

    state.close('previous-sheet');
    state.close('add-drawer-title', 2);
    assert.equal(state.clicks(), 0);
    state.close();
    assert.equal(state.clicks(), 0);

    state.document.documentElement.hasAttribute = () => true;
    state.observe();
    await new Promise(setImmediate);
    assert.equal(calls.at(-1)!.visible, false);

    state.button.disabled = true;
    state.observe();
    await new Promise(setImmediate);
    assert.equal(calls.at(-1)!.visible, false);
    state.close();
    assert.equal(state.clicks(), 0);

    state.sheets.push({matches: () => false});
    state.observe();
    await new Promise(setImmediate);
    assert.deepEqual(calls.at(-1), {visible: false});
    assert.equal(state.dataset.nativeSheetClose, undefined);
    state.close();
    assert.equal(state.clicks(), 0);
});

test('uses the app close button on closed Duo and tracks card coverage over its rail', context => {
    const state = harness(context);
    Object.assign(state.card, {present: true, top: 8});

    for (const layout of ['right-rail-navigation', 'expanded-phone-layout', 'native-tabs']) {
        state.document.querySelector = (selector: string) => selector.includes('sheet-content') ? state.card
            : selector.split(', ').includes(`.${layout}`);
        const close = nativeSheetCloseState(state.document as unknown as Document);

        assert.equal(close.visible, false);
        assert.equal('cardTop' in close ? close.cardTop : undefined, 8);
        assert.equal('cardLeft' in close ? close.cardLeft : undefined, 0);
        assert.equal('cardRight' in close ? close.cardRight : undefined, 400);
    }
});

test('adapts the card corner only while it reaches the window top', async context => {
    const state = harness(context);
    Object.assign(state.card, {present: true, top: 8});
    installNativeSheetClose(async () => ({visible: false}));
    await new Promise(setImmediate);
    assert.equal(state.card.windowTop, true);

    state.card.top = 80;
    state.observe();
    await new Promise(setImmediate);
    assert.equal(state.card.windowTop, false);
});

for (const slot of ['dialog-content', 'alert-dialog-content']) {
    test(`leaves the topmost ${slot} close and cancel controls inside the card`, async context => {
        const state = harness(context);
        state.sheet.matches = selector => selector.includes(`[data-slot="${slot}"]`);
        state.sheet.querySelectorAll = selector => selector.includes(slot === 'alert-dialog-content' ? '[data-dialog-cancel]' : '[data-sheet-close]') ? [state.button] : [];
        if (slot === 'dialog-content') Object.assign(state.sheet, {dataset: {}});
        const identity = slot === 'dialog-content' ? 'dialog-id' : 'add-drawer-title';
        const originalQuery = state.document.querySelectorAll;
        state.document.querySelectorAll = selector => selector.includes('data-state') ? originalQuery(selector) : [state.card, {
            getBoundingClientRect: () => ({top: 8, bottom: 712, left: 8, right: 392}),
            getAnimations: () => [],
        }];
        const calls: Record<string, unknown>[] = [];
        installNativeSheetClose(async (_method, parameters) => {
            calls.push(parameters!);
            return {visible: parameters!.visible};
        });
        await new Promise(setImmediate);

        assert.equal(calls.at(-1)!.visible, false);
        assert.equal(state.covers.at(-1)!.cardTop, 8);
        assert.equal(state.covers.at(-1)!.cardBottom, 712);
        state.close('underlying-dialog');
        assert.equal(state.clicks(), 0);
        state.close(identity);
        assert.equal(state.clicks(), 0);

        state.button.disabled = true;
        state.observe();
        await new Promise(setImmediate);
        assert.equal(calls.at(-1)!.visible, false);
        state.close(identity);
        assert.equal(state.clicks(), 0);
    });
}

test('covers the rail at the actual card edge through entry, exit, and removal', async context => {
    const state = harness(context);
    Object.assign(state.card, {present: true, top: 678, animating: true});
    const calls: Record<string, unknown>[] = [];
    installNativeSheetClose(async (_method, parameters) => {
        calls.push(parameters!);
        return {visible: parameters!.visible};
    });
    await new Promise(setImmediate);
    assert.equal(state.covers.at(-1)!.cardTop, 678);
    assert.equal(state.covers.at(-1)!.cardBottom, 800);

    state.card.top = 240;
    state.frames.shift()!(0);
    await new Promise(setImmediate);
    assert.equal(state.covers.at(-1)!.cardTop, 240);
    assert.equal(calls.length, 1);

    state.card.bottom = 560;
    state.observe();
    await new Promise(setImmediate);
    assert.equal(state.covers.at(-1)!.cardBottom, 560);

    state.sheets.length = 0;
    state.card.top = 400;
    state.frames.shift()!(0);
    await new Promise(setImmediate);
    assert.deepEqual(state.covers.at(-1), {cardTop: 400, cardBottom: 560, cardLeft: 0, cardRight: 400});

    state.card.present = false;
    state.observe();
    await new Promise(setImmediate);
    assert.deepEqual(state.covers.at(-1), {});
    state.window.dispatchEvent(new Event('pagehide'));
    assert.equal(state.frames.length, 0);
});

test('updates card coverage immediately while a close-button bridge request is pending', async context => {
    const state = harness(context);
    Object.assign(state.card, {present: true, top: 678, animating: true});
    let release!: (value: unknown) => void;
    installNativeSheetClose(() => new Promise(resolve => { release = resolve; }));

    state.card.top = 240;
    state.frames.shift()!(0);
    assert.equal(state.covers.at(-1)!.cardTop, 240);

    state.card.present = false;
    state.sheets.length = 0;
    state.observe();
    assert.deepEqual(state.covers.at(-1), {});
    release({visible: false});
    await new Promise(setImmediate);
    state.window.dispatchEvent(new Event('pagehide'));
});

test('keeps the web close available when native glass is unsupported or fails', async context => {
    const state = harness(context);
    for (const call of [async () => ({visible: false}), async () => { throw new Error('Unavailable'); }]) {
        installNativeSheetClose(call);
        await new Promise(setImmediate);
        assert.equal(state.dataset.nativeSheetClose, undefined);
    }
    state.button.inert = true;
    assert.deepEqual(nativeSheetCloseState(state.document as unknown as Document), {visible: false});
});

test('keeps native close disabled if the sheet closes during the bridge request', async context => {
    const state = harness(context);
    const calls: unknown[] = [];
    let release!: (value: unknown) => void;
    installNativeSheetClose(async (_method, parameters) => {
        calls.push(parameters);
        return calls.length === 1 ? new Promise(resolve => { release = resolve; }) : {visible: false};
    });
    state.sheets.length = 0;
    state.observe();
    release({visible: true});
    await new Promise(setImmediate);

    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], {visible: false});
    assert.equal(state.dataset.nativeSheetClose, undefined);
});

test('keeps the in-card close visible when the card moves during a native request', async context => {
    const state = harness(context);
    Object.assign(state.card, {present: true, top: 678});
    let release!: (value: unknown) => void;
    installNativeSheetClose(() => new Promise(resolve => { release = resolve; }));
    state.card.top = 240;
    release({visible: true});
    await new Promise(setImmediate);

    assert.equal(state.dataset.nativeSheetClose, undefined);
});
