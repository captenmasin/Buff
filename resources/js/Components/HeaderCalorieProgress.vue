<script setup lang="ts">
import {computed} from 'vue';
import {calorieRemainingAriaLabel} from '../calorieRing';

const props = defineProps<{consumed: number; goal: number}>();
const progress = computed(() => props.goal > 0 ? Math.min(1, Math.max(0, props.consumed / props.goal)) : 0);
const label = computed(() => calorieRemainingAriaLabel(props.consumed, props.goal - props.consumed, props.goal));
</script>

<template>
    <div v-if="goal > 0" class="flex shrink-0 items-center gap-2.5 text-header-foreground">
        <progress class="sr-only" :value="progress" max="1" aria-label="Calories logged" :aria-valuetext="label" />
        <svg viewBox="0 0 32 32" class="size-8 -rotate-90" aria-hidden="true">
            <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" stroke-width="2.5" opacity="0.15" />
            <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" pathLength="1" stroke-dasharray="1" :stroke-dashoffset="1 - progress" :opacity="progress > 0 ? 1 : 0" />
        </svg>
        <span class="whitespace-nowrap text-sm tabular-nums" aria-hidden="true"><span class="font-semibold">{{ consumed.toLocaleString('en-GB') }}</span><span class="text-header-foreground/60"> / {{ goal.toLocaleString('en-GB') }} kcal</span></span>
    </div>
</template>
