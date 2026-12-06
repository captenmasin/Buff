<script setup lang="ts">
import {useId} from 'vue';
import {PhArmchair, PhBarbell, PhBicycle, PhCheck, PhPersonSimpleRun, PhPersonSimpleWalk} from '@phosphor-icons/vue';
import {activityLevelOptions} from '../bodyProfile';

const activityLevel = defineModel<string>({required: true});
withDefaults(defineProps<{name?: string; error?: string}>(), {name: 'activity_level'});
const id = useId();
const activityIcons = {
    sedentary: PhArmchair,
    light: PhPersonSimpleWalk,
    moderate: PhBicycle,
    active: PhPersonSimpleRun,
    very_active: PhBarbell,
};
</script>

<template>
    <fieldset class="@container min-w-0">
        <legend class="sr-only">Activity level</legend>
        <div class="grid gap-2.5 @min-[560px]:grid-cols-2">
            <label v-for="option in activityLevelOptions" :key="option.value" :for="`${id}-${option.value}`" class="activity-choice" :class="{selected: activityLevel === option.value}">
                <input :id="`${id}-${option.value}`" v-model="activityLevel" type="radio" :name="name" :value="option.value" class="sr-only" :aria-invalid="Boolean(error)" :aria-describedby="error ? `${id}-error` : undefined" />
                <span class="choice-symbol" aria-hidden="true"><component :is="activityIcons[option.value]" weight="regular" :size="24" /></span>
                <span class="min-w-0 flex-1"><strong class="block text-base font-medium">{{ option.label }}</strong><span class="mt-1 block text-xs text-muted-foreground">{{ option.description }}</span></span>
                <span class="choice-check" aria-hidden="true"><PhCheck weight="bold" :size="14" /></span>
            </label>
        </div>
        <span v-if="error" :id="`${id}-error`" class="mt-2 block text-sm text-destructive" role="alert">{{ error }}</span>
    </fieldset>
</template>

<style scoped>
.activity-choice { display: flex; align-items: center; gap: 14px; padding: 17px 16px; min-height: 66px; border-radius: 18px; background: var(--card); border: 1px solid var(--input); cursor: pointer; }
.selected { border-color: var(--brand-violet); background: color-mix(in srgb, var(--brand-violet) 8%, var(--card)); }
.choice-check { width: 22px; height: 22px; border: 1px solid var(--input); border-radius: 50%; display: grid; place-items: center; flex-shrink: 0; }
.choice-check > * { opacity: 0; }
.selected .choice-check { background: var(--brand-violet); border-color: var(--brand-violet); color: white; }
.selected .choice-check > * { opacity: 1; }
.choice-symbol { display: grid; place-items: center; flex-shrink: 0; border-radius: 12px; width: 40px; height: 40px; background: var(--muted); color: var(--brand-violet); }
@media (prefers-reduced-motion: no-preference) {
    html:not([data-reduce-motion]) .activity-choice { transition: transform 160ms var(--ease-out), background-color 160ms ease, border-color 160ms ease; }
    html:not([data-reduce-motion]) .activity-choice:active { transform: scale(.97); }
}
</style>
