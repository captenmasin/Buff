<script setup lang="ts">
import { computed } from 'vue';
import { calorieRemainingAriaLabel, calorieRemainingLabel, calorieRingStrokeClass } from '../calorieRing';

const props = withDefaults(defineProps<{
    consumed: number;
    goal?: number;
    remaining?: number;
    burned?: number;
}>(), {
    goal: 0,
    remaining: 0,
    burned: 0,
});

const radius = 46;
const circumference = 2 * Math.PI * radius;
const progress = computed(() => {
    if (!props.goal) {
        return 0;
    }

    return Math.min(1, Math.max(0, props.consumed / props.goal));
});
const dashOffset = computed(() => circumference * (1 - progress.value));
const strokeClass = computed(() => calorieRingStrokeClass(props.consumed, props.goal));
const remainingLabel = computed(() => calorieRemainingLabel(props.remaining, props.goal));
const remainingAmount = computed(() => Math.abs(Math.round(props.remaining)));
const ariaLabel = computed(() => {
    const calories = calorieRemainingAriaLabel(props.consumed, props.remaining, props.goal);

    return props.burned ? `${calories}, ${props.burned} calories burned` : calories;
});
</script>

<template>
    <div
        class="calorie-summary flex items-center gap-4 sm:portrait:gap-8"
        role="img"
        :aria-label="ariaLabel"
    >
        <div class="calorie-ring relative grid size-28 shrink-0 place-items-center sm:portrait:size-56">
            <svg viewBox="0 0 112 112" class="size-full -rotate-90" aria-hidden="true">
                <circle cx="56" cy="56" :r="radius" fill="none" class="stroke-success-soft" stroke-width="8" />
                <circle
                    cx="56"
                    cy="56"
                    :r="radius"
                    fill="none"
                    class="transition-[stroke-dashoffset,stroke] duration-300 ease-out motion-reduce:transition-none"
                    :class="strokeClass"
                    stroke-width="8"
                    stroke-linecap="round"
                    :stroke-dasharray="circumference"
                    :stroke-dashoffset="dashOffset"
                    :opacity="progress > 0 ? 1 : 0"
                />
            </svg>
            <div class="absolute inset-0 flex flex-col items-center justify-center gap-0.5 text-center">
                <p class="calorie-consumed text-2xl font-bold leading-none tracking-tight tabular-nums sm:portrait:text-5xl">{{ consumed.toLocaleString() }}</p>
                <p class="calorie-caption text-xs text-muted-foreground sm:portrait:text-lg">kcal logged</p>
            </div>
        </div>
        <div class="min-w-0 flex-1">
            <p class="calorie-label text-sm font-medium text-muted-foreground sm:portrait:text-2xl">{{ remainingLabel }}</p>
            <template v-if="goal > 0">
                <p class="calorie-remaining mt-0.5 text-3xl leading-none font-semibold tracking-tight tabular-nums sm:portrait:mt-1 sm:portrait:text-6xl">{{ remainingAmount.toLocaleString() }}</p>
                <p class="calorie-caption mt-1 text-xs text-muted-foreground sm:portrait:mt-2 sm:portrait:text-lg">{{ goal.toLocaleString() }} kcal target</p>
            </template>
            <p v-if="burned" class="calorie-caption mt-1 text-xs text-muted-foreground sm:portrait:mt-2 sm:portrait:text-lg">{{ burned }} kcal burned</p>
        </div>
    </div>
</template>
