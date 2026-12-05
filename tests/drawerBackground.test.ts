import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createDrawerBackground} from '../resources/js/drawerBackground.ts';

function dragHarness(context: any, openSheets = 1, scale = 0.925, y = 0, radius = 24, scaleY = 0.97) {
    const properties = new Map<string, string>();
    const timers: {callback: () => void; duration: number}[] = [];
    const scrolls: unknown[] = [];
    const root = {
        dataset: {} as Record<string, string>,
        style: {
            setProperty: (name: string, value: string) => properties.set(name, value),
            removeProperty: (name: string) => properties.delete(name),
        },
        getBoundingClientRect() {},
    };
    const replacements = {
        window: {
            innerWidth: 320, innerHeight: 800, scrollY: 640,
            requestAnimationFrame(callback: () => void) {callback(); return 1;},
            cancelAnimationFrame() {}, clearTimeout() {},
            setTimeout(callback: () => void, duration: number) {timers.push({callback, duration}); return timers.length;},
            scrollTo: (options: unknown) => scrolls.push(options),
        },
        document: {body: {style: {minHeight: ''}}, documentElement: {scrollHeight: 1800}, querySelectorAll: () => Array(openSheets)},
        getComputedStyle: () => ({transform: `matrix(${scale}, 0, 0, ${scaleY}, 0, ${y})`, borderTopLeftRadius: `${radius}px`, getPropertyValue: () => '.25s'}),
        DOMMatrixReadOnly: class {a = scale; d = scaleY; f = y;},
    };
    for (const [name, replacement] of Object.entries(replacements)) {
        const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
        Object.defineProperty(globalThis, name, {configurable: true, value: replacement});
        context.after(() => {
            if (descriptor) Object.defineProperty(globalThis, name, descriptor);
            else Reflect.deleteProperty(globalThis, name);
        });
    }
    const background = createDrawerBackground(root as unknown as HTMLElement);
    background.update(true);
    return {background, root, properties, timers, scrolls};
}

test('tracks the swipe directly and reverses without a transition trailing the finger', context => {
    const {background, properties, root, timers} = dragHarness(context);
    background.startDrag();
    assert.equal(properties.get('transition'), 'none');
    background.moveDrag(0.5);
    assert.equal(properties.get('transform'), 'translateY(0px) scale(0.9625, 0.985)');
    assert.equal(properties.get('border-radius'), '12px 12px 0 0');
    background.moveDrag(0);
    assert.equal(properties.get('transform'), 'translateY(0px) scale(0.925, 0.97)');
    background.moveDrag(2);
    assert.equal(properties.get('transform'), 'translateY(0px) scale(1, 1)');
    background.endDrag(false);
    assert.equal(properties.has('transition'), false);
    assert.equal(properties.has('transform'), false);
    assert.equal(properties.has('border-radius'), false);
    assert.equal(root.dataset.drawerBackground, 'open');
    assert.equal(timers.length, 0);
});

test('starts from the current presentation when an opening transition is interrupted', context => {
    const {background, properties} = dragHarness(context, 1, 0.97, 0, 8, 0.985);
    background.startDrag();
    assert.equal(properties.get('transform'), 'matrix(0.97, 0, 0, 0.985, 0, 0)');
    assert.equal(properties.get('border-radius'), '8px 8px 0 0');
    background.moveDrag(0.5);
    const scales = properties.get('transform')?.match(/scale\(([^,]+), ([^)]+)\)/);
    assert.ok(scales);
    assert.equal(Number(scales[1]), 0.985);
    assert.ok(Math.abs(Number(scales[2]) - 0.9925) < Number.EPSILON);
    assert.equal(properties.get('border-radius'), '4px 4px 0 0');
});

test('scales the background only on phones, anchored to the bottom with rounded top corners', () => {
    const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');
    assert.match(styles, /@media \(prefers-reduced-motion: no-preference\) and \(width < 40rem\) \{\s*html:not\(\[data-reduce-motion\]\) #app\[data-drawer-background='open'\]/);
    const frame = styles.match(/#app\[data-drawer-background\] \{([^}]+)\}/)?.[1];
    const opened = styles.match(/#app\[data-drawer-background='open'\] \{([^}]+)\}/)?.[1];
    assert.ok(frame);
    assert.ok(opened);
    assert.match(frame, /transform-origin: center bottom;/);
    assert.match(opened, /transform: scale\(var\(--drawer-background-scale\), var\(--drawer-background-scale-y\)\);/);
    assert.match(opened, /border-radius: 24px 24px 0 0;/);
    assert.doesNotMatch(opened, /translate/);
});

test('calculates a 32px top inset and 12px side insets with the bottom anchor unchanged', context => {
    const {properties} = dragHarness(context);
    const scaleX = Number(properties.get('--drawer-background-scale'));
    const scaleY = Number(properties.get('--drawer-background-scale-y'));
    assert.ok(Math.abs((1 - scaleX) * 320 / 2 - 12) < 1e-10);
    assert.ok(Math.abs((1 - scaleY) * 800 - 32) < 1e-10);
});

test('finishes a dismissed swipe over 250ms before restoring the original scroll position', context => {
    const {background, root, properties, timers, scrolls} = dragHarness(context);
    background.startDrag();
    background.moveDrag(0.4);
    background.endDrag(true);
    assert.equal(root.dataset.drawerBackground, 'closing');
    assert.equal(properties.has('transition'), false);
    assert.equal(properties.has('transform'), false);
    assert.equal(timers[0].duration, 250);
    assert.deepEqual(scrolls, []);
    timers[0].callback();
    assert.equal(root.dataset.drawerBackground, undefined);
    assert.equal(properties.size, 0);
    assert.deepEqual(scrolls, [{top: 640, behavior: 'instant'}]);
});

test('keeps the background scaled when a nested drawer is swiped closed', context => {
    const {background, root, properties, timers} = dragHarness(context, 2);
    background.startDrag();
    background.moveDrag(0.5);
    background.endDrag(true);
    assert.equal(root.dataset.drawerBackground, 'open');
    assert.equal(properties.has('transform'), false);
    assert.equal(timers.length, 0);
});

test('cleans up an active drag on navigation', context => {
    const {background, root, properties, scrolls} = dragHarness(context);
    background.startDrag();
    background.moveDrag(0.5);
    background.destroy();
    background.moveDrag(1);
    background.endDrag(false);
    assert.equal(root.dataset.drawerBackground, undefined);
    assert.equal(properties.size, 0);
    assert.deepEqual(scrolls, [{top: 640, behavior: 'instant'}]);
});

for (const [durationValue, expectedDuration] of [['250ms', 250], ['.25s', 250], [' 0.25s ', 250], ['320ms', 320], ['.32s', 320], ['0ms', 0], ['', 250]] as const) {
    test(`preserves the page position and waits for ${JSON.stringify(durationValue)} through close, interrupted close, and navigation cleanup`, (context) => {
        const properties = new Map<string, string>();
        const root = {
            dataset: {} as Record<string, string>,
            style: {
                setProperty: (name: string, value: string) => properties.set(name, value),
                removeProperty: (name: string) => properties.delete(name),
            },
            getBoundingClientRect() {},
        };
        const body = {style: {minHeight: '42px'}};
        const frames = new Map<number, () => void>();
        const timers = new Map<number, () => void>();
        const scrolls: unknown[] = [];
        const durations: number[] = [];
        let nextId = 0;
        const replacements = {
            window: {
                innerWidth: 320,
                innerHeight: 800,
                scrollY: 640,
                requestAnimationFrame(callback: () => void) { frames.set(++nextId, callback); return nextId; },
                cancelAnimationFrame(id: number) { frames.delete(id); },
                setTimeout(callback: () => void, duration: number) { durations.push(duration); timers.set(++nextId, callback); return nextId; },
                clearTimeout(id: number) { timers.delete(id); },
                scrollTo: (options: unknown) => scrolls.push(options),
            },
            document: {body, documentElement: {scrollHeight: 1800}},
            getComputedStyle: () => ({getPropertyValue: (name: string) => name === '--duration-drawer-background' ? durationValue : '320ms'}),
        };
        for (const [name, replacement] of Object.entries(replacements)) {
            const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
            Object.defineProperty(globalThis, name, {configurable: true, value: replacement});
            context.after(() => {
                if (descriptor) Object.defineProperty(globalThis, name, descriptor);
                else Reflect.deleteProperty(globalThis, name);
            });
        }
        const background = createDrawerBackground(root as unknown as HTMLElement);
        const finishFrame = () => {
            for (const callback of frames.values()) callback();
            frames.clear();
        };

        background.update(true);
        finishFrame();
        assert.equal(root.dataset.drawerBackground, 'open');
        assert.equal(properties.get('--drawer-scroll-offset'), '-640px');
        assert.equal(properties.get('--drawer-background-scale'), '0.925');
        assert.equal(properties.get('--drawer-background-scale-y'), '0.96');
        assert.equal(body.style.minHeight, '1800px');

        background.update(true);
        assert.equal(scrolls.length, 0);
        background.update(false);
        assert.equal(root.dataset.drawerBackground, 'closing');
        assert.equal(durations.at(-1), expectedDuration);
        assert.equal(properties.get('--drawer-scroll-offset'), '-640px');
        assert.equal(body.style.minHeight, '1800px');
        assert.deepEqual(scrolls, []);
        background.update(true);
        finishFrame();
        assert.equal(timers.size, 0);
        assert.equal(root.dataset.drawerBackground, 'open');
        assert.equal(properties.get('--drawer-scroll-offset'), '-640px');

        background.update(false);
        for (const callback of timers.values()) callback();
        assert.equal(root.dataset.drawerBackground, undefined);
        assert.equal(body.style.minHeight, '42px');
        assert.equal(properties.size, 0);
        assert.deepEqual(scrolls, [{top: 640, behavior: 'instant'}]);

        background.update(true);
        background.destroy();
        finishFrame();
        assert.equal(root.dataset.drawerBackground, undefined);
        assert.equal(frames.size, 0);
        assert.equal(body.style.minHeight, '42px');
        background.update(true);
        finishFrame();
        assert.equal(root.dataset.drawerBackground, 'open');
        background.destroy();
    });
}
