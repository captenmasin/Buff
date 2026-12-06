import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { router, useForm } from '@inertiajs/vue3';
import { computed, createSSRApp, nextTick, ref } from 'vue';
import {renderToString} from 'vue/server-renderer';
import {recipeItemFromSearchResult} from '../resources/js/foodLogging.ts';
import {portionNutrition} from '../resources/js/quickLog.ts';

test('refreshes the recipe drawer after saving and closes it only after logging succeeds', () => {
    const controls = recipeEditor();
    controls.recipeForm.name = 'Porridge';
    controls.recipeForm.items.push({name: 'Oats'});

    controls.saveRecipe();
    assert.equal(controls.requests[0].url, '/recipes');
    assert.deepEqual(controls.events, []);
    controls.requests[0].options.onSuccess();
    assert.deepEqual(controls.events, ['changed']);
    controls.recipeForm.name = 'Updated porridge';
    controls.recipeForm.items.push({name: 'Oats'});
    controls.editingRecipe.value = {id: 'recipe'};
    controls.saveRecipe();
    assert.equal(controls.requests[1].url, '/recipes/recipe');
    controls.requests[1].options.onSuccess();
    assert.deepEqual(controls.events, ['changed', 'changed']);
    controls.logRecipe();
    assert.equal(controls.requests[2].url, '/meals/recipe');
    assert.equal(controls.events.includes('saved'), false);
    controls.requests[2].options.onSuccess();
    assert.equal(controls.events.at(-1), 'saved');
});

const recipeSource = readFileSync(new URL('../resources/js/Components/RecipeMode.vue', import.meta.url), 'utf8');
const mealEditorSource = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');
const addSource = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
const themeSource = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');

function recipeEditor() {
    const declarations = ['round', 'customCalories', 'newCustomItem', 'resetIngredientEditor', 'resetRecipeEditor', 'startCreate', 'startEdit', 'startLog', 'returnToRecipes', 'back', 'saveRecipe', 'logRecipe'].map(name => {
        const declaration = recipeSource.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration, name);
        return declaration;
    }).join('\n');
    return new Function('useForm', 'ref', `
        const recipeForm = useForm({name: '', servings: 1, items: []});
        const logForm = useForm({recipe_id: '', servings: 1, meal_type: 'lunch'});
        const creating = ref(false), editingRecipe = ref(null), selectedRecipe = ref(null), transitionDirection = ref('forward');
        const customItem = ref({name: ''}), customItemError = ref(''), customIngredientOpen = ref(false), shakingButton = ref(null);
        const editingItemIndex = ref(null), ingredientSource = ref(null), ingredientDetailsOpen = ref(false);
        const props = {meal: 'lunch', mealTypes: ['breakfast', 'lunch', 'dinner', 'snacks']};
        const events = [], errors = [], requests = [];
        const emit = event => events.push(event);
        const showValidationError = (message, button = 'save') => errors.push({message, button});
        const smartMealType = () => 'lunch';
        for (const form of [recipeForm, logForm]) {
            form.post = (url, options) => requests.push({url, options});
            form.put = (url, options) => requests.push({url, options});
        }
        ${stripTypeScriptTypes(declarations)}
        return {recipeForm, logForm, creating, editingRecipe, selectedRecipe, customItem, customIngredientOpen, errors, requests, events, saveRecipe, logRecipe, startCreate, startEdit, startLog, back};
    `)(useForm, ref);
}

test('uses the violet brand palette for food accents', () => {
    assert.match(themeSource, /--food: var\(--brand-violet\);/);
    assert.match(themeSource, /--food: #a99fff;/i);
    assert.doesNotMatch(themeSource, /--food: #(9a5720|e0a06a);/i);
});

test('explains the empty recipe state and offers one creation action', async () => {
    const template = recipeSource.match(/<section v-else key="list"[^]*?<\/section>/)?.[0].replace('v-else', '');
    assert.ok(template);
    const html = await renderToString(createSSRApp({
        template,
        components: {
            Button: {template: '<button><slot /></button>'}, Plus: {template: '<svg />'}, UtensilsCrossed: {template: '<svg />'},
        },
        setup: () => ({embedded: true, recipes: [], startCreate: () => {}}),
    }));

    assert.match(html, /No recipes yet/);
    assert.match(html, /Add ingredients and set the number of servings/);
    assert.match(html, /Create your first recipe/);
    assert.equal(html.match(/<button\b/g)?.length, 1);
});

test('uses singular ingredient copy only for a one-item saved recipe', () => {
    const label = recipeSource.match(/<span[^>]*>(\{\{ recipe.calories \}\} kcal · \{\{ recipe.items.length \}\}[^<]*)<\/span>/)?.[1];
    assert.ok(label);

    for (const [count, expected] of [[0, '165 kcal · 0 ingredients'], [1, '165 kcal · 1 ingredient'], [2, '165 kcal · 2 ingredients']] as const) {
        const recipe = { calories: 165, items: Array(count).fill({}) };

        const text = label.replace(/\{\{(.*?)\}\}/g, (_, expression) => String(new Function('recipe', `return (${expression});`)(recipe)));

        assert.equal(text, expected);
    }
});

test('keeps custom food accessible and removes recipes from the shared add chooser', () => {
    const chooser = readFileSync(new URL('../resources/js/Components/Add/AddChooser.vue', import.meta.url), 'utf8');
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    assert.match(addSource, /<AddChooser[^>]*@select="openAddMode"/);
    assert.match(chooser, /mode: 'custom'/);
    assert.doesNotMatch(chooser, /mode: 'recipe'/);
    assert.doesNotMatch(addSource, /<RecipeMode/);
    assert.match(shell, /<AddChooser[^>]*@select="openAddMode"/);
});

test('keeps food search primary and groups the alternative entry actions', () => {
    const foodSearchCard = readFileSync(new URL('../resources/js/Components/Add/FoodSearchPanel.vue', import.meta.url), 'utf8');

    assert.match(foodSearchCard, /<search aria-label="Find food and drinks"/);
    assert.match(foodSearchCard, /@submit.prevent="retryFoodSearch"/);
    assert.match(foodSearchCard, /aria-label="Search food and drinks"/);
    assert.doesNotMatch(foodSearchCard, /Other ways to log food|@click="startScan"|<div class="grid/);
    assert.match(foodSearchCard, /aria-label="Clear food search"/);
    assert.match(foodSearchCard, /Add manually/);
    assert.doesNotMatch(foodSearchCard, /<h2[^>]*>Search food<\/h2>/);
});

test('exposes product portions and recipe log controls accessibly', () => {
    const foodEntry = readFileSync(new URL('../resources/js/Components/Add/FoodEntrySheet.vue', import.meta.url), 'utf8');
    assert.match(foodEntry, /:aria-label="`Amount/);
    assert.match(foodEntry, /aria-label="Portion preset"/);
    assert.match(foodEntry, /v-model="selectedPortionKey"/);
    assert.match(foodEntry, /barcodeMealForm\.errors/);
    assert.match(recipeSource, /required class="mt-1"/);
    assert.match(recipeSource, /logForm\.clearErrors\(\)/);
    assert.match(recipeSource, /:aria-label="`Delete \$\{recipe\.name\}`"/);
});

test('shows custom macro errors and clears corrected workout creation errors', () => {
    assert.match(mealEditorSource, /customMealForm\.errors\[field\[0\]\]/);

    const workoutEditorSource = readFileSync(new URL('../resources/js/Components/Add/WorkoutEditor.vue', import.meta.url), 'utf8');
    for (const field of ['title', 'calories_burned', 'time']) {
        assert.match(workoutEditorSource, new RegExp(`workoutForm\\.clearErrors\\('${field}'\\)`));
    }
});

test('reports invalid recipe servings on submit and clears the error after correction', () => {
    const controls = recipeEditor();
    controls.logForm.servings = 0;

    controls.logRecipe();

    assert.equal(controls.logForm.errors.servings, 'Servings must be between 0.1 and 100.');
    assert.equal(controls.requests.length, 0);
    assert.equal(controls.logForm.errors.servings, 'Servings must be between 0.1 and 100.');
    controls.logForm.servings = 0.15;
    controls.logRecipe();
    assert.deepEqual(controls.logForm.errors, {});
    assert.equal(controls.requests[0].url, '/meals/recipe');
});

test('clears corrected custom food fields independently', () => {
    const template = mealEditorSource.match(/<form[^>]*@submit.prevent="addCustomMeal"[^>]*>[\s\S]*?<\/form>/)?.[0];
    assert.ok(template);

    for (const field of ['name', 'portion_quantity', 'portion_unit'] as const) {
        const input = template.match(/<(?:Input|NumberField|Select)\b[^>]*>/g)?.find((tag) => tag.includes(`="customMealForm.${field}"`));
        const handler = input?.match(/@update:model-value="([^"]+)"/)?.[1];
        assert.ok(handler, `${field} change handler`);
        const form = useForm({ name: 'Corrected meal', portion_quantity: 350, portion_unit: 'ml', protein_g: 45 });
        const errors = { name: 'Required', portion_quantity: 'Too large', portion_unit: 'Invalid unit', protein_g: 'Too large' };
        form.setError(errors);
        const values = form.data();

        const portionSource = mealEditorSource.slice(mealEditorSource.indexOf('function updateCustomPortion('), mealEditorSource.indexOf('function applyAnalysisDraft('));
        const updateCustomPortion = new Function('customMealForm', 'analysisContext', 'customPortionSource', `${stripTypeScriptTypes(portionSource)}; return updateCustomPortion;`)(form, { value: null }, {value: null});
        new Function('customMealForm', 'updateCustomPortion', handler === 'updateCustomPortion' ? 'updateCustomPortion(customMealForm.portion_quantity)' : handler)(form, updateCustomPortion);

        assert.deepEqual(form.errors, Object.fromEntries(Object.entries(errors).filter(([key]) => key !== field)));
        assert.deepEqual(form.data(), values);
    }
});

test('preserves custom food and photo review scroll only for validation errors', async (context) => {
    const declaration = mealEditorSource.match(/function addCustomMeal\(\) \{[\s\S]*?\n\}/)?.[0];
    assert.ok(declaration);

    const visits: { url: string; data: Record<string, unknown>; preserveScroll: unknown }[] = [];
    context.mock.method(router, 'post', (url, data, options) => {
        visits.push({ url, data, preserveScroll: options.preserveScroll });
        options.onError({ name: 'The name field is required.' });
    });

    for (const analysisId of ['', '01a07176-6e67-7ab0-b155-7d367354c529']) {
        const form = useForm({ date: '2026-09-04', meal_type: 'lunch', name: '', portion_quantity: 100, portion_unit: 'g', protein_g: '', carbs_g: '60', fat_g: '20', analysis_id: analysisId });
        const submit = new Function('customMealForm', 'selectedMealType', 'hapticImpact', 'analysisContext', 'canAddCustomMeal', `${declaration}; return addCustomMeal;`)(form, { value: 'dinner' }, () => {}, {value: analysisId ? {id: analysisId} : null}, {value: true});

        submit();
        await Promise.resolve();

        assert.deepEqual(visits.at(-1), {
            url: '/meals/custom',
            data: { date: '2026-09-04', meal_type: 'dinner', name: '', portion_quantity: 100, portion_unit: 'g', protein_g: 0, carbs_g: 60, fat_g: 20, analysis_id: analysisId },
            preserveScroll: 'errors',
        });
        assert.equal(form.errors.name, 'The name field is required.');
        assert.equal(form.analysis_id, analysisId);
        assert.equal(form.carbs_g, '60');
    }

    assert.equal(visits.length, 2);
});

test('resets abandoned recipe drafts before opening another editor', () => {
    const controls = recipeEditor();
    controls.startCreate();
    controls.recipeForm.name = 'Abandoned draft';
    controls.recipeForm.items.push({name: 'Oats'});
    controls.customItem.value.name = 'Milk';
    controls.customIngredientOpen.value = true;

    controls.back();
    controls.startCreate();

    assert.equal(controls.recipeForm.name, '');
    assert.deepEqual(controls.recipeForm.items, []);
    assert.equal(controls.customItem.value.name, '');
    assert.equal(controls.customIngredientOpen.value, false);
});

test('blocks invalid custom ingredients and exposes nested item errors', () => {
    assert.match(recipeSource, /Number\.isFinite\(portionQuantity\)/);
    assert.match(recipeSource, /macroValues\.some\(\(value\) => !Number\.isFinite\(value\) \|\| value < 0 \|\| value > 1000\)/);
    assert.match(recipeSource, /customItemError\.value = 'Amount must be between 0\.1 and 10,000 g or ml\.'/);
    assert.match(recipeSource, /function recipeItemErrors\(index: number\): string\[\]/);
    assert.match(recipeSource, /v-for="error in recipeItemErrors\(index\)"/);
    assert.match(recipeSource, /role="alert"/);
});

function customIngredientEditor(values: Record<string, unknown> = {}) {
    const declarations = ['customCalories', 'newCustomItem', 'resetIngredientEditor', 'setIngredientDraft', 'selectIngredient', 'editItem', 'updateIngredientQuantity', 'enterManualIngredient', 'removeItem', 'addCustomItem'].map((name) => {
        const declaration = recipeSource.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration, name);

        return declaration;
    }).join('\n');

    return new Function('values', 'recipeItemFromSearchResult', 'portionNutrition', `
        ${stripTypeScriptTypes(declarations)}
        const customItem = { value: { ...newCustomItem(), name: 'QA ingredient', ...values } };
        const recipeForm = { items: [], clearErrors: () => {} };
        const feedback = [];
        const ingredientTrigger = {value: {focus: () => feedback.push('focus')}}, ingredientsList = {value: null}, customIngredientOpen = {value: true};
        const toast = {success: message => feedback.push(message)}, nextTick = callback => callback();
        const customItemError = { value: '' };
        const editingItemIndex = {value: null}, ingredientSource = {value: null}, ingredientDetailsOpen = {value: false};
        const ingredientCalories = {get value() {return ingredientSource.value ? portionNutrition(ingredientSource.value, Number(customItem.value.portion_quantity)).calories : customCalories();}};
        return { customItem, recipeForm, customItemError, customIngredientOpen, editingItemIndex, ingredientSource, ingredientDetailsOpen, ingredientCalories, feedback, addCustomItem, selectIngredient, editItem, updateIngredientQuantity, resetIngredientEditor, enterManualIngredient, removeItem };
    `)(values, recipeItemFromSearchResult, portionNutrition);
}

test('rejects empty and malformed custom macros without resetting or appending the ingredient', () => {
    for (const field of ['protein_g', 'carbs_g', 'fat_g']) {
        for (const value of ['', ' ', '--', 'invalid', Number.NaN, Infinity, -Infinity, null, undefined]) {
            const editor = customIngredientEditor({ [field]: value });
            const draft = editor.customItem.value;

            editor.addCustomItem();

            assert.equal(editor.customItemError.value, 'Protein, carbs, and fat must each be between 0 and 1,000 g.');
            assert.deepEqual(editor.recipeForm.items, []);
            assert.equal(editor.customItem.value, draft);
            assert.equal(editor.customItem.value[field], value);
        }
    }
});

test('rejects empty malformed nonfinite and out-of-range custom quantities before append', () => {
    for (const quantity of ['', '--', Number.NaN, Infinity, null, 0, 0.01, 10000.1]) {
        const editor = customIngredientEditor({ portion_quantity: quantity });
        const draft = editor.customItem.value;

        editor.addCustomItem();

        assert.equal(editor.customItemError.value, 'Amount must be between 0.1 and 10,000 g or ml.');
        assert.deepEqual(editor.recipeForm.items, []);
        assert.equal(editor.customItem.value, draft);
    }
});

test('preserves valid zero decimal and boundary custom ingredient values', () => {
    for (const [quantity, protein, carbs, fat, calories] of [[0.1, 0, 0, 0, 0], [100, 1.25, 0.5, 2.25, 27], [10000, 1000, 1000, 1000, 17000]]) {
        const editor = customIngredientEditor({ name: '  Valid ingredient  ', portion_quantity: quantity, portion_unit: 'ml', protein_g: protein, carbs_g: carbs, fat_g: fat });

        editor.addCustomItem();

        assert.equal(editor.customItemError.value, '');
        assert.deepEqual(editor.recipeForm.items, [{ name: 'Valid ingredient', food_product_id: null, portion_quantity: quantity, portion_unit: 'ml', calories, protein_g: protein, carbs_g: carbs, fat_g: fat }]);
        assert.deepEqual(editor.customItem.value, { name: '', portion_quantity: 100, portion_unit: 'g', protein_g: 0, carbs_g: 0, fat_g: 0 });
        assert.equal(editor.customIngredientOpen.value, false);
        assert.deepEqual(editor.feedback, ['focus', 'Valid ingredient added.']);
    }
});

const ingredientProduct = {id: 'product-oats', name: 'Oats', barcode: '123', nutrition_unit: 'g', calories_per_100: 389, protein_per_100: 16.9, carbs_per_100: 66.3, fat_per_100: 6.9};

test('reuses product nutrition and scales ingredients from the original amount without drift', () => {
    const editor = customIngredientEditor();
    editor.selectIngredient(ingredientProduct);
    for (const quantity of [33, 170, 50]) {
        editor.customItem.value.portion_quantity = quantity;
        editor.updateIngredientQuantity();
    }
    assert.equal(editor.ingredientCalories.value, 195);
    assert.equal(editor.customItem.value.protein_g, 8.45);
    editor.addCustomItem();
    assert.deepEqual(editor.recipeForm.items[0], {name: 'Oats', food_product_id: 'product-oats', portion_quantity: 50, portion_unit: 'g', calories: 195, protein_g: 8.45, carbs_g: 33.15, fat_g: 3.45});
});

test('reuses previous food portions without treating meal IDs as product IDs', () => {
    const previous = {type: 'previous_meal', id: 'meal', source_type: 'custom', name: 'Soup', portion_quantity: 250, portion_unit: 'ml', calories: 150, protein_g: 8, carbs_g: 25, fat_g: 2};
    assert.deepEqual(recipeItemFromSearchResult(previous), {name: 'Soup', food_product_id: null, portion_quantity: 250, portion_unit: 'ml', calories: 150, protein_g: 8, carbs_g: 25, fat_g: 2});
    for (const override of [{portion_quantity: null}, {portion_quantity: 0}, {portion_quantity: NaN}, {portion_unit: null}, {portion_unit: 'serving'}]) {
        assert.equal(recipeItemFromSearchResult({...previous, ...override}), null);
    }
});

test('ingredient editing replaces its row and cancellation leaves the saved ingredient untouched', () => {
    const editor = customIngredientEditor();
    editor.selectIngredient(ingredientProduct);
    editor.addCustomItem();
    const original = {...editor.recipeForm.items[0]};
    editor.editItem(0);
    editor.customItem.value.name = 'Unsaved change';
    editor.customItem.value.portion_quantity = 0;
    editor.addCustomItem();
    assert.deepEqual(editor.recipeForm.items, [original]);
    editor.resetIngredientEditor();
    assert.deepEqual(editor.recipeForm.items, [original]);
    editor.editItem(0);
    editor.customItem.value.portion_quantity = 200;
    editor.updateIngredientQuantity();
    editor.addCustomItem();
    assert.equal(editor.recipeForm.items.length, 1);
    assert.equal(editor.recipeForm.items[0].calories, 778);
    assert.equal(editor.recipeForm.items[0].food_product_id, 'product-oats');
    assert.equal(editor.feedback.at(-1), 'Oats updated.');
});

test('manual nutrition detaches the product and removing rows keeps the edited ingredient index correct', () => {
    const editor = customIngredientEditor();
    for (const name of ['First', 'Second']) {
        editor.selectIngredient({...ingredientProduct, name});
        editor.addCustomItem();
    }
    editor.editItem(1);
    editor.removeItem(0);
    assert.equal(editor.editingItemIndex.value, 0);
    editor.ingredientSource.value = null;
    Object.assign(editor.customItem.value, {protein_g: 10, carbs_g: 20, fat_g: 5});
    editor.addCustomItem();
    assert.equal(editor.recipeForm.items[0].name, 'Second');
    assert.equal(editor.recipeForm.items[0].food_product_id, null);
    assert.equal(editor.recipeForm.items[0].calories, 165);
    editor.editItem(0);
    editor.removeItem(0);
    assert.equal(editor.editingItemIndex.value, null);
    assert.equal(editor.customIngredientOpen.value, false);
});

test('edits saved recipes with the existing recipe form and update endpoint', () => {
    assert.match(recipeSource, /const editingRecipe = ref<Recipe \| null>\(null\)/);
    assert.match(recipeSource, /recipeForm\.items = recipe\.items\.map\(\(item\) => \(\{\.\.\.item\}\)\)/);
    assert.match(recipeSource, /recipeForm\.put\(`\/recipes\/\$\{editingRecipe\.value\.id\}`/);
    assert.match(recipeSource, /:aria-label="`Edit \$\{recipe\.name\}`"/);

});

test('names the panel for creating and editing recipes and restores the list title', () => {
    const declaration = recipeSource.match(/const title = computed\([^]*?;/)?.[0];
    assert.ok(declaration);
    const creating = ref(false);
    const editingRecipe = ref<{id: string} | null>(null);
    const selectedRecipe = ref(null);
    const title = new Function('computed', 'creating', 'editingRecipe', 'selectedRecipe', `${declaration}; return title;`)(computed, creating, editingRecipe, selectedRecipe);

    assert.equal(title.value, 'Recipes');
    creating.value = true;
    assert.equal(title.value, 'New recipe');
    editingRecipe.value = {id: 'recipe'};
    assert.equal(title.value, 'Edit recipe');
    creating.value = false;
    assert.equal(title.value, 'Recipes');
});


test('keeps invalid saves local, reports the missing fields, and preserves the draft', () => {
    for (const servings of [0, 100.1, '', NaN, Infinity]) {
        const controls = recipeEditor();
        controls.recipeForm.name = '  ';
        controls.recipeForm.servings = servings;

        controls.saveRecipe();

        assert.equal(controls.requests.length, 0);
        assert.equal(controls.recipeForm.errors.name, 'Enter a recipe name.');
        assert.equal(controls.recipeForm.errors.servings, 'Servings must be between 0.1 and 100.');
        assert.equal(controls.recipeForm.errors.items, 'Add at least one ingredient.');
        assert.equal(controls.recipeForm.name, '  ');
        assert.equal(controls.recipeForm.servings, servings);
    }
});

test('does not discard an ingredient draft on save and reports server rejection', () => {
    const controls = recipeEditor();
    controls.recipeForm.name = 'Porridge';
    controls.recipeForm.items.push({name: 'Oats'});
    controls.customItem.value.name = 'Milk';

    controls.saveRecipe();

    assert.equal(controls.requests.length, 0);
    assert.match(controls.recipeForm.errors.items, /Add the ingredient/);
    controls.customItem.value.name = '';
    controls.saveRecipe();
    controls.recipeForm.setError('items.0.protein_g', 'Protein must be a number.');
    assert.equal(controls.recipeForm.errors['items.0.protein_g'], 'Protein must be a number.');
    assert.equal(controls.recipeForm.items.length, 1);
});

test('backs from creation editing and logging to Recipes before leaving the panel', () => {
    const controls = recipeEditor();
    const recipe = {id: 'recipe', name: 'Porridge', servings: 4, items: [{name: 'Oats'}]};
    assert.equal(controls.back(), false);

    for (const enter of [() => controls.startCreate(), () => controls.startEdit(recipe), () => controls.startLog(recipe)]) {
        enter();
        controls.recipeForm.processing = true;
        assert.equal(controls.back(), true);
        assert.equal(controls.creating.value || Boolean(controls.selectedRecipe.value), true);
        controls.recipeForm.processing = false;
        assert.equal(controls.back(), true);
        assert.equal(controls.creating.value, false);
        assert.equal(controls.selectedRecipe.value, null);
        assert.equal(controls.back(), false);
    }
});

test('defaults to one serving and scales calories and macros for the amount eaten', () => {
    assert.match(recipeSource, /<NumberField\s+v-model="logForm.servings"[^>]*:step="1"[^>]*:step-snapping="false"/);
    const controls = recipeEditor();
    const recipe = {id: 'recipe', name: 'Porridge', servings: 4, calories: 800, protein_g: 40, carbs_g: 100, fat_g: 24, items: []};
    controls.startLog(recipe);
    const declaration = recipeSource.match(/const loggedMacros = computed\([^]*?\n\}\);/)?.[0];
    assert.ok(declaration);
    const macros = new Function('computed', 'selectedRecipe', 'logForm', 'round', `${declaration}; return loggedMacros;`)(computed, controls.selectedRecipe, controls.logForm, (value: number) => Math.round(value * 100) / 100);

    assert.equal(controls.logForm.servings, 1);
    assert.deepEqual(macros.value, {calories: 200, protein_g: 10, carbs_g: 25, fat_g: 6});
    controls.logForm.servings = 1.5;
    assert.deepEqual(macros.value, {calories: 300, protein_g: 15, carbs_g: 37.5, fat_g: 9});
    controls.logForm.servings = '';
    assert.deepEqual(macros.value, {calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0});
});

test('connects recipe saving and logging errors to the shared feedback directive', async () => {
    for (const [condition, model] of [['creating', 'recipeForm'], ['selectedRecipe', 'logForm']]) {
        const tag = recipeSource.match(new RegExp(`<form v-(?:else-)?if="${condition}"[^>]*>`))?.[0].replace('v-else-if', 'v-if');
        assert.ok(tag);
        const form = useForm({name: ''});
        form.setError('name', 'Enter a recipe name.');
        const html = await renderToString(createSSRApp({
            template: `${tag}</form>`,
            directives: {formFeedback: {getSSRProps(binding) {
                assert.equal(binding.value, form);
                return {'data-validation-message': binding.value.errors.name};
            }}},
            setup: () => ({creating: true, selectedRecipe: {}, embedded: false, [model]: form}),
        }));

        assert.match(html, /data-validation-message="Enter a recipe name\."/);
    }
});

test('handles standalone Android Back within recipes and leaves open dialogs in control', () => {
    const declaration = recipeSource.match(/function handleStandaloneBack\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    for (const embedded of [false, true]) {
        const controls = recipeEditor();
        const document = {querySelector: () => null as object | null};
        const handle = new Function('props', 'document', 'back', `${stripTypeScriptTypes(declaration)}; return handleStandaloneBack;`)({embedded}, document, controls.back);
        controls.startCreate();
        document.querySelector = () => ({});
        const dialogBack = new Event('buff:android-back', {cancelable: true});

        handle(dialogBack);

        assert.equal(dialogBack.defaultPrevented, false);
        assert.equal(controls.creating.value, true);
        document.querySelector = () => null;
        const recipeBack = new Event('buff:android-back', {cancelable: true});
        handle(recipeBack);
        assert.equal(recipeBack.defaultPrevented, !embedded);
        assert.equal(controls.creating.value, embedded);
        if (!embedded) {
            const listBack = new Event('buff:android-back', {cancelable: true});
            handle(listBack);
            assert.equal(listBack.defaultPrevented, false);
        }
    }
});
