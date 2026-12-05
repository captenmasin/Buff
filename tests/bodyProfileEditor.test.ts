import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {effectScope, ref, watch} from 'vue';
import {useForm} from '@inertiajs/vue3';
import {feetAndInchesFromInches, heightFromCm, heightToCm, inchesFromFeetAndInches} from '../resources/js/bodyUnits.ts';

const pageSource = readFileSync(new URL('../resources/js/Pages/Settings/BodyProfile.vue', import.meta.url), 'utf8');
const editorSource = readFileSync(new URL('../resources/js/Components/BodyProfileEditor.vue', import.meta.url), 'utf8');

test('reset restores saved profile values and rebuilds the height controls', () => {
    const declaration = pageSource.match(/const profileForm = useForm\([^]*?\n\}\);/)?.[0];
    const reset = pageSource.match(/function resetBodyProfile\(\): void \{[^]*?\n\}/)?.[0];
    assert.ok(declaration && reset);
    const props = {
        preferences: {height_unit: 'in'},
        bodyProfile: {height_cm: 178, age: 28, sex: 'male', activity_level: 'light'},
    };
    const form = new Function('useForm', 'props', 'heightFromCm', `${declaration}; return profileForm;`)(useForm, props, heightFromCm);
    const saved = form.data();
    const profileEditorKey = ref(0);
    const resetBodyProfile = new Function('profileForm', 'profileEditorKey', `${stripTypeScriptTypes(reset)}; return resetBodyProfile;`)(form, profileEditorKey);
    Object.assign(form, {height_cm: 72, age: '', sex: '', activity_level: 'active'});
    form.setError('height_cm', 'Enter a valid height.');

    resetBodyProfile();

    assert.deepEqual(form.data(), saved);
    assert.deepEqual(form.errors, {});
    assert.equal(profileEditorKey.value, 1);
});

for (const {unit, height, expected} of [
    {unit: 'cm', height: 180.5, expected: 180.5},
    {unit: 'in', height: 72, expected: 182.9},
    {unit: 'in', height: '', expected: ''},
]) {
    test(`saves ${height || 'empty'} ${unit} height in centimetres and adopts the saved baseline`, () => {
        const save = pageSource.match(/function saveBodyProfile\(\) \{[^]*?\n\}/)?.[0];
        assert.ok(save);
        const data = {height_cm: height, age: 30, sex: 'female', activity_level: 'moderate'};
        let payload: unknown;
        let path: string | undefined;
        let options: {preserveScroll: boolean; onSuccess: () => void} | undefined;
        let defaultsCalled = false;
        const form = {
            transform(callback: (value: typeof data) => unknown) {
                payload = callback(data);
                return this;
            },
            put(url: string, callbacks: NonNullable<typeof options>) {
                path = url;
                options = callbacks;
            },
            defaults() {
                defaultsCalled = true;
            },
        };
        const saveBodyProfile = new Function('profileForm', 'props', 'heightToCm', `${save}; return saveBodyProfile;`)(form, {preferences: {height_unit: unit}}, heightToCm);

        saveBodyProfile();

        assert.equal(path, '/settings/body-profile');
        assert.deepEqual(payload, {...data, height_cm: expected});
        assert.equal(options?.preserveScroll, true);

        options?.onSuccess();

        assert.equal(defaultsCalled, true);
    });
}

test('imperial height controls synchronize edits, clears, and resets', (t) => {
    const declarations = editorSource.slice(editorSource.indexOf('const initialHeight ='), editorSource.indexOf('defineProps<'));
    const height = ref<number | string>(70.1);
    const scope = effectScope();
    t.after(() => scope.stop());
    const fields = scope.run(() => new Function('height', 'ref', 'watch', 'feetAndInchesFromInches', 'inchesFromFeetAndInches', `
        ${stripTypeScriptTypes(declarations)}
        return {heightFeet, heightInches};
    `)(height, ref, watch, feetAndInchesFromInches, inchesFromFeetAndInches));

    fields.heightFeet.value = 6;

    assert.equal(height.value, 82.1);

    height.value = 70.1;

    assert.equal(fields.heightFeet.value, 5);
    assert.equal(fields.heightInches.value, 10.1);

    fields.heightFeet.value = '';
    fields.heightInches.value = '';

    assert.equal(height.value, '');
});
