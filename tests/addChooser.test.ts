import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {computed, createSSRApp, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import { compileTemplate, parse } from 'vue/compiler-sfc';

const source = readFileSync(new URL('../resources/js/Components/Add/AddChooser.vue', import.meta.url), 'utf8');
const {descriptor} = parse(source);

async function renderChooser(subscriptionActive: boolean): Promise<string> {
    const icon = {template: '<svg aria-hidden="true" />'};
    const declaration = source.match(/const foodChoices: AddChoice\[\] = \[[^]*?\n\];/)![0];
    const choices = new Function('ScanBarcode', 'Camera', 'Pencil', 'NutritionLabel', `${stripTypeScriptTypes(declaration)}; return {foodChoices};`)(icon, icon, icon, icon);

    return renderToString(createSSRApp({
        template: descriptor.template!.content,
        components: {
            Button: {props: ['variant'], template: '<button :data-variant="variant"><slot /></button>'},
            FoodSearchPanel: {props: ['date', 'meal', 'chooser', 'loadRecent'], template: '<section :data-date="date" :data-meal="meal"><input type="search" aria-label="Search food and drinks"><slot name="actions" /><slot name="footer" /></section>'},
            LockKeyhole: icon,
        },
        setup: () => ({...choices, date: '2026-12-02', meal: 'dinner', props: {subscriptionActive}, emit: () => {}}),
    }));
}

test('prioritizes food search and offers only food entry destinations', async () => {
    assert.deepEqual(compileTemplate({ source: descriptor.template!.content, filename: 'AddChooser.vue', id: 'add-chooser' }).errors, []);
    const html = await renderChooser(false);
    assert.match(html, /data-date="2026-12-02" data-meal="dinner"/);
    assert.match(html, /<input type="search" aria-label="Search food and drinks">/);
    assert.deepEqual(
        [...source.matchAll(/label: '([^']*)'/g)].map(([, label]) => label),
        ['Scan barcode', 'Meal photo', 'Custom food', 'Nutrition label'],
    );
    assert.match(source, /extra: \{scan: '1'\}/);
    assert.match(source, /extra: \{kind: 'nutrition_label'\}/);
    assert.doesNotMatch(html, /Workout/);
    assert.match(source, /@select="emit\('selectFood', \$event\)"/);
    assert.equal(source.match(/emit\('select', choice.mode, choice.extra\)/g)?.length, 1);
    assert.doesNotMatch(source, /choice\.description|toneClasses|truncate|size-10/);
});

test('marks photo analysis as locked when the cached server expiry is inactive', async () => {
    const free = await renderChooser(false);
    const paid = await renderChooser(true);

    assert.match(free, /class="sr-only">Buff\+ required<\/span>/);
    assert.equal(free.match(/Buff\+ required/g)?.length, 2);
    assert.doesNotMatch(paid, /Buff\+/);
});

test('opens meal photos and nutrition labels in their respective flows from the standalone chooser', () => {
    const page = readFileSync(new URL('../resources/js/Pages/Add.vue', import.meta.url), 'utf8');
    const declarations = ['startPhoto', 'openAddMode'].map(name => {
        const declaration = page.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration);
        return declaration;
    }).join('\n');
    const events: string[][] = [];
    const open = new Function('selectedMealType', 'openPhotoMeal', 'openNutritionLabel', `${stripTypeScriptTypes(declarations)}; return openAddMode;`)(
        ref('lunch'), (meal: string) => events.push(['meal', meal]), (meal: string) => events.push(['nutrition_label', meal]),
    );

    open('photo');
    open('photo', {kind: 'nutrition_label'});

    assert.deepEqual(events, [['meal', 'lunch'], ['nutrition_label', 'lunch']]);
});

for (const subscriptionActive of [false, true]) {
    test(`gives all food entry methods equal emphasis for ${subscriptionActive ? 'Buff+' : 'free'} users`, async () => {
        const html = await renderChooser(subscriptionActive);
        const buttons = [...html.matchAll(/<button\b([^>]*)>([^]*?)<\/button>/g)];
        const barcode = buttons.find(([, , content]) => content.includes('Scan'))!;
        const photo = buttons.find(([, , content]) => content.includes('Meal photo'))!;
        const custom = buttons.find(([, , content]) => content.includes('Custom'))!;

        assert.match(barcode[1], /data-variant="surface"/);
        assert.match(photo[1], /data-variant="surface"/);
        assert.match(custom[1], /data-variant="surface"/);
        assert.equal(buttons.length, 4);
        assert.doesNotMatch(html, /Recipes/);
        assert.equal(buttons.filter(([, attributes]) => attributes.includes('data-variant="default"')).length, 0);
    });
}

test('shows three recent foods until a search query is entered', () => {
    const panel = readFileSync(new URL('../resources/js/Components/Add/FoodSearchPanel.vue', import.meta.url), 'utf8');
    const declaration = panel.match(/const displayedFoodResults = computed\([^]*?\n\}\);/)![0];
    const query = ref('');
    const results = ref([{id: 'search-result'}]);
    const recent = ref([{id: 'first'}, {id: 'second'}, {id: 'third'}, {id: 'fourth'}]);
    const displayed = new Function('computed', 'props', 'foodSearchQuery', 'recentFoods', 'foodSearchResults', `${declaration}; return displayedFoodResults;`)(computed, {chooser: true}, query, recent, results);

    assert.deepEqual(displayed.value, [{id: 'first'}, {id: 'second'}, {id: 'third'}]);
    query.value = 'oats';
    assert.deepEqual(displayed.value, [{id: 'search-result'}]);
});

test('opens a selected food for the current day and meal without leaving the page', () => {
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declaration = shell.match(/function selectAddFood\([^]*?\n\}/)![0];
    const events: unknown[] = [];
    const food = {type: 'previous_meal', id: 'food'};
    const select = new Function('closeAddDrawer', 'barcodeScanner', 'selectedAddMeal', `${stripTypeScriptTypes(declaration)}; return selectAddFood;`)(
        () => assert.fail('Review must remain inside the open Add drawer'),
        {value: {openFoodResult: (result: unknown, meal: string) => events.push([result, meal])}},
        ref('lunch'),
    );

    select(food);

    assert.deepEqual(events, [[food, 'lunch']]);
});

test('routes an empty search to the chooser custom food action instead of stacking drawers', () => {
    const panel = readFileSync(new URL('../resources/js/Components/Add/FoodSearchPanel.vue', import.meta.url), 'utf8');
    const declaration = panel.match(/function addCustomFood\([^]*?\n\}/)![0];

    for (const chooser of [false, true]) {
        const events: unknown[] = [];
        const add = new Function('props', 'emit', 'openFoodEditor', `${stripTypeScriptTypes(declaration)}; return addCustomFood;`)(
            {chooser, meal: 'dinner'}, (name: string) => events.push(name), (mode: string, meal: string) => events.push([mode, meal]),
        );
        add();
        assert.deepEqual(events, chooser ? ['custom'] : [['custom', 'dinner']]);
    }

    assert.match(source, /@custom="emit\('select', 'custom'\)"/);
});

test('starts food review with fresh state and the chosen meal, falling back to the current meal', () => {
    const entry = readFileSync(new URL('../resources/js/Components/Add/FoodEntrySheet.vue', import.meta.url), 'utf8');
    const declaration = entry.match(/function openFoodResult\([^]*?\n\}/)![0];
    const selectedMealType = ref('breakfast');
    const barcodeMealForm = {date: '2026-12-01'};
    const events: unknown[] = [];
    const food = {id: 'food'};
    const open = new Function('props', 'closeLoggingSheet', 'selectedMealType', 'smartMealType', 'barcodeMealForm', 'selectFoodResult', `${stripTypeScriptTypes(declaration)}; return openFoodResult;`)(
        {date: '2026-12-02', meal: 'lunch'}, () => events.push('reset'), selectedMealType, () => 'snacks', barcodeMealForm, (result: unknown) => events.push(result),
    );

    open(food, 'dinner');
    assert.equal(selectedMealType.value, 'dinner');
    assert.equal(barcodeMealForm.date, '2026-12-02');
    assert.deepEqual(events, ['reset', food]);
    open(food);
    assert.equal(selectedMealType.value, 'lunch');
    open(food, null);
    assert.equal(selectedMealType.value, 'snacks');
    assert.match(entry, /v-if="foodAddSheetOpen && !webScannerOpen"[^>]*aria-label="Back to Add options"[^>]*@click="back"/);
});
