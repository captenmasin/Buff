import assert from 'node:assert/strict';
import test, {type TestContext} from 'node:test';
import {readFileSync} from 'node:fs';
import {compileStyle, parse} from 'vue/compiler-sfc';
import {startMosaicScan} from '../resources/js/mosaicScan.ts';

test('scopes fallback motion and pauses it while the panel is inactive', () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/PhotoAnalysisLoading.vue', import.meta.url), 'utf8');
    const {descriptor} = parse(source);
    const compiled = compileStyle({source: descriptor.styles[0].content, filename: 'PhotoAnalysisLoading.vue', id: 'data-v-scan', scoped: true});

    assert.deepEqual(compiled.errors, []);
    assert.match(compiled.code, /html:not\(\[data-reduce-motion\]\) \.scan-fallback\[data-v-scan\]::after\s*\{\s*animation:/);
    assert.match(compiled.code, /\.scan-paused \.scan-fallback\[data-v-scan\]::after\s*\{\s*animation-play-state: paused/);
});

function scanHarness(t: TestContext, {supported = true, loaded = true, shaderWorks = true} = {}) {
    const frames = new Map<number, FrameRequestCallback>();
    let nextFrame = 0;
    let draws = 0;
    let released = 0;
    let lost = false;
    let paused = false;
    let reduced = false;
    let appReduced = false;
    let hidden = false;
    let time = -1;
    const ready: boolean[] = [];
    const gl = {
        createProgram: () => ({}), createBuffer: () => ({}), createShader: () => ({}), createTexture: () => ({}),
        getShaderParameter: () => shaderWorks, getProgramParameter: () => true,
        getAttribLocation: () => 0, getUniformLocation: (_program: unknown, name: string) => name,
        uniform1f: (name: string, value: number) => { if (name === 'time') time = value; },
        drawArrays: () => { draws++; },
        deleteProgram: () => { released++; }, deleteBuffer: () => { released++; },
        deleteShader: () => { released++; }, deleteTexture: () => { released++; },
        getExtension: () => ({loseContext: () => {lost = true;}}),
    };
    for (const method of ['shaderSource', 'compileShader', 'attachShader', 'linkProgram', 'useProgram', 'bindBuffer', 'bufferData', 'enableVertexAttribArray', 'vertexAttribPointer', 'bindTexture', 'texParameteri', 'texImage2D', 'uniform1i', 'uniform2f', 'uniform3f', 'viewport']) gl[method] = () => {};
    const canvas = Object.assign(new EventTarget(), {width: 300, height: 150, clientWidth: 346, clientHeight: 376, getContext: () => supported ? gl : null});
    const image = Object.assign(new EventTarget(), {complete: loaded, naturalWidth: loaded ? 900 : 0, naturalHeight: loaded ? 1080 : 0});
    const globals = {
        window: {devicePixelRatio: 3, matchMedia: () => ({get matches() { return reduced; }})},
        document: {get hidden() { return hidden; }, documentElement: {hasAttribute: () => appReduced}},
        getComputedStyle: () => ({getPropertyValue: () => '#7361ff'}),
        requestAnimationFrame: (callback: FrameRequestCallback) => { const id = ++nextFrame; frames.set(id, callback); return id; },
        cancelAnimationFrame: (id: number) => { frames.delete(id); },
    };
    const originals = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
    Object.entries(globals).forEach(([key, value]) => Object.defineProperty(globalThis, key, {configurable: true, writable: true, value}));
    t.after(() => Object.entries(originals).forEach(([key, descriptor]) => {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
    }));
    const stop = startMosaicScan(canvas as any, image as any, {onReady: value => ready.push(value), isPaused: () => paused});
    t.after(stop);

    return {
        canvas, image, ready, frames, stop,
        frame(now: number) { const [id, callback] = frames.entries().next().value; frames.delete(id); callback(now); },
        load() { image.naturalWidth = 900; image.naturalHeight = 1080; image.dispatchEvent(new Event('load')); },
        pause(value: boolean) { paused = value; },
        reduce(value: boolean) { reduced = value; },
        reduceInApp(value: boolean) { appReduced = value; },
        hide(value: boolean) { hidden = value; },
        draws: () => draws, time: () => time, released: () => released, lost: () => lost,
    };
}

test('keeps the image fallback visible without WebGL or when shader setup fails', t => {
    const unsupported = scanHarness(t, {supported: false});
    assert.equal(unsupported.frames.size, 0);
    assert.deepEqual(unsupported.ready, []);

    const failed = scanHarness(t, {shaderWorks: false});
    assert.equal(failed.frames.size, 0);
    assert.deepEqual(failed.ready, [false]);
    assert.equal(failed.lost(), true);
});

test('starts after the photo loads and releases graphics and pending frames on teardown', t => {
    const scan = scanHarness(t, {loaded: false});
    assert.equal(scan.frames.size, 0);
    scan.load();
    scan.frame(0);

    assert.equal(scan.draws(), 1);
    assert.deepEqual(scan.ready, [true]);
    assert.equal(scan.canvas.width, 692);
    assert.equal(scan.canvas.height, 752);

    scan.stop();
    scan.stop();
    scan.load();
    assert.equal(scan.frames.size, 0);
    assert.equal(scan.released(), 5);
    assert.equal(scan.lost(), true);
    assert.deepEqual(scan.ready, [true, false]);
});

test('never starts a late-loading photo after the loading state has closed', t => {
    const scan = scanHarness(t, {loaded: false});
    scan.stop();
    scan.load();
    assert.equal(scan.frames.size, 0);
    assert.equal(scan.draws(), 0);
});

test('freezes on pause and skips drawing while hidden, then resumes without jumping', t => {
    const scan = scanHarness(t);
    scan.frame(0);
    scan.frame(50);
    assert.equal(scan.time(), 0.05);

    scan.pause(true);
    scan.frame(100);
    assert.equal(scan.time(), 0.05);
    assert.equal(scan.draws(), 2);
    scan.pause(false);
    scan.hide(true);
    scan.frame(150);
    assert.equal(scan.draws(), 2);
    scan.hide(false);
    scan.frame(200);
    assert.equal(scan.time(), 0.1);
});

test('uses a static image treatment for system and in-app reduced motion', t => {
    const scan = scanHarness(t);
    scan.reduce(true);
    scan.frame(0);
    scan.frame(50);
    assert.equal(scan.time(), 0);
    assert.equal(scan.draws(), 1);

    scan.reduce(false);
    scan.reduceInApp(true);
    scan.frame(100);
    assert.equal(scan.time(), 0);
    assert.equal(scan.draws(), 1);

    scan.reduceInApp(false);
    scan.frame(150);
    assert.equal(scan.time(), 0.05);
    scan.canvas.dispatchEvent(new Event('webglcontextlost'));
    assert.equal(scan.frames.size, 0);
    assert.deepEqual(scan.ready, [true, false]);
});
