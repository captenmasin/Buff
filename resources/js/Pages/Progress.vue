<script setup lang="ts">
import StonesPoundsInput from '../Components/StonesPoundsInput.vue';
import CloseButton from '../Components/CloseButton.vue';
import { Head, Link, router, useForm } from '@inertiajs/vue3';
import axios from 'axios';
import {useMediaQuery} from '@vueuse/core';
import {parseDate} from '@internationalized/date';
import MobileProgressPhotos from '../Components/MobileProgressPhotos.vue';
import { computed, defineAsyncComponent, inject, nextTick, onUnmounted, ref, watch, type ObjectDirective } from 'vue';
import {PhCamera as Camera, PhCaretDown as CaretDown, PhImage as ImageIcon, PhPencilSimple as Pencil, PhPlus as Plus, PhSpinnerGap as LoaderCircle, PhTrash as Trash2} from '@phosphor-icons/vue';
import AppSheet from '../Components/AppSheet.vue';
import ProgressDetailsSheet from '../Components/ProgressDetailsSheet.vue';
import ConfirmSheet from '../Components/ConfirmSheet.vue';
import PageHeader from '../Components/PageHeader.vue';
import ProgressColumns from './ProgressColumns.vue';
import Tabs from '../Components/Tabs.vue';
import SwipeActions from '../Components/SwipeActions.vue';
import {DropdownMenuItem} from '../Components/ui/dropdown-menu';
import BodyMeasurements from '../Components/BodyMeasurements.vue';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../Components/ui/select';
import Button from '../Components/ui/button/Button.vue';
import type { ChartConfig } from '../Components/ui/chart';
import {Calendar} from '../Components/ui/calendar';
import {Popover, PopoverContent, PopoverTrigger} from '../Components/ui/popover';
import { NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput } from '../Components/ui/number-field';
import Textarea from '../Components/ui/textarea/Textarea.vue';
import {
    formatBodyValue,
    heightFromCm,
    measurementFromCm,
    measurementToCm,
    formatWeight,
    weightUnitLabel,
    weightFromKg,
    weightToKg,
    type HeightUnit,
    type MeasurementUnit,
    type WeightUnit,
} from '../bodyUnits';
import { formatDisplayDate, parseLocalDate } from '../dateFormat';
import { responseErrorMessage } from '../foodRequests';
import { hapticImpact } from '../haptics';
import { photoDataUrl } from '../photoDataUrl';
import { measurementFields, type BodyMetric, type MeasurementKey } from '../progressMeasurements';
import { buildBodyFatChartData, buildWeightChartData, chartXDomain } from '../progressChart';
import {
    isProgressPhotoPose,
    progressPhotoCaptureLabels,
    progressPhotoLabels,
    progressPhotoPoses,
    selectPoseOverlays,
    sortProgressPhotos,
    type ProgressPhotoPose,
    type SelectedProgressPhoto,
} from '../progressPhotos';

const ProgressTrendChart = defineAsyncComponent(() => import('../Components/ProgressTrendChart.vue'));
const ProgressPhotoSession = defineAsyncComponent(() => import('../Components/ProgressPhotoSession.vue'));

interface BodyProfile {
    height_cm: number | null;
    age: number | null;
    sex: string | null;
    activity_level: string | null;
}
interface BodyGoals {
    target_weight_kg: number | null;
    target_body_fat_percent: number | null;
}
interface EnergyEstimate { bmr: number; tdee: number }
interface BodyDelta { weight_kg: number; body_fat_percent: number | null }
interface WeightTrend { weight_kg: number; delta_kg: number | null }
interface UnitPreferences { weight_unit: WeightUnit; height_unit: HeightUnit; measurement_unit: MeasurementUnit }
interface MeasurementSummaryItem { value_cm: number; delta_cm: number | null }
interface ProgressPhoto { id: string; url: string; mime_type?: string; pose?: string | null; pending?: boolean }

type MeasurementSummary = Record<MeasurementKey, MeasurementSummaryItem | null>;

const props = withDefaults(defineProps<{
    today: string;
    range: string;
    range_start: string;
    range_end: string;
    preferences: UnitPreferences;
    measurements: MeasurementSummary;
    latest?: BodyMetric | null;
    profile: BodyProfile;
    goals?: BodyGoals | null;
    energy?: EnergyEstimate | null;
    trend?: WeightTrend | null;
    delta?: BodyDelta | null;
    history: BodyMetric[];
}>(), { latest: null, goals: null, energy: null, trend: null, delta: null });

const isMobile = useMediaQuery('(width < 40rem)');
const progressColumns = inject('progressColumns', ref(false));
const pendingMetricAction = ref<string | null>(null);
const metricDatePickerOpen = ref(false);
const metricDateFormatter = new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
const mobilePhotos = ref<InstanceType<typeof MobileProgressPhotos> | null>(null);
const metricDrawerOpen = ref(false);
const viewedMetric = ref<BodyMetric | null>(null);
const editingMetric = ref(false);
const formMetric = ref<BodyMetric | null>(null);
const photosExpanded = ref(false);
const photosPanel = ref<HTMLElement | null>(null);
const notesExpanded = ref(false);
const notesPanel = ref<HTMLElement | null>(null);
const pendingDelete = ref<BodyMetric | null>(null);
const pendingPhotoDelete = ref<ProgressPhoto | null>(null);
const deleteProcessing = ref(false);
const deleteError = ref('');
const activeChart = ref(0);
const selectedPhotos = ref<Partial<Record<ProgressPhotoPose, SelectedProgressPhoto>>>({});
const metricDateLoading = ref(false);
const metricLoadError = ref('');
const photoUploadError = ref('');
const photoUploading = ref(false);
const photosMetric = ref<BodyMetric | null>(null);
const viewingPhotoId = ref('');
const remotePhotos = ref<ProgressPhoto[]>([]);
const remotePhotosLoading = ref(false);
const photoCache = ref<Record<string, ProgressPhoto[]>>({});
const overlayByPose = ref<Partial<Record<ProgressPhotoPose, { photo: ProgressPhoto; date: string }>>>({});
const capturingPose = ref<ProgressPhotoPose>('front');
const chooseInitialPose = ref(false);
const cameraOpen = ref(false);
const photoTargetMetric = ref<BodyMetric | null>(null);
let photoRequest = 0;
let metricDateRequest = 0;
let overlayRequest = 0;
let photoTrigger: HTMLElement | null = null;
let metricRowTrigger: HTMLElement | null = null;
const photoLoads: Record<string, Promise<ProgressPhoto[]>> = {};

const metricForm = useForm({
    date: props.today,
    weight_kg: props.latest?.date === props.today ? weightFromKg(props.latest.weight_kg, props.preferences.weight_unit) : '',
    body_fat_percent: props.latest?.date === props.today ? props.latest.body_fat_percent : '',
    chest_cm: props.latest?.date === props.today ? measurementFromCm(props.latest.chest_cm, props.preferences.measurement_unit) ?? '' : '',
    waist_cm: props.latest?.date === props.today ? measurementFromCm(props.latest.waist_cm, props.preferences.measurement_unit) ?? '' : '',
    hips_cm: props.latest?.date === props.today ? measurementFromCm(props.latest.hips_cm, props.preferences.measurement_unit) ?? '' : '',
    upper_arm_cm: props.latest?.date === props.today ? measurementFromCm(props.latest.upper_arm_cm, props.preferences.measurement_unit) ?? '' : '',
    thigh_cm: props.latest?.date === props.today ? measurementFromCm(props.latest.thigh_cm, props.preferences.measurement_unit) ?? '' : '',
    notes: props.latest?.date === props.today ? props.latest.notes : '',
});

const metricTitle = computed(() => editingMetric.value ? 'Edit measurement' : 'Log measurement');
const metricBusy = computed(() => metricForm.processing || photoUploading.value);
const hasHistory = computed(() => props.history.length > 0);
const historyMonths = computed(() => {
    const formatter = new Intl.DateTimeFormat('en-GB', {month: 'long', year: 'numeric'});
    const sorted = props.history.toSorted((left, right) => right.date.localeCompare(left.date));
    const groups = Object.groupBy(sorted, metric => metric.date.slice(0, 7));

    return Object.entries(groups).map(([key, metrics]) => ({
        key,
        label: formatter.format(parseLocalDate(`${key}-01`)),
        metrics: metrics ?? [],
    }));
});
const historyMonthOverrides = ref<Record<string, boolean>>({});
const collapsedHistoryMonths = computed(() => new Set(historyMonths.value
    .filter((month, index) => !(historyMonthOverrides.value[month.key] ?? index === 0))
    .map(month => month.key)));

function toggleHistoryMonth(key: string): void {
    historyMonthOverrides.value[key] = collapsedHistoryMonths.value.has(key);
}

const rangeOptions = [
    { key: '30', label: '30 days', accessibleLabel: '30 days' },
    { key: '90', label: '90 days', accessibleLabel: '90 days' },
    { key: '180', label: '180 days', accessibleLabel: '180 days' },
    { key: 'all', label: 'All time', accessibleLabel: 'All time' },
] as const;
const latestWeight = computed(() => weightFromKg(props.latest?.weight_kg, props.preferences.weight_unit));
const weightMinimum = computed(() => weightFromKg(20, props.preferences.weight_unit) ?? 20);
const weightMaximum = computed(() => weightFromKg(1000, props.preferences.weight_unit) ?? 1000);
const previousWeight = computed(() => {
    const weight = weightFromKg(props.latest?.weight_kg, props.preferences.weight_unit);

    return weight === null ? undefined : String(weight);
});

async function toggleMetricSection(section: 'photos' | 'notes'): Promise<void> {
    const expanded = section === 'photos' ? photosExpanded : notesExpanded;
    const panelRef = section === 'photos' ? photosPanel : notesPanel;
    expanded.value = !expanded.value;
    if (!expanded.value) return;

    await nextTick();
    const panel = panelRef.value;
    if (!panel) return;

    try {
        await Promise.all(panel.getAnimations().map(animation => animation.finished));
    } catch {
        return;
    }

    if (!expanded.value || panelRef.value !== panel) return;
    const reducedMotion = document.documentElement.hasAttribute('data-reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    panel.scrollIntoView({block: 'nearest', behavior: reducedMotion ? 'instant' : 'smooth'});
}

function updateMetricNumber(field: 'weight_kg' | 'body_fat_percent' | MeasurementKey, value: number | undefined): void {
    metricForm[field] = value ?? '';
    metricForm.clearErrors(field);
}

const displayHeight = computed(() => heightFromCm(props.profile.height_cm, props.preferences.height_unit));
const displayTargetWeight = computed(() => weightFromKg(props.goals?.target_weight_kg, props.preferences.weight_unit));
const currentBmi = computed(() => props.latest?.weight_kg && props.profile.height_cm ? (Number(props.latest.weight_kg) / (Number(props.profile.height_cm) / 100) ** 2).toFixed(1) : null);
const chartDomain = computed(() => chartXDomain(props.range_start, props.range_end));
const weightChartData = computed(() => buildWeightChartData(
    props.history.map((metric) => ({
        date: metric.date,
        weight: weightFromKg(metric.weight_kg, props.preferences.weight_unit) ?? 0,
    })),
    props.range_start,
    props.range_end,
    displayTargetWeight.value,
));
const bodyFatChartData = computed(() => buildBodyFatChartData(
    props.history.map((metric) => ({
        date: metric.date,
        bodyFat: metric.body_fat_percent,
    })),
    props.range_start,
    props.range_end,
    props.goals?.target_body_fat_percent ?? null,
));
const hasBodyFatChart = computed(() => bodyFatChartData.value.some((row) => row.bodyFat !== undefined));
const hasMeasurements = computed(() => measurementFields.some(({ key }) => props.measurements[key] !== null));
const weightChartLines = computed(() => displayTargetWeight.value === null ? ['weight'] : ['weight', 'goal']);
const bodyFatChartLines = computed(() => props.goals?.target_body_fat_percent == null ? ['bodyFat'] : ['bodyFat', 'goal']);
const weightChartConfig: ChartConfig = {
    weight: { label: 'Weight', color: 'var(--chart-1)' },
    goal: { label: 'Goal', color: 'var(--food)' },
};
const bodyFatChartConfig: ChartConfig = {
    bodyFat: { label: 'Body fat', color: 'var(--fat)' },
    goal: { label: 'Goal', color: 'var(--food)' },
};
const selectedPhotoCount = computed(() => progressPhotoPoses.filter((pose) => Boolean(selectedPhotos.value[pose])).length);
const mobileWeightChange = computed(() => {
    const readings = props.history.toSorted((a, b) => a.date.localeCompare(b.date));
    return readings.length > 1 ? Math.round((weightFromKg(readings.at(-1)!.weight_kg, props.preferences.weight_unit)! - weightFromKg(readings[0].weight_kg, props.preferences.weight_unit)!) * 10) / 10 : null;
});
const mobileFormPhotos = computed(() => sortProgressPhotos([
    ...formPhotos().filter(photo => !isProgressPhotoPose(photo.pose) || !selectedPhotos.value[photo.pose])
        .map(photo => ({...photo, draft: false, status: photo.pending ? 'Waiting to upload' : 'Saved'})),
    ...progressPhotoPoses.filter(pose => selectedPhotos.value[pose])
        .map(pose => ({id: `draft-${pose}`, pose, url: selectedPhotos.value[pose]!.preview, draft: true, status: 'Unsaved'})),
]));

function requestMetricDate(value: string | number): void {
    const date = String(value);
    metricDatePickerOpen.value = false;
    if (date === metricForm.date || metricBusy.value) return;
    if (isMobile.value && (metricForm.isDirty || selectedPhotoCount.value > 0)) {
        pendingMetricAction.value = date;
        return;
    }
    metricForm.date = date;
}

function discardMetricDraft(): void {
    const action = pendingMetricAction.value;
    pendingMetricAction.value = null;
    if (action === 'close') {
        clearSelectedPhotos();
        metricDrawerOpen.value = false;
    } else if (action !== null) metricForm.date = action;
}

function measurementFormPayload(data: Record<MeasurementKey, number | string>): Partial<Record<MeasurementKey, number | string>> {
    return Object.fromEntries(measurementFields
        .filter(({ key }) => data[key] !== '')
        .map(({ key }) => [key, measurementToCm(data[key], props.preferences.measurement_unit)])) as Partial<Record<MeasurementKey, number | string>>;
}

function photoPoseLabel(pose: string | null | undefined): string {
    return isProgressPhotoPose(pose) ? progressPhotoLabels[pose] : 'Progress photo';
}

function cachePhotos(metricId: string, photos: ProgressPhoto[]): ProgressPhoto[] {
    const sorted = sortProgressPhotos(photos);
    photoCache.value[metricId] = sorted;

    return sorted;
}

function cachedPhotos(metricId: string): ProgressPhoto[] | undefined {
    return Object.prototype.hasOwnProperty.call(photoCache.value, metricId)
        ? photoCache.value[metricId]
        : undefined;
}

function loadPhotosForMetric(metricId: string): Promise<ProgressPhoto[]> {
    const cached = cachedPhotos(metricId);

    if (cached !== undefined) {
        return Promise.resolve(cached);
    }

    const inflight = photoLoads[metricId] ?? axios.get(`/progress/body-metrics/${metricId}/photos`)
        .then(({data}) => cachePhotos(metricId, data.photos || []))
        .finally(() => {
            delete photoLoads[metricId];
        });

    photoLoads[metricId] = inflight;

    return inflight;
}

async function loadHistoryPhotos(): Promise<void> {
    await Promise.allSettled(props.history.map((metric) => loadPhotosForMetric(metric.id)));
}

const historyPhotoIds = new WeakMap<Element, string>();
let historyPhotoObserver: IntersectionObserver | undefined;
const vHistoryPhotos: ObjectDirective<HTMLElement, string> = {
    mounted(element, {value}) {
        historyPhotoIds.set(element, value);
        historyPhotoObserver ??= new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting || entry.intersectionRatio === 0) {
                    continue;
                }

                const metricId = historyPhotoIds.get(entry.target);
                if (metricId) {
                    historyPhotoObserver?.unobserve(entry.target);
                    void loadPhotosForMetric(metricId).catch(() => undefined);
                }
            }
        }, {rootMargin: '160px', threshold: 0.01});
        historyPhotoObserver.observe(element);
    },
    unmounted(element) {
        historyPhotoObserver?.unobserve(element);
        historyPhotoIds.delete(element);
    },
};

function clearSelectedPhotos(): void {
    progressPhotoPoses.forEach((pose) => {
        const photo = selectedPhotos.value[pose];

        if (photo) {
            URL.revokeObjectURL(photo.preview);
        }
    });
    selectedPhotos.value = {};
}

async function assignPhoto(pose: ProgressPhotoPose, file: File): Promise<void> {
    const existing = selectedPhotos.value[pose];

    if (existing) {
        URL.revokeObjectURL(existing.preview);
    }

    selectedPhotos.value[pose] = {file, preview: URL.createObjectURL(file), pose};
}

async function loadOverlayPhotos(): Promise<void> {
    if (!cameraOpen.value) {
        return;
    }

    const request = ++overlayRequest;
    await loadHistoryPhotos();

    if (request !== overlayRequest || !cameraOpen.value) {
        return;
    }

    overlayByPose.value = selectPoseOverlays(
        props.history.map((metric) => ({
            date: metric.date,
            photos: cachedPhotos(metric.id) ?? [],
        })),
        photoTargetMetric.value?.date ?? metricForm.date,
    );
}

function formPhotos(): ProgressPhoto[] {
    return formMetric.value ? cachedPhotos(formMetric.value.id) ?? [] : [];
}

function removeSelectedPhoto(pose: ProgressPhotoPose): void {
    const photo = selectedPhotos.value[pose];

    if (!photo) {
        return;
    }

    URL.revokeObjectURL(photo.preview);
    const next = { ...selectedPhotos.value };
    delete next[pose];
    selectedPhotos.value = next;
}

function openFormCamera(pose?: ProgressPhotoPose, startAtPose = false): void {
    chooseInitialPose.value = startAtPose;
    photoTargetMetric.value = null;
    capturingPose.value = pose ?? progressPhotoPoses.find(key => !selectedPhotos.value[key] && !formPhotos().some(photo => photo.pose === key)) ?? 'front';
    photoUploadError.value = '';
    cameraOpen.value = true;
    void loadOverlayPhotos();
}

async function savePhotoSession(photos: Partial<Record<ProgressPhotoPose, SelectedProgressPhoto>>): Promise<void> {
    clearSelectedPhotos();
    for (const pose of progressPhotoPoses) {
        if (photos[pose]) {
            await assignPhoto(pose, photos[pose].file);
        }
    }
    const metric = photoTargetMetric.value;
    if (metric && !await uploadSelectedPhotos(metric.id)) {
        return;
    }
    cameraOpen.value = false;
    photoTargetMetric.value = null;
    if (metric) {
        clearSelectedPhotos();
        await showPhotos(metric);
    } else {
        metricDrawerOpen.value = true;
    }
}

function closePhotoSession(): void {
    if (photoUploading.value) {
        return;
    }
    const metric = photoTargetMetric.value;
    cameraOpen.value = false;
    photoTargetMetric.value = null;
    photoUploadError.value = '';
    if (metric) {
        clearSelectedPhotos();
        void showPhotos(metric);
    }
}

async function uploadSelectedPhotos(metricId: string): Promise<boolean> {
    if (selectedPhotoCount.value === 0) {
        return true;
    }

    photoUploading.value = true;
    photoUploadError.value = '';

    try {
        const photos: string[] = [];
        const poses: ProgressPhotoPose[] = [];

        for (const pose of progressPhotoPoses) {
            const photo = selectedPhotos.value[pose];

            if (photo) {
                photos.push(await photoDataUrl(photo.file));
                poses.push(pose);
            }
        }

        await axios.post(`/progress/body-metrics/${metricId}/photos`, {photos, poses});
        delete photoCache.value[metricId];
        await loadPhotosForMetric(metricId);

        return true;
    } catch (error) {
        photoUploadError.value = (axios.isAxiosError(error) ? error.response?.data?.message : null)
            || 'Could not upload progress photos. Check your connection.';

        return false;
    } finally {
        photoUploading.value = false;
    }
}

function openMetricDetails(metric: BodyMetric, trigger?: EventTarget | null): void {
    metricRowTrigger = trigger && trigger instanceof HTMLElement ? trigger : null;
    viewedMetric.value = metric;
    hapticImpact();
    void loadPhotosForMetric(metric.id).catch(() => undefined);
}

function closeMetricDetails(): void {
    viewedMetric.value = null;
}

function restoreMetricFocus(event: Event): void {
    if (metricDrawerOpen.value || cameraOpen.value || photosMetric.value) return;

    if (metricRowTrigger?.isConnected && !metricRowTrigger.closest('[inert]')) {
        event.preventDefault();
        metricRowTrigger.focus({preventScroll: true});
    }
}

function openMetricDrawer(date: string = props.today, trigger?: EventTarget | null): void {
    metricRowTrigger = trigger && trigger instanceof HTMLElement ? trigger : null;
    metricForm.clearErrors();
    metricLoadError.value = '';
    photoUploadError.value = '';
    clearSelectedPhotos();
    photosExpanded.value = false;
    notesExpanded.value = false;
    metricDrawerOpen.value = true;

    if (metricForm.date !== date) {
        metricForm.date = date;
    } else {
        hydrateMetricForm(null);
        void loadMetricForDate(date);
    }
}

function closeMetricDrawer(): void {
    if (metricBusy.value) {
        return;
    }

    if (isMobile.value && (metricForm.isDirty || selectedPhotoCount.value > 0)) {
        pendingMetricAction.value = 'close';
        return;
    }
    metricDrawerOpen.value = false;
}

function saveMetric(): void {
    if (metricDateLoading.value || metricLoadError.value || metricForm.errors.date || metricBusy.value) {
        return;
    }

    metricForm.transform((data) => {
        const { chest_cm, waist_cm, hips_cm, upper_arm_cm, thigh_cm, ...progress } = data;

        return {
            ...progress,
            weight_kg: weightToKg(data.weight_kg, props.preferences.weight_unit),
            ...measurementFormPayload({ chest_cm, waist_cm, hips_cm, upper_arm_cm, thigh_cm }),
        };
    })
        .post(`/progress/body-metrics?range=${encodeURIComponent(props.range)}`, {
            preserveScroll: true,
            onSuccess: async (page) => {
                const history = (page.props.history as BodyMetric[] | undefined) ?? props.history;
                const latest = (page.props.latest as BodyMetric | null | undefined) ?? props.latest ?? null;
                const metric = history.find((entry) => entry.date === metricForm.date)
                    ?? (latest?.date === metricForm.date ? latest : null);

                if (metric && selectedPhotoCount.value > 0) {
                    const uploaded = await uploadSelectedPhotos(metric.id);

                    if (!uploaded) {
                        return;
                    }
                }

                clearSelectedPhotos();
                metricDrawerOpen.value = false;
                photoUploadError.value = '';
                void loadOverlayPhotos();
            },
        });
}

function visitRange(range: string): void {
    router.visit(`/progress?range=${range}`, { preserveScroll: true, preserveState: true });
}

function showChart(index: number): void {
    activeChart.value = index;
}

function requestDelete(metric: BodyMetric): void {
    deleteError.value = '';
    pendingDelete.value = metric;
}
function cancelDelete(): void {
    if (deleteProcessing.value) {
        return;
    }

    deleteError.value = '';
    pendingDelete.value = null;
}
function confirmDelete(): void {
    const metric = pendingDelete.value;

    if (!metric || deleteProcessing.value) {
        return;
    }

    deleteProcessing.value = true;
    deleteError.value = '';

    router.delete(`/progress/body-metrics/${metric.id}?range=${encodeURIComponent(props.range)}`, {
        preserveScroll: true,
        onSuccess: () => {
            pendingDelete.value = null;
            if (viewedMetric.value?.id === metric.id) closeMetricDetails();
        },
        onError: () => {
            deleteError.value = 'Couldn’t delete this progress item. Try again.';
        },
        onFinish: () => {
            deleteProcessing.value = false;

            if (pendingDelete.value && !deleteError.value) {
                deleteError.value = 'Couldn’t delete this progress item. Try again.';
            }
        },
    });
}

function requestPhotoDelete(photo: ProgressPhoto): void {
    deleteError.value = '';
    pendingPhotoDelete.value = photo;
}
function cancelPhotoDelete(): void {
    if (deleteProcessing.value) {
        return;
    }

    deleteError.value = '';
    pendingPhotoDelete.value = null;
}
async function confirmPhotoDelete(): Promise<void> {
    const metric = photosMetric.value;
    const photo = pendingPhotoDelete.value;

    if (!metric || !photo || photo.pending || deleteProcessing.value) {
        return;
    }

    deleteProcessing.value = true;
    deleteError.value = '';
    photoUploadError.value = '';

    try {
        await axios.delete(`/progress/body-metrics/${metric.id}/photos/${encodeURIComponent(photo.id)}`);
        remotePhotos.value = remotePhotos.value.filter((entry) => entry.id !== photo.id);
        photoCache.value[metric.id] = remotePhotos.value;
        pendingPhotoDelete.value = null;
        void loadOverlayPhotos();
    } catch (error) {
        deleteError.value = (axios.isAxiosError(error) ? error.response?.data?.message : null)
            || 'Could not delete the progress photo. Check your connection.';
    } finally {
        deleteProcessing.value = false;
    }
}

function openPhotos(metric: BodyMetric, event?: Event, trigger?: HTMLElement, photoId = ''): void {
    if (isMobile.value) {
        event?.preventDefault();
        event?.stopPropagation();
        mobilePhotos.value?.showDate(metric.date, photoId);
        return;
    }
    viewingPhotoId.value = photoId;
    event?.preventDefault();
    event?.stopPropagation();
    hapticImpact();
    photoTrigger = trigger ?? (event?.currentTarget instanceof HTMLElement ? event.currentTarget : null);

    window.setTimeout(() => {
        void showPhotos(metric);
    }, 0);
}

async function showPhotos(metric: BodyMetric): Promise<void> {
    photosMetric.value = metric;
    const cached = cachedPhotos(metric.id);
    remotePhotos.value = cached ?? [];
    const request = ++photoRequest;
    if (isMobile.value) void loadHistoryPhotos();
    remotePhotosLoading.value = cached === undefined;

    try {
        const photos = await loadPhotosForMetric(metric.id);

        if (request === photoRequest) {
            remotePhotos.value = photos;
            photoUploadError.value = '';
        }
    } catch {
        if (request === photoRequest) {
            photoUploadError.value = 'Could not load progress photos. Check your connection and try again.';
        }
    } finally {
        if (request === photoRequest) {
            remotePhotosLoading.value = false;
        }
    }
}

function retakeRemotePhoto(photo: ProgressPhoto): void {
    if (isProgressPhotoPose(photo.pose)) {
        addPhotosForMetric(photo.pose);
    }
}

function addPhotosForMetric(pose?: ProgressPhotoPose): void {
    if (isMobile.value && metricDrawerOpen.value) {
        closePhotos();
        openFormCamera(pose, Boolean(pose));
        return;
    }
    const metric = photosMetric.value;
    if (!metric || photoUploading.value) {
        return;
    }
    clearSelectedPhotos();
    photoTargetMetric.value = metric;
    chooseInitialPose.value = Boolean(pose);
    capturingPose.value = pose ?? progressPhotoPoses.find(key => !remotePhotos.value.some(photo => photo.pose === key)) ?? 'front';
    photoUploadError.value = '';
    cameraOpen.value = true;
    closePhotos();
    void loadOverlayPhotos();
}

function closePhotos(): void {
    photoRequest++;
    photosMetric.value = null;
    remotePhotos.value = [];
    remotePhotosLoading.value = false;

    if (!cameraOpen.value) {
        photoTrigger?.focus();
    }

    photoTrigger = null;
}

function hydrateMetricForm(metric: BodyMetric | null): void {
    formMetric.value = metric;
    if (metric) {
        void loadPhotosForMetric(metric.id).catch(() => undefined);
    }
    editingMetric.value = metric !== null;
    metricForm.weight_kg = metric ? weightFromKg(metric.weight_kg, props.preferences.weight_unit) ?? '' : '';
    metricForm.body_fat_percent = metric?.body_fat_percent ?? '';
    metricForm.chest_cm = metric ? measurementFromCm(metric.chest_cm, props.preferences.measurement_unit) ?? '' : '';
    metricForm.waist_cm = metric ? measurementFromCm(metric.waist_cm, props.preferences.measurement_unit) ?? '' : '';
    metricForm.hips_cm = metric ? measurementFromCm(metric.hips_cm, props.preferences.measurement_unit) ?? '' : '';
    metricForm.upper_arm_cm = metric ? measurementFromCm(metric.upper_arm_cm, props.preferences.measurement_unit) ?? '' : '';
    metricForm.thigh_cm = metric ? measurementFromCm(metric.thigh_cm, props.preferences.measurement_unit) ?? '' : '';
    metricForm.notes = metric?.notes ?? '';
    metricForm.defaults();
}

async function loadMetricForDate(date: string): Promise<void> {
    const request = ++metricDateRequest;

    if (!date || date > props.today) {
        metricDateLoading.value = false;
        metricLoadError.value = '';
        metricForm.setError('date', date ? 'Choose today or an earlier date.' : 'Choose a date.');

        return;
    }

    const metric = props.history.find((entry) => entry.date === date)
        ?? (props.latest?.date === date ? props.latest : null);
    const dateIsLoaded = props.range === 'all'
        || (date >= props.range_start && date <= props.range_end);

    if (metric || dateIsLoaded) {
        hydrateMetricForm(metric);
        metricDateLoading.value = false;
        metricLoadError.value = '';
        metricForm.clearErrors('date');
        void loadOverlayPhotos();

        return;
    }

    metricDateLoading.value = true;

    try {
        const params = new URLSearchParams({date});
        const {data} = await axios.get(`/progress/body-metrics/by-date?${params.toString()}`);

        if (request === metricDateRequest) {
            hydrateMetricForm(data.metric ?? null);
            metricLoadError.value = '';
            metricForm.clearErrors('date');
        }
    } catch (error) {
        if (request === metricDateRequest) {
            const dateError = axios.isAxiosError(error) && error.response?.status === 422
                ? responseErrorMessage(error, 'date', '')
                : null;

            if (typeof dateError === 'string' && dateError) {
                metricForm.setError('date', dateError);
                metricLoadError.value = '';
            } else {
                metricLoadError.value = 'Could not load that check-in. Check your connection before editing.';
            }
        }
    } finally {
        if (request === metricDateRequest) {
            metricDateLoading.value = false;
            void loadOverlayPhotos();
        }
    }
}

watch(() => metricForm.date, (date) => {
    metricForm.clearErrors();
    metricLoadError.value = '';
    hydrateMetricForm(null);
    clearSelectedPhotos();
    void loadMetricForDate(date);
});

onUnmounted(() => {
    historyPhotoObserver?.disconnect();
    overlayRequest++;
    metricDateRequest++;
    clearSelectedPhotos();
});
</script>

<template>
    <Head title="Progress" />
    <section class="progress-page @container mx-auto w-full max-w-4xl space-y-6">
        <PageHeader>
            Progress
            <template #actions>
                <Button type="button" size="sm" aria-label="Log measurement" aria-haspopup="dialog" :aria-expanded="metricDrawerOpen" @click="openMetricDrawer()">
                    <Plus weight="regular" :size="17" aria-hidden="true" />Log
                </Button>
            </template>
        </PageHeader>

        <ProgressColumns :columns="progressColumns" :has-latest="Boolean(latest)">
            <template #summary>
                <section v-if="latest" aria-label="Latest measurements" class="min-w-0 space-y-4">
                    <h2 class="text-sm font-medium">Latest measurements</h2>
                    <dl class="grid grid-cols-2 gap-5">
                        <div class="min-w-0" :class="{'col-span-2': preferences.weight_unit === 'st_lb'}">
                            <dt class="text-xs text-muted-foreground">Weight</dt>
                            <dd class="mt-1 text-4xl font-semibold tracking-tight tabular-nums">{{ preferences.weight_unit === 'st_lb' ? formatWeight(latestWeight, preferences.weight_unit) : formatBodyValue(latestWeight) }}<span v-if="preferences.weight_unit !== 'st_lb'" class="ml-1 text-sm font-normal text-muted-foreground">{{ preferences.weight_unit }}</span></dd>
                            <p v-if="isMobile && mobileWeightChange !== null" class="mt-2 text-xs tabular-nums text-muted-foreground">{{ mobileWeightChange > 0 ? '+' : '' }}{{ formatWeight(mobileWeightChange, preferences.weight_unit) }} · {{ range === 'all' ? 'all time' : `${range} days` }}</p>
                        </div>
                        <div class="min-w-0" :class="preferences.weight_unit === 'st_lb' ? 'col-span-2' : 'border-l border-border pl-5'">
                            <dt class="text-xs text-muted-foreground">Body fat</dt>
                            <dd class="mt-1 text-4xl font-semibold tracking-tight tabular-nums">{{ latest.body_fat_percent ?? '—' }}<span v-if="latest.body_fat_percent !== null" class="ml-1 text-sm font-normal text-muted-foreground">%</span></dd>
                        </div>
                    </dl>
                    <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                        <p class="text-xs text-muted-foreground">{{ formatDisplayDate(latest.date, {weekday: 'short'}) }}</p>
                        <Link href="/settings/goals" class="inline-flex min-h-11 items-center text-xs font-medium">
                            <template v-if="displayTargetWeight !== null">Target {{ formatWeight(displayTargetWeight, preferences.weight_unit) }}</template>
                            <template v-else>Set target weight</template>
                        </Link>
                    </div>
                </section>
                <div v-else class="space-y-2 py-10 text-center">
                    <h2 class="text-lg font-semibold tracking-tight">No measurements yet</h2>
                    <p class="text-sm text-muted-foreground">Log your weight to start tracking changes.</p>
                </div>
            </template>
            <template #trends>
                <section v-if="latest" class="min-w-0 space-y-4 @3xl:rounded-2xl @3xl:bg-muted/40 @3xl:p-5" aria-label="Trends">
                    <div class="flex flex-wrap items-center justify-between gap-3">
                        <Tabs
                            v-if="hasBodyFatChart"
                            :model-value="activeChart"
                            :options="[{value: 0, label: 'Weight'}, {value: 1, label: 'Body fat'}]"
                            label="Trend chart"
                            @update:model-value="showChart"
                        />
                        <h2 v-else class="card-title">Weight</h2>
                        <Select :model-value="range" name="range" class="w-32 shrink-0" @update:model-value="value => visitRange(String(value))">
                            <SelectTrigger aria-label="Trend date range" class="data-[size=default]:h-11 gap-2 rounded-xl border-0 bg-muted px-3 text-sm dark:bg-muted">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent align="end">
                                <SelectItem v-for="option in rangeOptions" :key="option.key" :value="option.key">{{ option.label }}</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <p v-if="!hasHistory" class="py-10 text-center text-sm text-muted-foreground">No measurements in this period. Choose a longer date range to see earlier entries.</p>
                    <div v-else-if="activeChart === 0 || !hasBodyFatChart" class="min-h-56" role="group" aria-label="Weight chart">
                        <ProgressTrendChart
                            :key="`weight-${range}`"
                            :data="weightChartData"
                            :config="weightChartConfig"
                            :x-domain="chartDomain"
                            :lines="weightChartLines"
                            :dashed="['goal']"
                            :value-suffix="preferences.weight_unit === 'st_lb' ? '' : ` ${preferences.weight_unit}`"
                            :value-formatter="preferences.weight_unit === 'st_lb' ? value => formatWeight(value, preferences.weight_unit) : undefined"
                        />
                    </div>
                    <div v-else class="min-h-56" role="group" aria-label="Body fat chart">
                        <ProgressTrendChart
                            :key="`body-fat-${range}`"
                            :data="bodyFatChartData"
                            :config="bodyFatChartConfig"
                            :x-domain="chartDomain"
                            :lines="bodyFatChartLines"
                            :dashed="['goal']"
                            value-suffix="%"
                        />
                    </div>
                </section>
            </template>
            <template #details>
                <template v-if="latest">
                    <div class="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-sm">
                        <p class="text-muted-foreground">BMI <span class="ml-1 font-semibold tabular-nums text-foreground">{{ currentBmi ?? '—' }}</span></p>
                        <Link v-if="!displayHeight" href="/settings/body-profile" class="inline-flex min-h-11 items-center text-xs underline underline-offset-2">Set height</Link>
                        <p v-else class="text-xs text-muted-foreground">Height {{ formatBodyValue(displayHeight) }} {{ preferences.height_unit }}</p>
                    </div>
                    <p v-if="energy" class="text-xs leading-relaxed text-muted-foreground">
                        Estimated daily energy <span class="font-medium tabular-nums text-foreground">{{ energy.tdee.toLocaleString() }} kcal</span> · BMR {{ energy.bmr.toLocaleString() }} kcal
                    </p>
                </template>
                <MobileProgressPhotos v-if="isMobile" ref="mobilePhotos" :today="today" />

                <BodyMeasurements
                    v-if="hasMeasurements"
                    :history="history"
                    :measurements="measurements"
                    :unit="preferences.measurement_unit"
                    :range="range"
                    :x-domain="chartDomain"
                />
            </template>
            <template #history>
                <section v-if="hasHistory" class="space-y-5">
                    <h2 class="card-title">History</h2>
                    <section v-for="month in historyMonths" :key="month.key" class="t-acc" :data-open="!collapsedHistoryMonths.has(month.key)" :aria-labelledby="`history-${month.key}`">
                        <h3 :id="`history-${month.key}`" class="text-sm font-semibold">
                            <button type="button" class="flex min-h-11 w-full items-center justify-between gap-3 text-left" :aria-expanded="!collapsedHistoryMonths.has(month.key)" :aria-controls="`history-entries-${month.key}`" @click="toggleHistoryMonth(month.key)">
                                <span>{{ month.label }}</span>
                                <CaretDown weight="regular" :size="16" class="t-acc-chevron shrink-0 text-muted-foreground" aria-hidden="true" />
                            </button>
                        </h3>
                        <div :id="`history-entries-${month.key}`" class="t-acc-panel -mx-4" :inert="collapsedHistoryMonths.has(month.key)" :aria-hidden="collapsedHistoryMonths.has(month.key)">
                            <div class="t-acc-panel-inner">
                                <div class="divide-y divide-border border-t border-border">
                                    <SwipeActions v-for="metric in month.metrics" :key="metric.id" :label="`measurements on ${metric.date}`" class="sm:rounded-none">
                                        <template #default>
                                            <div v-history-photos="metric.id" class="flex min-w-0 flex-1 items-center gap-3 px-4 py-3">
                                                <button type="button" class="min-h-12 min-w-0 flex-1 text-left" :aria-label="`View progress update from ${metric.date}`" aria-haspopup="dialog" @click="openMetricDetails(metric, $event.currentTarget)">
                                                    <span class="block text-xs text-muted-foreground">{{ formatDisplayDate(metric.date, {weekday: 'short', year: false}) }}</span>
                                                    <span class="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 tabular-nums">
                                                        <span class="text-base font-semibold">{{ preferences.weight_unit === 'st_lb' ? formatWeight(weightFromKg(metric.weight_kg, preferences.weight_unit), preferences.weight_unit) : formatBodyValue(weightFromKg(metric.weight_kg, preferences.weight_unit)) }}<span v-if="preferences.weight_unit !== 'st_lb'" class="ml-1 text-xs font-normal text-muted-foreground">{{ preferences.weight_unit }}</span></span>
                                                        <span v-if="metric.body_fat_percent !== null" class="text-xs text-muted-foreground">{{ metric.body_fat_percent }}% body fat</span>
                                                    </span>
                                                </button>
                                                <button
                                                    v-if="photoCache[metric.id]?.length"
                                                    type="button"
                                                    class="relative size-12 shrink-0 overflow-hidden rounded-lg bg-muted"
                                                    :aria-label="`View ${photoCache[metric.id].length} progress ${photoCache[metric.id].length === 1 ? 'photo' : 'photos'} from ${metric.date}`"
                                                    @click.stop="openPhotos(metric, $event)"
                                                >
                                                    <img :src="photoCache[metric.id][0].url" :alt="photoPoseLabel(photoCache[metric.id][0].pose)" width="48" height="48" loading="lazy" class="size-full object-cover">
                                                    <span v-if="photoCache[metric.id].length > 1" class="absolute right-0 bottom-0 rounded-tl-md bg-foreground/80 px-1.5 text-[10px] leading-4 font-medium text-background" aria-hidden="true">{{ photoCache[metric.id].length }}</span>
                                                </button>
                                            </div>
                                        </template>
                                        <template #menu="{ trigger, close, run }">
                                            <DropdownMenuItem @select="run(() => openMetricDrawer(metric.date, trigger))"><Pencil weight="regular" :size="20" aria-hidden="true" />Edit measurements</DropdownMenuItem>
                                            <DropdownMenuItem @select="run(() => { openPhotos(metric, undefined, trigger); close(); })"><ImageIcon weight="regular" :size="20" aria-hidden="true" />View progress photos</DropdownMenuItem>
                                            <DropdownMenuItem variant="destructive" @select="run(() => requestDelete(metric))"><Trash2 weight="regular" :size="20" aria-hidden="true" />Delete</DropdownMenuItem>
                                        </template>
                                        <template #actions="{ trigger, close, drawer, run }">
                                            <Button type="button" variant="surface" :size="drawer ? 'default' : 'icon'" :class="drawer ? 'w-full justify-start' : ''" :aria-label="`Edit measurements for ${metric.date}`" aria-haspopup="dialog" @click="run(() => openMetricDrawer(metric.date, trigger))">
                                                <Pencil weight="regular" :size="20" aria-hidden="true" />
                                                <span v-if="drawer">Edit measurements</span>
                                            </Button>
                                            <Button type="button" variant="surface" :size="drawer ? 'default' : 'icon'" :class="drawer ? 'w-full justify-start' : ''" :aria-label="`View progress photos for ${metric.date}`" @click="run(() => { openPhotos(metric, $event, trigger); close(); })">
                                                <ImageIcon weight="regular" :size="20" aria-hidden="true" />
                                                <span v-if="drawer">View progress photos</span>
                                            </Button>
                                            <Button type="button" variant="destructive" :size="drawer ? 'default' : 'icon'" :class="drawer ? 'w-full justify-start' : ''" :aria-label="`Remove progress item from ${metric.date}`" @click="run(() => requestDelete(metric))">
                                                <Trash2 weight="regular" :size="20" aria-hidden="true" />
                                                <span v-if="drawer">Delete</span>
                                            </Button>
                                        </template>
                                    </SwipeActions>
                                </div>
                            </div>
                        </div>
                    </section>
                </section>
            </template>
        </ProgressColumns>

        <ProgressDetailsSheet
            :metric="viewedMetric"
            :weight-unit="preferences.weight_unit"
            :measurement-unit="preferences.measurement_unit"
            :photo-count="viewedMetric ? photoCache[viewedMetric.id]?.length ?? 0 : 0"
            @close="closeMetricDetails"
            @close-auto-focus="restoreMetricFocus"
            @edit="openMetricDrawer($event.date, metricRowTrigger)"
            @photos="openPhotos($event, undefined, metricRowTrigger ?? undefined)"
            @delete="requestDelete"
        />
        <AppSheet
            :open="metricDrawerOpen && !cameraOpen && !(isMobile && photosMetric)"
            variant="drawer"
            viewport
            labelled-by="log-measurement-title"
            :title="metricTitle"
            description="Record weight, body measurements, and progress photos."
            :dismissible="!metricBusy && pendingMetricAction === null"
            class="measurement-drawer px-5 sm:max-w-2xl"
            @close="closeMetricDrawer"
            @close-auto-focus="restoreMetricFocus"
        >
            <header class="mb-3 flex shrink-0 items-center justify-between gap-3">
                <h2 id="log-measurement-title" class="text-xl font-semibold tracking-tight outline-none" tabindex="-1">{{ metricTitle }}</h2>
                <CloseButton :aria-label="`Close ${metricTitle.toLowerCase()}`" :disabled="metricBusy" @click="closeMetricDrawer" />
            </header>
            <form class="-mx-5 grid h-0 min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] overflow-hidden" aria-label="Measurement" @submit.prevent="saveMetric" v-form-feedback="metricForm">
                <div data-measurement-scroll class="min-h-0 overflow-y-auto overscroll-contain px-5">
                    <div class="mb-5">
                        <div class="flex items-center justify-between gap-3">
                            <span id="metric-date-label" class="text-sm font-medium">Date</span>
                            <Popover v-model:open="metricDatePickerOpen">
                                <PopoverTrigger as-child>
                                    <Button id="metric-date" type="button" variant="surface" class="h-11 w-48 justify-center rounded-xl text-center font-normal" :disabled="metricBusy" aria-labelledby="metric-date-label metric-date" :aria-invalid="Boolean(metricForm.errors.date)" :aria-describedby="metricForm.errors.date ? 'metric-date-error' : undefined">
                                        {{ metricDateFormatter.format(parseLocalDate(metricForm.date)) }}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent align="end" class="w-auto p-2">
                                    <Calendar :model-value="parseDate(metricForm.date)" :max-value="parseDate(today)" layout="month-and-year" @update:model-value="value => value && requestMetricDate(value.toString())" />
                                </PopoverContent>
                            </Popover>
                        </div>
                        <p v-if="metricForm.errors.date" id="metric-date-error" class="mt-1 text-sm text-destructive" role="alert">{{ metricForm.errors.date }}</p>
                    </div>
                    <p v-if="metricDateLoading" class="mb-3 text-sm text-muted-foreground" role="status">Loading this check-in…</p>
                    <div v-if="metricLoadError" class="mb-4 space-y-2">
                        <p class="text-sm text-destructive" role="alert">{{ metricLoadError }}</p>
                        <Button type="button" variant="surface" :disabled="metricDateLoading" @click="loadMetricForDate(metricForm.date)">Retry loading check-in</Button>
                    </div>
                    <fieldset :disabled="metricDateLoading || Boolean(metricLoadError) || Boolean(metricForm.errors.date) || metricBusy" class="min-w-0">
                        <div class="mb-6 grid grid-cols-2 gap-3 max-[360px]:grid-cols-1">
                            <div class="min-w-0 rounded-2xl bg-muted p-3" :class="{'col-span-full': preferences.weight_unit === 'st_lb'}">
                                <div class="flex items-center justify-between gap-2">
                                    <label for="metric-weight" class="field-label">Weight</label>
                                    <span class="text-xs text-muted-foreground">{{ weightUnitLabel(preferences.weight_unit) }}</span>
                                </div>
                                <StonesPoundsInput v-if="preferences.weight_unit === 'st_lb'" id="metric-weight" name="weight_kg" :model-value="metricForm.weight_kg" :starting-value="weightFromKg(latest?.weight_kg, preferences.weight_unit)" :max="weightMaximum" :invalid="Boolean(metricForm.errors.weight_kg)" :described-by="metricForm.errors.weight_kg ? 'metric-weight-error' : undefined" class="mt-2" @update:model-value="value => updateMetricNumber('weight_kg', value === '' ? undefined : value)" />
                                <NumberField v-else id="metric-weight" :model-value="metricForm.weight_kg === '' ? null : Number(metricForm.weight_kg)" :starting-value="weightFromKg(latest?.weight_kg, preferences.weight_unit) ?? undefined" :min="weightMinimum" :max="weightMaximum" :step="0.1" :step-snapping="false" :format-options="{useGrouping: false, maximumFractionDigits: 1}" :focus-on-change="false" disable-wheel-change name="weight_kg" class="mt-1" @update:model-value="value => updateMetricNumber('weight_kg', value)">
                                    <div class="relative -mx-3">
                                        <NumberFieldDecrement class="flex size-11 items-center justify-center p-0" aria-label="Decrease weight" />
                                        <NumberFieldInput class="h-12 border-0 bg-transparent px-11 text-2xl font-semibold tabular-nums disabled:bg-transparent md:text-2xl dark:bg-transparent dark:disabled:bg-transparent" :placeholder="isMobile ? previousWeight || '—' : previousWeight" :aria-label="`Weight ${preferences.weight_unit}`" :aria-invalid="Boolean(metricForm.errors.weight_kg)" :aria-describedby="metricForm.errors.weight_kg ? 'metric-weight-error' : undefined" />
                                        <NumberFieldIncrement class="flex size-11 items-center justify-center p-0" aria-label="Increase weight" />
                                    </div>
                                </NumberField>
                                <span v-if="metricForm.errors.weight_kg" id="metric-weight-error" class="mt-1 block text-sm text-destructive" role="alert">{{ metricForm.errors.weight_kg }}</span>
                            </div>
                            <div class="min-w-0 rounded-2xl bg-muted p-3">
                                <div class="flex items-center justify-between gap-2">
                                    <label for="metric-body-fat" class="field-label">Body fat</label>
                                    <span class="text-xs text-muted-foreground">%</span>
                                </div>
                                <NumberField id="metric-body-fat" :model-value="metricForm.body_fat_percent == null || metricForm.body_fat_percent === '' ? null : Number(metricForm.body_fat_percent)" :starting-value="latest?.body_fat_percent ?? undefined" :min="1" :max="80" :step="0.1" :step-snapping="false" :format-options="{useGrouping: false, maximumFractionDigits: 1}" :focus-on-change="false" disable-wheel-change name="body_fat_percent" class="mt-1" @update:model-value="value => updateMetricNumber('body_fat_percent', value)">
                                    <div class="relative -mx-3">
                                        <NumberFieldDecrement class="flex size-11 items-center justify-center p-0" aria-label="Decrease body fat" />
                                        <NumberFieldInput class="h-12 border-0 bg-transparent px-11 text-2xl font-semibold tabular-nums disabled:bg-transparent md:text-2xl dark:bg-transparent dark:disabled:bg-transparent" :placeholder="String(latest?.body_fat_percent ?? '—')" aria-label="Body fat %" :aria-invalid="Boolean(metricForm.errors.body_fat_percent)" :aria-describedby="metricForm.errors.body_fat_percent ? 'metric-body-fat-error' : undefined" />
                                        <NumberFieldIncrement class="flex size-11 items-center justify-center p-0" aria-label="Increase body fat" />
                                    </div>
                                </NumberField>
                                <span v-if="metricForm.errors.body_fat_percent" id="metric-body-fat-error" class="mt-1 block text-sm text-destructive" role="alert">{{ metricForm.errors.body_fat_percent }}</span>
                            </div>
                        </div>
                        <section class="@container" aria-labelledby="metric-measurements-title">
                            <div class="mb-1 flex items-center justify-between gap-3">
                                <h3 id="metric-measurements-title" class="text-sm font-semibold">Body measurements</h3>
                                <span class="text-xs text-muted-foreground">{{ preferences.measurement_unit }}</span>
                            </div>
                            <div class="grid gap-x-6 @lg:grid-cols-2">
                            <div v-for="field in measurementFields" :key="field.key" class="min-w-0 py-1.5">
                                <div class="flex min-h-12 items-center justify-between gap-4">
                                    <div class="min-w-0"><label :for="`metric-${field.key}`" class="field-label text-foreground">{{ field.label }}</label></div>
                                    <NumberField
                                        :id="`metric-${field.key}`"
                                        :model-value="metricForm[field.key] === '' ? null : Number(metricForm[field.key])"
                                        :starting-value="measurementFromCm(measurements[field.key]?.value_cm, preferences.measurement_unit) ?? undefined"
                                        :min="preferences.measurement_unit === 'cm' ? 1 : 0.4"
                                        :max="preferences.measurement_unit === 'cm' ? 500 : 196.9"
                                        :step="0.1"
                                        :step-snapping="false"
                                        :format-options="{useGrouping: false, maximumFractionDigits: 1}"
                                        :focus-on-change="false"
                                        disable-wheel-change
                                        class="w-44 shrink-0 sm:w-40"
                                        :name="field.key"
                                        @update:model-value="value => updateMetricNumber(field.key, value)"
                                    >
                                        <div class="relative min-w-0 rounded-xl bg-muted">
                                            <NumberFieldDecrement class="size-12" :aria-label="`Decrease ${field.label.toLowerCase()}`" />
                                            <NumberFieldInput class="h-12 border-0 bg-transparent px-12 text-base font-medium tabular-nums disabled:bg-transparent dark:bg-transparent dark:disabled:bg-transparent" :placeholder="String(measurementFromCm(measurements[field.key]?.value_cm, preferences.measurement_unit) ?? '—')" :aria-label="`${field.label} ${preferences.measurement_unit}`" :aria-invalid="Boolean(metricForm.errors[field.key])" :aria-describedby="metricForm.errors[field.key] ? `metric-${field.key}-error` : undefined" />
                                            <NumberFieldIncrement class="size-12" :aria-label="`Increase ${field.label.toLowerCase()}`" />
                                        </div>
                                    </NumberField>
                                </div>
                                <p v-if="metricForm.errors[field.key]" :id="`metric-${field.key}-error`" class="mt-1 text-sm text-destructive" role="alert">{{ metricForm.errors[field.key] }}</p>
                            </div>
                            </div>
                        </section>
                        <div v-if="!isMobile" class="t-acc -mx-5 mt-4 border-t border-border px-5" :data-open="photosExpanded">
                            <button type="button" class="flex min-h-14 w-full items-center justify-between gap-3 text-left text-sm font-semibold" :aria-expanded="photosExpanded" aria-controls="metric-progress-photos" @click="toggleMetricSection('photos')">
                                <span class="text-sm font-semibold text-foreground">Progress photos</span>
                                <span class="flex items-center gap-2">
                                    <span v-if="isMobile ? mobileFormPhotos.length : selectedPhotoCount" class="text-xs font-normal text-muted-foreground">{{ isMobile ? `${mobileFormPhotos.length} ${mobileFormPhotos.length === 1 ? 'photo' : 'photos'}` : `${selectedPhotoCount} added` }}</span>
                                    <CaretDown weight="regular" :size="16" class="t-acc-chevron text-muted-foreground" aria-hidden="true" />
                                </span>
                            </button>
                            <div id="metric-progress-photos" ref="photosPanel" class="t-acc-panel" :inert="!photosExpanded" :aria-hidden="!photosExpanded">
                                <div class="t-acc-panel-inner">
                                    <div v-if="isMobile && mobileFormPhotos.length" class="grid grid-cols-3 gap-3 pb-3" aria-label="Saved and selected progress photos">
                                        <figure v-for="photo in mobileFormPhotos" :key="photo.id" class="min-w-0 space-y-1">
                                            <button type="button" class="block aspect-[3/4] w-full overflow-hidden rounded-xl bg-muted" :aria-label="`${photo.draft ? 'Review selected' : 'View saved'} ${photoPoseLabel(photo.pose).toLowerCase()} photo`" @click="photo.draft && isProgressPhotoPose(photo.pose) ? openFormCamera(photo.pose) : formMetric && showPhotos(formMetric)"><img :src="photo.url" :alt="photoPoseLabel(photo.pose)" class="size-full object-contain"></button>
                                            <figcaption class="text-center text-xs text-muted-foreground">{{ photoPoseLabel(photo.pose) }} · {{ photo.status }}</figcaption>
                                            <Button v-if="photo.draft && isProgressPhotoPose(photo.pose)" variant="ghost" size="sm" class="w-full" :aria-label="`Remove ${photo.pose} photo`" @click="removeSelectedPhoto(photo.pose)">Remove</Button>
                                        </figure>
                                    </div>
                                    <div v-if="!isMobile && selectedPhotoCount" aria-label="Progress photo poses" class="grid grid-cols-3 gap-3 pb-3">
                                        <div v-for="pose in progressPhotoPoses" :key="pose" class="min-w-0 space-y-1">
                                            <button type="button" class="flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-xl bg-muted text-muted-foreground" :aria-label="selectedPhotos[pose] ? `Retake ${progressPhotoLabels[pose].toLowerCase()} photo` : progressPhotoCaptureLabels[pose]" @click="openFormCamera(pose)">
                                                <img v-if="selectedPhotos[pose]" :src="selectedPhotos[pose].preview" :alt="`${progressPhotoLabels[pose]} progress`" class="h-full w-full object-contain">
                                                <Plus v-else weight="regular" :size="20" aria-hidden="true" />
                                            </button>
                                            <p class="text-center text-xs text-muted-foreground">{{ progressPhotoLabels[pose] }}</p>
                                            <Button v-if="selectedPhotos[pose]" type="button" size="sm" variant="ghost" class="w-full px-1 text-xs" :aria-label="`Remove ${progressPhotoLabels[pose].toLowerCase()} photo`" @click="removeSelectedPhoto(pose)">Remove</Button>
                                        </div>
                                    </div>
                                    <Button type="button" variant="surface" class="mb-3 w-full" @click="openFormCamera()"><Camera :size="20" aria-hidden="true" />{{ selectedPhotoCount ? 'Continue photo session' : isMobile && mobileFormPhotos.length ? 'Add or retake photos' : 'Add photos' }}</Button>
                                </div>
                            </div>
                        </div>
                        <p v-if="photoUploadError" class="mb-3 text-sm text-destructive" role="alert">{{ photoUploadError }}</p>
                        <div class="t-acc -mx-5 border-t border-border px-5" :data-open="notesExpanded || Boolean(metricForm.errors.notes)">
                            <button type="button" class="flex min-h-14 w-full items-center justify-between gap-3 text-left text-sm font-semibold" :aria-expanded="notesExpanded || Boolean(metricForm.errors.notes)" aria-controls="metric-notes" @click="toggleMetricSection('notes')">
                                <span>Notes</span>
                                <span class="flex min-w-0 items-center gap-2">
                                    <span v-if="metricForm.notes" class="max-w-40 truncate text-xs font-normal text-muted-foreground">{{ metricForm.notes }}</span>
                                    <CaretDown weight="regular" :size="16" class="t-acc-chevron shrink-0 text-muted-foreground" aria-hidden="true" />
                                </span>
                            </button>
                            <div id="metric-notes" ref="notesPanel" class="t-acc-panel" :inert="!(notesExpanded || metricForm.errors.notes)" :aria-hidden="!(notesExpanded || metricForm.errors.notes)">
                                <div class="t-acc-panel-inner">
                                    <label class="block pb-3">
                                        <span class="sr-only">Notes</span>
                                        <Textarea v-model="metricForm.notes" rows="3" maxlength="1000" class="resize-none" :aria-invalid="Boolean(metricForm.errors.notes)" :aria-describedby="metricForm.errors.notes ? 'metric-notes-error' : undefined" @update:model-value="metricForm.clearErrors('notes')" name="notes" />
                                    </label>
                                </div>
                            </div>
                        </div>
                        <p v-if="metricForm.errors.notes" id="metric-notes-error" class="text-sm text-destructive" role="alert">{{ metricForm.errors.notes }}</p>
                    </fieldset>
                </div>
                <footer data-measurement-footer :data-mobile-measurement-footer="isMobile || undefined" class="shrink-0 border-t border-border bg-popover px-5 pt-3 pb-(--drawer-bottom-padding)">
                    <Button type="submit" class="w-full" :disabled="metricDateLoading || Boolean(metricLoadError) || Boolean(metricForm.errors.date)" :loading="metricBusy" :loading-label="photoUploading ? 'Uploading photos…' : 'Saving measurement…'">{{ editingMetric ? 'Save changes' : 'Add measurement' }}</Button>
                </footer>
            </form>
        </AppSheet>

        <AppSheet
            :open="photosMetric !== null && !isMobile"
            variant="drawer"
            labelled-by="progress-photos-title"
            title="Progress photos"
            description="Review or add photos for this progress measurement."
            @close="closePhotos"
        >
            <div class="mb-4 flex justify-between gap-3">
                <h2 id="progress-photos-title" class="text-xl font-semibold tracking-tight">
                    Photos · {{ photosMetric?.date }}
                </h2>
                <CloseButton aria-label="Close" @click="closePhotos" />
            </div>
            <div v-if="remotePhotosLoading" class="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <LoaderCircle weight="regular" :size="16" class="animate-spin" />
                Loading progress photos…
            </div>
            <div v-else-if="remotePhotos.length" class="grid grid-cols-3 gap-2">
                <figure v-for="photo in remotePhotos" :key="photo.id" class="relative space-y-1">
                    <button v-if="isProgressPhotoPose(photo.pose)" type="button" class="block w-full" :aria-label="`Retake ${photoPoseLabel(photo.pose).toLowerCase()} photo`" @click="retakeRemotePhoto(photo)">
                        <img :src="photo.url" :alt="photoPoseLabel(photo.pose)" class="aspect-[3/4] w-full rounded-xl bg-muted object-contain">
                    </button>
                    <img v-else :src="photo.url" :alt="photoPoseLabel(photo.pose)" class="aspect-[3/4] w-full rounded-xl bg-muted object-contain">
                    <Button
                        v-if="!photo.pending"
                        type="button"
                        variant="destructive"
                        size="icon-sm"
                        class="absolute right-1 top-1 rounded-full"
                        :aria-label="`Delete ${photoPoseLabel(photo.pose).toLowerCase()} photo`"
                        @click="requestPhotoDelete(photo)"
                    >
                        <Trash2 :size="15" />
                    </Button>
                    <figcaption class="text-center text-xs text-muted-foreground">{{ photoPoseLabel(photo.pose) }}</figcaption>
                </figure>
            </div>
            <div v-if="!remotePhotosLoading" class="space-y-3" :class="remotePhotos.length ? 'mt-4' : ''">
                <p v-if="remotePhotos.length === 0" class="text-sm text-muted-foreground">No photos for this measurement yet.</p>
                <p v-if="photoUploadError" class="text-sm text-destructive" role="alert">{{ photoUploadError }}</p>
                <Button type="button" class="w-full" :loading="photoUploading" loading-label="Uploading photos…" @click.stop="addPhotosForMetric()">
                    {{ remotePhotos.length ? 'Retake photos' : 'Add photos' }}
                </Button>
            </div>
        </AppSheet>
        <ConfirmSheet :open="pendingMetricAction !== null" title="Discard measurement changes?" :message="pendingMetricAction === 'close' ? 'Your measurement changes and selected photos have not been saved.' : 'Changing the date will discard your measurement changes and selected photos.'" cancel-label="Keep editing" confirm-label="Discard" @cancel="pendingMetricAction = null" @confirm="discardMetricDraft" />
        <ConfirmSheet
            :open="Boolean(pendingDelete)"
            title="Delete progress item"
            :message="pendingDelete ? `Delete progress item from ${pendingDelete.date}?` : ''"
            :processing="deleteProcessing"
            processing-label="Deleting item…"
            :error="deleteError"
            @cancel="cancelDelete"
            @confirm="confirmDelete"
        />
        <ConfirmSheet
            :open="Boolean(pendingPhotoDelete)"
            title="Delete progress photo"
            :content-class="isMobile ? 'z-60' : undefined"
            :overlay-class="isMobile ? 'z-60' : undefined"
            :message="pendingPhotoDelete ? `Delete the ${photoPoseLabel(pendingPhotoDelete.pose).toLowerCase()} photo?` : ''"
            :processing="deleteProcessing"
            processing-label="Deleting photo…"
            :error="deleteError"
            @cancel="cancelPhotoDelete"
            @confirm="confirmPhotoDelete"
        />

        <ProgressPhotoSession
            v-if="cameraOpen"
            :date="photoTargetMetric?.date ?? metricForm.date"
            :today="today"
            :mobile="isMobile"
            :start-at-pose="chooseInitialPose"
            :initial-pose="capturingPose"
            :initial-photos="selectedPhotos"
            :saved-photos="photoTargetMetric ? cachedPhotos(photoTargetMetric.id) ?? [] : formPhotos()"
            :overlays="overlayByPose"
            :saving="photoUploading"
            :error="photoUploadError"
            :save-immediately="Boolean(photoTargetMetric)"
            @save="savePhotoSession"
            @close="closePhotoSession"
        />
    </section>
</template>
