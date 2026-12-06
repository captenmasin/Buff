import assert from 'node:assert/strict';
import test from 'node:test';
import axios, {type AxiosResponse} from 'axios';
import {createReviewPrompt, installReviewPrompts, isSuccessfulFoodAddition} from '../resources/js/reviewPrompts.ts';

test('only successful food additions schedule reviews, including quick log and repeat', () => {
    for (const url of ['/meals/custom', '/meals/barcode', '/meals/recipe', '/meals/quick-log', '/meals/meal-id/repeat']) {
        assert.equal(isSuccessfulFoodAddition({status: 200, config: {method: 'post', url}, data: {}}), true);
    }

    for (const response of [
        {status: 422, config: {method: 'post', url: '/meals/custom'}},
        {status: 200, config: {method: 'get', url: '/meals/custom'}},
        {status: 200, config: {method: 'post', url: '/meal-analyses'}},
        {status: 200, config: {method: 'patch', url: '/meals/meal-id'}},
        {status: 200, config: {method: 'post', url: '/meals/custom'}, data: {props: {errors: {name: 'Required'}}}},
        {status: 200, config: {method: 'post', url: '/meals/custom'}, data: JSON.stringify({props: {errors: {name: 'Required'}}})},
        {status: 200, config: {method: 'post', url: '/meals/custom'}, data: '<html>Error</html>'},
    ]) {
        assert.equal(isSuccessfulFoodAddition(response), false);
    }
    assert.equal(isSuccessfulFoodAddition({status: 200, config: {method: 'post', url: '/meals/custom'}, data: '{"props":{"errors":{}}}'}), true);
});

test('waits for the logging flow to close and claims once before requesting a review', async context => {
    context.mock.timers.enable({apis: ['setTimeout', 'Date'], now: new Date('2026-12-06')});
    const values = new Map<string, string>();
    let ready = false;
    let requests = 0;
    const prompt = createReviewPrompt({
        ready: () => ready,
        storage: () => ({getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }}),
        requestReview: async () => {
            assert.equal(values.get('buff.review.last-requested-at'), String(Date.now()));
            requests++;
        },
    });

    context.mock.timers.tick(3000);
    assert.equal(requests, 0, 'does not prompt on launch');
    prompt.schedule();
    context.mock.timers.tick(3000);
    assert.equal(requests, 0, 'waits while a sheet or input is active');
    ready = true;
    context.mock.timers.tick(3000);
    assert.equal(requests, 1);
    prompt.schedule();
    context.mock.timers.tick(3000);
    assert.equal(requests, 1);
});

test('persists a 120-day cooldown across app launches, even when the OS request fails', async context => {
    context.mock.timers.enable({apis: ['setTimeout', 'Date'], now: new Date('2026-12-06')});
    let stored: string | null = null;
    let requests = 0;
    const dependencies = {
        ready: () => true,
        storage: () => ({getItem: () => stored, setItem: (_key: string, value: string) => { stored = value; }}),
        requestReview: async () => { requests++; throw new Error('Bridge unavailable'); },
    };
    createReviewPrompt(dependencies).schedule();
    context.mock.timers.tick(3000);
    await Promise.resolve();
    assert.equal(requests, 1);

    context.mock.timers.setTime(new Date('2027-04-04').getTime());
    createReviewPrompt(dependencies).schedule();
    context.mock.timers.tick(3000);
    assert.equal(requests, 1);

    context.mock.timers.setTime(new Date('2027-04-05').getTime());
    createReviewPrompt(dependencies).schedule();
    context.mock.timers.tick(3000);
    await Promise.resolve();
    assert.equal(requests, 2);
});

test('skips requests when storage is unavailable or corrupted', context => {
    context.mock.timers.enable({apis: ['setTimeout', 'Date'], now: new Date('2026-12-06')});
    for (const storage of [
        () => { throw new Error('Storage denied'); },
        () => ({getItem: () => 'invalid', setItem: () => { throw new Error('Should not write'); }}),
    ]) {
        createReviewPrompt({ready: () => true, storage, requestReview: async () => { assert.fail('Should not request'); }}).schedule();
        context.mock.timers.tick(3000);
    }
});

test('abandons blocked prompts after a minute and cancels on navigation', context => {
    context.mock.timers.enable({apis: ['setTimeout', 'Date'], now: new Date('2026-12-06')});
    let ready = false;
    let requests = 0;
    const prompt = createReviewPrompt({
        ready: () => ready,
        storage: () => ({getItem: () => null, setItem: () => {}}),
        requestReview: async () => { requests++; },
    });
    prompt.schedule();
    context.mock.timers.tick(60_000);
    ready = true;
    context.mock.timers.tick(3000);
    assert.equal(requests, 0);
    prompt.schedule();
    prompt.cancel();
    context.mock.timers.tick(3000);
    assert.equal(requests, 0);
});

test('connects native food saves and partial reloads to the platform review bridge', async context => {
    await import('../vendor/wilsonatb/nativephp-in-app-reviews/resources/js/InAppReviews.js');
    context.mock.timers.enable({apis: ['setTimeout', 'Date'], now: new Date('2026-12-06')});
    const documentEvents = new EventTarget();
    const windowEvents = new EventTarget();
    let overlayOpen = true;
    const dataset: {nativePlatform?: string} = {};
    const document = Object.assign(documentEvents, {
        documentElement: {dataset},
        visibilityState: 'visible',
        hasFocus: () => true,
        activeElement: null,
        querySelector: (selector: string) => selector.startsWith('meta') ? null : overlayOpen ? {} : null,
    });
    let stored: string | null = null;
    const window = Object.assign(windowEvents, {
        location: {origin: 'https://buff.local', href: 'https://buff.local/'},
        localStorage: {getItem: () => stored, setItem: (_key: string, value: string) => { stored = value; }},
    });
    for (const [key, value] of Object.entries({document, window})) {
        const original = Object.getOwnPropertyDescriptor(globalThis, key);
        Object.defineProperty(globalThis, key, {configurable: true, value});
        context.after(() => {
            if (original) Object.defineProperty(globalThis, key, original);
            else Reflect.deleteProperty(globalThis, key);
        });
    }
    let intercept: (response: AxiosResponse) => AxiosResponse;
    const registration = context.mock.method(axios.interceptors.response, 'use', callback => { intercept = callback; return 0; });
    const bridge = context.mock.method(globalThis, 'fetch', async (url, options) => {
        assert.equal(url, '/_native/api/call');
        assert.deepEqual(JSON.parse(String(options?.body)), {method: 'InAppReviews.RequestReview', params: {}});
        return new Response(JSON.stringify({data: {status: 'review_process_started'}}));
    });

    installReviewPrompts({url: '/', props: {reviewPromptEligible: false}});
    assert.equal(registration.mock.callCount(), 0, 'does not install in a browser');
    dataset.nativePlatform = 'android';
    installReviewPrompts({url: '/', props: {reviewPromptEligible: false}});
    assert.equal(registration.mock.callCount(), 1);

    intercept!({status: 200, config: {method: 'post', url: '/meals/quick-log'}, data: {entries: []}} as AxiosResponse);
    document.dispatchEvent(new Event('inertia:start'));
    context.mock.timers.tick(3000);
    assert.equal(bridge.mock.callCount(), 0);
    document.dispatchEvent(new CustomEvent('inertia:success', {detail: {page: {url: '/', props: {reviewPromptEligible: true}}}}));
    document.dispatchEvent(new Event('inertia:finish'));
    context.mock.timers.tick(3000);
    assert.equal(bridge.mock.callCount(), 0, 'waits for the food sheet');
    overlayOpen = false;
    context.mock.timers.tick(3000);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(bridge.mock.callCount(), 1);
});
