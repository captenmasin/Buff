import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { router, useForm } from '@inertiajs/vue3';
import { compileTemplate, parse } from 'vue/compiler-sfc';
import { computed, createSSRApp, nextTick, reactive, ref, watch } from 'vue';
import { renderToString } from 'vue/server-renderer';

test('opens linked food cards with the selected meal and consumes the action once', async () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declaration = source.match(/async function openAddFromUrl\([^]*?\n\}/)![0];
    for (const [mode, extra, expected] of [
        ['choose', '', null],
        ['1', '', null],
        ['food', '', null],
        ['food', '&scan=1', ['food', {meal: 'lunch', scan: '1'}]],
        ['custom', '', ['custom', {meal: 'lunch'}]],
        ['recipe', '', ['custom', {meal: 'lunch'}]],
        ['photo', '&kind=nutrition_label', ['photo', {meal: 'lunch', kind: 'nutrition_label'}]],
    ] as const) {
        const cards: unknown[] = [];
        const details: unknown[] = [];
        const cleaned: string[] = [];
        const open = new Function('window', 'router', 'addSearchAutoFocus', 'openAddDrawer', 'openAddMode', 'nextTick', `${stripTypeScriptTypes(declaration)}; return openAddFromUrl;`)(
            {location: {origin: 'https://buff.test'}},
            {replace: async ({url}) => cleaned.push(url)}, ref(false),
            meal => cards.push(meal), (...args) => details.push(args), async () => {},
        );

        await open(`/?add=${mode}&meal=lunch&date=2026-12-04&native_shell=1${extra}`);
        await open(cleaned[0]);

        assert.deepEqual(cards, ['lunch']);
        assert.deepEqual(details, expected ? [expected] : []);
        assert.deepEqual(cleaned, ['/?date=2026-12-04&native_shell=1']);
    }
});

test('ignores unsupported card links and rejects invalid meal choices', async () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declaration = source.match(/async function openAddFromUrl\([^]*?\n\}/)![0];
    const opened: unknown[] = [];
    const open = new Function('window', 'router', 'addSearchAutoFocus', 'openAddDrawer', `${stripTypeScriptTypes(declaration)}; return openAddFromUrl;`)(
        {location: {origin: 'https://buff.test'}}, {replace: async () => {}}, ref(false), meal => opened.push(meal),
    );

    for (const url of ['/', '/settings?add=food', '/?add=unknown', '/?add=food&meal=invalid']) await open(url);

    assert.deepEqual(opened, [null]);
});

test('waits for the scanner to mount before handling its first scan tap', async () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const scan = stripTypeScriptTypes(source.match(/async function openBarcodeScanner\(\)[^]*?\n\}/)![0]);
    let ready!: () => void;
    const loading = new Promise<void>(resolve => { ready = resolve; });
    let scans = 0;
    const scanner = {value: null as null | {startScan: () => void}};
    const open = new Function('barcodeScanner', 'loadFoodEntry', `const hapticImpact = () => {}; ${scan}; return openBarcodeScanner;`)(scanner, () => loading);

    const pending = open();
    assert.equal(scans, 0);
    scanner.value = {startScan: () => { scans++; }};
    ready();
    await pending;
    assert.equal(scans, 1);
});

test('skips the sync reload while a navigation is pending or has changed the page', async () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const sync = stripTypeScriptTypes(source.match(/async function syncOnResume\(\)[^]*?\n\}/)![0]);
    for (const outcome of ['same', 'changed', 'navigating']) {
        const page = {url: '/', props: {buff: {needs_sign_in: false}}};
        const progress = {value: false};
        let reloads = 0;
        const run = new Function('page', 'syncInProgress', 'navigationPending', 'resumeSync', 'router', `
            const applyReducedMotion = () => {}, reconcileAds = () => {};
            const navigator = {onLine: true};
            const document = {documentElement: {dataset: {}, hasAttribute: () => false}};
            let activeSync;
            ${sync}; return syncOnResume;
        `)(page, progress, outcome === 'navigating', async () => { if (outcome === 'changed') page.url = '/progress'; }, {reload: ({onFinish}) => { reloads++; onFinish(); }});
        await run();
        assert.equal(reloads, outcome === 'same' ? 1 : 0);
        assert.equal(progress.value, false);
    }
});

test('keeps the meal selected from the Add card through food logging and resets it on the next opening', async () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declarations = ['openAddDrawer', 'openAddMode', 'openFoodEditor', 'openPhotoMeal', 'selectAddFood', 'openBarcodeScanner'].map(name => {
        const declaration = source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration, name);
        return stripTypeScriptTypes((['openFoodEditor', 'openBarcodeScanner', 'selectAddFood'].includes(name) ? 'async ' : '') + declaration);
    }).join('\n');
    const selection = source.match(/const selectedAddMeal = computed\([^]*?;\n/)![0];
    const page = {props: {meal: null, buff: {}, summary: {date: '2026-12-03'}}};
    const addDrawerOpen = ref(false), addDrawerMeal = ref(null);
    const events: unknown[] = [];
    const controls = new Function('computed', 'page', 'addDrawerOpen', 'addDrawerMeal', 'events', `
        ${selection}
        const hapticImpact = () => {};
        const loadFoodEntry = async () => {};
        const loadFoodEditor = async () => {};
        const adCoordinator = {beforeNavigation() {}};
        const window = {history: {state: {}, pushState() {}}};
        const drawerHistoryActive = {value: false};
        const barcodeDate = {value: '2026-12-03'};
        const barcodeScanner = {value: {
            openFoodResult: (food, meal) => events.push(['food', food, meal]),
            startScan: () => events.push(['scan', selectedAddMeal.value]),
            suspendLoggingSheet: () => null,
        }};
        const foodEditor = {value: {open: (mode, meal) => events.push([mode, meal])}};
        let foodEditorReturn = null, photoReturn = null;
        const photoDrawerOpen = {value: false}, photoBusy = {value: false}, photoReviewing = {value: false};
        const photoContext = {value: null}, photoSession = {value: 0};
        ${declarations}
        return {openAddDrawer, openAddMode, selectAddFood, selectedAddMeal, photoContext, photoDrawerOpen};
    `)(computed, page, addDrawerOpen, addDrawerMeal, events);

    controls.openAddDrawer('lunch');
    assert.equal(addDrawerOpen.value, true);
    controls.openAddMode('custom');
    await Promise.resolve();
    controls.openAddMode('recipe');
    await Promise.resolve();
    controls.openAddMode('food', {scan: '1'});
    await Promise.resolve();
    await controls.selectAddFood({id: 'oats'});
    controls.openAddMode('photo');

    assert.deepEqual(events, [['custom', 'lunch'], ['custom', 'lunch'], ['scan', 'lunch'], ['food', {id: 'oats'}, 'lunch']]);
    assert.deepEqual(controls.photoContext.value, {date: '2026-12-03', meal: 'lunch', kind: 'meal'});
    controls.photoDrawerOpen.value = false;
    controls.openAddMode('photo', {kind: 'nutrition_label'});
    assert.deepEqual(controls.photoContext.value, {date: '2026-12-03', meal: 'lunch', kind: 'nutrition_label'});
    for (const name of ['AddChooser', 'FoodEntrySheet']) {
        const template = source.match(new RegExp(`<${name}\\b[^]*?\\/>`))![0];
        const html = await renderToString(createSSRApp({
            template,
            components: {[name]: {props: ['meal'], template: '<div :data-meal="meal" />'}},
            setup: () => ({FoodEntrySheet: true, selectedAddMeal: controls.selectedAddMeal, page, barcodeDate: '2026-12-03', subscriptionActive: false, inlineAddPages: true, ...controls}),
        }));
        assert.match(html, /data-meal="lunch"/);
    }

    addDrawerOpen.value = false;
    controls.openAddDrawer();
    assert.equal(controls.selectedAddMeal.value, null);
    addDrawerOpen.value = false;
    controls.openAddDrawer('dinner');
    assert.equal(controls.selectedAddMeal.value, 'dinner');
});

test('keeps native iOS tabs in tablet landscape and switches to the right safe-area rail when needed', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const navigation = source.slice(source.indexOf('const isNativeAndroid ='), source.indexOf('const subscriptionActive ='));
    const offset = source.match(/function updateMobileNavOffset\(\)[^]*?\n\}/)?.[0];
    for (const platform of ['ios', 'android', '']) {
        for (const native of [true, false]) {
            const landscape = ref(false);
            const portrait = ref(true);
            const rightSafeArea = ref('0px');
            const mobileNavOffset = ref(84);
            const expandedPhone = ref(false);
            const unfoldedPhone = ref(false);
            const state = new Function('computed', 'useMediaQuery', 'useCssVar', 'document', 'page', 'hideBottomNavigation', 'mobileNavOffset', 'mobileNavContent', 'usesExpandedPhone', 'usesUnfoldedPhone', `${navigation}\n${offset}\nreturn {usesRightRail, usesTabletLandscape, usesNativeTabs, updateMobileNavOffset};`)(computed, query => query === '(orientation: portrait)' ? portrait : landscape, () => rightSafeArea, {documentElement: {dataset: {nativePlatform: platform}}}, {props: {buff: {native_navigation: native}}}, ref(false), mobileNavOffset, ref(null), expandedPhone, unfoldedPhone);
            assert.equal(state.usesTabletLandscape.value, false);
            assert.equal(state.usesNativeTabs.value, native && platform !== 'android');

            rightSafeArea.value = '80px';
            assert.equal(state.usesRightRail.value, native && platform === 'ios');
            assert.equal(state.usesTabletLandscape.value, false);
            assert.equal(state.usesNativeTabs.value, native && platform !== 'android' && platform !== 'ios');
            if (native && platform === 'ios') {
                state.updateMobileNavOffset();
                assert.equal(mobileNavOffset.value, 0);
            }

            portrait.value = false;
            assert.equal(state.usesRightRail.value, false);
            assert.equal(state.usesTabletLandscape.value, false);
            assert.equal(state.usesNativeTabs.value, native && platform !== 'android');
            landscape.value = true;
            assert.equal(state.usesTabletLandscape.value, native && platform === 'ios');
            assert.equal(state.usesNativeTabs.value, native && platform !== 'android');
            if (native && platform === 'ios') {
                state.updateMobileNavOffset();
                assert.equal(mobileNavOffset.value, 84);
                expandedPhone.value = true;
                assert.equal(state.usesTabletLandscape.value, false);
                assert.equal(state.usesNativeTabs.value, true);
                state.updateMobileNavOffset();
                assert.equal(mobileNavOffset.value, 0);
                unfoldedPhone.value = true;
                assert.equal(state.usesTabletLandscape.value, false);
                assert.equal(state.usesNativeTabs.value, true);
                state.updateMobileNavOffset();
                assert.equal(mobileNavOffset.value, 0);
                portrait.value = true;
                assert.equal(state.usesRightRail.value, false);
                landscape.value = false;
                assert.equal(state.usesTabletLandscape.value, false);
                unfoldedPhone.value = false;
                portrait.value = false;
                expandedPhone.value = false;
                landscape.value = false;
                state.updateMobileNavOffset();
                assert.equal(mobileNavOffset.value, 84);
            }
        }
    }
});

test('uses the expanded layout only for a native iPhone with enough space outside the closed rail layout', async () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const detection = source.match(/async function detectNativePhone\(\)[^]*?\n\}/)![0]
        .replace("await import('#nativephp')", 'nativeApi');
    const layout = source.match(/const usesExpandedPhone = computed\([^\n]+/)![0];

    for (const [platform, native, model, expanded, rail, expected] of [
        ['ios', true, 'iPhone', true, false, true],
        ['ios', true, 'iPhone', false, false, false],
        ['ios', true, 'iPhone', true, true, false],
        ['ios', true, 'iPad', true, false, false],
        ['android', true, 'iPhone', true, false, false],
        ['ios', false, 'iPhone', true, false, false],
    ] as const) {
        const nativePhone = ref(false);
        const nativeTablet = ref(false);
        let requests = 0;
        const page = {props: {buff: {native_navigation: native}}};
        const state = new Function('computed', 'page', 'isNativeIos', 'nativePhone', 'nativeTablet', 'expandedPhoneViewport', 'usesRightRail', 'usesUnfoldedPhone', 'nativeApi', `${detection}\n${layout}\nreturn {detectNativePhone, usesExpandedPhone};`)(
            computed, page, platform === 'ios', nativePhone, nativeTablet, ref(expanded), ref(rail), ref(false),
            {Device: {getInfo: async () => { requests++; return {info: JSON.stringify({model})}; }}},
        );

        assert.equal(state.usesExpandedPhone.value, false);
        await state.detectNativePhone();
        assert.equal(state.usesExpandedPhone.value, expected, `${platform}/${model}/${expanded}/${rail}`);
        assert.equal(nativeTablet.value, native && platform === 'ios' && model === 'iPad');
        assert.equal(requests, native && platform === 'ios' ? 1 : 0);
    }

    for (const getInfo of [async () => ({info: 'invalid'}), async () => { throw new Error('Bridge unavailable'); }]) {
        const nativePhone = ref(true);
        const nativeTablet = ref(true);
        const detect = new Function('page', 'isNativeIos', 'nativePhone', 'nativeTablet', 'nativeApi', `${detection}\nreturn detectNativePhone;`)(
            {props: {buff: {native_navigation: true}}}, true, nativePhone, nativeTablet, {Device: {getInfo}},
        );
        await detect();
        assert.equal(nativePhone.value, false);
        assert.equal(nativeTablet.value, false);
    }
});

test('moves Settings between the header and native navigation at the iPad window breakpoint', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const viewport = source.match(/const tabletNavigationViewport = useMediaQuery\('([^']+)'\);/)![1];
    assert.equal(viewport, '(width > 500px)');
    const declaration = source.match(/const usesTabletSettingsNavigation = computed\([^\n]+/)![0];
    const condition = source.match(/const showsHeaderSettings = computed\(\(\) => (.+)\);/)![1];
    const tablet = ref(true);
    const wide = ref(false);
    const navigation = new Function('computed', 'nativeTablet', 'tabletNavigationViewport', `${declaration}; return usesTabletSettingsNavigation;`)(computed, tablet, wide);
    const visible = new Function('usesTabletSettingsNavigation', 'usesRightRail', 'usesExpandedPhone', 'usesUnfoldedPhone', 'usesWideFloatingNavigation = {value: false}', `return ${condition};`);

    for (const [width, expected] of [[320, true], [499, true], [500, true], [501, false], [1180, false]] as const) {
        wide.value = width > 500;
        assert.equal(visible(navigation, ref(false), ref(false), ref(false)), expected, `${width}px header`);
        assert.equal(navigation.value, !expected, `${width}px native Settings`);
    }
    tablet.value = false;
    assert.equal(visible(navigation, ref(false), ref(false), ref(false)), true);
    for (let index = 0; index < 3; index++) {
        const rails = [false, false, false].map((value, current) => ref(current === index));
        assert.equal(visible(navigation, ...rails), false);
    }
});

test('uses split Settings on wide Android windows and restores the compact menu when folded', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const androidColumns = source.match(/const usesAndroidColumns = computed\([^\n]+/)![0];
    const settingsColumns = source.match(/const wideSettings = computed\([^\n]+/)![0];

    for (const isNativeAndroid of [false, true]) {
        const viewport = ref(false);
        const state = new Function('computed', 'isNativeAndroid', 'floatingNavigationViewport', `
            const desktopSettings = {value: false}, usesExpandedPhone = {value: false}, usesUnfoldedPhone = {value: false};
            ${androidColumns}
            ${settingsColumns}
            return wideSettings;
        `)(computed, isNativeAndroid, viewport);

        assert.equal(state.value, false);
        viewport.value = true;
        assert.equal(state.value, isNativeAndroid);
        viewport.value = false;
        assert.equal(state.value, false);
    }
});

test('uses the selected diary totals in the header and today totals on other pages', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declaration = source.match(/const headerCalorieProgress = computed\(\(\) => \{[^]*?\n\}\);/)![0];
    const today = {date: '2026-12-06', consumed: 800, goal: 2200};
    const page = reactive({props: {buff: {calorie_progress: today}, summary: undefined as unknown}});
    const state = new Function('computed', 'page', `${declaration}; return headerCalorieProgress;`)(computed, page);

    assert.deepEqual(state.value, today);
    page.props.summary = {date: '2026-12-05', totals: {calories: 1500}, goal: {calories: 2300}};
    assert.deepEqual(state.value, {consumed: 1500, goal: 2300});
    page.props.summary = undefined;
    assert.deepEqual(state.value, today);
});

test('switches fully unfolded Duo to the tablet layout and restores the partial layout on fold', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declarations = ['usesUnfoldedPhone', 'usesExpandedPhone'].map(name => source.match(new RegExp(`const ${name} = computed\\([^\\n]+`))![0]).join('\n');
    const update = source.match(/function handleDeviceLayoutChange\(\)[^]*?\n\}/)![0];

    for (const [isNativeIos, native, phone] of [[true, true, true], [true, true, false], [false, true, true], [true, false, true]]) {
        const document = {documentElement: {dataset: {nativeDuoLayout: 'standard'}}};
        const state = new Function('computed', 'page', 'isNativeIos', 'nativePhone', 'nativeDuoLayout', 'expandedPhoneViewport', 'usesRightRail', 'document', `${declarations}\n${update}\nreturn {usesUnfoldedPhone, usesExpandedPhone, handleDeviceLayoutChange};`)(
            computed, {props: {buff: {native_navigation: native}}}, isNativeIos, ref(phone), ref('standard'), ref(true), ref(false), document,
        );
        for (const layout of ['folded', 'unfolded', 'folded', 'standard']) {
            document.documentElement.dataset.nativeDuoLayout = layout;
            state.handleDeviceLayoutChange();
            assert.equal(state.usesUnfoldedPhone.value, isNativeIos && native && phone && layout === 'unfolded');
            assert.equal(state.usesExpandedPhone.value, isNativeIos && native && phone && layout !== 'unfolded');
        }
    }
});

test('shows Settings in two columns on expanded Duo and desktop and opens the default editor', async () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const settings = readFileSync(new URL('../resources/js/Pages/Settings.vue', import.meta.url), 'utf8');
    const layout = source.match(/const wideSettings = computed\([^\n]+/)![0];
    const template = source.match(/<aside v-if="wideSettings[^]*?<\/aside>/)![0];
    const selectEditor = settings.match(/watch\(wideScreen,[^]*?\n\}\);/)![0];

    for (const embedded of [false, true]) {
        const desktopSettings = ref(false);
        const usesExpandedPhone = ref(false);
        const usesUnfoldedPhone = ref(false);
        const wideSettings = new Function('computed', 'desktopSettings', 'usesExpandedPhone', 'usesUnfoldedPhone', 'usesAndroidColumns = {value: false}', `${layout}\nreturn wideSettings;`)(computed, desktopSettings, usesExpandedPhone, usesUnfoldedPhone);
        const visits: unknown[] = [];
        const stop = new Function('watch', 'wideScreen', 'props', 'router', `return ${selectEditor}`)(watch, wideSettings, {embedded}, {visit: (...args) => visits.push(args)});

        for (const [desktop, expanded, unfolded, expected] of [[false, false, false, false], [false, true, false, true], [false, false, true, true], [false, false, false, false], [true, false, false, true]] as const) {
            desktopSettings.value = desktop;
            usesExpandedPhone.value = expanded;
            usesUnfoldedPhone.value = unfolded;
            await nextTick();

            assert.equal(wideSettings.value, expected);
            for (const path of ['/settings', '/settings/connected-assistants', '/progress']) {
                const html = await renderToString(createSSRApp({
                    template,
                    components: {SettingsMenu: {template: '<nav>Settings menu</nav>'}},
                    setup: () => ({wideSettings, path, isSettingsSubpage: path.startsWith('/settings/')}),
                }));
                assert.equal(html.includes('Settings menu'), expected && path.startsWith('/settings'));
            }
        }
        stop();
        assert.deepEqual(visits, embedded ? [] : [
            ['/settings/goals', {replace: true}],
            ['/settings/goals', {replace: true}],
        ]);
    }
});

test('hides bottom navigation and clears its offset on detail pages, restoring both on primary screens', async () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const navigation = source.match(/<div\s+v-if="!usesNativeTabs && !usesRightRail"[^]*?<\/div>\s*<\/div>/)?.[0];
    const settings = source.match(/const isSettingsSubpage = computed\([^]*?\);/)?.[0];
    const hidden = source.match(/const hideBottomNavigation = computed\([^]*?\);/)?.[0];
    const offset = source.match(/function updateMobileNavOffset\(\)[^]*?\n\}/)?.[0];
    assert.ok(navigation && settings && hidden && offset);

    for (const destination of ['/weekly', '/settings', '/settings/goals', '/macros/protein', '/macros/carbs', '/macros/fat', '/', '/progress', '/workouts']) {
        const path = ref(destination);
        const mobileNavOffset = ref(84);
        const nativeTabs = ref(false);
        const controls = new Function('computed', 'path', 'usesNativeTabs', 'usesTabletSettingsNavigation', 'usesRightRail', 'usesExpandedPhone', 'usesUnfoldedPhone', 'mobileNavOffset', 'mobileNavContent', 'usesWideFloatingNavigation = {value: false}', `${settings}\n${hidden}\n${offset}\nreturn {hideBottomNavigation, updateMobileNavOffset};`)(computed, path, nativeTabs, ref(false), ref(false), ref(false), ref(false), mobileNavOffset, ref({getBoundingClientRect: () => ({height: 78})}));
        controls.updateMobileNavOffset();
        const hiddenExpected = ['/weekly', '/settings', '/settings/goals', '/macros/protein', '/macros/carbs', '/macros/fat'].includes(destination);
        const html = await renderToString(createSSRApp({
            template: navigation,
            components: {Button: {template: '<button><slot /></button>'}, Plus: {template: '<svg />'}},
            setup: () => ({hideBottomNavigation: controls.hideBottomNavigation, usesNativeTabs: false, usesTabletLandscape: false, usesRightRail: false, isNativeAndroid: false, navItems: [], addDrawerOpen: false, isActive: () => false, openAddDrawer: () => {}}),
        }));

        assert.match(html, /aria-label="Primary"/, destination);
        assert.match(html, /aria-label="Add"/, destination);
        const attributes = html.match(/^<div[^>]*>/)?.[0] ?? '';
        assert.equal(attributes.includes('inert'), hiddenExpected, destination);
        assert.equal(attributes.includes('aria-hidden="true"'), hiddenExpected, destination);
        assert.equal(attributes.includes('data-hidden="true"'), hiddenExpected, destination);
        assert.equal(mobileNavOffset.value, hiddenExpected ? 0 : 78, destination);

        nativeTabs.value = true;
        controls.updateMobileNavOffset();
        assert.equal(mobileNavOffset.value, hiddenExpected ? 0 : 84, destination);
    }
});

test('shows flash and custom notifications through the same Ding toaster, ignoring empty messages', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declarations = ['showFlashToast', 'handleToast'].map(name => stripTypeScriptTypes(source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))![0])).join('\n');
    const messages: unknown[] = [];
    const controls = new Function('toast', `${declarations}; return {showFlashToast, handleToast};`)(
        {success: (...args: unknown[]) => messages.push(args)},
    );

    controls.showFlashToast();
    controls.showFlashToast('');
    controls.showFlashToast('Meal added.');
    controls.handleToast(new CustomEvent('buff:toast', {detail: 'Estimate updated.'}));

    assert.deepEqual(messages, [
        ['Meal added.', {id: 'message:Meal added.', duration: 4000}],
        ['Estimate updated.', {id: 'message:Estimate updated.', duration: 4000}],
    ]);
    const bootstrap = readFileSync(new URL('../resources/js/app.ts', import.meta.url), 'utf8');
    assert.match(bootstrap, /h\(Toaster, \{position: 'bottom-center', theme: 'dark'\}\)/);
    assert.doesNotMatch(source, /<Toaster/);
});

test('keeps toast clearance in sync with navigation, sticky actions and ad banner heights', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const callback = source.match(/watch\(\[mobileNavOffset, adBannerHeight, stickyActionsHeight\], ([^]*?)\n\}\);/)?.[1];
    assert.ok(callback);
    const properties: Record<string, string> = {};
    const update = new Function('document', `return ${callback}\n};`)(
        {documentElement: {style: {setProperty: (key: string, value: string) => { properties[key] = value; }}}},
    );

    update([78, 50, 0]);
    assert.equal(properties['--toast-bottom-offset'], '128px');
    assert.equal(properties['--toast-actions-offset'], '50px');
    update([0, 0, 80]);
    assert.equal(properties['--toast-bottom-offset'], '0px');
    assert.equal(properties['--toast-actions-offset'], '80px');
    update([null, 50, 112]);
    assert.equal(properties['--toast-bottom-offset'], '50px');
    assert.equal(properties['--toast-actions-offset'], '162px');
    update([0, 0, 0]);
    assert.equal(properties['--toast-actions-offset'], '0px');
});

test('measures sticky actions on page changes and resizes, and clears their height when removed', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declarations = ['updateStickyActionsHeight', 'syncStickyActions'].map(name => stripTypeScriptTypes(source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))![0])).join('\n');
    const stickyActionsHeight = {value: 0};
    let height = 80.5;
    let position = 'sticky';
    let actions: object | null = {getBoundingClientRect: () => ({height})};
    let resize!: () => void;
    const observed: object[] = [];
    let disconnects = 0;
    const sync = new Function('document', 'ResizeObserver', 'stickyActionsHeight', 'window', `
        let stickyActions = null, stickyActionsObserver = null;
        ${declarations}; return syncStickyActions;
    `)(
        {querySelector: () => actions},
        class {
            constructor(callback: () => void) { resize = callback; }
            observe(element: object) { observed.push(element); }
            disconnect() { disconnects++; }
        },
        stickyActionsHeight, {getComputedStyle: () => ({position})},
    );

    sync();
    assert.equal(stickyActionsHeight.value, 81);
    assert.deepEqual(observed, [actions]);
    sync();
    assert.equal(observed.length, 1);
    height = 136;
    resize();
    assert.equal(stickyActionsHeight.value, 136);
    actions = {getBoundingClientRect: () => ({height: 96})};
    sync();
    assert.equal(stickyActionsHeight.value, 96);
    position = 'static';
    sync();
    assert.equal(stickyActionsHeight.value, 0);
    actions = null;
    sync();
    assert.equal(stickyActionsHeight.value, 0);
    assert.equal(disconnects, 2);
});

function historyNavigationHandler() {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const handler = source.match(/removeHistoryNavigationListener = router\.on\('navigate', ([\s\S]*?)\n    }\);/)?.[1];
    assert.ok(handler, 'History restoration must refresh current shared metadata');

    return new Function('router', `return ${handler}\n}`)(router);
}

test('keeps the saved food summary when closing Add after a page response replaces its history entry', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declarations = ['closeAddDrawer', 'closeDrawerImmediately'].map(name => {
        const declaration = source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration, name);
        return stripTypeScriptTypes((['openFoodEditor', 'openBarcodeScanner', 'selectAddFood'].includes(name) ? 'async ' : '') + declaration);
    }).join('\n');

    for (const drawerEntry of [true, false]) {
        const emptyPage = {summary: {totals: {calories: 0}, entries: {}}};
        const savedPage = {summary: {totals: {calories: 488}, entries: {lunch: [{name: 'Chicken bowl'}]}}};
        let visiblePage = drawerEntry ? emptyPage : savedPage;
        let backCalls = 0;
        const window = {history: {
            state: drawerEntry ? {page: emptyPage, buffAddDrawer: true} : {page: savedPage},
            back() {backCalls++; visiblePage = emptyPage;},
        }};
        const addDrawerOpen = ref(true), drawerHistoryActive = ref(true);
        const close = new Function('window', 'addDrawerOpen', 'drawerHistoryActive', 'barcodeScanner', 'foodEditor', 'photoDrawerOpen', 'workoutDrawerOpen', 'reconcileAds', `${declarations}; return closeAddDrawer;`)(
            window, addDrawerOpen, drawerHistoryActive, ref(null), ref(null), ref(false), ref(false), () => {},
        );

        close();

        assert.equal(addDrawerOpen.value, false);
        assert.equal(drawerHistoryActive.value, false);
        assert.equal(backCalls, drawerEntry ? 1 : 0);
        assert.deepEqual(visiblePage, drawerEntry ? emptyPage : savedPage);
    }
});

test('opens workouts independently with the selected date and no food drawer or page visit', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declarations = ['openAddMode', 'openWorkout'].map(name => stripTypeScriptTypes(source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))![0])).join('\n');
    const barcodeDate = {value: '2026-11-28'}, workoutDate = {value: ''}, workoutDrawerOpen = {value: false}, workoutBusy = {value: false}, workoutSession = {value: 0};
    let opened = 0;
    const controls = new Function('barcodeDate', 'workoutDate', 'workoutDrawerOpen', 'workoutBusy', 'workoutSession', 'hapticImpact', 'openAddDrawer', `${declarations}; return {openAddMode, openWorkout};`)(
        barcodeDate, workoutDate, workoutDrawerOpen, workoutBusy, workoutSession, () => opened++, () => assert.fail('Workout logging must not open Add food'),
    );

    controls.openAddMode('workout');

    assert.equal(workoutDate.value, '2026-11-28');
    assert.equal(workoutDrawerOpen.value, true);
    assert.equal(opened, 1);
    controls.openWorkout('2026-11-30');
    assert.equal(workoutDate.value, '2026-11-28');
    assert.equal(workoutSession.value, 1);
    workoutDrawerOpen.value = false;
    barcodeDate.value = '2026-11-29';
    controls.openAddMode('workout');
    assert.equal(workoutDate.value, '2026-11-29');
    assert.equal(workoutSession.value, 2);
    workoutDrawerOpen.value = false;
    controls.openWorkout('2026-11-30');
    assert.equal(workoutDate.value, '2026-11-30');
    assert.match(source, /provide\('openWorkout', openWorkout\)/);
});

test('opens custom food and maps legacy recipe actions to custom food without navigating', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declaration = source.match(/function openAddMode\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const events: unknown[] = [];
    const open = new Function('closeAddDrawer', 'openFoodEditor', 'router', `${stripTypeScriptTypes(declaration)}; return openAddMode;`)(
        () => assert.fail('The Add drawer must stay open during detail navigation'),
        (mode: string, meal: string) => events.push([mode, meal]),
        {visit: () => assert.fail('Food editors must keep the current page')},
    );

    open('custom', {meal: 'lunch'});
    open('recipe', {meal: 'dinner'});
    assert.deepEqual(events, [['custom', 'lunch'], ['custom', 'dinner']]);
});

test('opens Scan from the Add chooser over the current page without a route visit', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declaration = source.match(/function openAddMode\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const events: string[] = [];
    const open = new Function('closeAddDrawer', 'openBarcodeScanner', 'router', `${stripTypeScriptTypes(declaration)}; return openAddMode;`)(
        () => assert.fail('The Add drawer must stay open during detail navigation'),
        () => events.push('open scanner'),
        {visit: () => assert.fail('Scan must keep the current page')},
    );

    open('food', {scan: '1'});
    assert.deepEqual(events, ['open scanner']);
});

test('opens Photo from the Add chooser over the current page without a route visit', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declaration = source.match(/function openAddMode\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const events: string[] = [];
    const open = new Function('closeAddDrawer', 'openPhotoMeal', 'router', `${stripTypeScriptTypes(declaration)}; return openAddMode;`)(
        () => assert.fail('The Add drawer must stay open during detail navigation'),
        () => events.push('open photo'),
        {visit: () => assert.fail('Photo must keep the current page')},
    );

    open('photo');
    assert.deepEqual(events, ['open photo']);
});

test('keeps search in the Add chooser without an entry point for a separate search drawer', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const chooser = readFileSync(new URL('../resources/js/Components/Add/AddChooser.vue', import.meta.url), 'utf8');

    assert.match(chooser, /<FoodSearchPanel[^>]*chooser[^>]*@select="emit\('selectFood', \$event\)"/);
    assert.match(source, /<AddChooser[^>]*@select="openAddMode"/);
    assert.doesNotMatch(source, /openFoodSearch|router\.visit\(`\/add/);
});

test('keeps the photo drawer open while work is in progress', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declaration = source.match(/function closePhotoMeal\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const photoDrawerOpen = {value: true};
    const photoBusy = {value: true};
    const close = new Function('photoDrawerOpen', 'photoBusy', `${stripTypeScriptTypes(declaration)}; return closePhotoMeal;`)(photoDrawerOpen, photoBusy);

    close();
    assert.equal(photoDrawerOpen.value, true);
    photoBusy.value = false;
    close();
    assert.equal(photoDrawerOpen.value, false);
});

test('opens label capture from the scanner and returns without losing the day or meal', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declarations = ['openPhotoMeal', 'openNutritionLabel', 'closePhotoMeal', 'backFromPhotoMeal'].map(name => {
        const declaration = source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration, name);
        return declaration;
    }).join('\n');
    const events: string[] = [];
    const controls = new Function('events', `
        const selectedAddMeal = {value: 'breakfast'};
        const barcodeDate = {value: '2026-11-30'};
        const photoContext = {value: null}, photoSession = {value: 0};
        const photoDrawerOpen = {value: false}, photoBusy = {value: false};
        const photoReviewing = {value: false};
        let photoReturn = null;
        const hapticImpact = () => {};
        const openAddDrawer = () => events.push('chooser');
        const barcodeScanner = {value: {suspendLoggingSheet() {
            events.push('stop scanner');
            return () => events.push('resume scanner');
        }}};
        ${stripTypeScriptTypes(declarations)}
        return {openNutritionLabel, openPhotoMeal, backFromPhotoMeal, photoContext, photoSession, photoDrawerOpen, photoBusy};
    `)(events);

    controls.openNutritionLabel('dinner');

    assert.deepEqual(controls.photoContext.value, {date: '2026-11-30', meal: 'dinner', kind: 'nutrition_label'});
    assert.equal(controls.photoDrawerOpen.value, true);
    assert.deepEqual(events, ['stop scanner']);
    controls.photoBusy.value = true;
    controls.backFromPhotoMeal();
    assert.equal(controls.photoDrawerOpen.value, true);
    assert.deepEqual(events, ['stop scanner']);
    controls.photoBusy.value = false;
    controls.backFromPhotoMeal();
    assert.equal(controls.photoDrawerOpen.value, false);
    assert.deepEqual(events, ['stop scanner', 'resume scanner']);

    controls.openPhotoMeal();
    assert.deepEqual(controls.photoContext.value, {date: '2026-11-30', meal: 'breakfast', kind: 'meal'});
    assert.equal(controls.photoSession.value, 2);
    controls.backFromPhotoMeal();
    const eventsBeforePageScanner = events.length;
    controls.openNutritionLabel('lunch', () => events.push('resume page scanner'));
    controls.backFromPhotoMeal();
    assert.deepEqual(events.slice(eventsBeforePageScanner), ['resume page scanner']);
    assert.match(source, /provide\('openNutritionLabel', openNutritionLabel\)/);
    assert.match(source, /:photo-kind="photoContext.kind"/);
    assert.match(source, /id="photo-meal-title"[^>]*>\{\{ photoTitle \}\}/);
});

test('keeps logging drawers open for prefetches and form submissions and closes them for page navigation', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const handler = source.match(/removeAdBeforeListener = router\.on\('before', ([\s\S]*?)\n    }\);/)?.[1];
    assert.ok(handler);
    for (const [method, url, prefetch, closes] of [
        ['post', 'https://buff.test/meals/custom', false, false],
        ['get', 'https://buff.test/', false, false],
        ['get', 'https://buff.test/progress', false, true],
        ['get', 'https://buff.test/?date=2026-12-01', true, false],
    ] as const) {
        const photoDrawerOpen = {value: true}, workoutDrawerOpen = {value: true};
        let scannerClosed = false;
        let editorClosed = false;
        let backgroundRestored = false;
        let adNavigationStarted = false;
        const beforeVisit = new Function('window', 'barcodeScanner', 'photoDrawerOpen', 'drawerBackground', 'adCoordinator', 'foodEditor', 'workoutDrawerOpen', `return ${handler}\n}`)(
            {location: {href: 'https://buff.test/'}},
            {value: {closeLoggingSheet() {scannerClosed = true;}}},
            photoDrawerOpen,
            {destroy() {backgroundRestored = true;}},
            {beforeNavigation() {adNavigationStarted = true;}},
            {value: {close() {editorClosed = true;}}},
            workoutDrawerOpen,
        );

        beforeVisit({detail: {visit: {method, url, prefetch}}});
        assert.equal(photoDrawerOpen.value, !closes);
        assert.equal(workoutDrawerOpen.value, !closes);
        assert.equal(scannerClosed, closes);
        assert.equal(editorClosed, closes);
        assert.equal(backgroundRestored, closes);
        assert.equal(adNavigationStarted, !prefetch);
    }
});

test('refreshes only current server metadata after Back without resetting a dirty form', (context) => {
    const handler = historyNavigationHandler();
    const form = useForm({ name: 'Saved recipe' });
    form.name = 'Unsaved recipe change';
    form.setError('name', 'Existing field feedback');
    const requests: Record<string, unknown>[] = [];
    context.mock.method(router, 'reload', (options) => {
        requests.push(options);
    });

    handler({ detail: { page: { url: '/?add=custom', props: { buff: { account: { id: 'old-account' }, sync: { pending: 1, last_error: 'Old error' } } } } } });

    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].only, ['buff', 'flash']);
    assert.equal(requests[0].preserveErrors, true);
    assert.equal(requests[0].method, undefined);
    assert.equal(requests[0].data, undefined);
    assert.equal(form.name, 'Unsaved recipe change');
    assert.equal(form.errors.name, 'Existing field feedback');
});

test('does not refresh metadata for a normal visit or its own reload response', (context) => {
    const handler = historyNavigationHandler();
    const reload = context.mock.method(router, 'reload', () => {});

    handler({ detail: { page: {}, visitId: 'server-visit', cached: false } });
    handler({ detail: { page: {}, visitId: 'client-visit', cached: true } });
    handler({ detail: { page: {}, visitId: 'metadata-reload', cached: false } });

    assert.equal(reload.mock.callCount(), 0);
});

test('removes the history metadata listener when the account layout unmounts', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const cleanup = source.slice(source.indexOf('onUnmounted(() => {'));

    assert.match(cleanup, /if \(removeHistoryNavigationListener\) \{\s+removeHistoryNavigationListener\(\);\s+removeHistoryNavigationListener = null;/);
});

test('compiles the app shell template', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const { descriptor } = parse(source);

    assert.deepEqual(compileTemplate({ source: descriptor.template!.content, filename: 'AppShell.vue', id: 'app-shell' }).errors, []);
});

test('keeps an acid green non-interactive top safe-area backing on every page including authentication', () => {
    const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');
    const backing = styles.match(/#app::before,\s*html\[data-native-platform='ios'\] body::before\s*\{([^}]+)\}/)?.[1];

    assert.ok(backing);
    assert.match(backing, /content:\s*'';/);
    assert.match(backing, /position:\s*fixed;/);
    assert.match(backing, /inset:\s*0 0 auto;/);
    assert.match(backing, /height:\s*var\(--app-inset-top\);/);
    assert.match(backing, /background:\s*var\(--brand-acid\);/);
    assert.match(backing, /pointer-events:\s*none;/);
    assert.doesNotMatch(backing, /(?:padding|margin|transform|opacity):/);
});

test('keeps top safe-area backing below modal layers', () => {
    const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');
    const backing = styles.match(/#app::before,\s*html\[data-native-platform='ios'\] body::before\s*\{([^}]+)\}/)?.[1];
    assert.ok(backing);
    const backingLayer = Number(backing.match(/z-index:\s*(\d+);/)?.[1]);

    assert.equal(backingLayer, 30);
    for (const path of [
        '../resources/js/Components/ui/sheet/SheetOverlay.vue',
        '../resources/js/Components/ui/dialog/DialogOverlay.vue',
        '../resources/js/Components/ui/alert-dialog/AlertDialogContent.vue',
    ]) {
        const source = readFileSync(new URL(path, import.meta.url), 'utf8');
        const overlayLayer = Number(source.match(/\bz-(\d+)\b/)?.[1]);
        assert.ok(overlayLayer > backingLayer, `${path} must remain above the decorative backing`);
    }
});

test('reserves iOS bottom scroll room for floating tabs and excludes side rails', () => {
    const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');

    assert.match(styles, /--app-inset-top: var\(--inset-top, env\(safe-area-inset-top, 0px\)\);/);
    assert.match(styles, /--app-inset-bottom: var\(--inset-bottom, env\(safe-area-inset-bottom, 0px\)\);/);
    assert.match(styles, /\.native-tabs:not\(\.without-bottom-nav, \.right-rail-navigation, \.expanded-phone-layout, \.unfolded-phone-layout\) \.app-page-content \{\s*padding-bottom: calc\(var\(--app-inset-bottom\) \+ var\(--bottom-nav-space\)/);
    assert.match(styles, /html\[data-native-platform='ios'\]:has\(\.native-tabs:not\(\.without-bottom-nav, \.right-rail-navigation, \.expanded-phone-layout, \.unfolded-phone-layout\)\) \{\s*scroll-padding-bottom: calc\(var\(--app-inset-bottom\) \+ var\(--bottom-nav-space\)\);/);
});

test('reveals the active destination label and keeps Add separate and icon-only', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');
    const navigation = source.slice(source.indexOf('v-if="!usesNativeTabs && !usesRightRail"'));

    assert.match(navigation, /aria-label="Primary"/);
    assert.match(navigation, /v-if="!usesNativeTabs && !usesRightRail"/);
    assert.match(navigation, /bottom-nav-dock[^"\n]*rounded-full[^"\n]*bg-card/);
    assert.match(navigation, /v-for="item in navItems"/);
    assert.match(navigation, /<\/nav>\s*<Button[^>]*class="bottom-nav-add[^"]*rounded-full[^"]*bg-card[^"]*"/);
    assert.match(navigation, /aria-label="Add"\s+aria-haspopup="dialog"/);
    assert.match(navigation, /<component :is="item.icon"[^>]*aria-hidden="true"/);
    assert.match(navigation, /:aria-label="item.label"/);
    assert.match(navigation, /bottom-nav-label[^"]*" aria-hidden="true">\{\{ item.label \}\}<\/span>/);
    assert.doesNotMatch(navigation, /\/>\s*Add\s*<\/Button>/);
    assert.match(navigation, /bottom-nav-link[^"\n]*min-w-11[^"\n]*rounded-full/);
    assert.match(source, /page.props.buff.native_navigation && !isNativeAndroid/);
    assert.doesNotMatch(source, /app-sidebar|sidebar-navigation/);
    assert.doesNotMatch(navigation, /sm:hidden/);
    assert.match(source, /mobileNavContent.value\?\.getBoundingClientRect\(\).height/);
    assert.match(navigation, /:aria-expanded="addDrawerOpen"/);
    assert.match(styles, /\.bottom-nav-link\[aria-current='page'\],[\s\S]*?background: var\(--primary\);/);
    assert.match(styles, /\.bottom-nav-label \{[^}]*max-inline-size: 0;[^}]*opacity: 0;/);
    assert.match(styles, /\.bottom-nav-link\[aria-current='page'\] \.bottom-nav-label \{[^}]*max-inline-size: 6rem;[^}]*opacity: 1;/);
    assert.match(styles, /@media \(prefers-reduced-motion: no-preference\) \{\s*html:not\(\[data-reduce-motion\]\) \.bottom-nav-link \{\s*transition: flex-grow 200ms/);
    assert.match(styles, /html:has\(\.bottom-nav:not\(\[data-hidden='true'\]\)\)(?:\s*,[^{}]+)?\s*\{[^}]*scroll-padding-bottom:[^}]*var\(--bottom-nav-space\)/);
});

test('lists Goals under Settings and links directly to the nested editor', () => {
    const settings = readFileSync(new URL('../resources/js/Pages/Settings.vue', import.meta.url), 'utf8');
    const editor = readFileSync(new URL('../resources/js/Pages/Settings/Goals.vue', import.meta.url), 'utf8');
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');

    const health = settings.match(/<SettingsGroup title="Health & nutrition">([^]*?)<\/SettingsGroup>/)?.[1];
    assert.ok(health, 'Health & nutrition group is present');
    assert.match(health, /<SettingsRow href="\/settings\/goals"[^>]*>Goals<\/SettingsRow>/);
    assert.match(editor, /<SettingsPageHeader>Goals<\/SettingsPageHeader>/);
    assert.match(editor, /\.put\('\/settings\/goals'/);
    assert.doesNotMatch(shell, /href: '\/goals'/);
});

test('keeps the settings back control separate from the page title', () => {
    const source = readFileSync(new URL('../resources/js/Components/SettingsPageHeader.vue', import.meta.url), 'utf8');

    assert.match(source, /items-center gap-1/);
    assert.match(source, /type="button"/);
    assert.match(source, /@click="goBack"/);
    assert.doesNotMatch(source, /absolute left-0/);
});

test('resets account edits and errors to the latest saved profile', () => {
    const source = readFileSync(new URL('../resources/js/Pages/Settings/Account.vue', import.meta.url), 'utf8');
    const declaration = source.match(/const accountForm = useForm\([^]*?\n\}\)\);/)?.[0];
    assert.ok(declaration);
    const account = {name: 'Mason', email: 'mason@example.com', timezone: 'Europe/London'};
    const page = {props: {buff: {account}}};
    const form = new Function('useForm', 'page', `${declaration}; return accountForm;`)(useForm, page);

    for (const saved of [account, {name: 'Saved name', email: 'saved@example.com', timezone: 'America/New_York'}]) {
        page.props.buff.account = saved;
        Object.assign(form, {name: 'Unsaved name', email: 'invalid', timezone: 'Asia/Tokyo'});
        form.setError('email', 'Enter a valid email.');
        form.resetAndClearErrors();

        assert.deepEqual(form.data(), saved);
        assert.deepEqual(form.errors, {});
    }
});

test('keeps Settings navigation on landscape iPad while hiding compact tabs on detail screens', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const expression = source.match(/const hideBottomNavigation = computed\(\(\) => (.+)\);/)?.[1];
    assert.ok(expression);
    const hidden = new Function('path', 'isSettingsSubpage', 'usesTabletSettingsNavigation', 'usesWideFloatingNavigation = {value: false}', `return ${expression};`);

    for (const [path, expected] of [['/settings', true], ['/settings/units', true], ['/account/forgot-password', true], ['/', false], ['/progress', false], ['/workouts', false], ['/weekly', true]] as const) {
        assert.equal(hidden({value: path}, {value: path.startsWith('/settings/')}, ref(false)), expected, path);
        if (path.startsWith('/settings')) assert.equal(hidden({value: path}, ref(path !== '/settings'), ref(true)), false, path);
        assert.equal(hidden({value: path}, {value: path.startsWith('/settings/')}, ref(false), ref(true)), path === '/account/forgot-password', `${path} wide dock`);
    }
    const settings = readFileSync(new URL('../resources/js/Pages/Settings.vue', import.meta.url), 'utf8');
    assert.match(settings, /<SettingsPageHeader back-href="\/" back-label="Back to previous screen">Settings<\/SettingsPageHeader>/);
});

test('uses the shared Settings Back action from the page header', () => {
    const source = readFileSync(new URL('../resources/js/Components/SettingsPageHeader.vue', import.meta.url), 'utf8');
    const declaration = source.match(/function goBack\([^]*?\n\}/)?.[0];
    assert.ok(declaration);

    for (const fallback of ['/', '/settings']) {
        const events: unknown[] = [];
        const goBack = new Function('backFromSettings', 'props', `${declaration}; return goBack;`)(
            (url: string) => events.push(url),
            {backHref: fallback},
        );

        goBack();
        assert.deepEqual(events, [fallback]);
    }
});

test('handles Android Back on Settings and subpages without leaving the app', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declaration = source.match(/function handleNativeAndroidBack\([^]*?\n\}/)?.[0];
    assert.ok(declaration);

    for (const destination of ['/settings', '/settings/units']) {
        const events: unknown[] = [];
        const back = new Function('window', 'addDrawerOpen', 'isSettingsSubpage', 'path', 'backFromSettings', `${declaration}; return handleNativeAndroidBack;`)(
            Object.assign(new EventTarget(), {history: {length: 2, back: () => events.push('unsafe history')}}),
            {value: false}, {value: destination !== '/settings'}, {value: destination},
            (fallback = '/settings') => events.push(fallback),
        );

        assert.equal(back(), true);
        assert.deepEqual(events, [destination === '/settings' ? '/' : '/settings']);
    }
});

test('names settings selection and inventory controls for assistive technology', () => {
    const exercise = readFileSync(new URL('../resources/js/Pages/Settings/Exercise.vue', import.meta.url), 'utf8');
    const assistants = readFileSync(new URL('../resources/js/Pages/Settings/ConnectedAssistants.vue', import.meta.url), 'utf8');

    assert.match(exercise, /role="radiogroup" aria-label="Exercise calorie eat-back"/);
    assert.match(exercise, /role="radio"/);
    assert.match(exercise, /:aria-checked="eatBackForm\.eat_back === option\.value"/);
    assert.match(assistants, /aria-label="Authorized assistants"/);
    assert.doesNotMatch(assistants, /aria-labelledby="authorized-assistants-heading"/);
});

test('keeps assistant setup available beside the address copy action without terminal instructions', () => {
    const assistants = readFileSync(new URL('../resources/js/Pages/Settings/ConnectedAssistants.vue', import.meta.url), 'utf8');

    assert.match(assistants, /Connect an assistant/);
    assert.match(assistants, /aria-label="Copy MCP server address"/);
    assert.match(assistants, /openAssistantSetup/);
    assert.doesNotMatch(assistants, /settings-form-actions|shareMcpEndpoint/);
    assert.doesNotMatch(assistants, /Desktop setup/);
    assert.doesNotMatch(assistants, /codex mcp/);
});

test('shows the Buff logo in setup flow headers', () => {
    const source = readFileSync(new URL('../resources/js/Components/SetupFlow.vue', import.meta.url), 'utf8');

    assert.match(source, /publicAssetUrl\('\/logo\.svg'\)/);
    assert.match(source, /publicAssetUrl\('\/logo-dark\.svg'\)/);
});

test('shows the health provider name only in the settings page header', () => {
    const source = readFileSync(new URL('../resources/js/Pages/Settings/Health.vue', import.meta.url), 'utf8');

    assert.match(source, /<SettingsPageHeader>{{ healthImport\?\.name \?\? 'Health' }}<\/SettingsPageHeader>/);
    assert.doesNotMatch(source, /<h2[^>]*>{{ healthImport\?\.name }}<\/h2>/);
});

test('configures subscriptions from the signed-in shell and gates the Photo shortcut', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const prompt = readFileSync(new URL('../resources/js/Components/Add/PhotoUpgradePrompt.vue', import.meta.url), 'utf8');

    assert.match(source, /configureCurrentAccount\(page\.props\.buff\.account\)/);
    assert.match(source, /v-if="photoContext && subscriptionActive"/);
    assert.match(source, /<PhotoUpgradePrompt v-else[^>]*:kind="photoContext\?\.kind \?\? 'meal'"[^>]*@upgrade="closeDrawerImmediately"/);
    assert.match(prompt, /href="\/settings\/subscription"[^>]*@start="emit\('upgrade'\)"/);
});

test('hands native ad reconciliation to the shell lifecycle and measured mobile navigation', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');

    assert.match(source, /createAdCoordinator/);
    assert.match(source, /router\.on\('before'/);
    assert.match(source, /adCoordinator\.beforeNavigation/);
    assert.match(source, /adCoordinator\.beforeNavigation\('\/overlay'\)/);
    assert.match(source, /addDrawerOpen\.value \|\| adOverlayOpen \? '\/overlay' : url/);
    assert.match(source, /ref="mobileNavContent"/);
    assert.match(source, /getBoundingClientRect\(\)\.height/);
    assert.match(source, /needs_sign_in === false/);
    assert.match(source, /adCoordinator\.destroy\(\)/);
    assert.match(styles, /var\(--ad-banner-height, 0px\)/);
});

test('exposes active navigation and retryable sync state', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');

    assert.equal(source.match(/:aria-current="isActive\([^)]*\) \? 'page' : undefined"/g)?.length, 2);
    assert.match(source, /buffSyncStatus\(page\.props\.buff\.sync, syncInProgress\.value, online\.value\)/);
    assert.match(source, /Retry sync/);
    assert.match(source, /:role="syncStatus\.kind === 'failed' \? 'alert' : 'status'"/);
});

test('hides the native banner while sheets and modals cover the app', () => {
    const source = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');

    assert.match(source, /MutationObserver\(syncAdOverlayVisibility\)/);
    assert.match(source, /sheet-overlay/);
    assert.match(source, /dialog-overlay/);
    assert.match(source, /alert-dialog-overlay/);
    assert.match(source, /data-native-overlay/);
    assert.match(source, /adCoordinator\.beforeNavigation\('\/overlay'\)/);
    assert.match(source, /adOverlayObserver\?\.disconnect\(\)/);
});

test('refreshes UMP privacy status with the shared teen-safe audience fallback', () => {
    const source = readFileSync(new URL('../resources/js/Pages/Settings.vue', import.meta.url), 'utf8');
    const ads = readFileSync(new URL('../resources/js/ads.ts', import.meta.url), 'utf8');

    assert.match(source, /adPrivacyOptionsRequired\(page\.props\.buff\.ad_audience \?\? 'teen'\)/);
    assert.match(ads, /adPrivacyOptionsRequired[\s\S]+bridge\.ump\.requestInfo\(\)[\s\S]+privacyOptionsRequired === true/);
});
