import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {createSSRApp, ref} from 'vue';
import {DropdownMenuRoot as DropdownMenu, DropdownMenuTrigger} from 'reka-ui';
import {renderToString} from 'vue/server-renderer';
import {compileTemplate, parse} from 'vue/compiler-sfc';

const source = readFileSync(new URL('../resources/js/Components/SwipeActions.vue', import.meta.url), 'utf8');

function controls() {
    const declarations = source.slice(source.indexOf('const row'), source.indexOf('</script>'));
    let cleanup = () => {};
    const events: string[] = [];
    class Element {
        editable = false;
        closest() {return this.editable ? this : null;}
        focus() {events.push('focus');}
    }
    const state = new Function('ref', 'useId', 'onBeforeUnmount', 'Element', 'document', `${stripTypeScriptTypes(declarations)};
        return {row, actions, trigger, expanded, drawerOpen, menuOpen, openDrawer, setMenuOpen, runMenuAction, finishMenuClose, startPress, movePress, cancelPress, syncExpanded, preventPressClick, openContextMenu, handleContextKey, runSwipeAction, runDrawerAction, finishDrawerClose};
    `)(ref, () => 'actions-title', callback => {cleanup = callback;}, Element, {activeElement: null});
    state.row.value = {scrollLeft: 0, scrollTo() {events.push('close swipe');}};
    state.actions.value = {offsetWidth: 120, contains: () => false};
    state.trigger.value = new Element();
    const pointer = (overrides = {}) => ({isPrimary: true, button: 0, pointerId: 1, clientX: 10, clientY: 20, target: new Element(), ...overrides});
    return {...state, pointer, events, cleanup: () => cleanup()};
}

test('opens the action drawer after a hold and suppresses the release click', context => {
    context.mock.timers.enable({apis: ['setTimeout']});
    const state = controls();
    state.startPress(state.pointer());
    context.mock.timers.tick(499);
    assert.equal(state.drawerOpen.value, false);

    context.mock.timers.tick(1);
    assert.equal(state.drawerOpen.value, true);
    assert.deepEqual(state.events, ['close swipe']);
    const click = {detail: 1, preventDefault() {state.events.push('prevent');}, stopPropagation() {state.events.push('stop');}};
    state.preventPressClick(click);
    state.preventPressClick(click);
    assert.deepEqual(state.events, ['close swipe', 'prevent', 'stop']);

    state.drawerOpen.value = false;
    state.startPress(state.pointer());
    state.cancelPress();
    context.mock.timers.tick(500);
    state.preventPressClick(click);
    assert.equal(state.drawerOpen.value, false);
    assert.equal(state.events.length, 3);
});

for (const interruption of ['horizontal swipe', 'vertical scroll', 'release or cancel', 'scroll event', 'second pointer', 'unmount']) {
    test(`does not open a drawer after ${interruption}`, context => {
        context.mock.timers.enable({apis: ['setTimeout']});
        const state = controls();
        state.startPress(state.pointer());
        if (interruption === 'horizontal swipe') state.movePress(state.pointer({clientX: 30}));
        if (interruption === 'vertical scroll') state.movePress(state.pointer({clientY: 40}));
        if (interruption === 'release or cancel') state.cancelPress();
        if (interruption === 'scroll event') state.syncExpanded();
        if (interruption === 'second pointer') state.startPress(state.pointer({pointerId: 2, isPrimary: false}));
        if (interruption === 'unmount') state.cleanup();

        context.mock.timers.tick(1000);

        assert.equal(state.drawerOpen.value, false);
        assert.deepEqual(state.events, []);
    });
}

test('allows small finger movement but ignores right-button holds and editable fields', context => {
    context.mock.timers.enable({apis: ['setTimeout']});
    const state = controls();
    state.startPress(state.pointer());
    state.movePress(state.pointer({clientX: 13, clientY: 23}));
    context.mock.timers.tick(500);
    assert.equal(state.drawerOpen.value, true);

    state.drawerOpen.value = false;
    state.startPress(state.pointer({button: 2}));
    context.mock.timers.tick(500);
    const editable = state.pointer();
    editable.target.editable = true;
    state.startPress(editable);
    context.mock.timers.tick(500);
    assert.equal(state.drawerOpen.value, false);
});

test('opens the same drawer from the context menu or keyboard while preserving text editing', () => {
    const state = controls();
    const event = {target: state.pointer().target, preventDefault() {}, stopPropagation() {}};
    state.openContextMenu(event);
    assert.equal(state.drawerOpen.value, true);

    for (const key of [{key: 'ContextMenu'}, {key: 'F10', shiftKey: true}]) {
        state.drawerOpen.value = false;
        state.handleContextKey({...event, ...key});
        assert.equal(state.drawerOpen.value, true);
    }
    state.drawerOpen.value = false;
    state.handleContextKey({...event, key: 'Enter'});
    state.handleContextKey({...event, key: 'F10'});
    state.handleContextKey({...event, key: 'ContextMenu', repeat: true});
    event.target.editable = true;
    state.handleContextKey({...event, key: 'ContextMenu'});
    state.openContextMenu(event);
    assert.equal(state.drawerOpen.value, false);
    state.cleanup();
});

test('waits for drawer dismissal before running an action once and restores the row focus', () => {
    const state = controls();
    state.openDrawer();
    state.events.length = 0;
    state.runDrawerAction(() => state.events.push('edit'));
    assert.equal(state.drawerOpen.value, false);
    assert.deepEqual(state.events, []);

    const event = new Event('closeAutoFocus', {cancelable: true});
    state.finishDrawerClose(event);
    assert.equal(event.defaultPrevented, true);
    assert.deepEqual(state.events, ['focus', 'edit']);
    state.finishDrawerClose(event);
    assert.deepEqual(state.events, ['focus', 'edit', 'focus']);

    state.runSwipeAction(() => state.events.push('delete'));
    assert.equal(state.events.at(-1), 'delete');
});

test('compiles the shared drawer and all swipe action callers', () => {
    for (const filename of ['Components/SwipeActions.vue', 'Pages/Today.vue', 'Pages/Progress.vue']) {
        const contents = readFileSync(new URL(`../resources/js/${filename}`, import.meta.url), 'utf8');
        const {descriptor} = parse(contents);
        assert.deepEqual(compileTemplate({source: descriptor.template!.content, filename, id: filename}).errors, []);
    }
});


test('opens a dropdown from the desktop menu button without opening a drawer', async () => {
    const state = controls();
    const buttons = new Map<string, (event: object) => void>();
    const html = await renderToString(createSSRApp({
        template: parse(source).descriptor.template!.content,
        components: {
            Button: {
                template: '<button><slot /></button>',
                setup: (_props, {attrs}) => {buttons.set(String(attrs['aria-label']), attrs.onClick as (event: object) => void);},
            },
            DropdownMenu, DropdownMenuTrigger, DropdownMenuContent: {template: '<span />'},
            More: {template: '<svg />'},
            CloseButton: {template: '<button />'},
            AppSheet: {template: '<span />'},
        },
        setup: () => ({...state, label: 'Evening walk', titleId: 'walk-actions'}),
    }));
    const button = html.match(/<button[^>]*aria-label="Actions for Evening walk"[^>]*>/)?.[0];
    assert.ok(button);
    assert.match(button, /hidden[^"]*md:inline-flex/);
    assert.match(button, /aria-haspopup="menu" aria-expanded="false"/);
    await buttons.get('Actions for Evening walk')!({button: 0, ctrlKey: false, preventDefault() {}});

    assert.equal(state.menuOpen.value, true);
    assert.equal(state.drawerOpen.value, false);
    assert.deepEqual(state.events, ['close swipe']);
});

test('waits for dropdown dismissal before opening an action and leaves normal focus restoration intact', () => {
    const state = controls();
    state.setMenuOpen(true);
    state.runMenuAction(() => state.events.push('edit'));
    assert.equal(state.menuOpen.value, false);
    assert.deepEqual(state.events, ['close swipe']);

    const selected = new Event('closeAutoFocus', {cancelable: true});
    state.finishMenuClose(selected);
    assert.equal(selected.defaultPrevented, true);
    assert.deepEqual(state.events, ['close swipe', 'edit']);

    const dismissed = new Event('closeAutoFocus', {cancelable: true});
    state.finishMenuClose(dismissed);
    assert.equal(dismissed.defaultPrevented, false);
    assert.deepEqual(state.events, ['close swipe', 'edit']);
});

test('opening the dropdown cancels a pending row hold', context => {
    context.mock.timers.enable({apis: ['setTimeout']});
    const state = controls();
    state.startPress(state.pointer());

    state.setMenuOpen(true);
    context.mock.timers.tick(1000);

    assert.equal(state.menuOpen.value, true);
    assert.equal(state.drawerOpen.value, false);
});
