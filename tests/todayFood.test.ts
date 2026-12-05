import {DropdownMenuRoot as DropdownMenu, DropdownMenuTrigger} from 'reka-ui';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {PhBarcode as Barcode, PhDrop as Droplet, PhEgg as Drumstick, PhForkKnife as Utensils, PhBread as Wheat} from '@phosphor-icons/vue';
import {computed, createSSRApp, nextTick, ref, watch} from 'vue';
import {renderToString} from 'vue/server-renderer';

const source = readFileSync(new URL('../resources/js/Pages/Today.vue', import.meta.url), 'utf8');
const template = source.match(/^( +)<section aria-label="Food diary">[\s\S]*?^\1<\/section>/m)?.[0];
assert.ok(template);
const thumbnailSource = readFileSync(new URL('../resources/js/Components/FoodThumbnail.vue', import.meta.url), 'utf8');
const thumbnailTemplate = thumbnailSource.match(/<template>([\s\S]*?)<\/template>/)?.[1];
const macroDeclaration = source.match(/const macroDetails = \[[\s\S]*?\] as const;/)?.[0];
assert.ok(thumbnailTemplate);
assert.ok(macroDeclaration);
const macroDetails = new Function('Drumstick', 'Wheat', 'Droplet', `${stripTypeScriptTypes(macroDeclaration)}; return macroDetails;`)(Drumstick, Wheat, Droplet);
const mealTypes = ['breakfast', 'lunch', 'dinner', 'snacks'];

async function renderFood(entries = {}, collapsedMealTypes: string[] = [], mealPhotosCache = new Map(), buttonHandlers = new Map<string, () => void>(), openAddDrawer = (_meal: string) => {}, mealActions = {openMeal: (..._args: unknown[]) => {}, requestDelete: (..._args: unknown[]) => {}}) {
    const summary = {date: '2026-12-01', entries};
    const helpers = ['mealCalories', 'mealPortionLabel'].map(name => {
        const declaration = source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration);

        return stripTypeScriptTypes(declaration);
    }).join('\n');
    const methods = new Function('props', `${helpers}; return {mealCalories, mealPortionLabel};`)({summary});
    const state = source.match(/const collapsedMeals = ref[^]*?;\n/)?.[0];
    assert.ok(state);
    const collapsedMeals = new Function('ref', `${stripTypeScriptTypes(state)}; return collapsedMeals;`)(ref);
    for (const meal of collapsedMealTypes) collapsedMeals.value[meal] = true;

    return renderToString(createSSRApp({
        template,
        components: {
            Button: {
                props: ['as', 'href'],
                template: '<component :is="as || \'button\'" :href="href"><slot /></component>',
                setup: (_props, {attrs}) => {
                    const label = String(attrs['aria-label'] ?? '');
                    buttonHandlers.set(label, attrs.onClick as () => void);
                },
            },
            SwipeActions: {props: ['label'], template: '<div><slot /><slot name="actions" :trigger="null" :drawer="false" :run="action => action()" /></div>'},
            FoodThumbnail: {
                props: ['src', 'class', 'loading', 'iconSize'],
                components: {Barcode, Utensils},
                template: thumbnailTemplate,
                setup: props => ({
                    props, icon: 'utensils', showImage: computed(() => Boolean(props.src)), loaded: false,
                    cn: (...classes: string[]) => classes.filter(Boolean).join(' '),
                }),
            },
            ...Object.fromEntries(['Plus', 'ChevronRight', 'Pencil', 'Trash2'].map(name => [name, {template: '<svg />'}])),
        },
        setup: () => ({
            summary, mealTypes, isToday: true, Link: 'a', ...mealActions, ...methods,
            collapsedMeals, macroDetails, mealPhotosCache, openAddDrawer,
            mealLabels: {breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks'},
            mealIcons: Object.fromEntries(mealTypes.map(meal => [meal, {template: '<svg />'}])),
        }),
    }).provide('weight', 'duotone').provide('size', 24));
}

test('keeps every meal available to add to on an empty day', async () => {
    const html = await renderFood();

    for (const meal of mealTypes) {
        assert.match(html, new RegExp(`<button[^>]*type="button"[^>]*aria-label="Add ${meal}"`));
        assert.match(html, new RegExp(`aria-label="Add ${meal}"`));
        assert.match(html, new RegExp(`<div id="today-meal-${meal}"[^>]* inert aria-hidden="true">`));
    }
    assert.doesNotMatch(html, /No .* yet\.|No food logged|<li>/);
    assert.doesNotMatch(html, /href="\/add\?mode=food/);
});

test('opens the shared Add card with each meal already selected', async () => {
    const addHandlers = new Map<string, () => void>();
    const selectedMeals: string[] = [];
    await renderFood({}, [], new Map(), addHandlers, meal => selectedMeals.push(meal));

    for (const meal of mealTypes) {
        const click = addHandlers.get(`Add ${meal}`);
        assert.equal(typeof click, 'function');
        click!();
    }

    assert.deepEqual(selectedMeals, mealTypes);
});

test('opens logged meals by default and lets each collapse independently', async () => {
    const entries = {
        breakfast: [{id: 'coffee', name: 'Flat white', source_type: 'custom', portion_quantity: 250, portion_unit: 'ml', calories: 110, protein_g: 6, carbs_g: 12, fat_g: 4}],
        lunch: [{id: 'bowl', name: 'Chicken bowl', source_type: 'custom', portion_quantity: 350, portion_unit: 'g', calories: 570, protein_g: 38, carbs_g: 50, fat_g: 24}],
    };

    const initial = await renderFood(entries);
    const collapsed = await renderFood(entries, ['lunch']);

    for (const meal of ['breakfast', 'lunch']) {
        assert.match(initial, new RegExp(`data-open="true" aria-label="${meal === 'breakfast' ? 'Breakfast' : 'Lunch'}"`));
        assert.match(initial, new RegExp(`aria-expanded="true" aria-controls="today-meal-${meal}"`));
        assert.match(initial, new RegExp(`<div id="today-meal-${meal}"[^>]* aria-hidden="false">`));
    }
    assert.match(collapsed, /data-open="false" aria-label="Lunch"/);
    assert.match(collapsed, /data-open="true" aria-label="Breakfast"/);
    assert.match(collapsed, /aria-expanded="false" aria-controls="today-meal-lunch"/);
    assert.match(collapsed, /<div id="today-meal-lunch"[^>]* inert aria-hidden="true">/);
    assert.doesNotMatch(collapsed, /<div id="today-meal-breakfast"[^>]* inert/);
    assert.match(collapsed, /570 kcal/);
    assert.match(collapsed, /aria-label="Add lunch"/);
});

test('shows each food and its portion with the total for its own meal', async () => {
    const html = await renderFood({
        breakfast: [{id: 'oats', name: 'Overnight oats with berries', source_type: 'custom', portion_quantity: 250, portion_unit: 'g', calories: 269, protein_g: 8, carbs_g: 39, fat_g: 9},
            {id: 'coffee', name: 'Flat white', source_type: 'custom', portion_quantity: 250, portion_unit: 'ml', calories: 110, protein_g: 6, carbs_g: 12, fat_g: 4}],
        lunch: [{id: 'bowl', name: 'Chicken bowl', source_type: 'recipe', portion_quantity: 2, portion_unit: null, calories: 570, protein_g: 38, carbs_g: 50, fat_g: 24}],
    });

    assert.match(html, /379 kcal/);
    assert.match(html, /570 kcal/);
    assert.match(html, /250g/);
    assert.match(html, /250ml/);
    assert.match(html, /2 servings/);
    assert.match(html, /aria-label="View Overnight oats with berries"/);
    assert.match(html, /aria-label="Edit Overnight oats with berries"/);
    assert.match(html, /aria-label="Delete Overnight oats with berries"/);
    assert.equal((html.match(/<li>/g) ?? []).length, 3);
    assert.equal((html.match(/aria-label="Add (breakfast|lunch|dinner|snacks)"/g) ?? []).length, 4);
    assert.doesNotMatch(html, />0 kcal</);
});

test('keeps food content aligned with meal headings while extending desktop rows into the gutter', async () => {
    const html = await renderFood({lunch: [{id: 'toast', name: 'Toast', calories: 215, protein_g: 9, carbs_g: 18, fat_g: 7}]});
    const meal = html.match(/<section[^>]*aria-label="Lunch"[^>]*>/)?.[0];
    const row = html.match(/<button[^>]*aria-label="View Toast"[^>]*>/)?.[0];

    assert.ok(meal);
    assert.doesNotMatch(meal, /\bpx-4\b/);
    assert.ok(row);
    assert.match(row, /\bpx-4\b/);
    assert.doesNotMatch(row, /\bsm:px-0\b/);
    assert.match(row, /\brounded-none\b/);
    assert.match(html, /id="today-meal-lunch" class="t-acc-panel sm:-mx-4"/);
    assert.match(html, /class="[^"]*px-4 sm:px-0"><h3/);
});

test('keeps circular icon-only swipe actions labelled for their food and confirms deletion before removing it', async () => {
    const entry = {id: 'toast', name: 'Toast with peanut butter', calories: 215, protein_g: 9, carbs_g: 18, fat_g: 7};
    const buttons = new Map<string, () => void>();
    const opened: unknown[][] = [];
    const deletions: unknown[][] = [];
    const html = await renderFood({dinner: [entry]}, [], new Map(), buttons, () => {}, {
        openMeal: (...args: unknown[]) => { opened.push(args); },
        requestDelete: (...args: unknown[]) => { deletions.push(args); },
    });
    const edit = html.match(/<button[^>]*aria-label="Edit Toast with peanut butter"[^>]*>[\s\S]*?<\/button>/)?.[0];
    const remove = html.match(/<button[^>]*aria-label="Delete Toast with peanut butter"[^>]*>[\s\S]*?<\/button>/)?.[0];

    buttons.get('Edit Toast with peanut butter')!();
    buttons.get('Delete Toast with peanut butter')!();

    assert.deepEqual(opened, [[entry, 'dinner', null, 'edit']]);
    assert.deepEqual(deletions, [['meal', 'toast', 'Delete Toast with peanut butter from Dinner?']]);
    for (const action of [edit, remove]) {
        assert.ok(action);
        assert.match(action, /size="icon"/);
        assert.match(action, /\brounded-full\b/);
        assert.equal(action.replace(/<[^>]+>/g, '').trim(), '');
    }
});

test('shows available thumbnails and gives each macro an icon and accessible label', async () => {
    const nutrition = {calories: 108, protein_g: 7.2, carbs_g: 20, fat_g: 0};
    const entries = {
        breakfast: [
            {id: 'oats', name: 'Oats', image_url: 'https://food.example/oats.jpg', ...nutrition},
            {id: 'toast', name: 'Toast', ...nutrition},
            {id: 'banana', name: 'Banana', ...nutrition},
        ],
    };
    const photos = new Map([['toast', {photos: [{url: 'https://photos.example/toast.jpg'}]}]]);
    const html = await renderFood(entries, [], photos);
    const rows = html.match(/<li>[\s\S]*?<\/li>/g) ?? [];

    assert.match(rows[0], /<img[^>]+src="https:\/\/food.example\/oats.jpg"[^>]+loading="lazy"[^>]+alt=""/);
    assert.match(rows[1], /<img[^>]+src="https:\/\/photos.example\/toast.jpg"/);
    assert.doesNotMatch(rows[2], /<img/);
    assert.equal((rows[2].match(/viewBox="0 0 256 256"/g) ?? []).length, 4);
    assert.match(rows[0], /aria-describedby="today-food-nutrition-oats"/);
    for (const [label, grams] of [['Protein', 7], ['Carbs', 20], ['Fat', 0]]) {
        assert.match(rows[0], new RegExp(`title="${label}"[^]*?<svg[^>]*aria-hidden="true"[^>]*>[^]*?opacity="0.2"[^]*?class="sr-only">${label}</span><span>${grams} g</span>`));
    }
    const collapsed = await renderFood(entries, ['breakfast'], photos);
    assert.match(collapsed, /<div id="today-meal-breakfast"[^>]* inert aria-hidden="true">/);
    assert.equal((collapsed.match(/<img/g) ?? []).length, 2);
});

test('looks up galleries on arrival and skips entries in sections the user collapses', async () => {
    const prefetch = source.slice(source.indexOf('const visibleMealsWithoutImages'), source.indexOf('async function loadMealPhotos'));
    const collapsedMeals = ref<Record<string, boolean>>({});
    const props = {
        mealTypes: ['breakfast', 'lunch'],
        summary: {entries: {
            breakfast: [
                {id: 'toast', source_type: 'custom'},
                {id: 'yogurt', source_type: 'barcode'},
                {id: 'oats', source_type: 'custom', image_url: 'https://food.example/oats.jpg'},
            ],
            lunch: [{id: 'soup', source_type: 'custom'}],
        }},
    };
    const requested: string[] = [];
    new Function('computed', 'watch', 'props', 'collapsedMeals', 'page', 'window', 'navigator', 'fetchMealPhotos', prefetch)(
        computed, watch, props, collapsedMeals, {props: {buff: {account: {}}}}, {}, {onLine: true},
        async (id: string) => { requested.push(id); },
    );

    assert.deepEqual(requested, ['toast', 'soup']);
    requested.length = 0;
    collapsedMeals.value.lunch = true;
    await nextTick();
    assert.deepEqual(requested, ['toast']);
});

test('exposes swipe actions at the open snap point and hides them again when closed', async () => {
    const source = readFileSync(new URL('../resources/js/Components/SwipeActions.vue', import.meta.url), 'utf8');
    const declaration = source.match(/function syncExpanded\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const row = ref({scrollLeft: 0});
    const actions = ref({offsetWidth: 120});
    const expanded = ref(false);
    const sync = new Function('row', 'actions', 'expanded', 'cancelPress', `${declaration}; return syncExpanded;`)(row, actions, expanded, () => {});

    for (const [offset, visible] of [[0, false], [70, false], [120, true], [0, false], [-120, true]] as const) {
        row.value.scrollLeft = offset;
        sync();
        assert.equal(expanded.value, visible);
    }
    assert.match(source, /:inert="!expanded"/);

    const template = source.match(/<template>([\s\S]*?)<\/template>/)?.[1];
    assert.ok(template);
    const html = await renderToString(createSSRApp({
        template,
        components: {DropdownMenu, DropdownMenuTrigger, DropdownMenuContent: {template: '<span />'}, AppSheet: {template: '<span />'}, CloseButton: {template: '<button />'}, Button: {template: '<button><slot /></button>'}, More: {template: '<svg />'}},
        setup: () => ({menuOpen: false, setMenuOpen() {}, finishMenuClose() {}, openDrawer() {}, finishDrawerClose() {}, drawerOpen: false, titleId: 'oats-actions', label: 'Oats', expanded: false, trigger: null, syncExpanded() {}, handleEscape() {}, handleContentFocus() {}, closeActions() {}}),
    }));
    assert.match(html, /<button[^>]*aria-haspopup="menu"[^>]*aria-label="Actions for Oats"/);
    assert.match(html, /role="group" aria-label="Actions for Oats" inert/);
});
