import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {createSSRApp, h, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';

const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
const entry = readFileSync(new URL('../resources/js/Components/Add/FoodEntrySheet.vue', import.meta.url), 'utf8');

function declaration(source: string, name: string) {
    const match = source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
    assert.ok(match, name);
    return stripTypeScriptTypes(match);
}

test('renders an accessible back button with caller disabled state', async () => {
    const source = readFileSync(new URL('../resources/js/Components/BackButton.vue', import.meta.url), 'utf8');
    const BackButton = {
        template: source.split('<template>')[1].split('</template>')[0],
        components: {
            Button: {template: '<button><slot /></button>'},
            ChevronLeft: {template: '<svg />'},
        },
    };
    for (const disabled of [false, true]) {
        const html = await renderToString(createSSRApp({render: () => h(BackButton, {'aria-label': 'Back to food search', disabled})}));
        assert.match(html, /type="button"/);
        assert.match(html, /aria-label="Back to food search"/);
        assert.match(html, /aria-hidden="true"/);
        assert.equal(/\sdisabled(?:[\s>]|="")/.test(html), disabled);
    }
});

test('returns from food editors and photos to their originating dialog or Add options', () => {
    for (const hasParent of [false, true]) {
        const events: unknown[] = [];
        const parent = hasParent ? () => events.push('parent') : null;
        const photoBusy = ref(false), photoDrawerOpen = ref(false);
        const controls = new Function('barcodeScanner', 'foodEditor', 'page', 'hapticImpact', 'openAddDrawer', 'photoBusy', 'photoDrawerOpen', 'photoContext', 'photoSession', 'barcodeDate', `
            let foodEditorReturn = null, photoReturn = null;
            const photoReviewing = {value: false};
            ${['openFoodEditor', 'backFromFoodEditor', 'openPhotoMeal', 'closePhotoMeal', 'backFromPhotoMeal'].map(name => declaration(shell, name)).join('\n')}
            return {openFoodEditor, backFromFoodEditor, openPhotoMeal, backFromPhotoMeal};
        `)(
            {value: {suspendLoggingSheet: () => parent}},
            {value: {open: (mode: string, meal: string) => events.push([mode, meal])}},
            {props: {}}, () => {}, () => events.push('add'), photoBusy, photoDrawerOpen, ref(null), ref(0), ref('2026-12-02'),
        );

        for (const mode of ['custom', 'recipe']) {
            controls.openFoodEditor(mode, 'lunch');
            controls.backFromFoodEditor();
            assert.deepEqual(events.splice(0), [[mode, 'lunch'], hasParent ? 'parent' : 'add']);
        }
        controls.openPhotoMeal('dinner');
        photoBusy.value = true;
        controls.backFromPhotoMeal();
        assert.equal(photoDrawerOpen.value, true);
        assert.deepEqual(events, []);
        photoBusy.value = false;
        controls.backFromPhotoMeal();
        assert.equal(photoDrawerOpen.value, false);
        assert.deepEqual(events, [hasParent ? 'parent' : 'add']);
    }
    assert.match(shell, /@back="backFromFoodEditor"/);
    assert.match(shell, /<BackButton :disabled="photoBusy" @click="backFromPhotoMeal"/);
});

test('resumes scanning after leaving an editor only when the scanner was open', () => {
    for (const origin of ['scanner', 'none']) {
        const events: unknown[] = [];
        const suspend = new Function('webScannerOpen', 'closeLoggingSheet', 'startScan', `
            ${declaration(entry, 'suspendLoggingSheet')}
            return suspendLoggingSheet;
        `)(ref(origin === 'scanner'), () => events.push('close'), () => events.push('scan'));

        const resume = suspend();
        if (origin === 'none') {
            assert.equal(resume, null);
            assert.deepEqual(events, []);
        } else {
            assert.deepEqual(events, ['close']);
            resume();
            assert.deepEqual(events, ['close', 'scan']);
        }
    }
});

test('backs out of scanning to Add options without interrupting a save', () => {
    const events: string[] = [];
    const form = {processing: true};
    const back = new Function('barcodeMealForm', 'closeLoggingSheet', 'openAddDrawer', 'foodAddSheetOpen', 'webScannerOpen', `${declaration(entry, 'back')}; return back;`)(form, () => events.push('close'), () => events.push('add'), ref(false), ref(false));

    back();
    assert.deepEqual(events, []);
    form.processing = false;
    back();
    assert.deepEqual(events, ['close', 'add']);
    assert.match(entry, /aria-label="Back to Add options"/);
    assert.match(entry, /:aria-label="foodAddSheetOpen \? 'Back to scanner' : 'Back to Add options'"/);
});
