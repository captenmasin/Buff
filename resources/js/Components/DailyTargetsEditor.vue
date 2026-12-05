<script setup lang="ts">
import {PhCheck as Check, PhMinus as Minus, PhPlus as Plus} from '@phosphor-icons/vue';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import Button from './ui/button/Button.vue';
import { NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput } from './ui/number-field';
import { gramsForSplit, hasValidPercentSplit, macroPresets, updateSplitPercentage, splitFromGrams, splitWithinGramBounds, type MacroSplit } from '../goalMacros';
import { hapticImpact } from '../haptics';

const calorieStep = 50;
const calorieMin = 1;
const calorieMax = 20000;
const presetLabels = ['Balanced', 'High protein', 'Higher fat'] as const;

const calories = defineModel<number>('calories', { required: true });
const proteinG = defineModel<number>('protein_g', { required: true });
const carbsG = defineModel<number>('carbs_g', { required: true });
const fatG = defineModel<number>('fat_g', { required: true });

const props = defineProps<{
    errors?: Partial<Record<string, string>>;
}>();

const emit = defineEmits<{
    valid: [value: boolean];
    feedback: [value: string];
    editing: [value: boolean];
}>();

const caloriesBlurred = ref(false);
const percentageDrafts = ref<Partial<Record<keyof MacroSplit, string>>>({});
const calorieRing = ref<HTMLElement | null>(null);
const macroSummary = ref<HTMLElement | null>(null);
let calorieAnimations: Animation[] = [];

onBeforeUnmount(() => calorieAnimations.forEach((animation) => animation.cancel()));

function matchesGrams(split: MacroSplit): boolean {
    const grams = gramsForSplit(Number(calories.value), split);

    return grams.protein.toFixed(2) === Number(proteinG.value).toFixed(2)
        && grams.carbs.toFixed(2) === Number(carbsG.value).toFixed(2)
        && grams.fat.toFixed(2) === Number(fatG.value).toFixed(2);
}

const activePreset = ref<number | null>(macroPresets.findIndex(matchesGrams));
if (activePreset.value === -1) {
    activePreset.value = null;
}
const customSplit = ref(splitFromGrams(Number(calories.value), {
    protein: Number(proteinG.value),
    carbs: Number(carbsG.value),
    fat: Number(fatG.value),
}));
const activeSplit = computed<MacroSplit>(() => activePreset.value === null ? customSplit.value : macroPresets[activePreset.value]);
const splitTotal = computed(() => activeSplit.value.protein + activeSplit.value.carbs + activeSplit.value.fat);
const hasValidTotal = computed(() => splitTotal.value === 100);
const hasValidCalories = computed(() => Number.isInteger(Number(calories.value)) && Number(calories.value) >= calorieMin && Number(calories.value) <= calorieMax);
const hasValidPercentageDrafts = computed(() => Object.values(percentageDrafts.value).every(percentageDraftIsValid));
const hasPercentageEdits = computed(() => Object.entries(percentageDrafts.value).some(([key, value]) => value !== String(activeSplit.value[key as keyof MacroSplit])));
const macroRingSegments = computed(() => {
    const segments = ['protein', 'carbs', 'fat'] as const;
    const gap = segments.filter((key) => activeSplit.value[key] > 0).length > 1 ? 2 : 0;
    let start = 0;

    return segments.map((key) => {
        const length = splitTotal.value > 0 ? activeSplit.value[key] / splitTotal.value * 100 : 0;
        const segment = { key, length: Math.max(0, length - gap), offset: -(start + gap / 2), visible: length > 0 };
        start += length;

        return segment;
    });
});
const generatedGrams = computed(() => hasValidCalories.value ? gramsForSplit(Number(calories.value), activeSplit.value) : null);
const selectedSplitWithinBounds = computed(() => hasValidCalories.value && splitWithinGramBounds(Number(calories.value), activeSplit.value));
const hasRepresentableSplit = computed(() => hasValidCalories.value && hasValidPercentSplit(Number(calories.value)));
const canSave = computed(() => hasValidCalories.value && hasValidPercentageDrafts.value && hasValidTotal.value && hasRepresentableSplit.value && selectedSplitWithinBounds.value);
const validationFeedback = computed(() => {
    if (!hasValidCalories.value) {
        return caloriesBlurred.value ? 'Enter calories' : '';
    }
    if (!hasValidPercentageDrafts.value) {
        return '0–100% · 5% steps';
    }
    if (!hasValidTotal.value) {
        return `${splitTotal.value}% / 100%`;
    }

    return selectedSplitWithinBounds.value ? '' : 'Adjust calories or macros';
});
const macros = computed(() => [
    { key: 'protein' as const, label: 'Protein', percent: activeSplit.value.protein, grams: generatedGrams.value?.protein ?? null, color: 'bg-protein' },
    { key: 'carbs' as const, label: 'Carbs', percent: activeSplit.value.carbs, grams: generatedGrams.value?.carbs ?? null, color: 'bg-carbs' },
    { key: 'fat' as const, label: 'Fat', percent: activeSplit.value.fat, grams: generatedGrams.value?.fat ?? null, color: 'bg-fat' },
]);

function applySplit(split: MacroSplit): void {
    if (!hasValidCalories.value) {
        return;
    }

    const grams = gramsForSplit(Number(calories.value), split);
    proteinG.value = grams.protein;
    carbsG.value = grams.carbs;
    fatG.value = grams.fat;
}

function percentageDraftIsValid(value: string | undefined): boolean {
    return value === undefined || (/^\d{1,3}$/.test(value) && Number(value) <= 100 && Number(value) % 5 === 0);
}

function selectPreset(index: number): void {
    hapticImpact();
    activePreset.value = index;
    applySplit(macroPresets[index]);
}

function selectCustom(): void {
    hapticImpact();
    activePreset.value = null;
    applySplit(customSplit.value);
}

function updateCustom(key: keyof MacroSplit, value: number | undefined): void {
    if (value === undefined || !Number.isFinite(value) || value === activeSplit.value[key]) {
        return;
    }

    hapticImpact();
    customSplit.value = updateSplitPercentage(activeSplit.value, key, value);
    activePreset.value = null;
    applySplit(customSplit.value);
}

function updateCustomInput(key: keyof MacroSplit, event: Event): void {
    const input = event.target;

    if (input instanceof HTMLInputElement) {
        updateCustom(key, input.valueAsNumber);
    }
}

function editPercentage(key: keyof MacroSplit, event: Event): void {
    const input = event.target as HTMLInputElement;
    percentageDrafts.value[key] = input.value;

    if (percentageDraftIsValid(input.value)) {
        updateCustom(key, Number(input.value));
    }
}

function commitPercentage(key: keyof MacroSplit, event: Event): void {
    const input = event.target as HTMLInputElement;

    if (input.value.trim() !== '' && Number.isFinite(Number(input.value))) {
        updateCustom(key, Number(input.value));
    }

    delete percentageDrafts.value[key];
    input.value = String(activeSplit.value[key]);
}

function selectPercentage(event: FocusEvent): void {
    (event.target as HTMLInputElement).select();
}

function animateCalorieValues(): void {
    const elements = [calorieRing.value, macroSummary.value].filter((element): element is HTMLElement => element !== null);
    const startingOpacities = elements.map((element) => element.getAnimations().length ? getComputedStyle(element).opacity : '0.8');
    calorieAnimations.forEach((animation) => animation.cancel());
    calorieAnimations = [];

    if (!elements.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.hasAttribute('data-reduce-motion')) {
        return;
    }

    calorieAnimations = elements.map((element, index) => element.animate([
        {opacity: startingOpacities[index]},
        {opacity: 1},
    ], {duration: 150, easing: getComputedStyle(element).getPropertyValue('--acc-ease').trim()}));
}

watch(calories, (value, previous) => {
    if (Math.abs(Number(value) - Number(previous)) === calorieStep) {
        hapticImpact();
    }

    applySplit(activeSplit.value);
    animateCalorieValues();
});

watch(canSave, (value) => emit('valid', value), { immediate: true });
watch(validationFeedback, (value) => emit('feedback', value), { immediate: true });
watch(hasPercentageEdits, (value) => emit('editing', value), { immediate: true });
</script>

<template>
    <div class="daily-targets-editor grid gap-6">
        <section>
            <NumberField
                v-model="calories"
                name="calories"
                required
                :min="calorieMin"
                :max="calorieMax"
                :step="calorieStep"
                :step-snapping="false"
                :focus-on-change="false"
                disable-wheel-change
                :format-options="{ useGrouping: false, maximumFractionDigits: 0 }"
                class="flex items-center justify-center gap-4 max-[360px]:gap-3"
            >
                <NumberFieldDecrement as-child class="relative top-auto left-auto translate-y-0 p-0">
                    <Button type="button" variant="surface" size="icon-sm" class="size-11 rounded-xl" aria-label="Decrease calories by 50">
                        <Minus weight="regular" :size="20" aria-hidden="true" />
                    </Button>
                </NumberFieldDecrement>
                <div ref="calorieRing" class="calorie-ring relative grid size-[12.5rem] shrink-0 place-items-center rounded-full p-2 max-[360px]:size-44">
                    <svg viewBox="0 0 200 200" class="pointer-events-none absolute inset-0 size-full -rotate-90" fill="none" stroke-width="8" aria-hidden="true">
                        <circle cx="100" cy="100" r="96" stroke="var(--muted)" class="macro-ring-segment" :opacity="splitTotal === 0 ? 1 : 0" />
                        <circle
                            v-for="segment in macroRingSegments"
                            :key="segment.key"
                            cx="100"
                            cy="100"
                            r="96"
                            pathLength="100"
                            stroke-linecap="round"
                            class="macro-ring-segment"
                            :stroke="`var(--${segment.key})`"
                            :stroke-dasharray="`${segment.length} ${100 - segment.length}`"
                            :stroke-dashoffset="segment.offset"
                            :opacity="segment.visible ? 1 : 0"
                        />
                    </svg>
                    <label class="flex size-full min-w-0 flex-col items-center justify-center rounded-full bg-background">
                        <span class="text-xs text-muted-foreground">Daily calories</span>
                        <NumberFieldInput class="calorie-input my-1 h-auto w-36 rounded-none border-0 bg-transparent px-0 py-1 text-center text-4xl leading-none font-semibold tracking-tight tabular-nums shadow-none md:text-4xl dark:bg-transparent" aria-label="Daily calories" :aria-invalid="Boolean(props.errors?.calories) || (caloriesBlurred && !hasValidCalories)" :aria-describedby="caloriesBlurred && !hasValidCalories ? 'calorie-target-error' : undefined" @blur="caloriesBlurred = true" />
                        <span id="calorie-target-error" class="text-xs" :class="caloriesBlurred && !hasValidCalories ? 'text-destructive' : 'text-muted-foreground'">{{ caloriesBlurred && !hasValidCalories ? 'Enter calories' : 'kcal per day' }}</span>
                    </label>
                </div>
                <NumberFieldIncrement as-child class="relative top-auto right-auto translate-y-0 p-0">
                    <Button type="button" variant="surface" size="icon-sm" class="size-11 rounded-xl" aria-label="Increase calories by 50">
                        <Plus weight="regular" :size="20" aria-hidden="true" />
                    </Button>
                </NumberFieldIncrement>
            </NumberField>
            <p v-if="props.errors?.calories" class="mt-2 text-center text-sm text-destructive" role="alert">{{ props.errors.calories }}</p>
        </section>

        <div ref="macroSummary" class="grid grid-cols-3 gap-2 text-center">
            <div v-for="macro in macros" :key="macro.key" class="min-w-0 space-y-1">
                <p class="inline-flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                    <span class="size-1.5 rounded-full" :class="macro.color" aria-hidden="true" />{{ macro.label }}
                </p>
                <p class="text-xl font-semibold tabular-nums">{{ macro.grams === null ? '—' : Math.round(macro.grams) }}<span v-if="macro.grams !== null" class="ml-0.5 text-sm font-normal text-muted-foreground">g</span></p>
            </div>
        </div>

        <section class="macro-split-section grid gap-5 border-t border-border/60 pt-6">
            <div class="flex items-baseline justify-between gap-4">
                <h2 class="card-title">Macro split</h2>
                <p id="macro-total-status" class="flex min-w-24 shrink-0 items-baseline justify-end gap-1 text-sm font-medium tabular-nums text-muted-foreground" role="status" :aria-label="`Macro total ${splitTotal} percent of 100 percent`">
                    <span :class="{'text-destructive': !hasValidTotal}">{{ splitTotal }}%</span>
                    <span class="font-normal">/ 100%</span>
                </p>
                <span id="macro-percentage-hint" class="sr-only">Enter a percentage from 0 to 100 in 5% steps.</span>
            </div>
            <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Macro split">
                <button
                    v-for="(preset, index) in macroPresets"
                    :key="index"
                    type="button"
                    role="radio"
                    class="flex min-h-12 min-w-0 items-center justify-between gap-2 rounded-xl px-3 py-3 text-left text-sm font-medium disabled:pointer-events-none disabled:opacity-40"
                    :class="activePreset === index ? 'bg-primary/15' : 'bg-muted/50 hover:bg-muted'"
                    :aria-checked="activePreset === index"
                    :aria-label="`${presetLabels[index]}, ${preset.protein}% protein, ${preset.carbs}% carbs, ${preset.fat}% fat`"
                    :disabled="hasValidCalories && !splitWithinGramBounds(Number(calories), preset)"
                    @click="selectPreset(index)"
                >
                    <span class="truncate">{{ presetLabels[index] }}</span>
                    <Check v-if="activePreset === index" weight="regular" :size="18" class="shrink-0 rounded-full bg-primary p-0.5" aria-hidden="true" />
                </button>
                <button
                    type="button"
                    role="radio"
                    class="flex min-h-12 min-w-0 items-center justify-between gap-2 rounded-xl px-3 py-3 text-left text-sm font-medium"
                    :class="activePreset === null ? 'bg-primary/15' : 'bg-muted/50 hover:bg-muted'"
                    :aria-checked="activePreset === null"
                    :aria-label="`Custom, ${customSplit.protein}% protein, ${customSplit.carbs}% carbs, ${customSplit.fat}% fat`"
                    @click="selectCustom"
                >
                    <span>Custom</span>
                    <Check v-if="activePreset === null" weight="regular" :size="18" class="shrink-0 rounded-full bg-primary p-0.5" aria-hidden="true" />
                </button>
            </div>

            <div class="space-y-4">
                <div v-for="macro in macros" :key="macro.key" class="space-y-1">
                    <div class="flex items-baseline justify-between gap-3">
                        <label :for="`macro-${macro.key}-percentage`" class="text-sm font-medium">{{ macro.label }}</label>
                        <div class="flex items-baseline gap-3 tabular-nums">
                            <span class="text-sm font-medium text-muted-foreground">{{ macro.grams === null ? '—' : Math.round(macro.grams) }}<span v-if="macro.grams !== null" class="ml-0.5 font-normal">g</span></span>
                            <label class="inline-flex items-baseline text-lg font-semibold" :class="{'text-destructive': !hasValidTotal || !percentageDraftIsValid(percentageDrafts[macro.key])}">
                                <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" :value="percentageDrafts[macro.key] ?? macro.percent" :aria-label="`${macro.label} percentage value`" :aria-invalid="!hasValidTotal || !percentageDraftIsValid(percentageDrafts[macro.key])" :aria-describedby="!percentageDraftIsValid(percentageDrafts[macro.key]) ? 'macro-percentage-hint' : !hasValidTotal ? 'macro-total-status' : undefined" class="h-11 w-9 min-w-0 rounded-none border-0 bg-transparent p-0 text-right text-lg font-semibold outline-none" @focus="selectPercentage" @input="editPercentage(macro.key, $event)" @blur="commitPercentage(macro.key, $event)" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()" />
                                <span aria-hidden="true">%</span>
                            </label>
                        </div>
                    </div>
                    <div class="macro-slider-track" :style="{'--macro-color': `var(--${macro.key})`, '--macro-progress': `${macro.percent}%`, '--macro-ratio': macro.percent / 100}">
                        <input
                            :id="`macro-${macro.key}-percentage`"
                            type="range"
                            min="0"
                            max="100"
                            step="5"
                            :value="macro.percent"
                            :aria-label="`${macro.label} percentage`"
                            :aria-valuetext="macro.grams === null ? `${macro.percent} percent` : `${macro.percent} percent, ${Math.round(macro.grams)} grams`"
                            :aria-invalid="!hasValidTotal"
                            :aria-describedby="!hasValidTotal ? 'macro-total-status' : undefined"
                            class="macro-slider"
                            @input="updateCustomInput(macro.key, $event)"
                        />
                    </div>
                </div>
            </div>

            <p v-if="hasValidCalories && hasValidTotal && !hasRepresentableSplit" class="text-sm text-destructive" role="alert">Lower the calorie target to keep each macro at 1000g or less.</p>
            <p v-else-if="hasValidCalories && hasValidTotal && !selectedSplitWithinBounds" class="text-sm text-destructive" role="alert">Adjust calories or the macro split; each macro must be 1000g or less.</p>
            <p v-for="field in ['protein_g', 'carbs_g', 'fat_g']" :key="field" v-show="props.errors?.[field]" class="text-sm text-destructive">{{ props.errors?.[field] }}</p>
        </section>
    </div>
</template>

<style scoped>
@media (max-height: 700px) and (max-width: 639px) {
    .daily-targets-editor {
        gap: 0.75rem;
    }

    .calorie-ring {
        width: 9rem;
        height: 9rem;
    }

    .calorie-input {
        width: 8rem;
        font-size: 2rem;
    }

    .macro-split-section {
        gap: 1rem;
        padding-top: 0.75rem;
    }
}

@media (prefers-reduced-motion: no-preference) {
    .macro-ring-segment {
        transition:
            stroke-dasharray var(--acc-expand) var(--acc-ease),
            stroke-dashoffset var(--acc-expand) var(--acc-ease),
            opacity 150ms var(--acc-ease);
    }
}

:global(html[data-reduce-motion] .macro-ring-segment) {
    transition: none;
}

.macro-slider-track {
    --slider-track-size: 36px;
    --slider-thumb-size: 28px;
    position: relative;
    height: 44px;
}

.macro-slider-track::before,
.macro-slider-track::after {
    content: '';
    position: absolute;
    inset-block: 4px;
    inset-inline-start: 0;
    border-radius: 999px;
    pointer-events: none;
}

.macro-slider-track::before {
    width: 100%;
    background: color-mix(in oklab, var(--muted) 65%, var(--background));
}

.macro-slider-track::after {
    width: calc(var(--macro-progress) + var(--slider-track-size) * (1 - var(--macro-ratio)));
    background: var(--macro-color);
}

.macro-slider {
    position: relative;
    z-index: 1;
    appearance: none;
    box-sizing: border-box;
    display: block;
    width: 100%;
    height: 44px;
    margin: 0;
    padding: 0 4px;
    border: 0;
    border-radius: 0;
    background: transparent;
    outline: none;
    cursor: pointer;
}

.macro-slider::-webkit-slider-runnable-track {
    height: var(--slider-track-size);
    border: 0;
    border-radius: 999px;
    background: transparent;
}

.macro-slider::-webkit-slider-thumb {
    appearance: none;
    box-sizing: border-box;
    width: var(--slider-thumb-size);
    height: var(--slider-thumb-size);
    margin-top: calc((var(--slider-track-size) - var(--slider-thumb-size)) / 2);
    border: 0;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 4px rgb(15 17 37 / 0.12);
}

.macro-slider::-moz-range-track {
    height: var(--slider-track-size);
    border: 0;
    border-radius: 999px;
    background: transparent;
}

.macro-slider::-moz-range-progress {
    height: var(--slider-track-size);
    border-radius: 999px;
    background: transparent;
}

.macro-slider::-moz-range-thumb {
    box-sizing: border-box;
    width: var(--slider-thumb-size);
    height: var(--slider-thumb-size);
    border: 0;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 4px rgb(15 17 37 / 0.12);
}
</style>
