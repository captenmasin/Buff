<script setup lang="ts">
import CloseButton from '../Components/CloseButton.vue';
import axios from 'axios';
import {PhDownloadSimple as Download} from '@phosphor-icons/vue';
import {Head, Link, router, useForm, usePage} from '@inertiajs/vue3';
import {computed, onMounted, ref, watch} from 'vue';
import {useMediaQuery} from '@vueuse/core';
import {PhBell as Bell, PhRobot as Bot, PhCrown as Crown, PhBarbell as Dumbbell, PhHeartbeat as HeartPulse, PhKey as KeyRound, PhSignIn as LogIn, PhSignOut as LogOut, PhPalette as Palette, PhRuler as Ruler, PhShieldCheck as ShieldCheck, PhSlidersHorizontal as SlidersHorizontal, PhTarget as Target, PhTrash as Trash2, PhUser as UserRound} from '@phosphor-icons/vue';
import {adPrivacyOptionsRequired, showAdPrivacyOptions, type AdAudience} from '../ads';
import {storedAppearance, type Appearance} from '../appearance';
import AppSheet from '../Components/AppSheet.vue';
import SettingsPageHeader from '../Components/SettingsPageHeader.vue';
import PasswordInput from '../Components/PasswordInput.vue';
import SettingsGroup from '../Components/SettingsGroup.vue';
import SettingsRow from '../Components/SettingsRow.vue';
import Button from '../Components/ui/button/Button.vue';
import {type HeightUnit, type WeightUnit} from '../bodyUnits';
import {isSubscriptionActive} from '../subscriptions';

type MealType = 'breakfast' | 'lunch' | 'dinner';
type EatBack = 'all' | 'half' | 'none';

type MealReminders = Record<MealType, {
    enabled: boolean;
    time: string;
}>;

const props = defineProps<{
    embedded?: boolean;
    preferences?: {
        weight_unit: WeightUnit;
        height_unit: HeightUnit;
        eat_back: EatBack;
    };
    mealReminders?: MealReminders;
    reminders?: Record<string, {enabled: boolean}>;
    healthConnect?: {
        is_android: boolean;
        status?: string | null;
    };
    appleHealth?: {
        is_ios: boolean;
        status?: string | null;
    };
}>();

interface BuffAccount {
    id: string;
    name: string;
    email: string;
    timezone: string;
    email_verified: boolean;
    subscription?: {
        expires_at?: string | null;
    } | null;
}

const page = usePage<{
    buff: {
        account: BuffAccount | null;
        ad_audience?: AdAudience;
        has_local_account: boolean;
        native_navigation: boolean;
    };
}>();

const logoutForm = useForm({});
const deleteAccountForm = useForm({password: ''});
const deleteAccountOpen = ref(false);
const appearance = ref<Appearance>(storedAppearance());
const adPrivacyChoicesRequired = ref(false);
const adPrivacyChoicesOpening = ref(false);
const offlineFoodsOpening = ref(false);
const offlineFoodsError = ref('');
const wideScreen = useMediaQuery('(min-width: 64rem)');

watch(wideScreen, (wide) => {
    if (wide && !props.embedded) {
        router.visit('/settings/goals', {replace: true});
    }
});

async function openOfflineFoods() {
    if (offlineFoodsOpening.value) return;
    offlineFoodsOpening.value = true;
    offlineFoodsError.value = '';
    try {
        await axios.post('/native/offline-foods/open');
    } catch {
        offlineFoodsError.value = 'Could not open offline barcodes. Try again.';
    } finally {
        offlineFoodsOpening.value = false;
    }
}

const appearanceLabels: Record<Appearance, string> = {
    system: 'System',
    light: 'Light',
    dark: 'Dark',
};
const eatBackLabels: Record<EatBack, string> = {
    all: 'Eat all back',
    half: 'Eat half back',
    none: "Don't eat back",
};
const passwordResetUrl = computed(() => {
    const email = page.props.buff.account?.email;

    return email
        ? `/account/forgot-password?${new URLSearchParams({email}).toString()}`
        : '/account/forgot-password';
});
const healthName = computed(() => {
    if (props.appleHealth?.is_ios === true || document.documentElement.dataset.nativePlatform === 'ios') {
        return 'Apple Health';
    }

    if (props.healthConnect?.is_android === true || document.documentElement.dataset.nativePlatform === 'android') {
        return 'Health Connect';
    }

    return null;
});
const unitsDetail = computed(() => {
    if (!props.preferences) return undefined;
    const weight = props.preferences.weight_unit === 'st_lb' ? 'st/lb' : props.preferences.weight_unit;
    const height = props.preferences.height_unit === 'in' ? 'ft/in' : 'cm';

    return `${weight}, ${height}`;
});
const reminderDetail = computed(() => {
    if (!props.reminders && !props.mealReminders) return undefined;
    const enabled = Object.values(props.reminders ?? props.mealReminders ?? {}).filter(reminder => reminder.enabled);

    return enabled.length === 0 ? 'Off' : `${enabled.length} on`;
});
const subscriptionDetail = computed(() => isSubscriptionActive(page.props.buff.account?.subscription) ? 'Active' : 'Inactive');

function openDeleteAccountModal() {
    deleteAccountForm.reset();
    deleteAccountForm.clearErrors();
    deleteAccountOpen.value = true;
}

function closeDeleteAccountModal() {
    if (deleteAccountForm.processing) {
        return;
    }

    deleteAccountForm.reset();
    deleteAccountForm.clearErrors();
    deleteAccountOpen.value = false;
}

function submitDeleteAccount() {
    deleteAccountForm.transform((data) => ({...data, _method: 'delete'})).post('/account', {
        preserveScroll: true,
        onError: () => {
            deleteAccountOpen.value = true;
        },
        onSuccess: () => closeDeleteAccountModal(),
    });
}

async function refreshAdPrivacyChoices() {
    adPrivacyChoicesRequired.value = await adPrivacyOptionsRequired(page.props.buff.ad_audience ?? 'teen');
}

async function openAdPrivacyChoices() {
    if (adPrivacyChoicesOpening.value) {
        return;
    }

    adPrivacyChoicesOpening.value = true;
    await showAdPrivacyOptions();
    await refreshAdPrivacyChoices();
    adPrivacyChoicesOpening.value = false;
}

watch(() => deleteAccountForm.errors.password, (error) => {
    if (error) {
        deleteAccountOpen.value = true;
    }
});

onMounted(() => {
    if (!props.embedded && window.matchMedia('(min-width: 64rem)').matches) {
        router.visit('/settings/goals', {replace: true});
    }
    if (deleteAccountForm.errors.password) {
        deleteAccountOpen.value = true;
    }

    void refreshAdPrivacyChoices();
});
</script>

<template>
    <Head v-if="!embedded" title="Settings"/>

    <section class="mx-auto w-full max-w-xl" :class="embedded ? 'settings-menu' : 'space-y-6 lg:hidden'">
        <h2 v-if="embedded" class="page-title page-title-compact flex min-h-11 items-center">Settings</h2>
        <template v-else>
            <SettingsPageHeader back-href="/" back-label="Back to previous screen">Settings</SettingsPageHeader>
        </template>

        <div class="settings-menu-items space-y-6">
        <SettingsGroup title="Account">
            <template v-if="page.props.buff.account">
                <SettingsRow href="/settings/account" :icon="UserRound" :supporting="page.props.buff.account.email">
                    Edit profile
                </SettingsRow>
                <SettingsRow href="/settings/password" :icon="KeyRound">Change password</SettingsRow>
            </template>
            <template v-else>
                <SettingsRow href="/account/login" :icon="LogIn">Sign in</SettingsRow>
            </template>
            <SettingsRow href="/settings/subscription" :icon="Crown" :detail="subscriptionDetail">Buff+</SettingsRow>
        </SettingsGroup>

        <SettingsGroup title="Health & nutrition">
            <SettingsRow href="/settings/goals" :icon="Target">Goals</SettingsRow>
            <SettingsRow href="/settings/body-profile" :icon="SlidersHorizontal">Body profile</SettingsRow>
            <SettingsRow href="/settings/exercise" :icon="Dumbbell" :detail="preferences ? eatBackLabels[preferences.eat_back] : undefined">Exercise calories</SettingsRow>
        </SettingsGroup>

        <SettingsGroup title="Preferences">
            <SettingsRow href="/settings/appearance" :icon="Palette" :detail="appearanceLabels[appearance]">Appearance</SettingsRow>
            <SettingsRow href="/settings/units" :icon="Ruler" :detail="unitsDetail">Units</SettingsRow>
            <SettingsRow href="/settings/reminders" :icon="Bell" :detail="reminderDetail">Reminders</SettingsRow>
            <SettingsRow v-if="page.props.buff.native_navigation" :icon="Download" :disclose="true" :disabled="offlineFoodsOpening" :supporting="offlineFoodsError" @click="openOfflineFoods">Offline barcodes</SettingsRow>
            <SettingsRow v-else href="/settings/offline-barcodes" :icon="Download">Offline barcodes</SettingsRow>
        </SettingsGroup>

        <SettingsGroup v-if="healthName || page.props.buff.account" title="Apps & devices">
            <SettingsRow v-if="healthName" href="/settings/health" :icon="HeartPulse">{{ healthName }}</SettingsRow>
            <SettingsRow v-if="page.props.buff.account" href="/settings/connected-assistants" :icon="Bot">Connected AI assistants</SettingsRow>
        </SettingsGroup>

        <SettingsGroup v-if="adPrivacyChoicesRequired" title="Privacy">
            <SettingsRow :icon="ShieldCheck" :detail="adPrivacyChoicesOpening ? 'Opening…' : undefined" @click="openAdPrivacyChoices">
                Ad privacy choices
            </SettingsRow>
        </SettingsGroup>

        <SettingsGroup v-if="page.props.buff.account || page.props.buff.has_local_account" class="border-t border-border/60 pt-2">
            <template v-if="page.props.buff.account">
                <SettingsRow href="/account/logout" method="post" :icon="LogOut">Log out</SettingsRow>
                <SettingsRow destructive :icon="Trash2" @click="openDeleteAccountModal">Delete account</SettingsRow>
            </template>
            <SettingsRow
                v-else
                :icon="Trash2"
                @click="logoutForm.post('/account/logout')"
            >
                Remove local account data
            </SettingsRow>
        </SettingsGroup>

        <AppSheet
            :open="deleteAccountOpen"
            labelled-by="delete-account-title"
            title="Delete account"
            description="Permanently delete your Buff account and all synced data."
            @close="closeDeleteAccountModal"
        >
            <div class="flex items-start justify-between gap-3">
                <div>
                    <h2 id="delete-account-title" class="text-xl font-semibold">Delete account</h2>
                    <p class="mt-1 text-sm text-muted-foreground">This permanently deletes your Buff account and all synced data. Enter your password to confirm.</p>
                </div>
                <CloseButton aria-label="Close delete account dialog" :disabled="deleteAccountForm.processing" @click="closeDeleteAccountModal" />
            </div>

            <form class="mt-4 space-y-3" @submit.prevent="submitDeleteAccount" v-form-feedback="deleteAccountForm">
                <p class="text-sm text-muted-foreground">
                    Signed in with Google or Apple, or don't know your password?
                    <Link :href="passwordResetUrl" class="text-link">Set or reset it by email first.</Link>
                </p>
                <p class="rounded-xl bg-muted p-3 text-sm text-muted-foreground">
                    Deleting your Buff account does not cancel an App Store or Google Play subscription.
                    <Link href="/settings/subscription" class="text-link">Manage your subscription first</Link> if you want to cancel it.
                </p>
                <label for="delete-account-password" class="block field-label">Password</label>
                <PasswordInput
                    id="delete-account-password"
                    v-model="deleteAccountForm.password"
                    autocomplete="current-password"
                    placeholder="Current password"
                    required
                    autofocus
                    :disabled="deleteAccountForm.processing"
                name="password" />
                <p v-if="deleteAccountForm.errors.password" class="text-sm text-destructive" role="alert">{{ deleteAccountForm.errors.password }}</p>
                <div data-form-actions class="grid grid-cols-2 gap-2">
                    <Button type="button" variant="surface" :disabled="deleteAccountForm.processing" @click="closeDeleteAccountModal">
                        Cancel
                    </Button>
                    <Button variant="destructive" :loading="deleteAccountForm.processing" loading-label="Deleting account…">
                        Delete account
                    </Button>
                </div>
            </form>
        </AppSheet>
        </div>
    </section>
</template>
