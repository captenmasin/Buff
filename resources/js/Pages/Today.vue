<script setup lang="ts">
import BuffPlus from '../Components/BuffPlus.vue';
import CloseButton from '../Components/CloseButton.vue';
import MealQuickActions from '../Components/MealQuickActions.vue';
import type {MealRoutine} from '../quickLog';
import {Head, Link, router, useForm, usePage} from '@inertiajs/vue3';
import axios from 'axios';
import {backgroundGet} from '../backgroundGet';
import {computed, defineAsyncComponent, inject, onBeforeUnmount, onMounted, ref, shallowReactive, useTemplateRef, watch} from 'vue';
import type {DateValue} from '@internationalized/date';
import {parseDate} from '@internationalized/date';
import {PhOrangeSlice as Apple, PhBarbell as Barbell, PhCalendarBlank as CalendarIcon, PhCheck as Check, PhCaretRight as ChevronRight, PhCoffee as Coffee, PhCrown as Crown, PhDrop as Droplet, PhEgg as Drumstick, PhPlus as Plus, PhPencilSimple as Pencil, PhArrowsClockwise as RefreshCw, PhHamburger as Sandwich, PhTrash as Trash2, PhBread as Wheat} from '@phosphor-icons/vue';
import {formatChartTooltipDate, formatDisplayDate, parseLocalDate} from '../dateFormat';
import {type DayStatus} from '../dayStatus';
import {workoutTypes, workoutTypeIcons, workoutEfforts, totalWorkoutMinutes, type WorkoutEntry} from '../workoutLogging';
import WorkoutEffortIcon from '../Components/WorkoutEffortIcon.vue';
import WorkoutDetailsSheet from '../Components/WorkoutDetailsSheet.vue';
import {responseErrorMessage} from '../foodRequests';
import {portionNutrition} from '../quickLog';
import {publicAssetUrl} from '../publicAssetUrl';
import { hapticImpact } from '../haptics';
import CalorieRing from '../Components/CalorieRing.vue';
import ConfirmSheet from '../Components/ConfirmSheet.vue';
import AppSheet from '../Components/AppSheet.vue';
import FoodThumbnail from '../Components/FoodThumbnail.vue';
import MealTypePicker from '../Components/Add/MealTypePicker.vue';
import PageHeader from '../Components/PageHeader.vue';
import Tabs from '../Components/Tabs.vue';
import SwipeActions from '../Components/SwipeActions.vue';
import {DropdownMenuItem} from '../Components/ui/dropdown-menu';
import Button from '../Components/ui/button/Button.vue';
import Input from '../Components/ui/input/Input.vue';
import {NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput} from '../Components/ui/number-field';
import Progress from '../Components/ui/progress/Progress.vue';
import Calendar from '../Components/ui/calendar/Calendar.vue';
import {subscriptionPlatform, type SubscriptionAccount} from '../subscriptions';

const FloatingLines = defineAsyncComponent(() => import('../Components/FloatingLines.vue'));
const WorkoutEditor = defineAsyncComponent(() => import('../Components/Add/WorkoutEditor.vue'));
const openAddDrawer = inject<(meal?: MealType) => void>('openAddDrawer');
const openWorkout = inject<(date?: string) => void>('openWorkout');
const subscriptionLineGradient = ['#ffffff'];
const subscriptionLineWaves = ['middle' as const];
const subscriptionLinePosition = {x: 5, y: 0.82, rotate: 0.2};

type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snacks';
type MacroKey = 'protein_g' | 'carbs_g' | 'fat_g';
type MealEditMode = 'portion' | 'macros';

interface DailyGoal {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    macro_calories: number;
}

interface DailyTotals {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    calories_remaining: number;
    protein_remaining: number;
    carbs_remaining: number;
    fat_remaining: number;
}

interface MealEntry {
    id: string;
    name: string;
    meal_type?: MealType;
    source_type: string;
    portion_quantity: number | null;
    portion_unit: string | null;
    brand?: string | null;
    image_url?: string | null;
    serving_label?: string | null;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
}

type SelectedMeal = MealEntry & { meal_type: MealType };


interface DailySummary {
    date: string;
    streak: number;
    goal: DailyGoal | null;
    log: {
        burned_calories: number;
    };
    totals: DailyTotals;
    entries: Partial<Record<MealType, MealEntry[]>>;
    workouts: WorkoutEntry[];
}

interface WeekDay {
    date: string;
    label: string;
    status: DayStatus;
    is_today: boolean;
    is_selected: boolean;
    consumed_calories: number;
    burned_calories: number;
    effective_target?: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
}

interface HealthConnectState {
    is_android: boolean;
    available: boolean;
    supported: boolean;
    status: string;
    last_successful_sync_at?: string | null;
    last_synced_at?: string | null;
    last_status?: string | null;
    synced_records?: number | null;
    deleted_records?: number | null;
    last_error?: string | null;
    message?: string | null;
    has_permissions?: boolean | null;
    foreground_granted?: boolean | null;
    background_available?: boolean | null;
    background_granted?: boolean | null;
}

interface AppleHealthState {
    is_ios: boolean;
    available: boolean;
    supported: boolean;
    status: string;
    last_successful_sync_at?: string | null;
    last_synced_at?: string | null;
    last_status?: string | null;
    synced_records?: number | null;
    deleted_records?: number | null;
    last_error?: string | null;
    message?: string | null;
    has_permissions?: boolean | null;
    foreground_granted?: boolean | null;
    background_available?: boolean | null;
    background_granted?: boolean | null;
}

interface MealPhoto {
    id: string;
    url: string;
    mime_type: string;
}

const props = defineProps<{
    workoutsOnly?: boolean;
    summary: DailySummary;
    week: WeekDay[];
    trackedDates: string[];
    mealTypes: MealType[];
    mealRoutines: MealRoutine[];
    healthConnect: HealthConnectState;
    appleHealth: AppleHealthState;
    subscriptionPromptEligible: boolean;
}>();
const page = usePage<{errors?: {date?: string}; buff?: {account?: SubscriptionAccount | null}}>();

const mealLabels: Record<MealType, string> = {
    breakfast: 'Breakfast',
    lunch: 'Lunch',
    dinner: 'Dinner',
    snacks: 'Snacks',
};

const mealIcons = {
    breakfast: Coffee,
    lunch: Sandwich,
    dinner: Drumstick,
    snacks: Apple,
};

const macroDetails = [
    {key: 'protein_g', slug: 'protein', label: 'Protein', icon: Drumstick, iconColor: 'text-protein', color: 'bg-protein'},
    {key: 'carbs_g', slug: 'carbs', label: 'Carbs', icon: Wheat, iconColor: 'text-carbs', color: 'bg-carbs'},
    {key: 'fat_g', slug: 'fat', label: 'Fat', icon: Droplet, iconColor: 'text-fat', color: 'bg-fat'},
] as const;

const hasGoal = computed(() => Boolean(props.summary.goal));
const collapsedMeals = ref<Partial<Record<MealType, boolean>>>({});
const isToday = computed(() => props.week.some((day) => day.is_selected && day.is_today));
const roundupLoggedDays = computed(() => props.week.filter(day => day.consumed_calories > 0).length);
const roundupChartMaximum = computed(() => Math.max(1, ...props.week.map(day => day.consumed_calories)));
const displayDate = computed(() => formatDisplayDate(props.summary.date, {weekday: 'short', year: false}));
const headerDate = computed(() => formatChartTooltipDate(parseLocalDate(props.summary.date)));
const dateError = computed(() => page.props.errors?.date ?? '');
const selectedDate = computed(() => parseDate(props.summary.date));
const dateDrawerOpen = ref(false);
const dateLoading = ref(false);
const dateDrawerTrigger = useTemplateRef<InstanceType<typeof Button>>('dateDrawerTrigger');
let pendingDateDestination: string | undefined;
const healthConnectState = ref({...props.healthConnect});
const appleHealthState = ref({...props.appleHealth});
const healthConnectLoading = ref(false);
const healthConnectRefreshTimer = ref<number | null>(null);
const healthConnectSummaryRefreshMarker = ref(healthConnectSummaryMarker(props.healthConnect.is_android ? props.healthConnect : props.appleHealth));
const healthImport = computed(() => {
    if (appleHealthState.value.is_ios === true) {
        return {name: 'Apple Health', prefix: '/apple-health', state: appleHealthState.value};
    }

    if (healthConnectState.value.is_android === true) {
        return {name: 'Health Connect', prefix: '/health-connect', state: healthConnectState.value};
    }

    return null;
});
const showHealthConnect = computed(() => healthImport.value !== null);
const canSyncHealthConnect = computed(() => ['connected', 'sync_queued'].includes(healthImport.value?.state.status ?? ''));
const selectedMeal = ref<SelectedMeal | null>(null);
const mealSheetMode = ref<'details' | 'edit' | null>(null);
const selectedWorkout = ref<WorkoutEntry | null>(null);
const viewedWorkout = ref<WorkoutEntry | null>(null);
const workoutEditBusy = ref(false);
const selectedMealPhotos = ref<MealPhoto[]>([]);
const mealPhotosLoading = ref(false);
const mealPhotosError = ref('');
const mealPhotosCache = shallowReactive(new Map<string, { photos: MealPhoto[]; expiresAt: number }>());
const mealPhotoRequests = new Map<string, Promise<MealPhoto[]>>();
const subscriptionPromptOpen = ref(false);
const subscriptionPromptChecking = ref(false);
const showSubscriptionLines = ref(false);
const pendingDelete = ref<null | { kind: 'meal' | 'workout'; id: string; title: string }>(null);
const deleteProcessing = ref(false);
const deleteError = ref('');
let mealRowTrigger: HTMLElement | null = null;
let workoutRowTrigger: HTMLElement | null = null;
let mealPhotoRequest = 0;

watch(subscriptionPromptOpen, (open) => {
    showSubscriptionLines.value = open && !document.documentElement.hasAttribute('data-reduce-motion');
});

async function checkSubscriptionPrompt(): Promise<void> {
    if (props.workoutsOnly || !props.subscriptionPromptEligible || !isToday.value || subscriptionPromptOpen.value || subscriptionPromptChecking.value || !navigator.onLine) {
        return;
    }

    const account = page.props.buff?.account;

    if (!account?.id || account.subscription?.entitled !== false) {
        return;
    }

    subscriptionPromptChecking.value = true;

    try {
        if (await subscriptionPlatform() === 'unsupported') {
            return;
        }

        const {data} = await axios.post('/subscription/prompt-seen');

        if (page.props.buff?.account?.id !== account.id) {
            return;
        }

        if (data?.claimed === true) {
            subscriptionPromptOpen.value = true;
        }
    } catch {
        // A failed claim leaves the prompt available for a later online visit.
    } finally {
        subscriptionPromptChecking.value = false;
    }
}

function viewSubscriptionPlans(): void {
    subscriptionPromptOpen.value = false;
    router.visit('/settings/subscription');
}
const macros = computed(() => macroDetails.map(macro => ({
        ...macro,
        consumed: props.summary.totals[macro.key],
        goal: props.summary.goal?.[macro.key],
})));

const editMealForm = useForm<{
    date: string;
    meal_type: MealType | '';
    name: string;
    edit_mode: MealEditMode;
    portion_quantity: number | null;
    portion_unit: string | null;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
}>({
    date: props.summary.date,
    meal_type: '',
    name: '',
    edit_mode: 'macros',
    portion_quantity: null,
    portion_unit: null,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 0,
});

const repeatMealForm = useForm({
    date: props.summary.date,
    meal_type: 'breakfast' as MealType,
});


const selectedMealMacros = computed(() => {
    if (!selectedMeal.value) {
        return [];
    }

    return [
        ['Protein', selectedMeal.value.protein_g, props.summary.goal?.protein_g, 'bg-protein'],
        ['Carbs', selectedMeal.value.carbs_g, props.summary.goal?.carbs_g, 'bg-carbs'],
        ['Fat', selectedMeal.value.fat_g, props.summary.goal?.fat_g, 'bg-fat'],
    ] as const;
});

const editMealMacroFields: ReadonlyArray<readonly [MacroKey, string]> = [
    ['protein_g', 'Protein (g)'],
    ['carbs_g', 'Carbs (g)'],
    ['fat_g', 'Fat (g)'],
];

const editedMealNutrition = computed(() => {
    if (!selectedMeal.value) return null;
    if (editMealForm.edit_mode === 'portion') {
        const quantity = editMealForm.portion_quantity;
        return Number.isFinite(quantity) && quantity > 0 ? portionNutrition(selectedMeal.value, quantity) : null;
    }
    const {protein_g, carbs_g, fat_g} = editMealForm;
    if ([protein_g, carbs_g, fat_g].some(value => !Number.isFinite(value) || value < 0)) return null;
    return {protein_g, carbs_g, fat_g, calories: Math.round(protein_g * 4 + carbs_g * 4 + fat_g * 9)};
});

function macroProgress(consumed: number, goal?: number) {
    if (!goal) return 0;
    return Math.min(100, Math.round((consumed / goal) * 100));
}

function mealPortionLabel(entry: MealEntry): string {
    if (entry.portion_quantity === null) {
        return '';
    }

    if (entry.source_type === 'recipe' || entry.portion_unit === null) {
        return `${entry.portion_quantity} serving${Number(entry.portion_quantity) === 1 ? '' : 's'}`;
    }

    return `${entry.portion_quantity}${entry.portion_unit}`;
}

function mealCalories(mealType: MealType): number {
    return Math.round((props.summary.entries[mealType] ?? []).reduce((total, entry) => total + entry.calories, 0));
}

function requestDelete(kind: 'meal' | 'workout', id: string, title: string) {
    deleteError.value = '';
    pendingDelete.value = {kind, id, title};
}

function cancelDelete() {
    if (deleteProcessing.value) {
        return;
    }

    deleteError.value = '';
    pendingDelete.value = null;
}

function confirmDelete() {
    const pending = pendingDelete.value;

    if (!pending || deleteProcessing.value) {
        return;
    }

    const {kind, id} = pending;
    deleteProcessing.value = true;
    deleteError.value = '';
    hapticImpact();

    router.delete(kind === 'meal' ? `/meals/${id}` : `/workouts/${id}`, {
        preserveScroll: true,
        onSuccess: () => {
            pendingDelete.value = null;

            if (kind === 'meal') {
                closeMeal();
            } else {
                closeWorkoutDetails();
            }
        },
        onError: () => {
            deleteError.value = `Couldn’t delete this ${kind}. Try again.`;
        },
        onFinish: () => {
            deleteProcessing.value = false;

            if (pendingDelete.value && !deleteError.value) {
                deleteError.value = `Couldn’t delete this ${kind}. Try again.`;
            }
        },
    });
}

function applyHealthImportState(data: {native?: Record<string, unknown>} & Record<string, unknown>) {
    const nextState = {...data, ...(data.native || {})};

    if (healthImport.value?.prefix === '/apple-health') {
        appleHealthState.value = {...appleHealthState.value, ...nextState};
        return;
    }

    healthConnectState.value = {...healthConnectState.value, ...nextState};
}

async function refreshHealthConnectStatus() {
    const prefix = healthImport.value?.prefix;

    if (!prefix) {
        return;
    }

    try {
        const {data} = await axios.get(`${prefix}/status`);
        applyHealthImportState(data);
        refreshTodaySummaryWhenHealthConnectChanged();
    } catch {
        applyHealthImportState({last_error: `Could not check ${healthImport.value?.name ?? 'health data'}.`});
    }
}

async function connectHealthConnect() {
    const prefix = healthImport.value?.prefix;

    if (!prefix) {
        return;
    }

    healthConnectLoading.value = true;

    try {
        const endpoint = healthImport.value?.state.status === 'connected' ? `${prefix}/sync` : `${prefix}/connect`;
        const {data} = await axios.post(endpoint);
        applyHealthImportState(data);
        refreshTodaySummaryWhenHealthConnectChanged();

        if (shouldPollHealthConnectStatus()) {
            scheduleHealthConnectStatusRefresh(20, healthImport.value?.state.status === 'sync_queued');
        }
    } finally {
        healthConnectLoading.value = false;
    }
}

async function syncHealthConnect() {
    const prefix = healthImport.value?.prefix;

    if (!prefix) {
        return;
    }

    healthConnectLoading.value = true;

    try {
        const {data} = await axios.post(`${prefix}/sync`);
        applyHealthImportState(data);
        refreshTodaySummaryWhenHealthConnectChanged();

        if (shouldPollHealthConnectStatus()) {
            scheduleHealthConnectStatusRefresh(20, healthImport.value?.state.status === 'sync_queued');
        }
    } finally {
        healthConnectLoading.value = false;
    }
}

function handleWindowFocus() {
    if (showHealthConnect.value) {
        refreshHealthConnectStatus();
    }
}

function clearHealthConnectStatusRefresh() {
    if (healthConnectRefreshTimer.value === null) {
        return;
    }

    window.clearTimeout(healthConnectRefreshTimer.value);
    healthConnectRefreshTimer.value = null;
}

function scheduleHealthConnectStatusRefresh(attemptsRemaining = 20, waitForSummaryRefresh = false, initialSummaryMarker = healthConnectSummaryRefreshMarker.value) {
    clearHealthConnectStatusRefresh();

    if (attemptsRemaining < 1) {
        return;
    }

    healthConnectRefreshTimer.value = window.setTimeout(async () => {
        await refreshHealthConnectStatus();

        const summaryRefreshed = healthConnectSummaryRefreshMarker.value !== initialSummaryMarker;

        if (shouldPollHealthConnectStatus() || (waitForSummaryRefresh && ! summaryRefreshed)) {
            scheduleHealthConnectStatusRefresh(attemptsRemaining - 1, waitForSummaryRefresh, initialSummaryMarker);
        }
    }, 1000);
}

function shouldPollHealthConnectStatus() {
    return ['permission_requested', 'sync_queued'].includes(healthImport.value?.state.status ?? '');
}

function healthConnectSummaryMarker(state: {last_successful_sync_at?: string | null; last_status?: string | null; synced_records?: number | null; deleted_records?: number | null}) {
    return [
        state.last_successful_sync_at ?? '',
        state.last_status ?? '',
        state.synced_records ?? '',
        state.deleted_records ?? '',
    ].join('|');
}

function refreshTodaySummaryWhenHealthConnectChanged() {
    const marker = healthConnectSummaryMarker(healthImport.value?.state ?? {});

    if (marker === healthConnectSummaryRefreshMarker.value) {
        return;
    }

    healthConnectSummaryRefreshMarker.value = marker;
    router.reload({
        only: ['summary', 'week', 'trackedDates', 'healthConnect', 'appleHealth'],
    });
}

function handleVisibilityChange() {
    if (document.visibilityState === 'visible') {
        refreshHealthConnectStatus();
    }
}

function selectDate(value: DateValue | DateValue[] | undefined): void {
    const date = Array.isArray(value) ? value[0] : value;

    if (!date) {
        return;
    }

    const dateString = date.toString();
    closeDateDrawer(dateString === props.summary.date ? undefined : `${props.workoutsOnly ? '/workouts' : '/'}?date=${dateString}`);
}

function closeDateDrawer(destination?: string): void {
    if (!dateDrawerOpen.value) {
        return;
    }

    pendingDateDestination = destination;
    if (destination) {
        dateLoading.value = true;
        router.flush(destination);
        router.prefetch(destination, {}, {cacheFor: '1s'});
    }
    dateDrawerOpen.value = false;
}

function finishDateDrawerClose(event: Event): void {
    event.preventDefault();
    const destination = pendingDateDestination;
    pendingDateDestination = undefined;

    if (dateDrawerOpen.value) {
        return;
    }

    dateDrawerTrigger.value?.$el.focus({preventScroll: true});
    if (destination) {
        router.visit(destination, {
            preserveScroll: true,
            onFinish: () => {
                dateLoading.value = false;
            },
        });
    }
}

function openMeal(entry: MealEntry, mealType: MealType, trigger: EventTarget | null, mode: 'details' | 'edit' = 'details') {
    mealRowTrigger = trigger instanceof HTMLElement ? trigger : null;
    selectedMeal.value = {...entry, meal_type: mealType};
    if (mode === 'edit') {
        startEditingMeal();
        return;
    }

    hapticImpact();
    repeatMealForm.date = props.summary.date;
    repeatMealForm.meal_type = mealType;
    repeatMealForm.clearErrors();
    mealSheetMode.value = 'details';
    loadMealPhotos(entry.id);
}

function fetchMealPhotos(mealId: string): Promise<MealPhoto[]> {
    const cached = mealPhotosCache.get(mealId);

    if (cached && cached.expiresAt > Date.now()) {
        return Promise.resolve(cached.photos);
    }

    const inFlight = mealPhotoRequests.get(mealId);
    if (inFlight) {
        return inFlight;
    }

    mealPhotosCache.delete(mealId);
    const request = backgroundGet<{photos: MealPhoto[]}>(`/meals/${mealId}/photos`)
        .then(({data}) => data.photos ?? [])
        .catch(error => {
            if (axios.isAxiosError(error) && error.response?.status === 404) {
                return [];
            }
            throw error;
        })
        .then(photos => {
            mealPhotosCache.set(mealId, {
                photos,
                expiresAt: Date.now() + (photos.length ? 8 * 60_000 : 30_000),
            });
            return photos;
        })
        .finally(() => mealPhotoRequests.delete(mealId));

    mealPhotoRequests.set(mealId, request);
    return request;
}

const visibleMealsWithoutImages = computed(() => props.mealTypes
        .filter(mealType => !collapsedMeals.value[mealType])
        .flatMap(mealType => props.summary.entries[mealType] ?? [])
        .filter(entry => entry.source_type === 'custom' && !entry.image_url));

watch(visibleMealsWithoutImages, entries => {
        if (typeof window === 'undefined' || !page.props.buff?.account || !navigator.onLine) {
            return;
        }
        for (const entry of entries) {
            void fetchMealPhotos(entry.id).catch(() => {});
        }
}, {immediate: true});

async function loadMealPhotos(mealId: string) {
    const request = ++mealPhotoRequest;
    mealPhotosError.value = '';
    const cached = mealPhotosCache.get(mealId);
    if (cached && cached.expiresAt > Date.now()) {
        selectedMealPhotos.value = cached.photos;
        mealPhotosLoading.value = false;
        return;
    }

    selectedMealPhotos.value = [];
    mealPhotosLoading.value = true;

    try {
        const photos = await fetchMealPhotos(mealId);

        if (request === mealPhotoRequest) {
            selectedMealPhotos.value = photos;
        }
    } catch (error) {
        if (request === mealPhotoRequest) {
                mealPhotosError.value = responseErrorMessage(error, 'photos', 'Could not load meal photos. Check your connection and try again.');
        }
    } finally {
        if (request === mealPhotoRequest) {
            mealPhotosLoading.value = false;
        }
    }
}

function closeMeal() {
    mealPhotoRequest++;
    selectedMeal.value = null;
    selectedMealPhotos.value = [];
    mealPhotosLoading.value = false;
    mealPhotosError.value = '';
    editMealForm.reset();
    editMealForm.clearErrors();
    repeatMealForm.clearErrors();
    mealSheetMode.value = null;
    mealRowTrigger?.focus();
    mealRowTrigger = null;
}

function repeatMeal(): void {
    if (!selectedMeal.value) {
        return;
    }

    hapticImpact();
    repeatMealForm.post(`/meals/${selectedMeal.value.id}/repeat`, {
        preserveScroll: true,
        onSuccess: closeMeal,
    });
}

function startEditingMeal() {
    if (!selectedMeal.value) {
        return;
    }

    hapticImpact();
    editMealForm.defaults({
        date: props.summary.date,
        meal_type: selectedMeal.value.meal_type,
        name: selectedMeal.value.name,
        edit_mode: selectedMeal.value.portion_quantity === null ? 'macros' : 'portion',
        portion_quantity: selectedMeal.value.portion_quantity,
        portion_unit: selectedMeal.value.portion_unit,
        protein_g: selectedMeal.value.protein_g,
        carbs_g: selectedMeal.value.carbs_g,
        fat_g: selectedMeal.value.fat_g,
    });
    editMealForm.reset();
    editMealForm.clearErrors();
    mealSheetMode.value = 'edit';
}

function saveMealEdit() {
    if (!selectedMeal.value) {
        return;
    }

    hapticImpact();
    editMealForm.put(`/meals/${selectedMeal.value.id}`, {
        preserveScroll: true,
        onSuccess: () => {
            closeMeal();
        },
    });
}

function openWorkoutDetails(workout: WorkoutEntry, trigger?: EventTarget | null) {
    workoutRowTrigger = trigger && trigger instanceof HTMLElement ? trigger : null;
    hapticImpact();
    viewedWorkout.value = workout;
}

function closeWorkoutDetails() {
    viewedWorkout.value = null;
}

function restoreWorkoutFocus(event: Event) {
    if (workoutRowTrigger?.isConnected && !workoutRowTrigger.closest('[inert]')) {
        event.preventDefault();
        workoutRowTrigger.focus({preventScroll: true});
    }
}

function startEditingWorkout(workout: WorkoutEntry, closeActions: () => void, trigger?: EventTarget | null) {
    if (trigger && trigger instanceof HTMLElement) workoutRowTrigger = trigger;
    closeActions();
    hapticImpact();
    selectedWorkout.value = workout;
    workoutEditBusy.value = false;
}

function closeWorkoutEditor() {
    selectedWorkout.value = null;
}

function macroPercent(consumed: number, goal?: number) {
    if (!goal) return 0;

    return Math.round((Number(consumed) / Number(goal)) * 100);
}

watch(() => props.healthConnect, (healthConnect) => {
    healthConnectState.value = {...healthConnectState.value, ...healthConnect};

    if (healthImport.value?.prefix === '/health-connect') {
        healthConnectSummaryRefreshMarker.value = healthConnectSummaryMarker(healthConnectState.value);
    }
}, {deep: true});

watch(() => props.appleHealth, (appleHealth) => {
    appleHealthState.value = {...appleHealthState.value, ...appleHealth};

    if (healthImport.value?.prefix === '/apple-health') {
        healthConnectSummaryRefreshMarker.value = healthConnectSummaryMarker(appleHealthState.value);
    }
}, {deep: true});

watch(() => [props.subscriptionPromptEligible, isToday.value, page.props.buff?.account?.id, page.props.buff?.account?.subscription?.entitled], () => {
    void checkSubscriptionPrompt();
});

onMounted(() => {
    refreshHealthConnectStatus();
    void checkSubscriptionPrompt();
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('online', checkSubscriptionPrompt);
    document.addEventListener('visibilitychange', handleVisibilityChange);
});

onBeforeUnmount(() => {
    pendingDateDestination = undefined;
    clearHealthConnectStatusRefresh();
    window.removeEventListener('focus', handleWindowFocus);
    window.removeEventListener('online', checkSubscriptionPrompt);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
});
</script>

<template>
    <section data-quick-log-page>
        <Head :title="workoutsOnly ? 'Workouts' : 'Today'"/>
        <AppSheet
            :open="dateDrawerOpen"
            labelled-by="date-drawer-title"
            title="Select date"
            description="Choose the day to show."
            variant="drawer"
            class="today-date-drawer max-h-[calc(100dvh-max(1rem,var(--app-inset-top)))] overflow-hidden pt-2 sm:max-w-sm"
            @close="closeDateDrawer()"
            @close-auto-focus="finishDateDrawerClose"
        >
            <div class="mb-2 flex shrink-0 items-center justify-between gap-3">
                <h2 id="date-drawer-title" class="text-xl font-semibold tracking-tight">Select date</h2>
                <CloseButton aria-label="Close calendar" @click="closeDateDrawer()" />
            </div>
            <div class="min-h-0 overflow-y-auto overscroll-contain">
                <Calendar
                    :model-value="selectedDate"
                    :tracked-dates="trackedDates"
                    locale="en-GB"
                    layout="month-and-year"
                    calendar-label="Log date"
                    class="bg-transparent p-0"
                    initial-focus
                    fixed-weeks
                    prevent-deselect
                    @update:model-value="selectDate"
                />
            </div>
            <div class="-mx-6 mt-3 shrink-0 border-t border-border px-6 pt-3 max-[360px]:-mx-5 max-[360px]:px-5">
                <Button type="button" variant="secondary" size="sm" class="w-full" @click="closeDateDrawer(isToday ? undefined : (workoutsOnly ? '/workouts' : '/'))">
                Go to today
                </Button>
            </div>
        </AppSheet>
        <div class="today-page">
            <div class="today-page-body space-y-4">
                <PageHeader class="[--text-page-title:1.5rem]">
                    {{ workoutsOnly ? 'Workouts' : (isToday ? 'Today' : displayDate) }}
                    <template #actions>
                        <Button
                            ref="dateDrawerTrigger"
                            type="button"
                            variant="ghost"
                            size="sm"
                            class="rounded-lg px-2 text-muted-foreground"
                            :aria-label="`Select date, ${headerDate}`"
                            aria-haspopup="dialog"
                            :aria-expanded="dateDrawerOpen"
                            :disabled="dateLoading"
                            @click="dateDrawerOpen = true"
                        >
                        {{ headerDate }} <CalendarIcon :size="17" class="shrink-0" aria-hidden="true" />
                        </Button>
                        <Button v-if="workoutsOnly" type="button" size="sm" aria-label="Log workout" :disabled="dateLoading" @click="openWorkout?.(summary.date)">
                            <Plus weight="regular" :size="17" aria-hidden="true" />Log
                        </Button>
                    </template>
                </PageHeader>
                <p v-if="dateError" class="rounded-xl bg-danger-soft p-3 text-sm text-danger-soft-foreground" role="alert">{{ dateError }}</p>
                <p v-if="!workoutsOnly && !hasGoal" class="rounded-xl bg-warning-soft p-4 text-sm text-warning-soft-foreground">
                Set your daily calorie and macro goals. <Link href="/settings/goals" class="font-semibold underline">Set goals</Link>
                </p>
                <p v-if="dateLoading" class="sr-only" role="status">Loading day…</p>
                <div class="today-body-region relative" :aria-busy="dateLoading">
                    <div class="today-overview grid min-w-0 items-start gap-4" :class="{'today-date-loading motion-safe:animate-pulse': dateLoading, 'lg:landscape:grid-cols-[18rem_minmax(0,1fr)] lg:landscape:grid-rows-[auto_auto_1fr] lg:landscape:gap-x-8': !workoutsOnly}" :inert="dateLoading" :aria-hidden="dateLoading || undefined">
                        <section v-if="!workoutsOnly" class="min-w-0 py-2 sm:portrait:py-4 lg:landscape:col-start-1 lg:landscape:row-start-1" aria-label="Daily summary">
                            <CalorieRing
                                :consumed="summary.totals.calories"
                                :goal="summary.goal?.calories"
                                :remaining="summary.totals.calories_remaining"
                                :burned="summary.log.burned_calories"
                            />
                            <div class="mt-3 grid grid-cols-3 gap-3 border-t border-border pt-2 sm:portrait:mt-6 sm:portrait:gap-6 sm:portrait:pt-4" aria-label="Daily macros">
                                <Link v-for="macro in macros" :key="macro.key" :href="`/macros/${macro.slug}?date=${summary.date}`" class="min-w-0 py-2 sm:portrait:py-4">
                                    <p class="flex items-center gap-1.5 text-xs text-muted-foreground sm:portrait:gap-2 sm:portrait:text-lg">
                                        <component :is="macro.icon" class="size-3.5 shrink-0 sm:portrait:size-5" :class="macro.iconColor" aria-hidden="true" />
                                        <span>{{ macro.label }}</span>
                                    </p>
                                    <p class="mt-1 font-semibold sm:portrait:mt-2 sm:portrait:text-3xl">{{ Math.round(macro.consumed) }} <span class="text-xs font-normal text-muted-foreground sm:portrait:text-base">/ {{ Math.round(macro.goal ?? 0) }} g</span></p>
                                    <Progress class="mt-2 sm:portrait:mt-3 sm:portrait:h-2" :model-value="macroProgress(macro.consumed, macro.goal)" :indicator-class="macro.color" />
                                </Link>
                            </div>
                        </section>
                        <div v-if="!workoutsOnly" scroll-region class="today-diary min-w-0 space-y-4 lg:landscape:col-start-2 lg:landscape:row-span-3 lg:landscape:row-start-1">
                            <MealQuickActions v-if="isToday" :key="summary.date" :date="summary.date" :routines="mealRoutines" :logged-meals="mealTypes.filter(type => Boolean(summary.entries[type]?.length))" />
                            <section aria-label="Food diary">
                                <h2 class="mb-3 pt-2 text-base font-semibold tracking-tight"><span data-date-placeholder>{{ isToday ? 'Today’s food' : 'Food' }}</span></h2>
                                <div class="-mx-4 sm:mx-0">
                                    <section v-for="mealType in mealTypes" :key="mealType" class="t-acc border-t border-border py-1.5" :data-open="Boolean(summary.entries[mealType]?.length) && !collapsedMeals[mealType]" :aria-label="mealLabels[mealType]">
                                        <div class="flex min-h-11 items-center justify-between gap-2 px-4 sm:px-0">
                                            <h3 data-date-placeholder class="min-w-0 text-sm font-semibold">
                                                <button
                                                    type="button"
                                                    class="t-acc-head flex min-h-11 items-center gap-2 rounded-sm text-left"
                                                    :disabled="!summary.entries[mealType]?.length"
                                                    :aria-expanded="summary.entries[mealType]?.length ? !collapsedMeals[mealType] : undefined"
                                                    :aria-controls="`today-meal-${mealType}`"
                                                    @click="collapsedMeals[mealType] = !collapsedMeals[mealType]"
                                                >
                                                    <component :is="mealIcons[mealType]" class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                                    {{ mealLabels[mealType] }}
                                                    <template v-if="summary.entries[mealType]?.length">
                                                        <span class="text-xs font-normal whitespace-nowrap text-muted-foreground">{{ mealCalories(mealType) }} kcal</span>
                                                        <span class="t-acc-chevron shrink-0 text-muted-foreground" aria-hidden="true">
                                                            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1"><path d="M4 6.5L8 10.5L12 6.5" /></svg>
                                                        </span>
                                                    </template>
                                                </button>
                                            </h3>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                data-date-placeholder
                                                class="pr-0 text-muted-foreground"
                                                :aria-label="`Add ${mealLabels[mealType].toLowerCase()}`"
                                                @click="openAddDrawer?.(mealType)"
                                            >
                                                <Plus weight="regular" class="w-4" aria-hidden="true" />Add
                                            </Button>
                                        </div>
                                        <div :id="`today-meal-${mealType}`" class="t-acc-panel sm:-mx-4" :inert="collapsedMeals[mealType] || !summary.entries[mealType]?.length" :aria-hidden="collapsedMeals[mealType] || !summary.entries[mealType]?.length">
                                            <TransitionGroup :key="summary.date" name="food-entry" tag="ul" class="t-acc-panel-inner food-entries">
                                                <li v-for="entry in summary.entries[mealType]" :key="entry.id">
                                                    <SwipeActions :label="entry.name" class="food-entry-content">
                                                        <Button
                                                            variant="ghost"
                                                            class="h-auto min-h-16 min-w-0 flex-1 items-start gap-3 rounded-none border-0 px-4 py-3 text-left whitespace-normal hover:bg-transparent dark:hover:bg-transparent"
                                                            :aria-label="`View ${entry.name}`"
                                                            :aria-describedby="`today-food-nutrition-${entry.id}`"
                                                            @click="openMeal(entry, mealType, $event.currentTarget)"
                                                        >
                                                            <FoodThumbnail
                                                                data-date-thumbnail
                                                                :src="entry.image_url || mealPhotosCache.get(entry.id)?.photos[0]?.url"
                                                                :icon="entry.source_type === 'custom' ? 'custom' : 'utensils'"
                                                                class="size-10"
                                                                loading="lazy"
                                                                :icon-size="17"
                                                                aria-hidden="true"
                                                            />
                                                            <span class="flex min-w-0 flex-1 flex-col gap-1">
                                                                <span class="flex items-start justify-between gap-3">
                                                                    <span data-date-placeholder class="min-w-0 text-sm leading-snug font-medium wrap-anywhere text-foreground">{{ entry.name }}</span>
                                                                    <span data-date-placeholder class="shrink-0 whitespace-nowrap text-right leading-snug tabular-nums">
                                                                        <span class="text-sm font-semibold text-foreground">{{ entry.calories }}</span>
                                                                        <span class="ml-1 text-xs font-normal text-muted-foreground">kcal</span>
                                                                    </span>
                                                                </span>
                                                                <span data-date-placeholder :id="`today-food-nutrition-${entry.id}`" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-snug font-normal tabular-nums text-muted-foreground">
                                                                    <span class="sr-only">{{ entry.calories }} calories</span>
                                                                    <span v-if="mealPortionLabel(entry)" class="whitespace-nowrap">{{ mealPortionLabel(entry) }}</span>
                                                                    <span v-for="macro in macroDetails" :key="macro.key" :title="macro.label" class="inline-flex items-center gap-0.5 whitespace-nowrap">
                                                                        <component :is="macro.icon" class="size-3 shrink-0" :class="macro.iconColor" aria-hidden="true" />
                                                                        <span class="sr-only">{{ macro.label }}</span>
                                                                        <span>{{ Math.round(entry[macro.key]) }} g</span>
                                                                    </span>
                                                                </span>
                                                            </span>
                                                        </Button>
                                                        <template #menu="{ trigger, run }">
                                                            <DropdownMenuItem @select="run(() => openMeal(entry, mealType, trigger, 'edit'))"><Pencil :size="20" aria-hidden="true" />Edit</DropdownMenuItem>
                                                            <DropdownMenuItem variant="destructive" @select="run(() => requestDelete('meal', entry.id, `Delete ${entry.name} from ${mealLabels[mealType]}?`))"><Trash2 :size="20" aria-hidden="true" />Delete</DropdownMenuItem>
                                                        </template>
                                                        <template #actions="{ trigger, drawer, run }">
                                                            <Button type="button" variant="surface" :size="drawer ? 'default' : 'icon'" :class="drawer ? 'w-full justify-start' : 'rounded-full p-0 active:bg-secondary'" :aria-label="`Edit ${entry.name}`" @click="run(() => openMeal(entry, mealType, trigger, 'edit'))">
                                                                <Pencil :size="20" aria-hidden="true" />
                                                                <span v-if="drawer">Edit</span>
                                                            </Button>
                                                            <Button type="button" variant="destructive" :size="drawer ? 'default' : 'icon'" :class="drawer ? 'w-full justify-start' : 'rounded-full p-0 active:bg-destructive/20'" :aria-label="`Delete ${entry.name}`" @click="run(() => requestDelete('meal', entry.id, `Delete ${entry.name} from ${mealLabels[mealType]}?`))">
                                                                <Trash2 :size="20" aria-hidden="true" />
                                                                <span v-if="drawer">Delete</span>
                                                            </Button>
                                                        </template>
                                                    </SwipeActions>
                                                </li>
                                            </TransitionGroup>
                                        </div>
                                    </section>
                                </div>
                            </section>
                        </div>
                        <section v-if="workoutsOnly" class="workouts-overview min-w-0 space-y-6 pt-2 lg:landscape:grid lg:landscape:grid-cols-[18rem_minmax(0,1fr)] lg:landscape:gap-x-8 lg:landscape:gap-y-6 lg:landscape:space-y-0" aria-labelledby="workouts-heading">
                            <dl class="grid grid-cols-2 gap-5 lg:landscape:col-start-1 lg:landscape:row-start-1" aria-label="Daily workout summary">
                                <div class="min-w-0" data-date-placeholder>
                                    <dt class="text-xs text-muted-foreground">Calories burned</dt>
                                    <dd class="mt-1 text-4xl font-semibold tracking-tight tabular-nums">{{ summary.log.burned_calories.toLocaleString('en-GB') }}<span class="ml-1 text-sm font-normal text-muted-foreground">kcal</span></dd>
                                </div>
                                <div class="min-w-0 border-l border-border pl-5" data-date-placeholder>
                                    <dt class="text-xs text-muted-foreground">Duration</dt>
                                    <dd class="mt-1 text-4xl font-semibold tracking-tight tabular-nums">{{ totalWorkoutMinutes(summary.workouts)?.toLocaleString('en-GB') ?? '—' }}<span v-if="totalWorkoutMinutes(summary.workouts) !== null" class="ml-1 text-sm font-normal text-muted-foreground">min</span></dd>
                                </div>
                            </dl>
                            <div id="today-workout-details" class="space-y-3 lg:landscape:contents">
                                <div v-if="showHealthConnect && healthImport?.state.available" class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 lg:landscape:col-start-1 lg:landscape:row-start-2 lg:landscape:self-start lg:landscape:mb-0">
                                    <span class="text-sm text-muted-foreground">{{ healthImport?.name }}</span>
                                    <div class="flex items-center gap-2">
                                        <Button
                                            v-if="canSyncHealthConnect"
                                            variant="ghost"
                                            size="sm"
                                            class="text-muted-foreground"
                                            :disabled="healthConnectLoading"
                                            aria-label="Sync health workouts"
                                            @click="syncHealthConnect"
                                        >
                                            <RefreshCw weight="regular" :size="16" :class="{ 'animate-spin': healthConnectLoading }"/>
                                            Sync
                                        </Button>
                                        <Button
                                            v-else
                                            variant="ghost"
                                            size="sm"
                                            class="text-muted-foreground"
                                            :disabled="healthConnectLoading"
                                            @click="connectHealthConnect"
                                        >
                                            Connect
                                        </Button>
                                    </div>
                                </div>

                                <div scroll-region class="today-workout-list border-t border-border pt-4 lg:landscape:col-start-2 lg:landscape:row-span-2 lg:landscape:row-start-1 lg:landscape:border-t-0 lg:landscape:pt-0">
                                    <h2 v-if="summary.workouts.length" id="workouts-heading" class="flex items-baseline gap-2 text-sm font-semibold">{{ isToday ? 'Today’s workouts' : 'Logged workouts' }}<span class="font-normal text-muted-foreground">{{ summary.workouts.length.toLocaleString('en-GB') }}</span></h2>
                                    <ul v-if="summary.workouts?.length" class="-mx-4 mt-1 divide-y divide-border/60">
                                        <li v-for="workout in summary.workouts" :key="workout.id">
                                            <SwipeActions :label="workout.title" class="sm:rounded-none">
                                                <template #default>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        class="h-auto min-h-16 min-w-0 flex-1 gap-3 rounded-none border-0 px-4 py-3.5 text-left whitespace-normal hover:bg-transparent dark:hover:bg-transparent"
                                                        :aria-label="`View ${workout.title}`"
                                                        :aria-describedby="`workout-labels-${workout.id}`"
                                                        aria-haspopup="dialog"
                                                        @click="openWorkoutDetails(workout, $event.currentTarget)"
                                                    >
                                                        <component :is="workoutTypeIcons[workout.workout_type ?? ''] ?? Barbell" :size="24" weight="regular" class="shrink-0 text-muted-foreground" aria-hidden="true" />
                                                        <span :id="`workout-labels-${workout.id}`" class="sr-only">{{ [workoutTypes.find(type => type.value === workout.workout_type)?.label, workoutEfforts.find(effort => effort.value === workout.effort)?.label].filter(Boolean).join(', ') }}</span>
                                                        <span class="min-w-0 flex-1">
                                                            <span class="block wrap-anywhere text-sm font-medium">{{ workout.title }}</span>
                                                            <span v-if="workout.logged_time || workout.duration_seconds || workoutEfforts.some(effort => effort.value === workout.effort)" class="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] font-normal tabular-nums text-muted-foreground">
                                                                <span v-if="workoutEfforts.some(effort => effort.value === workout.effort)" class="inline-flex items-center gap-1.5 whitespace-nowrap">
                                                                    <WorkoutEffortIcon :effort="workout.effort ?? ''" />
                                                                    <span>{{ workoutEfforts.find(effort => effort.value === workout.effort)?.label }}</span>
                                                                    <span v-if="workout.logged_time || workout.duration_seconds" aria-hidden="true">·</span>
                                                                </span>
                                                                <span v-if="workout.logged_time || workout.duration_seconds">{{ [workout.logged_time, workout.duration_seconds && workout.duration_seconds > 0 ? `${Math.max(1, Math.round(workout.duration_seconds / 60))} min` : null].filter(Boolean).join(' · ') }}</span>
                                                            </span>
                                                            <span v-if="workout.notes" class="mt-1 line-clamp-2 wrap-anywhere whitespace-pre-line text-sm font-normal text-muted-foreground">{{ workout.notes }}</span>
                                                        </span>
                                                        <span class="shrink-0 whitespace-nowrap text-right text-sm font-semibold tabular-nums">
                                                            {{ workout.calories_burned.toLocaleString('en-GB') }}<span class="ml-1 text-xs font-normal text-muted-foreground">kcal</span>
                                                        </span>
                                                    </Button>
                                                </template>
                                                <template #menu="{ close, trigger, run }">
                                                    <DropdownMenuItem @select="run(() => startEditingWorkout(workout, close, trigger))"><Pencil :size="20" aria-hidden="true" />Edit</DropdownMenuItem>
                                                    <DropdownMenuItem variant="destructive" @select="run(() => { close(); requestDelete('workout', workout.id, `Delete ${workout.title}?`); })"><Trash2 :size="20" aria-hidden="true" />Delete</DropdownMenuItem>
                                                </template>
                                                <template #actions="{ close, trigger, drawer, run }">
                                                    <Button type="button" variant="surface" :size="drawer ? 'default' : 'icon'" :class="drawer ? 'w-full justify-start' : 'rounded-full p-0 active:bg-secondary'" :aria-label="`Edit ${workout.title}`" @click="run(() => startEditingWorkout(workout, close, trigger))">
                                                        <Pencil :size="20" aria-hidden="true" />
                                                        <span v-if="drawer">Edit</span>
                                                    </Button>
                                                    <Button type="button" variant="destructive" :size="drawer ? 'default' : 'icon'" :class="drawer ? 'w-full justify-start' : 'rounded-full p-0 active:bg-destructive/20'" :aria-label="`Delete ${workout.title}`" @click="run(() => { close(); requestDelete('workout', workout.id, `Delete ${workout.title}?`); })">
                                                        <Trash2 :size="20" aria-hidden="true" />
                                                        <span v-if="drawer">Delete</span>
                                                    </Button>
                                                </template>
                                            </SwipeActions>
                                        </li>
                                    </ul>

                                    <div v-else class="flex min-h-64 flex-col items-center justify-center gap-4 px-4 py-10 text-center">
                                        <Barbell :size="48" weight="duotone" class="text-muted-foreground" aria-hidden="true" />
                                        <h2 id="workouts-heading" class="text-lg font-semibold tracking-tight">No workouts logged</h2>
                                        <Button type="button" variant="secondary" size="sm" @click="openWorkout?.(summary.date)">
                                            <Plus :size="17" weight="regular" aria-hidden="true" />Log workout
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        </section>

                        <Link v-if="!workoutsOnly" :href="`/weekly?date=${summary.date}`" data-motion-transform class="today-roundup flex min-w-0 flex-col gap-4 rounded-[14px] bg-food/8 p-4 transition-[transform,background-color] duration-160 ease-out hover:bg-food/12 active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none lg:landscape:col-start-1 lg:landscape:row-start-2">
                            <span class="flex items-center justify-between gap-3">
                                <span class="text-sm font-semibold">Weekly roundup</span>
                                <ChevronRight weight="regular" :size="20" class="shrink-0 text-food" aria-hidden="true" />
                            </span>
                            <span class="flex items-end justify-between gap-4">
                                <span class="flex min-w-0 flex-col gap-1">
                                        <span data-date-placeholder class="text-[29px] leading-none font-semibold tracking-tight tabular-nums">{{ roundupLoggedDays }}<span class="text-xs font-normal tracking-normal text-muted-foreground"> / {{ week.length }} days</span></span>
                                    <span class="text-xs text-muted-foreground">Food logged this week</span>
                                </span>
                                <span class="flex h-[54px] w-[137px] max-w-[45%] shrink-0 gap-[7px]" aria-hidden="true" :key="summary.date" data-date-thumbnail>
                                    <span v-for="day in week" :key="day.date" class="flex min-w-0 flex-1 flex-col items-center gap-1 text-[9px] text-muted-foreground">
                                        <span class="flex h-[37px] w-full items-end">
                                            <span class="roundup-bar block h-full w-full origin-bottom rounded-[3px]" :class="day.consumed_calories > 0 ? 'bg-food' : 'bg-food/20'" :style="{'--roundup-bar-scale': Math.max(0.06, day.consumed_calories / roundupChartMaximum), transform: `scaleY(${Math.max(0.06, day.consumed_calories / roundupChartMaximum)})`}" />
                                        </span>
                                        <span>{{ day.label }}</span>
                                    </span>
                                </span>
                            </span>
                        </Link>
                    </div>
                </div>

            </div>
        </div>

        <AppSheet
            :open="Boolean(mealSheetMode && selectedMeal)"
            labelled-by="meal-sheet-title"
            :title="mealSheetMode === 'edit' ? 'Edit meal' : 'Meal details'"
            description="Review, repeat, edit, or delete this meal."
            :variant="mealSheetMode === 'edit' ? 'drawer' : 'modal'"
            :viewport="mealSheetMode === 'edit'"
            :class="mealSheetMode === 'edit' ? 'h-[min(40rem,88dvh)]! px-5 pt-2' : ''"
            :dismissible="!editMealForm.processing && !repeatMealForm.processing"
            @close="closeMeal"
        >
            <Transition
                mode="out-in"
                enter-active-class="transition duration-200 ease-out"
                enter-from-class="opacity-0"
                enter-to-class="opacity-100"
                leave-active-class="transition duration-200 ease-out"
                leave-from-class="opacity-100"
                leave-to-class="opacity-0"
            >
                <div v-if="mealSheetMode === 'details' && selectedMeal" key="details" data-dialog-layout class="flex flex-col gap-6">
                    <div class="flex items-start justify-between gap-3">
                        <div class="min-w-0 flex-1">
                            <h2 id="meal-sheet-title" class="break-words text-xl font-semibold leading-tight">{{ selectedMeal.name }}</h2>
                            <p class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                                <span>{{ mealLabels[selectedMeal.meal_type] }}</span>
                                <template v-if="selectedMeal.portion_quantity">
                                    <span aria-hidden="true">·</span>
                                    <span>{{ mealPortionLabel(selectedMeal) }}</span>
                                </template>
                            </p>
                            <p v-if="selectedMeal.brand" class="mt-1 break-words text-sm text-muted-foreground">{{ selectedMeal.brand }}</p>
                        </div>
                        <CloseButton aria-label="Close meal details" @click="closeMeal" />
                    </div>

                    <div class="flex items-center justify-between gap-4">
                        <p class="flex min-w-0 flex-wrap items-baseline gap-x-2 tabular-nums">
                            <span class="break-all text-4xl font-medium tracking-tight">{{ selectedMeal.calories }}</span>
                            <span class="text-sm text-muted-foreground">kcal</span>
                        </p>
                        <FoodThumbnail v-if="selectedMeal.image_url" :src="selectedMeal.image_url" :icon="selectedMeal.source_type === 'custom' ? 'custom' : 'utensils'" class="size-16 shrink-0 rounded-xl" :icon-size="28" />
                    </div>

                    <div v-if="mealPhotosLoading" class="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                        <RefreshCw weight="regular" :size="16" class="animate-spin" />
                    Loading meal photos…
                    </div>
                    <div v-else-if="mealPhotosError" class="space-y-2 text-sm text-destructive" role="alert">
                        <p>{{ mealPhotosError }}</p>
                        <Button type="button" variant="surface" @click="loadMealPhotos(selectedMeal.id)">Retry meal photos</Button>
                    </div>
                    <div v-else-if="selectedMealPhotos.length" class="grid grid-cols-3 gap-2">
                        <img
                            v-for="(photo, index) in selectedMealPhotos"
                            :key="photo.id"
                            :src="photo.url"
                            :loading="index === 0 ? 'eager' : 'lazy'"
                            :fetchpriority="index === 0 ? 'high' : 'low'"
                            alt="Meal photo"
                            class="aspect-square w-full rounded-xl object-cover"
                        >
                    </div>

                    <dl class="-mx-6 divide-y divide-border border-y border-border max-[360px]:-mx-5 [&>div]:px-6 max-[360px]:[&>div]:px-5">
                        <div v-for="macro in selectedMealMacros" :key="macro[0]" class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 py-3">
                            <dt class="row-span-2 flex items-center gap-2 self-center text-sm text-muted-foreground">
                                <span class="size-2 shrink-0 rounded-full" :class="macro[3]" aria-hidden="true" />
                                {{ macro[0] }}
                            </dt>
                            <dd class="whitespace-nowrap text-right text-xl font-medium leading-tight tabular-nums">{{ macro[1] }}<span class="ml-1 text-sm font-normal text-muted-foreground">g</span></dd>
                            <dd class="text-right text-xs text-muted-foreground tabular-nums">{{ macroPercent(macro[1], macro[2]) }}% goal</dd>
                        </div>
                    </dl>

                    <div data-dialog-actions class="flex flex-col gap-3">
                        <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
                            <Button type="button" class="min-w-0 rounded-xl px-3 [&>span]:truncate" :loading="repeatMealForm.processing" loading-label="Repeating…" @click="repeatMeal"><RefreshCw weight="regular" :size="18" aria-hidden="true" />Repeat</Button>
                            <Button type="button" variant="secondary" class="min-w-0 px-3" aria-label="Edit meal" @click="startEditingMeal"><Pencil weight="regular" :size="18" aria-hidden="true" />Edit</Button>
                            <Button type="button" variant="ghost" size="icon" class="rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/10" aria-label="Delete meal" @click="requestDelete('meal', selectedMeal.id, `Delete ${selectedMeal.name} from ${mealLabels[selectedMeal.meal_type]}?`)"><Trash2 weight="regular" :size="18" aria-hidden="true" /></Button>
                        </div>
                        <p v-if="Object.values(repeatMealForm.errors)[0]" class="text-sm text-destructive" role="alert">{{ Object.values(repeatMealForm.errors)[0] }}</p>
                    </div>
                </div>
                <div v-else-if="mealSheetMode === 'edit' && selectedMeal" key="edit" class="flex min-h-0 flex-1 flex-col">
                    <div class="mb-3 flex shrink-0 items-center justify-between gap-3">
                        <h2 id="meal-sheet-title" tabindex="-1" class="text-xl font-semibold tracking-tight">Edit meal</h2>
                        <CloseButton aria-label="Close meal editor" :disabled="editMealForm.processing" @click="closeMeal" />
                    </div>

                    <form class="-mx-5 flex min-h-0 flex-1 flex-col overflow-hidden" aria-labelledby="meal-sheet-title" @submit.prevent="saveMealEdit" v-form-feedback="editMealForm">
                        <fieldset :disabled="editMealForm.processing" class="flex min-h-0 min-w-0 flex-1 flex-col">
                            <legend class="sr-only">Meal details</legend>
                            <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-5 pb-4">
                                <label class="block">
                                    <span class="field-label">Name</span>
                                    <Input v-model="editMealForm.name" type="text" class="mt-1" :aria-invalid="Boolean(editMealForm.errors.name)" :aria-describedby="editMealForm.errors.name ? 'meal-edit-name-error' : undefined" @update:model-value="editMealForm.clearErrors('name')" name="name" />
                                    <span v-if="editMealForm.errors.name" id="meal-edit-name-error" class="mt-1 block text-sm text-destructive" role="alert">{{ editMealForm.errors.name }}</span>
                                </label>

                                <Tabs
                                    v-if="selectedMeal.portion_quantity !== null"
                                    v-model="editMealForm.edit_mode"
                                    :options="[{value: 'portion', label: 'Portion'}, {value: 'macros', label: 'Macros'}] as const"
                                    label="Nutrition edit mode"
                                />

                                <div v-if="editMealForm.edit_mode === 'portion'">
                                    <label for="meal-edit-portion" class="field-label">{{ editMealForm.portion_unit === null ? 'Servings' : 'Portion' }}</label>
                                    <div class="mt-1 flex min-w-0 items-center rounded-lg border border-input bg-card">
                                        <NumberField
                                            v-model="editMealForm.portion_quantity"
                                            name="portion_quantity"
                                            required
                                            :min="0.1"
                                            :max="10000"
                                            :step-snapping="false"
                                            :format-options="{maximumFractionDigits: 2}"
                                            :focus-on-change="false"
                                            :disabled="editMealForm.processing"
                                            disable-wheel-change
                                            class="min-w-0 flex-1"
                                            @update:model-value="editMealForm.clearErrors('portion_quantity')"
                                        >
                                            <div class="relative min-w-0">
                                                <NumberFieldDecrement class="size-12" aria-label="Decrease portion" />
                                                <NumberFieldInput id="meal-edit-portion" class="h-12 border-0 bg-transparent px-12 text-base font-semibold tabular-nums md:text-base dark:bg-transparent" :aria-invalid="Boolean(editMealForm.errors.portion_quantity || editMealForm.errors.portion_unit)" :aria-describedby="editMealForm.errors.portion_quantity || editMealForm.errors.portion_unit ? 'meal-edit-portion-error' : undefined" />
                                                <NumberFieldIncrement class="size-12" aria-label="Increase portion" />
                                            </div>
                                        </NumberField>
                                        <template v-if="editMealForm.portion_unit">
                                            <span class="h-6 w-px shrink-0 bg-input" aria-hidden="true" />
                                            <span class="px-3.5 text-sm font-medium">{{ editMealForm.portion_unit }}</span>
                                        </template>
                                    </div>
                                    <span v-if="editMealForm.errors.portion_quantity || editMealForm.errors.portion_unit" id="meal-edit-portion-error" class="mt-1 block text-sm text-destructive" role="alert">
                                    {{ editMealForm.errors.portion_quantity || editMealForm.errors.portion_unit }}
                                    </span>
                                </div>

                                <div v-else class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] gap-2">
                                    <div v-for="field in editMealMacroFields" :key="field[0]" class="min-w-0">
                                        <label :for="`meal-edit-${field[0]}`" class="field-label">{{ field[1] }}</label>
                                        <NumberField
                                            v-model="editMealForm[field[0]]"
                                            :name="field[0]"
                                            required
                                            :min="0"
                                            :max="1000"
                                            :step="1"
                                            :step-snapping="false"
                                            :format-options="{useGrouping: false, maximumFractionDigits: 2}"
                                            :focus-on-change="false"
                                            :disabled="editMealForm.processing"
                                            disable-wheel-change
                                            class="mt-1"
                                            @update:model-value="editMealForm.clearErrors(field[0])"
                                        >
                                            <div class="relative min-w-0 rounded-lg border border-input bg-card">
                                                <NumberFieldDecrement class="flex h-12 w-8 items-center justify-center p-0" :aria-label="`Decrease ${field[1]}`" />
                                                <NumberFieldInput :id="`meal-edit-${field[0]}`" class="h-12 border-0 bg-transparent px-8 text-base font-semibold tabular-nums md:text-base dark:bg-transparent" :aria-invalid="Boolean(editMealForm.errors[field[0]])" :aria-describedby="editMealForm.errors[field[0]] ? `meal-edit-${field[0]}-error` : undefined" />
                                                <NumberFieldIncrement class="flex h-12 w-8 items-center justify-center p-0" :aria-label="`Increase ${field[1]}`" />
                                            </div>
                                        </NumberField>
                                        <span v-if="editMealForm.errors[field[0]]" :id="`meal-edit-${field[0]}-error`" class="mt-1 block text-sm text-destructive" role="alert">{{ editMealForm.errors[field[0]] }}</span>
                                    </div>
                                </div>

                                <div v-if="editedMealNutrition" class="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm">
                                    <span>Calories</span>
                                    <output aria-live="polite" class="font-semibold tabular-nums">{{ editedMealNutrition.calories }} kcal</output>
                                </div>

                                <div :aria-invalid="Boolean(editMealForm.errors.meal_type)" :aria-describedby="editMealForm.errors.meal_type ? 'meal-edit-meal-type-error' : undefined">
                                    <MealTypePicker v-model="editMealForm.meal_type" :meal-types="mealTypes" compact @update:model-value="editMealForm.clearErrors('meal_type')" />
                                    <span v-if="editMealForm.errors.meal_type" id="meal-edit-meal-type-error" class="mt-1 block text-sm text-destructive" role="alert">{{ editMealForm.errors.meal_type }}</span>
                                </div>

                            </div>
                            <div class="shrink-0 border-t border-border bg-popover px-5 pt-3 pb-(--drawer-bottom-padding)">
                                <Button type="submit" class="w-full" :loading="editMealForm.processing" loading-label="Saving…">
                                Save meal
                                </Button>
                            </div>
                        </fieldset>
                    </form>
                </div>
            </Transition>
        </AppSheet>
        <WorkoutDetailsSheet
            :workout="viewedWorkout"
            @close="closeWorkoutDetails"
            @close-auto-focus="restoreWorkoutFocus"
            @edit="startEditingWorkout($event, closeWorkoutDetails)"
            @delete="requestDelete('workout', $event.id, `Delete ${$event.title}?`)"
        />
        <AppSheet
            :open="selectedWorkout !== null"
            labelled-by="workout-sheet-title"
            title="Edit workout"
            description="Update this workout’s details."
            :dismissible="!workoutEditBusy"
            variant="drawer"
            viewport
            class="h-[min(42rem,88dvh)]! px-5 pt-2"
            @close="closeWorkoutEditor"
            @close-auto-focus="restoreWorkoutFocus"
        >
            <div class="mb-3 flex shrink-0 items-center justify-between gap-3">
                <h2 id="workout-sheet-title" tabindex="-1" class="text-xl font-semibold tracking-tight">Edit workout</h2>
                <CloseButton aria-label="Close workout editor" :disabled="workoutEditBusy" @click="closeWorkoutEditor" />
            </div>

            <div class="flex min-h-0 flex-1 flex-col">
                <WorkoutEditor v-if="selectedWorkout" :key="selectedWorkout.id" :date="summary.date" :workout="selectedWorkout" drawer @busy="workoutEditBusy = $event" @saved="closeWorkoutEditor" />
            </div>
        </AppSheet>
        <ConfirmSheet
            :open="Boolean(pendingDelete)"
            :title="pendingDelete?.kind === 'workout' ? 'Delete workout' : 'Delete meal'"
            :message="pendingDelete?.title ?? ''"
            :processing="deleteProcessing"
            :processing-label="pendingDelete?.kind === 'workout' ? 'Deleting workout…' : 'Deleting meal…'"
            :error="deleteError"
            @cancel="cancelDelete"
            @confirm="confirmDelete"
        />
        <AppSheet
            :open="subscriptionPromptOpen"
            labelled-by="subscription-prompt-title"
            title="AI meal logging with Buff+"
            description="Log meals with AI and analyse nutrition labels with Buff+."
            class="inset-0! h-dvh! max-h-dvh! w-full! max-w-none! translate-none! rounded-none! border-0 bg-brand-acid p-0! [&>[data-slot=card]]:p-0!"
            @close="subscriptionPromptOpen = false"
        >
            <div class="relative flex min-h-dvh flex-col overflow-x-hidden overflow-y-auto bg-brand-acid px-6 pb-[calc(var(--app-inset-bottom)+1.5rem)] pt-[calc(var(--app-inset-top)+1.5rem)] text-black">
                <div v-if="showSubscriptionLines" class="pointer-events-none absolute inset-0" aria-hidden="true">
                    <FloatingLines
                        class="opacity-65"
                        :lines-gradient="subscriptionLineGradient"
                        :enabled-waves="subscriptionLineWaves"
                        :line-count="3"
                        :line-distance="18"
                        :middle-wave-position="subscriptionLinePosition"
                        :animation-speed="1"
                        :interactive="false"
                        :parallax="false"
                    />
                </div>
                <div class="relative flex justify-end">
                    <CloseButton aria-label="Close Buff+ offer" @click="subscriptionPromptOpen = false" />
                </div>
                <div class="relative mx-auto flex w-full max-w-sm flex-1 flex-col justify-center">
                    <div class="flex flex-col gap-7 py-8 text-black">
                        <div class="grid size-14 place-items-center rounded-2xl bg-black/10">
                            <Crown :size="28" aria-hidden="true" />
                        </div>
                        <div class="grid gap-3">
                            <h2 id="subscription-prompt-title" class="text-3xl font-semibold leading-tight tracking-tight">
                                AI meal logging with
                                <img :src="publicAssetUrl('/logo-plus-ink.svg')" alt="Buff+" width="1136" height="468" class="mt-2 block h-auto w-36" />
                            </h2>
                            <p class="text-base leading-relaxed text-black/75">Estimate calories and macros from a photo or description.</p>
                        </div>
                        <ul class="grid gap-4 text-base">
                            <li class="flex items-start gap-3"><Check weight="regular" :size="20" class="mt-0.5 shrink-0" aria-hidden="true" /> Analyse nutrition labels</li>
                            <li class="flex items-start gap-3"><Check weight="regular" :size="20" class="mt-0.5 shrink-0" aria-hidden="true" /> Ask follow-ups and edit estimates</li>
                            <li class="flex items-start gap-3"><Check weight="regular" :size="20" class="mt-0.5 shrink-0" aria-hidden="true" /> No ads</li>
                        </ul>
                        <div class="grid gap-2">
                            <Button type="button" class="w-full bg-white text-black hover:bg-white/90" @click="viewSubscriptionPlans"><BuffPlus text="See Buff+ plans" /></Button>
                            <Button type="button" variant="ghost" class="w-full text-black hover:bg-black/10 hover:text-black dark:hover:bg-black/10" @click="subscriptionPromptOpen = false">Maybe later</Button>
                        </div>
                    </div>
                </div>
            </div>
        </AppSheet>
    </section>
</template>

<style scoped>

.food-entries > li {
    display: grid;
    grid-template-rows: 1fr;
}

.food-entry-content {
    min-height: min-content;
}

.food-entry-leave-active .food-entry-content {
    min-height: 0;
    overflow-y: hidden;
}

.food-entry-leave-active {
    pointer-events: none;
    transition: grid-template-rows 200ms var(--ease-out), opacity 150ms var(--ease-out);
}

.food-entry-leave-to {
    grid-template-rows: 0fr;
    opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
    .food-entry-leave-active {
        transition: opacity 100ms var(--ease-out);
    }

    .food-entry-leave-to {
        grid-template-rows: 1fr;
    }
}

:global(html[data-reduce-motion]) .food-entry-leave-active {
    transition: opacity 100ms var(--ease-out);
}

:global(html[data-reduce-motion]) .food-entry-leave-to {
    grid-template-rows: 1fr;
}

@media (prefers-reduced-motion: no-preference) {
    .roundup-bar {
        animation: roundup-bar-enter 240ms var(--ease-out) both;
    }
}

@keyframes roundup-bar-enter {
    from { transform: scaleY(0.06); }
    to { transform: scaleY(var(--roundup-bar-scale)); }
}

.today-date-loading :deep(*) {
    color: transparent !important;
}

.today-date-loading :deep(svg),
.today-date-loading :deep(img),
.today-date-loading :deep([data-slot='progress-indicator']) {
    visibility: hidden;
}

.today-date-loading :deep([role='img'] svg) {
    visibility: visible;
}

.today-date-loading :deep([role='img'] circle) {
    stroke: var(--muted);
    transition: none;
}

.today-date-loading :deep(p),
.today-date-loading [data-date-placeholder],
.today-date-loading :deep([data-date-thumbnail]) {
    position: relative;
}

.today-date-loading :deep(p)::after,
.today-date-loading [data-date-placeholder]::after {
    content: '';
    position: absolute;
    inset-inline-start: 0;
    top: 50%;
    translate: 0 -50%;
    height: 0.75em;
    width: 100%;
    max-width: 12rem;
    border-radius: 0.25rem;
    background: var(--muted);
}

.today-date-loading :deep([data-date-thumbnail])::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 0.75rem;
    background: var(--muted);
}

@media (prefers-reduced-motion: no-preference) {
    :global(.today-date-drawer[data-state='closed']) {
        animation: today-date-drawer-exit var(--duration-sheet) var(--ease-drawer) both;
        transition: none;
        pointer-events: none;
    }

    @media (width >= 40rem) {
        :global(html:not([data-native-platform='android']) .today-date-drawer[data-state='closed']) {
            animation-duration: 200ms;
            animation-timing-function: var(--ease-out);
        }
    }
}

@keyframes today-date-drawer-exit {
    from {
        opacity: 1;
        transform: none;
        translate: 0 0;
    }
}
</style>
