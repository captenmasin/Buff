import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {computed, reactive, ref} from 'vue';
import {portionNutrition} from '../resources/js/quickLog.ts';

const source = readFileSync(new URL('../resources/js/Pages/Today.vue', import.meta.url), 'utf8');
const declaration = source.match(/const editedMealNutrition = computed\([^]*?\n\}\);/)?.[0];
assert.ok(declaration);

function mealEditor() {
    const selectedMeal = ref({portion_quantity: 300, calories: 541, protein_g: 42.35, carbs_g: 60, fat_g: 15});
    const editMealForm = reactive({edit_mode: 'portion', portion_quantity: 300, protein_g: 10, carbs_g: 20, fat_g: 5});
    const nutrition = new Function('computed', 'selectedMeal', 'editMealForm', 'portionNutrition', `${declaration}; return editedMealNutrition;`)(computed, selectedMeal, editMealForm, portionNutrition);
    return {selectedMeal, editMealForm, nutrition};
}

test('previews portion calories from the saved meal without mutating it', () => {
    const {selectedMeal, editMealForm, nutrition} = mealEditor();
    const original = {...selectedMeal.value};
    editMealForm.portion_quantity = 150;
    assert.equal(nutrition.value.calories, 271);
    editMealForm.portion_quantity = 600;
    assert.equal(nutrition.value.calories, 1082);
    assert.deepEqual(selectedMeal.value, original);
});

test('updates calorie preview on macro and mode changes and hides invalid amounts', () => {
    const {editMealForm, nutrition} = mealEditor();
    editMealForm.edit_mode = 'macros';
    assert.equal(nutrition.value.calories, 165);
    editMealForm.fat_g = 10;
    assert.equal(nutrition.value.calories, 210);
    editMealForm.protein_g = NaN;
    assert.equal(nutrition.value, null);
    editMealForm.edit_mode = 'portion';
    for (const quantity of [0, -1, NaN, Infinity, '']) {
        editMealForm.portion_quantity = quantity;
        assert.equal(nutrition.value, null);
    }
});
