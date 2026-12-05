import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { computed, reactive, ref } from 'vue';

const source = readFileSync(new URL('../resources/js/Pages/Onboarding.vue', import.meta.url), 'utf8');

function selection(initialSex: string | null = '') {
    const form = reactive({ sex: initialSex, clearErrors() {} });
    const currentStep = ref('sex');
    const canSkip = ref(true);
    const stepFields = { sex: 'sex' };
    let advances = 0;
    const declarations = [
        source.match(/const unansweredOptional = computed\([^]*?;/)![0],
        source.match(/const selectedChoice = computed\([^]*?\n\}\);/)![0],
        source.match(/function selectChoice\([^]*?\n\}/)![0],
        source.match(/function skipStep\([^]*?\n\}/)![0],
    ].join('\n');
    const controls = new Function('computed', 'form', 'currentStep', 'canSkip', 'stepFields', 'nextStep', `
        ${stripTypeScriptTypes(declarations)}
        return { selectedChoice, unansweredOptional, selectChoice, skipStep };
    `)(computed, form, currentStep, canSkip, stepFields, () => advances++);
    return { ...controls, form, advances: () => advances };
}

test('prefer not to say enables continue and leaves sex unset in the request data', () => {
    const state = selection();
    assert.equal(state.unansweredOptional.value, true);

    state.selectChoice('not_specified');

    assert.equal(state.form.sex, null);
    assert.equal(state.selectedChoice.value, 'not_specified');
    assert.equal(state.unansweredOptional.value, false);
});

test('male and female can replace an unspecified choice with their existing request values', () => {
    const state = selection(null);
    for (const value of ['male', 'female']) {
        state.selectChoice(value);
        assert.equal(state.form.sex, value);
        assert.equal(state.selectedChoice.value, value);
        assert.equal(state.unansweredOptional.value, false);
    }
});

test('a saved unspecified choice stays selected after restoring a draft', () => {
    const state = selection();
    state.selectChoice('not_specified');
    const saved = JSON.parse(JSON.stringify({ sex: state.form.sex }));
    const restored = selection(saved.sex);

    assert.equal(restored.selectedChoice.value, 'not_specified');
    assert.equal(restored.unansweredOptional.value, false);
});

test('skipping clears an explicit choice and advances without requiring an answer', () => {
    const state = selection(null);
    state.skipStep();

    assert.equal(state.form.sex, '');
    assert.equal(state.selectedChoice.value, '');
    assert.equal(state.advances(), 1);
});
