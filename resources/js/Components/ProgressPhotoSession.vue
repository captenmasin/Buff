<script setup lang="ts">
import { BridgeCall } from '#nativephp';
import { parseDate, type DateValue } from '@internationalized/date';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { PhArrowCounterClockwise as RetakeIcon, PhCamera as Camera, PhCameraRotate as SwitchCamera, PhCheck as Check, PhImage as ImageIcon, PhIntersectSquare as OverlayIcon, PhSpinnerGap as Spinner, PhTimer as TimerIcon, PhX as RemoveIcon } from '@phosphor-icons/vue';
import AppSheet from './AppSheet.vue';
import CloseButton from './CloseButton.vue';
import BackButton from './BackButton.vue';
import ConfirmSheet from './ConfirmSheet.vue';
import Button from './ui/button/Button.vue';
import { Calendar } from './ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { formatDisplayDate, parseLocalDate } from '../dateFormat';
import { hapticImpact } from '../haptics';
import { resizePhoto } from '../photoResize';
import { nextProgressPhotoPose, progressPhotoLabels, progressPhotoPoses, type ProgressPhotoPose, type SelectedProgressPhoto } from '../progressPhotos';

const props = defineProps<{
    mobile?: boolean;
    dateEditable?: boolean;
    startAtPose?: boolean;
    date: string;
    today: string;
    initialPose: ProgressPhotoPose;
    initialPhotos: Partial<Record<ProgressPhotoPose, SelectedProgressPhoto>>;
    savedPhotos: Array<{url: string; pose?: string | null}>;
    overlays: Partial<Record<ProgressPhotoPose, {photo: {url: string}; date: string}>>;
    saving: boolean;
    error: string;
    saveImmediately: boolean;
}>();
const emit = defineEmits<{
    close: [];
    updateDate: [date: string];
    save: [photos: Partial<Record<ProgressPhotoPose, SelectedProgressPhoto>>];
}>();

const datePickerOpen = ref(false);
const dateFormatter = new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
const selectedDate = computed(() => parseDate(props.date && !dateInvalid.value ? props.date : props.today));

function selectDate(value: DateValue | undefined): void {
    if (!value || value.toString() > props.today) return;
    emit('updateDate', value.toString());
    datePickerOpen.value = false;
}

const pose = ref(props.initialPose);
const stage = ref<'choose' | 'capture' | 'review' | 'summary'>(props.mobile ? props.startAtPose ? 'choose' : 'summary' : 'capture');
const cameraStage = computed(() => stage.value === 'capture' || stage.value === 'review');
const photos = ref({...props.initialPhotos});
const candidate = ref<SelectedProgressPhoto | null>(null);
const video = ref<HTMLVideoElement | null>(null);
const libraryInput = ref<HTMLInputElement | null>(null);
const heading = ref<HTMLElement | null>(null);
const facing = ref<'user' | 'environment'>('user');
const ready = ref(false);
const starting = ref(false);
const preparing = ref(false);
const cameraError = ref('');
const permissionDenied = ref(false);
const showPrevious = ref(false);
const timerSeconds = ref(10);
const countdown = ref(0);
const confirmDiscard = ref(false);
const canOpenSettings = import.meta.env.MODE === 'ios' || import.meta.env.MODE === 'android';
const dateInvalid = computed(() => props.dateEditable && (!/^\d{4}-\d{2}-\d{2}$/.test(props.date) || props.date > props.today));
const count = computed(() => progressPhotoPoses.filter(key => photos.value[key]).length);
const photosChanged = computed(() => progressPhotoPoses.some(key => photos.value[key]?.file !== props.initialPhotos[key]?.file));
const overlay = computed(() => props.overlays[pose.value]);
const busy = computed(() => props.saving || preparing.value);
const cameraLoading = computed(() => stage.value === 'capture' && !cameraError.value && (!ready.value || preparing.value));
const title = computed(() => stage.value === 'choose' ? `${photos.value[pose.value] || props.savedPhotos.some(photo => photo.pose === pose.value) ? 'Replace' : 'Add'} ${progressPhotoLabels[pose.value].toLowerCase()} photo` : stage.value === 'summary' ? (props.mobile ? 'Progress photos' : 'Review photos') : `${stage.value === 'review' ? 'Review' : 'Take'} ${progressPhotoLabels[pose.value].toLowerCase()} photo`);
let stream: MediaStream | null = null;
let cameraRequest = 0;
let disposed = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let preparationRequest = 0;
let cancelPreparationWait: (() => void) | undefined;
const ownedPreviews = new Set<string>();

function cancelPreparation(): void {
    preparationRequest++;
    cancelPreparationWait?.();
    cancelPreparationWait = undefined;
    preparing.value = false;
}

function cancelCountdown(): void {
    clearTimeout(timer);
    countdown.value = 0;
}

function stopCamera(): void {
    cameraRequest++;
    cancelCountdown();
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    ready.value = false;
    starting.value = false;
    if (video.value) {
        video.value.srcObject = null;
    }
}

async function startCamera(): Promise<void> {
    stopCamera();
    const request = cameraRequest;
    cameraError.value = '';
    permissionDenied.value = false;
    starting.value = true;

    try {
        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error('CameraUnavailable');
        }
        const acquired = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: {ideal: facing.value}, width: {ideal: 1920}, height: {ideal: 1440}}});
        if (disposed || request !== cameraRequest) {
            acquired.getTracks().forEach(track => track.stop());
            return;
        }
        stream = acquired;
        await nextTick();
        if (disposed || request !== cameraRequest) {
            return;
        }
        if (video.value) {
            video.value.srcObject = acquired;
            await video.value.play();
        }
    } catch (error) {
        if (disposed || request !== cameraRequest) {
            return;
        }
        permissionDenied.value = error instanceof Error && ['NotAllowedError', 'PermissionDeniedError'].includes(error.name);
        cameraError.value = permissionDenied.value
            ? 'Allow camera access in Settings, or choose a photo from your library.'
            : 'Could not open the camera. Try again or choose from your library.';
        stopCamera();
    } finally {
        if (request === cameraRequest) {
            starting.value = false;
        }
    }
}

async function openCameraSettings(): Promise<void> {
    try {
        await BridgeCall('System.OpenAppSettings');
    } catch {
        cameraError.value = 'Open Buff in your device Settings to allow camera access.';
    }
}

function releasePhoto(photo: SelectedProgressPhoto | null | undefined): void {
    if (photo && ownedPreviews.delete(photo.preview)) {
        URL.revokeObjectURL(photo.preview);
    }
}

async function reviewFile(file: File, request = preparationRequest): Promise<void> {
    const resized = await resizePhoto(file);
    if (disposed || request !== preparationRequest) {
        return;
    }
    releasePhoto(candidate.value);
    const preview = URL.createObjectURL(resized);
    ownedPreviews.add(preview);
    candidate.value = {file: resized, preview, pose: pose.value};
    stopCamera();
    stage.value = 'review';
}

async function capture(): Promise<void> {
    const camera = video.value;
    if (!camera || !ready.value || busy.value) {
        return;
    }
    preparing.value = true;
    cameraError.value = '';
    try {
        const canvas = document.createElement('canvas');
        canvas.width = camera.videoWidth;
        canvas.height = camera.videoHeight;
        const context = canvas.getContext('2d');
        if (!context || !canvas.width || !canvas.height) {
            throw new Error('Camera frame unavailable');
        }
        if (facing.value === 'user') {
            context.translate(canvas.width, 0);
            context.scale(-1, 1);
        }
        context.drawImage(camera, 0, 0);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
        if (!blob) {
            throw new Error('Camera frame unavailable');
        }
        hapticImpact();
        await reviewFile(new File([blob], `${pose.value}-${Date.now()}.jpg`, {type: 'image/jpeg'}));
    } catch {
        cameraError.value = 'Could not capture that photo. Try again or choose from your library.';
    } finally {
        preparing.value = false;
    }
}

function takePhoto(): void {
    if (!ready.value || busy.value || countdown.value) {
        return;
    }
    countdown.value = timerSeconds.value;
    const tick = (): void => {
        if (countdown.value === 0) {
            void capture();
            return;
        }
        timer = setTimeout(() => {
            countdown.value--;
            tick();
        }, 1000);
    };
    tick();
}

async function chooseFromLibrary(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || busy.value) {
        return;
    }
    stopCamera();
    const request = ++preparationRequest;
    preparing.value = true;
    cameraError.value = '';
    stage.value = 'review';
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let cancelWait = (): void => {};
    const deadline = new Promise<void>((resolve, reject) => {
        cancelWait = resolve;
        timeout = setTimeout(() => reject(new Error('Photo preparation timed out.')), 15_000);
    });
    cancelPreparationWait = cancelWait;
    try {
        await nextTick();
        // Give the native picker time to dismiss before decoding the selected image.
        await (window.scheduler?.yield?.() ?? new Promise<void>(resolve => setTimeout(resolve, 0)));
        if (!disposed && request === preparationRequest) await Promise.race([reviewFile(file, request), deadline]);
    } catch {
        if (!disposed && request === preparationRequest) {
            cancelPreparation();
            stage.value = props.mobile ? 'choose' : 'capture';
            cameraError.value = 'Could not prepare that image. Choose another photo.';
        }
    } finally {
        clearTimeout(timeout);
        if (cancelPreparationWait === cancelWait) cancelPreparationWait = undefined;
        if (request === preparationRequest) preparing.value = false;
    }
}

function takePose(key: ProgressPhotoPose): void {
    if (busy.value) {
        return;
    }
    releasePhoto(candidate.value);
    candidate.value = null;
    pose.value = key;
    if (props.mobile) {
        stopCamera();
        stage.value = 'choose';
    } else {
        stage.value = 'capture';
        void startCamera();
    }
}

function beginCapture(): void {
    stage.value = 'capture';
    void startCamera();
}

function reviewSet(): void {
    cancelPreparation();
    stopCamera();
    releasePhoto(candidate.value);
    candidate.value = null;
    stage.value = 'summary';
}

function saveSession(): void {
    if (busy.value || (count.value === 0 && (!props.mobile || !photosChanged.value))) {
        return;
    }
    stopCamera();
    emit('save', photos.value);
}

function usePhoto(): void {
    if (busy.value || !candidate.value) {
        return;
    }
    releasePhoto(photos.value[pose.value]);
    photos.value[pose.value] = candidate.value;
    candidate.value = null;
    if (props.mobile) {
        reviewSet();
        return;
    }
    const next = nextProgressPhotoPose(pose.value, [...progressPhotoPoses.filter(key => photos.value[key]), ...props.savedPhotos.map(photo => photo.pose)]);
    if (next) {
        takePose(next);
    } else {
        reviewSet();
    }
}

function requestClose(): void {
    if (props.saving || (preparing.value && stage.value !== 'review')) {
        return;
    }
    if (preparing.value) {
        cancelPreparation();
        stage.value = props.mobile ? 'summary' : 'capture';
    }
    stopCamera();
    if (candidate.value || (props.mobile ? photosChanged.value : ownedPreviews.size > 0)) {
        confirmDiscard.value = true;
    } else {
        emit('close');
    }
}

function keepEditing(): void {
    confirmDiscard.value = false;
    if (stage.value === 'capture') {
        void startCamera();
    }
}

function handleVisibilityChange(): void {
    if (document.hidden) {
        stopCamera();
    } else if (stage.value === 'capture' && !confirmDiscard.value) {
        void startCamera();
    }
}

watch(title, async () => {
    await nextTick();
    heading.value?.focus({preventScroll: true});
});
onMounted(() => {
    if (stage.value === 'capture') void startCamera();
    document.addEventListener('visibilitychange', handleVisibilityChange);
});
onUnmounted(() => {
    disposed = true;
    cancelPreparation();
    stopCamera();
    ownedPreviews.forEach(preview => URL.revokeObjectURL(preview));
    document.removeEventListener('visibilitychange', handleVisibilityChange);
});
</script>

<template>
    <AppSheet
        :open="true"
        labelled-by="progress-photo-title"
        :title="title"
        description="Take or import front, side, and back photos, review them, then save."
        variant="drawer"
        viewport
        :dismissible="!busy && !confirmDiscard"
        class="progress-photo-drawer px-0 max-[360px]:px-0"
        :class="cameraStage ? `progress-photo-camera data-[side=bottom]:h-[min(48rem,88dvh)] bg-brand-night pt-0 text-brand-white ${mobile ? 'data-[side=bottom]:shadow-none' : ''}` : 'data-[side=bottom]:h-auto bg-background text-foreground'"
        @close="requestClose"
    >
        <header class="relative z-10 flex shrink-0 items-center justify-between gap-3 px-5 pb-3" :class="cameraStage ? 'pt-8' : 'pt-2'">
            <BackButton v-if="mobile && stage !== 'summary'" :disabled="saving || (preparing && stage !== 'review')" aria-label="Back to all photos" @click="reviewSet" />
            <div class="min-w-0 flex-1">
                <h2 id="progress-photo-title" ref="heading" class="text-xl font-semibold tracking-tight outline-none" tabindex="-1">{{ title }}</h2>
                <p v-if="date !== today" class="mt-1 text-xs" :class="cameraStage ? 'text-brand-white/75' : 'text-muted-foreground'">{{ formatDisplayDate(date) }}</p>
            </div>
            <CloseButton :disabled="saving || (preparing && stage !== 'review')" :class="{'bg-brand-night/50 text-brand-white hover:bg-brand-night/70': cameraStage}" aria-label="Close photo session" @click="requestClose" />
        </header>

        <div v-if="dateEditable && stage === 'summary'" class="flex shrink-0 items-center justify-between gap-3 px-5 pb-3">
            <span id="progress-photo-date-label" class="text-sm font-medium">Date</span>
            <Popover v-model:open="datePickerOpen">
                <PopoverTrigger as-child>
                    <Button id="progress-photo-date" type="button" variant="surface" class="h-11 w-48 justify-center rounded-xl text-center font-normal" :disabled="busy" aria-labelledby="progress-photo-date-label progress-photo-date">
                        {{ dateFormatter.format(parseLocalDate(selectedDate.toString())) }}
                    </Button>
                </PopoverTrigger>
                <PopoverContent align="end" class="w-auto p-2">
                    <Calendar :model-value="selectedDate" :max-value="parseDate(today)" layout="month-and-year" @update:model-value="selectDate" />
                </PopoverContent>
            </Popover>
        </div>

        <div v-if="cameraStage && !mobile" class="relative z-10 mx-5 mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2">
            <nav aria-label="Photo poses" class="grid shrink-0 grid-cols-3 gap-1 rounded-xl bg-brand-night/50 p-1">
                <button v-for="key in progressPhotoPoses" :key="key" type="button" class="relative flex min-h-9 min-w-16 items-center justify-center gap-1 rounded-lg px-3 text-xs font-medium before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']" :class="key === pose ? 'bg-brand-white text-brand-night' : 'text-brand-white'" :aria-current="key === pose ? 'step' : undefined" :disabled="busy || countdown > 0 || stage === 'review'" @click="takePose(key)">
                    <Check v-if="photos[key] || savedPhotos.some(photo => photo.pose === key)" weight="regular" :size="12" aria-hidden="true" />{{ progressPhotoLabels[key] }}
                </button>
            </nav>
            <Button v-if="stage === 'capture' && (!mobile || count > 0)" type="button" variant="inverse" size="sm" class="bg-brand-night/50 px-3 text-xs text-brand-white hover:bg-brand-night/70" :disabled="busy" :aria-label="count ? `Review ${count} ${count === 1 ? 'photo' : 'photos'}` : 'Skip to review'" @click="reviewSet">Done</Button>
        </div>

        <div v-if="stage === 'summary'" class="min-h-0 overflow-y-auto overscroll-contain px-5 py-2" :class="{'pb-(--drawer-bottom-padding)': mobile && count === 0 && !photosChanged && !error}">
            <div class="grid grid-cols-3 gap-2">
                <div v-for="key in progressPhotoPoses" :key="key" class="relative min-w-0">
                    <button type="button" class="relative flex w-full flex-col items-center justify-center gap-2 overflow-hidden bg-muted" :class="mobile ? 'aspect-[3/4] rounded-xl' : 'aspect-[2/3] rounded-2xl'" :disabled="busy" :aria-label="`${photos[key] || savedPhotos.some(photo => photo.pose === key) ? 'Retake' : 'Take'} ${progressPhotoLabels[key].toLowerCase()} photo`" @click="takePose(key)">
                        <template v-if="photos[key] || savedPhotos.find(photo => photo.pose === key)">
                            <img :src="photos[key]?.preview ?? savedPhotos.find(photo => photo.pose === key)?.url" :alt="`${progressPhotoLabels[key]} progress`" class="absolute inset-0 size-full" :class="mobile ? 'object-contain' : 'object-cover'">
                            <span v-if="!mobile" class="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-brand-night/80 to-transparent" aria-hidden="true" />
                            <span v-if="!mobile" class="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 p-3 text-xs font-medium text-brand-white"><span>{{ progressPhotoLabels[key] }}</span><RetakeIcon weight="regular" :size="16" class="shrink-0" aria-hidden="true" /></span>
                        </template>
                        <template v-else>
                            <Camera weight="regular" :size="24" class="text-muted-foreground" aria-hidden="true" />
                            <span v-if="!mobile" class="text-xs font-medium">{{ progressPhotoLabels[key] }}</span>
                        </template>
                    </button>
                    <p v-if="mobile" class="mt-2 text-sm font-medium">{{ progressPhotoLabels[key] }}</p>
                    <Button v-if="photos[key]" type="button" variant="inverse" size="icon-sm" class="absolute right-1 top-1 bg-brand-night/50 text-brand-white before:absolute before:-inset-1 before:content-[''] hover:bg-brand-night/70" :disabled="busy" :aria-label="`Remove ${progressPhotoLabels[key].toLowerCase()} photo`" @click="releasePhoto(photos[key]); delete photos[key]"><RemoveIcon weight="regular" :size="16" aria-hidden="true" /></Button>
                </div>
            </div>
        </div>

        <div v-if="cameraStage" class="absolute inset-0 -z-10 overflow-hidden bg-brand-night text-brand-white">
            <img v-if="stage === 'review' && candidate" :src="candidate.preview" :alt="`${progressPhotoLabels[pose]} photo to review`" class="absolute inset-0 size-full" :class="mobile ? 'object-contain' : 'object-cover'">
            <template v-else>
                <video ref="video" autoplay muted playsinline disablepictureinpicture controlslist="nodownload noplaybackrate noremoteplayback" class="pointer-events-none absolute inset-0 size-full object-cover" :class="[facing === 'user' ? '-scale-x-100' : '', ready ? 'opacity-100' : 'opacity-0']" @playing="ready = true" />
                <img v-if="showPrevious && overlay && ready" :src="overlay.photo.url" alt="" class="pointer-events-none absolute inset-0 size-full object-cover opacity-30">
                <div v-if="countdown" class="pointer-events-none absolute inset-0 bg-black/15" aria-hidden="true" />
            </template>
            <div v-if="cameraLoading" class="pointer-events-none absolute inset-0 bg-brand-night/60" aria-hidden="true" />
            <div class="pointer-events-none absolute inset-x-0 top-0 h-56 bg-linear-to-b from-brand-night/70 to-transparent" aria-hidden="true" />
        </div>

        <div v-if="stage === 'capture' || (stage === 'review' && preparing)" class="relative min-h-0 flex-1">
            <div v-if="preparing" class="absolute inset-0 flex flex-col items-center justify-center gap-3" role="status"><Spinner weight="regular" :size="32" class="motion-safe:animate-spin" aria-hidden="true" /><span class="text-sm">Preparing photo…</span></div>
            <div v-else-if="cameraLoading" class="absolute inset-0 grid place-items-center" role="status"><Spinner weight="regular" :size="32" class="motion-safe:animate-spin" aria-hidden="true" /><span class="sr-only">Opening camera…</span></div>
            <div v-else-if="cameraError" class="absolute inset-0 overflow-y-auto overscroll-contain px-6 py-3 text-center">
                <div class="flex min-h-full flex-col items-center justify-center gap-3">
                    <p class="text-sm" role="alert">{{ cameraError }}</p>
                    <Button v-if="permissionDenied && canOpenSettings" type="button" variant="inverse" @click="openCameraSettings">Open Buff settings</Button>
                    <Button v-else type="button" variant="inverse" @click="startCamera">Try camera again</Button>
                </div>
            </div>
            <div v-if="countdown" class="pointer-events-none absolute inset-0 grid place-items-center" role="status" aria-atomic="true"><span class="text-8xl font-semibold tabular-nums">{{ countdown }}</span></div>
        </div>

        <div v-if="stage === 'capture'" class="relative z-10 mx-5 mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2 text-brand-white">
            <fieldset class="flex items-center gap-1 rounded-xl bg-brand-night/50 p-1" :disabled="busy || countdown > 0">
                <legend class="sr-only">Capture timer</legend>
                <TimerIcon weight="regular" :size="22" class="mx-2 shrink-0 text-brand-white/75" aria-hidden="true" />
                <label v-for="seconds in [0, 3, 10]" :key="seconds" class="relative grid min-h-9 min-w-11 cursor-pointer place-items-center rounded-lg text-xs tabular-nums before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']" :class="timerSeconds === seconds ? 'bg-brand-white/20 font-semibold' : 'text-brand-white/75'">
                    <input v-model="timerSeconds" type="radio" name="progress-photo-timer" :value="seconds" class="sr-only">{{ seconds ? `${seconds}s` : 'Off' }}
                </label>
            </fieldset>
            <button v-if="overlay" type="button" class="grid size-11 place-items-center rounded-xl" :class="showPrevious ? 'bg-brand-white text-brand-night' : 'bg-brand-night/50'" :aria-label="`Match previous ${progressPhotoLabels[pose].toLowerCase()} photo from ${formatDisplayDate(overlay.date)}`" :title="`Match last photo · ${formatDisplayDate(overlay.date)}`" :aria-pressed="showPrevious" :disabled="busy || countdown > 0" @click="showPrevious = !showPrevious"><OverlayIcon weight="regular" :size="22" aria-hidden="true" /></button>
        </div>

        <footer v-if="!mobile || stage !== 'summary' || count > 0 || photosChanged || error" class="relative z-10 shrink-0 space-y-2 bg-popover px-5 pt-3 text-popover-foreground" :class="cameraStage ? 'mt-auto max-h-[50%] overflow-y-auto overscroll-contain rounded-t-3xl pb-[calc(0.75rem+var(--app-inset-bottom))]' : 'pb-(--drawer-bottom-padding)'">
            <p v-if="error || (stage === 'choose' && cameraError)" class="text-sm text-destructive" role="alert">{{ error || cameraError }}</p>
            <template v-if="stage === 'choose'">
                <Button type="button" class="w-full" :disabled="busy" @click="beginCapture"><Camera :size="20" aria-hidden="true" />Take photo</Button>
                <Button type="button" variant="surface" class="w-full" :disabled="busy" @click="libraryInput?.click()"><ImageIcon :size="20" aria-hidden="true" />Choose from library</Button>
            </template>
            <template v-else-if="stage === 'capture'">
                <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                    <Button type="button" variant="secondary" size="icon" aria-label="Flip camera" :disabled="busy || starting || countdown > 0" @click="facing = facing === 'user' ? 'environment' : 'user'; startCamera()"><SwitchCamera :size="22" aria-hidden="true" /></Button>
                    <button type="button" class="flex size-16 items-center justify-center rounded-full border-4 p-1 disabled:opacity-40" :class="countdown ? 'border-foreground' : 'border-primary'" :disabled="!countdown && (!ready || busy)" :aria-label="countdown ? 'Cancel timer' : timerSeconds ? `Take photo in ${timerSeconds} seconds` : 'Take photo'" @click="countdown ? cancelCountdown() : takePhoto()"><span :class="countdown ? 'size-6 rounded-sm bg-foreground' : 'size-full rounded-full bg-primary'" aria-hidden="true" /></button>
                    <Button type="button" variant="secondary" size="icon" class="justify-self-end" :aria-label="`Choose ${progressPhotoLabels[pose].toLowerCase()} from library`" :disabled="busy || countdown > 0" @click="libraryInput?.click()"><ImageIcon :size="22" aria-hidden="true" /></Button>
                </div>
            </template>
            <template v-else-if="stage === 'review'">
                <div class="grid min-h-16 grid-cols-2 items-center gap-3">
                    <Button type="button" variant="surface" @click="preparing ? reviewSet() : takePose(pose)"><RetakeIcon weight="regular" :size="18" aria-hidden="true" />{{ preparing ? 'Cancel' : mobile ? 'Choose again' : 'Retake' }}</Button>
                    <Button type="button" :disabled="busy || !candidate" @click="usePhoto"><Check weight="regular" :size="18" aria-hidden="true" />Use photo</Button>
                </div>
            </template>
            <Button v-else type="button" class="w-full" :disabled="dateInvalid || (count === 0 && (!mobile || !photosChanged))" :loading="saving" loading-label="Saving photos…" @click="saveSession"><Check weight="regular" :size="18" aria-hidden="true" />{{ count ? `${saveImmediately ? 'Save' : 'Use'} ${count} ${count === 1 ? 'photo' : 'photos'}` : `${saveImmediately ? 'Save' : 'Use'} changes` }}</Button>
        </footer>
        <input ref="libraryInput" type="file" accept="image/*" class="sr-only" aria-label="Choose progress photo" :disabled="saving" @change="chooseFromLibrary">
        <ConfirmSheet
            :open="confirmDiscard"
            :content-class="mobile ? 'z-60' : undefined"
            :overlay-class="mobile ? 'z-60' : undefined"
            title="Discard photos?"
            message="Photos from this session have not been saved."
            cancel-label="Keep editing"
            confirm-label="Discard"
            @cancel="keepEditing"
            @confirm="emit('close')"
        />
    </AppSheet>
</template>

<style scoped>
:global(.progress-photo-camera [data-drawer-handle]) {
    position: absolute;
    inset: 0 0 auto;
    padding-block: 0.75rem;
}

:global(.progress-photo-camera [data-drawer-handle] > [aria-hidden]) {
    background: rgb(255 255 255 / 0.5);
}
</style>
