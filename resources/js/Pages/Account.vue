<script setup lang="ts">
import { Head, Link, router, useForm, usePage } from '@inertiajs/vue3';
import {PhArrowRight as ArrowRight} from '@phosphor-icons/vue';
import { Browser } from '#nativephp';
import axios from 'axios';
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import Card from '../Components/Card.vue';
import BuffLogo from '../Components/BuffLogo.vue';
import ConfirmSheet from '../Components/ConfirmSheet.vue';
import OfflineStatus from '../Components/OfflineStatus.vue';
import PasswordInput from '../Components/PasswordInput.vue';
import SocialLoginButtons from '../Components/SocialLoginButtons.vue';
import SettingsPageHeader from '../Components/SettingsPageHeader.vue';
import AppShell from '../Layouts/AppShell.vue';
import Button from '../Components/ui/button/Button.vue';
import Input from '../Components/ui/input/Input.vue';
import { hideAppShellBanner } from '../ads';
import { avatarColorClass, avatarInitials } from '../avatar';
import { publicAssetUrl } from '../publicAssetUrl';

type SocialProvider = 'google' | 'apple';
type RegisterStep = 'name' | 'method' | 'email' | 'password';
const registrationNameKey = 'buff:registration-name';

function rememberedRegistrationName(): string {
    return typeof window === 'undefined' ? '' : (window.localStorage.getItem(registrationNameKey) ?? '');
}

defineOptions({
    layout: (props: {screen: string; buff?: {account?: {email?: string} | null}}) =>
        props.screen === 'forgot' && props.buff?.account?.email ? AppShell : null,
});

const props = withDefaults(defineProps<{
    screen: 'login' | 'register' | 'forgot' | 'reset' | 'verify';
    email?: string | null;
    token?: string;
    appleLoginAvailable: boolean;
    socialLoginUrl: string;
}>(), {
    email: '',
    token: '',
});

const page = usePage<{
    flash?: { message?: string };
    buff?: {
        account?: { name?: string; email?: string } | null;
        can_resume?: boolean;
        has_local_account?: boolean;
    };
}>();
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const localAccountEmail = computed(() => {
    const email = page.props.buff?.account?.email;

    return typeof email === 'string' && email !== '' ? email : null;
});
const hasLocalAccount = computed(() => page.props.buff?.has_local_account === true);
const hasDeviceData = computed(() => hasLocalAccount.value || localAccountEmail.value !== null);
const localAccountName = computed(() => page.props.buff?.account?.name || localAccountEmail.value || 'your account');
const localAccountInitials = computed(() => avatarInitials(localAccountName.value));
const localAccountColor = computed(() => avatarColorClass(localAccountName.value));
const canResume = computed(() => page.props.buff?.can_resume === true);
const loginForm = useForm({ email: localAccountEmail.value ?? '', password: '', timezone });
const resumeForm = useForm({ account: '', email: '' });
const showLoginOptions = ref(localAccountEmail.value === null);
const showEmailLogin = ref(false);
const loginMethods = ref<HTMLDivElement | null>(null);
const emailLoginForm = ref<HTMLFormElement | null>(null);
const switchConfirmOpen = ref(false);
const clearDataConfirmOpen = ref(false);
const socialSwitchProcessing = ref(false);
const switchError = ref('');
const clearDataError = ref('');
const pendingSocialProvider = ref<SocialProvider | null>(null);
const registerForm = useForm({ name: rememberedRegistrationName(), email: '', password: '', password_confirmation: '', timezone });
const registerStep = ref<RegisterStep>('name');
const accountPanel = ref<HTMLDivElement | null>(null);
const forgotForm = useForm({ email: props.email || '' });
const resetForm = useForm({
    email: props.email || '',
    token: props.token,
    password: '',
    password_confirmation: '',
});
const resendForm = useForm({});
const logoutForm = useForm({});
const clearDataForm = useForm({});
let verificationTimer: number | null = null;

const title = computed(() => ({
    login: 'Sign in',
    register: 'Create account',
    forgot: 'Reset password',
    reset: 'Choose a new password',
    verify: 'Check your email',
}[props.screen]));
const registerSteps: RegisterStep[] = ['name', 'method', 'email', 'password'];
const compactAccountHeader = computed(() => props.screen === 'register' ? registerStep.value !== 'method' : showEmailLogin.value);
const accountHeading = computed(() => props.screen === 'register' ? {
    name: 'Create account',
    method: 'Sign-up method',
    email: 'Enter your email',
    password: 'Create a password',
}[registerStep.value] : title.value);
const registrationProgress = computed(() => ((registerSteps.indexOf(registerStep.value) + 1) / registerSteps.length) * 100);
const registrationNextLabel = computed(() => registerStep.value === 'password' ? 'Create account' : 'Next');
const registrationNextDisabled = computed(() => {
    if (registerStep.value === 'name') {
        return registerForm.name.trim() === '';
    }

    if (registerStep.value === 'email') {
        return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registerForm.email.trim());
    }

    return registerStep.value === 'password' && registerForm.password.length < 8;
});

async function checkVerification() {
    if (props.screen !== 'verify' || document.visibilityState !== 'visible') {
        return;
    }

    try {
        const { data } = await axios.get('/account/verification-status');

        if (data.verified) {
            router.visit('/');
        }
    } catch {
        // The next visible poll retries; account errors remain on the PHP side.
    }
}

function handleVisibilityChange() {
    if (document.visibilityState === 'visible') {
        checkVerification();
    }
}

onMounted(() => {
    void hideAppShellBanner();

    if (!hasDeviceData.value) {
        for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
            const key = window.localStorage.key(index);

            if (key?.startsWith('buff:onboarding-draft:')) {
                window.localStorage.removeItem(key);
            }
        }
    }

    if (props.screen === 'verify') {
        checkVerification();
        verificationTimer = window.setInterval(checkVerification, 5000);
        document.addEventListener('visibilitychange', handleVisibilityChange);
    }
});

onBeforeUnmount(() => {
    if (verificationTimer !== null) {
        window.clearInterval(verificationTimer);
    }

    document.removeEventListener('visibilitychange', handleVisibilityChange);
});

function isSwitchingAccounts(): boolean {
    return localAccountEmail.value !== null
        && loginForm.email.trim().toLowerCase() !== localAccountEmail.value.toLowerCase();
}

function submitLogin() {
    if (isSwitchingAccounts()) {
        pendingSocialProvider.value = null;
        switchConfirmOpen.value = true;

        return;
    }

    loginForm.post('/account/login', {
        onError: async () => {
            await nextTick();
            emailLoginForm.value?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
        },
    });
}

async function openEmailLogin() {
    showEmailLogin.value = true;
    await nextTick();
    emailLoginForm.value?.querySelector<HTMLInputElement>('#login-email')?.focus();
}

async function openLoginMethods() {
    showEmailLogin.value = false;
    await nextTick();
    loginMethods.value?.querySelector<HTMLButtonElement>('#show-email-login')?.focus();
}

function continueWithLocalAccount() {
    if (canResume.value) {
        resumeForm.post('/account/resume');

        return;
    }

    showLoginOptions.value = true;
    void openEmailLogin();
}

function useDifferentAccount() {
    loginForm.email = '';
    loginForm.password = '';
    loginForm.clearErrors();
    showLoginOptions.value = true;
    void openLoginMethods();
}

function cancelSwitch() {
    if (loginForm.processing || socialSwitchProcessing.value) {
        return;
    }

    pendingSocialProvider.value = null;
    switchError.value = '';
    switchConfirmOpen.value = false;
}

async function confirmSwitch() {
    const provider = pendingSocialProvider.value;
    switchError.value = '';

    if (provider !== null) {
        socialSwitchProcessing.value = true;

        try {
            await launchSocialSignIn(provider);
            pendingSocialProvider.value = null;
            switchConfirmOpen.value = false;
        } catch {
            switchError.value = 'Couldn’t switch accounts. Try again.';
        } finally {
            socialSwitchProcessing.value = false;
        }

        return;
    }

    loginForm.post('/account/login', {
        onSuccess: () => {
            pendingSocialProvider.value = null;
            switchConfirmOpen.value = false;
        },
        onError: () => {
            switchError.value = 'Couldn’t switch accounts. Check your details and try again.';
        },
    });
}

function confirmClearData() {
    clearDataError.value = '';
    clearDataForm.delete('/account/local-data', {
        onSuccess: () => {
            clearDataConfirmOpen.value = false;
        },
        onError: () => {
            clearDataError.value = 'Couldn’t clear this device’s data. Try again.';
        },
    });
}

async function openRegisterStep(step: RegisterStep) {
    registerStep.value = step;
    await nextTick();
    accountPanel.value?.querySelector<HTMLElement>('[data-register-focus]')?.focus();
}

function previousRegisterStep() {
    if (registerStep.value === 'name') {
        router.visit('/account/login');

        return;
    }

    const currentIndex = registerSteps.indexOf(registerStep.value);
    void openRegisterStep(registerSteps[currentIndex - 1]);
}

function submitRegistration() {
    registerForm
        .transform((data) => ({ ...data, password_confirmation: data.password }))
        .post('/account/register', {
            onError: (errors) => openRegisterStep(errors.name ? 'name' : errors.email ? 'email' : 'password'),
        });
}

function nextRegisterStep() {
    if (registerForm.processing) return;
    if (registrationNextDisabled.value) {
        const field = registerStep.value === 'name' ? 'name' : registerStep.value === 'email' ? 'email' : 'password';
        const messages = {name: 'Enter your first name.', email: 'Enter a valid email address.', password: 'Use at least 8 characters for your password.'};
        registerForm.setError(field, messages[field]);
        return;
    }

    registerForm.clearErrors();

    if (registerStep.value === 'name') {
        registerForm.name = registerForm.name.trim();
        void openRegisterStep('method');
    } else if (registerStep.value === 'email') {
        registerForm.email = registerForm.email.trim();
        void openRegisterStep('password');
    } else if (registerStep.value === 'password') {
        submitRegistration();
    }
}

async function launchSocialSignIn(provider: SocialProvider) {
    const query = new URLSearchParams({ device_name: 'Buff mobile', timezone });

    if (props.screen === 'register') {
        window.localStorage.setItem(registrationNameKey, registerForm.name.trim());
        query.set('flow', 'register');
        query.set('preferred_name', registerForm.name.trim());
    }

    const url = `${props.socialLoginUrl}/${provider}/redirect?${query}`;

    try {
        if (await Browser.auth(url)) {
            return;
        }
    } catch {
        // Desktop browsers do not have a NativePHP bridge.
    }

    window.location.assign(url);
}

async function signInWith(provider: SocialProvider) {
    if (hasLocalAccount.value) {
        pendingSocialProvider.value = provider;
        switchConfirmOpen.value = true;

        return;
    }

    await launchSocialSignIn(provider);
}
</script>

<template>
    <div :class="{'flex flex-1 flex-col': screen === 'forgot' && localAccountEmail !== null}">
        <Head :title="title" />
        <OfflineStatus v-if="screen !== 'forgot' || !localAccountEmail" class="fixed right-4 top-[calc(var(--app-inset-top)+0.75rem)] z-40 text-header-foreground" />

        <main
            v-if="screen === 'login' || screen === 'register'"
            class="grid min-h-dvh bg-header text-foreground"
            :class="compactAccountHeader ? 'grid-rows-[clamp(7.5rem,20dvh,10rem)_1fr]' : 'grid-rows-[clamp(9rem,28dvh,15rem)_1fr] sm:grid-rows-[minmax(12rem,38dvh)_1fr]'"
        >
            <div class="relative grid place-items-center px-6 pt-[max(1rem,var(--app-inset-top))] pb-5">
                <div
                    role="img"
                    aria-label="Buff"
                    class="aspect-[1024/468] bg-brand-night dark:bg-brand-acid mask-contain mask-center mask-no-repeat"
                    :class="compactAccountHeader ? 'w-32' : 'w-[clamp(9rem,18vw,15rem)]'"
                    :style="{ maskImage: `url('${publicAssetUrl('/logo.svg')}')` }"
                />
                <div
                    v-if="screen === 'register'"
                    class="absolute bottom-3.5 h-1 w-32 overflow-hidden rounded-full bg-brand-night/20 dark:bg-brand-acid/20"
                    role="progressbar"
                    aria-label="Account setup progress"
                    :aria-valuenow="registrationProgress"
                >
                    <div class="h-full rounded-full bg-brand-night dark:bg-brand-acid" :style="{ width: registrationProgress + '%' }" />
                </div>
            </div>
            <div class="rounded-t-[1.75rem] bg-card px-6 pt-8 pb-[calc(var(--app-inset-bottom)+2rem)] sm:rounded-t-4xl">
                <div ref="accountPanel" class="mx-auto w-full max-w-[22rem]">
                    <h1
                        id="account-title"
                        class="mb-6 text-center leading-none font-semibold tracking-[-0.055em]"
                        :class="screen === 'login' ? 'text-[2.65rem]' : 'text-[clamp(2rem,9vw,2.65rem)]'"
                        :tabindex="screen === 'register' && registerStep === 'method' ? -1 : undefined"
                        :data-register-focus="screen === 'register' && registerStep === 'method' ? '' : undefined"
                    >
                        {{ accountHeading }}
                    </h1>

                    <p v-if="page.props.flash?.message" class="mb-4 rounded-xl bg-secondary px-4 py-3 text-sm" role="status">
                        {{ page.props.flash.message }}
                    </p>

                    <div v-if="screen === 'register'">
                        <div v-if="registerStep === 'method'">
                            <SocialLoginButtons
                                :apple-login-available="appleLoginAvailable"
                                :divided="false"
                                apple-first
                                class="[&_button]:h-[3.125rem] [&_button]:text-base [&_button]:font-semibold"
                                @sign-in="signInWith"
                            />
                            <div class="my-3 flex items-center gap-3 text-xs text-muted-foreground before:flex-1 before:border-t before:border-foreground/15 after:flex-1 after:border-t after:border-foreground/15">or</div>
                            <Button
                                type="button"
                                variant="ghost"
                                class="relative h-[3.125rem] w-full border-foreground/45 px-10 text-base font-semibold"
                                @click="openRegisterStep('email')"
                            >
                                Continue with email
                                <ArrowRight weight="regular" :size="18" aria-hidden="true" class="absolute end-4" />
                            </Button>
                        </div>

                        <form v-else method="post" class="space-y-4" aria-labelledby="account-title" @submit.prevent="nextRegisterStep" v-form-feedback="registerForm">
                            <div v-if="registerStep === 'name'">
                                <label for="register-name" class="text-sm font-semibold">Preferred first name</label>
                                <Input
                                    id="register-name"
                                    v-model="registerForm.name"
                                    name="name"
                                    autocomplete="given-name"
                                    enterkeyhint="next"
                                    maxlength="120"
                                    required
                                    data-register-focus
                                    class="mt-1.5 h-13 rounded-xl border-foreground/45 bg-card px-3 text-base"
                                    :aria-invalid="Boolean(registerForm.errors.name)"
                                    :aria-describedby="registerForm.errors.name ? 'register-name-error' : undefined"
                                    @input="registerForm.clearErrors('name')"
                                />
                                <p v-if="registerForm.errors.name" id="register-name-error" class="mt-1 text-sm text-destructive" role="alert">{{ registerForm.errors.name }}</p>
                            </div>

                            <div v-else-if="registerStep === 'email'">
                                <label for="register-email" class="text-sm font-semibold">Email address</label>
                                <Input
                                    id="register-email"
                                    v-model="registerForm.email"
                                    name="email"
                                    type="email"
                                    autocomplete="username"
                                    autocapitalize="none"
                                    spellcheck="false"
                                    enterkeyhint="next"
                                    maxlength="255"
                                    required
                                    data-register-focus
                                    class="mt-1.5 h-13 rounded-xl border-foreground/45 bg-card px-3 text-base"
                                    :aria-invalid="Boolean(registerForm.errors.email)"
                                    :aria-describedby="registerForm.errors.email ? 'register-email-error' : undefined"
                                    @input="registerForm.clearErrors('email')"
                                />
                                <p v-if="registerForm.errors.email" id="register-email-error" class="mt-1 text-sm text-destructive" role="alert">{{ registerForm.errors.email }}</p>
                            </div>

                            <div v-else>
                                <label for="register-password" class="text-sm font-semibold">Password</label>
                                <PasswordInput
                                    id="register-password"
                                    v-model="registerForm.password"
                                    name="password"
                                    autocomplete="new-password"
                                    enterkeyhint="go"
                                    minlength="8"
                                    required
                                    data-register-focus
                                    class="mt-1.5"
                                    input-class="h-13 rounded-xl border-foreground/45 bg-card px-3 pr-12 text-base"
                                    :aria-invalid="Boolean(registerForm.errors.password)"
                                    :aria-describedby="registerForm.errors.password ? 'register-password-error' : 'register-password-hint'"
                                    @input="registerForm.clearErrors('password')"
                                />
                                <p v-if="registerForm.errors.password" id="register-password-error" class="mt-1 text-sm text-destructive" role="alert">{{ registerForm.errors.password }}</p>
                                <p v-else id="register-password-hint" class="mt-1 text-sm text-muted-foreground">At least 8 characters.</p>
                            </div>

                            <Button
                                type="submit"
                                class="relative h-13 w-full px-10 text-base font-semibold"
                                :loading="registerForm.processing"
                                loading-label="Creating account…"
                            >
                                {{ registrationNextLabel }}
                                <ArrowRight weight="regular" :size="18" aria-hidden="true" class="absolute end-4" />
                            </Button>
                        </form>

                        <div class="mt-2 flex justify-center">
                            <Button
                                type="button"
                                variant="ghost"
                                class="underline underline-offset-4"
                                :disabled="registerForm.processing"
                                @click="previousRegisterStep"
                            >
                                {{ registerStep === 'name' ? 'Back to sign in' : 'Back' }}
                            </Button>
                        </div>
                    </div>

                    <div v-else-if="localAccountEmail && !showLoginOptions" class="space-y-4">
                        <div class="flex items-center gap-3">
                            <div class="grid size-11 flex-none place-items-center rounded-full text-lg font-semibold text-white" :class="localAccountColor">
                                {{ localAccountInitials }}
                            </div>
                            <div class="min-w-0">
                                <p class="font-semibold">{{ localAccountName }}</p>
                                <p class="truncate text-sm text-muted-foreground">{{ localAccountEmail }}</p>
                            </div>
                        </div>
                        <form @submit.prevent="continueWithLocalAccount" v-form-feedback="resumeForm">
                            <Button type="submit" class="h-auto min-h-13 w-full whitespace-normal" :loading="resumeForm.processing" loading-label="Continuing…">Continue as {{ localAccountName }}</Button>
                            <p v-if="resumeForm.errors.account || resumeForm.errors.email" class="text-sm text-destructive" role="alert">
                                {{ resumeForm.errors.account || resumeForm.errors.email }}
                            </p>
                        </form>
                        <Button type="button" variant="surface" class="w-full" @click="useDifferentAccount">Use a different account</Button>
                    </div>
                    <div v-else>
                        <div v-show="!showEmailLogin" ref="loginMethods">
                            <SocialLoginButtons
                                :apple-login-available="appleLoginAvailable"
                                :divided="false"
                                apple-first
                                class="[&_button]:h-[3.125rem] [&_button]:text-base [&_button]:font-semibold"
                                @sign-in="signInWith"
                            />
                            <div class="my-3 flex items-center gap-3 text-xs text-muted-foreground before:flex-1 before:border-t before:border-foreground/15 after:flex-1 after:border-t after:border-foreground/15">or</div>
                            <Button
                                id="show-email-login"
                                type="button"
                                variant="ghost"
                                class="relative h-[3.125rem] w-full border-foreground/45 px-10 text-base font-semibold aria-expanded:bg-transparent"
                                :aria-expanded="showEmailLogin"
                                aria-controls="login-email-form"
                                @click="openEmailLogin"
                            >
                                Sign in with email
                                <ArrowRight weight="regular" :size="18" aria-hidden="true" class="absolute end-4" />
                            </Button>
                        </div>
                        <form v-show="showEmailLogin" id="login-email-form" ref="emailLoginForm" aria-labelledby="account-title" class="space-y-4" @submit.prevent="submitLogin" v-form-feedback="loginForm">
                            <label class="block">
                                <span class="text-sm font-semibold">Email</span>
                                <Input id="login-email" v-model="loginForm.email" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" enterkeyhint="next" required class="mt-1.5 h-13 rounded-xl border-foreground/45 bg-card px-3 text-base" :aria-invalid="Boolean(loginForm.errors.email)" :aria-describedby="loginForm.errors.email ? 'login-email-error' : undefined" @input="loginForm.clearErrors('email')" />
                                <span v-if="loginForm.errors.email" id="login-email-error" class="mt-1 block text-sm text-destructive" role="alert">{{ loginForm.errors.email }}</span>
                            </label>
                            <div>
                                <div class="flex items-center justify-between gap-2">
                                    <label for="login-password" class="text-sm font-semibold">Password</label>
                                    <Link href="/account/forgot-password" class="-my-2 inline-flex min-h-12 items-center text-sm font-medium text-muted-foreground underline underline-offset-4">Forgot password?</Link>
                                </div>
                                <PasswordInput id="login-password" v-model="loginForm.password" name="password" autocomplete="current-password" enterkeyhint="go" required class="mt-1.5" input-class="h-13 rounded-xl border-foreground/45 bg-card px-3 pr-12 text-base" :aria-invalid="Boolean(loginForm.errors.password)" :aria-describedby="loginForm.errors.password ? 'login-password-error' : undefined" @input="loginForm.clearErrors('password')" />
                                <span v-if="loginForm.errors.password" id="login-password-error" class="mt-1 block text-sm text-destructive" role="alert">{{ loginForm.errors.password }}</span>
                            </div>
                            <Button type="submit" class="relative h-13 w-full px-10 text-base font-semibold" :loading="loginForm.processing" loading-label="Signing in…">
                                Sign in
                                <ArrowRight weight="regular" :size="18" aria-hidden="true" class="absolute end-4" />
                            </Button>
                        </form>
                        <div class="mt-2 flex flex-col items-center">
                            <Button v-if="showEmailLogin" type="button" variant="ghost" class="underline underline-offset-4" :disabled="loginForm.processing" @click="openLoginMethods">Other sign-in options</Button>
                            <Link href="/account/register" class="inline-flex min-h-12 items-center text-sm font-semibold underline underline-offset-4">Create account</Link>
                        </div>
                    </div>
                    <Button
                        v-if="screen === 'login' && hasDeviceData"
                        type="button"
                        variant="ghost"
                        class="mt-2 w-full text-destructive underline underline-offset-4 hover:text-destructive"
                        :disabled="clearDataForm.processing"
                        @click="clearDataError = ''; clearDataConfirmOpen = true"
                    >
                        Clear device data
                    </Button>
                </div>
            </div>
        </main>

        <component :is="localAccountEmail ? 'section' : 'main'" v-else-if="screen === 'forgot'" class="flex flex-1 flex-col" :class="localAccountEmail ? 'settings-editor' : 'min-h-dvh bg-header text-foreground'">
            <header v-if="!localAccountEmail" class="w-full px-4 pt-[calc(var(--app-inset-top)+0.75rem)] pb-3 sm:px-6">
                <div class="mx-auto flex min-h-11 w-full max-w-xl items-center">
                    <BuffLogo :subscription-active="false" on-accent />
                </div>
            </header>
            <section class="flex flex-1 flex-col" :class="localAccountEmail ? '' : 'rounded-t-[2rem] bg-background px-4 pt-5 pb-[calc(var(--app-inset-bottom)+2rem)] sm:px-6'">
                <div class="flex w-full flex-1 flex-col gap-6" :class="{'mx-auto max-w-xl': !localAccountEmail}">
                    <SettingsPageHeader
                        :back-href="localAccountEmail ? '/settings/password' : '/account/login'"
                        :back-label="localAccountEmail ? 'Back to change password' : 'Back to sign in'"
                    >Reset password</SettingsPageHeader>

                    <form class="flex w-full max-w-xl flex-1 flex-col gap-8" @submit.prevent="forgotForm.post('/account/forgot-password')" v-form-feedback="forgotForm">
                        <div class="grid gap-6">
                            <p class="text-sm text-muted-foreground">We’ll email a link to choose a new password.</p>
                            <p v-if="page.props.flash?.message" class="rounded-xl bg-muted px-4 py-3 text-sm" role="status">{{ page.props.flash.message }}</p>
                            <div class="grid gap-2">
                                <label for="forgot-email" class="text-sm font-medium">Email</label>
                                <Input
                                    id="forgot-email"
                                    v-model="forgotForm.email"
                                    name="email"
                                    type="email"
                                    inputmode="email"
                                    autocomplete="email"
                                    autocapitalize="none"
                                    autocorrect="off"
                                    :spellcheck="false"
                                    required
                                    class="rounded-xl border-transparent bg-muted/50 dark:bg-muted/50"
                                />
                                <p v-if="forgotForm.errors.email" class="text-sm text-destructive" role="alert">{{ forgotForm.errors.email }}</p>
                            </div>
                        </div>
                        <div data-form-actions class="mt-auto" :class="localAccountEmail ? 'settings-form-actions' : 'pt-8'">
                            <Button type="submit" class="w-full" :loading="forgotForm.processing" loading-label="Sending reset link…">Send reset link</Button>
                        </div>
                    </form>
                </div>
            </section>
        </component>

        <main v-else class="grid min-h-dvh justify-items-center bg-background px-5 pt-[calc(var(--app-inset-top)+1.25rem)] pb-[calc(var(--app-inset-bottom)+1.25rem)] text-foreground sm:items-center">
            <div class="w-full max-w-sm space-y-5">
                <header class="flex flex-col items-center gap-4 text-center">
                    <img :src="publicAssetUrl('/icon.png')" alt="Buff" class="size-20 rounded-2xl" />
                    <h1 class="page-title">{{ title }}</h1>
                </header>

                <p v-if="page.props.flash?.message" class="rounded-xl bg-secondary px-4 py-3 text-sm" role="status">
                    {{ page.props.flash.message }}
                </p>

                <Card v-if="screen === 'reset'">
                    <form class="space-y-4" @submit.prevent="resetForm.post('/reset-password')" v-form-feedback="resetForm">
                        <label class="block">
                            <span class="field-label">Email</span>
                            <Input v-model="resetForm.email" type="email" autocomplete="email" required class="mt-1" name="email" />
                            <span v-if="resetForm.errors.email" class="mt-1 block text-sm text-destructive">{{ resetForm.errors.email }}</span>
                        </label>
                        <div>
                            <label for="reset-password" class="field-label">New password</label>
                            <PasswordInput id="reset-password" v-model="resetForm.password" autocomplete="new-password" minlength="8" required class="mt-1" name="password" />
                            <span v-if="resetForm.errors.password" class="mt-1 block text-sm text-destructive">{{ resetForm.errors.password }}</span>
                        </div>
                        <div>
                            <label for="reset-password-confirmation" class="field-label">Confirm password</label>
                            <PasswordInput id="reset-password-confirmation" v-model="resetForm.password_confirmation" autocomplete="new-password" minlength="8" required class="mt-1" name="password_confirmation" />
                        </div>
                        <Button class="w-full" :loading="resetForm.processing" loading-label="Resetting password…">Reset password</Button>
                    </form>
                </Card>

                <Card v-else>
                    <div class="space-y-4 text-center">
                        <p class="text-sm text-muted-foreground">We sent a verification link to <strong class="text-foreground">{{ email }}</strong>.</p>
                        <p class="text-sm text-muted-foreground">This screen checks automatically while it is open.</p>
                        <form @submit.prevent="resendForm.post('/account/verification/resend')" v-form-feedback="resendForm">
                            <Button variant="surface" class="w-full" :loading="resendForm.processing" loading-label="Sending email…">Resend email</Button>
                        </form>
                        <Button :as="Link" href="/" class="w-full">Continue to Buff</Button>
                        <form @submit.prevent="logoutForm.post('/account/logout')" v-form-feedback="logoutForm">
                            <Button type="submit" variant="ghost" class="w-full">Use another account</Button>
                        </form>
                    </div>
                </Card>
            </div>
        </main>

        <ConfirmSheet
            :open="switchConfirmOpen"
            title="Switch accounts?"
            message="The data on this device will be removed. Anything already synced stays in the other account."
            confirm-label="Switch"
            :processing="loginForm.processing || socialSwitchProcessing"
            processing-label="Switching…"
            :error="switchError"
            @cancel="cancelSwitch"
            @confirm="confirmSwitch"
        />
        <ConfirmSheet
            :open="clearDataConfirmOpen"
            title="Clear device data?"
            message="This permanently removes local health data from this device. Anything already synced stays in your account."
            confirm-label="Clear data"
            :processing="clearDataForm.processing"
            processing-label="Clearing data…"
            :error="clearDataError"
            @cancel="clearDataError = ''; clearDataConfirmOpen = false"
            @confirm="confirmClearData"
        />
    </div>
</template>
