import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {useForm} from '@inertiajs/vue3';
import {nextTick} from 'vue';

const passwordInputSource = readFileSync(new URL('../resources/js/Components/PasswordInput.vue', import.meta.url), 'utf8');
const passwordPages = [
    '../resources/js/Pages/Account.vue',
    '../resources/js/Pages/Settings.vue',
    '../resources/js/Pages/Settings/Password.vue',
].map((path) => readFileSync(new URL(path, import.meta.url), 'utf8')).join('\n');

test('lets users reveal every password field without submitting its form', () => {
    const passwordFields = [...passwordPages.matchAll(/<PasswordInput\b[^>]*>/g)];

    assert.match(passwordInputSource, /:type="passwordVisible \? 'text' : 'password'"/);
    assert.match(passwordInputSource, /type="button"/);
    assert.match(passwordInputSource, /passwordVisible \? 'Hide password' : 'Show password'/);
    assert.doesNotMatch(passwordPages, /<Input[^>]+type="password"/);
    assert.ok(passwordFields.length > 0);
    assert.ok(passwordFields.every(([field]) => /\bid=/.test(field)));
});

test('keeps input focus on pointer reveal without intercepting keyboard activation', () => {
    const revealButton = passwordInputSource.match(/<button\b[\s\S]*?>/)?.[0] ?? '';

    assert.match(revealButton, /@pointerdown\.prevent(?:\s|>)/);
    assert.match(revealButton, /@click="passwordVisible = !passwordVisible"/);
    assert.doesNotMatch(revealButton, /tabindex="-1"|@key(?:down|up)|@click\.prevent|\.focus\(/);
});

test('Clear empties all change-password fields and validation errors', async () => {
    const source = readFileSync(new URL('../resources/js/Pages/Settings/Password.vue', import.meta.url), 'utf8');
    const declaration = source.match(/const passwordForm = useForm\([^]*?\n\}\);/)?.[0];
    const reset = source.match(/<Button type="button"[^>]*@click="([^"]+)"[^>]*>Clear<\/Button>/)?.[1];
    assert.ok(declaration && reset);
    const form = new Function('useForm', `${declaration}; return passwordForm;`)(useForm);
    Object.assign(form, {current_password: 'old-password', password: 'new-password', password_confirmation: 'different-password'});
    form.setError('password', 'The password confirmation does not match.');
    await nextTick();
    assert.equal(form.isDirty, true);

    new Function('passwordForm', reset)(form);
    await nextTick();

    assert.deepEqual(form.data(), {current_password: '', password: '', password_confirmation: ''});
    assert.deepEqual(form.errors, {});
    assert.equal(form.isDirty, false);
});
