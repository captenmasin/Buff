import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';

const accountSource = readFileSync(new URL('../resources/js/Pages/Account.vue', import.meta.url), 'utf8');
const socialLoginSource = readFileSync(new URL('../resources/js/Components/SocialLoginButtons.vue', import.meta.url), 'utf8');

test('uses the app shell for signed-in password recovery and standalone layouts for other auth screens', () => {
    const expression = accountSource.match(/defineOptions\(\{\s+layout: ([^]*?),\n\}\);/)?.[1];
    assert.ok(expression);
    const appShell = {};
    const layout = new Function('AppShell', `return (${stripTypeScriptTypes(expression)});`)(appShell);

    for (const screen of ['forgot', 'login', 'register', 'reset', 'verify']) {
        assert.equal(layout({screen, buff: {account: {email: 'mason@example.com'}}}), screen === 'forgot' ? appShell : null);
        assert.equal(layout({screen, buff: {account: null}}), null);
    }
});

test('uses branded Google and Apple sign-in buttons everywhere', () => {
    assert.equal(accountSource.match(/<SocialLoginButtons/g)?.length, 2);
    assert.match(socialLoginSource, /#4285F4/);
    assert.match(socialLoginSource, /#34A853/);
    assert.match(socialLoginSource, /#FBBC05/);
    assert.match(socialLoginSource, /#EA4335/);
    assert.match(socialLoginSource, /border-black bg-black text-white/);
    assert.match(socialLoginSource, /Continue with Google/);
    assert.match(socialLoginSource, /Continue with Apple/);
});

test('falls back to browser navigation when native social auth is unavailable', () => {
    assert.match(accountSource, /if \(await Browser\.auth\(url\)\)/);
    assert.match(accountSource, /window\.location\.assign\(url\)/);
});

test('carries the preferred name through social registration', () => {
    assert.match(accountSource, /query\.set\('flow', 'register'\)/);
    assert.match(accountSource, /query\.set\('preferred_name', registerForm\.name\.trim\(\)\)/);
});

test('keeps registration progress and keyboard advancement behind the same validation', () => {
    assert.match(accountSource, /\/ registerSteps\.length\) \* 100/);
    assert.match(accountSource, /role="progressbar"\s+aria-label="Account setup progress"\s+:aria-valuenow="registrationProgress"/);
    assert.match(accountSource, /<form[^>]*@submit.prevent="nextRegisterStep"/);
    const declaration = accountSource.match(/function nextRegisterStep\(\) \{[^]*?\n\}/)?.[0];
    assert.ok(declaration);
    for (const step of ['name', 'email', 'password']) {
        const errors = {};
        const form = {processing: false, setError: (field, message) => errors[field] = message};
        const next = new Function('registerForm', 'registrationNextDisabled', 'registerStep', `${declaration}; return nextRegisterStep;`)(form, {value: true}, {value: step});

        next();

        assert.ok(errors[step]);
    }
});

test('offers confirmed local-device recovery from the signed-out account screen', () => {
    assert.match(accountSource, /v-if="screen === 'login' && hasDeviceData"[\s\S]*Clear device data/);
    assert.match(accountSource, /:open="clearDataConfirmOpen"[\s\S]*@confirm="confirmClearData"/);
    assert.match(accountSource, /clearDataForm\.delete\('\/account\/local-data'/);
});

test('keeps sign-in controls and recovery available in the mobile login layout', () => {
    assert.match(accountSource, /<form[^>]*@submit.prevent="submitLogin"/);
    assert.match(accountSource, /name="email" type="email" autocomplete="username"[^>]*aria-describedby/);
    assert.match(accountSource, /name="password" autocomplete="current-password"[^>]*aria-describedby/);
    assert.match(accountSource, /href="\/account\/forgot-password"/);
    assert.match(accountSource, /href="\/account\/register"/);
});

test('returns from password recovery to settings for a saved account and sign-in otherwise', () => {
    const expression = accountSource.match(/:back-href="([^"]+)"/)?.[1];
    assert.ok(expression);
    const destination = new Function('localAccountEmail', `return (${expression});`);

    assert.equal(destination('mason@example.com'), '/settings/password');
    assert.equal(destination(null), '/account/login');
});

test('offers social sign-in first and reveals email sign-in on request', () => {
    assert.match(accountSource, /const showEmailLogin = ref\(false\)/);
    assert.match(accountSource, /<div v-show="!showEmailLogin" ref="loginMethods">\s*<SocialLoginButtons[^>]*apple-first[^>]*@sign-in="signInWith"/);
    assert.match(accountSource, /aria-controls="login-email-form"\s+@click="openEmailLogin"/);
    assert.match(accountSource, /<form v-show="showEmailLogin" id="login-email-form"/);
    assert.match(accountSource, /@click="openLoginMethods">Other sign-in options/);
});

test('opens the prefilled email form when the saved account needs a password', () => {
    assert.match(accountSource, /function continueWithLocalAccount\(\) \{[\s\S]*?if \(canResume\.value\) \{\s+resumeForm\.post\('\/account\/resume'\);\s+return;\s+\}\s+showLoginOptions\.value = true;\s+void openEmailLogin\(\);/);
});

test('shares the Quick layout and lighter method divider between sign-in and registration', () => {
    assert.match(accountSource, /v-if="screen === 'login' \|\| screen === 'register'"\s+class="grid min-h-dvh bg-brand-acid/);
    const dividers = accountSource.match(/<div class="[^"]+">or<\/div>/g) ?? [];

    assert.equal(dividers.length, 2);
    for (const divider of dividers) {
        assert.match(divider, /text-muted-foreground[^"]*before:border-foreground\/15[^"]*after:border-foreground\/15/);
    }
});

test('offers social registration first and focuses the next step for email registration', () => {
    assert.match(accountSource, /<div v-if="registerStep === 'method'">\s*<SocialLoginButtons[^>]*apple-first[^>]*@sign-in="signInWith"[\s\S]*?@click="openRegisterStep\('email'\)"/);
    assert.match(accountSource, /await nextTick\(\);\s+accountPanel\.value\?\.querySelector<HTMLElement>\('\[data-register-focus\]'\)\?\.focus\(\)/);
});
