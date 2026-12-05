<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';

const model = defineModel<number | string>({ required: true });
const props = withDefaults(defineProps<{
    label: string;
    unit: string;
    min: number;
    max: number;
    step?: number;
    startingValue: number;
    formatValue?: (value: number) => string;
}>(), { step: 1 });
const ticks = ref<HTMLElement>();
const dragging = ref(false);
const current = computed(() => bounded(model.value === '' ? props.startingValue : Number(model.value)));
const valueText = computed(() => props.formatValue?.(current.value) ?? `${current.value} ${props.unit}`);
const pixelsPerStep = 12;
let pointerId: number | null = null;
let startX = 0;
let startY = 0;
let startValue = 0;

function bounded(value: number): number {
    return Number(Math.max(props.min, Math.min(props.max, value)).toFixed(1));
}
function draw(value: number): void {
    const position = value / props.step;
    const offset = -((position % 5 + 5) % 5) * pixelsPerStep;
    if (ticks.value) ticks.value.style.transform = `translateX(calc(-50% + ${offset}px))`;
}
function startDrag(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0 || pointerId !== null) return;
    // Scrub by one step per tick instead of jumping across the full measurement range.
    event.preventDefault();
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    startValue = current.value;
    const input = event.currentTarget as HTMLInputElement;
    input.focus({ preventScroll: true });
    input.setPointerCapture(event.pointerId);
}
function moveDrag(event: PointerEvent): void {
    if (event.pointerId !== pointerId) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!dragging.value) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 4) return;
        if (Math.abs(dy) > Math.abs(dx)) {
            finishDrag(event);
            return;
        }
        dragging.value = true;
    }
    event.preventDefault();
    const raw = Math.max(props.min, Math.min(props.max, startValue - dx / pixelsPerStep * props.step));
    const snapped = bounded(props.min + Math.round((raw - props.min) / props.step) * props.step);
    if (model.value !== snapped) model.value = snapped;
    draw(raw);
}
function finishDrag(event: PointerEvent): void {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    dragging.value = false;
    const input = event.currentTarget as HTMLInputElement;
    if (input.hasPointerCapture(event.pointerId)) input.releasePointerCapture(event.pointerId);
    draw(current.value);
}
function updateFromKeyboard(event: Event): void {
    if (pointerId !== null) return;
    model.value = bounded(Number((event.target as HTMLInputElement).value));
}
watch(current, value => {
    if (pointerId === null) draw(value);
});
onMounted(() => draw(current.value));
</script>

<template>
    <div class="onboarding-ruler" :class="{ dragging }">
        <div class="ruler-window" aria-hidden="true"><div ref="ticks" class="ruler-ticks"><i v-for="tick in 61" :key="tick" :class="{ major: (tick - 1) % 5 === 0 }" /></div></div>
        <span class="ruler-pointer" aria-hidden="true" />
        <input
            type="range"
            class="ruler-control"
            :aria-label="`${label} ruler`"
            :aria-valuetext="valueText"
            :min="min"
            :max="max"
            :step="step"
            :value="current"
            @input="updateFromKeyboard"
            @pointerdown="startDrag"
            @pointermove="moveDrag"
            @pointerup="finishDrag"
            @pointercancel="finishDrag"
            @lostpointercapture="finishDrag"
            @click.prevent
        />
    </div>
</template>

<style scoped>
.onboarding-ruler { position: relative; height: 48px; overflow: visible; }
.ruler-window { position: absolute; inset: 0; overflow: hidden; pointer-events: none; mask-image: linear-gradient(to right, transparent, black 15%, black 85%, transparent); }
.ruler-ticks { position: absolute; top: 0; left: 50%; display: flex; gap: 11px; width: max-content; transform: translateX(-50%); pointer-events: none; }
.ruler-ticks i { height: 16px; width: 1px; flex-shrink: 0; background: color-mix(in srgb, var(--foreground) 20%, transparent); }
.ruler-ticks i.major { height: 30px; }
.ruler-pointer { position: absolute; height: 44px; width: 3px; border-radius: 2px; top: 0; left: 50%; transform: translateX(-50%); background: var(--brand-violet); pointer-events: none; }
.ruler-pointer::before { content: ''; position: absolute; top: -2px; left: -4px; width: 11px; height: 11px; border-radius: 50%; background: var(--brand-violet); }
.ruler-control { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: grab; touch-action: pan-y pinch-zoom; -webkit-user-select: none; user-select: none; }
.dragging .ruler-control { cursor: grabbing; }
</style>
