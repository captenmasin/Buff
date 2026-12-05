import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { heightFromCm, feetAndInchesFromInches, weightFromKg } from '../resources/js/bodyUnits.ts';

const source = readFileSync(new URL('../resources/js/Pages/Onboarding.vue', import.meta.url), 'utf8');

function unitHandler(name: string, values: Record<string, unknown>): (unit: string) => void {
    const declaration = source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`))?.[0];
    assert.ok(declaration);
    return new Function(...Object.keys(values), `let syncingDisplayUnits = false; ${stripTypeScriptTypes(declaration)}; return ${name};`)(...Object.values(values));
}

test('changing weight units converts both displayed weights without changing stored kilograms', () => {
    const form = { weight_unit: 'kg', current_weight_kg: 80, target_weight_kg: 75, weekly_goal_kg: 0.5 };
    const currentWeightDisplay = { value: 80 };
    const targetWeightDisplay = { value: 75 };
    const change = unitHandler('setWeightUnit', { form, currentWeightDisplay, targetWeightDisplay, weightFromKg });

    change('lb');
    assert.equal(currentWeightDisplay.value, 176.4);
    assert.equal(targetWeightDisplay.value, 165.3);
    assert.equal(form.current_weight_kg, 80);
    assert.equal(form.target_weight_kg, 75);
    assert.equal(form.weekly_goal_kg, '');

    change('st_lb');
    assert.equal(currentWeightDisplay.value, 176.4);
    assert.equal(targetWeightDisplay.value, 165.3);
    change('kg');
    assert.equal(currentWeightDisplay.value, 80);
    assert.equal(targetWeightDisplay.value, 75);
});

test('changing height units populates feet and inches while preserving centimetres', () => {
    const form = { height_unit: 'cm', height_cm: 178 };
    const heightDisplay = { value: 178 };
    const heightFeet = { value: '' };
    const heightInches = { value: '' };
    const change = unitHandler('setHeightUnit', { form, heightDisplay, heightFeet, heightInches, heightFromCm, feetAndInchesFromInches });

    change('in');
    assert.equal(heightFeet.value, 5);
    assert.equal(heightInches.value, 10.1);
    assert.equal(form.height_cm, 178);
    change('cm');
    assert.equal(heightDisplay.value, 178);
});

test('unit selection leaves unanswered measurements empty', () => {
    const form = { weight_unit: 'kg', height_unit: 'cm', current_weight_kg: '', target_weight_kg: '', height_cm: '', weekly_goal_kg: '' };
    const currentWeightDisplay = { value: '' };
    const targetWeightDisplay = { value: '' };
    const heightDisplay = { value: '' };
    const heightFeet = { value: '' };
    const heightInches = { value: '' };

    unitHandler('setWeightUnit', { form, currentWeightDisplay, targetWeightDisplay, weightFromKg })('st_lb');
    unitHandler('setHeightUnit', { form, heightDisplay, heightFeet, heightInches, heightFromCm, feetAndInchesFromInches })('in');
    assert.equal(currentWeightDisplay.value, '');
    assert.equal(targetWeightDisplay.value, '');
    assert.equal(heightDisplay.value, '');
    assert.equal(heightFeet.value, '');
    assert.equal(heightInches.value, '');
});
