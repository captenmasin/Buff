<script setup lang="ts">
import { Link, router, usePage } from '@inertiajs/vue3';
import {useCssVar, useElementSize, useMediaQuery} from '@vueuse/core';
import axios from 'axios';
import { toast } from '@yusufceng1z/ding-vue';
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, provide, ref, shallowRef, watch } from 'vue';
import {PhHouse as Home, PhPlus as Plus, PhScales as Scale, PhGearSix as Settings, PhBarbell as Dumbbell} from '@phosphor-icons/vue';
import { hapticImpact } from '../haptics';
import AppSheet from '../Components/AppSheet.vue';
import CloseButton from '../Components/CloseButton.vue';
import BackButton from '../Components/BackButton.vue';
import type FoodEntrySheetComponent from '../Components/Add/FoodEntrySheet.vue';
import type FoodEditorSheetComponent from '../Components/Add/FoodEditorSheet.vue';
import type {FoodSearchResult, MealType} from '../foodLogging';
import PhotoUpgradePrompt from '../Components/Add/PhotoUpgradePrompt.vue';
import BuffLogo from '../Components/BuffLogo.vue';
import OfflineStatus from '../Components/OfflineStatus.vue';
import PullToRefresh from '../Components/PullToRefresh.vue';
import PageTransition from '../Components/PageTransition.vue';
import SettingsPageHeader from '../Components/SettingsPageHeader.vue';
import HeaderCalorieProgress from '../Components/HeaderCalorieProgress.vue';
import Button from '../Components/ui/button/Button.vue';
import {createAdCoordinator, type AdAudience} from '../ads';
import {applyReducedMotion} from '../appearance';
import {configureSubscriptions, isSubscriptionActive, type SubscriptionAccount} from '../subscriptions';
import {buffSyncStatus, type BuffSyncState} from '../syncStatus';
import {resumeSync} from '../resumeSync';
import {createDrawerBackground, type DrawerBackgroundGesture} from '../drawerBackground';
import {backFromSettings} from '../settingsNavigation';
import {isNavigatorOnline, subscribeToNetworkStatus} from '../networkStatus';

const FoodEntrySheet = shallowRef<typeof FoodEntrySheetComponent>();
const FoodEditorSheet = shallowRef<typeof FoodEditorSheetComponent>();
const AddChooser = defineAsyncComponent(() => import('../Components/Add/AddChooser.vue'));
const SettingsMenu = defineAsyncComponent(() => import('../Pages/Settings.vue'));
const MealEditor = defineAsyncComponent(() => import('../Components/Add/MealEditor.vue'));
const WorkoutEditor = defineAsyncComponent(() => import('../Components/Add/WorkoutEditor.vue'));

const page = usePage<{
    settingsLoadingTitle?: string;
    summary?: { date: string; goal?: {calories: number} | null; totals?: {calories: number} };
    date?: string;
    meal?: MealType | null;
    mealTypes?: MealType[];
    flash?: { message?: string };
    buff: {
        needs_sign_in: boolean;
        native_navigation?: boolean;
        calorie_progress?: {date: string; consumed: number; goal: number} | null;
        account?: SubscriptionAccount | null;
        ad_audience?: AdAudience;
        sync?: BuffSyncState | null;
    };
}>();
const addDrawerOpen = ref(false);
const addSearchAutoFocus = ref(false);
watch(addDrawerOpen, open => {
    if (!open) addSearchAutoFocus.value = false;
});
const addDrawerMeal = ref<MealType | null>(null);
const selectedAddMeal = computed(() => addDrawerOpen.value ? addDrawerMeal.value : page.props.meal ?? null);
const barcodeScanner = ref<InstanceType<typeof FoodEntrySheetComponent> | null>(null);
const foodEditor = ref<InstanceType<typeof FoodEditorSheetComponent> | null>(null);
const addDrawerContent = ref<HTMLElement | null>(null);
const inlineAddPages = computed(() => addDrawerOpen.value && addDrawerContent.value !== null);
const addDetailOpen = computed(() => Boolean(barcodeScanner.value?.opened || foodEditor.value?.opened || photoDrawerOpen.value));
const addPagesBusy = computed(() => Boolean(barcodeScanner.value?.busy || foodEditor.value?.busy || photoBusy.value));
const barcodeDate = computed(() => page.props.summary?.date ?? page.props.date ?? new Date().toLocaleDateString('en-CA'));
const photoDrawerOpen = ref(false);
const photoBusy = ref(false);
const photoReviewing = ref(false);
const photoSession = ref(0);
const photoContext = ref<{date: string; meal: MealType | null; kind: 'meal' | 'nutrition_label'} | null>(null);
const photoTitle = computed(() => photoContext.value?.kind === 'nutrition_label' ? 'Nutrition label' : photoReviewing.value ? 'Review meal' : 'Take a photo');
const workoutDrawerOpen = ref(false);
const workoutBusy = ref(false);
const workoutDate = ref('');
const workoutSession = ref(0);
let foodEditorReturn: (() => void) | null = null;
let photoReturn: (() => void) | null = null;
const drawerHistoryActive = ref(false);
const adBannerHeight = ref(0);
const appHeaderFrame = ref<HTMLElement | null>(null);
const {height: appHeaderHeight} = useElementSize(appHeaderFrame);
const mobileNavContent = ref<HTMLElement | null>(null);
const mobileNavOffset = ref<number | null>(null);
const stickyActionsHeight = ref(0);
watch([mobileNavOffset, adBannerHeight, stickyActionsHeight], ([navHeight, bannerHeight, actionsHeight]) => {
    document.documentElement.style.setProperty('--toast-bottom-offset', `${(navHeight ?? 0) + bannerHeight}px`);
    document.documentElement.style.setProperty('--toast-actions-offset', `${actionsHeight + bannerHeight}px`);
});
let removeFlashToastListener: (() => void) | null = null;
let removeAdBeforeListener: (() => void) | null = null;
let navigationPending = false;
let removeNavigationFinishListener: (() => void) | null = null;
let removeHistoryNavigationListener: (() => void) | null = null;
let mobileNavObserver: ResizeObserver | null = null;
let stickyActionsObserver: ResizeObserver | null = null;
let stickyActions: HTMLElement | null = null;
let adOverlayObserver: MutationObserver | null = null;
let drawerBackground: ReturnType<typeof createDrawerBackground> | null = null;
let layoutFrame: number | null = null;
const syncInProgress = ref(false);
let activeSync: Promise<void> | undefined;
const online = ref(isNavigatorOnline());
let removeNetworkListener: (() => void) | null = null;
let adOverlayOpen = false;
const adCoordinator = createAdCoordinator({
    setBannerHeight: (height) => {
        adBannerHeight.value = height;
    },
});

const navItems = [
    { href: '/', label: 'Home', icon: Home, match: '/' },
    { href: '/workouts', label: 'Workouts', icon: Dumbbell, match: '/workouts' },
    { href: '/progress', label: 'Progress', icon: Scale, match: '/progress' },
];

const path = computed(() => new URL(page.url, window.location.origin).pathname);

const isSettingsSubpage = computed(() => path.value.startsWith('/settings/'));
const desktopSettings = useMediaQuery('(min-width: 64rem)');
const hideBottomNavigation = computed(() => ((path.value === '/settings' || isSettingsSubpage.value) && !usesTabletSettingsNavigation.value) || path.value === '/account/forgot-password' || (path.value === '/weekly' && !usesTabletSettingsNavigation.value) || path.value.startsWith('/macros/'));
const isNativeAndroid = document.documentElement.dataset.nativePlatform === 'android';
const isNativeIos = document.documentElement.dataset.nativePlatform === 'ios';
const wideLandscape = useMediaQuery('(min-width: 64rem) and (orientation: landscape)');
const portrait = useMediaQuery('(orientation: portrait)');
const rightSafeArea = useCssVar('--inset-right', undefined, {observe: true});
const usesRightRail = computed(() => page.props.buff.native_navigation && isNativeIos && !usesUnfoldedPhone.value && portrait.value && Number.parseFloat(rightSafeArea.value ?? '0') > 0);
const usesTabletLandscape = computed(() => page.props.buff.native_navigation && isNativeIos && wideLandscape.value && !usesExpandedPhone.value && !usesUnfoldedPhone.value);
const usesNativeTabs = computed(() => page.props.buff.native_navigation && !isNativeAndroid && !usesRightRail.value);
const subscriptionActive = computed(() => isSubscriptionActive(page.props.buff.account?.subscription));
const nativePhone = ref(false);
const nativeTablet = ref(false);
const tabletNavigationViewport = useMediaQuery('(width > 500px)');
const usesTabletSettingsNavigation = computed(() => nativeTablet.value && tabletNavigationViewport.value);
const nativeDuoLayout = ref(document.documentElement.dataset.nativeDuoLayout);
const usesUnfoldedPhone = computed(() => page.props.buff.native_navigation && isNativeIos && nativePhone.value && nativeDuoLayout.value === 'unfolded');
const expandedPhoneViewport = useMediaQuery('(min-width: 40rem) and (min-height: 32rem) and (orientation: landscape)');
const usesExpandedPhone = computed(() => page.props.buff.native_navigation && isNativeIos && nativePhone.value && expandedPhoneViewport.value && !usesRightRail.value && !usesUnfoldedPhone.value);
const wideSettings = computed(() => desktopSettings.value || usesExpandedPhone.value || usesUnfoldedPhone.value);
provide('settingsColumns', wideSettings);
provide('progressColumns', usesExpandedPhone);
const showsHeaderSettings = computed(() => !usesTabletSettingsNavigation.value && !usesRightRail.value && !usesExpandedPhone.value && !usesUnfoldedPhone.value);
const headerCalorieProgress = computed(() => {
    const summary = page.props.summary;
    if (summary?.totals && summary.goal) {
        return {consumed: summary.totals.calories, goal: summary.goal.calories};
    }

    return page.props.buff.calorie_progress;
});
const syncStatus = computed(() => buffSyncStatus(page.props.buff.sync, syncInProgress.value, online.value));

function handleDeviceLayoutChange() {
    nativeDuoLayout.value = document.documentElement.dataset.nativeDuoLayout;
}

async function detectNativePhone() {
    if (!page.props.buff.native_navigation || !isNativeIos) return;

    try {
        const {Device} = await import('#nativephp');
        const result = await Device.getInfo();
        const model = JSON.parse(result.info).model;
        nativePhone.value = model === 'iPhone';
        nativeTablet.value = model === 'iPad';
    } catch {
        nativePhone.value = false;
        nativeTablet.value = false;
    }
}

function isActive(match: string) {
    if (match === '/') {
        return path.value === '/';
    }

    return path.value === match || path.value.startsWith(`${match}/`);
}

function openAddDrawer(meal: MealType | null = page.props.meal ?? null, pushHistory = true) {
    if (addDrawerOpen.value) {
        return;
    }

    hapticImpact();
    void adCoordinator.beforeNavigation('/overlay');

    if (pushHistory) {
        window.history.pushState({ ...(window.history.state || {}), buffAddDrawer: true }, '');
        drawerHistoryActive.value = true;
    }

    addDrawerMeal.value = meal;
    addDrawerOpen.value = true;
}

function handleNativeAdd(event: Event) {
    const detail = (event as CustomEvent<{event: string; payload: {viewId: number}}>).detail;
    if (detail?.event !== 'App\\Events\\OpenAddDrawer'
        || detail.payload?.viewId !== Number(document.documentElement.dataset.nativeView ?? 0)) return;

    openAddDrawer();
}

provide<(meal?: MealType | null) => void>('openAddDrawer', openAddDrawer);
provide<() => void>('openBarcodeScanner', openBarcodeScanner);
provide('openPhotoMeal', openPhotoMeal);
provide('openNutritionLabel', openNutritionLabel);
provide('openFoodEditor', openFoodEditor);
provide('openWorkout', openWorkout);
provide<DrawerBackgroundGesture>('drawerBackgroundGesture', {
    startDrag: () => drawerBackground?.startDrag(),
    moveDrag: progress => drawerBackground?.moveDrag(progress),
    endDrag: closing => drawerBackground?.endDrag(closing),
});

async function openFoodEditor(mode: 'custom', meal: MealType | null = selectedAddMeal.value) {
    hapticImpact();
    foodEditorReturn = barcodeScanner.value?.suspendLoggingSheet() ?? null;
    await loadFoodEditor();
    foodEditor.value?.open(mode, meal);
}

function backFromFoodEditor() {
    if (foodEditorReturn) foodEditorReturn();
    else openAddDrawer();
}

function openPhotoMeal(meal: MealType | null = selectedAddMeal.value, kind: 'meal' | 'nutrition_label' = 'meal', returnToScanner: (() => void) | null = null) {
    if (photoDrawerOpen.value) return;

    hapticImpact();
    photoReturn = returnToScanner ?? barcodeScanner.value?.suspendLoggingSheet() ?? null;
    photoContext.value = {date: barcodeDate.value, meal, kind};
    photoSession.value++;
    photoBusy.value = false;
    photoReviewing.value = false;
    photoDrawerOpen.value = true;
}

function openNutritionLabel(meal: MealType | null = selectedAddMeal.value, returnToScanner: (() => void) | null = null) {
    openPhotoMeal(meal, 'nutrition_label', returnToScanner);
}

function closePhotoMeal() {
    if (!photoBusy.value) photoDrawerOpen.value = false;
}

function finishPhotoMeal() {
    photoDrawerOpen.value = false;
    if (addDrawerOpen.value) closeAddDrawer();
}

function dismissPhotoMeal() {
    if (!photoBusy.value) finishPhotoMeal();
}

function backFromPhotoMeal() {
    if (photoBusy.value) return;
    closePhotoMeal();
    if (photoReturn) photoReturn();
    else openAddDrawer();
}

async function openBarcodeScanner() {
    hapticImpact();
    await loadFoodEntry();
    barcodeScanner.value?.startScan();
}

async function selectAddFood(result: FoodSearchResult): Promise<void> {
    const meal = selectedAddMeal.value;
    await loadFoodEntry();
    barcodeScanner.value?.openFoodResult(result, meal);
}

async function loadFoodEntry(): Promise<void> {
    FoodEntrySheet.value ??= (await import('../Components/Add/FoodEntrySheet.vue')).default;
    await nextTick();
}

async function loadFoodEditor(): Promise<void> {
    FoodEditorSheet.value ??= (await import('../Components/Add/FoodEditorSheet.vue')).default;
    await nextTick();
}

function openWorkout(date: string = barcodeDate.value) {
    if (workoutDrawerOpen.value) return;
    hapticImpact();
    workoutDate.value = date;
    workoutSession.value++;
    workoutBusy.value = false;
    workoutDrawerOpen.value = true;
}

function finishWorkout() {
    workoutDrawerOpen.value = false;
}

function dismissWorkout() {
    if (workoutBusy.value) return;
    workoutDrawerOpen.value = false;
}

function closeDrawerImmediately() {
    if (addDrawerOpen.value) {
        barcodeScanner.value?.closeLoggingSheet();
        foodEditor.value?.close();
        photoDrawerOpen.value = false;
    }
    addDrawerOpen.value = false;
    drawerHistoryActive.value = false;
}

function closeAddDrawer() {
    if (drawerHistoryActive.value && window.history.state?.buffAddDrawer) {
        closeDrawerImmediately();
        window.history.back();
        void reconcileAds();

        return;
    }

    closeDrawerImmediately();
    void reconcileAds();
}

function handlePopState() {
    if (!addDrawerOpen.value) {
        return;
    }

    closeDrawerImmediately();
    void reconcileAds();
}

function handleNativeAndroidBack() {
    const event = new Event('buff:android-back', { cancelable: true });
    window.dispatchEvent(event);

    if (event.defaultPrevented) {
        return true;
    }

    if (addDrawerOpen.value) {
        closeAddDrawer();

        return true;
    }

    if (isSettingsSubpage.value) {
        backFromSettings();

        return true;
    }

    if (path.value === '/settings') {
        backFromSettings('/');

        return true;
    }

    if (window.history.length > 1) {
        window.history.back();

        return true;
    }

    return false;
}

function openAddMode(mode: string, extra?: Record<string, string>) {
    if (mode === 'workout') {
        openWorkout();
        return;
    }

    if (mode === 'custom' || mode === 'recipe') {
        openFoodEditor('custom', extra?.meal as MealType | undefined);
        return;
    }

    if (mode === 'photo') {
        openPhotoMeal(extra?.meal as MealType | undefined, extra?.kind === 'nutrition_label' ? 'nutrition_label' : 'meal');
        return;
    }

    if (mode === 'food' && extra?.scan === '1') {
        openBarcodeScanner();
        return;
    }

    openAddDrawer(extra?.meal as MealType | undefined);
}

async function openAddFromUrl(url: string): Promise<void> {
    const destination = new URL(url, window.location.origin);
    const mode = destination.searchParams.get('add');
    if (!['/', '/workouts'].includes(destination.pathname) || !mode) return;
    if (!['1', 'choose', 'food', 'custom', 'recipe', 'photo', 'workout'].includes(mode)) return;

    const mealValue = destination.searchParams.get('meal');
    const meal = ['breakfast', 'lunch', 'dinner', 'snacks'].includes(mealValue ?? '') ? mealValue as MealType : null;
    const scan = destination.searchParams.get('scan') === '1';
    const kind = destination.searchParams.get('kind');
    addSearchAutoFocus.value = mode === 'food' && !scan && destination.searchParams.get('focus') === 'search';

    for (const parameter of ['add', 'meal', 'scan', 'focus', 'kind']) destination.searchParams.delete(parameter);
    await router.replace({url: `${destination.pathname}${destination.search}${destination.hash}`, preserveState: true, preserveScroll: true});

    if (mode === 'workout') {
        openWorkout();
        return;
    }

    openAddDrawer(meal);
    if (['custom', 'recipe', 'photo'].includes(mode) || scan) {
        await nextTick();
        openAddMode(mode === 'recipe' ? 'custom' : mode, {
            ...(meal ? {meal} : {}),
            ...(scan ? {scan: '1'} : {}),
            ...(kind === 'nutrition_label' ? {kind: 'nutrition_label'} : {}),
        });
    }
}

watch(() => page.url, url => { void openAddFromUrl(url); });

function handleToast(event: Event) {
    showFlashToast((event as CustomEvent<string>).detail);
}

function updateMobileNavOffset() {
    if (hideBottomNavigation.value || usesRightRail.value || usesExpandedPhone.value || usesUnfoldedPhone.value) {
        mobileNavOffset.value = 0;

        return;
    }

    if (usesNativeTabs.value) {
        mobileNavOffset.value = 84;

        return;
    }

    mobileNavOffset.value = Math.ceil(mobileNavContent.value?.getBoundingClientRect().height ?? 0);
}

watch(mobileNavContent, (content) => {
    mobileNavObserver?.disconnect();
    if (content && typeof ResizeObserver !== 'undefined') {
        mobileNavObserver ??= new ResizeObserver(handleViewportChange);
        mobileNavObserver.observe(content);
    }
}, {flush: 'post'});

function updateStickyActionsHeight() {
    stickyActionsHeight.value = stickyActions && window.getComputedStyle(stickyActions).position === 'sticky'
        ? Math.ceil(stickyActions.getBoundingClientRect().height)
        : 0;
}

function syncStickyActions() {
    const actions = document.querySelector<HTMLElement>('.app-page-content .settings-form-actions');
    if (actions === stickyActions) {
        updateStickyActionsHeight();
        return;
    }

    stickyActionsObserver?.disconnect();
    stickyActions = actions;
    updateStickyActionsHeight();
    if (actions) {
        stickyActionsObserver ??= new ResizeObserver(updateStickyActionsHeight);
        stickyActionsObserver.observe(actions);
    }
}

function syncAdOverlayVisibility() {
    syncStickyActions();
    drawerBackground?.update(document.querySelector('[data-slot="sheet-content"][data-side="bottom"][data-state="open"]') !== null);
    const nextOverlayOpen = document.querySelector(
        '[data-slot="sheet-overlay"], [data-slot="dialog-overlay"], [data-slot="alert-dialog-overlay"], [data-native-overlay]',
    ) !== null;

    if (nextOverlayOpen === adOverlayOpen) {
        return;
    }

    adOverlayOpen = nextOverlayOpen;

    if (adOverlayOpen) {
        void adCoordinator.beforeNavigation('/overlay');

        return;
    }

    void reconcileAds();
}

async function reconcileAds(
    account = page.props.buff.needs_sign_in === false ? page.props.buff.account : null,
    url = page.url,
    audience = page.props.buff.ad_audience ?? 'teen',
) {
    await nextTick();
    updateMobileNavOffset();
    await adCoordinator.reconcile({
        account,
        url: addDrawerOpen.value || adOverlayOpen ? '/overlay' : url,
        audience,
        bottomOffset: mobileNavOffset.value,
    });
}

function handleViewportChange() {
    if (layoutFrame !== null) {
        window.cancelAnimationFrame(layoutFrame);
    }

    layoutFrame = window.requestAnimationFrame(() => {
        layoutFrame = null;
        void reconcileAds();
    });
}

async function syncOnResume() {
    applyReducedMotion();
    void reconcileAds();
    if (document.documentElement.dataset.nativePlatform) {
        void axios.post('/settings/reminders/refresh').catch(() => {});
    }

    if (page.props.buff.needs_sign_in || !navigator.onLine) {
        return;
    }

    if (activeSync) return activeSync;

    const syncUrl = page.url;
    syncInProgress.value = true;

    activeSync = (async () => {
        try {
            await resumeSync(document.documentElement.hasAttribute('data-native-navigation') ? await import('#nativephp') : undefined);
        } catch {
            // Reload local data and the retryable sync status even when cloud sync fails.
        }

        try {
            if (page.url === syncUrl && !navigationPending) {
                await new Promise<void>((resolve) => router.reload({onFinish: () => resolve()}));
            }
        } finally {
            syncInProgress.value = false;
            activeSync = undefined;
        }
    })();

    return activeSync;
}

async function configureCurrentAccount(account?: SubscriptionAccount | null) {
    try {
        await configureSubscriptions(account);
    } catch {
        // The subscription page exposes retryable setup errors; app resume stays quiet.
    }
}

function handleVisibilityChange() {
    if (document.visibilityState === 'visible') {
        syncOnResume();
    }
}

function showFlashToast(message?: string) {
    if (!message) {
        return;
    }

    toast.success(message, {id: `message:${message}`, duration: 4000});
}

onMounted(() => {
    handleDeviceLayoutChange();
    window.addEventListener('buff:device-layout-changed', handleDeviceLayoutChange);
    void detectNativePhone();
    void openAddFromUrl(page.url);
    online.value = isNavigatorOnline();
    removeNetworkListener = subscribeToNetworkStatus((value) => { online.value = value; });
    window.addEventListener('popstate', handlePopState);
    document.addEventListener('native-event', handleNativeAdd);
    window.__buffHandleAndroidBack = handleNativeAndroidBack;
    const appRoot = document.getElementById('app');
    if (appRoot && !isNativeIos) drawerBackground = createDrawerBackground(appRoot);
    adOverlayObserver = new MutationObserver(syncAdOverlayVisibility);
    adOverlayObserver.observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['data-state']});
    syncAdOverlayVisibility();
    syncOnResume();
    window.addEventListener('focus', syncOnResume);
    window.addEventListener('online', syncOnResume);
    window.addEventListener('resize', handleViewportChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('buff:toast', handleToast);

    showFlashToast(page.props.flash?.message);
    void configureCurrentAccount(page.props.buff.account);

    removeAdBeforeListener = router.on('before', (event) => {
        const {visit} = event.detail;
        if (visit.prefetch) {
            return;
        }

        if (visit.method === 'get' && String(visit.url) !== window.location.href) {
            navigationPending = true;
            barcodeScanner.value?.closeLoggingSheet();
            foodEditor.value?.close();
            photoDrawerOpen.value = false;
            workoutDrawerOpen.value = false;
            drawerBackground?.destroy();
        }
        void adCoordinator.beforeNavigation(String(visit.url));
    });

    removeNavigationFinishListener = router.on('finish', () => { navigationPending = false; });

    removeHistoryNavigationListener = router.on('navigate', (event) => {
        if (event.detail.visitId !== undefined) {
            return;
        }

        router.reload({only: ['buff', 'flash'], preserveErrors: true});
    });

    removeFlashToastListener = router.on('success', (event) => {
        const flash = event.detail.page.props.flash as { message?: string } | undefined;
        const buff = event.detail.page.props.buff as {
            account?: SubscriptionAccount | null;
            ad_audience?: AdAudience;
            needs_sign_in?: boolean;
        } | undefined;

        showFlashToast(flash?.message);
        void configureCurrentAccount(buff?.account);
        const adAccount = buff?.needs_sign_in === false ? buff.account ?? null : null;

        void reconcileAds(adAccount, event.detail.page.url, buff?.ad_audience ?? 'teen');
    });
});

onUnmounted(() => {
    window.removeEventListener('buff:device-layout-changed', handleDeviceLayoutChange);
    removeNetworkListener?.();
    window.removeEventListener('popstate', handlePopState);
    document.removeEventListener('native-event', handleNativeAdd);
    window.removeEventListener('focus', syncOnResume);
    window.removeEventListener('online', syncOnResume);
    window.removeEventListener('resize', handleViewportChange);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('buff:toast', handleToast);
    toast.dismiss();
    document.documentElement.style.removeProperty('--toast-bottom-offset');
    document.documentElement.style.removeProperty('--toast-actions-offset');
    stickyActionsObserver?.disconnect();
    stickyActionsObserver = null;
    stickyActions = null;
    mobileNavObserver?.disconnect();
    mobileNavObserver = null;
    adOverlayObserver?.disconnect();
    adOverlayObserver = null;
    drawerBackground?.destroy();
    drawerBackground = null;

    if (layoutFrame !== null) {
        window.cancelAnimationFrame(layoutFrame);
        layoutFrame = null;
    }

    if (window.__buffHandleAndroidBack === handleNativeAndroidBack) {
        delete window.__buffHandleAndroidBack;
    }

    if (removeFlashToastListener) {
        removeFlashToastListener();
        removeFlashToastListener = null;
    }

    if (removeAdBeforeListener) {
        removeAdBeforeListener();
        removeAdBeforeListener = null;
    }

    if (removeHistoryNavigationListener) {
        removeHistoryNavigationListener();
        removeHistoryNavigationListener = null;
    }

    removeNavigationFinishListener?.();
    void adCoordinator.destroy();
});
</script>

<template>
    <div
        class="app-shell flex bg-brand-acid"
        :class="{'settings-subpage': isSettingsSubpage, 'settings-split': path === '/settings' || isSettingsSubpage, 'settings-columns': wideSettings && (path === '/settings' || isSettingsSubpage), 'without-bottom-nav': hideBottomNavigation, 'native-navigation': page.props.buff.native_navigation, 'native-phone-layout': nativePhone, 'native-tablet-layout': nativeTablet, 'native-tabs': usesNativeTabs, 'sidebar-navigation': !page.props.buff.native_navigation, 'tablet-landscape-layout': usesTabletLandscape, 'tablet-settings-navigation': usesTabletSettingsNavigation, 'right-rail-navigation': usesRightRail, 'expanded-phone-layout': usesExpandedPhone, 'unfolded-phone-layout': usesUnfoldedPhone, 'custom-native-navigation': isNativeAndroid}"
        :style="{'--ad-banner-height': `${adBannerHeight}px`, '--app-header-height': `${appHeaderHeight}px`}"
    >
        <aside v-if="!page.props.buff.native_navigation" class="app-sidebar fixed inset-y-0 left-0 z-20 hidden w-26 flex-col items-center bg-brand-acid px-3 text-brand-night sm:flex">
            <Link href="/" class="mb-9 flex min-h-14 items-center" :aria-label="subscriptionActive ? 'Buff Plus home' : 'Buff home'">
                <BuffLogo :subscription-active="subscriptionActive" on-accent class="flex-col [&>span:first-child]:w-[4.625rem] [&>[aria-hidden]]:bg-brand-night [&>[aria-hidden]]:text-brand-acid" />
            </Link>

            <nav class="grid w-full gap-3" aria-label="Primary">
                <Button
                    v-for="item in navItems"
                    :key="item.href"
                    :as="Link"
                    :href="item.href"
                    variant="ghost"
                    :aria-current="isActive(item.match) ? 'page' : undefined"
                    class="app-rail-link h-[4.625rem] flex-col gap-1.5 rounded-2xl px-1 py-2 text-xs"
                >
                    <component :is="item.icon" :size="24" :weight="isActive(item.match) ? 'fill' : 'regular'" />
                    <span>{{ item.label }}</span>
                </Button>
            </nav>

            <Button
                variant="ghost"
                class="mt-7 size-14 rounded-full border border-brand-night/30 p-0 text-brand-night hover:bg-brand-night/10 hover:text-brand-night dark:hover:bg-brand-night/10"
                aria-label="Add"
                @click="openAddDrawer()"
            >
                <Plus weight="regular" :size="28" />
            </Button>

            <div class="mt-auto flex w-full flex-col items-center gap-2 pt-8">
                <OfflineStatus />
                <Link
                    href="/settings"
                    :aria-current="path === '/settings' || isSettingsSubpage ? 'page' : undefined"
                    class="app-rail-link flex min-h-[4.625rem] w-full flex-col items-center justify-center gap-1.5 rounded-2xl text-xs"
                >
                    <Settings :size="24" :weight="path === '/settings' || isSettingsSubpage ? 'fill' : 'regular'" aria-hidden="true" />
                    <span>Settings</span>
                </Link>
            </div>
        </aside>

        <PullToRefresh
            class="app-main flex min-w-0 flex-1 flex-col"
            :disabled="page.props.buff.needs_sign_in || addDrawerOpen || workoutDrawerOpen"
            :refreshing="syncInProgress"
            :refresh="syncOnResume"
        >
            <template #header>
                <div ref="appHeaderFrame" class="app-header-frame sticky top-0 z-0 bg-brand-acid" :class="{'sm:hidden': !page.props.buff.native_navigation}">
                    <header class="app-header mx-auto flex w-full max-w-md items-center gap-3 pr-4 pl-[max(1rem,var(--window-header-inset-left,0px))] pt-[calc(var(--app-inset-top)+0.75rem)] pb-3 text-brand-night sm:max-w-3xl sm:pr-6 sm:pl-[max(1.5rem,var(--window-header-inset-left,0px))] lg:max-w-5xl lg:pr-8 lg:pl-[max(2rem,var(--window-header-inset-left,0px))]">
                        <Link href="/" class="inline-flex min-h-11 items-center rounded-lg" :aria-label="subscriptionActive ? 'Buff Plus home' : 'Buff home'">
                            <BuffLogo :subscription-active="subscriptionActive" on-accent class="app-header-logo sm:[&>span:first-child]:w-24" />
                        </Link>
                        <div class="ml-auto flex items-center gap-1">
                            <OfflineStatus />
                            <Link
                                v-if="showsHeaderSettings"
                                href="/settings"
                                aria-label="Settings"
                                class="grid size-11 shrink-0 place-items-center rounded-full hover:bg-brand-night/10"
                            >
                                <Settings :size="20" aria-hidden="true" />
                            </Link>
                            <HeaderCalorieProgress v-else-if="headerCalorieProgress" :consumed="headerCalorieProgress.consumed" :goal="headerCalorieProgress.goal" />
                        </div>
                    </header>
                </div>
            </template>
            <main class="app-page-content relative z-10 flex-1 rounded-t-[2rem] bg-background">
                <div class="mx-auto w-full max-w-md px-4 sm:max-w-3xl sm:px-6 lg:max-w-5xl lg:px-8">
                    <div
                        v-if="syncStatus && syncStatus.kind === 'failed'"
                        class="mb-3 flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2 text-sm"
                        :class="syncStatus.kind === 'failed' ? 'text-destructive' : 'text-muted-foreground'"
                        :role="syncStatus.kind === 'failed' ? 'alert' : 'status'"
                        aria-live="polite"
                    >
                        <span>{{ syncStatus.detail }}</span>
                        <Button
                            v-if="syncStatus.retry"
                            type="button"
                            size="sm"
                            variant="surface"
                            :disabled="syncInProgress"
                            @click="syncOnResume"
                        >
                            Retry sync
                        </Button>
                    </div>
                    <div class="app-page-layout">
                        <aside v-if="wideSettings && (path === '/settings' || isSettingsSubpage)" class="settings-sidebar hidden" aria-label="Settings">
                            <SettingsMenu embedded />
                        </aside>
                        <PageTransition :path="path" :scroll-region="usesExpandedPhone || (usesTabletLandscape || usesUnfoldedPhone) && wideSettings && (path === '/settings' || isSettingsSubpage) || undefined">
                            <section v-if="page.props.settingsLoadingTitle" class="settings-editor flex flex-1 flex-col gap-6" aria-busy="true" aria-label="Loading settings">
                                <SettingsPageHeader>{{ page.props.settingsLoadingTitle }}</SettingsPageHeader>
                                <div class="grid w-full max-w-xl gap-6 motion-safe:animate-pulse" aria-hidden="true">
                                    <div class="h-12 rounded-xl bg-muted/50" />
                                    <div class="h-32 rounded-2xl bg-muted/50" />
                                    <div class="h-12 rounded-xl bg-muted/50" />
                                </div>
                            </section>
                            <slot v-else />
                        </PageTransition>
                    </div>
                </div>
            </main>
        </PullToRefresh>

        <Teleport :to="addDrawerContent ?? 'body'" :disabled="!inlineAddPages">
            <FoodEntrySheet
                v-if="FoodEntrySheet"
                ref="barcodeScanner"
                :inline="inlineAddPages"
                :date="barcodeDate"
                :meal-types="page.props.mealTypes ?? ['breakfast', 'lunch', 'dinner', 'snacks']"
                :meal="selectedAddMeal"
                @dismiss="inlineAddPages && closeAddDrawer()"
            />

            <FoodEditorSheet
                v-if="FoodEditorSheet"
                ref="foodEditor"
                :inline="inlineAddPages"
                :date="barcodeDate"
                :meal-types="page.props.mealTypes ?? ['breakfast', 'lunch', 'dinner', 'snacks']"
                @back="backFromFoodEditor"
                @dismiss="inlineAddPages && closeAddDrawer()"
            />

            <AppSheet
                :inline="inlineAddPages"
                :open="photoDrawerOpen"
                labelled-by="photo-meal-title"
                :title="photoTitle"
                :description="photoContext?.kind === 'nutrition_label' ? 'Scan the nutrition label, then review the values before saving.' : 'Take or choose photos, then review the meal before saving.'"
                variant="drawer"
                viewport
                :dismissible="!photoBusy"
                class="food-editor-drawer nutrition-label-drawer px-5 pt-2"
                @close="dismissPhotoMeal"
                @back="backFromPhotoMeal"
            >
                <div data-photo-header class="mb-3 flex shrink-0 items-center justify-between gap-3">
                    <BackButton :disabled="photoBusy" @click="backFromPhotoMeal" />
                    <h2 id="photo-meal-title" class="min-w-0 flex-1 text-xl font-semibold outline-none" tabindex="-1">{{ photoTitle }}</h2>
                    <CloseButton :aria-label="`Close ${photoTitle.toLowerCase()}`" :disabled="photoBusy" @click="dismissPhotoMeal" />
                </div>
                <div data-photo-content class="flex flex-col min-h-0 flex-1 overflow-y-auto overscroll-contain pb-(--drawer-bottom-padding)">
                    <MealEditor
                        v-if="photoContext && subscriptionActive"
                        :key="photoSession"
                        :date="photoContext.date"
                        :meal="photoContext.meal"
                        :photo-kind="photoContext.kind"
                        :active="photoDrawerOpen"
                        :meal-types="page.props.mealTypes ?? ['breakfast', 'lunch', 'dinner', 'snacks']"
                        photo
                        embedded
                        @busy="photoBusy = $event"
                        @reviewing="photoReviewing = $event"
                        @saved="finishPhotoMeal"
                    />
                    <PhotoUpgradePrompt v-else :kind="photoContext?.kind ?? 'meal'" @upgrade="closeDrawerImmediately" />
                </div>
            </AppSheet>
        </Teleport>

        <AppSheet
            :open="workoutDrawerOpen"
            labelled-by="workout-title"
            title="Add workout"
            description="Enter workout details before adding it to your day."
            variant="drawer"
            viewport
            :dismissible="!workoutBusy"
            class="tablet-centered-drawer h-[min(42rem,88dvh)]! px-5 pt-2"
            @close="dismissWorkout"
        >
            <header class="mb-3 flex shrink-0 items-center justify-between gap-3">
                <h2 id="workout-title" class="min-w-0 flex-1 text-xl font-semibold outline-none" tabindex="-1">Add workout</h2>
                <CloseButton aria-label="Close add workout" :disabled="workoutBusy" @click="dismissWorkout" />
            </header>
            <div class="flex min-h-0 flex-1 flex-col">
                <WorkoutEditor v-if="workoutDrawerOpen" :key="workoutSession" :date="workoutDate" drawer @busy="workoutBusy = $event" @saved="finishWorkout" />
            </div>
        </AppSheet>

        <AppSheet
            :open="addDrawerOpen"
            labelled-by="add-drawer-title"
            title="Add food"
            description="Choose how to log food."
            variant="drawer"
            viewport
            :dismissible="!addPagesBusy"
            class="add-navigation-drawer tablet-centered-drawer px-0 pb-0"
            @close="closeAddDrawer"
        >
            <div ref="addDrawerContent" class="relative min-h-0 flex-1 overflow-hidden">
                <div data-add-chooser :inert="addDetailOpen || undefined" :aria-hidden="addDetailOpen || undefined" class="h-full overflow-y-auto overscroll-contain px-5 pb-(--drawer-bottom-padding)">
                    <div class="mb-4 flex items-center justify-between gap-3">
                        <h2 id="add-drawer-title" class="text-xl font-semibold tracking-tight outline-none" tabindex="-1">Add food</h2>
                        <CloseButton aria-label="Close add food" @click="closeAddDrawer" />
                    </div>

                    <AddChooser :date="barcodeDate" :meal="selectedAddMeal" :subscription-active="subscriptionActive" :auto-focus="addSearchAutoFocus" @select="openAddMode" @select-food="selectAddFood" />
                </div>
            </div>
        </AppSheet>

        <div
            v-if="!usesNativeTabs && !usesRightRail"
            class="bottom-nav fixed inset-x-0 bottom-0 z-20"
            :class="{'sm:hidden': !isNativeAndroid}"
            :data-hidden="hideBottomNavigation"
            :inert="hideBottomNavigation"
            :aria-hidden="hideBottomNavigation ? true : undefined"
        >
            <div ref="mobileNavContent" class="mx-auto flex max-w-xs items-center gap-2 py-2">
                <nav class="bottom-nav-dock pointer-events-auto flex min-w-0 flex-1 items-center rounded-full bg-card p-1.5 text-foreground shadow-card supports-backdrop-filter:bg-card/80 supports-backdrop-filter:backdrop-blur-xl supports-backdrop-filter:backdrop-saturate-150" aria-label="Primary">
                    <Link
                        v-for="item in navItems"
                        :key="item.href"
                        :href="item.href"
                        :aria-label="item.label"
                        :aria-current="isActive(item.match) ? 'page' : undefined"
                        class="bottom-nav-link flex h-12 min-w-11 flex-1 items-center justify-center rounded-full hover:bg-muted"
                    >
                        <component :is="item.icon" :size="21" class="shrink-0" aria-hidden="true" />
                        <span class="bottom-nav-label truncate text-sm font-semibold" aria-hidden="true">{{ item.label }}</span>
                    </Link>
                </nav>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    class="bottom-nav-add pointer-events-auto size-14 shrink-0 rounded-full border-0 bg-card text-foreground shadow-(--card-shadow) supports-backdrop-filter:bg-card/80 supports-backdrop-filter:backdrop-blur-xl supports-backdrop-filter:backdrop-saturate-150"
                    aria-label="Add"
                    aria-haspopup="dialog"
                    :aria-expanded="addDrawerOpen"
                    :data-active="addDrawerOpen"
                    @click="openAddDrawer()"
                >
                    <Plus weight="regular" :size="24" aria-hidden="true" />
                </Button>
            </div>
        </div>
    </div>
</template>
