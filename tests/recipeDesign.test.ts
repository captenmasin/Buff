import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { router, useForm } from '@inertiajs/vue3';

const mealEditorSource = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');
const addSource = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
const themeSource = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');

test('uses the violet brand palette for food accents', () => {
    assert.match(themeSource, /--food: var\(--brand-violet\);/);
    assert.match(themeSource, /--food: #a99fff;/i);
    assert.doesNotMatch(themeSource, /--food: #(9a5720|e0a06a);/i);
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

test('exposes product portion controls accessibly', () => {
    const foodEntry = readFileSync(new URL('../resources/js/Components/Add/FoodEntrySheet.vue', import.meta.url), 'utf8');
    assert.match(foodEntry, /:aria-label="`Amount/);
    assert.match(foodEntry, /aria-label="Portion preset"/);
    assert.match(foodEntry, /v-model="selectedPortionKey"/);
    assert.match(foodEntry, /barcodeMealForm\.errors/);
});

test('shows custom macro errors and clears corrected workout creation errors', () => {
    assert.match(mealEditorSource, /customMealForm\.errors\[field\[0\]\]/);

    const workoutEditorSource = readFileSync(new URL('../resources/js/Components/Add/WorkoutEditor.vue', import.meta.url), 'utf8');
    for (const field of ['title', 'calories_burned', 'time']) {
        assert.match(workoutEditorSource, new RegExp(`workoutForm\\.clearErrors\\('${field}'\\)`));
    }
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
