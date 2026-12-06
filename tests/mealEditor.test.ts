import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {computed, createSSRApp, nextTick, reactive, ref, watch} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {NumberFieldRoot as NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput} from 'reka-ui';

const source = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');

test('keeps context text mounted while excluding collapsed content from keyboard navigation', async () => {
    const start = source.indexOf('<div v-if="photoKind === \'meal\' && selectedPhotos.length" class="photo-context');
    const end = source.indexOf('\n                </div>', start) + '\n                </div>'.length;
    const template = source.slice(start, end);

    for (const open of [false, true]) {
        const html = await renderToString(createSSRApp({
            template,
            components: {Textarea: {props: ['modelValue'], template: '<textarea>{{ modelValue }}</textarea>'}},
            setup: () => ({
                photoKind: 'meal', selectedPhotos: [{}], photoContextOpen: open,
                photoContextId: 'context-panel', photoNoteId: 'context-note', photoNote: 'Sauce on the side',
            }),
        }));

        assert.ok(html.includes(`aria-expanded="${open}"`));
        assert.match(html, /aria-controls="context-panel"/);
        assert.equal(/<div id="context-panel"[^>]*\binert(?:\s|>)/.test(html), !open);
        assert.ok(html.includes(`aria-hidden="${!open}"`));
        assert.ok(html.includes('Sauce on the side'));
    }
});

test('changes the photo title for review and restores it when the draft is cleared', async t => {
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const titleDeclaration = shell.match(/const photoTitle = computed\([^\n]+/);
    const reviewWatcher = source.match(/watch\(\(\) => Boolean\(analysisContext\.value\)[^]*?\}, \{immediate: true\}\);/);
    assert.ok(titleDeclaration);
    assert.ok(reviewWatcher);
    const photoContext = ref({kind: 'meal'});
    const photoReviewing = ref(false);
    const analysisContext = ref<{id: string} | null>(null);
    const title = new Function('computed', 'photoContext', 'photoReviewing', `${titleDeclaration[0]} return photoTitle;`)(computed, photoContext, photoReviewing);
    const stop = new Function('watch', 'analysisContext', 'emit', `return ${reviewWatcher[0]}`)(watch, analysisContext, (event: string, reviewing: boolean) => {
        assert.equal(event, 'reviewing');
        photoReviewing.value = reviewing;
    });
    t.after(stop);

    assert.equal(title.value, 'Take a photo');
    analysisContext.value = {id: 'analysis'};
    await nextTick();
    assert.equal(title.value, 'Review meal');

    analysisContext.value = {id: 'corrected-analysis'};
    await nextTick();
    assert.equal(title.value, 'Review meal');

    analysisContext.value = null;
    await nextTick();
    assert.equal(title.value, 'Take a photo');
    photoContext.value.kind = 'nutrition_label';
    assert.equal(title.value, 'Nutrition label');
    assert.match(shell, /@reviewing="photoReviewing = \$event"/);
});

test('opens nutrition editing for validation errors and keeps it open while they are corrected', async t => {
    const start = source.indexOf('<component :is="analysisContext');
    const template = source.slice(start, source.indexOf('</component>', start) + '</component>'.length);
    const declaration = source.match(/watch\(\(\) => customMealForm.errors,[^]*?\}, \{deep: true, immediate: true\}\);/);
    assert.ok(declaration);

    for (const field of ['', 'protein_g', 'carbs_g', 'fat_g', 'calories']) {
        const customMealForm = reactive({protein_g: 10, carbs_g: 20, fat_g: 5, calories: 165, errors: field ? {[field]: 'Enter a valid value.'} : {}});
        const nutritionEditorOpen = ref(false);
        const stop = new Function('watch', 'customMealForm', 'nutritionEditorOpen', `return ${declaration[0]}`)(watch, customMealForm, nutritionEditorOpen);
        t.after(stop);
        const html = await renderToString(createSSRApp({
            template,
            components: {
                Input: {template: '<input />'},
                NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput,
            },
            setup: () => ({
                analysisContext: {id: 'draft'},
                isLabelReview: true,
                caloriesId: 'calories',
                customCalories: 165,
                updateCustomCalories: () => {},
                customMealMacroFields: [['protein_g', 'Protein'], ['carbs_g', 'Carbs'], ['fat_g', 'Fat']],
                customMealForm, nutritionEditorOpen, nutritionPanelId: 'nutrition-panel',
                revealNutritionValidation() {},
            }),
        }));

        assert.equal(html.includes('aria-expanded="true"'), Boolean(field));
        assert.equal(/<div id="nutrition-panel"[^>]*\binert(?:\s|>)/.test(html), !field);
        assert.equal(html.includes('Enter a valid value.'), Boolean(field));

        customMealForm.errors = {};
        await nextTick();
        assert.equal(nutritionEditorOpen.value, Boolean(field));
    }
});

test('reveals a collapsed invalid nutrition input without replaying shared validation feedback', async () => {
    const declaration = source.match(/function revealNutritionValidation\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const nutritionEditorOpen = ref(false);
    let reports = 0;
    let prevented = false;
    class NutritionInput {
        reportValidity() {reports++;}
    }
    const reveal = new Function('nutritionEditorOpen', 'HTMLInputElement', 'nextTick', `${stripTypeScriptTypes(declaration)} return revealNutritionValidation;`)(nutritionEditorOpen, NutritionInput, nextTick);
    const event = {target: new NutritionInput(), preventDefault() {prevented = true;}};

    reveal(event);
    assert.equal(nutritionEditorOpen.value, true);
    assert.equal(prevented, true);
    assert.equal(reports, 0);
    await nextTick();
    assert.equal(reports, 0);

    prevented = false;
    reveal(event);
    assert.equal(prevented, false);
    await nextTick();
    assert.equal(reports, 0);
});

test('reveals the populated form when a previous custom food is selected', () => {
    const declaration = source.match(/function selectPreviousCustomMeal\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    let focused = false;
    const history = {focus: () => {focused = true;}};
    const previousCustomFoodsOpen = ref(true);
    const customMealForm = {
        date: '2026-12-02', meal_type: 'lunch', name: '', portion_quantity: 100, portion_unit: 'g',
        protein_g: '', carbs_g: '', fat_g: '', calories: 500,
        errors: {name: 'Enter a name.'},
        clearErrors() {this.errors = {};},
    };
    const select = new Function('customMealForm', 'previousCustomFoods', 'previousCustomFoodsOpen', 'customPortionSource', `
        ${stripTypeScriptTypes(declaration)}
        return selectPreviousCustomMeal;
    `)(customMealForm, ref(history), previousCustomFoodsOpen, ref(null));

    select({name: 'Overnight oats with berries', portion_quantity: 350, portion_unit: 'g', calories: 375, protein_g: 18, carbs_g: 56, fat_g: 9});

    assert.equal(previousCustomFoodsOpen.value, false);
    assert.equal(focused, true);
    assert.equal(customMealForm.name, 'Overnight oats with berries');
    assert.equal(customMealForm.portion_quantity, 350);
    assert.equal(customMealForm.portion_unit, 'g');
    assert.equal(customMealForm.protein_g, '18');
    assert.equal(customMealForm.carbs_g, '56');
    assert.equal(customMealForm.fat_g, '9');
    assert.equal(customMealForm.calories, 375);
    assert.deepEqual(customMealForm.errors, {});
    assert.equal(customMealForm.date, '2026-12-02');
    assert.equal(customMealForm.meal_type, 'lunch');
    assert.match(source, /<button\b[^>]*ref="previousCustomFoods"/);
    assert.match(source, /@click="selectPreviousCustomMeal\(meal\)"/);
});

test('keeps previous foods mounted for animation and excludes them from navigation while collapsed', async () => {
    const start = source.indexOf('<div v-if="previousCustomMeals.length');
    const template = source.slice(start, source.indexOf('<form', start));

    for (const open of [false, true]) {
        const html = await renderToString(createSSRApp({
            template,
            components: {
                Button: {template: '<button><slot /></button>'},
                History: {template: '<svg />'},
            },
            setup: () => ({
                analysisContext: null, previousCustomFoodsOpen: open, previousCustomFoodsId: 'previous-foods',
                previousCustomMeals: [{id: 'oats', name: 'Overnight oats', calories: 375, portion_quantity: 350, portion_unit: 'g'}],
                selectPreviousCustomMeal: () => {},
            }),
        }));

        assert.ok(html.includes(`data-open="${open}"`));
        assert.ok(html.includes(`aria-expanded="${open}"`));
        assert.match(html, /aria-controls="previous-foods"/);
        assert.equal(/<div id="previous-foods"[^>]*\binert(?:\s|>)/.test(html), !open);
        assert.ok(html.includes(`aria-hidden="${!open}"`));
        assert.ok(html.includes('Overnight oats'));
    }
});

test('scales converted custom foods from their saved nutrition and detaches the snapshot when macros are edited', () => {
    const declarations = ['selectPreviousCustomMeal', 'updateCustomPortion', 'updateCustomMacro'].map(name => {
        const declaration = source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
        assert.ok(declaration);
        return declaration;
    }).join('\n');
    const controls = new Function(`
        const customMealForm = {calories: null, clearErrors() {}};
        const customPortionSource = {value: null}, analysisContext = {value: null};
        const previousCustomFoodsOpen = {value: true}, previousCustomFoods = {value: null};
        ${stripTypeScriptTypes(declarations)}
        return {customMealForm, customPortionSource, selectPreviousCustomMeal, updateCustomPortion, updateCustomMacro};
    `)();
    controls.selectPreviousCustomMeal({name: 'Oat bowl', portion_quantity: 100, portion_unit: 'g', calories: 201, protein_g: 10.25, carbs_g: 25, fat_g: 6});
    controls.updateCustomPortion(200);
    assert.equal(controls.customMealForm.calories, 402);
    assert.equal(controls.customMealForm.protein_g, '20.5');
    controls.updateCustomPortion(50);
    assert.equal(controls.customMealForm.calories, 100.5);
    assert.equal(controls.customMealForm.protein_g, '5.13');
    controls.customMealForm.protein_g = '12';
    controls.updateCustomMacro('protein_g');
    assert.equal(controls.customPortionSource.value, null);
    assert.equal(controls.customMealForm.calories, null);
});

test('requires an actual weight or volume when a saved food has no physical amount', () => {
    const declaration = source.match(/function selectPreviousCustomMeal\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    for (const portion_unit of [null, 'serving']) {
        const form = {errors: {}, clearErrors() {this.errors = {};}, setError(field, message) {this.errors[field] = message;}};
        const selected = {value: null};
        const select = new Function('customMealForm', 'customPortionSource', 'previousCustomFoodsOpen', 'previousCustomFoods', `${stripTypeScriptTypes(declaration)}; return selectPreviousCustomMeal;`)(form, selected, {value: true}, {value: null});
        select({name: 'Mixed food', portion_quantity: 1, portion_unit, calories: 250, protein_g: 12, carbs_g: 30, fat_g: 8});
        assert.equal(Number.isNaN(form.portion_quantity), true);
        assert.equal(form.portion_unit, 'g');
        assert.equal(form.calories, 250);
        assert.equal(form.errors.portion_quantity, 'Enter the amount in g or ml.');
        assert.equal(selected.value, null);
    }
    assert.doesNotMatch(source, /<SelectItem[^>]*value="serving"/);
});

function customNutritionControls() {
    const customMealForm = reactive({
        name: 'Chicken bowl', portion_quantity: 350, portion_unit: 'g',
        protein_g: '', carbs_g: '', fat_g: '', calories: null as number | null,
        errors: {} as Record<string, string>,
        clearErrors(field: string) {delete this.errors[field];},
    });
    const declarations = source.slice(source.indexOf('const customCalories ='), source.indexOf('function addCustomMeal()'));
    const controls = new Function('computed', 'customMealForm', 'customMealMacroFields', `
        const customPortionSource = {value: null};
        const analysisContext = {value: null};
        ${stripTypeScriptTypes(declarations)}
        return {customCalories, canAddCustomMeal, updateCustomCalories};
    `)(computed, customMealForm, [['protein_g', 'Protein'], ['carbs_g', 'Carbs'], ['fat_g', 'Fat']]);

    return {...controls, form: customMealForm};
}

test('calculates calories until overridden and resumes calculation when the override is cleared', () => {
    const {form, customCalories, updateCustomCalories} = customNutritionControls();
    Object.assign(form, {protein_g: '20', carbs_g: '30', fat_g: '10'});
    assert.equal(customCalories.value, 290);

    updateCustomCalories('320');
    form.protein_g = '25';
    assert.equal(customCalories.value, 320);

    form.errors = {calories: 'Invalid calories', name: 'Name error'};
    updateCustomCalories('');
    assert.equal(form.calories, null);
    assert.equal(customCalories.value, 310);
    assert.deepEqual(form.errors, {name: 'Name error'});

    updateCustomCalories(0);
    assert.equal(customCalories.value, 0);
    assert.equal(form.calories, 0);
});

test('requires a name, valid amount and entered nutrition before allowing manual food submission', () => {
    const {form, canAddCustomMeal, updateCustomCalories} = customNutritionControls();
    assert.equal(canAddCustomMeal.value, false);

    updateCustomCalories('180');
    assert.equal(canAddCustomMeal.value, true);
    updateCustomCalories('');
    assert.equal(canAddCustomMeal.value, false);
    form.protein_g = '0';
    assert.equal(canAddCustomMeal.value, true);

    const valid = {...form};
    for (const invalid of [
        {name: '   '}, {name: 'a'.repeat(121)},
        {portion_quantity: 0}, {portion_quantity: 10001}, {portion_quantity: Infinity},
        {portion_unit: 'oz'}, {protein_g: '-1'}, {carbs_g: '1001'}, {fat_g: 'invalid'},
        {calories: -0.1}, {calories: 20000.1}, {calories: NaN},
    ]) {
        Object.assign(form, valid, invalid);
        assert.equal(canAddCustomMeal.value, false, JSON.stringify(invalid));
    }

    Object.assign(form, valid, {name: 'a'.repeat(120), portion_quantity: 0.1, calories: 0});
    assert.equal(canAddCustomMeal.value, true);
    Object.assign(form, {portion_quantity: 10000, portion_unit: 'serving', protein_g: '1000', calories: 20000});
    assert.equal(canAddCustomMeal.value, true);
});

test('blocks invalid manual food submission even when submitted without clicking the button', () => {
    const declaration = source.match(/function addCustomMeal\(\) \{[^]*?\n\}/)?.[0];
    assert.ok(declaration);
    for (const [values, field] of [
        [{name: ''}, 'name'], [{portion_quantity: 0}, 'portion_quantity'], [{portion_unit: 'invalid'}, 'portion_unit'],
        [{protein_g: -1}, 'protein_g'], [{}, 'protein_g'], [{calories: -1}, 'calories'],
    ]) {
        const errors = {};
        const form = {name: 'Oats', portion_quantity: 100, portion_unit: 'g', protein_g: '', carbs_g: '', fat_g: '', calories: null, ...values, setError: (key, message) => errors[key] = message};
        const submit = new Function('analysisContext', 'canAddCustomMeal', 'customMealForm', 'customMealMacroFields', `${declaration}; return addCustomMeal;`)(ref(null), ref(false), form, [['protein_g', 'Protein'], ['carbs_g', 'Carbs'], ['fat_g', 'Fat']]);

        submit();

        assert.ok(errors[field], `${field} is explained without sending the invalid food`);
    }
});
