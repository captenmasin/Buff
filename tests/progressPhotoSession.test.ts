import assert from 'node:assert/strict';
import {parseDate} from '@internationalized/date';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {computed, createSSRApp, h, nextTick, reactive, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {PhCheck} from '@phosphor-icons/vue';
import {compileTemplate, parse} from 'vue/compiler-sfc';
import {nextProgressPhotoPose, progressPhotoLabels, progressPhotoPoses} from '../resources/js/progressPhotos.ts';

const source = readFileSync(new URL('../resources/js/Components/ProgressPhotoSession.vue', import.meta.url), 'utf8');

function session(options: {mobile?: boolean; startAtPose?: boolean; initialPhotos?: object; savedPhotos?: object[]; resize?: (file: File) => Promise<File>; getCamera?: () => Promise<unknown>} = {}) {
    const script = source.match(/<script setup lang="ts">([^]*?)<\/script>/)![1]
        .replace(/^import .*;$/gm, '').replace(/import\.meta\.env/g, '({})');
    const emitted: Array<[string, unknown]> = [];
    const mounted: Array<() => void> = [], unmounted: Array<() => void> = [];
    const timers = new Map<number, () => void>();
    const revoked: string[] = [], transforms: unknown[][] = [];
    let nextTimer = 0, nextUrl = 0;
    const track = {stopCount: 0, stop() {this.stopCount++;}};
    const stream = {getTracks: () => [track]};
    const props = reactive({mobile: options.mobile ?? false, startAtPose: options.startAtPose ?? false, initialPose: 'front', initialPhotos: options.initialPhotos ?? {}, savedPhotos: options.savedPhotos ?? [], overlays: {}, saving: false, error: '', saveImmediately: true, dateEditable: true, today: '2026-12-06', date: '2026-12-06'});
    const document = {
        hidden: false,
        addEventListener() {}, removeEventListener() {},
        createElement: () => ({width: 0, height: 0,
            getContext: () => ({translate: (...args: unknown[]) => transforms.push(['translate', ...args]), scale: (...args: unknown[]) => transforms.push(['scale', ...args]), drawImage: (...args: unknown[]) => transforms.push(['draw', ...args])}),
            toBlob: (callback: (blob: Blob) => void) => callback(new Blob(['photo'], {type: 'image/jpeg'})),
        }),
    };
    const state = new Function('ref', 'computed', 'watch', 'nextTick', 'onMounted', 'onUnmounted', 'defineProps', 'defineEmits', 'navigator', 'document', 'window', 'URL', 'resizePhoto', 'hapticImpact', 'BridgeCall', 'nextProgressPhotoPose', 'progressPhotoPoses', 'progressPhotoLabels', 'setTimeout', 'clearTimeout', 'parseDate', `
        ${stripTypeScriptTypes(script)}
        return {selectDate, selectedDate, datePickerOpen, pose, stage, photos, candidate, video, ready, starting, preparing, cameraError, cameraLoading, permissionDenied, timerSeconds, countdown, confirmDiscard, takePhoto, cancelCountdown, takePose, usePhoto, reviewSet, saveSession, requestClose, keepEditing, chooseFromLibrary, beginCapture, startCamera, stopCamera, handleVisibilityChange};
    `)(ref, computed, () => {}, nextTick, (fn: () => void) => mounted.push(fn), (fn: () => void) => unmounted.push(fn), () => props, () => (name: string, data: unknown) => emitted.push([name, data]),
        {mediaDevices: {getUserMedia: options.getCamera ?? (() => Promise.resolve(stream))}}, document,
        {addEventListener() {}, removeEventListener() {}},
        {createObjectURL: () => `blob:session-${++nextUrl}`, revokeObjectURL: (url: string) => revoked.push(url)},
        options.resize ?? (async (file: File) => file), () => {}, async () => {}, nextProgressPhotoPose, progressPhotoPoses, progressPhotoLabels,
        (fn: () => void, delay: number) => {if (delay === 0) {fn(); return 0;} timers.set(++nextTimer, fn); return nextTimer;}, (id: number) => timers.delete(id), parseDate);
    state.video.value = {videoWidth: 1200, videoHeight: 1600, srcObject: null, play: async () => {}};
    return {...state, props, emitted, revoked, transforms, track, stream, document, mount: () => mounted.forEach(fn => fn()), unmount: () => unmounted.forEach(fn => fn()), tick: async () => {
        const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn());
        for (let i = 0; i < 10; i++) {await Promise.resolve();}
    }};
}

function image(name = 'front.jpg'): File {
    return new File(['image'], name, {type: 'image/jpeg'});
}
async function importPhoto(state: ReturnType<typeof session>, file = image()): Promise<void> {
    await state.chooseFromLibrary({target: {files: [file], value: 'photo'}});
}

test('compiles the guided session template', () => {
    const {descriptor} = parse(source);
    assert.deepEqual(compileTemplate({source: descriptor.template!.content, filename: 'ProgressPhotoSession.vue', id: 'photo-session'}).errors, []);
});

test('keeps the loading state until the camera plays and while a captured photo is prepared', async () => {
    const state = session();
    await state.startCamera();

    assert.equal(state.starting.value, false);
    assert.equal(state.cameraLoading.value, true);

    state.ready.value = true;
    assert.equal(state.cameraLoading.value, false);
    state.preparing.value = true;
    assert.equal(state.cameraLoading.value, true);
    state.stage.value = 'review';
    assert.equal(state.cameraLoading.value, false);
});

test('reviews an imported photo before accepting it and only saves after explicit confirmation', async () => {
    const state = session();
    await importPhoto(state);

    assert.equal(state.stage.value, 'review');
    assert.equal(state.photos.value.front, undefined);
    assert.deepEqual(state.emitted, []);
    state.usePhoto();
    assert.equal(state.photos.value.front.file.name, 'front.jpg');
    assert.equal(state.pose.value, 'side');
    state.reviewSet();
    assert.deepEqual(state.emitted, []);
    state.saveSession();
    assert.equal(state.emitted[0][0], 'save');
    assert.deepEqual(Object.keys(state.emitted[0][1] as object), ['front']);
});

test('finishes after replacing one pose when the other poses already exist', async () => {
    const state = session({savedPhotos: ['side', 'back'].map(pose => ({pose, url: `${pose}.jpg`}))});
    await importPhoto(state);
    state.usePhoto();

    assert.equal(state.stage.value, 'summary');
    assert.deepEqual(Object.keys(state.photos.value), ['front']);
});

test('retaking preserves the accepted photo until the replacement is used', async () => {
    const original = {file: image('original.jpg'), preview: 'blob:original', pose: 'front'};
    const state = session({initialPhotos: {front: original}});
    await importPhoto(state, image('replacement.jpg'));
    state.takePose('front');

    assert.equal(state.photos.value.front.file.name, 'original.jpg');
    assert.equal(state.candidate.value, null);
    assert.deepEqual(state.revoked, ['blob:session-1']);
    assert.deepEqual(state.emitted, []);
});

test('a cancelled session asks before discarding changes and never saves on close', async () => {
    const state = session();
    await importPhoto(state);
    state.requestClose();

    assert.equal(state.confirmDiscard.value, true);
    assert.deepEqual(state.emitted, []);
    state.keepEditing();
    assert.equal(state.stage.value, 'review');
    assert.ok(state.candidate.value);
});

test('closes a clean session directly and blocks close or save during an upload', () => {
    const state = session();
    state.requestClose();
    assert.deepEqual(state.emitted, [['close', undefined]]);
    state.props.saving = true;
    state.requestClose();
    state.saveSession();
    assert.deepEqual(state.emitted, [['close', undefined]]);
});

test('counts down before capture, supports cancellation, and captures the full mirrored frame', async () => {
    const state = session();
    state.ready.value = true;
    state.timerSeconds.value = 3;
    state.takePhoto();
    await state.tick();
    assert.equal(state.countdown.value, 2);
    state.cancelCountdown();
    await state.tick();
    assert.equal(state.candidate.value, null);

    state.takePhoto();
    await state.tick(); await state.tick();
    assert.equal(state.candidate.value, null);
    await state.tick();
    assert.equal(state.stage.value, 'review');
    assert.equal(state.candidate.value.file.type, 'image/jpeg');
    assert.deepEqual(state.transforms.slice(0, 2), [['translate', 1200, 0], ['scale', -1, 1]]);
    assert.equal(state.transforms[2][0], 'draw');
    assert.deepEqual(state.transforms[2].slice(2), [0, 0]);
    assert.deepEqual(state.emitted, []);
});

test('cancels hands-free capture and releases the camera when the app goes into the background', async () => {
    const state = session();
    await state.startCamera();
    state.ready.value = true;
    state.takePhoto();
    state.document.hidden = true;
    state.handleVisibilityChange();
    await state.tick();

    assert.equal(state.countdown.value, 0);
    assert.equal(state.track.stopCount, 1);
    assert.equal(state.ready.value, false);
    assert.equal(state.candidate.value, null);
});

test('stops camera access granted after the session was already closed', async () => {
    const permission = Promise.withResolvers<unknown>();
    const state = session({getCamera: () => permission.promise});
    const opening = state.startCamera();
    state.unmount();
    permission.resolve(state.stream);
    await opening;

    assert.equal(state.track.stopCount, 1);
    assert.equal(state.video.value.srcObject, null);
});

test('keeps permission failures usable through library import', async () => {
    const state = session({getCamera: async () => {throw new DOMException('Denied', 'NotAllowedError');}});
    await state.startCamera();
    assert.equal(state.permissionDenied.value, true);
    assert.equal(state.cameraLoading.value, false);
    assert.match(state.cameraError.value, /Allow camera access/);
    await importPhoto(state);
    assert.equal(state.stage.value, 'review');
    assert.equal(state.cameraError.value, '');
});

test('retains accepted photos when a library image cannot be prepared', async () => {
    const state = session({initialPhotos: {side: {file: image(), preview: 'blob:existing', pose: 'side'}}, resize: async () => {throw new Error('Invalid image');}});
    await importPhoto(state);
    assert.match(state.cameraError.value, /Choose another photo/);
    assert.ok(state.photos.value.side);
    assert.equal(state.preparing.value, false);
    assert.deepEqual(state.emitted, []);
});

test('the third library photo opens a visible review preparation state without accepting it early', async () => {
    const pending = Promise.withResolvers<File>();
    const state = session({mobile: true, initialPhotos: {
        front: {file: image('front.jpg'), preview: 'blob:front', pose: 'front'},
        side: {file: image('side.jpg'), preview: 'blob:side', pose: 'side'},
    }, resize: () => pending.promise});
    state.takePose('back');
    const importing = importPhoto(state, image('back.jpg'));
    assert.equal(state.stage.value, 'review');
    assert.equal(state.preparing.value, true);
    assert.equal(state.candidate.value, null);
    state.usePhoto();
    state.saveSession();
    assert.deepEqual(Object.keys(state.photos.value), ['front', 'side']);
    assert.deepEqual(state.emitted, []);

    pending.resolve(image('back.jpg'));
    await importing;
    assert.equal(state.preparing.value, false);
    assert.equal(state.stage.value, 'review');
    assert.equal(state.candidate.value.file.name, 'back.jpg');
    state.usePhoto();
    assert.equal(state.stage.value, 'summary');
    assert.deepEqual(Object.keys(state.photos.value), ['front', 'side', 'back']);
});

test('cancelling preparation preserves accepted photos and ignores a late decoder result', async () => {
    const pending = Promise.withResolvers<File>();
    const state = session({mobile: true, initialPhotos: {front: {file: image(), preview: 'blob:front', pose: 'front'}}, resize: () => pending.promise});
    state.takePose('back');
    const importing = importPhoto(state, image('back.jpg'));
    await nextTick();
    state.reviewSet();
    await importing;
    assert.equal(state.stage.value, 'summary');
    assert.equal(state.preparing.value, false);
    assert.equal(state.photos.value.front.preview, 'blob:front');
    pending.resolve(image('late.jpg'));
    await nextTick();
    assert.equal(state.candidate.value, null);
    assert.equal(state.stage.value, 'summary');
    assert.deepEqual(state.revoked, []);
});

test('a stalled library import unlocks retry and cannot replace a newer selection when it finishes late', async () => {
    const pending = Promise.withResolvers<File>();
    let imports = 0;
    const state = session({mobile: true, initialPhotos: {side: {file: image(), preview: 'blob:side', pose: 'side'}}, resize: file => ++imports === 1 ? pending.promise : Promise.resolve(file)});
    state.takePose('back');
    const importing = importPhoto(state, image('stalled.jpg'));
    await nextTick();
    await state.tick();
    await importing;
    assert.equal(state.stage.value, 'choose');
    assert.equal(state.preparing.value, false);
    assert.match(state.cameraError.value, /Choose another photo/);
    assert.equal(state.photos.value.side.preview, 'blob:side');

    await importPhoto(state, image('retry.jpg'));
    assert.equal(state.candidate.value.file.name, 'retry.jpg');
    pending.resolve(image('late.jpg'));
    await nextTick();
    assert.equal(state.candidate.value.file.name, 'retry.jpg');
    assert.equal(state.stage.value, 'review');
});

test('closing or unmounting during preparation never adds the unfinished photo', async () => {
    for (const action of ['requestClose', 'unmount']) {
        const pending = Promise.withResolvers<File>();
        const state = session({mobile: true, resize: () => pending.promise});
        state.takePose('back');
        const importing = importPhoto(state, image('back.jpg'));
        await nextTick();
        state[action]();
        await importing;
        assert.equal(state.preparing.value, false);
        pending.resolve(image('late.jpg'));
        await nextTick();
        assert.equal(state.candidate.value, null);
        assert.deepEqual(state.photos.value, {});
        assert.deepEqual(state.emitted, action === 'requestClose' ? [['close', undefined]] : []);
    }
});

test('releases session previews on close without revoking photos owned by the measurement form', async () => {
    const state = session({initialPhotos: {side: {file: image(), preview: 'blob:existing', pose: 'side'}}});
    await importPhoto(state);
    state.usePhoto();
    state.unmount();
    assert.deepEqual(state.revoked, ['blob:session-1']);
});

test('keeps a failed upload open for retry and closes only after the upload succeeds', async () => {
    const progress = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');
    const save = progress.match(/async function savePhotoSession\([^]*?\n\}/)![0];
    const cameraOpen = ref(true), photoTargetMetric = ref({id: 'measurement'});
    const selected: Record<string, unknown> = {};
    const shown: string[] = [];
    let succeeds = false, uploads = 0;
    const action = new Function('clearSelectedPhotos', 'assignPhoto', 'photoTargetMetric', 'uploadSelectedPhotos', 'cameraOpen', 'showPhotos', 'progressPhotoPoses', `${stripTypeScriptTypes(save)}; return savePhotoSession;`)(
        () => {for (const key of Object.keys(selected)) {delete selected[key];}},
        async (pose: string, file: File) => {selected[pose] = file;}, photoTargetMetric,
        async (id: string) => {assert.equal(id, 'measurement'); uploads++; return succeeds;}, cameraOpen,
        async (metric: {id: string}) => {shown.push(metric.id);}, progressPhotoPoses,
    );
    const photos = {back: {file: image('back.jpg'), preview: 'blob:back', pose: 'back'}};
    await action(photos);
    assert.equal(cameraOpen.value, true);
    assert.equal(photoTargetMetric.value?.id, 'measurement');
    assert.deepEqual(Object.keys(selected), ['back']);
    assert.deepEqual(shown, []);

    succeeds = true;
    await action(photos);
    assert.equal(cameraOpen.value, false);
    assert.equal(photoTargetMetric.value, null);
    assert.deepEqual(selected, {});
    assert.deepEqual(shown, ['measurement']);
    assert.equal(uploads, 2);
});


test('mobile library entry never requests the camera until Take photo is chosen', async () => {
    let requests = 0;
    const state = session({mobile: true, getCamera: async () => {requests++; return {getTracks: () => []};}});
    state.mount();
    await nextTick();
    assert.equal(state.stage.value, 'summary');
    assert.equal(requests, 0);
    await importPhoto(state);
    assert.equal(state.stage.value, 'review');
    assert.equal(requests, 0);
    state.usePhoto();
    assert.equal(state.pose.value, 'front');
    assert.equal(state.stage.value, 'summary');
    assert.equal(state.photos.value.front.file.name, 'front.jpg');
    assert.equal(requests, 0);
    state.beginCapture();
    await nextTick();
    assert.equal(state.stage.value, 'capture');
    assert.equal(requests, 1);
    state.unmount();
});

test('mobile photo overview allows an empty set without saving it', () => {
    const state = session({mobile: true});
    state.reviewSet();
    assert.equal(state.stage.value, 'summary');
    state.saveSession();
    assert.deepEqual(state.emitted, []);
});


test('mobile pose selection returns to an overview showing accepted photos', async () => {
    const state = session({mobile: true});
    await importPhoto(state);
    state.usePhoto();
    state.takePose('back');
    assert.equal(state.stage.value, 'choose');
    assert.equal(state.pose.value, 'back');
    assert.equal(state.photos.value.front.file.name, 'front.jpg');
    await importPhoto(state, image('back.jpg'));
    state.usePhoto();
    assert.equal(state.stage.value, 'summary');
    assert.equal(state.photos.value.back.file.name, 'back.jpg');
    assert.equal(state.photos.value.front.file.name, 'front.jpg');
    assert.deepEqual(state.emitted, []);
    state.saveSession();
    assert.equal(state.emitted[0][0], 'save');
    assert.deepEqual(Object.keys(state.emitted[0][1]).sort(), ['back', 'front']);
});

test('returning from an unaccepted photo releases its preview and preserves accepted photos', async () => {
    const state = session({mobile: true});
    await importPhoto(state);
    state.usePhoto();
    state.takePose('side');
    await importPhoto(state, image('side.jpg'));
    const preview = state.candidate.value.preview;
    state.reviewSet();
    assert.equal(state.candidate.value, null);
    assert.equal(state.photos.value.side, undefined);
    assert.equal(state.photos.value.front.file.name, 'front.jpg');
    assert.ok(state.revoked.includes(preview));
});


test('photo action ticks remain unshaded when the app defaults to duotone icons', async () => {
    const ticks = [...source.matchAll(/<Check\b[^]*?\/>/g)];
    assert.ok(ticks.length > 0);
    for (const [tag] of ticks) {
        const weight = tag.match(/weight="([^"]+)"/)?.[1];
        const app = createSSRApp({render: () => h(PhCheck, {weight})});
        app.provide('weight', 'duotone');
        assert.doesNotMatch(await renderToString(app), /opacity="0.2"/);
    }
});


test('replacing a specific mobile pose opens its source choices directly without starting the camera', async () => {
    let requests = 0;
    const state = session({mobile: true, startAtPose: true, savedPhotos: [{pose: 'front', url: '/front.jpg'}], getCamera: async () => {requests++; return {getTracks: () => []};}});
    state.mount();
    await nextTick();
    assert.equal(state.stage.value, 'choose');
    assert.equal(state.pose.value, 'front');
    assert.equal(requests, 0);
});


test('removing the last draft photo can be applied and is protected until confirmed', () => {
    const state = session({mobile: true, initialPhotos: {front: {file: image(), preview: 'blob:existing', pose: 'front'}}});
    delete state.photos.value.front;
    state.requestClose();
    assert.equal(state.confirmDiscard.value, true);
    state.keepEditing();
    state.saveSession();
    assert.deepEqual(state.emitted, [['save', {}]]);
});


test('allows today and earlier photo dates, rejects future dates, and closes after selection', () => {
    const state = session({mobile: true});
    for (const date of ['2026-12-06', '2026-12-05']) {
        state.datePickerOpen.value = true;
        state.selectDate(parseDate(date));
        assert.deepEqual(state.emitted.at(-1), ['updateDate', date]);
        assert.equal(state.datePickerOpen.value, false);
    }
    state.datePickerOpen.value = true;
    state.selectDate(parseDate('2026-12-07'));
    state.selectDate(undefined);
    assert.equal(state.emitted.length, 2);
    assert.equal(state.datePickerOpen.value, true);
    state.props.date = '2026-12-19';
    assert.equal(state.selectedDate.value.toString(), '2026-12-06');
});
