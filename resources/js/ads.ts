import axios from 'axios';
import {backgroundPost} from './backgroundGet.ts';
import type {AdmobApi, Policy} from '../../native-plugins/admob/resources/js/admob.js';
import {subscriptionPlatform, type SubscriptionAccount, type SubscriptionPlatform} from './subscriptions.ts';

export type AdAudience = 'adult' | 'teen';

export interface AdReconciliation {
    account?: SubscriptionAccount | null;
    url: string;
    audience: AdAudience;
    bottomOffset: number | null;
    rightInset?: number;
    viewportWidth?: number;
}

export interface AdCoordinatorDependencies {
    platform?: () => Promise<SubscriptionPlatform>;
    loadBridge?: () => Promise<AdmobApi>;
    refreshSubscription?: () => Promise<unknown>;
    setBannerHeight: (height: number) => void;
    now?: () => number;
    recordEvent?: (data: Record<string, unknown>) => void;
}

const adRoutes = new Set(['/', '/progress', '/workouts', '/weekly']);
let privacyRevision = 0;
let nativeOperationTail = Promise.resolve();

function serializeNativeOperation<T>(operation: () => Promise<T>): Promise<T> {
    const result = nativeOperationTail.catch(() => undefined).then(operation);

    nativeOperationTail = result.then(() => undefined, () => undefined);

    return result;
}

export function isAdRoute(url: string): boolean {
    try {
        const route = new URL(url, 'https://buff.local');
        return !route.searchParams.has('add') && adRoutes.has(route.pathname);
    } catch {
        return false;
    }
}

async function loadAdmob(): Promise<AdmobApi> {
    const {Admob} = await import('../../native-plugins/admob/resources/js/admob.js');

    return Admob;
}

export async function hideAppShellBanner(
    dependencies: Pick<AdCoordinatorDependencies, 'platform' | 'loadBridge'> = {},
): Promise<void> {
    const platform = dependencies.platform ?? subscriptionPlatform;
    const bridgeLoader = dependencies.loadBridge ?? loadAdmob;

    try {
        if (await platform() === 'unsupported') {
            return;
        }

        await serializeNativeOperation(async () => {
            await (await bridgeLoader()).banner('app_shell').hide();
        });
    } catch {
        // Auth screens remain usable if the native bridge is unavailable.
    }
}

async function refreshSubscription(): Promise<unknown> {
    const response = await backgroundPost('/subscription/refresh');

    return response.data;
}

function accountId(account?: SubscriptionAccount | null): string | null {
    const id = account?.id ?? account?.revenuecat_app_user_id;

    return id === undefined || id === null || id === '' ? null : String(id);
}

function isExplicitlyNonEntitled(result: unknown): boolean {
    if (result === null || typeof result !== 'object') {
        return false;
    }

    const data = (result as {data?: unknown}).data;

    return data !== null
        && typeof data === 'object'
        && (data as {subscription?: {entitled?: unknown}}).subscription?.entitled === false;
}

async function prepareAdmob(
    bridge: AdmobApi,
    nativePlatform: Exclude<SubscriptionPlatform, 'unsupported'>,
    audience: AdAudience,
    isCurrent: () => boolean = () => true,
): Promise<Policy | null> {
    const underAge = audience !== 'adult';
    let policy: Policy = {
        underAgeOfConsent: underAge,
        nonPersonalized: underAge,
        maxContentRating: 'T',
    };

    if (!(await bridge.configurePolicy(policy)).ok) {
        return null;
    }

    let consent = await bridge.ump.requestInfo();

    if (consent.ok && consent.status === 'required') {
        consent = await bridge.ump.showForm();
    }

    if (
        !isCurrent()
        || !consent.ok
        || consent.canRequestAds !== true
        || (consent.status !== 'obtained' && consent.status !== 'not_required')
    ) {
        return null;
    }

    if (!underAge && nativePlatform === 'ios') {
        let trackingStatus = 'unsupported';

        try {
            trackingStatus = await bridge.att.status();

            if (trackingStatus === 'notDetermined') {
                const tracking = await bridge.att.request();
                trackingStatus = tracking.status ?? 'unsupported';
            }
        } catch {
            trackingStatus = 'unsupported';
        }

        policy = {...policy, nonPersonalized: trackingStatus !== 'authorized'};
    }

    if (!isCurrent() || !(await bridge.configurePolicy(policy)).ok) {
        return null;
    }

    if (!(await bridge.initialize()).ok) {
        return null;
    }

    if (!isCurrent()) {
        return null;
    }
    return policy;
}

export async function showRewardedMealScan(
    audience: AdAudience, creditId: string,
    dependencies: Pick<AdCoordinatorDependencies, 'platform' | 'loadBridge'> = {},
): Promise<boolean> {
    const platform = await (dependencies.platform ?? subscriptionPlatform)();
    if (platform === 'unsupported') return false;

    return serializeNativeOperation(async () => {
        const bridge = await (dependencies.loadBridge ?? loadAdmob)();
        if (!await bridge.enabled() || !await prepareAdmob(bridge, platform, audience)) return false;
        const ad = bridge.rewarded('meal_scan');
        if (!(await ad.load(creditId)).ok) return false;
        const result = await ad.show(creditId);
        return result.ok && result.earned === true;
    });
}

export function createAdCoordinator(dependencies: AdCoordinatorDependencies) {
    const platform = dependencies.platform ?? subscriptionPlatform;
    const bridgeLoader = dependencies.loadBridge ?? loadAdmob;
    const refresh = dependencies.refreshSubscription ?? refreshSubscription;
    let bridge: AdmobApi | null = null;
    let activeAccountId: string | null = null;
    let activeAudience: AdAudience | null = null;
    let generation = 0;
    let inFlight: {key: string; promise: Promise<void>} | null = null;
    let operationTail = Promise.resolve();
    let destroyed = false;
    const now = dependencies.now ?? Date.now;
    let eligibility: {account: string; expires: number} | null = null;
    let consentKey: string | null = null;
    let cachedPolicy: Policy | null = null;
    let loadedBanner: {key: string; height: number; expires: number} | null = null;
    let visibleKey: string | null = null;
    let stopObserving: (() => void) | null = null;
    let placement: string | null = null;
    const placements: Record<string, string> = {'/': 'today', '/workouts': 'workouts', '/progress': 'progress', '/weekly': 'weekly'};

    async function observe(nativePlatform: string): Promise<void> {
        if (stopObserving || !bridge?.observe) return;
        stopObserving = await bridge.observe((event, payload) => {
            const rewarded = payload.format === 'rewarded' && payload.slot === 'meal_scan';
            if (destroyed || !activeAccountId || (!rewarded && (payload.format !== 'banner' || payload.slot !== 'app_shell' || !placement))) return;
            const data = {
                event, placement: rewarded ? 'meal_scan' : placement, platform: nativePlatform, format: payload.format,
                ...(Number.isInteger(payload.errorCode) ? {error_code: payload.errorCode} : {}),
                ...(Number.isSafeInteger(payload.revenue_micros) ? {revenue_micros: payload.revenue_micros} : {}),
                ...(typeof payload.currency === 'string' ? {currency: payload.currency} : {}),
            };
            if (dependencies.recordEvent) dependencies.recordEvent(data);
            else void axios.post('/ad-events', data).catch(() => undefined);
        });
        if (destroyed) stopObserving();
    }

    function invalidate(): void {
        eligibility = null;
        consentKey = null;
        cachedPolicy = null;
        loadedBanner = null;
    }

    async function hide(loadNativeBridge = false): Promise<void> {
        dependencies.setBannerHeight(0);
        visibleKey = null;

        if (loadNativeBridge && !bridge) {
            try {
                if (await platform() !== 'unsupported') {
                    bridge = await bridgeLoader();
                }
            } catch {
                return;
            }
        }

        if (bridge) {
            await bridge.banner('app_shell').hide().catch(() => undefined);
        }
    }

    function isCurrent(expectedGeneration: number, expectedAccountId: string): boolean {
        return generation === expectedGeneration && activeAccountId === expectedAccountId;
    }

    async function showEligibleBanner(
        input: AdReconciliation,
        nativePlatform: Exclude<SubscriptionPlatform, 'unsupported'>,
        expectedGeneration: number,
        expectedAccountId: string,
    ): Promise<void> {
        bridge ??= await bridgeLoader();

        if (!isCurrent(expectedGeneration, expectedAccountId)) {
            await hide();
            return;
        }

        if (!await bridge.enabled()) {
            await hide();
            return;
        }

        await observe(nativePlatform);
        placement = placements[new URL(input.url, 'https://buff.local').pathname] ?? null;
        const nextConsentKey = JSON.stringify([expectedAccountId, input.audience, privacyRevision]);

        if (consentKey !== nextConsentKey) {
            const policy = await prepareAdmob(bridge, nativePlatform, input.audience,
                () => isCurrent(expectedGeneration, expectedAccountId));
            if (!policy) {
                await hide();
                return;
            }
            consentKey = nextConsentKey;
            cachedPolicy = policy;
            loadedBanner = null;
        } else if (!cachedPolicy || !(await bridge.configurePolicy(cachedPolicy)).ok) {
            await hide();
            return;
        }

        const banner = bridge.banner('app_shell');
        const sizeKey = JSON.stringify([nextConsentKey, input.rightInset ?? 0, input.viewportWidth]);

        if (!loadedBanner || loadedBanner.key !== sizeKey || loadedBanner.expires <= now()) {
            await hide();
            const loaded = await banner.load(input.rightInset ?? 0);
            const height = Number(loaded.height);

            if (!loaded.ok || !Number.isFinite(height) || height <= 0 || !isCurrent(expectedGeneration, expectedAccountId)) {
                loadedBanner = null;
                await hide();
                return;
            }

            loadedBanner = {key: sizeKey, height: Math.ceil(height), expires: now() + 55 * 60_000};
        }

        const positionKey = JSON.stringify([sizeKey, input.bottomOffset]);
        dependencies.setBannerHeight(loadedBanner.height);

        if (visibleKey === positionKey) {
            return;
        }

        if (!(await banner.show('bottom', input.bottomOffset, input.rightInset ?? 0)).ok || !isCurrent(expectedGeneration, expectedAccountId)) {
            loadedBanner = null;
            await hide();
        } else {
            visibleKey = positionKey;
        }
    }

    async function run(
        input: AdReconciliation,
        nativePlatform: Exclude<SubscriptionPlatform, 'unsupported'>,
        expectedGeneration: number,
        expectedAccountId: string,
    ): Promise<void> {
        try {
            if (eligibility?.account !== expectedAccountId || eligibility.expires <= now()) {
                const refreshed = await refresh();

                if (!isCurrent(expectedGeneration, expectedAccountId) || !isExplicitlyNonEntitled(refreshed)) {
                    eligibility = null;
                    await hide();
                    return;
                }

                eligibility = {account: expectedAccountId, expires: now() + 60_000};
            }

            await serializeNativeOperation(async () => {
                if (!isCurrent(expectedGeneration, expectedAccountId)) {
                    await hide();
                    return;
                }

                await showEligibleBanner(input, nativePlatform, expectedGeneration, expectedAccountId);
            });
        } catch {
            await hide();
        }
    }

    async function reconcile(input: AdReconciliation): Promise<void> {
        if (destroyed) {
            return;
        }

        const nextAccountId = accountId(input.account);

        if (!nextAccountId || (input.account?.subscription?.entitled === true || input.account?.subscription?.override_enabled === true) || !isAdRoute(input.url)) {
            generation++;
            if (activeAccountId !== nextAccountId || (input.account?.subscription?.entitled === true || input.account?.subscription?.override_enabled === true)) {
                invalidate();
            }
            activeAccountId = nextAccountId;
            inFlight = null;
            await hide(true);
            return;
        }

        const accountChanged = activeAccountId !== nextAccountId || activeAudience !== input.audience;
        const reconciliationKey = JSON.stringify([nextAccountId, input.audience, input.bottomOffset, input.rightInset ?? 0, input.viewportWidth]);

        if (accountChanged) {
            invalidate();
            placement = null;
            generation++;
            activeAccountId = nextAccountId;
            activeAudience = input.audience;
            void hide();
        }

        if (inFlight?.key === reconciliationKey) {
            return inFlight.promise;
        }

        const expectedGeneration = ++generation;
        const previousOperation = operationTail;
        const promise = previousOperation.catch(() => undefined).then(async () => {
            if (isCurrent(expectedGeneration, nextAccountId)) {
                const nativePlatform = await platform();

                if (!isCurrent(expectedGeneration, nextAccountId)) {
                    return;
                }

                if (nativePlatform === 'unsupported') {
                    await hide();
                    return;
                }

                await run(input, nativePlatform, expectedGeneration, nextAccountId);
            }
        });
        operationTail = promise;
        inFlight = {key: reconciliationKey, promise};

        try {
            await promise;
        } finally {
            if (inFlight?.promise === promise) {
                inFlight = null;
            }
        }
    }

    async function beforeNavigation(url: string): Promise<void> {
        if (!destroyed && !isAdRoute(url)) {
            generation++;
            inFlight = null;
            await hide(true);
        }
    }

    async function destroy(): Promise<void> {
        destroyed = true;
        stopObserving?.();
        generation++;
        activeAccountId = null;
        inFlight = null;
        await hide();
    }

    return {reconcile, beforeNavigation, destroy, invalidate};
}

export async function adPrivacyOptionsRequired(
    audience: AdAudience,
    dependencies: Pick<AdCoordinatorDependencies, 'platform' | 'loadBridge'> = {},
): Promise<boolean> {
    const platform = dependencies.platform ?? subscriptionPlatform;
    const bridgeLoader = dependencies.loadBridge ?? loadAdmob;

    try {
        if (await platform() === 'unsupported') {
            return false;
        }

        return await serializeNativeOperation(async () => {
            const bridge = await bridgeLoader();

            if (!await bridge.enabled()) {
                return false;
            }

            const underAge = audience !== 'adult';
            const configured = await bridge.configurePolicy({
                underAgeOfConsent: underAge,
                nonPersonalized: underAge,
                maxContentRating: 'T',
            });

            if (!configured.ok) {
                return false;
            }

            const consent = await bridge.ump.requestInfo();

            return consent.ok && consent.privacyOptionsRequired === true;
        });
    } catch {
        return false;
    }
}

export async function showAdPrivacyOptions(
    dependencies: Pick<AdCoordinatorDependencies, 'platform' | 'loadBridge'> = {},
): Promise<boolean> {
    const platform = dependencies.platform ?? subscriptionPlatform;
    const bridgeLoader = dependencies.loadBridge ?? loadAdmob;

    try {
        if (await platform() === 'unsupported') {
            return false;
        }

        return await serializeNativeOperation(async () => {
            const bridge = await bridgeLoader();

            if (!await bridge.enabled()) {
                return false;
            }

            privacyRevision++;
            return (await bridge.ump.showPrivacyOptionsForm()).ok;
        });
    } catch {
        return false;
    }
}
