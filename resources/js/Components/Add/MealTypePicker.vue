<script setup lang="ts">
import Button from '../ui/button/Button.vue';

type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snacks';

const mealLabels: Record<MealType, string> = {
    breakfast: 'Breakfast',
    lunch: 'Lunch',
    dinner: 'Dinner',
    snacks: 'Snacks',
};

defineProps<{
    mealTypes: MealType[];
    modelValue: string;
    compact?: boolean;
}>();

const emit = defineEmits<{
    'update:modelValue': [value: MealType];
}>();
</script>

<template>
    <div>
        <p class="text-sm font-semibold">{{ compact ? 'Meal' : 'When did you have it?' }}</p>
        <div class="grid" :class="compact ? 'mt-1.5 grid-cols-4 gap-1' : 'mt-3 grid-cols-2 gap-2'" role="radiogroup" aria-label="Meal type">
            <Button
                v-for="mealType in mealTypes"
                :key="mealType"
                type="button"
                role="radio"
                variant="surface"
                class="min-h-11"
                :class="[compact ? 'px-1 text-xs' : 'px-3 text-sm', modelValue === mealType ? 'bg-brand-violet/10 text-link hover:bg-brand-violet/15 dark:border-food dark:bg-food/20 dark:font-semibold dark:text-food dark:hover:bg-food/25' : '']"
                :aria-checked="modelValue === mealType"
                @click="emit('update:modelValue', mealType)"
            >
                {{ mealLabels[mealType] }}
            </Button>
        </div>
    </div>
</template>
