import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {computed, ref} from 'vue';

const source = readFileSync(new URL('../resources/js/Components/Add/FoodEntrySheet.vue', import.meta.url), 'utf8');

test('applies a portion preset to the amount and unit without changing a manually edited amount', () => {
    const selectedPortion = source.match(/const selectedPortion = computed\(\(\) => .*\);/)?.[0];
    const selectPortion = source.match(/function selectPortion\([^]*?\n\}/)?.[0];
    const applySelectedPortion = source.match(/function applySelectedPortion\([^]*?\n\}/)?.[0];
    assert.ok(selectedPortion);
    assert.ok(selectPortion);
    assert.ok(applySelectedPortion);
    const controls = new Function('ref', 'computed', `
        const selectedPortionKey = ref('');
        const activeFoodPortionOptions = ref([]);
        const activeFoodPortionQuantity = ref(0);
        const activeFoodPortionUnit = ref('g');
        ${stripTypeScriptTypes(`${selectedPortion}\n${selectPortion}\n${applySelectedPortion}`)}
        return {selectedPortionKey, activeFoodPortionOptions, activeFoodPortionQuantity, activeFoodPortionUnit, selectedPortion, selectPortion, applySelectedPortion};
    `)(ref, computed);
    const serving = {label: '1 serving (60g)', quantity: 60, unit: 'g'};
    controls.activeFoodPortionOptions.value = [serving];

    controls.selectPortion(serving, 0);
    assert.equal(controls.activeFoodPortionUnit.value, 'g');
    controls.activeFoodPortionQuantity.value = 120;
    assert.equal(controls.selectedPortion.value.quantity, 60);
    assert.equal(controls.activeFoodPortionQuantity.value, 120);
    controls.applySelectedPortion();
    assert.equal(controls.activeFoodPortionQuantity.value, 60);

    controls.selectedPortionKey.value = '';
    controls.applySelectedPortion();
    assert.equal(controls.activeFoodPortionQuantity.value, 60);

    const fractionalServing = {label: '0.15ml', quantity: 0.15, unit: 'ml'};
    controls.activeFoodPortionOptions.value.push(fractionalServing);
    controls.selectPortion(fractionalServing, 1);
    controls.applySelectedPortion();
    assert.equal(controls.activeFoodPortionQuantity.value, 0.15);
    assert.equal(controls.activeFoodPortionUnit.value, 'ml');
});

test('uses a bounded decimal stepper and one preset selector with a fixed unit', () => {
    assert.match(source, /<Select v-if="activeFoodPortionOptions.length > 1" v-model="selectedPortionKey"/);
    assert.match(source, /aria-label="Portion preset"/);
    assert.match(source, /<p class="field-label">Amount<\/p>/);
    assert.match(source, /<span[^>]*>\{\{ activeFoodPortionUnit \}\}<\/span>/);
    assert.match(source, /:min="0.1"/);
    assert.match(source, /:max="10000"/);
    assert.match(source, /:step="selectedPortion\?\.quantity \|\| 1"/);
    assert.match(source, /:step-snapping="false"/);
    assert.match(source, /<NumberFieldDecrement/);
    assert.match(source, /<NumberFieldIncrement/);
    assert.doesNotMatch(source, /<Select v-model="activeFoodPortionUnit"|:aria-pressed="selectedPortionKey/);
});
