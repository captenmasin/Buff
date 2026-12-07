import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {compile, createSSRApp, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import viteConfig from '../vite.config.ts';
import {foodSearchUrl, responseErrorMessage} from '../resources/js/foodRequests.ts';

test('renders the search landmark and input instead of resolving the Search icon', async () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/FoodSearchPanel.vue', import.meta.url), 'utf8');
    const template = source.match(/<search\b[^]*?<\/search>/)?.[0];
    assert.ok(template);
    const vuePlugin = viteConfig.plugins.find(plugin => plugin?.name === 'vite:vue');
    const html = await renderToString(createSSRApp({
        template,
        compilerOptions: vuePlugin.api.options.template.compilerOptions,
        components: {
            FoodLoggingBar: {template: '<div><slot /></div>'}, X: {template: '<svg />'}, ArrowRight: {template: '<svg />'},
            Input: {props: ['modelValue'], template: '<input type="search" :value="modelValue">'},
            Button: {template: '<button><slot /></button>'},
        },
        setup: () => ({foodSearch: 'oats', foodSearchQuery: 'oats', foodSearchField: null, searchInputId: 'food-search', autoFocus: false, scanning: false, chooser: false, emit: () => {}, retryFoodSearch: () => {}, resetFoodSearch: () => {}, clearFoodSearch: () => {}}),
    }));

    assert.match(html, /<search aria-label="Find food and drinks">/);
    assert.match(html, /<input[^>]*type="search"[^>]*value="oats"/);
    assert.match(html, /aria-label="Clear food search"/);
    assert.match(html, /<button[^>]*type="submit"[^>]*aria-label="Search food and drinks"/);
});

test('hides entry shortcuts and photo tools while a query is active and restores them when cleared', async () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/FoodSearchPanel.vue', import.meta.url), 'utf8');
    const template = source.match(/<search\b[^]*?<slot v-if="!foodSearchQuery" name="actions" \/>/)?.[0];
    assert.ok(template);
    for (const query of ['', 'chicken', '']) {
        const html = await renderToString(createSSRApp({
            template: '<Panel><template #actions><button>Recipes</button><button>Add manually</button></template></Panel>',
            components: {Panel: {
                template: `<section>${template}</section>`,
                compilerOptions: viteConfig.plugins.find(plugin => plugin?.name === 'vite:vue').api.options.template.compilerOptions,
                components: {
                    FoodLoggingBar: {props: ['tools'], template: '<div><slot /><button v-if="tools">Take photo</button><button v-if="tools">Scan barcode</button></div>'},
                    Input: {props: ['modelValue'], template: '<input :value="modelValue">'}, Button: {template: '<button><slot /></button>'},
                    X: {template: '<svg />'}, ArrowRight: {template: '<svg />'},
                },
                setup: () => ({foodSearch: query, foodSearchQuery: query, foodSearchField: null, searchInputId: 'search', autoFocus: false, scanning: false, chooser: false, emit: () => {}, retryFoodSearch: () => {}, resetFoodSearch: () => {}, clearFoodSearch: () => {}}),
            }},
        }));
        if (query) assert.doesNotMatch(html, /Recipes|Add manually|Take photo|Scan barcode/);
        else for (const label of ['Recipes', 'Add manually', 'Take photo', 'Scan barcode']) assert.ok(html.includes(label), `${label}: ${html}`);
    }
});

for (const chooser of [false, true]) {
    test(`loads ${chooser ? 'recent foods' : 'previous meals'} for the selected date and supports retry after failure`, async () => {
        const source = readFileSync(new URL('../resources/js/Components/Add/FoodSearchPanel.vue', import.meta.url), 'utf8');
        const declaration = source.match(/async function loadPreviousMeals\([^]*?\n\}/)?.[0];
        assert.ok(declaration);
        const recentLoading = ref(false), recentError = ref(''), meals = ref([]), recentFoods = ref([]);
        const recentRequest = new AbortController();
        const requests: {url: string; options: any}[] = [];
        let fail = true;
        const get = async (url: string, options: any) => {
            requests.push({url, options});
            if (fail) throw new Error('Offline');
            return {data: {previousFoodEntries: [{id: 'food'}], recentMeals: [{id: 'meal'}]}};
        };
        const load = new Function('props', 'page', 'axios', 'recentLoading', 'recentError', 'meals', 'recentFoods', 'recentRequest', `${stripTypeScriptTypes(declaration)}; return loadPreviousMeals;`)(
            {date: '2026-12-01', chooser}, {version: 'current-assets'}, {get}, recentLoading, recentError, meals, recentFoods, recentRequest,
        );

        await load();
        assert.equal(recentLoading.value, false);
        assert.ok(recentError.value);
        fail = false;
        await load();
        assert.equal(recentError.value, '');
        assert.deepEqual(meals.value, [{id: 'meal'}]);
        assert.deepEqual(recentFoods.value, [{id: 'food'}]);
        assert.equal(requests[1].url, '/meals/recent');
        assert.deepEqual(requests[1].options.params, {date: '2026-12-01'});
        assert.deepEqual(requests[1].options.headers, {Accept: 'application/json'});
        recentRequest.abort();
        await load();
        assert.equal(recentError.value, '');
    });
}

test('keeps the retry action visible and busy until recent foods finish loading', async () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/FoodSearchPanel.vue', import.meta.url), 'utf8');
    const declaration = source.match(/async function loadPreviousMeals\([^]*?\n\}/)![0];
    const response = Promise.withResolvers<any>();
    const recentLoading = ref(false), recentError = ref('Couldn’t load recent foods'), meals = ref([]), recentFoods = ref([]);
    const load = new Function('props', 'page', 'axios', 'recentLoading', 'recentError', 'meals', 'recentFoods', 'recentRequest', `${stripTypeScriptTypes(declaration)}; return loadPreviousMeals;`)(
        {date: '2026-12-02', chooser: true}, {version: ''}, {get: () => response.promise}, recentLoading, recentError, meals, recentFoods, new AbortController(),
    );

    const pending = load();
    assert.equal(recentLoading.value, true);
    assert.equal(recentError.value, 'Couldn’t load recent foods');
    response.resolve({data: {previousFoodEntries: [{id: 'food'}]}});
    await pending;

    assert.equal(recentLoading.value, false);
    assert.equal(recentError.value, '');
    assert.deepEqual(recentFoods.value, [{id: 'food'}]);
});

test('renders recent-food and previous-meal errors with an accessible retry action', async () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/FoodSearchPanel.vue', import.meta.url), 'utf8');
    const start = source.indexOf('<div v-else-if="!foodSearchQuery && recentError"');
    const template = source.slice(start, source.indexOf('</div>', start) + '</div>'.length).replace('v-else-if', 'v-if');

    for (const [recentError, recentLoading, foodSearchQuery] of [
        ['Couldn’t load recent foods', false, ''],
        ['Couldn’t load recent foods', true, ''],
        ['Couldn’t load previous meals', false, ''],
        ['Couldn’t load recent foods', false, 'oats'],
    ] as const) {
        const html = await renderToString(createSSRApp({
            template,
            components: {
                CircleAlert: {template: '<svg />'},
                Button: {props: ['loading', 'loadingLabel'], template: '<button :disabled="loading" :aria-busy="loading || undefined"><span v-if="loading">{{ loadingLabel }}</span><slot v-else /></button>'},
            },
            setup: () => ({foodSearchQuery, recentError, recentLoading, loadPreviousMeals: () => {}}),
        }));

        if (foodSearchQuery) {
            assert.doesNotMatch(html, /role="alert"|<button/);
            continue;
        }

        assert.match(html, new RegExp(`<p[^>]*role="alert"[^>]*>${recentError}</p>`));
        assert.doesNotMatch(html, /Please try again|Retry recent foods/);
        if (recentLoading) {
            assert.match(html, /<button[^>]*disabled[^>]*aria-busy="true"/);
            assert.match(html, /Retrying…/);
        } else {
            assert.match(html, /<button\b[^>]*>[^]*?\bRetry\b[^]*?<\/button>/);
        }
    }
});

test('updates shared input values before notifying search listeners', () => {
    const source = readFileSync(new URL('../resources/js/Components/ui/input/Input.vue', import.meta.url), 'utf8');
    const template = source.match(/<template>([\s\S]*?)<\/template>/)?.[1];
    const declaration = source.match(/function updateValue\(event: Event\): void \{[\s\S]*?\n\}/)?.[0];
    assert.ok(template);
    assert.ok(declaration);
    class InputTarget { value = ''; }

    for (const [number, values, expected] of [
        [false, ['A', 'Ab', 'Thai peanut', ''], ['A', 'Ab', 'Thai peanut', '']],
        [true, ['0', '0.2', ''], [0, 0.2, '']],
    ] as const) {
        const model = ref<string | number>('');
        const observed: (string | number)[] = [];
        const updateValue = new Function('HTMLInputElement', 'model', 'modifiers', `${stripTypeScriptTypes(declaration)}; return updateValue;`)(InputTarget, model, {number});
        const vnode = compile(template)({
            attrs: {onInput: () => observed.push(model.value)}, updateValue,
            inputValue: '', cn: () => '', props: {class: ''},
        }, []);
        const target = new InputTarget();

        for (const value of values) {
            target.value = value;
            for (const handler of [vnode.props!.onInput].flat()) handler({target});
        }

        assert.deepEqual(observed, expected);
    }
});

test('serializes the visible food query and device locale into the request URL', () => {
    assert.equal(foodSearchUrl('crème & yogurt', 'fr-FR'), '/food-products/search?q=cr%C3%A8me+%26+yogurt&locale=fr-FR');
});

test('distinguishes custom food placeholders and keeps brand labels free of history icons', async () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/FoodSearchPanel.vue', import.meta.url), 'utf8');
    const start = source.indexOf('<Button\n                    v-for="result in displayedFoodResults"');
    const template = source.slice(start, source.indexOf('</Button>', start) + '</Button>'.length);
    const thumbnailSource = readFileSync(new URL('../resources/js/Components/FoodThumbnail.vue', import.meta.url), 'utf8');
    const thumbnailTemplate = thumbnailSource.match(/<template>([\s\S]*?)<\/template>/)?.[1];
    assert.ok(thumbnailTemplate);

    for (const [brand, image_url, source_type] of [['Previous item', undefined, 'custom'], [null, null, 'custom'], ['Fage', '', 'barcode']]) {
        const html = await renderToString(createSSRApp({
            template,
            components: {
                Button: {template: '<button><slot /></button>'}, History: {template: '<svg data-icon="history" />'}, Plus: {template: '<svg />'},
                FoodThumbnail: {
                    props: ['src', 'class', 'icon'],
                    template: thumbnailTemplate,
                    components: {Pencil: {template: '<svg data-icon="custom" />'}, Utensils: {template: '<svg data-icon="utensils" />'}, Barcode: {template: '<svg data-icon="barcode" />'}},
                    setup: props => ({props, showImage: Boolean(props.src), loaded: false, icon: props.icon, iconSize: 20, cn: (...classes: string[]) => classes.filter(Boolean).join(' ')}),
                },
            },
            setup: () => ({
                displayedFoodResults: [{id: 'protein-bar', type: 'previous_meal', source_type, name: 'Protein bar', brand, image_url, calories: 215}],
                previousMealPortionLabel: () => '60g', emit: () => {},
            }),
        }));

        assert.match(html, /<span[^>]*class="[^"]*bg-muted[^"]*size-10[^"]*"[^>]*><svg[^>]*aria-hidden="true"/);
        assert.match(html, new RegExp(`data-icon="${source_type === 'custom' ? 'custom' : 'utensils'}"`));
        assert.doesNotMatch(html, /data-icon="history"/);
        assert.doesNotMatch(html, /<img\b/);
        assert.doesNotMatch(html, /Previous item|Logged before/);
        assert.match(html, /Protein bar/);
        assert.match(html, /215/);
        assert.match(html, /60g/);
        if (brand === 'Fage') assert.match(html, /Fage/);
    }
});

test('omits the Enter hint and only shows an empty result after submitting', async () => {
    const source = readFileSync(new URL('../resources/js/Components/Add/FoodSearchPanel.vue', import.meta.url), 'utf8');
    const start = source.indexOf('<div v-else-if="foodSearchSubmitted');
    const end = source.indexOf('<slot name="footer"', start);
    const template = source.slice(start, end).replace('v-else-if', 'v-if');

    for (const submitted of [false, true]) {
        const html = await renderToString(createSSRApp({
            template,
            components: {Button: {template: '<button><slot /></button>'}, Pencil: {template: '<svg />'}},
            setup: () => ({foodSearchSubmitted: submitted, foodSearchQuery: 'milk', foodSearchLoading: false, addCustomFood: () => {}}),
        }));

        if (submitted) {
            assert.match(html, /No foods found for “milk”/);
            assert.doesNotMatch(html, /Press Enter to search/);
        } else {
            assert.doesNotMatch(html, /Press Enter to search/);
            assert.doesNotMatch(html, /No foods found/);
        }
    }
    assert.match(source, /@input="resetFoodSearch"/);
    assert.match(source, /@submit.prevent="retryFoodSearch"/);
});

test('submits food search only on Enter and ignores invalidated replies', async (context) => {
    context.mock.timers.enable({apis: ['setTimeout']});
    const source = readFileSync(new URL('../resources/js/Components/Add/FoodSearchPanel.vue', import.meta.url), 'utf8');
    const declarations = ['resetFoodSearch', 'retryFoodSearch', 'searchFoodProducts', 'clearFoodSearch'].map((name) => {
        const declaration = source.match(new RegExp(`(?:async )?function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration, name);
        return declaration;
    }).join('\n');
    const requests: (ReturnType<typeof Promise.withResolvers<{data: {products: {id: string; type?: string}[]}}>> & {url: string})[] = [];
    const get = (url: string) => {
        const response = Promise.withResolvers<{data: {products: {id: string; type?: string}[]}}>();
        requests.push({...response, url});
        return response.promise;
    };
    const controls = new Function('ref', 'window', 'navigator', 'axios', 'foodSearchUrl', 'responseErrorMessage', `
        const foodSearch = ref('');
        const foodSearchResults = ref([]);
        const foodSearchError = ref('');
        const foodSearchLoading = ref(false);
        const foodSearchSubmitted = ref(false);
        let focusCount = 0, blurCount = 0;
        const foodSearchField = ref({$el: {focus: () => focusCount++, blur: () => blurCount++}});
        let foodSearchRequestId = 0;
        ${stripTypeScriptTypes(declarations)}
        return {resetFoodSearch, retryFoodSearch, clearFoodSearch, focusCount: () => focusCount, blurCount: () => blurCount, query: foodSearch, results: foodSearchResults, error: foodSearchError, loading: foodSearchLoading, submitted: foodSearchSubmitted};
    `)(ref, globalThis, {language: 'en-US'}, {get}, foodSearchUrl, responseErrorMessage);

    controls.query.value = 'mi';
    controls.resetFoodSearch();
    context.mock.timers.tick(100);
    controls.query.value = ' milk ';
    controls.resetFoodSearch();
    context.mock.timers.tick(249);
    assert.equal(requests.length, 0);
    context.mock.timers.tick(1);
    context.mock.timers.tick(10000);
    assert.equal(requests.length, 0);
    assert.equal(controls.submitted.value, false);
    assert.equal(controls.blurCount(), 0);
    controls.retryFoodSearch();
    assert.equal(controls.submitted.value, true);
    assert.equal(controls.blurCount(), 1);
    assert.equal(requests[0].url, '/food-products/search?q=milk&locale=en-US');

    controls.query.value = 'oat';
    controls.resetFoodSearch();
    requests[0].resolve({data: {products: [{id: 'old-milk'}]}});
    await requests[0].promise;
    assert.deepEqual(controls.results.value, []);
    assert.equal(controls.loading.value, false);
    context.mock.timers.tick(250);
    assert.equal(requests.length, 1);
    controls.retryFoodSearch();
    assert.equal(requests[1].url, '/food-products/search?q=oat&locale=en-US');
    const products = [{id: 'oat'}, {id: 'history', type: 'previous_meal'}];
    requests[1].resolve({data: {products}});
    await requests[1].promise;
    assert.deepEqual(controls.results.value, products);

    controls.query.value = 'chocolate';
    controls.resetFoodSearch();
    context.mock.timers.tick(250);
    controls.retryFoodSearch();
    controls.clearFoodSearch();
    assert.equal(controls.focusCount(), 1);
    requests[2].reject({response: {data: {message: 'Stale request failed'}}});
    await requests[2].promise.catch(() => {});
    assert.deepEqual(controls.results.value, []);
    assert.equal(controls.error.value, '');
    assert.equal(controls.loading.value, false);
    controls.query.value = 'A';
    controls.resetFoodSearch();
    context.mock.timers.tick(250);
    controls.retryFoodSearch();
    assert.equal(requests.length, 3);
    assert.equal(controls.blurCount(), 3);

    controls.query.value = 'milk';
    controls.resetFoodSearch();
    controls.retryFoodSearch();
    context.mock.timers.tick(250);
    assert.equal(requests.length, 4);
    requests[3].resolve({data: {products: [{id: 'fresh-milk'}]}});
    await requests[3].promise;
    assert.deepEqual(controls.results.value, [{id: 'fresh-milk'}]);
    assert.equal(controls.loading.value, false);
});

test('extracts validation messages from parsed and native string responses', () => {
    const payload = {errors: {barcode: ['You are offline and this barcode is not stored on this device.']}};

    assert.equal(responseErrorMessage({response: {data: payload}}, 'barcode', 'Fallback'), payload.errors.barcode[0]);
    assert.equal(responseErrorMessage({response: {data: JSON.stringify(payload)}}, 'barcode', 'Fallback'), payload.errors.barcode[0]);
    assert.equal(responseErrorMessage({response: {data: {message: 'Safe server message.'}}}, 'barcode', 'Fallback'), 'Safe server message.');
    assert.equal(responseErrorMessage(new Error('Network'), 'barcode', 'Fallback'), 'Fallback');
});

test('keeps retryable food search in Add', () => {
    const add = readFileSync(new URL('../resources/js/Components/Add/FoodSearchPanel.vue', import.meta.url), 'utf8');

    assert.match(add, /foodSearchUrl\([^)]*navigator\.language\)/);
    assert.match(add, /role="alert"/);
    assert.match(add, />\s*Retry\s*</);

    assert.match(add, /const requestId = \+\+foodSearchRequestId/);
});

test('shows short-query guidance only for one non-whitespace character', () => {
    for (const path of ['../resources/js/Components/Add/FoodSearchPanel.vue']) {
        const source = readFileSync(new URL(path, import.meta.url), 'utf8');
        const hint = source.match(/<p v-else-if="[^"\n]*length === 1"[^>]*>[^<]*<\/p>/)?.[0];
        assert.ok(hint);
        const render = compile(hint.replace('v-else-if', 'v-if'));

        for (const [query, visible] of [['', false], [' ', false], ['A', true], [' A ', true], ['Ab', false]] as const) {
            const vnode = render({foodSearchQuery: query.trim(), searchQuery: query}, []);
            assert.equal(vnode.type === 'p', visible);
            if (visible) assert.equal(vnode.children, 'Enter one more character to search.');
        }
    }
});
