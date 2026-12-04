import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { stripTypeScriptTypes } from 'node:module';
import axios from 'axios';
import {createSSRApp} from 'vue';
import {renderToString} from 'vue/server-renderer';
import { responseErrorMessage } from '../resources/js/foodRequests.ts';

function mealPhotoLoader(get: (url: string) => Promise<unknown>) {
    const source = readFileSync(new URL('../resources/js/Pages/Today.vue', import.meta.url), 'utf8');
    const fetchFunction = source.slice(source.indexOf('function fetchMealPhotos('), source.indexOf('const visibleMealsWithoutImages'));
    const loadFunction = source.slice(source.indexOf('async function loadMealPhotos('), source.indexOf('function closeMeal('));
    const selectedMealPhotos = { value: [] };
    const mealPhotosLoading = { value: false };
    const mealPhotosError = { value: '' };
    const mealPhotosCache = new Map();
    const {fetch, load} = new Function('axios', 'backgroundGet', 'responseErrorMessage', 'selectedMealPhotos', 'mealPhotosLoading', 'mealPhotosError', 'mealPhotosCache', `
        let mealPhotoRequest = 0;
        const mealPhotoRequests = new Map();
        ${stripTypeScriptTypes(fetchFunction + loadFunction)}
        return {fetch: fetchMealPhotos, load: loadMealPhotos};
    `)({ get, isAxiosError: axios.isAxiosError }, get, responseErrorMessage, selectedMealPhotos, mealPhotosLoading, mealPhotosError, mealPhotosCache);

    return { fetch, load, photos: selectedMealPhotos, loading: mealPhotosLoading, error: mealPhotosError, cache: mealPhotosCache };
}

test('shares a thumbnail request with the gallery opened before it finishes', async () => {
    let requests = 0;
    const photos = [{id: 'photo-a', url: 'https://example.test/signed-photo'}];
    const loader = mealPhotoLoader(async () => {
        requests++;
        return {data: {photos}};
    });

    const thumbnail = loader.fetch('meal-a');
    const sheet = loader.load('meal-a');
    await Promise.all([thumbnail, sheet]);

    assert.equal(requests, 1);
    assert.deepEqual(loader.photos.value, photos);
    assert.deepEqual(loader.cache.get('meal-a').photos, photos);
});

test('reuses meal photos and their signed URLs until the cache expires', async () => {
    let requests = 0;
    const loader = mealPhotoLoader(async () => {
        requests++;
        return {data: {photos: [{id: 'photo-a', url: 'https://example.test/signed-photo'}]}};
    });

    await loader.load('meal-a');
    await loader.load('meal-a');
    assert.equal(requests, 1);
    assert.equal(loader.loading.value, false);
    assert.equal(loader.photos.value[0].url, 'https://example.test/signed-photo');

    loader.cache.get('meal-a').expiresAt = Date.now() - 1;
    await loader.load('meal-a');
    assert.equal(requests, 2);
});

test('keeps a missing meal gallery quiet but exposes other failures and clears them on retry', async () => {
    let response: unknown = { isAxiosError: true, response: { status: 404 } };
    let requests = 0;
    const loader = mealPhotoLoader(async (url) => {
        assert.equal(url, '/meals/meal-a/photos');
        requests++;

        if ((response as { isAxiosError?: boolean }).isAxiosError) {
            throw response;
        }

        return response;
    });

    await loader.load('meal-a');
    assert.deepEqual(loader.photos.value, []);
    assert.equal(loader.error.value, '');
    assert.equal(loader.loading.value, false);
    await loader.load('meal-a');
    assert.equal(requests, 1);
    loader.cache.get('meal-a').expiresAt = Date.now() - 1;

    for (const status of [401, 500]) {
        response = { isAxiosError: true, response: { status, data: JSON.stringify({ message: 'Photo request failed.' }) } };
        await loader.load('meal-a');
        assert.equal(loader.error.value, 'Photo request failed.');
        assert.equal(loader.loading.value, false);
    }

    response = { data: { photos: [{ id: 'photo-a', url: 'https://example.test/photo.jpg' }] } };
    const retry = loader.load('meal-a');
    assert.equal(loader.error.value, '');
    assert.equal(loader.loading.value, true);
    await retry;
    assert.deepEqual(loader.photos.value, [{ id: 'photo-a', url: 'https://example.test/photo.jpg' }]);
    assert.equal(loader.loading.value, false);
});

test('shows connection failure without allowing an older failed request to replace the current gallery', async () => {
    let rejectOlder: (error: unknown) => void = () => {};
    const loader = mealPhotoLoader((url) => url === '/meals/older/photos'
        ? new Promise((resolve, reject) => { rejectOlder = reject; })
        : Promise.resolve({ data: { photos: [{ id: 'current-photo' }] } }));
    const older = loader.load('older');
    await loader.load('current');

    rejectOlder(new Error('Connection lost'));
    await older;

    assert.deepEqual(loader.photos.value, [{ id: 'current-photo' }]);
    assert.equal(loader.error.value, '');
    assert.equal(loader.loading.value, false);

    const offline = mealPhotoLoader(async () => { throw new Error('Connection lost'); });
    await offline.load('meal-a');
    assert.equal(offline.error.value, 'Could not load meal photos. Check your connection and try again.');
});

test('keeps the current loading state when an older gallery response arrives', async () => {
    let resolveOlder: (response: unknown) => void = () => {};
    let resolveCurrent: (response: unknown) => void = () => {};
    const loader = mealPhotoLoader((url) => new Promise((resolve) => {
        if (url === '/meals/older/photos') {
            resolveOlder = resolve;
        } else {
            resolveCurrent = resolve;
        }
    }));
    const older = loader.load('older');
    const current = loader.load('current');

    resolveOlder({ data: { photos: [{ id: 'older-photo' }] } });
    await older;

    assert.deepEqual(loader.photos.value, []);
    assert.equal(loader.error.value, '');
    assert.equal(loader.loading.value, true);

    resolveCurrent({ data: { photos: [{ id: 'current-photo' }] } });
    await current;

    assert.deepEqual(loader.photos.value, [{ id: 'current-photo' }]);
    assert.equal(loader.loading.value, false);
});

test('renders retryable meal-photo feedback and clears it when the drawer closes', () => {
    const source = readFileSync(new URL('../resources/js/Pages/Today.vue', import.meta.url), 'utf8');
    const closeFunction = source.slice(source.indexOf('function closeMeal('), source.indexOf('function repeatMeal('));

    assert.match(source, /v-else-if="mealPhotosError"[^>]*role="alert"/);
    assert.match(source, /@click="loadMealPhotos\(selectedMeal\.id\)"[^>]*>Retry meal photos<\/Button>/);
    assert.match(closeFunction, /mealPhotosError\.value = ''/);
});

test('loads the first meal photo eagerly and defers the rest', () => {
    const source = readFileSync(new URL('../resources/js/Pages/Today.vue', import.meta.url), 'utf8');

    assert.match(source, /:loading="index === 0 \? 'eager' : 'lazy'"/);
    assert.match(source, /:fetchpriority="index === 0 \? 'high' : 'low'"/);
});

test('uses live camera capture and keeps meal photo library selection', () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');

    assert.match(source, /<video ref="cameraVideo"/);
    assert.match(source, /ref="photoLibraryInput"[^>]+multiple/);
    assert.match(source, /@click="capturePhoto"/);
    assert.match(source, /<label[^>]*>[\s\S]*?<input ref="photoLibraryInput"[^>]*class="absolute inset-0 size-full cursor-pointer opacity-0"[^>]*>[\s\S]*?Choose photo/);
});

test('shows a loading state while preparing photo previews', () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');

    assert.match(source, /photoProcessing\.value = true;[\s\S]*?finally \{[\s\S]*?photoProcessing\.value = false;/);
    assert.match(source, /v-else-if="photoProcessing && slot === selectedPhotos.length \+ 1"[^>]+role="status"[^>]+aria-live="polite"/);
    assert.match(source, /Preparing photo…/);
});

test('keeps meal photo controls and reduced-motion analysis without duplicate status controls', () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');
    const loading = readFileSync(new URL('../resources/js/Components/Add/PhotoAnalysisLoading.vue', import.meta.url), 'utf8');

    assert.match(source, /Context \(optional\)/);
    assert.match(source, /<PhotoAnalysisLoading\s+v-if="photoAnalysisLoading"/);
    assert.doesNotMatch(loading, /<h2\b|<button\b/);
    assert.match(loading, /@media \(prefers-reduced-motion: reduce\)/);
});

function photoAnalysisControls(post = async (_url: string, _payload: unknown, _options?: {onUploadProgress: (event: {progress?: number}) => void}): Promise<unknown> => ({}), kind = 'meal') {
    const source = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');
    const handlers = source.slice(source.indexOf('function removePhoto('), source.indexOf('async function cancelAnalysis('));
    const teardown = source.match(/onBeforeUnmount\(\(\) => \{([^]*?)\n\}\);/)![1];
    const photoKind = {value: kind};
    const photoLimit = {get value() { return photoKind.value === 'nutrition_label' ? 1 : 3; }};
    const selectedPhotos = {value: [{file: 'label-file', preview: 'preview-1'}]};
    const analysisContext = {value: null};
    const customMealForm = {
        name: '', portion_quantity: 100, portion_unit: 'g', protein_g: '', carbs_g: '', fat_g: '',
        calories: null, analysis_id: '', clearErrors: () => {},
    };
    const photoAnalysisError = {value: ''};
    const photoAnalysisLoading = {value: false};
    const subscriptionRequired = {value: false};
    const analysisFollowUp = {value: 'Add more rice'};
    const analysisFollowUpOpen = {value: true};
    const analysisFollowUpLoading = {value: false};
    const analysisFollowUpError = {value: ''};
    const notifications: unknown[][] = [];
    const revoked: string[] = [];
    const controls = new Function(
        'axios', 'photoDataUrl', 'photoKind', 'photoLimit', 'selectedPhotos', 'photoNote',
        'analysisContext', 'customMealForm', 'photoAnalysisError', 'photoAnalysisLoading', 'subscriptionRequired', 'URL',
        'toast', 'analysisFollowUp', 'analysisFollowUpOpen', 'analysisFollowUpLoading', 'analysisFollowUpError',
        `let disposed = false; let analysisToastId; const customPortionSource = {value: null}; function stopPhotoCamera() {} ${stripTypeScriptTypes(handlers)}; return {updateCustomPortion, applyAnalysisDraft, analyzePhotos, followUpAnalysis, dispose() { ${teardown} }};`,
    )(
        {post, isAxiosError: axios.isAxiosError}, async (file: string) => `data:${file}`, photoKind, photoLimit,
        selectedPhotos, {value: 'Sauce underneath'}, analysisContext, customMealForm, photoAnalysisError,
        photoAnalysisLoading, subscriptionRequired, {revokeObjectURL: (url: string) => revoked.push(url)},
        {
            loading: (title: string) => {notifications.push(['loading', title]); return 'analysis-toast';},
            error: (title: string) => notifications.push(['error', title]),
            update: (...args: unknown[]) => notifications.push(['update', ...args]),
            dismiss: (id: string) => notifications.push(['dismiss', id]),
        }, analysisFollowUp, analysisFollowUpOpen, analysisFollowUpLoading, analysisFollowUpError,
    );

    return {...controls, photoKind, photoLimit, selectedPhotos, analysisContext, form: customMealForm,
        error: photoAnalysisError, loading: photoAnalysisLoading, subscriptionRequired, revoked, notifications,
        correction: analysisFollowUp, followUpOpen: analysisFollowUpOpen, followUpLoading: analysisFollowUpLoading, followUpError: analysisFollowUpError};
}

const labelAnalysis = {
    id: 'label-analysis',
    draft: {kind: 'nutrition_label', name: null, portion_quantity: 100, portion_unit: 'g',
        calories: 180, protein_g: 5.25, carbs_g: 20.5, fat_g: 8.75},
};

test('ignores an analysis response after its photo editor has unmounted', async () => {
    const requested = Promise.withResolvers<void>();
    const response = Promise.withResolvers<unknown>();
    const controls = photoAnalysisControls(async () => {
        requested.resolve();
        return response.promise;
    });
    const pending = controls.analyzePhotos();
    await requested.promise;
    controls.dispose();
    response.resolve({data: {analysis: labelAnalysis}});
    await pending;

    assert.equal(controls.analysisContext.value, null);
    assert.equal(controls.loading.value, false);
    assert.deepEqual(controls.notifications.at(-1), ['dismiss', 'analysis-toast']);
});

for (const kind of ['meal', 'nutrition_label']) {
    test(`morphs one toast from photo preparation through upload and ${kind} analysis to review`, async () => {
        const controls = photoAnalysisControls(async (_url, _payload, options) => {
            options!.onUploadProgress({progress: 0.5});
            assert.deepEqual(controls.notifications.at(-1), ['update', 'analysis-toast', {title: 'Uploading photo…'}]);
            options!.onUploadProgress({progress: 1});
            return {data: {analysis: labelAnalysis}};
        }, kind);

        await controls.analyzePhotos();

        assert.deepEqual(controls.notifications, [
            ['loading', 'Preparing photo…'],
            ['update', 'analysis-toast', {title: 'Uploading photo…'}],
            ['update', 'analysis-toast', {title: kind === 'meal' ? 'Analyzing photo…' : 'Reading label…'}],
            ['update', 'analysis-toast', {type: 'success', title: kind === 'meal' ? 'Estimate ready to review.' : 'Nutrition label ready to review.', duration: 4000}],
        ]);
    });
}

test('does not start another analysis while one is running or no photo is selected', async () => {
    const controls = photoAnalysisControls(async () => assert.fail('No request should be sent'));
    controls.loading.value = true;

    await controls.analyzePhotos();
    controls.loading.value = false;
    controls.selectedPhotos.value = [];
    await controls.analyzePhotos();

    assert.deepEqual(controls.notifications, [['error', 'Add at least one meal photo.']]);
    assert.equal(controls.error.value, 'Add at least one meal photo.');
});

test('ignores a late upload callback and failed response after the editor closes', async () => {
    const requested = Promise.withResolvers<void>();
    const response = Promise.withResolvers<unknown>();
    let progress: (event: {progress?: number}) => void = () => {};
    const controls = photoAnalysisControls(async (_url, _payload, options) => {
        progress = options!.onUploadProgress;
        requested.resolve();
        return response.promise;
    });
    const pending = controls.analyzePhotos();
    await requested.promise;
    controls.dispose();
    progress({progress: 1});
    response.reject(new Error('Offline'));
    await pending;

    assert.deepEqual(controls.notifications.at(-1), ['dismiss', 'analysis-toast']);
    assert.equal(controls.error.value, '');
});

for (const fails of [false, true]) {
    test(`morphs estimate correction feedback to ${fails ? 'an error' : 'success'}`, async () => {
        const controls = photoAnalysisControls(async () => {
            if (fails) throw new Error('Offline');
            return {data: {analysis: labelAnalysis}};
        });
        controls.applyAnalysisDraft(labelAnalysis);

        await controls.followUpAnalysis();

        assert.deepEqual(controls.notifications, [
            ['loading', 'Updating estimate…'],
            ['update', 'analysis-toast', fails
                ? {type: 'error', title: 'Could not update the estimate.', duration: 6000}
                : {type: 'success', title: 'Estimate updated.', duration: 4000}],
        ]);
        assert.equal(controls.followUpLoading.value, false);
        assert.equal(controls.followUpOpen.value, fails);
    });
}

test('keeps an empty correction open and explains what to enter without sending it', async () => {
    let requests = 0;
    const controls = photoAnalysisControls(async () => {requests++;});
    controls.correction.value = '   ';

    await controls.followUpAnalysis();

    assert.equal(requests, 0);
    assert.equal(controls.followUpOpen.value, true);
    assert.equal(controls.followUpError.value, 'Describe what the estimate got wrong.');
    assert.equal(controls.followUpLoading.value, false);
});

test('accepts one photo for a nutrition label and up to three for a meal', async () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');
    const declaration = source.match(/async function selectPhotos\([^]*?\n\}/)?.[0];
    const limit = source.match(/const photoLimit = ([^\n]+);/)?.[1];
    assert.ok(declaration && limit);
    for (const [kind, expected] of [['nutrition_label', 1], ['meal', 3]] as const) {
        class PhotoInput {
            files = ['first', 'second', 'third', 'fourth'];
            value = 'selected';
        }
        const selectedPhotos = {value: [] as {file: string; preview: string}[]};
        const photoProcessing = {value: false};
        const select = new Function('photoKind', 'computed', 'selectedPhotos', 'photoProcessing', 'HTMLInputElement', 'resizePhoto', 'URL', `
            let disposed = false;
            const props = {active: true};
            const photoAnalysisError = {value: ''};
            const toast = {error() {}};
            const photoLimit = ${limit};
            ${stripTypeScriptTypes(declaration)}
            return selectPhotos;
        `)({value: kind}, (getter: () => number) => ({get value() {return getter();}}), selectedPhotos, photoProcessing, PhotoInput,
            async (file: string) => file, {createObjectURL: (file: string) => `preview-${file}`});
        const input = new PhotoInput();

        await select({target: input});
        await select({target: input});

        assert.equal(selectedPhotos.value.length, expected);
        assert.equal(photoProcessing.value, false);
        assert.equal(input.value, '');
    }
    assert.doesNotMatch(source, /Photo of|name="photo-kind"|setPhotoKind/);
    assert.match(source, /photoKind: 'meal'/);
});

test('reports an unreadable library photo and resets the picker so it can be retried', async () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');
    const declaration = source.match(/async function selectPhotos\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    class PhotoInput {
        files = ['unreadable'];
        value = 'selected';
    }
    const state = {
        photoProcessing: {value: false},
        photoAnalysisError: {value: ''},
        selectedPhotos: {value: []},
        props: {active: true},
    };
    const messages: string[] = [];
    const select = new Function('state', 'HTMLInputElement', 'resizePhoto', 'toast', `
        let disposed = false;
        const photoLimit = {value: 3};
        const {photoProcessing, photoAnalysisError, selectedPhotos, props} = state;
        ${stripTypeScriptTypes(declaration)}
        return selectPhotos;
    `)(state, PhotoInput, async () => {throw new Error('Invalid image');}, {error: (message: string) => messages.push(message)});
    const input = new PhotoInput();

    await select({target: input});

    assert.deepEqual(messages, ['Could not prepare the photo. Try another image.']);
    assert.equal(state.photoProcessing.value, false);
    assert.equal(input.value, '');
    assert.deepEqual(state.selectedPhotos.value, []);

    state.props.active = false;
    await select({target: input});
    assert.equal(messages.length, 1);
});

test('requests label analysis and populates editable printed nutrition without inventing a name', async () => {
    const controls = photoAnalysisControls(async (url, payload) => {
        assert.equal(url, '/meal-analyses');
        assert.equal((payload as {kind: string}).kind, 'nutrition_label');
        assert.deepEqual((payload as {photos: string[]}).photos, ['data:label-file']);
        return {data: {analysis: labelAnalysis}};
    }, 'nutrition_label');

    await controls.analyzePhotos();

    assert.equal(controls.form.name, '');
    assert.equal(controls.form.calories, 180);
    assert.equal(controls.form.protein_g, '5.25');
    assert.equal(controls.form.carbs_g, '20.5');
    assert.equal(controls.form.fat_g, '8.75');
    assert.equal(controls.form.analysis_id, 'label-analysis');
    assert.equal(controls.analysisContext.value.kind, 'nutrition_label');
    assert.equal(controls.loading.value, false);
});

test('keeps subscription errors actionable when AI label scanning requires Buff+', async () => {
    let cloudReads = 0;
    const controls = photoAnalysisControls(async (url, payload) => {
        cloudReads++;
        assert.equal(url, '/meal-analyses');
        assert.equal((payload as {kind: string}).kind, 'nutrition_label');
        throw {isAxiosError: true, response: {data: {code: 'subscription_required'}}};
    }, 'nutrition_label');

    await controls.analyzePhotos();

    assert.equal(cloudReads, 1);
    assert.equal(controls.subscriptionRequired.value, true);
    assert.equal(controls.analysisContext.value, null);
    assert.equal(controls.loading.value, false);
});

test('scales printed calories and macros from the label without accumulating rounding errors', () => {
    const controls = photoAnalysisControls();
    controls.applyAnalysisDraft(labelAnalysis);

    controls.updateCustomPortion(1);
    assert.equal(controls.form.calories, 1.8);
    controls.updateCustomPortion('150');
    assert.equal(controls.form.portion_quantity, 150);
    assert.equal(controls.form.calories, 270);
    assert.equal(controls.form.protein_g, '7.88');
    assert.equal(controls.form.carbs_g, '30.75');
    assert.equal(controls.form.fat_g, '13.13');

    controls.updateCustomPortion('');
    controls.updateCustomPortion(100);
    assert.equal(controls.form.protein_g, '5.25');
    assert.equal(controls.form.calories, 180);
});

test('meal photo drafts keep calculated calories and their editable portion behavior', () => {
    const controls = photoAnalysisControls();
    controls.applyAnalysisDraft(labelAnalysis);
    controls.applyAnalysisDraft({id: 'meal-analysis', draft: {...labelAnalysis.draft, kind: undefined, name: 'Meal'}});
    controls.updateCustomPortion(150);

    assert.equal(controls.form.calories, null);
    assert.equal(controls.analysisContext.value.kind, 'meal');
    assert.equal(controls.form.protein_g, '5.25');
});

test('an unreadable label leaves the draft empty and allows another photo attempt', async () => {
    const controls = photoAnalysisControls(async () => {
        throw {isAxiosError: true, response: {data: {code: 'unreadable_nutrition_label'}}};
    }, 'nutrition_label');

    await controls.analyzePhotos();

    assert.match(controls.error.value, /clearer photo that includes the serving size/);
    assert.equal(controls.analysisContext.value, null);
    assert.equal(controls.loading.value, false);
    assert.equal(controls.subscriptionRequired.value, false);
    assert.deepEqual(controls.notifications.at(-1), ['update', 'analysis-toast', {
        type: 'error', title: controls.error.value, duration: 6000,
    }]);
});

test('shows a live camera for meals and labels with library selection only for meals', async () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');
    const template = source.slice(source.indexOf('<section v-if="photo'), source.indexOf('<PhotoAnalysisLoading'));
    for (const {kind, cameraReady} of [
        {kind: 'nutrition_label', cameraReady: false},
        {kind: 'nutrition_label', cameraReady: true},
        {kind: 'meal', cameraReady: false},
        {kind: 'meal', cameraReady: true},
    ]) {
        const html = await renderToString(createSSRApp({
            template: `<div>${template}</div>`,
            components: {
                Card: {template: '<div><slot /></div>'}, Button: {template: '<button><slot /></button>'},
                Image: {template: '<svg />'}, Textarea: {template: '<textarea />'},
                LoaderCircle: {template: '<svg />'},
            },
            setup: () => ({photo: true, photoKind: kind, analysisContext: null, photoAnalysisLoading: false,
                cameraReady, cameraError: '', captureSequence: 0, photoProcessing: false, photoAnalysisError: '',
                subscriptionRequired: false, embedded: true, selectedPhotos: [], photoLimit: 3, photoNote: '', photoNoteId: 'meal-note',
                capturePhoto() {}, startPhotoCamera() {}, selectPhotos() {}, analyzePhotos() {},
            }),
        }));
        assert.equal(html.includes('<video'), true);
        assert.match(html, new RegExp(`<video[^>]*opacity-${cameraReady ? '100' : '0'}`));
        assert.equal(html.includes('Opening camera…'), !cameraReady);
        assert.equal(html.includes('Capture nutrition label'), kind === 'nutrition_label');
        assert.equal(html.includes('Capture meal photo'), kind === 'meal');
        assert.equal(html.includes('Choose photo'), kind === 'meal');
        assert.equal(html.includes('type="file"'), kind === 'meal');
    }
});

function photoCameraControls(getUserMedia: (constraints: unknown) => Promise<unknown>, kind = 'nutrition_label') {
    const source = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');
    const declarations = source.slice(source.indexOf('function stopPhotoCamera('), source.indexOf('async function selectPhotos('));
    const video = {value: {srcObject: null, play: async () => {}, videoWidth: 1920, videoHeight: 1080}};
    const ready = {value: true};
    const error = {value: ''};
    const processing = {value: false};
    const captureSequence = {value: 0};
    const analysisError = {value: ''};
    const captureErrors: string[] = [];
    const photos = {value: [{preview: 'old-preview', file: new File([], 'old.jpg')}]};
    const revoked: string[] = [];
    let analyses = 0;
    const canvas = {width: 0, height: 0, getContext: () => ({drawImage() {}}),
        toBlob: (callback: (blob: Blob) => void) => callback(new Blob(['photo'], {type: 'image/jpeg'}))};
    const controls = new Function('navigator', 'nextTick', 'cameraVideo', 'cameraReady', 'cameraError',
        'photoProcessing', 'photoAnalysisError', 'selectedPhotos', 'props', 'document', 'resizePhoto', 'URL', 'analyzePhotos', 'photoKind', 'photoLimit', 'captureSequence', 'toast', 'animateCapturedPhoto', `
        let disposed = false; let cameraStream = null; let cameraAttempt = 0; let captureAnimation = null;
        ${stripTypeScriptTypes(declarations)}
        return {startPhotoCamera, stopPhotoCamera, capturePhoto};
    `)({mediaDevices: {getUserMedia}}, async () => {}, video, ready, error, processing, analysisError, photos,
        {active: true}, {createElement: () => canvas}, async (file: File) => file,
        {revokeObjectURL: (url: string) => revoked.push(url), createObjectURL: () => 'captured-preview'},
        async () => {analyses++;}, {value: kind}, {value: kind === 'meal' ? 3 : 1}, captureSequence, {error: (message: string) => captureErrors.push(message)}, async () => {});
    return {...controls, video, ready, error, processing, captureSequence, analysisError, captureErrors, photos, revoked, canvas, analyses: () => analyses};
}

test('requests the rear camera without audio and releases it when capture closes', async () => {
    let stopped = false;
    const stream = {getTracks: () => [{stop: () => {stopped = true;}}]};
    const controls = photoCameraControls(async (constraints) => {
        assert.deepEqual(constraints, {audio: false, video: {facingMode: {ideal: 'environment'}, width: {ideal: 1920}, height: {ideal: 1080}}});
        return stream;
    });
    await controls.startPhotoCamera();
    assert.equal(controls.video.value.srcObject, stream);
    controls.stopPhotoCamera();
    assert.equal(stopped, true);
    assert.equal(controls.video.value.srcObject, null);
    assert.equal(controls.ready.value, false);
});

test('releases camera permission granted after the capture screen closes', async () => {
    const pending = Promise.withResolvers<unknown>();
    let stopped = false;
    const controls = photoCameraControls(() => pending.promise);
    const opening = controls.startPhotoCamera();
    await Promise.resolve();
    controls.stopPhotoCamera();
    pending.resolve({getTracks: () => [{stop: () => {stopped = true;}}]});
    await opening;
    assert.equal(stopped, true);
    assert.equal(controls.video.value.srcObject, null);
});

test('shows camera permission feedback and can retry', async () => {
    let attempts = 0;
    const controls = photoCameraControls(async () => {
        if (++attempts === 1) throw new DOMException('Denied', 'NotAllowedError');
        return {getTracks: () => []};
    });
    await controls.startPhotoCamera();
    assert.equal(controls.error.value, 'Allow camera access to scan a nutrition label.');
    await controls.startPhotoCamera();
    assert.equal(controls.error.value, '');
    assert.ok(controls.video.value.srcObject);
});

test('captures one full camera frame and reads it immediately, replacing an unsuccessful label photo', async () => {
    const controls = photoCameraControls(async () => ({}));
    await controls.capturePhoto();
    assert.equal(controls.canvas.width, 1920);
    assert.equal(controls.canvas.height, 1080);
    assert.equal(controls.photos.value.length, 1);
    assert.equal(controls.photos.value[0].file.name, 'nutrition-label.jpg');
    assert.deepEqual(controls.revoked, ['old-preview']);
    assert.equal(controls.analyses(), 1);
    assert.equal(controls.processing.value, false);

    controls.ready.value = false;
    await controls.capturePhoto();
    assert.equal(controls.analyses(), 1);
});

test('adds captured meal angles to the existing photos and waits for explicit analysis', async () => {
    const controls = photoCameraControls(async () => ({}), 'meal');

    await controls.capturePhoto();
    await controls.capturePhoto();

    assert.equal(controls.photos.value.length, 3);
    assert.equal(controls.photos.value[0].preview, 'old-preview');
    assert.equal(controls.photos.value[1].file.name, 'meal-2.jpg');
    assert.equal(controls.photos.value[2].file.name, 'meal-3.jpg');
    assert.deepEqual(controls.revoked, []);
    assert.equal(controls.analyses(), 0);
    assert.equal(controls.processing.value, false);
    assert.equal(controls.captureSequence.value, 2);

    await controls.capturePhoto();
    assert.equal(controls.photos.value.length, 3);
    assert.equal(controls.captureSequence.value, 2);

    controls.stopPhotoCamera();
    assert.equal(controls.captureSequence.value, 0);
});

test('keeps captured meal photos when another capture fails', async () => {
    const controls = photoCameraControls(async () => ({}), 'meal');
    controls.canvas.toBlob = () => {throw new Error('Camera capture failed');};

    await controls.capturePhoto();

    assert.equal(controls.photos.value.length, 1);
    assert.equal(controls.photos.value[0].preview, 'old-preview');
    assert.equal(controls.analysisError.value, 'Could not take the photo. Try again.');
    assert.deepEqual(controls.captureErrors, ['Could not take the photo. Try again.']);
    assert.equal(controls.processing.value, false);
    assert.equal(controls.captureSequence.value, 0);
});

test('offers meal photo library selection when camera permission is denied', async () => {
    const controls = photoCameraControls(async () => {throw new DOMException('Denied', 'NotAllowedError');}, 'meal');

    await controls.startPhotoCamera();

    assert.equal(controls.error.value, 'Allow camera access to take meal photos, or choose a photo instead.');
    assert.equal(controls.ready.value, false);
});

function captureMotionControls({appReduced = false, systemReduced = false} = {}) {
    const source = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');
    const declaration = source.slice(source.indexOf('async function animateCapturedPhoto('), source.indexOf('function stopPhotoCamera('));
    const finished = Promise.withResolvers<void>();
    const calls: {frames: Keyframe[]; options: KeyframeAnimationOptions}[] = [];
    const selectors: string[] = [];
    const style = {zIndex: '', removeProperty() {this.zIndex = '';}};
    const thumbnail = {
        style, decode: async () => {},
        getBoundingClientRect: () => ({left: 20, top: 500, width: 64, height: 64}),
        animate(frames: Keyframe[], options: KeyframeAnimationOptions) {
            calls.push({frames, options});
            return {finished: finished.promise, cancel: () => finished.reject(new DOMException('Cancelled', 'AbortError'))};
        },
    };
    const viewfinder = {value: {
        querySelector(selector: string) {selectors.push(selector); return thumbnail;},
        getBoundingClientRect: () => ({left: 0, top: 0, width: 400, height: 600}),
    }};
    const controls = new Function('nextTick', 'props', 'document', 'window', 'cameraViewfinder', 'getComputedStyle', `
        let cameraAttempt = 0; let disposed = false; let captureAnimation = null;
        ${stripTypeScriptTypes(declaration)}
        return {animateCapturedPhoto, close() {cameraAttempt++; captureAnimation?.cancel();}};
    `)(async () => {}, {active: true}, {documentElement: {hasAttribute: () => appReduced}},
        {matchMedia: () => ({matches: systemReduced})}, viewfinder,
        () => ({getPropertyValue: () => 'cubic-bezier(0.77, 0, 0.175, 1)'}));
    return {...controls, calls, selectors, style, finished};
}

test('moves the captured photo from the viewfinder centre into its own thumbnail slot', async () => {
    const controls = captureMotionControls();
    const transfer = controls.animateCapturedPhoto(2);
    await new Promise(resolve => setImmediate(resolve));

    assert.deepEqual(controls.selectors, ['[data-photo-slot="2"] img']);
    assert.equal(controls.calls[0].frames[0].transform, 'translate(148px, -232px) scale(3.75)');
    assert.deepEqual(controls.calls[0].frames.at(-1), {transform: 'none', opacity: 1});
    assert.equal(controls.style.zIndex, '20');
    controls.finished.resolve();
    await transfer;
    assert.equal(controls.style.zIndex, '');
});

test('leaves the thumbnail static for either reduced-motion preference', async () => {
    for (const preference of [{appReduced: true}, {systemReduced: true}]) {
        const controls = captureMotionControls(preference);

        await controls.animateCapturedPhoto(1);

        assert.deepEqual(controls.calls, []);
    }
});

test('closing the camera cancels the photo transfer and restores the thumbnail', async () => {
    const controls = captureMotionControls();
    const transfer = controls.animateCapturedPhoto(1);
    await new Promise(resolve => setImmediate(resolve));

    controls.close();
    await transfer;

    assert.equal(controls.style.zIndex, '');
});
