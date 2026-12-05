<script setup lang="ts">
import { computed, ref } from 'vue';
import { PhSlidersHorizontal } from '@phosphor-icons/vue';
import OnboardingDisclosure from './OnboardingDisclosure.vue';

const props = defineProps<{
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    notice: string;
    expandNotice: boolean;
}>();
const emit = defineEmits<{ customize: [] }>();
const focused = ref<string | null>(null);
const macros = computed(() => [
    { key: 'protein', label: 'Protein', grams: props.proteinG, percent: props.calories > 0 ? props.proteinG * 4 / props.calories * 100 : 0, color: 'var(--protein)' },
    { key: 'carbs', label: 'Carbs', grams: props.carbsG, percent: props.calories > 0 ? props.carbsG * 4 / props.calories * 100 : 0, color: 'var(--carbs)' },
    { key: 'fat', label: 'Fat', grams: props.fatG, percent: props.calories > 0 ? props.fatG * 9 / props.calories * 100 : 0, color: 'var(--fat)' },
]);
const selected = computed(() => macros.value.find(macro => macro.key === focused.value));
const segments = computed(() => {
    let start = 0;
    return macros.value.map(macro => {
        const segment = { ...macro, offset: -start, length: Math.max(0, macro.percent - 2) };
        start += macro.percent;
        return segment;
    });
});
</script>

<template>
    <section>
        <div class="orbit-hero">
            <svg viewBox="0 0 240 240" class="macro-orbit" aria-hidden="true">
                <circle cx="120" cy="120" r="100" fill="none" stroke="var(--muted)" stroke-width="9" />
                <template v-for="segment in segments" :key="segment.key">
                    <circle v-if="segment.length > 0" cx="120" cy="120" r="100" fill="none" :stroke="segment.color" stroke-width="9" stroke-linecap="round" pathLength="100" :stroke-dasharray="`${segment.length} 100`" :stroke-dashoffset="segment.offset" :opacity="!focused || focused === segment.key ? 1 : .18" />
                </template>
            </svg>
            <button type="button" class="orbit-center" aria-label="Show daily calorie target" @click="focused = null">
                <span class="orbit-label">{{ selected ? selected.label : 'Daily target' }}</span>
                <strong>{{ selected ? Math.round(selected.grams) : calories.toLocaleString() }}<span v-if="selected" class="orbit-grams">g</span></strong>
                <span class="orbit-unit">{{ selected ? `${Math.round(selected.percent)}% of daily energy` : 'kcal per day' }}</span>
            </button>
        </div>
        <div role="group" aria-label="Explore your macro targets">
            <button v-for="macro in macros" :key="macro.key" type="button" class="macro-line" :aria-pressed="focused === macro.key" @click="focused = focused === macro.key ? null : macro.key">
                <i :style="{ background: macro.color }" aria-hidden="true" /><span>{{ macro.label }}</span><span class="macro-share">{{ Math.round(macro.percent) }}%</span><strong>{{ Math.round(macro.grams) }}<small>g</small></strong>
            </button>
        </div>
        <button type="button" class="customize-targets" @click="emit('customize')"><PhSlidersHorizontal weight="regular" :size="18" aria-hidden="true" />Customize targets</button>
        <OnboardingDisclosure v-if="notice" title="About this estimate" :open="expandNotice" class="estimate-details">
            <p :role="expandNotice ? 'status' : undefined">{{ notice }}</p>
        </OnboardingDisclosure>
    </section>
</template>

<style scoped>
.orbit-hero { position: relative; width: 210px; height: 210px; margin: 12px auto 10px; }
.macro-orbit { width: 100%; height: 100%; transform: rotate(-90deg); }
.orbit-center { position: absolute; inset: 38px 20px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; background: transparent; cursor: pointer; }
.orbit-label { font-size: 12px; color: var(--muted-foreground); }
.orbit-center strong { font-size: 48px; letter-spacing: -2.5px; line-height: 1.12; font-weight: 600; font-variant-numeric: tabular-nums; }
.orbit-unit { font-size: 11px; color: var(--muted-foreground); }
.orbit-grams { font-size: 24px; letter-spacing: -.5px; margin-left: 2px; }
.macro-line { display: flex; width: 100%; align-items: center; gap: 10px; min-height: 40px; padding: 5px 10px; background: transparent; border-radius: 12px; font-size: 14px; text-align: left; }
.macro-line[aria-pressed='true'] { background: var(--muted); }
.macro-line i { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.macro-line > span:first-of-type { flex: 1; }
.macro-share { font-size: 12px; color: var(--muted-foreground); margin-right: 12px; }
.macro-line strong { min-width: 40px; text-align: right; font-weight: 500; font-variant-numeric: tabular-nums; }
.macro-line small { font-size: 11px; margin-left: 2px; font-weight: 400; color: var(--muted-foreground); }
.customize-targets { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; width: 100%; padding: 10px 16px; margin-top: 16px; border: 1px solid var(--input); border-radius: 14px; font-size: 13px; font-weight: 500; background: transparent; }
.estimate-details { margin-top: 20px; border-top: 1px solid var(--border); }
@media (prefers-reduced-motion: no-preference) {
    html:not([data-reduce-motion]) .macro-orbit circle { transition: opacity 160ms ease; }
}
</style>
