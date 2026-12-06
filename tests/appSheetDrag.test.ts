import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {ref} from 'vue';

const source = readFileSync(new URL('../resources/js/Components/AppSheet.vue', import.meta.url), 'utf8');

function dragHarness(options = {allowed: true}) {
    const names = ['beginDrag', 'moveDrag', 'endDrag', 'resetDrag', 'onHandlePointerDown', 'onHandlePointerMove', 'onHandlePointerUp', 'onHandlePointerCancel', 'onHandleTouchStart', 'onHandleTouchMove', 'onHandleTouchEnd', 'onHandleTouchCancel', 'contentCanScroll', 'onContentTouchStart', 'onContentTouchMove', 'onContentTouchEnd', 'onContentTouchCancel', 'onContentClick'];
    const declarations = names.map(name => {
        const declaration = source.match(new RegExp(`function ${name}\\([^]*?\\n}`))?.[0];
        assert.ok(declaration, name);
        return declaration;
    }).join('\n');
    const events: unknown[] = [];
    class Handle {
        parentElement: Handle | null = null;
        scrollTop = 0;
        isHandle = false;
        isControl = false;
        closest(selector: string) {
            if (selector === '[data-app-sheet]') return this;
            if (selector === '[data-drawer-handle]') return this.isHandle ? this : null;
            return this.isControl ? this : null;
        }
        getBoundingClientRect() {return {height: 400};}
        setPointerCapture() {}
    }
    const controls = new Function('ref', 'backgroundGesture', 'HTMLElement', 'Element', 'window', 'canDrag', 'emit', `
        const dragging = ref(false), dragY = ref(0), dismissedByDrag = ref(false);
        let pointerStartY = 0, lastY = 0, lastT = 0, velocity = 0, activePointerId = null, drawerHeight = 1;
        let dragSamples = [];
        let contentTouch = null, suppressContentClick = false;
        ${stripTypeScriptTypes(declarations)}
        return {${names.join(',')}, dragging, dragY, dismissedByDrag};
    `)(ref, {startDrag: () => events.push('start'), moveDrag: (progress: number) => events.push(progress), endDrag: (closing: boolean) => events.push({closing})}, Handle, Handle, {innerHeight: 800}, () => options.allowed, (name: string) => events.push(name));
    const pointer = (clientY: number, timeStamp: number, pointerId = 1) => ({button: 0, clientY, timeStamp, pointerId, currentTarget: new Handle(), preventDefault() {}});
    const touch = (clientY: number, timeStamp: number) => ({touches: {length: 1, item: () => ({clientY})}, changedTouches: {item: () => ({clientY})}, timeStamp, currentTarget: new Handle(), preventDefault() {}});
    const surface = new Handle(), target = new Handle();
    target.parentElement = surface;
    const content = (y: number, timeStamp: number, x = 100, count = 1, cancelable = true, identifier = 0) => ({
        target, currentTarget: surface, timeStamp, cancelable,
        touches: {length: count, item: () => ({clientY: y, clientX: x, identifier})},
        changedTouches: {item: () => ({clientY: y, clientX: x, identifier})},
        prevented: false, preventDefault() {this.prevented = true;},
    });
    return {controls, events, pointer, touch, surface, target, content, Handle};
}

test('links pointer progress to drawer height and settles back after an incomplete swipe', () => {
    const {controls, events, pointer} = dragHarness();
    controls.onHandlePointerDown(pointer(100, 0));
    controls.onHandlePointerMove(pointer(150, 1000));
    controls.onHandlePointerMove(pointer(125, 2000));
    controls.onHandlePointerUp(pointer(125, 2000));
    assert.deepEqual(events, ['start', 0.125, 0.0625, {closing: false}]);
    assert.equal(controls.dragY.value, 0);
    assert.equal(controls.dismissedByDrag.value, false);
});

test('finishes the background alongside a distance dismissal or a short flick', () => {
    for (const [distance, elapsed] of [[120, 1000], [30, 20]]) {
        const {controls, events, pointer} = dragHarness();
        controls.onHandlePointerDown(pointer(100, 0));
        controls.onHandlePointerMove(pointer(100 + distance, elapsed));
        controls.onHandlePointerUp(pointer(100 + distance, elapsed));
        assert.deepEqual(events, ['start', distance / 400, {closing: true}, 'close']);
        assert.equal(controls.dismissedByDrag.value, true);
    }
});

test('ignores a second pointer and cancels a long interrupted swipe without closing', () => {
    const {controls, events, pointer} = dragHarness();
    controls.onHandlePointerDown(pointer(100, 0));
    controls.onHandlePointerDown(pointer(200, 0, 2));
    controls.onHandlePointerMove(pointer(400, 100, 2));
    controls.onHandlePointerMove(pointer(300, 1000));
    controls.onHandlePointerCancel(pointer(300, 1000));
    controls.onHandlePointerUp(pointer(300, 1000));
    assert.deepEqual(events, ['start', 0.5, {closing: false}]);
});

test('links fallback touch gestures and restores the background when touch is cancelled', () => {
    const {controls, events, touch} = dragHarness();
    controls.onHandleTouchStart(touch(100, 0));
    controls.onHandleTouchMove(touch(180, 1000));
    controls.onHandleTouchEnd(touch(180, 1000));
    controls.onHandleTouchStart(touch(100, 0));
    controls.onHandleTouchMove(touch(300, 1000));
    controls.onHandleTouchCancel();
    assert.deepEqual(events, ['start', 0.2, {closing: false}, 'start', 0.5, {closing: false}]);
});

test('includes the final release position for pointer and fallback touch dismissal', () => {
    for (const input of ['pointer', 'touch']) {
        const {controls, events, pointer, touch} = dragHarness();
        if (input === 'pointer') {
            controls.onHandlePointerDown(pointer(100, 0));
            controls.onHandlePointerUp(pointer(220, 1000));
        } else {
            controls.onHandleTouchStart(touch(100, 0));
            controls.onHandleTouchEnd(touch(220, 1000));
        }

        assert.deepEqual(events, ['start', 0.3, {closing: true}, 'close']);
    }
});

test('recognizes a short flick despite a slow final movement event', () => {
    const {controls, events, pointer} = dragHarness();
    controls.onHandlePointerDown(pointer(100, 0));
    controls.onHandlePointerMove(pointer(140, 40));
    controls.onHandlePointerMove(pointer(141, 50));
    controls.onHandlePointerUp(pointer(141, 50));

    assert.equal(events.at(-1), 'close');
});

test('does not dismiss for tiny jitter or a flick held still before release', () => {
    for (const [distance, releasedAt] of [[2, 2], [40, 300]]) {
        const {controls, events, pointer} = dragHarness();
        controls.onHandlePointerDown(pointer(100, 0));
        controls.onHandlePointerMove(pointer(100 + distance, 20));
        controls.onHandlePointerUp(pointer(100 + distance, releasedAt));

        assert.deepEqual(events.at(-1), {closing: false});
    }
});

test('recognizes a flick after holding the handle without moving', () => {
    const {controls, events, pointer} = dragHarness();
    controls.onHandlePointerDown(pointer(100, 0));
    controls.onHandlePointerMove(pointer(101, 1000));
    controls.onHandlePointerMove(pointer(130, 1020));
    controls.onHandlePointerUp(pointer(130, 1020));

    assert.equal(events.at(-1), 'close');
});

test('does not restart an active touch gesture when another touch begins', () => {
    const {controls, events, touch} = dragHarness();
    controls.onHandleTouchStart(touch(100, 0));
    controls.onHandleTouchMove(touch(150, 1000));
    controls.onHandleTouchStart(touch(150, 1000));
    controls.onHandleTouchEnd(touch(220, 2000));

    assert.deepEqual(events, ['start', 0.125, 0.3, {closing: true}, 'close']);
});

test('does not dismiss if saving locks the drawer during a gesture', () => {
    const options = {allowed: true};
    const {controls, events, pointer} = dragHarness(options);
    controls.onHandlePointerDown(pointer(100, 0));
    controls.onHandlePointerMove(pointer(300, 1000));
    options.allowed = false;
    controls.onHandlePointerUp(pointer(300, 1000));

    assert.deepEqual(events.at(-1), {closing: false});
});

test('allows pull-to-close on phones, iPad and Android while respecting dismissal locks', () => {
    const declaration = source.match(/function canDrag\([^]*?\n}/)?.[0];
    assert.ok(declaration);
    const props = {variant: 'drawer', dismissible: true, open: true};
    let tablet = false;
    const document = {documentElement: {dataset: {nativePlatform: 'ios'}}};
    const canDrag = new Function('props', 'document', 'window', `${stripTypeScriptTypes(declaration)}; return canDrag;`)(props, document, {matchMedia: () => ({matches: tablet})});

    assert.equal(canDrag(), true);
    props.dismissible = false;
    assert.equal(canDrag(), false);
    props.dismissible = true;
    props.open = false;
    assert.equal(canDrag(), false);
    props.open = true;
    assert.equal(canDrag(), true);
    tablet = true;
    assert.equal(canDrag(), true);
    document.documentElement.dataset.nativePlatform = 'android';
    assert.equal(canDrag(), true);
    props.variant = 'modal';
    assert.equal(canDrag(), false);
});

test('pulls down from content at the top and dismisses on release', () => {
    const {controls, events, content} = dragHarness();
    controls.onContentTouchStart(content(100, 0));
    const move = content(220, 1000);
    controls.onContentTouchMove(move);

    assert.equal(move.prevented, true);
    assert.equal(controls.dragY.value, 120);
    controls.onContentTouchEnd(content(220, 1000));
    assert.deepEqual(events, ['start', 0.3, {closing: true}, 'close']);
});

test('claims an initial downward movement before native scrolling starts', () => {
    const {controls, content} = dragHarness();
    controls.onContentTouchStart(content(100, 0));
    const move = content(102, 10);
    controls.onContentTouchMove(move);

    assert.equal(move.prevented, true);
    assert.equal(controls.dragging.value, false);
    controls.onContentTouchMove(content(140, 50));
    assert.equal(controls.dragY.value, 40);
});

test('preserves scrolling when the drawer or any nested ancestor is below the top', () => {
    for (const scroller of ['surface', 'parent', 'target']) {
        const {controls, events, content, surface, target, Handle} = dragHarness();
        const parent = new Handle();
        target.parentElement = parent;
        parent.parentElement = surface;
        ({surface, parent, target})[scroller].scrollTop = 20;
        controls.onContentTouchStart(content(100, 0));
        const move = content(220, 1000);
        controls.onContentTouchMove(move);
        controls.onContentTouchEnd(content(220, 1000));

        assert.equal(move.prevented, false);
        assert.deepEqual(events, []);
    }
});

test('leaves upward and horizontal gestures to the content for the rest of that touch', () => {
    for (const [x, y] of [[100, 80], [130, 105]]) {
        const {controls, events, content} = dragHarness();
        controls.onContentTouchStart(content(100, 0));
        const move = content(y, 100, x);
        controls.onContentTouchMove(move);
        controls.onContentTouchMove(content(240, 1000));

        assert.equal(move.prevented, false);
        assert.deepEqual(events, []);
    }
});

test('does not intercept form controls, opted-out content, or the separate handle gesture', () => {
    for (const flag of ['isControl', 'isHandle']) {
        const {controls, events, content, target} = dragHarness();
        target[flag] = true;
        controls.onContentTouchStart(content(100, 0));
        const move = content(220, 1000);
        controls.onContentTouchMove(move);

        assert.equal(move.prevented, false);
        assert.deepEqual(events, []);
    }
});

test('cancels content dragging for multitouch, browser scrolling, cancellation, or a saving lock', () => {
    for (const reason of ['multi', 'browser', 'cancel', 'saving', 'different-touch']) {
        const options = {allowed: true};
        const {controls, events, content, surface} = dragHarness(options);
        controls.onContentTouchStart(content(100, 0));
        controls.onContentTouchMove(content(220, 1000));
        if (reason === 'saving') options.allowed = false;
        if (reason === 'browser') surface.scrollTop = 10;
        if (reason === 'cancel') controls.onContentTouchCancel();
        else controls.onContentTouchMove(content(230, 1100, 100, reason === 'multi' ? 2 : 1, reason !== 'browser', reason === 'different-touch' ? 1 : 0));
        controls.onContentTouchEnd(content(230, 1100));

        assert.deepEqual(events.at(-1), {closing: false}, reason);
        assert.equal(controls.dragY.value, 0);
    }
});

test('supports non-cancelable Android touches while content stays at the top', () => {
    const {controls, events, content} = dragHarness();
    controls.onContentTouchStart(content(100, 0, 100, 1, false));
    const move = content(220, 1000, 100, 1, false);
    controls.onContentTouchMove(move);
    controls.onContentTouchEnd(content(220, 1000, 100, 1, false));

    assert.equal(move.prevented, false);
    assert.deepEqual(events.at(-1), 'close');
});

test('suppresses clicks after a pull while preserving taps and keyboard activation', () => {
    const {controls, content} = dragHarness();
    const click = (detail = 1) => ({detail, prevented: false, stopped: false, preventDefault() {this.prevented = true;}, stopPropagation() {this.stopped = true;}});
    controls.onContentTouchStart(content(100, 0));
    controls.onContentTouchMove(content(140, 1000));
    controls.onContentTouchEnd(content(140, 1000));
    const keyboard = click(0);
    controls.onContentClick(keyboard);
    assert.equal(keyboard.prevented, false);
    const dragged = click();
    controls.onContentClick(dragged);
    assert.equal(dragged.prevented, true);
    assert.equal(dragged.stopped, true);

    controls.onContentTouchStart(content(100, 2000));
    controls.onContentTouchEnd(content(100, 2100));
    const tapped = click();
    controls.onContentClick(tapped);
    assert.equal(tapped.prevented, false);
});
