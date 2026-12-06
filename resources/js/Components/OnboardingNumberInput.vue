<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import { PhMinus, PhPlus } from '@phosphor-icons/vue';
import Input from './ui/input/Input.vue';
import OnboardingRuler from './OnboardingRuler.vue';

const model = defineModel<number | string>({ required: true });
const props = withDefaults(defineProps<{
    id: string;
    label: string;
    unit: string;
    min: number;
    max: number;
    step?: number;
    startingValue: number;
    invalid?: boolean;
    describedBy?: string;
    compact?: boolean;
}>(), { step: 1, invalid: false, compact: false });

let repeatTimer: ReturnType<typeof setTimeout> | undefined;
let heldPointer: number | null = null;
let heldButton: HTMLButtonElement | null = null;
let repeatCount = 0;
let startX = 0;
let startY = 0;

function preventNonNumericInput(event: InputEvent | ClipboardEvent): void {
    const value = 'clipboardData' in event ? event.clipboardData?.getData('text') : event.data;
    const pattern = props.step < 1 ? /^[0-9]*[.,]?[0-9]*$/ : /^[0-9]*$/;

    if (value && !pattern.test(value)) {
        event.preventDefault();
    }
}

function adjust(direction: number): boolean {
    const current = model.value === '' ? props.startingValue : Number(model.value);
    const next = Number(Math.max(props.min, Math.min(props.max, current + direction * props.step)).toFixed(1));
    model.value = next;
    return direction > 0 ? next < props.max : next > props.min;
}
function stopHold(): void {
    clearTimeout(repeatTimer);
    repeatTimer = undefined;
    const pointer = heldPointer;
    const button = heldButton;
    heldPointer = null;
    heldButton = null;
    if (pointer !== null && button?.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
}
function repeat(direction: number): void {
    if (heldPointer === null) return;
    if (!adjust(direction)) {
        stopHold();
        return;
    }
    repeatCount++;
    repeatTimer = setTimeout(() => repeat(direction), Math.max(40, 120 - repeatCount * 10));
}
function startHold(direction: number, event: PointerEvent): void {
    if (event.button !== 0 || !event.isPrimary || heldPointer !== null) return;
    event.preventDefault();
    heldPointer = event.pointerId;
    heldButton = event.currentTarget as HTMLButtonElement;
    repeatCount = 0;
    startX = event.clientX;
    startY = event.clientY;
    heldButton.focus({ preventScroll: true });
    heldButton.setPointerCapture(event.pointerId);
    if (adjust(direction)) repeatTimer = setTimeout(() => repeat(direction), 400);
    else stopHold();
}
function moveHold(event: PointerEvent): void {
    if (event.pointerId !== heldPointer || !heldButton) return;
    const rect = heldButton.getBoundingClientRect();
    const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
    if (outside || (event.pointerType !== 'mouse' && Math.hypot(event.clientX - startX, event.clientY - startY) > 10)) stopHold();
}
function releaseHold(event: PointerEvent): void {
    if (event.pointerId === heldPointer) stopHold();
}
function activate(direction: number, event: MouseEvent): void {
    // Pointer presses already apply their first step; keyboard and assistive clicks still need one.
    if (event.detail === 0) adjust(direction);
}
function stopWhenHidden(): void {
    if (document.hidden) stopHold();
}
onMounted(() => {
    window.addEventListener('blur', stopHold);
    document.addEventListener('visibilitychange', stopWhenHidden);
});
onBeforeUnmount(() => {
    stopHold();
    window.removeEventListener('blur', stopHold);
    document.removeEventListener('visibilitychange', stopWhenHidden);
});
</script>

<template>
    <div class="onboarding-number" :class="{ compact }">
        <label :for="id" class="sr-only">{{ label }}</label>
        <div class="number-value">
            <Input :id="id" v-model="model" :name="id" type="number" :inputmode="step < 1 ? 'decimal' : 'numeric'" :min="min" :max="max" :step="step" :placeholder="String(startingValue)" :aria-invalid="invalid || undefined" :aria-describedby="describedBy" enterkeyhint="next" class="number-input dark:bg-transparent" @beforeinput="preventNonNumericInput" @paste="preventNonNumericInput" />
            <span class="number-unit">{{ unit }}</span>
        </div>
        <OnboardingRuler v-model="model" :label="label" :unit="unit" :min="min" :max="max" :step="step" :starting-value="startingValue" class="mt-4.5" />
        <div class="adjusters">
            <button type="button" :aria-label="`Decrease ${label.toLowerCase()}`" @pointerdown="startHold(-1, $event)" @pointermove="moveHold" @pointerup="releaseHold" @pointercancel="releaseHold" @lostpointercapture="releaseHold" @click="activate(-1, $event)" @contextmenu.prevent><PhMinus weight="regular" :size="24" aria-hidden="true" /></button>
            <span v-if="!compact">Drag or type to adjust</span>
            <button type="button" :aria-label="`Increase ${label.toLowerCase()}`" @pointerdown="startHold(1, $event)" @pointermove="moveHold" @pointerup="releaseHold" @pointercancel="releaseHold" @lostpointercapture="releaseHold" @click="activate(1, $event)" @contextmenu.prevent><PhPlus weight="regular" :size="24" aria-hidden="true" /></button>
        </div>
    </div>
</template>

<style scoped>
.onboarding-number { padding-top: 18px; }
.number-value { display: flex; align-items: baseline; justify-content: center; gap: 9px; }
.number-input { width: 4.3ch; height: auto; border: 0; border-radius: 0; background: transparent; padding: 0; text-align: center; font-size: 84px; font-weight: 500; line-height: 1.2; letter-spacing: -5px; font-variant-numeric: tabular-nums; caret-color: var(--brand-violet); appearance: textfield; }
.number-input::-webkit-inner-spin-button, .number-input::-webkit-outer-spin-button { appearance: none; margin: 0; }
.number-input::placeholder { color: color-mix(in srgb, var(--foreground) 24%, transparent); opacity: 1; }
.number-unit { font-size: 17px; color: var(--muted-foreground); }
.adjusters { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.adjusters button { display: grid; place-items: center; flex-shrink: 0; padding: 0; line-height: 1; touch-action: manipulation; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; width: 46px; height: 46px; border-radius: 50%; background: var(--muted); font-size: 24px; }
.adjusters span { color: var(--muted-foreground); font-size: 12px; }
.compact .number-input { font-size: 56px; letter-spacing: -2px; width: 3ch; }
@media (prefers-reduced-motion: no-preference) {
    html:not([data-reduce-motion]) .adjusters button { transition: transform 160ms var(--ease-out); }
    html:not([data-reduce-motion]) .adjusters button:active { transform: scale(.97); }
}
</style>
