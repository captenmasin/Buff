<script setup lang="ts">
import CloseButton from '../CloseButton.vue';
import BackButton from '../BackButton.vue';
import {router, useForm} from '@inertiajs/vue3';
import axios from 'axios';
import {computed, inject, nextTick, onUnmounted, ref, useId, watch} from 'vue';
import {PhArrowRight as ArrowRight, PhKeyboard as Keyboard, PhCheck as Check, PhSpinnerGap as LoaderCircle, PhPlus as Plus, PhBarcode as ScanBarcode, PhMagnifyingGlass as Search} from '@phosphor-icons/vue';
import {smartMealType, formatMacro, type MealType, type PreviousMeal, type FoodProduct, type FoodSearchResult, type PortionOption} from '../../foodLogging';
import {responseErrorMessage} from '../../foodRequests';
import {hapticImpact} from '../../haptics';
import AppSheet from '../AppSheet.vue';
import FoodThumbnail from '../FoodThumbnail.vue';
import MacroSummary from './MacroSummary.vue';
import MealTypePicker from './MealTypePicker.vue';
import Button from '../ui/button/Button.vue';
import Input from '../ui/input/Input.vue';
import {NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput} from '../ui/number-field';
import Select from '../ui/select/Select.vue';
import SelectContent from '../ui/select/SelectContent.vue';
import SelectItem from '../ui/select/SelectItem.vue';
import SelectTrigger from '../ui/select/SelectTrigger.vue';
import SelectValue from '../ui/select/SelectValue.vue';

const props = defineProps<{
    date: string;
    mealTypes: MealType[];
    meal?: MealType | null;
    inline?: boolean;
}>();
const emit = defineEmits<{
    'update:meal': [meal: MealType];
    dismiss: [];
}>();
const selectedMealType = ref<MealType>(props.meal ?? smartMealType());
const barcodeInputId = useId();
const openFoodEditor = inject<(mode: 'custom', meal?: MealType) => void>('openFoodEditor');
const openAddDrawer = inject<() => void>('openAddDrawer');

function setMealType(meal: MealType) {
    selectedMealType.value = meal;
    emit('update:meal', meal);
}

watch(() => props.meal, (meal) => {
    selectedMealType.value = meal ?? smartMealType();
});

const barcode = ref('');
const lookupError = ref('');
const lookupLoading = ref(false);
const cameraError = ref('');
const scannerStarting = ref(false);
const webScannerOpen = ref(false);
const webScannerReady = ref(false);
const webScannerVideo = ref<HTMLVideoElement | null>(null);
const webScannerControls = ref<{ stop(): void } | null>(null);
let webScannerStream: MediaStream | null = null;
const scannerAttempt = ref(0);
const scannedCode = ref('');
const scannerFrame = ref<string | null>(null);
let barcodeLookup: AbortController | null = null;
const product = ref<FoodProduct | null>(null);
const portionOptions = ref<PortionOption[]>([]);
const selectedPortionKey = ref('');
const manualBarcodeOpen = ref(false);

const selectedPreviousMeal = ref<PreviousMeal | null>(null);
const previousMealPortionQuantity = ref<number | null>(null);
const previousMealPortionUnit = ref('g');

const barcodeMealForm = useForm({
    date: props.date,
    meal_type: selectedMealType.value,
    add_method: 'barcode',
    food_product_id: '',
    portion_quantity: 100,
    portion_unit: 'g',
});


const barcodeCalories = computed(() => {
    if (!product.value) return 0;

    return Math.round(Number(product.value.calories_per_100) * (Number(barcodeMealForm.portion_quantity) / 100));
});

const barcodePortionMacros = computed(() => {
    if (!product.value) {
        return {
            calories: 0,
            protein_g: 0,
            carbs_g: 0,
            fat_g: 0,
        };
    }

    const factor = Math.max(Number(barcodeMealForm.portion_quantity) || 0, 0) / 100;

    return {
        calories: barcodeCalories.value,
        protein_g: roundMacro(Number(product.value.protein_per_100) * factor),
        carbs_g: roundMacro(Number(product.value.carbs_per_100) * factor),
        fat_g: roundMacro(Number(product.value.fat_per_100) * factor),
    };
});

const previousMealHasPortion = computed(() => {
    return selectedPreviousMeal.value?.portion_quantity !== null
        && selectedPreviousMeal.value?.portion_quantity !== undefined
        && selectedPreviousMeal.value?.portion_unit !== null;
});

const previousMealCalories = computed(() => {
    if (!selectedPreviousMeal.value) return 0;

    if (!previousMealHasPortion.value || !previousMealPortionQuantity.value) {
        return selectedPreviousMeal.value.calories;
    }

    return Math.round(Number(selectedPreviousMeal.value.calories) * (Number(previousMealPortionQuantity.value) / Number(selectedPreviousMeal.value.portion_quantity)));
});

const previousMealPortionMacros = computed(() => {
    if (!selectedPreviousMeal.value) {
        return {
            calories: 0,
            protein_g: 0,
            carbs_g: 0,
            fat_g: 0,
        };
    }

    if (!previousMealHasPortion.value || !previousMealPortionQuantity.value) {
        return {
            calories: selectedPreviousMeal.value.calories,
            protein_g: Number(selectedPreviousMeal.value.protein_g),
            carbs_g: Number(selectedPreviousMeal.value.carbs_g),
            fat_g: Number(selectedPreviousMeal.value.fat_g),
        };
    }

    const factor = Number(previousMealPortionQuantity.value) / Number(selectedPreviousMeal.value.portion_quantity);

    return {
        calories: previousMealCalories.value,
        protein_g: roundMacro(Number(selectedPreviousMeal.value.protein_g) * factor),
        carbs_g: roundMacro(Number(selectedPreviousMeal.value.carbs_g) * factor),
        fat_g: roundMacro(Number(selectedPreviousMeal.value.fat_g) * factor),
    };
});

const activeFoodMacros = computed(() => {
    if (selectedPreviousMeal.value) {
        return previousMealPortionMacros.value;
    }

    return barcodePortionMacros.value;
});

const activeFoodCalories = computed(() => activeFoodMacros.value.calories);
const activeFoodHasPortion = computed(() => Boolean(product.value || previousMealHasPortion.value));
const activeFoodPortionQuantity = computed({
    get() {
        return selectedPreviousMeal.value ? previousMealPortionQuantity.value : barcodeMealForm.portion_quantity;
    },
    set(value: number | null) {
        if (selectedPreviousMeal.value) {
            previousMealPortionQuantity.value = value;
            return;
        }

        barcodeMealForm.portion_quantity = value ?? 0;
    },
});
const activeFoodPortionUnit = computed({
    get() {
        return selectedPreviousMeal.value ? previousMealPortionUnit.value : barcodeMealForm.portion_unit;
    },
    set(value: string) {
        if (selectedPreviousMeal.value) {
            previousMealPortionUnit.value = value;
            return;
        }

        barcodeMealForm.portion_unit = value;
    },
});
const activeFoodPortionOptions = computed<PortionOption[]>(() => {
    if (product.value) {
        return portionOptions.value;
    }

    if (!selectedPreviousMeal.value || !previousMealHasPortion.value || selectedPreviousMeal.value.portion_quantity === null) {
        return [];
    }

    return [{
        label: `${formatMacro(Number(selectedPreviousMeal.value.portion_quantity))}${selectedPreviousMeal.value.portion_unit || previousMealPortionUnit.value}`,
        quantity: selectedPreviousMeal.value.portion_quantity,
        unit: selectedPreviousMeal.value.portion_unit || previousMealPortionUnit.value,
    }];
});
const selectedPortion = computed(() => selectedPortionKey.value === '' ? null : activeFoodPortionOptions.value[Number(selectedPortionKey.value)] ?? null);


const foodAddSheetOpen = computed(() => Boolean(product.value || selectedPreviousMeal.value));
const opened = computed(() => webScannerOpen.value || foodAddSheetOpen.value);
const busy = computed(() => barcodeMealForm.processing);


function selectPortion(option: PortionOption, index: number) {
    selectedPortionKey.value = String(index);
    activeFoodPortionQuantity.value = option.quantity;
    activeFoodPortionUnit.value = option.unit;
}

function applySelectedPortion() {
    if (!selectedPortion.value) return;

    selectPortion(selectedPortion.value, Number(selectedPortionKey.value));
}

function roundMacro(value: number) {
    return Math.round(value * 10) / 10;
}


function portionOptionLabel(option: PortionOption) {
    return option.label || `${option.quantity}${option.unit}`;
}

function captureScannerFrame(): string | null {
    const video = webScannerVideo.value;
    if (!video?.videoWidth || !video.videoHeight) return null;

    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) return null;

    try {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', 0.8);
    } catch {
        return null;
    }
}

function acceptBarcode(code: string) {
    if (scannedCode.value || lookupLoading.value) return;

    scannerFrame.value = captureScannerFrame();
    stopScannerCapture();
    scannedCode.value = code;
    barcode.value = code;
    webScannerOpen.value = true;
    void hapticImpact(40);
    void lookup(code);
}

async function lookup(scannedBarcode: string | null = null) {
    if (lookupLoading.value) return;

    const request = new AbortController();
    barcodeLookup = request;
    lookupError.value = '';
    lookupLoading.value = true;
    selectedPreviousMeal.value = null;

    try {
        const response = await axios.post('/barcode/lookup', {
            barcode: scannedBarcode || barcode.value,
        }, {signal: request.signal});
        if (request.signal.aborted) return;

        portionOptions.value = response.data.portion_options || [];
        barcode.value = response.data.product.barcode;
        scannedCode.value = barcode.value;
        barcodeMealForm.food_product_id = response.data.product.id;
        barcodeMealForm.add_method = 'barcode';
        barcodeMealForm.portion_unit = response.data.product.nutrition_unit || 'g';
        barcodeMealForm.portion_quantity = 100;
        barcodeMealForm.clearErrors();
        selectedPortionKey.value = '';
        product.value = response.data.product;
        manualBarcodeOpen.value = false;

        if (!scannedBarcode) {
            void hapticImpact();
        }

        if (portionOptions.value.length > 0) {
            selectPortion(portionOptions.value[0], 0);
        }
    } catch (error) {
        if (request.signal.aborted) return;

        product.value = null;
        lookupError.value = responseErrorMessage(error, 'barcode', 'Could not look up that barcode. Add it as custom food instead.');
    } finally {
        if (barcodeLookup === request) {
            barcodeLookup = null;
            lookupLoading.value = false;
        }
    }
}


function selectFoodProduct(foodProduct: FoodProduct) {
    barcodeMealForm.clearErrors();
    selectedPreviousMeal.value = null;
    product.value = foodProduct;
    portionOptions.value = [
        { label: `100${foodProduct.nutrition_unit || 'g'}`, quantity: 100, unit: foodProduct.nutrition_unit || 'g' },
    ];
    barcode.value = foodProduct.barcode;
    barcodeMealForm.food_product_id = foodProduct.id;
    barcodeMealForm.add_method = 'search';
    barcodeMealForm.portion_unit = foodProduct.nutrition_unit || 'g';
    selectPortion(portionOptions.value[0], 0);
    hapticImpact();
}

function selectPreviousMeal(meal: PreviousMeal) {
    selectedPreviousMeal.value = meal;
    product.value = null;
    previousMealPortionQuantity.value = meal.portion_quantity;
    previousMealPortionUnit.value = meal.portion_unit || 'g';
    selectedPortionKey.value = meal.portion_quantity ? '0' : '';
    hapticImpact();
}

function selectFoodResult(result: FoodSearchResult) {
    if (result.type === 'previous_meal') {
        selectPreviousMeal(result);
        return;
    }

    selectFoodProduct(result);
}

function openFoodResult(result: FoodSearchResult, meal: MealType | null = props.meal ?? null): void {
    closeLoggingSheet();
    selectedMealType.value = meal ?? smartMealType();
    barcodeMealForm.date = props.date;
    selectFoodResult(result);
}

function startScan() {
    if (scannerStarting.value || webScannerOpen.value) return;

    barcodeMealForm.date = props.date;
    void startWebScan();
}

function showManualBarcodeInput() {
    stopScannerCapture();
    lookupError.value = '';
    manualBarcodeOpen.value = true;
    webScannerOpen.value = true;
}

async function startWebScan() {
    stopWebScan();
    const attempt = scannerAttempt.value;
    const isCurrent = () => attempt === scannerAttempt.value;
    cameraError.value = '';
    scannerStarting.value = true;
    webScannerOpen.value = true;

    await nextTick();
    const video = webScannerVideo.value;
    if (!isCurrent()) return;

    if (!video || !navigator.mediaDevices?.getUserMedia) {
        cameraError.value = 'Camera scanning is unavailable on this device.';
        showManualBarcodeInput();
        return;
    }

    let stream: MediaStream | undefined;
    try {
        const cameraConstraints = {
            audio: false,
            video: {
                facingMode: { ideal: 'environment' },
            },
        };
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
            import('@zxing/browser'),
            import('@zxing/library'),
        ]);
        if (!isCurrent()) return;

        stream = await navigator.mediaDevices.getUserMedia(cameraConstraints);
        if (!isCurrent()) {
            stream.getTracks().forEach(track => track.stop());
            return;
        }
        webScannerStream = stream;
        const hints = new Map();

        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
            BarcodeFormat.EAN_13,
            BarcodeFormat.EAN_8,
            BarcodeFormat.UPC_A,
            BarcodeFormat.UPC_E,
            BarcodeFormat.CODE_128,
        ]);

        const reader = new BrowserMultiFormatReader(hints, {
            delayBetweenScanAttempts: 150,
            delayBetweenScanSuccess: 300,
        });
        const controls = await reader.decodeFromStream(
            stream,
            video,
            (result) => {
                const scanned = result?.getText();
                if (scanned && isCurrent()) acceptBarcode(scanned);
            },
        );

        if (!isCurrent()) {
            controls.stop();
            return;
        }

        webScannerControls.value = controls;
    } catch (error) {
        if (isCurrent()) {
            cameraError.value = cameraErrorMessage(error);
            showManualBarcodeInput();
        }
    } finally {
        if (isCurrent()) scannerStarting.value = false;
    }
}

function stopScannerCapture() {
    scannerAttempt.value++;
    if (webScannerControls.value) {
        webScannerControls.value.stop();
    } else {
        webScannerStream?.getTracks().forEach(track => track.stop());
    }
    webScannerControls.value = null;
    webScannerStream = null;
    webScannerReady.value = false;
    scannerStarting.value = false;
}

function stopWebScan() {
    stopScannerCapture();
    barcodeLookup?.abort();
    barcodeLookup = null;
    lookupLoading.value = false;
    lookupError.value = '';
    scannedCode.value = '';
    scannerFrame.value = null;
    webScannerOpen.value = false;
    manualBarcodeOpen.value = false;
}

function markWebScannerReady(event: Event) {
    if (event.currentTarget === webScannerVideo.value) webScannerReady.value = true;
}

function cameraErrorMessage(error: unknown) {
    const errorName = error instanceof DOMException || error instanceof Error ? error.name : null;

    if (errorName === 'NotAllowedError' || errorName === 'SecurityError') {
        return 'Camera permission was denied. You can enter the barcode below.';
    }

    if (errorName === 'NotFoundError' || errorName === 'OverconstrainedError') {
        return 'No usable camera was found.';
    }

    return 'The camera couldn’t start.';
}

function addBarcodeMeal() {
    barcodeMealForm.meal_type = selectedMealType.value;
    hapticImpact();
    barcodeMealForm.post('/meals/barcode', {onSuccess: dismissLoggingSheet});
}

function addPreviousMeal() {
    if (!selectedPreviousMeal.value) return;

    hapticImpact();

    const payload: {
        date: string;
        meal_type: MealType;
        portion_quantity?: number | null;
        portion_unit?: string;
    } = {
        date: props.date,
        meal_type: selectedMealType.value,
    };

    if (previousMealHasPortion.value) {
        payload.portion_quantity = previousMealPortionQuantity.value;
        payload.portion_unit = previousMealPortionUnit.value;
    }

    router.post(`/meals/${selectedPreviousMeal.value.id}/repeat`, payload, { preserveScroll: true, onSuccess: dismissLoggingSheet, onError: errors => barcodeMealForm.setError(errors) });
}

function closeFoodAddSheet() {
    barcodeMealForm.clearErrors();
    selectedPreviousMeal.value = null;
    previousMealPortionQuantity.value = null;
    previousMealPortionUnit.value = 'g';
    product.value = null;
    selectedPortionKey.value = '';
}

function closeLoggingSheet() {
    if (webScannerOpen.value) stopWebScan();

    closeFoodAddSheet();
}

function dismissLoggingSheet() {
    closeLoggingSheet();
    emit('dismiss');
}

function suspendLoggingSheet(): (() => void) | null {
    if (!webScannerOpen.value) return null;

    closeLoggingSheet();
    return startScan;
}

function back() {
    if (barcodeMealForm.processing) return;

    if (foodAddSheetOpen.value && webScannerOpen.value) {
        scanAgain();
        return;
    }

    closeLoggingSheet();
    openAddDrawer?.();
}

function scanAgain() {
    closeFoodAddSheet();
    void startWebScan();
}

watch(foodAddSheetOpen, (reviewOpen) => {
    if (!webScannerOpen.value) return;

    document.getElementById(reviewOpen ? 'food-add-title' : 'barcode-scanner-title')?.focus({preventScroll: true});
}, {flush: 'post'});

onUnmounted(stopWebScan);

defineExpose({startScan, openFoodResult, selectFoodResult, scannerStarting, closeLoggingSheet, suspendLoggingSheet, opened, busy});
</script>

<template>
    <AppSheet
        :open="webScannerOpen || foodAddSheetOpen"
        :inline="inline"
        :labelled-by="webScannerOpen && !foodAddSheetOpen ? 'barcode-scanner-title' : 'food-add-title'"
        :title="webScannerOpen && !foodAddSheetOpen ? (manualBarcodeOpen ? 'Enter barcode' : 'Scan barcode') : 'Add food'"
        :description="webScannerOpen && !foodAddSheetOpen ? 'Scan or enter a food barcode.' : 'Review this food before adding it to your day.'"
        variant="drawer"
        viewport
        :dismissible="!barcodeMealForm.processing"
        :class="webScannerOpen ? 'barcode-scanner-drawer border-0 bg-brand-night p-0 text-brand-white' : 'food-search-drawer px-5 pt-2'"
        :data-manual-barcode="webScannerOpen && manualBarcodeOpen || undefined"
        @close="dismissLoggingSheet"
        @back="back"
    >
        <BackButton v-if="foodAddSheetOpen && !webScannerOpen" class="mb-3 shrink-0 self-start" aria-label="Back to Add options" :disabled="barcodeMealForm.processing" @click="back" />
        <header v-if="webScannerOpen" class="relative z-20 flex shrink-0 items-center gap-3 px-5 pt-6 pb-4">
            <BackButton :aria-label="foodAddSheetOpen ? 'Back to scanner' : 'Back to Add options'" :disabled="barcodeMealForm.processing" @click="back" />
            <h2 id="barcode-scanner-title" class="min-w-0 flex-1 text-xl font-semibold outline-none" tabindex="-1">{{ foodAddSheetOpen ? 'Add food' : manualBarcodeOpen ? 'Enter barcode' : 'Scan barcode' }}</h2>
            <Button v-if="foodAddSheetOpen" type="button" variant="ghost" size="sm" class="rounded-xl bg-brand-night/60 text-brand-white hover:bg-brand-night/80" :disabled="barcodeMealForm.processing" @click="scanAgain">
                Scan again
            </Button>
            <CloseButton aria-label="Close scanner" :disabled="barcodeMealForm.processing" @click="dismissLoggingSheet" />
        </header>
        <CloseButton v-else class="absolute top-4 right-3.5" aria-label="Close add food" :disabled="barcodeMealForm.processing" @click="dismissLoggingSheet" />

        <div v-if="webScannerOpen && !manualBarcodeOpen && (!scannedCode || scannerFrame)" class="scanner-camera-background absolute inset-0 isolate overflow-hidden bg-brand-night text-brand-white">
            <video
                v-show="!scannedCode"
                :key="scannerAttempt"
                ref="webScannerVideo"
                class="scanner-video absolute inset-0 -z-20 size-full object-cover transition-opacity duration-150 motion-reduce:transition-none"
                :class="webScannerReady ? 'opacity-100' : 'opacity-0'"
                autoplay
                muted
                playsinline
                disablepictureinpicture
                controlslist="nodownload noplaybackrate noremoteplayback"
                @loadeddata="markWebScannerReady"
                @playing="markWebScannerReady"
            />
            <img v-if="scannerFrame" :src="scannerFrame" alt="" class="absolute inset-0 -z-20 size-full object-cover" />
            <div class="pointer-events-none absolute inset-0 -z-10 bg-linear-to-b from-brand-night/60 via-transparent via-30% to-brand-night/20" aria-hidden="true" />
        </div>

        <div v-if="webScannerOpen && !foodAddSheetOpen && !manualBarcodeOpen && (!scannedCode || scannerFrame)" class="scanner-viewfinder pointer-events-none relative z-10 min-h-0 flex-1">
            <div class="absolute inset-x-0 top-1/2 -translate-y-1/2 px-10">
                <div class="relative mx-auto aspect-[5/3] w-full max-w-[min(18rem,36dvh)] rounded-2xl shadow-[0_0_0_9999px_rgb(15_17_37_/_0.25)]" :class="scannedCode ? 'text-brand-acid' : 'text-brand-white'">
                    <div class="absolute inset-x-0 top-0 flex -translate-y-1/2 justify-center text-brand-white" role="status">
                        <span v-if="scannedCode" class="inline-flex items-center gap-1.5 rounded-full bg-brand-acid px-3 py-1.5 text-xs font-semibold text-brand-night">
                            <Check weight="regular" :size="14" aria-hidden="true" /> Barcode found
                        </span>
                        <span v-else-if="!webScannerReady" class="inline-flex items-center gap-2 rounded-full bg-brand-night px-3 py-1.5 text-xs font-medium">
                            <LoaderCircle weight="regular" :size="14" class="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Opening camera…
                        </span>
                    </div>
                    <span class="absolute inset-s-0 top-0 size-7 rounded-tl-2xl border-s-[3px] border-t-[3px] border-current" aria-hidden="true" />
                    <span class="absolute inset-e-0 top-0 size-7 rounded-tr-2xl border-e-[3px] border-t-[3px] border-current" aria-hidden="true" />
                    <span class="absolute inset-s-0 bottom-0 size-7 rounded-bl-2xl border-s-[3px] border-b-[3px] border-current" aria-hidden="true" />
                    <span class="absolute inset-e-0 bottom-0 size-7 rounded-br-2xl border-e-[3px] border-b-[3px] border-current" aria-hidden="true" />
                    <span v-if="webScannerReady && !scannedCode" class="absolute inset-x-4 top-1/2 h-px bg-brand-acid/80" aria-hidden="true" />
                </div>
            </div>
        </div>

        <div v-if="webScannerOpen && !foodAddSheetOpen" data-scanner-actions class="relative z-10 mt-auto min-h-0 overflow-y-auto overscroll-contain rounded-t-3xl bg-popover p-5 pb-(--drawer-bottom-padding) text-popover-foreground">
            <form v-if="manualBarcodeOpen" class="space-y-4" @submit.prevent="lookup()" v-form-feedback="{errors: {barcode: lookupError}}">
                <p v-if="cameraError" class="text-sm text-muted-foreground">{{ cameraError }}</p>
                <label :for="barcodeInputId" class="sr-only">Barcode</label>
                <div data-form-field data-form-actions class="flex min-h-14 min-w-0 items-center gap-3 rounded-2xl border border-border bg-muted py-1 pr-1 pl-4">
                    <Search :size="18" class="shrink-0 text-muted-foreground" aria-hidden="true" />
                    <Input :id="barcodeInputId" v-model="barcode" name="barcode" type="text" inputmode="numeric" autocomplete="off" maxlength="32" required enterkeyhint="search" placeholder="Enter barcode" class="h-12 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-0 shadow-none dark:bg-transparent" />
                    <Button type="submit" variant="ghost" size="icon" class="size-11 shrink-0" :disabled="lookupLoading" :aria-busy="lookupLoading || undefined" aria-label="Look up barcode">
                        <LoaderCircle v-if="lookupLoading" weight="regular" :size="18" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        <ArrowRight v-else weight="regular" :size="18" aria-hidden="true" />
                    </Button>
                </div>
                <p v-if="lookupError" class="text-sm text-destructive" role="alert">{{ lookupError }}</p>
            </form>

            <div v-else-if="lookupLoading" class="flex items-center gap-2 py-2 text-sm font-medium" role="status">
                <LoaderCircle weight="regular" :size="18" class="animate-spin motion-reduce:animate-none text-link" aria-hidden="true" /> Looking up food…
            </div>

            <div v-else-if="lookupError" class="space-y-3">
                <p class="text-sm text-destructive" role="alert">{{ lookupError }}</p>
                <Button type="button" class="w-full" @click="startWebScan">
                    <ScanBarcode :size="18" aria-hidden="true" /> Scan again
                </Button>
                <div class="flex flex-wrap justify-center gap-x-2">
                    <Button type="button" variant="ghost" size="sm" @click="showManualBarcodeInput">Enter manually</Button>
                    <Button type="button" variant="ghost" size="sm" @click="openFoodEditor?.('custom', selectedMealType)">Add manually</Button>
                </div>
            </div>

            <div v-if="manualBarcodeOpen || (!lookupLoading && !lookupError)" class="grid" :class="manualBarcodeOpen ? 'mt-5 pt-3' : ''">
                <Button v-if="!manualBarcodeOpen && !lookupLoading && !lookupError" type="button" variant="surface" class="h-auto min-h-12 min-w-0 w-full justify-start gap-1.5 whitespace-normal px-2.5 py-3 text-left text-[0.8125rem] leading-tight" @click="showManualBarcodeInput">
                    <Keyboard :size="18" aria-hidden="true" />
                    <span class="min-w-0 flex-1">Type barcode</span>
                </Button>
                <Button v-if="manualBarcodeOpen" type="button" variant="surface" class="h-auto min-h-12 min-w-0 w-full justify-start gap-1.5 whitespace-normal px-2.5 py-3 text-left text-[0.8125rem] leading-tight" :disabled="lookupLoading" @click="startWebScan">
                    <ScanBarcode :size="18" aria-hidden="true" />
                    <span class="min-w-0 flex-1">Use camera</span>
                </Button>
            </div>
        </div>

        <form v-if="selectedPreviousMeal || product" v-form-feedback="barcodeMealForm" @submit.prevent="selectedPreviousMeal ? addPreviousMeal() : addBarcodeMeal()" class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain" :class="{'relative z-10 mt-auto rounded-t-3xl bg-popover pt-4 text-popover-foreground': webScannerOpen}">
            <div class="shrink-0 space-y-5 pb-5" :class="{'px-4': webScannerOpen}">
                <div class="flex items-start gap-3">
                    <FoodThumbnail
                        :src="(selectedPreviousMeal || product)?.image_url"
                        :icon="selectedPreviousMeal?.source_type === 'custom' ? 'custom' : selectedPreviousMeal ? 'utensils' : 'barcode'"
                        class="size-14"
                        :icon-size="26"
                    />
                    <div class="min-w-0 flex-1">
                        <h2 id="food-add-title" class="text-lg leading-tight font-semibold wrap-anywhere text-foreground outline-none" tabindex="-1">{{ selectedPreviousMeal?.name || product?.name || 'Add food' }}</h2>
                        <p v-if="selectedPreviousMeal?.brand || product?.brand || selectedPreviousMeal" class="truncate text-sm text-muted-foreground">{{ selectedPreviousMeal?.brand || product?.brand || 'Previous item' }}</p>
                    </div>
                </div>

                <div v-if="activeFoodHasPortion" class="space-y-2">
                    <p class="field-label">Amount</p>
                    <Select v-if="activeFoodPortionOptions.length > 1" v-model="selectedPortionKey" @update:model-value="applySelectedPortion">
                        <SelectTrigger class="w-full" aria-label="Portion preset">
                            <SelectValue placeholder="Choose an amount" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem v-for="(option, index) in activeFoodPortionOptions" :key="index" :value="String(index)">{{ portionOptionLabel(option) }}</SelectItem>
                        </SelectContent>
                    </Select>
                    <NumberField
                        :model-value="activeFoodPortionQuantity ?? undefined"
                        name="portion_quantity"
                        :min="0.1"
                        :max="10000"
                        :step="selectedPortion?.quantity || 1"
                        :step-snapping="false"
                        :format-options="{maximumFractionDigits: 2}"
                        :focus-on-change="false"
                        disable-wheel-change
                        @update:model-value="activeFoodPortionQuantity = $event ?? null"
                    >
                        <div class="flex min-w-0 items-center rounded-lg border border-input bg-card">
                            <div class="relative min-w-0 flex-1">
                                <NumberFieldDecrement class="size-12" :aria-label="`Decrease amount by ${selectedPortion?.quantity || 1}${activeFoodPortionUnit}`" />
                                <NumberFieldInput class="h-12 border-0 bg-transparent px-12 text-base font-semibold dark:bg-transparent" :aria-label="`Amount (${activeFoodPortionUnit})`" />
                                <NumberFieldIncrement class="size-12" :aria-label="`Increase amount by ${selectedPortion?.quantity || 1}${activeFoodPortionUnit}`" />
                            </div>
                            <span class="h-6 w-px shrink-0 bg-input" aria-hidden="true" />
                            <span class="min-w-20 shrink-0 px-3 text-center text-base font-semibold" aria-hidden="true">{{ activeFoodPortionUnit }}</span>
                        </div>
                    </NumberField>
                </div>

                <p v-if="Object.values(barcodeMealForm.errors)[0]" class="text-sm text-destructive" role="alert">
                    {{ Object.values(barcodeMealForm.errors)[0] }}
                </p>

                <MealTypePicker v-model="selectedMealType" :meal-types="mealTypes" compact @update:model-value="setMealType" />

                <MacroSummary :macros="activeFoodMacros" />
            </div>

            <div class="mt-auto shrink-0 bg-popover pt-3 pb-(--drawer-bottom-padding)" :class="{'px-4': webScannerOpen}">
                <Button
                    type="submit"
                    class="w-full text-base"
                    :loading="barcodeMealForm.processing"
                    loading-label="Adding…"
                >
                    <Plus weight="regular" :size="18" aria-hidden="true" />
                    Add {{ activeFoodCalories }} kcal
                </Button>
            </div>
        </form>
    </AppSheet>
</template>
