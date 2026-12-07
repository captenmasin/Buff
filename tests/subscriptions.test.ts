import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createSSRApp} from 'vue';
import {parse} from 'vue/compiler-sfc';
import {renderToString} from 'vue/server-renderer';
import {publicAssetUrl} from '../resources/js/publicAssetUrl.ts';
import subscriptionsBridge from '../native-plugins/in-app-purchases/resources/js/in-app-purchases.js';
import {
    completeSubscriptionConfiguration,
    configureSubscriptions,
    isSubscriptionActive,
    managementUrl,
    nativeError,
    normalizeOffering,
    subscriptionPackageButtonLabel,
    subscriptionPlatform,
    subscriptionEvents,
} from '../resources/js/subscriptions.ts';

test('passes a separate optional simulator key without replacing the App Store key', async (context) => {
    const requests: {method: string; params: Record<string, string>}[] = [];
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', {configurable: true, value: {querySelector: () => null}});
    context.after(() => {
        if (previous) Object.defineProperty(globalThis, 'document', previous);
        else Reflect.deleteProperty(globalThis, 'document');
    });
    context.mock.method(globalThis, 'fetch', async (_url, options) => {
        requests.push(JSON.parse(options!.body as string));
        return Response.json({data: {configured: true}});
    });

    await subscriptionsBridge.configure('appl_store', 'qa-account', 'test_simulator');
    await subscriptionsBridge.configure('appl_store', 'qa-account');

    assert.deepEqual(requests.map(request => request.params), [
        {api_key: 'appl_store', app_user_id: 'qa-account', test_api_key: 'test_simulator'},
        {api_key: 'appl_store', app_user_id: 'qa-account'},
    ]);
});

test('restricts the Test Store key override to debug iOS simulators', () => {
    const swift = readFileSync(new URL('../native-plugins/in-app-purchases/resources/ios/Sources/SubscriptionsFunctions.swift', import.meta.url), 'utf8');
    const override = swift.match(/#if DEBUG && targetEnvironment\(simulator\)([^]*?)#endif/)?.[1];

    assert.ok(override);
    assert.match(override, /parameters\["test_api_key"\]/);
    assert.match(override, /resolvedApiKey = testApiKey/);
    assert.doesNotMatch(swift.replace(override, ''), /resolvedApiKey = testApiKey/);
    assert.match(swift, /\^appl_\[A-Za-z0-9\]\+\$/);
});

test('derives access only from a future server expiry', () => {
    const now = Date.parse('2026-08-29T12:00:00Z');

    assert.equal(isSubscriptionActive({expires_at: '2026-08-29T12:00:01Z'}, now), true);
    assert.equal(isSubscriptionActive({expires_at: '2026-08-29T12:00:00Z'}, now), false);
    assert.equal(isSubscriptionActive(null, now), false);
});

test('grants Plus through the override without requiring or changing an expiry', () => {
    assert.equal(isSubscriptionActive({override_enabled: true, expires_at: null}), true);
    assert.equal(isSubscriptionActive({override_enabled: true, expires_at: '2020-01-01T00:00:00Z'}), true);
    assert.equal(isSubscriptionActive({override_enabled: false, expires_at: null}), false);
    assert.equal(isSubscriptionActive({entitled: true, expires_at: '2020-01-01T00:00:00Z'}), false);
});

test('uses the raised-plus wordmark only for active subscribers', async () => {
    const source = readFileSync(new URL('../resources/js/Components/BuffLogo.vue', import.meta.url), 'utf8');
    const template = parse(source).descriptor.template!.content;
    const renderLogo = (subscriptionActive: boolean, onAccent = false) => renderToString(createSSRApp({
        template,
        setup: () => ({subscriptionActive, large: false, onAccent, publicAssetUrl}),
    }));

    const active = await renderLogo(true);
    const inactive = await renderLogo(false);

    assert.match(active, /alt="Buff Plus"/);
    assert.match(active, /src="\/logo-plus.svg"/);
    assert.match(active, /src="\/logo-plus-green.svg"/);
    assert.match(inactive, /alt="Buff"/);
    assert.doesNotMatch(inactive, /Plus/);
    assert.match(await renderLogo(true, true), /src="\/logo-plus-ink.svg"/);
    assert.match(await renderLogo(false, true), /src="\/logo-ink.svg"/);
});

test('renders the branded plus in text while preserving copy and accessible names', async () => {
    const source = readFileSync(new URL('../resources/js/Components/BuffPlus.vue', import.meta.url), 'utf8');
    const template = parse(source).descriptor.template!.content;
    const renderText = (text: string) => renderToString(createSSRApp({template, setup: () => ({text})}));

    const branded = await renderText('View Buff+ plans. Buff+ is active.');
    const ordinary = await renderText('Purchase cancelled.');
    const untrusted = await renderText('<img src=x onerror=alert(1)> Buff+');

    assert.equal((branded.match(/class="sr-only">Buff Plus/g) ?? []).length, 2);
    assert.equal((branded.match(/<svg /g) ?? []).length, 2);
    assert.match(branded, /View /);
    assert.match(branded, / plans\. /);
    assert.match(branded, / is active\./);
    assert.doesNotMatch(ordinary, /<svg|Buff Plus/);
    assert.match(ordinary, /Purchase cancelled\./);
    assert.doesNotMatch(untrusted, /<img/);
    assert.match(untrusted, /&lt;img/);
});

test('labels only the purchased package as the current plan', () => {
    const monthly = {kind: 'monthly', productIdentifier: 'monthly-product'} as const;
    const annual = {kind: 'annual', productIdentifier: 'annual-product'} as const;

    assert.equal(subscriptionPackageButtonLabel(monthly, true, 'monthly-product'), 'Current plan active');
    assert.equal(subscriptionPackageButtonLabel(annual, true, 'monthly-product'), 'Manage subscription to change plan');
    assert.equal(subscriptionPackageButtonLabel(annual, false, null), 'Choose annual');
});

test('normalizes localized monthly and annual offering data', () => {
    const packages = normalizeOffering({packages: [
        {
            package_identifier: '$rc_annual',
            product_identifier: 'annual-product',
            localized_price: '£24.99',
            localized_period: '1 year',
            introductory_offer: {
                localized_price: '£0.00',
                localized_period: '7 days',
                period_count: 1,
                payment_mode: 'free_trial',
                is_free_trial: true,
            },
        },
        {
            package_identifier: '$rc_monthly',
            product_identifier: 'monthly-product',
            localized_price: '£4.99',
            localized_period: '1 month',
            introductory_offer: null,
        },
        {package_identifier: '$rc_lifetime'},
    ]});

    assert.deepEqual(packages.map(({kind, localizedPrice}) => ({kind, localizedPrice})), [
        {kind: 'monthly', localizedPrice: '£4.99'},
        {kind: 'annual', localizedPrice: '£24.99'},
    ]);
    assert.equal(packages[0].introductoryOffer, null);
    assert.equal(packages[1].introductoryOffer?.isFreeTrial, true);
    assert.equal(packages[1].introductoryOffer?.localizedPeriod, '7 days');
});

test('keeps cancellation and pending results recoverable', () => {
    assert.deepEqual(nativeError({category: 'cancelled'}, 'Purchase failed.'), {
        category: 'cancelled',
        message: 'Purchase failed.',
    });
    assert.deepEqual(nativeError(JSON.stringify({category: 'pending', message: 'Awaiting payment.'}), 'Purchase failed.'), {
        category: 'pending',
        message: 'Awaiting payment.',
    });
});

test('uses the provider management URL before platform fallbacks', () => {
    assert.equal(managementUrl('ios', 'https://apps.apple.com/account/subscriptions'), 'https://apps.apple.com/account/subscriptions');
    assert.equal(managementUrl('ios'), 'https://apps.apple.com/account/subscriptions');
    assert.equal(managementUrl('android'), 'https://play.google.com/store/account/subscriptions');
    assert.equal(managementUrl('unsupported'), null);
});

test('reports an ordinary browser as unsupported', async () => {
    assert.equal(await subscriptionPlatform(), 'unsupported');
});

test('uses the native document platform without fetching full device information', async (context) => {
    const {System} = await import('#nativephp');
    const ios = context.mock.method(System, 'isIos', async () => { throw new Error('Unexpected bridge call'); });
    const android = context.mock.method(System, 'isAndroid', async () => { throw new Error('Unexpected bridge call'); });
    const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
    try {
        for (const nativePlatform of ['android', 'ios']) {
            Object.defineProperty(globalThis, 'document', {configurable: true, value: {documentElement: {dataset: {nativePlatform}}}});
            assert.equal(await subscriptionPlatform(), nativePlatform);
        }
        assert.equal(ios.mock.callCount(), 0);
        assert.equal(android.mock.callCount(), 0);
    } finally {
        if (original) Object.defineProperty(globalThis, 'document', original);
        else Reflect.deleteProperty(globalThis, 'document');
    }
});

test('selects the store from the running native platform, never the asset build mode', async (context) => {
    const {System} = await import('#nativephp');
    const isIos = context.mock.method(System, 'isIos', async () => false);
    context.mock.method(System, 'isAndroid', async () => true);

    assert.equal(await subscriptionPlatform(), 'android');
    isIos.mock.mockImplementation(async () => true);
    assert.equal(await subscriptionPlatform(), 'ios');

    const source = readFileSync(new URL('../resources/js/subscriptions.ts', import.meta.url), 'utf8');
    const platformDetection = source.split('export async function subscriptionPlatform()')[1]
        .split('export async function configureSubscriptions(')[0];
    assert.doesNotMatch(platformDetection, /MODE/);
});

test('uses a resolved native platform even when store setup cannot start', async () => {
    assert.deepEqual(await configureSubscriptions(null, 'android'), {
        configured: false,
        platform: 'android',
        reason: 'missing_account',
    });
});

test('waits for the matching RevenueCat account switch completion event', async () => {
    const nativeEvents = subscriptionEventHarness();
    const appUserId = 'b00f09bc-1dc3-4aea-a3d8-c8e60acb2773';
    let completed = false;
    const configuration = completeSubscriptionConfiguration(
        appUserId,
        async () => {
            assert.equal(nativeEvents.listenerCount(), 2);

            return {started: true, switching_account: true};
        },
        nativeEvents,
    ).then(() => {
        completed = true;
    });

    await Promise.resolve();
    await Promise.resolve();
    assert.equal(completed, false);

    nativeEvents.emit(subscriptionEvents.configurationCompleted, {app_user_id: 'e7123f23-fd65-41df-8141-d0ce315ec267'});
    await Promise.resolve();
    assert.equal(completed, false);

    nativeEvents.emit(subscriptionEvents.configurationCompleted, {app_user_id: appUserId});
    await configuration;
    assert.equal(completed, true);
    assert.equal(nativeEvents.listenerCount(), 0);
});

test('keeps first-time and same-account RevenueCat configuration synchronous', async () => {
    const nativeEvents = subscriptionEventHarness();

    await completeSubscriptionConfiguration(
        'b00f09bc-1dc3-4aea-a3d8-c8e60acb2773',
        async () => ({configured: true, switching_account: false}),
        nativeEvents,
    );

    assert.equal(nativeEvents.listenerCount(), 0);
});

test('rejects and cleans up when the matching RevenueCat account switch fails', async () => {
    const nativeEvents = subscriptionEventHarness();
    const appUserId = 'b00f09bc-1dc3-4aea-a3d8-c8e60acb2773';
    let configurationStarted!: () => void;
    const started = new Promise<void>((resolve) => {
        configurationStarted = resolve;
    });
    const configuration = completeSubscriptionConfiguration(
        appUserId,
        async () => {
            configurationStarted();

            return {started: true, switching_account: true};
        },
        nativeEvents,
    );

    await started;
    nativeEvents.emit(subscriptionEvents.configurationFailed, {
        app_user_id: appUserId,
        category: 'identity',
        message: 'RevenueCat rejected the account switch.',
    });

    await assert.rejects(configuration, /RevenueCat rejected the account switch\./);
    assert.equal(nativeEvents.listenerCount(), 0);
});

test('serializes RevenueCat account switches so the latest invocation finishes last', async () => {
    const nativeEvents = subscriptionEventHarness();
    const firstAppUserId = 'b00f09bc-1dc3-4aea-a3d8-c8e60acb2773';
    const secondAppUserId = 'e7123f23-fd65-41df-8141-d0ce315ec267';
    const started: string[] = [];
    let firstStarted!: () => void;
    let secondStarted!: () => void;
    const waitForFirst = new Promise<void>((resolve) => {
        firstStarted = resolve;
    });
    const waitForSecond = new Promise<void>((resolve) => {
        secondStarted = resolve;
    });
    const first = completeSubscriptionConfiguration(
        firstAppUserId,
        async () => {
            started.push(firstAppUserId);
            firstStarted();

            return {started: true, switching_account: true};
        },
        nativeEvents,
    );
    const second = completeSubscriptionConfiguration(
        secondAppUserId,
        async () => {
            started.push(secondAppUserId);
            secondStarted();

            return {started: true, switching_account: true};
        },
        nativeEvents,
    );

    await waitForFirst;
    assert.deepEqual(started, [firstAppUserId]);

    nativeEvents.emit(subscriptionEvents.configurationCompleted, {app_user_id: firstAppUserId});
    await first;
    await waitForSecond;
    assert.deepEqual(started, [firstAppUserId, secondAppUserId]);

    nativeEvents.emit(subscriptionEvents.configurationCompleted, {app_user_id: secondAppUserId});
    await second;
    assert.equal(nativeEvents.listenerCount(), 0);
});

test('times out and cleans up when RevenueCat sends no account switch event', async () => {
    const nativeEvents = subscriptionEventHarness();
    let configurationStarted!: () => void;
    const started = new Promise<void>((resolve) => {
        configurationStarted = resolve;
    });
    const configuration = completeSubscriptionConfiguration(
        'b00f09bc-1dc3-4aea-a3d8-c8e60acb2773',
        async () => {
            configurationStarted();

            return {started: true, switching_account: true};
        },
        nativeEvents,
        1,
    );
    const timedOut = assert.rejects(configuration, /timed out while switching accounts/);

    await started;
    await timedOut;
    assert.equal(nativeEvents.listenerCount(), 0);
});

test('removes every registered native listener', () => {
    const source = readFileSync(new URL('../resources/js/subscriptions.ts', import.meta.url), 'utf8');

    assert.match(source, /return \(\) => listeners\.forEach\(\(\{event, listener\}\) => Off\(event, listener\)\)/);
});

test('keeps unlock server-authoritative and renders the required store controls', () => {
    const page = readFileSync(new URL('../resources/js/Pages/Settings/Subscription.vue', import.meta.url), 'utf8');
    const add = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');

    assert.match(page, /axios\.post\('\/subscription\/refresh'\)/);
    assert.match(page, /isSubscriptionActive\(account\.value\?\.subscription\)/);
    assert.match(page, /platformResolved && platform === 'unsupported'/);
    assert.match(page, /<SettingsPageHeader><BuffPlus \/><\/SettingsPageHeader>/);
    assert.match(page, /AI meal analysis and follow-ups/);
    assert.match(page, /No ads/);
    assert.doesNotMatch(page, /Buff\+ inactive/);
    assert.match(page, /Restore purchases/);
    assert.match(page, /Manage subscription/);
    assert.match(page, /https:\/\/usebuff\.app\/privacy\//);
    assert.match(page, /https:\/\/usebuff\.app\/terms\//);
    assert.match(page, /https:\/\/usebuff\.app\/support\//);
    assert.match(add, /subscription_required/);
    assert.match(add, /View Buff\+/);
});

test('shows plan pricing and renewal terms only before subscribing, with store actions still available', async () => {
    const source = readFileSync(new URL('../resources/js/Pages/Settings/Subscription.vue', import.meta.url), 'utf8');
    const template = parse(source).descriptor.template!.content;
    const annual = {
        kind: 'annual', packageIdentifier: 'annual', productIdentifier: 'annual-product',
        localizedPrice: '£24.99', localizedPeriod: '1 year',
        introductoryOffer: {isFreeTrial: true, localizedPeriod: '1 week'},
    };

    for (const active of [false, true]) {
        const html = await renderToString(createSSRApp({
            template,
            components: {
                Head: {template: '<span />'},
                SettingsPageHeader: {template: '<h1><slot /></h1>'},
                BuffPlus: {
                    props: {text: {default: 'Buff+'}},
                    template: parse(readFileSync(new URL('../resources/js/Components/BuffPlus.vue', import.meta.url), 'utf8')).descriptor.template!.content,
                },
                Button: {template: '<button><slot /></button>'},
                Check: {template: '<svg />'},
                ExternalLink: {template: '<svg />'},
                Link: {template: '<a><slot /></a>'},
            },
            setup: () => ({
                active, account: {subscription: {product_id: 'annual-product'}}, packages: [annual],
                platform: 'ios', platformResolved: true, expiryLabel: null, busy: null,
                refreshing: false, statusMessage: '', errorMessage: '',
                manageUrl: 'https://apps.apple.com/account/subscriptions', subscriptionPackageButtonLabel,
                purchase() {}, restorePurchases() {}, openManagement() {}, refreshServer() {},
            }),
        }));

        assert.match(html, /Manage subscription/);
        assert.match(html, /Restore purchases/);
        if (active) {
            assert.match(html, /Buff Plus/);
            assert.match(html, / active/);
            assert.doesNotMatch(html, /Choose annual|Auto-renews|Subscribe in the mobile app/);
        } else {
            assert.match(html, /£24\.99/);
            assert.match(html, /1 week free/);
            assert.match(html, /Auto-renews for 1 year at £24\.99/);
            assert.match(html, /Choose annual/);
        }
    }
});

test('keeps native store setup errors actionable across entitlement refreshes', () => {
    const page = readFileSync(new URL('../resources/js/Pages/Settings/Subscription.vue', import.meta.url), 'utf8');

    assert.match(page, /platform\.value = await subscriptionPlatform\(\);[\s\S]*configureSubscriptions\(account\.value, platform\.value\)/);
    assert.match(page, /const storeErrorMessage = ref\(''\)/);
    assert.match(page, /const refreshErrorMessage = ref\(''\)/);
    assert.match(page, /refreshErrorMessage\.value = ''/);
    assert.doesNotMatch(page, /async function refreshServer[\s\S]*?storeErrorMessage\.value = ''[\s\S]*?async function confirmWithServer/);
    assert.match(page, /Could not set up \$\{storeName\.value\} subscriptions on this device/);
    assert.match(page, /contact Buff Support/);
});

function subscriptionEventHarness() {
    type Listener = (payload: unknown, eventName: string) => void;
    const listeners = new Map<string, Set<Listener>>();

    return {
        On(eventName: string, listener: Listener): void {
            const eventListeners = listeners.get(eventName) ?? new Set<Listener>();

            eventListeners.add(listener);
            listeners.set(eventName, eventListeners);
        },
        Off(eventName: string, listener: Listener): void {
            listeners.get(eventName)?.delete(listener);
        },
        emit(eventName: string, payload: unknown): void {
            listeners.get(eventName)?.forEach((listener) => listener(payload, eventName));
        },
        listenerCount(): number {
            return [...listeners.values()].reduce((count, eventListeners) => count + eventListeners.size, 0);
        },
    };
}
