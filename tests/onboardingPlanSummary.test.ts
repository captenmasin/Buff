import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { computed, reactive, ref } from 'vue';

const summarySource = readFileSync(new URL('../resources/js/Components/OnboardingPlanSummary.vue', import.meta.url), 'utf8');
const pageSource = readFileSync(new URL('../resources/js/Pages/Onboarding.vue', import.meta.url), 'utf8');

function summary(overrides = {}) {
    const props = reactive({ calories: 2000, proteinG: 170, carbsG: 195, fatG: 60, notice: '', expandNotice: false, ...overrides });
    const script = summarySource.match(/<script setup lang="ts">([^]*?)<\/script>/)![1].replace(/^import .*;$/gm, '');
    const state = new Function('computed', 'ref', 'defineProps', 'defineEmits', `
        ${stripTypeScriptTypes(script)}
        return {macros, segments, focused, selected};
    `)(computed, ref, () => props, () => () => {});
    return { ...state, props };
}

test('the Orbit split uses energy from real grams, including nine calories per gram of fat', () => {
    const state = summary();
    assert.deepEqual(state.macros.value.map(macro => macro.percent), [34, 39, 27]);
    assert.deepEqual(state.segments.value.map(segment => segment.offset), [-0, -34, -73]);
    assert.deepEqual(state.segments.value.map(segment => segment.length), [32, 37, 25]);
});

test('a selected macro follows edited targets and can return to the calorie view', () => {
    const state = summary();
    state.focused.value = 'protein';
    assert.equal(state.selected.value.grams, 170);
    state.props.calories = 3000;
    state.props.proteinG = 300;
    assert.equal(state.selected.value.grams, 300);
    assert.equal(state.selected.value.percent, 40);
    state.focused.value = null;
    assert.equal(state.selected.value, undefined);
});

test('zero macro allocations have no visible ring segment', () => {
    const state = summary({ calories: 2000, proteinG: 500, carbsG: 0, fatG: 0 });
    assert.deepEqual(state.segments.value.map(segment => segment.length), [98, 0, 0]);
});

test('an empty calorie target cannot produce invalid chart coordinates', () => {
    const state = summary({ calories: 0 });
    assert.deepEqual(state.macros.value.map(macro => macro.percent), [0, 0, 0]);
    assert.ok(state.segments.value.every(segment => Number.isFinite(segment.offset)));
});

function ending(valid = true) {
    const currentStep = ref('plan');
    const customizingPlan = ref(true);
    const posted: string[] = [], errors: string[] = [];
    const form = { processing: false, clearErrors() {}, setError: (_field: string, message: string) => errors.push(message), post: (url: string) => posted.push(url) };
    const nextStep = pageSource.match(/async function nextStep\([^]*?\n\}/)![0];
    const previousStep = pageSource.match(/function previousStep\([^]*?\n\}/)![0];
    const state = new Function('form', 'planLoading', 'nextDisabled', 'currentStep', 'customizingPlan', 'currentStepIndex', 'activeSteps', `
        ${stripTypeScriptTypes(nextStep + '\n' + previousStep)}
        return {nextStep, previousStep};
    `)(form, ref(false), ref(!valid), currentStep, customizingPlan, ref(1), ref(['body_fat', 'plan']));
    return { ...state, currentStep, customizingPlan, posted, errors };
}

test('reviewing edited targets returns to Orbit before onboarding is submitted', async () => {
    const state = ending();
    await state.nextStep();
    assert.equal(state.customizingPlan.value, false);
    assert.equal(state.currentStep.value, 'plan');
    assert.deepEqual(state.posted, []);
    await state.nextStep();
    assert.deepEqual(state.posted, ['/onboarding']);
});

test('invalid custom targets stay in the editor and cannot submit onboarding', async () => {
    const state = ending(false);
    await state.nextStep();
    assert.equal(state.customizingPlan.value, true);
    assert.deepEqual(state.posted, []);
    assert.deepEqual(state.errors, ['Check your calorie and macro targets.']);
});

test('going back from customization returns to the plan review', () => {
    const state = ending();
    state.previousStep();
    assert.equal(state.currentStep.value, 'plan');
    assert.equal(state.customizingPlan.value, false);
});
