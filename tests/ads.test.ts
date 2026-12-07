import assert from 'node:assert/strict';
import test from 'node:test';
import type {AdmobApi, BannerResult, ConsentResult, Policy, TrackingStatus} from '../native-plugins/admob/resources/js/admob.js';
import {
    adPrivacyOptionsRequired,
    createAdCoordinator,
    hideAppShellBanner,
    isAdRoute,
    showAdPrivacyOptions,
    showRewardedMealScan,
    type AdAudience,
} from '../resources/js/ads.ts';

const nonEntitled = {data: {subscription: {entitled: false}}};

function fakeAdmob(options: {
    consent?: ConsentResult;
    enabled?: boolean;
    requestConsent?: () => Promise<ConsentResult>;
    trackingStatus?: TrackingStatus;
    loadResults?: BannerResult[];
    rewardEarned?: boolean;
    rewardLoadOk?: boolean;
} = {}) {
    const calls: string[] = [];
    const policies: Policy[] = [];
    const insets = {load: [] as number[], show: [] as number[]};
    const loadResults = [...(options.loadResults ?? [{ok: true, height: 50}])];
    const api: AdmobApi = {
        async enabled() {
            calls.push('enabled');
            return options.enabled ?? true;
        },
        async configurePolicy(policy) {
            calls.push('configure');
            policies.push({...policy});
            return {ok: true};
        },
        async initialize() {
            calls.push('initialize');
            return {ok: true};
        },
        banner() {
            return {
                async load(rightInset = 0) {
                    calls.push('load');
                    insets.load.push(rightInset);
                    return loadResults.shift() ?? {ok: true, height: 50};
                },
                async show(_position, _offset, rightInset = 0) {
                    calls.push('show');
                    insets.show.push(rightInset);
                    return {ok: true};
                },
                async hide() {
                    calls.push('hide');
                    return {ok: true};
                },
            };
        },
        rewarded() {
            return {
                load: async () => { calls.push('reward:load'); return {ok: options.rewardLoadOk ?? true}; },
                show: async () => { calls.push('reward:show'); return {ok: true, earned: options.rewardEarned ?? true}; },
            };
        },
        ump: {
            async requestInfo() {
                calls.push('ump:info');
                return options.requestConsent?.()
                    ?? options.consent
                    ?? {ok: true, status: 'obtained', canRequestAds: true};
            },
            async showForm() {
                calls.push('ump:form');
                return {ok: true, status: 'obtained', canRequestAds: true};
            },
            async canRequestAds() {
                return true;
            },
            async status() {
                return 'obtained';
            },
            async privacyOptionsStatus() {
                return 'not_required';
            },
            async showPrivacyOptionsForm() {
                calls.push('ump:privacy');
                return {ok: true};
            },
        },
        att: {
            async status() {
                calls.push('att:status');
                return options.trackingStatus ?? 'authorized';
            },
            async request() {
                calls.push('att:request');
                return {ok: true, status: options.trackingStatus ?? 'authorized'};
            },
        },
    };

    return {api, calls, policies, insets};
}

function harness(options: {
    entitled?: unknown;
    platform?: 'ios' | 'android' | 'unsupported';
    audience?: AdAudience;
    admob?: ReturnType<typeof fakeAdmob>;
    refresh?: () => Promise<unknown>;
} = {}) {
    const admob = options.admob ?? fakeAdmob();
    const heights: number[] = [];
    let bridgeLoads = 0;
    let now = 0;
    const coordinator = createAdCoordinator({
        platform: async () => options.platform ?? 'android',
        loadBridge: async () => {
            bridgeLoads++;
            return admob.api;
        },
        refreshSubscription: options.refresh ?? (async () => Object.hasOwn(options, 'entitled')
            ? {data: {subscription: {entitled: options.entitled}}}
            : nonEntitled),
        setBannerHeight: (height) => heights.push(height),
        now: () => now,
    });
    const input = {
        account: {id: 'account-1'},
        url: '/',
        audience: options.audience ?? 'adult',
        bottomOffset: 64,
    } as const;

    return {admob, coordinator, heights, input, bridgeLoads: () => bridgeLoads, advance: () => { now += 60_001; }};
}

test('sizes and positions banners inside the content when a right rail is present', async () => {
    const state = harness();

    await state.coordinator.reconcile({...state.input, rightInset: 88});
    await state.coordinator.reconcile({...state.input, rightInset: 0});

    assert.deepEqual(state.admob.insets, {load: [88, 0], show: [88, 0]});
});

test('allowlists the four browsing routes and keeps goals and editors ad-free', () => {
    assert.equal(isAdRoute('/'), true);
    assert.equal(isAdRoute('/settings/goals?tab=macros'), false);
    assert.equal(isAdRoute('/workouts'), true);
    assert.equal(isAdRoute('/weekly'), true);
    assert.equal(isAdRoute('/workouts/1/edit'), false);
    assert.equal(isAdRoute('/progress'), true);
    assert.equal(isAdRoute('/?add=food&scan=1'), false);
    assert.equal(isAdRoute('/settings/goals/edit'), false);
    assert.equal(isAdRoute('/settings'), false);
    assert.equal(isAdRoute('/account/login'), false);
    assert.equal(isAdRoute('/account/register'), false);
});

test('a fresh excluded route actively hides a stale native banner', async () => {
    const state = harness();

    await state.coordinator.reconcile({...state.input, url: '/?add=food&scan=1'});

    assert.equal(state.bridgeLoads(), 1);
    assert.deepEqual(state.admob.calls, ['hide']);
    assert.equal(state.heights.at(-1), 0);
});

test('leaving an eligible route cancels reconciliation still waiting for the native platform', async () => {
    for (const leave of ['navigation', 'reconcile', 'destroy'] as const) {
        const admob = fakeAdmob();
        const nativePlatform = Promise.withResolvers<'android'>();
        const coordinator = createAdCoordinator({
            platform: () => nativePlatform.promise,
            loadBridge: async () => admob.api,
            refreshSubscription: async () => nonEntitled,
            setBannerHeight: () => {},
        });
        const input = {account: {id: 'account-1'}, url: '/progress', audience: 'adult' as const, bottomOffset: 64};
        const pending = coordinator.reconcile(input);
        await new Promise((resolve) => setImmediate(resolve));
        const leaving = leave === 'navigation'
            ? coordinator.beforeNavigation('/?add=food&scan=1')
            : leave === 'reconcile'
                ? coordinator.reconcile({...input, url: '/?add=choose'})
                : coordinator.destroy();

        nativePlatform.resolve('android');
        await Promise.all([pending, leaving]);

        assert.equal(admob.calls.includes('show'), false, leave);
    }
});

test('auth screens can hide a stale native banner without loading AdMob on web', async () => {
    const admob = fakeAdmob();
    let bridgeLoads = 0;
    const loadBridge = async () => {
        bridgeLoads++;

        return admob.api;
    };

    await hideAppShellBanner({platform: async () => 'ios', loadBridge});
    await hideAppShellBanner({platform: async () => 'unsupported', loadBridge});

    assert.deepEqual(admob.calls, ['hide']);
    assert.equal(bridgeLoads, 1);
});

test('subscribed and unknown entitlement states never load the native bridge', async () => {
    for (const entitled of [true, undefined, null]) {
        const state = harness({entitled});

        await state.coordinator.reconcile(state.input);

        assert.equal(state.bridgeLoads(), 0);
        assert.deepEqual(state.admob.calls, []);
        assert.equal(state.heights.at(-1), 0);
    }
});

test('a later subscription hides the existing banner without another load', async () => {
    let refreshes = 0;
    const state = harness({refresh: async () => {
        refreshes++;

        return refreshes === 1
            ? nonEntitled
            : {data: {subscription: {entitled: true}}};
    }});

    await state.coordinator.reconcile(state.input);
    state.advance();
    await state.coordinator.reconcile(state.input);

    assert.equal(state.admob.calls.filter((call) => call === 'load').length, 1);
    assert.equal(state.admob.calls.filter((call) => call === 'show').length, 1);
    assert.equal(state.admob.calls.at(-1), 'hide');
    assert.equal(state.heights.at(-1), 0);
});

test('refresh failures hide and fail closed before SDK initialization', async () => {
    const state = harness({refresh: async () => { throw new Error('offline'); }});

    await state.coordinator.reconcile(state.input);

    assert.equal(state.bridgeLoads(), 0);
    assert.equal(state.heights.at(-1), 0);
});

test('the master switch stops before policy, consent, or SDK initialization', async () => {
    const admob = fakeAdmob({enabled: false});
    const state = harness({admob});

    await state.coordinator.reconcile(state.input);

    assert.deepEqual(admob.calls, ['enabled', 'hide']);
});

test('the master switch stops privacy controls before consent work', async () => {
    const admob = fakeAdmob({enabled: false});
    const dependencies = {
        platform: async () => 'ios' as const,
        loadBridge: async () => admob.api,
    };

    assert.equal(await adPrivacyOptionsRequired('adult', dependencies), false);
    assert.equal(await showAdPrivacyOptions(dependencies), false);
    assert.deepEqual(admob.calls, ['enabled', 'enabled']);
});

test('a visible banner stays in place during a fresh eligibility check', async () => {
    let finishRefresh: (value: unknown) => void = () => {};
    let refreshes = 0;
    const state = harness({refresh: () => {
        refreshes++;

        if (refreshes === 1) {
            return Promise.resolve(nonEntitled);
        }

        return new Promise((resolve) => {
            finishRefresh = resolve;
        });
    }});

    await state.coordinator.reconcile(state.input);
    state.advance();
    const pending = state.coordinator.reconcile(state.input);
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(state.heights.at(-1), 50);
    assert.equal(state.admob.calls.at(-1), 'show');

    finishRefresh(nonEntitled);
    await pending;
});

test('web builds return before subscription or AdMob work', async () => {
    let refreshes = 0;
    const state = harness({
        platform: 'unsupported',
        refresh: async () => {
            refreshes++;
            return nonEntitled;
        },
    });

    await state.coordinator.reconcile(state.input);

    assert.equal(refreshes, 0);
    assert.equal(state.bridgeLoads(), 0);
});

test('an explicit non-entitled adult completes consent before initialization and banner display', async () => {
    const admob = fakeAdmob({consent: {ok: true, status: 'required', canRequestAds: false}});
    const state = harness({admob});

    await state.coordinator.reconcile(state.input);

    assert.deepEqual(state.admob.calls, [
        'enabled',
        'configure',
        'ump:info',
        'ump:form',
        'configure',
        'initialize',
        'hide',
        'load',
        'show',
    ]);
    assert.equal(state.heights.at(-1), 50);
});

test('unknown consent never initializes even if a stale SDK flag says ads are allowed', async () => {
    const admob = fakeAdmob({consent: {ok: true, status: 'unknown', canRequestAds: true}});
    const state = harness({admob});

    await state.coordinator.reconcile(state.input);

    assert.equal(admob.calls.includes('initialize'), false);
    assert.equal(admob.calls.includes('load'), false);
    assert.equal(state.heights.at(-1), 0);
});

test('teen-safe audience policy is under-age and non-personalized without ATT', async () => {
    const state = harness({platform: 'ios', audience: 'teen'});

    await state.coordinator.reconcile(state.input);

    assert.equal(state.admob.policies.every((policy) => policy.underAgeOfConsent && policy.nonPersonalized), true);
    assert.equal(state.admob.calls.some((call) => call.startsWith('att:')), false);
});

test('adult iOS ATT denial reapplies a non-personalized policy', async () => {
    const admob = fakeAdmob({trackingStatus: 'denied'});
    const state = harness({platform: 'ios', admob});

    await state.coordinator.reconcile(state.input);

    assert.equal(admob.policies[0].nonPersonalized, false);
    assert.equal(admob.policies.at(-1)?.nonPersonalized, true);
    assert.ok(admob.calls.indexOf('att:status') < admob.calls.indexOf('initialize'));
});

test('excluded routes, logout, and account switches hide and force fresh eligibility', async () => {
    let refreshes = 0;
    const state = harness({refresh: async () => {
        refreshes++;
        return nonEntitled;
    }});

    await state.coordinator.reconcile(state.input);
    await state.coordinator.reconcile({...state.input, url: '/settings'});
    await state.coordinator.reconcile({...state.input, account: null});
    await state.coordinator.reconcile({...state.input, account: {id: 'account-2'}});

    assert.equal(refreshes, 2);
    assert.ok(state.admob.calls.filter((call) => call === 'hide').length >= 3);
});

test('banner height reserves space and load failure clears it', async () => {
    const admob = fakeAdmob({loadResults: [
        {ok: true, height: 61.2},
        {ok: false, error: 'no_fill'},
    ]});
    const state = harness({admob});

    await state.coordinator.reconcile(state.input);
    assert.equal(state.heights.at(-1), 62);

    await state.coordinator.reconcile({...state.input, viewportWidth: 1024});
    assert.equal(state.heights.at(-1), 0);
});

test('concurrent reconciliations for one account share one refresh', async () => {
    let finishRefresh: (value: unknown) => void = () => {};
    let refreshes = 0;
    const state = harness({refresh: () => {
        refreshes++;
        return new Promise((resolve) => {
            finishRefresh = resolve;
        });
    }});

    const first = state.coordinator.reconcile(state.input);
    const second = state.coordinator.reconcile(state.input);
    await new Promise((resolve) => setImmediate(resolve));
    finishRefresh(nonEntitled);
    await Promise.all([first, second]);

    assert.equal(refreshes, 1);
});

test('an account switch waits for the previous consent path to finish', async () => {
    let finishFirstRefresh: (value: unknown) => void = () => {};
    let refreshes = 0;
    const state = harness({refresh: () => {
        refreshes++;

        if (refreshes === 1) {
            return new Promise((resolve) => {
                finishFirstRefresh = resolve;
            });
        }

        return Promise.resolve(nonEntitled);
    }});

    const first = state.coordinator.reconcile(state.input);
    await new Promise((resolve) => setImmediate(resolve));
    const second = state.coordinator.reconcile({...state.input, account: {id: 'account-2'}});
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(refreshes, 1);
    finishFirstRefresh(nonEntitled);
    await Promise.all([first, second]);

    assert.equal(refreshes, 2);
    assert.equal(state.bridgeLoads(), 1);
});

test('an audience change supersedes in-flight policy work for the same account', async () => {
    let finishFirstRefresh: (value: unknown) => void = () => {};
    let refreshes = 0;
    const state = harness({refresh: () => {
        refreshes++;

        if (refreshes === 1) {
            return new Promise((resolve) => {
                finishFirstRefresh = resolve;
            });
        }

        return Promise.resolve(nonEntitled);
    }});

    const adult = state.coordinator.reconcile(state.input);
    await new Promise((resolve) => setImmediate(resolve));
    const teen = state.coordinator.reconcile({...state.input, audience: 'teen'});
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(refreshes, 1);
    finishFirstRefresh(nonEntitled);
    await Promise.all([adult, teen]);

    assert.equal(refreshes, 2);
    assert.equal(state.admob.policies.every((policy) => policy.underAgeOfConsent), true);
});

test('native policy and consent work is serialized across coordinator instances', async () => {
    let finishConsent: (value: ConsentResult) => void = () => {};
    const firstAdmob = fakeAdmob({requestConsent: () => new Promise((resolve) => {
        finishConsent = resolve;
    })});
    const secondAdmob = fakeAdmob();
    const firstState = harness({admob: firstAdmob});
    const secondState = harness({admob: secondAdmob});

    const first = firstState.coordinator.reconcile(firstState.input);
    await new Promise((resolve) => setImmediate(resolve));
    const second = secondState.coordinator.reconcile(secondState.input);
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(secondState.bridgeLoads(), 0);
    finishConsent({ok: true, status: 'obtained', canRequestAds: true});
    await Promise.all([first, second]);

    assert.equal(secondState.bridgeLoads(), 1);
});


test('navigation and closing an overlay reuse the loaded banner and session consent', async () => {
    let refreshes = 0;
    const state = harness({refresh: async () => { refreshes++; return nonEntitled; }});
    await state.coordinator.reconcile(state.input);
    await state.coordinator.reconcile({...state.input, url: '/workouts'});
    await state.coordinator.beforeNavigation('/overlay');
    await state.coordinator.reconcile({...state.input, url: '/weekly'});
    assert.equal(refreshes, 1);
    assert.equal(state.admob.calls.filter(call => call === 'load').length, 1);
    assert.equal(state.admob.calls.filter(call => call === 'ump:info').length, 1);
    assert.equal(state.admob.calls.filter(call => call === 'show').length, 2);
});

test('a known subscription hides immediately even within the eligibility cache', async () => {
    const state = harness();
    await state.coordinator.reconcile(state.input);
    await state.coordinator.reconcile({...state.input, account: {id: 'account-1', subscription: {entitled: true}}});
    assert.equal(state.heights.at(-1), 0);
    assert.equal(state.admob.calls.at(-1), 'hide');
});

test('resume invalidation refreshes eligibility and consent before requesting another banner', async () => {
    const state = harness();
    await state.coordinator.reconcile(state.input);
    state.coordinator.invalidate();
    await state.coordinator.reconcile(state.input);
    assert.equal(state.admob.calls.filter(call => call === 'load').length, 2);
    assert.equal(state.admob.calls.filter(call => call === 'ump:info').length, 2);
});


test('rewarded scans require consent before loading and a completed ad before verification', async () => {
    for (const options of [{}, {rewardEarned: false}, {rewardLoadOk: false}, {consent: {ok: true, status: 'unknown' as const, canRequestAds: true}}]) {
        const admob = fakeAdmob(options);
        const earned = await showRewardedMealScan('adult', 'credit-id', {platform: async () => 'ios', loadBridge: async () => admob.api});
        assert.equal(earned, !('rewardEarned' in options || 'rewardLoadOk' in options || 'consent' in options));
        if (admob.calls.includes('reward:load')) assert.ok(admob.calls.indexOf('ump:info') < admob.calls.indexOf('reward:load'));
        if ('consent' in options) assert.equal(admob.calls.includes('reward:load'), false);
    }
});

test('SDK impressions are attributed to the visible browsing placement and observers are cleaned up', async () => {
    const admob = fakeAdmob();
    let listener: (event: string, payload: Record<string, unknown>) => void = () => {};
    let stopped = false;
    admob.api.observe = async callback => { listener = callback; return () => { stopped = true; }; };
    const events: Record<string, unknown>[] = [];
    const coordinator = createAdCoordinator({platform: async () => 'ios', loadBridge: async () => admob.api,
        refreshSubscription: async () => nonEntitled, setBannerHeight: () => {}, recordEvent: event => events.push(event)});
    const input = {account: {id: '1'}, url: '/', audience: 'adult' as const, bottomOffset: 0};
    await coordinator.reconcile(input);
    listener('impression', {slot: 'app_shell', format: 'banner'});
    await coordinator.reconcile({...input, url: '/workouts'});
    listener('impression', {slot: 'app_shell', format: 'banner'});
    listener('reward_earned', {slot: 'meal_scan', format: 'rewarded'});
    assert.deepEqual(events.map(event => event.placement), ['today', 'workouts', 'meal_scan']);
    await coordinator.destroy();
    assert.equal(stopped, true);
});

test('an hour-old creative is replaced while session consent is retained', async () => {
    const admob = fakeAdmob();
    let now = 0;
    const coordinator = createAdCoordinator({platform: async () => 'ios', loadBridge: async () => admob.api,
        refreshSubscription: async () => nonEntitled, setBannerHeight: () => {}, now: () => now});
    const input = {account: {id: '1'}, url: '/', audience: 'adult' as const, bottomOffset: 0};
    await coordinator.reconcile(input);
    now = 60 * 60_000;
    await coordinator.reconcile(input);
    assert.equal(admob.calls.filter(call => call === 'load').length, 2);
    assert.equal(admob.calls.filter(call => call === 'ump:info').length, 1);
});
