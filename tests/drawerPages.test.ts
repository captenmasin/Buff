import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {computed, createSSRApp, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';

const sheet = readFileSync(new URL('../resources/js/Components/AppSheet.vue', import.meta.url), 'utf8');
const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');

function declaration(source: string, name: string): string {
    const match = source.match(new RegExp(`function ${name}\\([^]*?\\n}`));
    assert.ok(match, name);
    return stripTypeScriptTypes(match[0]);
}

test('renders a detail as a page inside the existing modal without another backdrop or focus trap', async () => {
    const start = sheet.indexOf('<Transition v-if="inline"');
    const template = sheet.slice(start, sheet.indexOf('</Transition>', start) + '</Transition>'.length);
    for (const open of [false, true]) {
        const html = await renderToString(createSSRApp({
            template,
            setup: () => ({inline: true, open, labelledBy: 'details', viewport: true, props: {class: ''}, cn: (...classes: string[]) => classes.join(' '), leaveInlinePage: () => {}, restoreInlineFocus: () => {}}),
        }));
        assert.doesNotMatch(html, /role="dialog"|aria-modal|sheet-overlay/);
        if (open) {
            assert.match(html, /<section[^>]*aria-labelledby="details"[^>]*data-state="open"/);
            assert.match(html, /absolute inset-0/);
        } else {
            assert.doesNotMatch(html, /<section/);
        }
    }
});

test('only moves logging pages into Add once the drawer content exists', () => {
    const addDrawerOpen = ref(false), addDrawerContent = ref<unknown>(null);
    const expression = shell.match(/const inlineAddPages = computed\([^]*?;\n/)![0];
    const inline = new Function('computed', 'addDrawerOpen', 'addDrawerContent', `${expression}; return inlineAddPages;`)(computed, addDrawerOpen, addDrawerContent);

    assert.equal(inline.value, false);
    addDrawerOpen.value = true;
    assert.equal(inline.value, false);
    addDrawerContent.value = {};
    assert.equal(inline.value, true);
    addDrawerOpen.value = false;
    assert.equal(inline.value, false);
    assert.match(shell, /<Teleport :to="addDrawerContent \?\? 'body'" :disabled="!inlineAddPages"/);
    assert.match(shell, /:inert="addDetailOpen \|\| undefined"/);
});

test('keeps the Add drawer handle over the scanner without reserving a top strip', () => {
    assert.match(styles, /\.add-navigation-drawer:has\(\.barcode-scanner-drawer\)\s*\{\s*padding-top: 0;/);
    assert.match(styles, /\.barcode-scanner-drawer \[data-drawer-handle\],\s*\.add-navigation-drawer:has\(\.barcode-scanner-drawer\) > \[data-drawer-handle\]\s*\{\s*position: absolute;\s*inset: 0 0 auto;\s*z-index: 20;/);
    assert.match(styles, /\.add-navigation-drawer:has\(\.barcode-scanner-drawer\) > \[data-drawer-handle\] > \[aria-hidden\]\s*\{[^}]*background: rgb\(255 255 255 \/ 0\.5\);/);
});

test('marks an exiting page inert and closed so it cannot consume a second Back action', () => {
    class Panel {inert = false; dataset = {state: 'open'};}
    const panel = new Panel();
    const leave = new Function('HTMLElement', `${declaration(sheet, 'leaveInlinePage')}; return leaveInlinePage;`)(Panel);

    leave(panel);

    assert.equal(panel.inert, true);
    assert.equal(panel.dataset.state, 'closed');
});

test('restores focus to the triggering action only when that action is still available', () => {
    for (const [connected, inert, expected] of [[true, false, 1], [true, true, 0], [false, false, 0]] as const) {
        let focused = 0;
        const trigger = {isConnected: connected, closest: () => inert, focus: () => focused++};
        const restore = new Function('inlineTrigger', `${declaration(sheet, 'restoreInlineFocus')}; return restoreInlineFocus;`)(trigger);
        restore();
        assert.equal(focused, expected);
    }
});

test('focuses the page heading without removing search inputs from the tab order', () => {
    for (const tagName of ['H2', 'INPUT']) {
        let focused = 0;
        const target = {tagName, tabIndex: 0, focus: () => focused++};
        const focus = new Function('document', 'props', `${declaration(sheet, 'focusInlinePage')}; return focusInlinePage;`)({getElementById: () => target}, {labelledBy: 'details'});
        focus();
        assert.equal(focused, 1);
        assert.equal(target.tabIndex, tagName === 'H2' ? -1 : 0);
    }
});

test('closes embedded pages before releasing the parent drawer so standalone sheets cannot reopen', () => {
    const events: string[] = [];
    const addDrawerOpen = ref(true), drawerHistoryActive = ref(true), photoDrawerOpen = ref(true), workoutDrawerOpen = ref(true);
    const close = new Function('addDrawerOpen', 'drawerHistoryActive', 'barcodeScanner', 'foodEditor', 'photoDrawerOpen', 'workoutDrawerOpen', `${declaration(shell, 'closeDrawerImmediately')}; return closeDrawerImmediately;`)(
        addDrawerOpen, drawerHistoryActive, {value: {closeLoggingSheet: () => {assert.equal(addDrawerOpen.value, true); events.push('food');}}}, {value: {close: () => {assert.equal(addDrawerOpen.value, true); events.push('editor');}}}, photoDrawerOpen, workoutDrawerOpen,
    );

    close();

    assert.deepEqual(events, ['food', 'editor']);
    assert.equal(photoDrawerOpen.value, false);
    assert.equal(workoutDrawerOpen.value, true);
    assert.equal(addDrawerOpen.value, false);
    assert.equal(drawerHistoryActive.value, false);
});

test('slides forward from the right and reverses that path on Back with reduced motion support', () => {
    assert.match(styles, /\.drawer-page-enter-from,\s*\.drawer-page-leave-to\s*\{\s*transform: translateX\(100%\)/);
    assert.match(styles, /transition: transform 250ms var\(--ease-out\)/);
    assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[^]*?\.drawer-page-leave-to\s*\{\s*transform: none;\s*opacity: 0/);
    assert.match(styles, /html\[data-reduce-motion\] \.drawer-page-enter-from,[^]*?transform: none/);
});

test('keeps form buttons and the safe-area inset inside the scrollable page', () => {
    const editor = readFileSync(new URL('../resources/js/Components/Add/FoodEditorSheet.vue', import.meta.url), 'utf8');
    for (const source of [shell, editor]) {
        assert.match(source, /overflow-y-auto overscroll-contain pb-\(--drawer-bottom-padding\)/);
    }
    assert.match(sheet, /viewport \? 'mx-auto overflow-hidden pb-0'/);
    assert.match(styles, /\.drawer-page \{\s*height: 100%;\s*max-height: 100%/);
});

test('dismissing or saving a food detail closes the entire flow while Back only reveals Add', () => {
    const entry = readFileSync(new URL('../resources/js/Components/Add/FoodEntrySheet.vue', import.meta.url), 'utf8');
    const events: string[] = [];
    const dismiss = new Function('closeLoggingSheet', 'emit', `${declaration(entry, 'dismissLoggingSheet')}; return dismissLoggingSheet;`)(() => events.push('reset food'), (event: string) => events.push(event));

    dismiss();

    assert.deepEqual(events, ['reset food', 'dismiss']);
    assert.equal(entry.match(/onSuccess: dismissLoggingSheet/g)?.length, 2);
    assert.equal(shell.match(/@dismiss="inlineAddPages && closeAddDrawer\(\)"/g)?.length, 2);
    assert.doesNotMatch(declaration(entry, 'back'), /dismissLoggingSheet/);
});

test('uses the same Back action for Android and the visible food, editor, and photo controls', () => {
    const entry = readFileSync(new URL('../resources/js/Components/Add/FoodEntrySheet.vue', import.meta.url), 'utf8');
    const editor = readFileSync(new URL('../resources/js/Components/Add/FoodEditorSheet.vue', import.meta.url), 'utf8');
    for (const [source, handler] of [[entry, 'back'], [editor, 'back'], [shell, 'backFromPhotoMeal']]) {
        assert.match(source, new RegExp(`<AppSheet[^>]*@back="${handler}"`));
        assert.match(source, new RegExp(`<BackButton[^>]*@click="${handler}"`));
    }
    assert.equal(entry.match(/<BackButton[^>]*@click="back"/g)?.length, 2);
});

test('dismisses workouts independently, blocks dismissal while saving, and closes after completion', () => {
    const workoutDrawerOpen = ref(true), workoutBusy = ref(true), drawerHistoryActive = ref(true);
    let closed = 0;
    const declarations = ['finishWorkout', 'dismissWorkout'].map(name => declaration(shell, name)).join('\n');
    const controls = new Function('workoutDrawerOpen', 'workoutBusy', 'drawerHistoryActive', 'closeAddDrawer', `${declarations}; return {finishWorkout, dismissWorkout};`)(workoutDrawerOpen, workoutBusy, drawerHistoryActive, () => closed++);

    controls.dismissWorkout();
    assert.equal(workoutDrawerOpen.value, true);
    assert.equal(closed, 0);
    workoutBusy.value = false;
    controls.dismissWorkout();
    assert.equal(workoutDrawerOpen.value, false);
    assert.equal(closed, 0);
    assert.equal(drawerHistoryActive.value, true);
    workoutDrawerOpen.value = true;
    controls.dismissWorkout();
    assert.equal(workoutDrawerOpen.value, false);
    assert.equal(drawerHistoryActive.value, true);
    workoutDrawerOpen.value = true;
    controls.finishWorkout();
    assert.equal(workoutDrawerOpen.value, false);
    assert.equal(closed, 0);
    assert.equal(drawerHistoryActive.value, true);
    const workoutSheet = shell.match(/<AppSheet\s+:open="workoutDrawerOpen"[^]*?<\/AppSheet>/)?.[0];
    assert.ok(workoutSheet);
    assert.match(workoutSheet, /variant="drawer"/);
    assert.doesNotMatch(workoutSheet, /\binline\b|<BackButton/);
    assert.ok(shell.indexOf(workoutSheet) > shell.indexOf('</Teleport>'));
    assert.match(shell, /<WorkoutEditor[^>]*:date="workoutDate"[^>]*@busy="workoutBusy = \$event"[^>]*@saved="finishWorkout"/);
});

test('backs out of food review to its scanner or Add card', () => {
    const entry = readFileSync(new URL('../resources/js/Components/Add/FoodEntrySheet.vue', import.meta.url), 'utf8');
    for (const origin of ['scanner', 'add']) {
        const foodAddSheetOpen = ref(true), webScannerOpen = ref(origin === 'scanner');
        const barcodeMealForm = {processing: true};
        const events: string[] = [];
        const back = new Function('barcodeMealForm', 'foodAddSheetOpen', 'webScannerOpen', 'scanAgain', 'closeLoggingSheet', 'openAddDrawer', `${declaration(entry, 'back')}; return back;`)(
            barcodeMealForm, foodAddSheetOpen, webScannerOpen,
            () => {events.push('scanner'); foodAddSheetOpen.value = false;},
            () => {events.push('close food'); webScannerOpen.value = false;},
            () => events.push('add'),
        );

        back();
        assert.deepEqual(events, []);

        barcodeMealForm.processing = false;
        back();

        assert.deepEqual(events, origin === 'add' ? ['close food', 'add'] : [origin]);
        if (origin !== 'add') {
            back();
            assert.deepEqual(events, [origin, 'close food', 'add']);
        }
    }
});

test('editor dismissal respects saving and completion closes the flow without treating Back as dismissal', () => {
    const editor = readFileSync(new URL('../resources/js/Components/Add/FoodEditorSheet.vue', import.meta.url), 'utf8');
    const busy = ref(true), events: string[] = [];
    const controls = new Function('busy', 'finish', 'emit', `${declaration(editor, 'finishAndDismiss')} ${declaration(editor, 'dismiss')}; return {dismiss, finishAndDismiss};`)(busy, () => events.push('reset editor'), (event: string) => events.push(event));

    controls.dismiss();
    assert.deepEqual(events, []);
    busy.value = false;
    controls.dismiss();
    assert.deepEqual(events, ['reset editor', 'dismiss']);
    assert.doesNotMatch(declaration(editor, 'back'), /finishAndDismiss/);
    assert.match(editor, /@saved="finishAndDismiss"/);
});

test('photo dismissal blocks pending work and completion closes the parent only when embedded', () => {
    for (const embedded of [false, true]) {
        const photoDrawerOpen = ref(true), photoBusy = ref(true), addDrawerOpen = ref(embedded);
        let closed = 0;
        const dismiss = new Function('photoDrawerOpen', 'photoBusy', 'addDrawerOpen', 'closeAddDrawer', `${declaration(shell, 'finishPhotoMeal')} ${declaration(shell, 'dismissPhotoMeal')}; return dismissPhotoMeal;`)(photoDrawerOpen, photoBusy, addDrawerOpen, () => closed++);

        dismiss();
        assert.equal(photoDrawerOpen.value, true);
        photoBusy.value = false;
        dismiss();
        assert.equal(photoDrawerOpen.value, false);
        assert.equal(closed, embedded ? 1 : 0);
    }
});

test('fills the nutrition scanner with camera video behind the header and rounded action panel', () => {
    const editor = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');
    assert.match(editor, /photo-camera absolute inset-0 isolate flex flex-col/);
    assert.match(editor, /ref="cameraVideo" class="scanner-video absolute inset-0 -z-20 size-full object-cover"/);
    assert.doesNotMatch(editor, /h-\[52dvh\]|object-contain/);
    assert.match(editor, /relative z-10 flex max-h-\[50%\][^"\n]*rounded-t-3xl bg-popover/);
    assert.match(shell, /class="food-editor-drawer nutrition-label-drawer px-5 pt-2"/);
    assert.match(styles, /\.nutrition-label-drawer:has\(\.photo-camera\) \{[^}]*height: min\(48rem, 88dvh\);[^}]*padding: 0;/);
    assert.match(styles, /\.nutrition-label-drawer:has\(\.photo-camera\) \[data-photo-header\] \{[^}]*position: absolute;[^}]*z-index: 20;/);
    assert.match(styles, /\.add-navigation-drawer:has\(\.photo-camera\) \{\s*padding-top: 0;/);
    assert.match(styles, /\.nutrition-label-drawer:has\(\.photo-camera\) \.meal-editor \{\s*display: contents;/);
});

test('centers the label guide with equal vertical insets above the controls', () => {
    const editor = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');
    assert.match(editor, /scanner-viewfinder relative min-h-32 flex-1/);
    assert.match(editor, /absolute inset-x-10 inset-y-20 rounded-2xl/);
    assert.doesNotMatch(editor, /bottom-8 top-24/);
});

test('uses the shared back button and matching title styles in both scanner headers', () => {
    const entry = readFileSync(new URL('../resources/js/Components/Add/FoodEntrySheet.vue', import.meta.url), 'utf8');
    const barcodeHeader = entry.match(/<header v-if="webScannerOpen"[^]*?<\/header>/)?.[0] ?? '';
    const labelHeader = shell.match(/<div data-photo-header[^]*?<\/div>/)?.[0] ?? '';
    for (const header of [barcodeHeader, labelHeader]) {
        assert.match(header, /<BackButton\s+:/);
        assert.doesNotMatch(header, /<BackButton[^>]*class=/);
        assert.match(header, /<h2[^>]*text-xl font-semibold/);
        assert.match(header, /items-center[^"\n]*gap-3/);
    }
});
