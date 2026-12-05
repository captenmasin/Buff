import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test, {type TestContext} from 'node:test';
import {computed, effectScope, reactive, watch} from 'vue';
import {poundsFromStonesAndPounds, stonesAndPoundsFromPounds} from '../resources/js/bodyUnits.ts';

const source = readFileSync(new URL('../resources/js/Components/StonesPoundsInput.vue', import.meta.url), 'utf8');

function editor(context: TestContext, modelValue: number | '' = 176.4) {
    const script = source.slice(source.indexOf('const parts ='), source.indexOf('</script>'));
    const props = reactive({modelValue, startingValue: 168});
    const emitted: Array<number | ''> = [];
    const scope = effectScope();
    context.after(() => scope.stop());
    const state = scope.run(() => new Function('props', 'emit', 'computed', 'reactive', 'watch', 'poundsFromStonesAndPounds', 'stonesAndPoundsFromPounds', `
        ${stripTypeScriptTypes(script)}
        return {parts, updatePart, startingParts};
    `)(props, (_event: string, value: number | '') => {
        emitted.push(value);
        props.modelValue = value;
    }, computed, reactive, watch, poundsFromStonesAndPounds, stonesAndPoundsFromPounds));

    return {...state, props, emitted};
}

test('editing either field emits total pounds while keeping stones whole', context => {
    const {parts, updatePart, props, emitted, startingParts} = editor(context);
    assert.deepEqual({...parts}, {stones: 12, pounds: 8.4});
    assert.deepEqual(startingParts.value, {stones: 12, pounds: 0});

    updatePart('stones', 13);
    updatePart('pounds', 4.5);

    assert.deepEqual(emitted, [190.4, 186.5]);
    assert.equal(props.modelValue, 186.5);

    updatePart('stones', 12.8);
    assert.equal(parts.stones, 12);
    assert.equal(props.modelValue, 172.5);
});

test('clearing both fields stays empty and an external reset rebuilds both fields', context => {
    const {parts, updatePart, props, emitted} = editor(context);

    updatePart('stones', undefined);
    updatePart('pounds', undefined);

    assert.deepEqual({...parts}, {stones: '', pounds: ''});
    assert.equal(emitted.at(-1), '');

    props.modelValue = 168;

    assert.deepEqual({...parts}, {stones: 12, pounds: 0});
    assert.equal(emitted.length, 2);
});

test('a previous weight supplies placeholders without entering a new reading', context => {
    const {parts, startingParts, emitted} = editor(context, '');

    assert.deepEqual({...parts}, {stones: '', pounds: ''});
    assert.deepEqual(startingParts.value, {stones: 12, pounds: 0});
    assert.deepEqual(emitted, []);
});
