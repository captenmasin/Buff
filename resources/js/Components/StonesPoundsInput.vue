<script setup lang="ts">
import {computed, reactive, watch} from 'vue';
import {poundsFromStonesAndPounds, stonesAndPoundsFromPounds} from '../bodyUnits';
import {NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput} from './ui/number-field';

const props = withDefaults(defineProps<{
    id: string;
    modelValue: number | string | null | undefined;
    label?: string;
    name?: string;
    max?: number;
    startingValue?: number | null;
    invalid?: boolean;
    describedBy?: string;
}>(), {label: 'Weight'});
const emit = defineEmits<{'update:modelValue': [value: number | '']}>();
const parts = reactive(stonesAndPoundsFromPounds(props.modelValue));
const startingParts = computed(() => stonesAndPoundsFromPounds(props.startingValue));
const fields = [{key: 'stones', label: 'Stones', step: 1}, {key: 'pounds', label: 'Pounds', step: 0.1}] as const;

watch(() => props.modelValue, value => {
    if (poundsFromStonesAndPounds(parts.stones, parts.pounds) !== value) {
        Object.assign(parts, stonesAndPoundsFromPounds(value));
    }
}, {flush: 'sync'});

function updatePart(key: 'stones' | 'pounds', value: number | null | undefined): void {
    parts[key] = value == null ? '' : key === 'stones' ? Math.trunc(value) : value;
    emit('update:modelValue', poundsFromStonesAndPounds(parts.stones, parts.pounds));
}
</script>

<template>
    <div class="grid min-w-0 grid-cols-2 gap-3">
        <div v-for="field in fields" :key="field.key" class="grid min-w-0 gap-1.5">
            <label :for="field.key === 'stones' ? id : `${id}-pounds`" class="text-xs text-muted-foreground">{{ field.label }}</label>
            <NumberField :id="field.key === 'stones' ? id : `${id}-pounds`" :model-value="parts[field.key] === '' ? null : Number(parts[field.key])" :starting-value="startingParts[field.key] === '' ? undefined : Number(startingParts[field.key])" :min="0" :max="field.key === 'pounds' ? 13.9 : max === undefined ? undefined : Math.floor(max / 14)" :step="field.step" :step-snapping="false" :format-options="{useGrouping: false, maximumFractionDigits: field.key === 'stones' ? 0 : 1}" :focus-on-change="false" disable-wheel-change @update:model-value="value => updatePart(field.key, value)">
                <div class="relative min-w-0 rounded-xl bg-muted/50">
                    <NumberFieldDecrement class="flex size-11 items-center justify-center p-0" :aria-label="`Decrease ${label.toLowerCase()} ${field.label.toLowerCase()}`" />
                    <NumberFieldInput class="h-12 border-0 bg-transparent px-11 text-base font-medium tabular-nums md:text-base dark:bg-transparent" :name="name ? field.key === 'stones' ? name : `${name}-pounds` : undefined" :placeholder="startingValue == null ? '—' : String(startingParts[field.key])" :aria-label="`${label} ${field.label.toLowerCase()}`" :aria-invalid="invalid || undefined" :aria-describedby="describedBy" />
                    <NumberFieldIncrement class="flex size-11 items-center justify-center p-0" :aria-label="`Increase ${label.toLowerCase()} ${field.label.toLowerCase()}`" />
                </div>
            </NumberField>
        </div>
    </div>
</template>
