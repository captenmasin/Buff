import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {stripTypeScriptTypes} from 'node:module';
import {computed, createSSRApp, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';

const addPageSource = readFileSync(new URL('../resources/js/Components/Add/FoodEntrySheet.vue', import.meta.url), 'utf8');

const scannerDrawer = addPageSource.match(/<AppSheet\s+[^>]*:open="webScannerOpen \|\| foodAddSheetOpen"[\s\S]*?<\/AppSheet>/)?.[0] ?? '';

test('keeps nutrition label capture in the main chooser and only barcode actions in the scanner', async () => {
    const chooser = readFileSync(new URL('../resources/js/Components/Add/AddChooser.vue', import.meta.url), 'utf8');
    assert.match(chooser, /kind: 'nutrition_label'/);
    assert.doesNotMatch(scannerDrawer, /Nutrition label|startNutritionLabel/);
    const start = scannerDrawer.indexOf('<div v-if="manualBarcodeOpen ||');
    const template = scannerDrawer.slice(start, scannerDrawer.indexOf('</div>', start) + '</div>'.length);
    assert.ok(start >= 0);

    for (const [manualBarcodeOpen, lookupLoading, lookupError, label] of [
        [false, false, '', 'Type barcode'], [true, false, '', 'Use camera'],
        [true, false, 'No food found.', 'Use camera'], [false, true, '', null], [false, false, 'No food found.', null],
    ] as const) {
        const html = await renderToString(createSSRApp({
            template,
            components: {Button: {template: '<button><slot /></button>'}, Keyboard: {template: '<svg />'}, ScanBarcode: {template: '<svg />'}},
            setup: () => ({manualBarcodeOpen, lookupLoading, lookupError, showManualBarcodeInput: () => {}, startWebScan: () => {}}),
        }));
        if (label) {
            assert.ok(html.includes(label));
            assert.equal(html.match(/<button\b/g)?.length, 1);
        } else assert.doesNotMatch(html, /<button\b/);
    }
});

test('opens only for scanning or food review without a standalone search view', () => {
    const declaration = addPageSource.match(/const opened = computed\([^]*?;\n/)![0];
    const webScannerOpen = ref(false), foodAddSheetOpen = ref(false);
    const opened = new Function('computed', 'webScannerOpen', 'foodAddSheetOpen', `${declaration}; return opened;`)(computed, webScannerOpen, foodAddSheetOpen);

    assert.equal(opened.value, false);
    webScannerOpen.value = true;
    assert.equal(opened.value, true);
    webScannerOpen.value = false;
    foodAddSheetOpen.value = true;
    assert.equal(opened.value, true);
    foodAddSheetOpen.value = false;
    assert.equal(opened.value, false);
    assert.doesNotMatch(addPageSource, /FoodSearchPanel|openSearch|searchOpen|food-search-title/);
});

test('dismisses food review only after a successful save', () => {
    for (const method of ['addBarcodeMeal', 'addPreviousMeal']) {
        const declaration = addPageSource.match(new RegExp(`function ${method}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration);
        let closes = 0;
        let onSuccess: (() => void) | undefined;
        const post = (...args: any[]) => {onSuccess = args.at(-1).onSuccess;};
        const submit = new Function('barcodeMealForm', 'selectedMealType', 'hapticImpact', 'dismissLoggingSheet', 'selectedPreviousMeal', 'props', 'previousMealHasPortion', 'previousMealPortionQuantity', 'previousMealPortionUnit', 'router', `${stripTypeScriptTypes(declaration)}; return ${method};`)(
            {post}, ref('lunch'), () => {}, () => {closes++;}, ref({id: 'previous'}), {date: '2026-12-02'}, ref(false), ref(100), ref('g'), {post},
        );

        submit();
        assert.equal(closes, 0);
        assert.ok(onSuccess);
        onSuccess();
        assert.equal(closes, 1);
    }
});

test('opens the scanner in a dismissible bottom drawer', () => {
    assert.match(scannerDrawer, /variant="drawer"\s+viewport[^>]*@close="dismissLoggingSheet"/);
    assert.match(scannerDrawer, /aria-label="Close scanner"[^>]*@click="dismissLoggingSheet"/);
    assert.match(scannerDrawer, /:labelled-by="webScannerOpen && !foodAddSheetOpen \? 'barcode-scanner-title' : 'food-add-title'"/);
    assert.doesNotMatch(addPageSource, /<DialogRoot :open="webScannerOpen"/);
});

test('replaces the viewfinder with a full-height food review below the scanner header', () => {
    assert.match(scannerDrawer, /bg-brand-night text-brand-white[^>]*>\s*<video/);
    assert.match(scannerDrawer, /aspect-\[5\/3\].*rounded-2xl/);
    assert.match(scannerDrawer, /v-if="scannerFrame" :src="scannerFrame"/);
    assert.match(scannerDrawer, /Barcode found[\s\S]*id="food-add-title"/);
    assert.match(scannerDrawer, /scanner-camera-background absolute inset-0 isolate overflow-hidden bg-brand-night/);
    assert.match(scannerDrawer, /scanner-viewfinder pointer-events-none relative z-10 min-h-0 flex-1/);
    assert.match(scannerDrawer, /v-if="webScannerOpen && !foodAddSheetOpen && !manualBarcodeOpen && \(!scannedCode \|\| scannerFrame\)" class="scanner-viewfinder/);
    assert.match(scannerDrawer, /<header v-if="webScannerOpen" class="relative z-20 flex shrink-0/);
    assert.match(scannerDrawer, /absolute inset-x-0 top-1\/2 -translate-y-1\/2 px-10/);
    assert.doesNotMatch(scannerDrawer, /top-\[44%\]/);
    assert.match(scannerDrawer, /relative z-10 mt-auto[^"\n]*rounded-t-3xl bg-popover/);
    assert.match(scannerDrawer, /v-if="selectedPreviousMeal \|\| product"[^>]*class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"/);
    assert.doesNotMatch(scannerDrawer, /max-h-\[56%\]/);
    assert.match(scannerDrawer, /shrink-0 space-y-5 pb-5/);
    assert.match(scannerDrawer, /mt-auto shrink-0 bg-popover[\s\S]*Add \{\{ activeFoodCalories \}\} kcal/);
});

test('freezes the last frame before releasing the camera and looks up a barcode once', () => {
    const declaration = addPageSource.match(/function acceptBarcode\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const events: string[] = [];
    const scannerFrame = ref(null);
    const accept = new Function('scannerFrame', 'captureScannerFrame', 'stopScannerCapture', 'hapticImpact', 'lookup', 'ref', `
        const scannedCode = ref(''), barcode = ref(''), lookupLoading = ref(false), webScannerOpen = ref(true);
        ${stripTypeScriptTypes(declaration)}
        return acceptBarcode;
    `)(scannerFrame, () => {events.push('capture'); return 'frame';}, () => events.push('stop'), () => {}, (code: string) => events.push(code), ref);

    accept('12345678');
    accept('87654321');

    assert.deepEqual(events, ['capture', 'stop', '12345678']);
    assert.equal(scannerFrame.value, 'frame');
});

test('keeps manual entry on failure and reviews a successful lookup within the scanner', async () => {
    const declaration = addPageSource.match(/async function lookup\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    for (const fails of [true, false]) {
        const state = {lookupError: ref(''), lookupLoading: ref(false), selectedPreviousMeal: ref(null), product: ref<{id: string} | null>(null), portionOptions: ref([]), barcode: ref('12345678'), manualBarcodeOpen: ref(true), barcodeMealForm: {clearErrors() {}}, scannedCode: ref(''), selectedPortionKey: ref('')};
        const lookup = new Function('state', 'axios', 'responseErrorMessage', 'hapticImpact', 'selectPortion', `
            let barcodeLookup = null;
            const {lookupError, lookupLoading, selectedPreviousMeal, product, portionOptions, barcode, manualBarcodeOpen, barcodeMealForm, scannedCode, selectedPortionKey} = state;
            ${stripTypeScriptTypes(declaration)}
            return lookup;
        `)(state, {post: async () => {
            if (fails) throw new Error('Lookup failed');
            return {data: {product: {id: 'product', barcode: '12345678', nutrition_unit: 'g'}, portion_options: []}};
        }}, () => 'Try another barcode.', () => {}, () => {});
        await lookup();
        assert.equal(state.manualBarcodeOpen.value, fails);
        assert.equal(state.lookupLoading.value, false);
        assert.equal(state.lookupError.value, fails ? 'Try another barcode.' : '');
        assert.equal(state.barcode.value, '12345678');
        assert.equal(state.product.value?.id ?? null, fails ? null : 'product');
        assert.equal(state.scannedCode.value, fails ? '' : '12345678');
    }
});

test('aborts a pending lookup when closing and ignores its late result', async () => {
    const lookupSource = addPageSource.match(/async function lookup\([^]*?\n\}/)?.[0];
    const stopSource = addPageSource.match(/function stopWebScan\([^]*?\n\}/)?.[0];
    assert.ok(lookupSource && stopSource);
    const response = Promise.withResolvers<unknown>();
    let signal: AbortSignal | undefined;
    const controls = new Function('axios', 'ref', 'stopScannerCapture', `
        const lookupLoading = ref(false), lookupError = ref(''), selectedPreviousMeal = ref(null), product = ref(null);
        const barcode = ref('12345678'), scannedCode = ref('12345678'), scannerFrame = ref('frame');
        const webScannerOpen = ref(true), manualBarcodeOpen = ref(false);
        let barcodeLookup = null;
        ${stripTypeScriptTypes(lookupSource)}
        ${stripTypeScriptTypes(stopSource)}
        return {lookup, stopWebScan, product, scannerFrame, webScannerOpen, lookupLoading};
    `)({post: (_path: string, _body: unknown, options: {signal: AbortSignal}) => {
        signal = options.signal;
        return response.promise;
    }}, ref, () => {});

    const pending = controls.lookup();
    controls.stopWebScan();
    response.resolve({data: {product: {id: 'late-product', barcode: '12345678'}, portion_options: []}});
    await pending;

    assert.equal(signal?.aborted, true);
    assert.equal(controls.product.value, null);
    assert.equal(controls.scannerFrame.value, null);
    assert.equal(controls.webScannerOpen.value, false);
    assert.equal(controls.lookupLoading.value, false);
});

test('stops a late camera stream and preserves manual entry when camera access settles', async () => {
    const declaration = addPageSource.match(/async function startWebScan\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    for (const fails of [false, true]) {
        let settle: (value?: unknown) => void = () => {};
        const camera = new Promise((resolve, reject) => {settle = fails ? reject : resolve;});
        const requested = Promise.withResolvers<void>();
        let stopped = false;
        const state = {cameraError: ref(''), scannerStarting: ref(false), webScannerOpen: ref(false), scannerAttempt: ref(0), webScannerVideo: ref({}), manualBarcodeOpen: ref(false), webScannerControls: ref(null)};
        const source = stripTypeScriptTypes(declaration)
            .replace("import('@zxing/browser')", 'Promise.resolve({BrowserMultiFormatReader: class { constructor() { throw new Error("Unexpected reader"); } }})')
            .replace("import('@zxing/library')", 'Promise.resolve({})');
        const start = new Function('state', 'navigator', 'nextTick', 'stopWebScan', 'cameraErrorMessage', 'showManualBarcodeInput', `
            let webScannerStream = null;
            const {cameraError, scannerStarting, webScannerOpen, scannerAttempt, webScannerVideo, webScannerControls} = state;
            ${source}
            return startWebScan;
        `)(state, {mediaDevices: {getUserMedia: () => {
            requested.resolve();
            return camera;
        }}}, async () => {}, () => {state.webScannerOpen.value = false;}, () => 'Camera unavailable', () => assert.fail('A superseded camera request changed the screen'));
        const pending = start();
        await requested.promise;
        state.scannerAttempt.value++;
        state.scannerStarting.value = false;
        state.manualBarcodeOpen.value = true;
        settle(fails ? new Error('Denied') : {getTracks: () => [{stop: () => {stopped = true;}}]});
        await pending;
        assert.equal(state.manualBarcodeOpen.value, true);
        assert.equal(state.webScannerOpen.value, true);
        assert.equal(state.cameraError.value, '');
        assert.equal(state.scannerStarting.value, false);
        assert.equal(stopped, !fails);
    }
});

test('dismisses the camera and its review together', () => {
    const declaration = addPageSource.match(/function closeLoggingSheet\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const webScannerOpen = ref(true);
    const events: string[] = [];
    const close = new Function('webScannerOpen', 'stopWebScan', 'closeFoodAddSheet', `${stripTypeScriptTypes(declaration)}; return closeLoggingSheet;`)(
        webScannerOpen,
        () => {webScannerOpen.value = false; events.push('stop camera');},
        () => events.push('clear review'),
    );
    close();
    assert.equal(webScannerOpen.value, false);
    assert.deepEqual(events, ['stop camera', 'clear review']);

    events.length = 0;
    close();
    assert.deepEqual(events, ['clear review']);
});
