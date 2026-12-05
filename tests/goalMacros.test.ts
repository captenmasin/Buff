import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { computed, reactive, ref } from 'vue';
import {useForm} from '@inertiajs/vue3';
import {formatWeight, weightFromKg} from '../resources/js/bodyUnits.ts';
import { gramsForSplit, hasValidPercentSplit, macroCalories, macroPresets, normalizeSplit, updateSplitPercentage, splitFromGrams, splitWithinGramBounds, type MacroSplit } from '../resources/js/goalMacros.ts';

function dailyTargetsEditor(retainedSplit: MacroSplit) {
    const source = readFileSync(new URL('../resources/js/Components/DailyTargetsEditor.vue', import.meta.url), 'utf8');
    const calculations = source.slice(source.indexOf('const activeSplit ='), source.indexOf('const macros ='));
    const declarations = source.slice(source.indexOf('function applySplit('), source.indexOf('function animateCalorieValues('));
    const calories = ref<number | undefined>(2100);
    const proteinG = ref(0);
    const carbsG = ref(0);
    const fatG = ref(0);
    const activePreset = ref<number | null>(null);
    const customSplit = ref({ ...retainedSplit });
    const caloriesBlurred = ref(false);
    const percentageDrafts = ref<Partial<Record<keyof MacroSplit, string>>>({});
    const actions = new Function('context', `
        const {calories, proteinG, carbsG, fatG, activePreset, customSplit, caloriesBlurred, percentageDrafts, computed, gramsForSplit, macroPresets, updateSplitPercentage, hasValidPercentSplit, splitWithinGramBounds, hapticImpact, calorieMin, calorieMax} = context;
        ${stripTypeScriptTypes(calculations + declarations)}
        return { applySplit, selectPreset, selectCustom, updateCustom, editPercentage, commitPercentage, canSave, splitTotal, macroRingSegments, generatedGrams, validationFeedback };
    `)({calories, proteinG, carbsG, fatG, activePreset, customSplit, caloriesBlurred, percentageDrafts, computed, gramsForSplit, macroPresets, updateSplitPercentage, hasValidPercentSplit, splitWithinGramBounds, hapticImpact: () => {}, calorieMin: 1, calorieMax: 20000});

    return {
        ...actions,
        calories,
        caloriesBlurred,
        activePreset,
        customSplit,
        grams: () => ({ protein: proteinG.value, carbs: carbsG.value, fat: fatG.value }),
    };
}

for (const { name, split, grams } of [
    { name: 'zero protein and carbs', split: { protein: 0, carbs: 0, fat: 100 }, grams: { protein: 0, carbs: 0, fat: 233.33 } },
    { name: 'nonzero protein and carbs', split: { protein: 35, carbs: 45, fat: 20 }, grams: { protein: 183.75, carbs: 236.25, fat: 46.67 } },
    { name: 'five-percent allocations', split: { protein: 20, carbs: 45, fat: 35 }, grams: { protein: 105, carbs: 236.25, fat: 81.67 } },
]) {
    test(`restores retained custom ${name} after every preset`, () => {
        const editor = dailyTargetsEditor(split);

        for (const index of [0, 1, 2]) {
            editor.selectPreset(index);
            assert.notDeepEqual(editor.grams(), grams);

            editor.selectCustom();

            assert.equal(editor.activePreset.value, null);
            assert.deepEqual(editor.grams(), grams);
            assert.deepEqual(editor.customSplit.value, split);
        }
    });
}

test('approved presets allocate 100% and match calorie targets', () => {
    for (const preset of macroPresets) {
        const grams = gramsForSplit(2000, preset);
        assert.equal(preset.protein + preset.carbs + preset.fat, 100);
        assert.equal(macroCalories(grams), 2000);
        assert.ok(Object.values(grams).every((value) => Number.isInteger(value * 100)));
    }
});

test('clearing calories blocks saving and leaves no NaN gram amounts', () => {
    const editor = dailyTargetsEditor({protein: 30, carbs: 40, fat: 30});
    editor.selectPreset(0);
    const previousGrams = editor.grams();

    editor.calories.value = undefined;
    editor.applySplit(editor.customSplit.value);

    assert.equal(editor.generatedGrams.value, null);
    assert.equal(editor.canSave.value, false);
    assert.deepEqual(editor.grams(), previousGrams);
    assert.equal(editor.validationFeedback.value, '');

    editor.caloriesBlurred.value = true;

    assert.equal(editor.validationFeedback.value, 'Enter calories');

    editor.calories.value = 2000;
    editor.applySplit(editor.customSplit.value);

    assert.deepEqual(editor.grams(), {protein: 150, carbs: 200, fat: 66.67});
    assert.equal(editor.canSave.value, true);
    assert.equal(editor.validationFeedback.value, '');
});

test('direct percentage entry snaps on blur and keeps the other macros independent', () => {
    const editor = dailyTargetsEditor({protein: 30, carbs: 40, fat: 30});
    const input = {value: '33'};

    editor.editPercentage('protein', {target: input});

    assert.equal(editor.canSave.value, false);
    assert.equal(editor.validationFeedback.value, '0–100% · 5% steps');
    assert.deepEqual(editor.customSplit.value, {protein: 30, carbs: 40, fat: 30});

    editor.commitPercentage('protein', {target: input});

    assert.equal(input.value, '35');
    assert.deepEqual(editor.customSplit.value, {protein: 35, carbs: 40, fat: 30});
    assert.equal(editor.validationFeedback.value, '105% / 100%');

    editor.editPercentage('carbs', {target: {value: '35'}});

    assert.deepEqual(editor.customSplit.value, {protein: 35, carbs: 35, fat: 30});
    assert.equal(editor.canSave.value, true);
    assert.equal(editor.validationFeedback.value, '');
});

test('empty or unparseable percentage drafts restore the last value on blur', () => {
    for (const draft of ['', 'abc']) {
        const editor = dailyTargetsEditor({protein: 30, carbs: 40, fat: 30});
        const input = {value: draft};

        editor.editPercentage('fat', {target: input});

        assert.equal(editor.canSave.value, false);

        editor.commitPercentage('fat', {target: input});

        assert.equal(input.value, '30');
        assert.equal(editor.canSave.value, true);
        assert.deepEqual(editor.customSplit.value, {protein: 30, carbs: 40, fat: 30});
    }
});

test('direct percentage entry clamps values to the slider bounds', () => {
    const editor = dailyTargetsEditor({protein: 30, carbs: 40, fat: 30});
    const input = {value: '110'};

    editor.editPercentage('fat', {target: input});
    editor.commitPercentage('fat', {target: input});

    assert.equal(input.value, '100');
    assert.deepEqual(editor.customSplit.value, {protein: 30, carbs: 40, fat: 100});
    assert.equal(editor.canSave.value, false);
});

test('invalid calorie values cannot form a valid allocation or leak NaN amounts', () => {
    for (const calories of [Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
        assert.deepEqual(gramsForSplit(calories, macroPresets[0]), {protein: 0, carbs: 0, fat: 0});
        assert.equal(splitWithinGramBounds(calories, macroPresets[0]), false);
        assert.equal(hasValidPercentSplit(calories), false);
    }
});

test('normalizes custom splits into five-percent allocations', () => {
    assert.deepEqual(normalizeSplit({ protein: -10, carbs: 200 }), { protein: 0, carbs: 100, fat: 0 });
    assert.deepEqual(normalizeSplit({ protein: 68, carbs: 68 }), { protein: 70, carbs: 30, fat: 0 });
    assert.deepEqual(splitFromGrams(2000, gramsForSplit(2000, {protein: 31, carbs: 39, fat: 30})), {protein: 30, carbs: 40, fat: 30});
    assert.deepEqual(splitFromGrams(2000, { protein: 174.91, carbs: 224.89, fat: 44.42 }), { protein: 35, carbs: 45, fat: 20 });
});

test('edits every macro without changing the other two', () => {
    const split = {protein: 30, carbs: 40, fat: 30};

    assert.deepEqual(updateSplitPercentage(split, 'protein', 35), {protein: 35, carbs: 40, fat: 30});
    assert.deepEqual(updateSplitPercentage(split, 'carbs', 35), {protein: 30, carbs: 35, fat: 30});
    assert.deepEqual(updateSplitPercentage(split, 'fat', 25), {protein: 30, carbs: 40, fat: 25});
    assert.deepEqual(split, {protein: 30, carbs: 40, fat: 30});
});

test('keeps independent percentage edits bounded in five-percent steps', () => {
    const splits = [...macroPresets, {protein: 100, carbs: 0, fat: 0}, {protein: 0, carbs: 100, fat: 0}, {protein: 0, carbs: 0, fat: 100}];

    for (const split of splits) {
        for (const key of ['protein', 'carbs', 'fat'] as const) {
            for (let value = 0; value <= 100; value += 5) {
                const result = updateSplitPercentage(split, key, value);
                assert.equal(result[key], value);
                for (const otherKey of (['protein', 'carbs', 'fat'] as const).filter((macro) => macro !== key)) {
                    assert.equal(result[otherKey], split[otherKey]);
                }
                assert.ok(Object.values(result).every((percentage) => percentage >= 0 && percentage <= 100 && percentage % 5 === 0));
            }
        }
    }

    assert.deepEqual(updateSplitPercentage({protein: 30, carbs: 40, fat: 30}, 'fat', 103), {protein: 30, carbs: 40, fat: 100});
    assert.deepEqual(updateSplitPercentage({protein: 30, carbs: 40, fat: 30}, 'fat', -10), {protein: 30, carbs: 40, fat: 0});
    assert.deepEqual(updateSplitPercentage({protein: 30, carbs: 40, fat: 30}, 'fat', Number.NaN), {protein: 30, carbs: 40, fat: 30});
    assert.deepEqual(updateSplitPercentage({protein: 30, carbs: 40, fat: 30}, 'protein', 33), {protein: 35, carbs: 40, fat: 30});
});

test('calculates each macro gram amount independently even when the total is invalid', () => {
    assert.deepEqual(gramsForSplit(2000, {protein: 40, carbs: 40, fat: 30}), {protein: 200, carbs: 200, fat: 66.67});
    assert.deepEqual(gramsForSplit(2000, {protein: 30, carbs: 40, fat: 10}), {protein: 150, carbs: 200, fat: 22.22});
    assert.deepEqual(gramsForSplit(2000, {protein: 0, carbs: 0, fat: 0}), {protein: 0, carbs: 0, fat: 0});
});

test('blocks saving totals above and below 100 until the user balances the sliders', () => {
    const editor = dailyTargetsEditor({protein: 30, carbs: 40, fat: 30});
    editor.selectPreset(0);

    editor.updateCustom('protein', 40);

    assert.deepEqual(editor.customSplit.value, {protein: 40, carbs: 40, fat: 30});
    assert.deepEqual(editor.grams(), {protein: 210, carbs: 210, fat: 70});
    assert.equal(editor.splitTotal.value, 110);
    assert.equal(editor.canSave.value, false);

    editor.updateCustom('fat', 10);

    assert.equal(editor.splitTotal.value, 90);
    assert.equal(editor.canSave.value, false);

    editor.updateCustom('carbs', 50);

    assert.deepEqual(editor.customSplit.value, {protein: 40, carbs: 50, fat: 10});
    assert.equal(editor.splitTotal.value, 100);
    assert.equal(editor.canSave.value, true);
});

test('handles all-zero sliders and restores a valid preset without losing the custom split', () => {
    const editor = dailyTargetsEditor({protein: 30, carbs: 40, fat: 30});

    for (const key of ['protein', 'carbs', 'fat']) {
        editor.updateCustom(key, 0);
    }

    assert.deepEqual(editor.grams(), {protein: 0, carbs: 0, fat: 0});
    assert.equal(editor.canSave.value, false);
    assert.ok(editor.macroRingSegments.value.every((segment) => !segment.visible && segment.length === 0));

    editor.selectPreset(1);

    assert.equal(editor.canSave.value, true);
    assert.equal(editor.splitTotal.value, 100);

    editor.selectCustom();

    assert.deepEqual(editor.customSplit.value, {protein: 0, carbs: 0, fat: 0});
    assert.equal(editor.canSave.value, false);
});

test('supports zero and boundary allocations', () => {
    assert.deepEqual(gramsForSplit(2000, { protein: 100, carbs: 0, fat: 0 }), { protein: 500, carbs: 0, fat: 0 });
    assert.deepEqual(gramsForSplit(2000, { protein: 0, carbs: 0, fat: 100 }), { protein: 0, carbs: 0, fat: 222.22 });
});

test('matches odd calorie targets with two-decimal grams', () => {
    const grams = gramsForSplit(1999, { protein: 35, carbs: 45, fat: 20 });
    assert.deepEqual(grams, { protein: 174.91, carbs: 224.89, fat: 44.42 });
    assert.equal(macroCalories(grams), 1999);
});

test('guards server gram ceilings and representable calorie targets', () => {
    assert.equal(splitWithinGramBounds(4000, { protein: 100, carbs: 0, fat: 0 }), true);
    assert.equal(splitWithinGramBounds(4001, { protein: 100, carbs: 0, fat: 0 }), false);
    assert.equal(splitWithinGramBounds(10000, macroPresets[0]), true);
    assert.equal(splitWithinGramBounds(10001, macroPresets[0]), false);
    assert.equal(splitWithinGramBounds(10000, macroPresets[1]), true);
    assert.equal(splitWithinGramBounds(10001, macroPresets[1]), false);
    assert.equal(splitWithinGramBounds(13333, macroPresets[2]), true);
    assert.equal(splitWithinGramBounds(13334, macroPresets[2]), false);
    assert.equal(hasValidPercentSplit(16000), true);
    assert.equal(hasValidPercentSplit(16001), false);
    assert.equal(hasValidPercentSplit(20000), false);
});

test('resets unsaved goals and rebuilds the macro editor from the saved split', () => {
    const source = readFileSync(new URL('../resources/js/Pages/Settings/Goals.vue', import.meta.url), 'utf8');
    const declaration = source.match(/const form = useForm\([^]*?\n\}\);/)?.[0];
    const reset = source.match(/function resetGoals\(\): void \{[^]*?\n\}/)?.[0];
    assert.ok(declaration && reset);
    const props = {preferences: {weight_unit: 'lb'}, goal: {
        calories: 2000, protein_g: 150, carbs_g: 200, fat_g: 66.67,
        target_weight_kg: 60, target_body_fat_percent: 20,
    }};
    const form = new Function('useForm', 'props', 'weightFromKg', `${declaration}; return form;`)(useForm, props, weightFromKg);
    const saved = form.data();
    const targetsEditorKey = ref(0);
    const resetGoals = new Function('form', 'targetsEditorKey', `${stripTypeScriptTypes(reset)}; return resetGoals;`)(form, targetsEditorKey);
    Object.assign(form, {calories: 3000, protein_g: 300, carbs_g: 200, fat_g: 100, target_weight_kg: '', target_body_fat_percent: ''});
    form.setError('calories', 'Enter a valid calorie target.');

    resetGoals();

    assert.deepEqual(form.data(), saved);
    assert.deepEqual(form.errors, {});
    assert.equal(targetsEditorKey.value, 1);
    assert.match(source, /<DailyTargetsEditor\s+:key="targetsEditorKey"/);
});

test('summarizes current body targets in the selected unit and handles empty targets', () => {
    const source = readFileSync(new URL('../resources/js/Pages/Settings/Goals.vue', import.meta.url), 'utf8');
    const declaration = source.match(/const bodyTargetsSummary = computed\([^]*?\|\| 'Optional'\);/)?.[0];
    assert.ok(declaration);
    const form = reactive({target_weight_kg: 132.3 as number | '', target_body_fat_percent: 20 as number | ''});
    const summary = new Function('computed', 'form', 'props', 'formatWeight', `${declaration}; return bodyTargetsSummary;`)(computed, form, {preferences: {weight_unit: 'lb'}}, formatWeight);

    assert.equal(summary.value, '132.3 lb · 20% body fat');

    form.target_weight_kg = '';

    assert.equal(summary.value, '20% body fat');

    form.target_body_fat_percent = '';

    assert.equal(summary.value, 'Optional');
});
