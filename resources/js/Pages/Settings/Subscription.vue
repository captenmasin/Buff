<script setup lang="ts">
import BuffPlus from '../../Components/BuffPlus.vue';
import {Head, Link, usePage} from '@inertiajs/vue3';
import axios from 'axios';
import {computed, onMounted, onUnmounted, ref} from 'vue';
import {PhCheck as Check, PhArrowSquareOut as ExternalLink} from '@phosphor-icons/vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Button from '../../Components/ui/button/Button.vue';
import {
    configureSubscriptions,
    isSubscriptionActive,
    listenForSubscriptionEvents,
    managementUrl,
    nativeError,
    normalizeOffering,
    subscriptionPackageButtonLabel,
    subscriptionNative,
    subscriptionPlatform,
    type SubscriptionAccount,
    type SubscriptionPackage,
    type SubscriptionPlatform,
} from '../../subscriptions';

interface BuffAccount extends SubscriptionAccount {
    name?: string;
    email?: string;
}

const page = usePage<{buff: {account: BuffAccount | null}}>();
const account = ref<BuffAccount | null>(page.props.buff.account);
const platform = ref<SubscriptionPlatform>('unsupported');
const platformResolved = ref(false);
const packages = ref<SubscriptionPackage[]>([]);
const busy = ref<string | null>(null);
const refreshing = ref(false);
const statusMessage = ref('');
const storeErrorMessage = ref('');
const refreshErrorMessage = ref('');
let removeNativeListeners: (() => void) | null = null;

const active = computed(() => isSubscriptionActive(account.value?.subscription));
const manageUrl = computed(() => managementUrl(platform.value, account.value?.subscription?.management_url));
const storeName = computed(() => platform.value === 'ios' ? 'App Store' : platform.value === 'android' ? 'Google Play' : 'mobile store');
const errorMessage = computed(() => [storeErrorMessage.value, refreshErrorMessage.value].filter(Boolean).join(' '));
const expiryLabel = computed(() => {
    const expiresAt = account.value?.subscription?.expires_at;

    if (!expiresAt || !Number.isFinite(Date.parse(expiresAt))) {
        return null;
    }

    return new Intl.DateTimeFormat(undefined, {dateStyle: 'medium'}).format(new Date(expiresAt));
});

async function refreshServer(silent = false): Promise<boolean | null> {
    refreshing.value = true;

    if (!silent) {
        refreshErrorMessage.value = '';
    }

    try {
        const response = await axios.post('/subscription/refresh');
        const refreshed = response.data?.data;

        if (refreshed && typeof refreshed === 'object') {
            account.value = refreshed;
        }

        return isSubscriptionActive(account.value?.subscription);
    } catch (error) {
        if (!silent) {
            refreshErrorMessage.value = axios.isAxiosError(error)
                ? error.response?.data?.message || 'Subscription status could not be refreshed.'
                : 'Subscription status could not be refreshed.';
        }

        return null;
    } finally {
        refreshing.value = false;
    }
}

async function confirmWithServer(action: 'purchase' | 'restore'): Promise<void> {
    busy.value = 'refresh';
    const entitled = await refreshServer();
    busy.value = null;

    if (entitled === true) {
        statusMessage.value = action === 'purchase' ? 'Buff+ is active.' : 'Purchases restored. Buff+ is active.';
    } else if (entitled === false) {
        statusMessage.value = action === 'restore'
            ? 'No active Buff+ subscription was found for this store account.'
            : 'Your purchase is still being confirmed. Refresh again in a moment.';
    }
}

async function startNativeSubscriptions(): Promise<void> {
    try {
        platform.value = await subscriptionPlatform();
        const configuration = await configureSubscriptions(account.value, platform.value);
        platformResolved.value = true;

        if (!configuration.configured) {
            if (configuration.reason === 'missing_key') {
                storeErrorMessage.value = `This build cannot connect to ${storeName.value} subscriptions. Update Buff or contact Buff Support.`;
            } else if (configuration.reason === 'missing_account') {
                storeErrorMessage.value = `Buff could not link ${storeName.value} purchases to this account. Sign out and back in, then contact Buff Support if it continues.`;
            }

            return;
        }

        removeNativeListeners = await listenForSubscriptionEvents({
            offeringLoaded: (payload) => {
                packages.value = normalizeOffering(payload);
                storeErrorMessage.value = '';
                busy.value = null;
            },
            offeringFailed: (payload) => {
                const error = nativeError(payload, `${storeName.value} subscription options are temporarily unavailable.`).message;

                storeErrorMessage.value = `${error} Check your connection, then leave and return to this page. If it continues, contact Buff Support.`;
                busy.value = null;
            },
            purchaseCompleted: () => void confirmWithServer('purchase'),
            purchaseCancelled: () => {
                busy.value = null;
                statusMessage.value = 'Purchase cancelled.';
            },
            purchasePending: () => {
                busy.value = null;
                statusMessage.value = 'Payment is pending. Buff+ will unlock after the store confirms it.';
            },
            purchaseFailed: (payload) => {
                storeErrorMessage.value = nativeError(payload, 'The purchase could not be completed.').message;
                busy.value = null;
            },
            restoreCompleted: () => void confirmWithServer('restore'),
            restoreFailed: (payload) => {
                storeErrorMessage.value = nativeError(payload, 'Purchases could not be restored.').message;
                busy.value = null;
            },
        });
        busy.value = 'offering';
        await subscriptionNative.loadOffering();
    } catch {
        platformResolved.value = true;
        busy.value = null;
        storeErrorMessage.value = `Could not set up ${storeName.value} subscriptions on this device. Check your connection, then leave and return to this page. If it continues, contact Buff Support.`;
    }
}

async function purchase(subscriptionPackage: SubscriptionPackage): Promise<void> {
    if (busy.value) {
        return;
    }

    busy.value = subscriptionPackage.packageIdentifier;
    storeErrorMessage.value = '';
    statusMessage.value = '';

    try {
        await axios.post('/subscription/checkout-started', {kind: subscriptionPackage.kind}).catch(() => {});
        await subscriptionNative.purchase(subscriptionPackage.packageIdentifier);
    } catch {
        busy.value = null;
        storeErrorMessage.value = 'The purchase could not be started.';
    }
}

async function restorePurchases(): Promise<void> {
    if (busy.value) {
        return;
    }

    busy.value = 'restore';
    storeErrorMessage.value = '';
    statusMessage.value = '';

    try {
        await subscriptionNative.restore();
    } catch {
        busy.value = null;
        storeErrorMessage.value = 'Restore could not be started.';
    }
}

async function openManagement(): Promise<void> {
    const url = manageUrl.value;

    if (!url) {
        return;
    }

    try {
        const {Browser} = await import('#nativephp');

        if (await Browser.open(url)) {
            return;
        }
    } catch {
        // Fall through to the ordinary browser for web builds.
    }

    window.location.assign(url);
}

onMounted(() => {
    void refreshServer(true);
    void startNativeSubscriptions();
});

onUnmounted(() => removeNativeListeners?.());
</script>

<template>
    <Head title="Buff+" />

    <section class="settings-editor flex flex-1 flex-col gap-6">
        <SettingsPageHeader><BuffPlus /></SettingsPageHeader>

        <div class="flex w-full max-w-xl flex-1 flex-col gap-6">
            <template v-if="!account">
                <div class="space-y-2">
                    <h2 class="text-base font-semibold">Sign in to subscribe</h2>
                    <p class="text-sm text-muted-foreground"><BuffPlus text="Buff+ is linked to your Buff account so purchases can be restored across devices." /></p>
                </div>
                <Button :as="Link" href="/account/login" class="mt-auto">Sign in</Button>
            </template>

            <template v-else>
                <div v-if="active" class="flex items-center gap-3">
                    <span class="grid size-10 shrink-0 place-items-center rounded-full bg-success-soft text-success-soft-foreground">
                        <Check weight="regular" :size="20" aria-hidden="true" />
                    </span>
                    <div class="space-y-1">
                        <p class="text-base font-semibold"><BuffPlus text="Buff+ active" /></p>
                        <p v-if="expiryLabel" class="text-sm text-muted-foreground">Access through {{ expiryLabel }}</p>
                    </div>
                </div>

                <ul class="grid gap-4 text-sm">
                    <li class="flex items-center gap-3"><Check weight="regular" :size="18" class="shrink-0 text-muted-foreground" aria-hidden="true" /> AI meal analysis and follow-ups</li>
                    <li class="flex items-center gap-3"><Check weight="regular" :size="18" class="shrink-0 text-muted-foreground" aria-hidden="true" /> No ads</li>
                </ul>

                <div v-if="!active && packages.length" class="grid gap-4">
                    <article v-for="subscriptionPackage in packages" :key="subscriptionPackage.packageIdentifier" class="grid gap-4 rounded-2xl bg-muted/50 p-4">
                        <header class="flex items-start justify-between gap-4">
                            <h2 class="pt-1 text-base font-semibold capitalize">{{ subscriptionPackage.kind }}</h2>
                            <p class="text-right">
                                <span class="block text-2xl font-semibold tracking-tight">{{ subscriptionPackage.localizedPrice }}</span>
                                <span class="text-xs text-muted-foreground">per {{ subscriptionPackage.localizedPeriod }}</span>
                            </p>
                        </header>
                        <div class="space-y-2">
                            <p v-if="subscriptionPackage.kind === 'annual' && subscriptionPackage.introductoryOffer?.isFreeTrial" class="text-sm font-medium">
                                Eligible customers get {{ subscriptionPackage.introductoryOffer.localizedPeriod }} free, then {{ subscriptionPackage.localizedPrice }} per {{ subscriptionPackage.localizedPeriod }}.
                            </p>
                            <p class="text-xs leading-relaxed text-muted-foreground">
                                Auto-renews for {{ subscriptionPackage.localizedPeriod }} at {{ subscriptionPackage.localizedPrice }} unless cancelled. Payment is charged to your {{ platform === 'ios' ? 'Apple' : 'Google Play' }} account. Cancel in your store subscription settings before renewal.
                            </p>
                        </div>
                        <Button
                            class="w-full"
                            :loading="busy === subscriptionPackage.packageIdentifier"
                            loading-label="Opening store…"
                            :disabled="busy !== null || active"
                            @click="purchase(subscriptionPackage)"
                        >
                            {{ subscriptionPackageButtonLabel(subscriptionPackage, active, account?.subscription?.product_id) }}
                        </Button>
                    </article>
                </div>

                <div v-else-if="!active && platformResolved && platform === 'unsupported'" class="space-y-2 border-t border-border/60 pt-6">
                    <h2 class="text-base font-semibold">Subscribe in the mobile app</h2>
                    <p class="text-sm text-muted-foreground">Purchases and restore are available in Buff for iOS and Android.</p>
                </div>
                <p v-else-if="!active && busy === 'offering'" class="text-sm text-muted-foreground" role="status">Loading plans…</p>

                <div class="mt-auto space-y-4 pt-8">
                    <p v-if="statusMessage" class="text-sm" role="status" aria-live="polite"><BuffPlus :text="statusMessage" /></p>
                    <p v-if="errorMessage" class="rounded-xl bg-danger-soft p-3 text-sm text-danger-soft-foreground" role="alert" aria-live="assertive"><BuffPlus :text="errorMessage" /></p>

                    <p v-if="!active" class="text-xs leading-relaxed text-muted-foreground">
                        By subscribing you agree to the <a href="https://usebuff.app/terms/" target="_blank" rel="noopener noreferrer" class="text-link">Terms / EULA</a> and acknowledge the <a href="https://usebuff.app/privacy/" target="_blank" rel="noopener noreferrer" class="text-link">Privacy Policy</a>.
                    </p>
                    <nav aria-label="Subscription links" class="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                        <a v-if="active" href="https://usebuff.app/terms/" target="_blank" rel="noopener noreferrer" class="text-link">Terms / EULA</a>
                        <a v-if="active" href="https://usebuff.app/privacy/" target="_blank" rel="noopener noreferrer" class="text-link">Privacy Policy</a>
                        <a href="https://usebuff.app/support/" target="_blank" rel="noopener noreferrer" class="text-link">Buff Support</a>
                    </nav>

                    <div class="grid gap-3">
                        <Button v-if="manageUrl" :variant="active ? 'default' : 'surface'" @click="openManagement">
                            Manage subscription
                            <ExternalLink weight="regular" :size="17" aria-hidden="true" />
                        </Button>
                        <Button v-if="platformResolved && platform !== 'unsupported'" variant="surface" :disabled="busy !== null" :loading="busy === 'restore'" loading-label="Restoring…" @click="restorePurchases">
                            Restore purchases
                        </Button>
                        <Button variant="ghost" :disabled="refreshing" :loading="refreshing" loading-label="Checking status…" @click="refreshServer()">Refresh status</Button>
                    </div>
                </div>
            </template>
        </div>
    </section>
</template>
