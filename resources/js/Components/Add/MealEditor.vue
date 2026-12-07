<script setup lang="ts">
import BuffPlus from '../BuffPlus.vue';
import CloseButton from '../CloseButton.vue';
import {Link, useForm} from '@inertiajs/vue3';
import axios from 'axios';
import {toast} from '@yusufceng1z/ding-vue';
import {computed, nextTick, onBeforeUnmount, ref, useId, watch} from 'vue';
import {PhClockCounterClockwise as History, PhImage as Image, PhSpinnerGap as LoaderCircle, PhPencilSimple as Pencil, PhPlus as Plus, PhX as X} from '@phosphor-icons/vue';
import {resizePhoto} from '../../photoResize';
import {photoDataUrl} from '../../photoDataUrl';
import {hapticImpact} from '../../haptics';
import {smartMealType, type MealType, type PreviousMeal} from '../../foodLogging';
import MealTypePicker from './MealTypePicker.vue';
import MacroSummary from './MacroSummary.vue';
import PhotoAnalysisLoading from './PhotoAnalysisLoading.vue';
import FoodThumbnail from '../FoodThumbnail.vue';
import AppSheet from '../AppSheet.vue';
import Card from '../Card.vue';
import Button from '../ui/button/Button.vue';
import Input from '../ui/input/Input.vue';
import {NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput} from '../ui/number-field';
import Textarea from '../ui/textarea/Textarea.vue';
import Select from '../ui/select/Select.vue';
import SelectContent from '../ui/select/SelectContent.vue';
import SelectItem from '../ui/select/SelectItem.vue';
import SelectTrigger from '../ui/select/SelectTrigger.vue';
import SelectValue from '../ui/select/SelectValue.vue';

const props = withDefaults(defineProps<{
    date: string;
    mealTypes: MealType[];
    meal?: MealType | null;
    photo?: boolean;
    photoKind?: 'meal' | 'nutrition_label';
    rewardedScanId?: string | null;
    embedded?: boolean;
    active?: boolean;
    previousCustomMeals?: PreviousMeal[];
}>(), {meal: null, photo: false, photoKind: 'meal', embedded: false, active: true, previousCustomMeals: () => []});
const emit = defineEmits<{
    'update:meal': [meal: MealType];
    busy: [busy: boolean];
    reviewing: [reviewing: boolean];
    saved: [];
}>();
const selectedMealType = ref<MealType>(props.meal ?? smartMealType());
let disposed = false;
let analysisToastId: string | undefined;

function setMealType(meal: MealType) {
    selectedMealType.value = meal;
    emit('update:meal', meal);
}

type MacroField = 'protein_g' | 'carbs_g' | 'fat_g';

interface AnalysisContext {
    id: string;
    kind: 'meal' | 'nutrition_label';
    label: MealAnalysisDraft | null;
    confidence: number;
    recognized_components: string[];
}

interface MealAnalysisDraft {
    kind?: 'nutrition_label';
    name: string | null;
    portion_quantity: number;
    portion_unit: string;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    calories: number;
    confidence?: number;
    recognized_components?: string[];
}

interface SelectedPhoto {
    file: File;
    preview: string;
}

const customMealMacroFields: ReadonlyArray<readonly [MacroField, string]> = [
    ['protein_g', 'Protein'],
    ['carbs_g', 'Carbs'],
    ['fat_g', 'Fat'],
];

const photoLibraryInput = ref<HTMLInputElement | null>(null);
const cameraVideo = ref<HTMLVideoElement | null>(null);
const cameraViewfinder = ref<HTMLElement | null>(null);
const cameraReady = ref(false);
const captureSequence = ref(0);
const cameraError = ref('');
let cameraStream: MediaStream | null = null;
let cameraAttempt = 0;
let captureAnimation: Animation | null = null;
const selectedPhotos = ref<SelectedPhoto[]>([]);
const photoProcessing = ref(false);
const photoNote = ref('');
const photoNoteId = useId();
const photoContextOpen = ref(false);
const photoContextId = useId();
const mealNameId = useId();
const portionQuantityId = useId();
const portionUnitId = useId();
const caloriesId = useId();
const photoKind = computed(() => props.photoKind);
const photoLimit = computed(() => photoKind.value === 'nutrition_label' ? 1 : 3);
const photoAnalysisLoading = ref(false);
const photoAnalysisError = ref('');
const subscriptionRequired = ref(false);
const analysisContext = ref<AnalysisContext | null>(null);
const isLabelReview = computed(() => analysisContext.value?.kind === 'nutrition_label');
const nutritionEditorOpen = ref(false);
const nutritionPanelId = useId();
const analysisDetailsOpen = ref(false);
const analysisDetailsId = useId();
const analysisFollowUpOpen = ref(false);
const analysisFollowUp = ref('');
const analysisFollowUpLoading = ref(false);
const analysisFollowUpError = ref('');
const previousCustomFoods = ref<HTMLButtonElement | null>(null);
const previousCustomFoodsOpen = ref(false);
const previousCustomFoodsId = useId();
const customPortionSource = ref<PreviousMeal | null>(null);

const customMealForm = useForm({
    date: props.date,
    meal_type: selectedMealType.value,
    name: '',
    portion_quantity: 100,
    portion_unit: 'g',
    protein_g: '',
    carbs_g: '',
    fat_g: '',
    analysis_id: '',
    calories: null as number | null,
});

const customCalories = computed(() => {
    if (customMealForm.calories !== null) return Math.round(Number(customMealForm.calories));

    return Math.round((Number(customMealForm.protein_g) * 4) + (Number(customMealForm.carbs_g) * 4) + (Number(customMealForm.fat_g) * 9));
});

const canAddCustomMeal = computed(() => {
    const quantity = Number(customMealForm.portion_quantity);
    const macros = customMealMacroFields.map(([field]) => customMealForm[field]);

    return customMealForm.name.trim().length > 0
        && customMealForm.name.length <= 120
        && Number.isFinite(quantity) && quantity >= 0.1 && quantity <= 10000
        && ['g', 'ml', 'serving'].includes(customMealForm.portion_unit)
        && macros.every(value => Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 1000)
        && (customMealForm.calories !== null || macros.some(value => value !== ''))
        && Number.isFinite(customCalories.value) && customCalories.value >= 0 && customCalories.value <= 20000
        && (customMealForm.calories === null || (customMealForm.calories >= 0 && customMealForm.calories <= 20000));
});

function updateCustomCalories(value: string | number | null | undefined) {
    customPortionSource.value = null;
    customMealForm.calories = value === '' || value == null ? null : Number(value);
    customMealForm.clearErrors('calories');
}

function updateCustomMacro(field: 'protein_g' | 'carbs_g' | 'fat_g'): void {
    customMealForm.clearErrors(field);
    if (!analysisContext.value) {
        customPortionSource.value = null;
        customMealForm.calories = null;
    }
}

function addCustomMeal() {
    if (customMealForm.processing) return;
    if (!analysisContext.value && !canAddCustomMeal.value) {
        if (!customMealForm.name.trim() || customMealForm.name.length > 120) {
            customMealForm.setError('name', 'Enter a food name with 120 characters or fewer.');
        } else if (!Number.isFinite(Number(customMealForm.portion_quantity)) || Number(customMealForm.portion_quantity) < 0.1 || Number(customMealForm.portion_quantity) > 10000) {
            customMealForm.setError('portion_quantity', 'Amount must be between 0.1 and 10,000.');
        } else if (!['g', 'ml', 'serving'].includes(customMealForm.portion_unit)) {
            customMealForm.setError('portion_unit', 'Choose g, ml, or serving.');
        } else {
            const invalidMacro = customMealMacroFields.find(([field]) => !Number.isFinite(Number(customMealForm[field])) || Number(customMealForm[field]) < 0 || Number(customMealForm[field]) > 1000);
            if (invalidMacro) customMealForm.setError(invalidMacro[0], `${invalidMacro[1]} must be between 0 and 1,000 g.`);
            else if (customMealForm.calories === null && customMealMacroFields.every(([field]) => customMealForm[field] === '')) customMealForm.setError('protein_g', 'Enter calories or at least one macro amount.');
            else customMealForm.setError('calories', 'Calories must be between 0 and 20,000.');
        }
        return;
    }

    customMealForm.meal_type = selectedMealType.value;
    hapticImpact();
    customMealForm
        .transform((data) => ({
            ...data,
            protein_g: Number(data.protein_g || 0),
            carbs_g: Number(data.carbs_g || 0),
            fat_g: Number(data.fat_g || 0),
        }))
        .post('/meals/custom', { preserveScroll: 'errors' });
}

async function animateCapturedPhoto(slot: number) {
    const attempt = cameraAttempt;
    await nextTick();
    if (disposed || !props.active || attempt !== cameraAttempt
        || document.documentElement.hasAttribute('data-reduce-motion')
        || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const viewfinder = cameraViewfinder.value;
    const thumbnail = viewfinder?.querySelector<HTMLImageElement>(`[data-photo-slot="${slot}"] img`);
    if (!viewfinder || !thumbnail?.animate) return;
    captureAnimation?.cancel();
    const origin = viewfinder.getBoundingClientRect();
    const destination = thumbnail.getBoundingClientRect();
    if (!destination.width || !origin.width || !origin.height) return;
    const x = origin.left + origin.width / 2 - destination.left - destination.width / 2;
    const y = origin.top + origin.height / 2 - destination.top - destination.height / 2;
    const scale = Math.min(origin.width, origin.height) * 0.6 / destination.width;
    const transform = `translate(${x}px, ${y}px) scale(${scale})`;
    const easing = getComputedStyle(document.documentElement).getPropertyValue('--ease-in-out').trim();
    const animation = thumbnail.animate([
        {transform, opacity: 0},
        {transform, opacity: 1, offset: 0.15},
        {transform: 'none', opacity: 1},
    ], {duration: 300, delay: 80, easing, fill: 'backwards'});
    captureAnimation = animation;
    thumbnail.style.zIndex = '20';
    try {
        await animation.finished;
    } catch {
        // Closing the camera cancels the transfer without discarding the photo.
    } finally {
        thumbnail.style.removeProperty('z-index');
        if (captureAnimation === animation) captureAnimation = null;
    }
}

function stopPhotoCamera() {
    cameraAttempt++;
    captureAnimation?.cancel();
    captureSequence.value = 0;
    cameraStream?.getTracks().forEach(track => track.stop());
    cameraStream = null;
    cameraReady.value = false;
    if (cameraVideo.value) cameraVideo.value.srcObject = null;
}

async function startPhotoCamera() {
    stopPhotoCamera();
    const attempt = cameraAttempt;
    cameraError.value = '';
    await nextTick();
    if (attempt !== cameraAttempt || disposed) return;

    try {
        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error('Camera unavailable');
        }
        const stream = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: {ideal: 'environment'}, width: {ideal: 1920}, height: {ideal: 1080}}});
        if (attempt !== cameraAttempt || disposed || !cameraVideo.value) {
            stream.getTracks().forEach(track => track.stop());
            return;
        }
        cameraStream = stream;
        cameraVideo.value.srcObject = stream;
        await cameraVideo.value.play();
    } catch (error) {
        if (attempt !== cameraAttempt || disposed) return;
        stopPhotoCamera();
        const name = error instanceof Error ? error.name : '';
        cameraError.value = name === 'NotAllowedError' || name === 'SecurityError'
            ? (photoKind.value === 'nutrition_label' ? 'Allow camera access to scan a nutrition label.' : 'Allow camera access to take meal photos, or choose a photo instead.')
            : 'The camera couldn’t start. Check camera access and try again.';
    }
}

async function capturePhoto() {
    const video = cameraVideo.value;
    if (!video || !cameraReady.value || photoProcessing.value || !video.videoWidth || !video.videoHeight) return;
    if (photoKind.value === 'meal' && selectedPhotos.value.length >= photoLimit.value) return;
    photoProcessing.value = true;
    photoAnalysisError.value = '';

    try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Photo capture unavailable');
        context.drawImage(video, 0, 0);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
        if (!blob) throw new Error('Photo capture failed');
        const filename = photoKind.value === 'nutrition_label' ? 'nutrition-label.jpg' : `meal-${selectedPhotos.value.length + 1}.jpg`;
        const file = await resizePhoto(new File([blob], filename, {type: 'image/jpeg'}));
        if (disposed || !props.active) return;
        const photo = {file, preview: URL.createObjectURL(file)};
        if (photoKind.value === 'nutrition_label') {
            selectedPhotos.value.forEach(({preview}) => URL.revokeObjectURL(preview));
            selectedPhotos.value = [photo];
            await analyzePhotos();
        } else {
            selectedPhotos.value.push(photo);
            captureSequence.value++;
            await animateCapturedPhoto(selectedPhotos.value.length);
        }
    } catch {
        if (!disposed) {
            photoAnalysisError.value = 'Could not take the photo. Try again.';
            toast.error(photoAnalysisError.value);
        }
    } finally {
        photoProcessing.value = false;
    }
}

async function selectPhotos(event: Event) {
    const input = event.target instanceof HTMLInputElement ? event.target : null;
    const files = Array.from(input?.files ?? []).slice(0, photoLimit.value - selectedPhotos.value.length);

    if (files.length === 0) {
        if (input) {
            input.value = '';
        }

        return;
    }

    photoProcessing.value = true;
    photoAnalysisError.value = '';

    try {
        for (const file of files) {
            const resized = await resizePhoto(file);
            if (disposed || !props.active) return;
            selectedPhotos.value.push({file: resized, preview: URL.createObjectURL(resized)});
        }
    } catch {
        if (!disposed && props.active) {
            photoAnalysisError.value = 'Could not prepare the photo. Try another image.';
            toast.error(photoAnalysisError.value);
        }
    } finally {
        photoProcessing.value = false;

        if (input) {
            input.value = '';
        }
    }
}

function removePhoto(index: number) {
    const [photo] = selectedPhotos.value.splice(index, 1);

    if (photo) {
        URL.revokeObjectURL(photo.preview);
    }
}

function updateCustomPortion(value: string | number | null | undefined) {
    const quantity = Number(value);
    const label = analysisContext.value?.label ?? customPortionSource.value;

    if (label && quantity > 0) {
        const factor = quantity / label.portion_quantity;
        for (const field of ['protein_g', 'carbs_g', 'fat_g'] as const) {
            customMealForm[field] = String(Math.round(Number(label[field]) * factor * 100) / 100);
        }
        customMealForm.calories = Math.round(Number(label.calories) * factor * 100) / 100;
    }

    customMealForm.portion_quantity = quantity;
    customMealForm.clearErrors('portion_quantity');
}

function applyAnalysisDraft(analysis: {id: string; draft: MealAnalysisDraft}) {
    customPortionSource.value = null;
    const draft = analysis.draft;

    analysisContext.value = {
        id: analysis.id,
        kind: draft.kind === 'nutrition_label' ? 'nutrition_label' : 'meal',
        label: draft.kind === 'nutrition_label' ? draft : null,
        confidence: Number(draft.confidence || 0),
        recognized_components: Array.isArray(draft.recognized_components) ? draft.recognized_components : [],
    };
    customMealForm.name = draft.name ?? '';
    customMealForm.portion_quantity = Number(draft.portion_quantity);
    customMealForm.portion_unit = draft.portion_unit;
    customMealForm.protein_g = String(draft.protein_g);
    customMealForm.carbs_g = String(draft.carbs_g);
    customMealForm.fat_g = String(draft.fat_g);
    customMealForm.analysis_id = analysis.id;
    customMealForm.calories = draft.kind === 'nutrition_label' ? Number(draft.calories) : null;
    customMealForm.clearErrors();
}

async function analyzePhotos() {
    if (photoAnalysisLoading.value) return;

    if (selectedPhotos.value.length === 0) {
        photoAnalysisError.value = photoKind.value === 'nutrition_label' ? 'Add a photo of the nutrition label.' : 'Add at least one meal photo.';
        toast.error(photoAnalysisError.value);
        return;
    }

    photoAnalysisLoading.value = true;
    photoAnalysisError.value = '';
    subscriptionRequired.value = false;
    const notification = toast.loading('Preparing photo…');
    analysisToastId = notification;

    try {
        const photos = await Promise.all(selectedPhotos.value.map(({file}) => photoDataUrl(file)));
        if (disposed) return;
        toast.update(notification, {title: photos.length === 1 ? 'Uploading photo…' : 'Uploading photos…'});
        const response = await axios.post('/meal-analyses', {photos, note: photoNote.value, kind: photoKind.value, rewarded_scan_id: props.rewardedScanId}, {
            onUploadProgress: ({progress}) => {
                if (!disposed && progress === 1) {
                    toast.update(notification, {title: photoKind.value === 'nutrition_label' ? 'Reading label…' : 'Analyzing photo…'});
                }
            },
        });
        const analysis = response.data.analysis;
        const draft = analysis?.draft;

        if (!analysis?.id || !draft) {
            throw new Error('Invalid analysis');
        }

        if (disposed) return;
        applyAnalysisDraft(analysis);
        toast.update(notification, {
            type: 'success',
            title: photoKind.value === 'nutrition_label' ? 'Nutrition label ready to review.' : 'Estimate ready to review.',
            duration: 4000,
        });
    } catch (error) {
        if (disposed) return;
        const code = axios.isAxiosError(error) ? error.response?.data?.code : null;
        subscriptionRequired.value = code === 'subscription_required';
        photoAnalysisError.value = {
            subscription_required: 'Buff+ is required for AI meal analysis. Subscribe or restore from Settings.',
            meal_analysis_quota_reached: 'Today’s photo-analysis limit has been reached.',
            meal_analysis_in_progress: 'Another meal analysis is still running.',
            invalid_meal_analysis: 'The photos did not produce a usable estimate. Try clearer photos.',
            unreadable_nutrition_label: 'Could not read the full nutrition label. Take a clearer photo that includes the serving size.',
            meal_analysis_unavailable: 'Meal analysis is temporarily unavailable.',
        }[code] || (axios.isAxiosError(error) ? error.response?.data?.message : null) || 'Could not analyze these photos. Check your connection.';
        toast.update(notification, {type: 'error', title: photoAnalysisError.value, duration: 6000});
    } finally {
        photoAnalysisLoading.value = false;
        analysisToastId = undefined;
    }
}

async function followUpAnalysis() {
    const correction = analysisFollowUp.value.trim();
    const id = analysisContext.value?.id;

    if (!correction || !id) {
        analysisFollowUpError.value = 'Describe what the estimate got wrong.';
        return;
    }

    analysisFollowUpLoading.value = true;
    analysisFollowUpError.value = '';
    subscriptionRequired.value = false;
    const notification = toast.loading('Updating estimate…');
    analysisToastId = notification;

    try {
        const response = await axios.post(`/meal-analyses/${id}/follow-up`, {correction});
        const analysis = response.data.analysis;

        if (!analysis?.id || !analysis?.draft) {
            throw new Error('Invalid analysis');
        }

        if (disposed) return;
        applyAnalysisDraft(analysis);
        analysisFollowUpLoading.value = false;
        closeFollowUpModal();
        toast.update(notification, {type: 'success', title: 'Estimate updated.', duration: 4000});
    } catch (error) {
        if (disposed) return;
        const code = axios.isAxiosError(error) ? error.response?.data?.code : null;
        subscriptionRequired.value = code === 'subscription_required';
        analysisFollowUpError.value = axios.isAxiosError(error)
            ? error.response?.data?.errors?.correction?.[0] || error.response?.data?.message || 'Could not update the estimate.'
            : 'Could not update the estimate.';
        toast.update(notification, {type: 'error', title: analysisFollowUpError.value, duration: 6000});
    } finally {
        analysisFollowUpLoading.value = false;
        analysisToastId = undefined;
    }
}

function revealNutritionValidation(event: Event): void {
    if (nutritionEditorOpen.value || !(event.target instanceof HTMLInputElement)) {
        return;
    }

    event.preventDefault();
    nutritionEditorOpen.value = true;
}

function openFollowUpModal() {
    analysisFollowUpError.value = '';
    analysisFollowUpOpen.value = true;
}

function closeFollowUpModal() {
    if (analysisFollowUpLoading.value) {
        return;
    }

    analysisFollowUpOpen.value = false;
    analysisFollowUp.value = '';
    analysisFollowUpError.value = '';
}

async function cancelAnalysis() {
    const id = analysisContext.value?.id;

    if (id) {
        try {
            await axios.delete(`/meal-analyses/${id}`);
        } catch {
            // Drafts expire server-side if cancellation cannot get online.
        }
    }

    analysisContext.value = null;
    customMealForm.analysis_id = '';
    customMealForm.calories = null;
}

function selectPreviousCustomMeal(meal: PreviousMeal) {
    const hasPhysicalAmount = ['g', 'ml'].includes(meal.portion_unit ?? '') && meal.portion_quantity !== null;
    customPortionSource.value = hasPhysicalAmount ? {...meal} : null;
    customMealForm.calories = meal.calories;
    customMealForm.name = meal.name;
    customMealForm.portion_quantity = hasPhysicalAmount ? Number(meal.portion_quantity) : Number.NaN;
    customMealForm.portion_unit = hasPhysicalAmount ? meal.portion_unit! : 'g';
    customMealForm.protein_g = String(meal.protein_g);
    customMealForm.carbs_g = String(meal.carbs_g);
    customMealForm.fat_g = String(meal.fat_g);
    customMealForm.clearErrors();
    if (!hasPhysicalAmount) customMealForm.setError('portion_quantity', 'Enter the amount in g or ml.');

    previousCustomFoodsOpen.value = false;
    previousCustomFoods.value?.focus();
}


watch(() => props.active && props.photo && !analysisContext.value && !photoAnalysisLoading.value, (active) => {
    if (active) void startPhotoCamera();
    else stopPhotoCamera();
}, {immediate: true});
watch(() => props.meal, (meal) => {
    selectedMealType.value = meal ?? smartMealType();
});
watch(() => Boolean(analysisContext.value), (reviewing) => {
    emit('reviewing', reviewing);
}, {immediate: true});
watch(() => customMealForm.errors, (errors) => {
    if (errors.protein_g || errors.carbs_g || errors.fat_g || errors.calories) {
        nutritionEditorOpen.value = true;
    }
}, {deep: true, immediate: true});
watch(() => photoProcessing.value || photoAnalysisLoading.value || analysisFollowUpLoading.value || customMealForm.processing, (busy) => {
    emit('busy', busy);
}, {immediate: true});
watch(() => customMealForm.wasSuccessful, (saved) => {
    if (saved) emit('saved');
});
onBeforeUnmount(() => {
    disposed = true;
    stopPhotoCamera();
    if (analysisToastId) toast.dismiss(analysisToastId);
    selectedPhotos.value.forEach(({preview}) => URL.revokeObjectURL(preview));
});
</script>

<template>
    <div class="meal-editor space-y-4" :class="{'relative min-h-[min(48rem,88dvh)]': photo && !embedded && !analysisContext && !photoAnalysisLoading, 'flex flex-1 flex-col': embedded}">
        <section v-if="photo && !analysisContext && !photoAnalysisLoading" class="photo-camera absolute inset-0 isolate flex flex-col overflow-hidden bg-brand-night text-brand-white" :aria-label="photoKind === 'nutrition_label' ? 'Nutrition label camera' : 'Meal camera'">
            <video ref="cameraVideo" class="scanner-video absolute inset-0 -z-20 size-full object-cover" :class="cameraReady ? 'opacity-100' : 'opacity-0'" autoplay muted playsinline disablepictureinpicture :aria-label="photoKind === 'nutrition_label' ? 'Live nutrition label camera' : 'Live meal camera'" @playing="cameraReady = true" />
            <div class="pointer-events-none absolute inset-0 -z-10 bg-linear-to-b from-brand-night/60 via-transparent via-30% to-brand-night/20" aria-hidden="true" />
            <div ref="cameraViewfinder" class="scanner-viewfinder relative min-h-32 flex-1">
                <div v-if="captureSequence > 0" :key="captureSequence" class="photo-capture-flash pointer-events-none absolute inset-0 z-20 bg-brand-white opacity-0" aria-hidden="true" @animationend="captureSequence = 0" />
                <div v-if="photoKind === 'nutrition_label'" class="pointer-events-none absolute inset-x-10 inset-y-20 rounded-2xl shadow-[0_0_0_9999px_rgb(15_17_37_/_0.25)]" aria-hidden="true">
                    <span class="absolute left-0 top-0 size-7 rounded-tl-2xl border-l-[3px] border-t-[3px]" />
                    <span class="absolute right-0 top-0 size-7 rounded-tr-2xl border-r-[3px] border-t-[3px]" />
                    <span class="absolute left-0 bottom-0 size-7 rounded-bl-2xl border-l-[3px] border-b-[3px]" />
                    <span class="absolute right-0 bottom-0 size-7 rounded-br-2xl border-r-[3px] border-b-[3px]" />
                </div>
                <div v-if="!cameraReady" class="absolute inset-0 flex items-center justify-center px-6 text-center" role="status" aria-live="polite">
                    <p v-if="cameraError">{{ cameraError }}</p>
                    <p v-else class="flex items-center gap-2"><LoaderCircle weight="regular" :size="18" class="motion-safe:animate-spin" aria-hidden="true" /> Opening camera…</p>
                </div>
                <div v-if="photoKind === 'meal' && (selectedPhotos.length || photoProcessing)" class="absolute inset-x-4 bottom-4 z-10 flex items-center justify-center">
                    <div data-meal-photo-grid class="grid grid-cols-3 gap-3" aria-label="Meal photos">
                        <div v-for="slot in photoLimit" :key="slot" :data-photo-slot="slot" class="relative size-16 rounded-xl bg-brand-night/25">
                            <template v-if="selectedPhotos[slot - 1]">
                                <img :src="selectedPhotos[slot - 1].preview" :alt="`Meal photo ${slot}`" class="absolute inset-0 size-full rounded-xl object-cover">
                                <Button type="button" size="icon" variant="ghost" class="absolute -right-3 -top-3 hover:bg-transparent" :aria-label="`Remove photo ${slot}`" :disabled="photoProcessing" @click="removePhoto(slot - 1)">
                                    <span class="flex size-7 items-center justify-center rounded-full border border-border bg-popover text-popover-foreground"><X weight="regular" :size="16" aria-hidden="true" /></span>
                                </Button>
                            </template>
                            <div v-else-if="photoProcessing && slot === selectedPhotos.length + 1" class="flex size-full flex-col items-center justify-center gap-2 text-brand-white" role="status" aria-live="polite">
                                <LoaderCircle weight="regular" :size="20" class="motion-safe:animate-spin" aria-hidden="true" />
                                <span class="sr-only">Preparing photo…</span>
                            </div>
                            <Button v-else type="button" variant="ghost" class="size-full min-h-12 min-w-0 flex-col gap-1 rounded-xl border border-dashed border-brand-white/60 bg-brand-night/40 px-0 py-1 text-brand-white hover:bg-brand-night/60 hover:text-brand-white" :aria-label="`Add meal photo ${slot}`" :disabled="photoProcessing" @click="photoLibraryInput?.click()">
                                <Plus weight="regular" :size="20" aria-hidden="true" />
                            </Button>
                        </div>
                    </div>
                </div>
            </div>
            <div class="relative z-10 flex max-h-[50%] shrink-0 flex-col items-center gap-3 overflow-y-auto overscroll-contain rounded-t-3xl bg-popover p-4 pb-(--drawer-bottom-padding) text-popover-foreground">
                <p v-if="photoKind === 'nutrition_label'" class="text-center text-sm">Include the full nutrition table and serving size</p>

                <div class="w-full shrink-0 items-center" :class="photoKind === 'meal' ? 'grid grid-cols-3 gap-3' : 'flex justify-center'">
                    <label v-if="photoKind === 'meal'" class="relative flex min-h-12 min-w-0 cursor-pointer flex-col items-center gap-1 justify-self-start px-2 py-1 text-xs" :class="{'opacity-50': photoProcessing || selectedPhotos.length >= photoLimit}">
                        <input ref="photoLibraryInput" type="file" accept="image/*" multiple class="absolute inset-0 size-full cursor-pointer opacity-0" :disabled="photoProcessing || selectedPhotos.length >= photoLimit" @change="selectPhotos">
                        <Image :size="24" aria-hidden="true" />
                        Choose photo
                    </label>
                    <Button v-if="cameraError" type="button" variant="surface" class="min-w-0 justify-self-center whitespace-normal px-3" @click="startPhotoCamera">Try camera again</Button>
                    <button v-else type="button" class="flex size-16 shrink-0 items-center justify-center justify-self-center rounded-full border-4 p-1 disabled:opacity-40" :class="photoKind === 'meal' ? 'border-foreground' : 'border-primary'" :aria-label="photoKind === 'nutrition_label' ? 'Capture nutrition label' : 'Capture meal photo'" :disabled="!cameraReady || photoProcessing || (photoKind === 'meal' && selectedPhotos.length >= photoLimit)" @click="capturePhoto">
                        <LoaderCircle v-if="photoProcessing" weight="regular" :size="28" class="motion-safe:animate-spin" aria-hidden="true" />
                        <span v-else class="size-full rounded-full" :class="photoKind === 'meal' ? 'bg-foreground' : 'bg-primary'" aria-hidden="true" />
                    </button>
                    <Button v-if="photoKind === 'meal'" type="button" class="min-w-0 justify-self-end px-3 text-sm" aria-label="Analyze meal" :disabled="photoProcessing || !selectedPhotos.length" @click="analyzePhotos">Analyze</Button>
                </div>

                <div v-if="photoKind === 'meal' && selectedPhotos.length" class="photo-context t-acc w-full" :data-open="photoContextOpen">
                    <button type="button" class="t-acc-head flex min-h-12 w-full items-center justify-between gap-2 text-left text-sm text-muted-foreground" :aria-expanded="photoContextOpen" :aria-controls="photoContextId" @click="photoContextOpen = !photoContextOpen">
                        Context (optional)
                        <span class="t-acc-chevron" aria-hidden="true">
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1"><path d="M4 6.5L8 10.5L12 6.5" /></svg>
                        </span>
                    </button>
                    <div :id="photoContextId" class="t-acc-panel" :inert="!photoContextOpen" :aria-hidden="!photoContextOpen">
                        <div class="t-acc-panel-inner">
                            <label :for="photoNoteId" class="sr-only">Context (optional)</label>
                            <Textarea :id="photoNoteId" v-model="photoNote" name="note" maxlength="1000" rows="2" class="min-h-24" placeholder="Ingredients, sauces or portion size" />
                        </div>
                    </div>
                </div>

                <Button v-if="subscriptionRequired" :as="Link" href="/settings/subscription" variant="surface"><BuffPlus text="View Buff+" /></Button>
            </div>
        </section>

        <PhotoAnalysisLoading
            v-if="photoAnalysisLoading"
            :src="selectedPhotos[0]?.preview ?? ''"
            :active="active"
        />

        <Card v-if="!photo || analysisContext" :class="embedded ? 'flex-1 border-0 p-0 shadow-none' : ''">
            <div v-if="previousCustomMeals.length && !analysisContext" class="previous-custom-foods t-acc" :class="embedded ? '-mx-5' : '-mx-4'" :data-open="previousCustomFoodsOpen">
                <button ref="previousCustomFoods" type="button" class="t-acc-head flex min-h-11 w-full items-center gap-2 text-left text-sm font-medium" :class="embedded ? 'px-5' : 'px-4'" :aria-expanded="previousCustomFoodsOpen" :aria-controls="previousCustomFoodsId" @click="previousCustomFoodsOpen = !previousCustomFoodsOpen">
                    <History :size="16" class="text-muted-foreground" aria-hidden="true" />
                    <span class="flex-1">Saved and recent foods</span>
                    <span class="t-acc-chevron text-muted-foreground" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1"><path d="M4 6.5L8 10.5L12 6.5" /></svg>
                    </span>
                </button>
                <div :id="previousCustomFoodsId" class="t-acc-panel" :inert="!previousCustomFoodsOpen" :aria-hidden="!previousCustomFoodsOpen">
                    <div class="t-acc-panel-inner">
                        <div class="pt-2 divide-y divide-border">
                            <Button
                                v-for="meal in previousCustomMeals"
                                :key="meal.id"
                                type="button"
                                variant="ghost"
                                class="h-auto min-h-14 w-full min-w-0 justify-start whitespace-normal rounded-none py-3 text-left"
                                :class="embedded ? 'px-5' : 'px-4'"
                                @click="selectPreviousCustomMeal(meal)"
                            >
                                <span class="min-w-0 flex-1">
                                    <span class="block break-words font-medium">{{ meal.name }}</span>
                                    <span class="mt-0.5 block text-xs text-muted-foreground">
                                        {{ meal.calories }} kcal<span v-if="meal.portion_quantity && ['g', 'ml'].includes(meal.portion_unit ?? '')"> · {{ meal.portion_quantity }} {{ meal.portion_unit }}</span>
                                    </span>
                                </span>
                            </Button>
                        </div>
                    </div>
                </div>
            </div>

            <form class="flex flex-1 flex-col" :class="[analysisContext ? 'gap-4' : 'gap-3', {'mt-4': previousCustomMeals.length && !analysisContext}]" :aria-label="analysisContext ? 'Review meal estimate' : 'Custom food'" @submit.prevent="addCustomMeal" v-form-feedback="customMealForm">
                <div :class="analysisContext ? 'flex items-start gap-3' : ''">
                    <FoodThumbnail v-if="analysisContext && selectedPhotos[0]?.preview" :src="selectedPhotos[0].preview" icon="custom" class="mt-6 size-14" :icon-size="26" />
                    <label :for="mealNameId" class="block min-w-0 flex-1">
                        <span class="field-label">Name</span>
                        <Textarea
                            v-if="analysisContext"
                            :id="mealNameId"
                            v-model="customMealForm.name"
                            name="name"
                            required
                            maxlength="120"
                            rows="2"
                            class="mt-1 min-h-14 resize-none"
                            @update:model-value="customMealForm.clearErrors('name')"
                        />
                        <Input
                            v-else
                            :id="mealNameId"
                            v-model="customMealForm.name"
                            type="text"
                            name="name"
                            required
                            maxlength="120"
                            class="mt-1"
                            @update:model-value="customMealForm.clearErrors('name')"
                        />
                        <span v-if="customMealForm.errors.name" class="mt-1 block text-sm text-destructive" role="alert">{{ customMealForm.errors.name }}</span>
                    </label>
                </div>

                <div>
                    <label :for="portionQuantityId" class="field-label">{{ analysisContext ? 'Portion' : 'Amount' }}</label>
                    <div class="mt-1 flex min-w-0 items-center rounded-lg border border-input bg-card">
                        <NumberField
                            :model-value="customMealForm.portion_quantity"
                            name="portion_quantity"
                            required
                            :min="0.1"
                            :max="10000"
                            :step-snapping="false"
                            :format-options="{maximumFractionDigits: 2}"
                            :focus-on-change="false"
                            disable-wheel-change
                            class="min-w-0 flex-1"
                            @update:model-value="updateCustomPortion"
                        >
                            <div class="relative min-w-0">
                                <NumberFieldDecrement class="size-12" aria-label="Decrease amount" />
                                <NumberFieldInput :id="portionQuantityId" class="h-12 border-0 bg-transparent px-12 text-base font-semibold dark:bg-transparent" :aria-invalid="Boolean(customMealForm.errors.portion_quantity)" :aria-describedby="customMealForm.errors.portion_quantity ? `${portionQuantityId}-error` : undefined" />
                                <NumberFieldIncrement class="size-12" aria-label="Increase amount" />
                            </div>
                        </NumberField>
                        <span class="h-6 w-px shrink-0 bg-input" aria-hidden="true" />
                        <span v-if="analysisContext" class="px-2 text-sm font-medium">{{ customMealForm.portion_unit }}</span>
                        <label :for="portionUnitId" class="sr-only">Unit</label>
                        <Select v-if="!analysisContext" v-model="customMealForm.portion_unit" name="portion_unit" class="w-20 shrink-0" @update:model-value="customMealForm.clearErrors('portion_unit')">
                            <SelectTrigger :id="portionUnitId" class="rounded-l-none border-0 bg-transparent shadow-none dark:bg-transparent" :aria-invalid="Boolean(customMealForm.errors.portion_unit)" :aria-describedby="customMealForm.errors.portion_unit ? `${portionUnitId}-error` : undefined">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="g">g</SelectItem>
                                <SelectItem value="ml">ml</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <span v-if="customMealForm.errors.portion_quantity" :id="`${portionQuantityId}-error`" class="mt-1 block text-sm text-destructive" role="alert">{{ customMealForm.errors.portion_quantity }}</span>
                    <span v-if="customMealForm.errors.portion_unit" :id="`${portionUnitId}-error`" class="mt-1 block text-sm text-destructive" role="alert">{{ customMealForm.errors.portion_unit }}</span>
                </div>

                <p v-if="isLabelReview" class="text-sm text-muted-foreground">Changing the portion scales the label’s calories and macros.</p>

                <MealTypePicker v-if="analysisContext" v-model="selectedMealType" :meal-types="mealTypes" compact @update:model-value="setMealType" />

                <MacroSummary v-if="analysisContext" :macros="{calories: customCalories, protein_g: Number(customMealForm.protein_g), carbs_g: Number(customMealForm.carbs_g), fat_g: Number(customMealForm.fat_g)}" />

                <Button v-if="analysisContext && !isLabelReview && !rewardedScanId" type="button" variant="surface" class="w-full" @click="openFollowUpModal">
                    <Pencil :size="18" aria-hidden="true" />
                    Describe changes
                </Button>

                <component :is="analysisContext ? 'div' : 'fieldset'" class="nutrition-editor t-acc min-w-0" :data-open="!analysisContext || nutritionEditorOpen">
                    <legend v-if="!analysisContext" class="mb-3 text-sm font-semibold">Nutrition for this amount</legend>
                    <button v-if="analysisContext" type="button" class="t-acc-head flex min-h-12 w-full items-center justify-between gap-2 text-left text-sm font-medium" :aria-expanded="nutritionEditorOpen" :aria-controls="nutritionPanelId" @click="nutritionEditorOpen = !nutritionEditorOpen">
                        Edit nutrition
                        <span class="t-acc-chevron text-muted-foreground" aria-hidden="true">
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1"><path d="M4 6.5L8 10.5L12 6.5" /></svg>
                        </span>
                    </button>
                    <div :id="nutritionPanelId" class="t-acc-panel" :inert="Boolean(analysisContext) && !nutritionEditorOpen" :aria-hidden="Boolean(analysisContext) && !nutritionEditorOpen" @invalid.capture="analysisContext && revealNutritionValidation($event)">
                        <div class="t-acc-panel-inner">
                            <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] gap-2">
                                <div v-for="field in customMealMacroFields" :key="field[0]" class="min-w-0">
                                    <label :for="`${nutritionPanelId}-${field[0]}`" class="field-label">{{ field[1] }} (g)</label>
                                    <NumberField
                                        :model-value="customMealForm[field[0]] === '' ? null : Number(customMealForm[field[0]])"
                                        :name="field[0]"
                                        :min="0"
                                        :max="1000"
                                        :step="1"
                                        :step-snapping="false"
                                        :format-options="{useGrouping: false, maximumFractionDigits: 2}"
                                        :focus-on-change="false"
                                        disable-wheel-change
                                        class="mt-1"
                                        @update:model-value="value => { customMealForm[field[0]] = value == null ? '' : String(value); updateCustomMacro(field[0]); }"
                                    >
                                        <div class="relative min-w-0 rounded-lg border border-input bg-card">
                                            <NumberFieldDecrement class="flex h-12 w-8 items-center justify-center p-0" :aria-label="`Decrease ${field[1].toLowerCase()}`" />
                                            <NumberFieldInput :id="`${nutritionPanelId}-${field[0]}`" placeholder="0" class="h-12 border-0 bg-transparent px-8 text-base font-semibold tabular-nums md:text-base dark:bg-transparent" :aria-invalid="Boolean(customMealForm.errors[field[0]])" :aria-describedby="customMealForm.errors[field[0]] ? `${nutritionPanelId}-${field[0]}-error` : undefined" />
                                            <NumberFieldIncrement class="flex h-12 w-8 items-center justify-center p-0" :aria-label="`Increase ${field[1].toLowerCase()}`" />
                                        </div>
                                    </NumberField>
                                    <span v-if="customMealForm.errors[field[0]]" :id="`${nutritionPanelId}-${field[0]}-error`" class="mt-1 block text-sm text-destructive" role="alert">{{ customMealForm.errors[field[0]] }}</span>
                                </div>
                            </div>

                            <div v-if="isLabelReview" class="mt-4">
                                <label :for="caloriesId" class="field-label">Calories (kcal)</label>
                                <Input :id="caloriesId" :model-value="customMealForm.calories" name="calories" type="number" inputmode="decimal" required min="0" max="20000" step="any" placeholder="0" class="mt-1 text-right font-semibold" :aria-invalid="Boolean(customMealForm.errors.calories)" :aria-describedby="customMealForm.errors.calories ? `${caloriesId}-error` : undefined" @update:model-value="updateCustomCalories" />
                                <span v-if="customMealForm.errors.calories" :id="`${caloriesId}-error`" class="mt-1 block text-sm text-destructive" role="alert">{{ customMealForm.errors.calories }}</span>
                            </div>
                        </div>
                    </div>
                </component>

                <MealTypePicker v-if="!analysisContext" v-model="selectedMealType" :meal-types="mealTypes" compact @update:model-value="setMealType" />

                <div v-if="analysisContext && !isLabelReview && !rewardedScanId" class="analysis-details t-acc text-sm" :data-open="analysisDetailsOpen">
                    <button type="button" class="t-acc-head flex min-h-12 w-full items-center justify-between gap-2 text-left text-muted-foreground" :aria-expanded="analysisDetailsOpen" :aria-controls="analysisDetailsId" @click="analysisDetailsOpen = !analysisDetailsOpen">
                        Analysis details
                        <span class="t-acc-chevron" aria-hidden="true">
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1"><path d="M4 6.5L8 10.5L12 6.5" /></svg>
                        </span>
                    </button>
                    <div :id="analysisDetailsId" class="t-acc-panel" :inert="!analysisDetailsOpen" :aria-hidden="!analysisDetailsOpen">
                        <div class="t-acc-panel-inner">
                            <div class="space-y-2 pb-3 text-muted-foreground">
                                <p>Confidence: {{ Math.round(analysisContext.confidence * 100) }}%</p>
                                <p v-if="analysisContext.recognized_components.length">Recognized: {{ analysisContext.recognized_components.join(', ') }}</p>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="mt-auto shrink-0 bg-card" :class="analysisContext ? 'grid grid-cols-[auto_minmax(0,1fr)] gap-2 pt-3' : 'pt-2'">
                    <Button v-if="analysisContext" type="button" variant="surface" :disabled="customMealForm.processing" @click="cancelAnalysis">
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        class="w-full"
                        :loading="customMealForm.processing"
                        :loading-label="analysisContext ? 'Saving…' : 'Adding…'"
                    >
                        {{ analysisContext ? 'Save' : 'Add' }} {{ customCalories }} kcal
                    </Button>
                </div>
            </form>
        </Card>

        <AppSheet
            :open="analysisFollowUpOpen && active"
            labelled-by="analysis-follow-up-title"
            title="What needs changing?"
            description="Tell Buff what needs correcting in the estimate."
            @close="closeFollowUpModal"
        >
            <div class="flex items-start justify-between gap-3">
                <h2 id="analysis-follow-up-title" class="pt-1 text-xl font-semibold"><label for="analysis-follow-up">What needs changing?</label></h2>
                <CloseButton aria-label="Close follow-up" :disabled="analysisFollowUpLoading" @click="closeFollowUpModal" />
            </div>

            <form class="mt-4 space-y-4" @submit.prevent="followUpAnalysis" v-form-feedback="{errors: {correction: analysisFollowUpError}}">
                <div v-if="customMealForm.name" class="flex items-center gap-3">
                    <FoodThumbnail :src="selectedPhotos[0]?.preview" icon="custom" class="size-10" />
                    <p class="min-w-0 text-sm leading-snug text-muted-foreground">{{ customMealForm.name }}</p>
                </div>
                <Textarea
                    id="analysis-follow-up"
                    v-model="analysisFollowUp"
                    name="correction"
                    rows="4"
                    maxlength="1000"
                    autofocus
                    class="min-h-36 border-transparent bg-muted/60 p-4"
                    placeholder="The amount was smaller, and there was no added sugar…"
                    :aria-invalid="Boolean(analysisFollowUpError)"
                    :aria-describedby="analysisFollowUpError ? 'analysis-follow-up-error' : undefined"
                    :disabled="analysisFollowUpLoading"
                    @update:model-value="analysisFollowUpError = ''"
                />
                <p v-if="analysisFollowUpError" id="analysis-follow-up-error" class="text-sm text-destructive" role="alert"><BuffPlus :text="analysisFollowUpError" /></p>
                <Button v-if="subscriptionRequired" :as="Link" href="/settings/subscription" variant="surface" class="w-full"><BuffPlus text="View Buff+" /></Button>
                <Button
                    class="w-full"
                    :loading="analysisFollowUpLoading"
                    loading-label="Updating estimate…"
                >
                    Update estimate
                </Button>
            </form>
        </AppSheet>

    </div>
</template>
