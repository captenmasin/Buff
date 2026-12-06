<script setup lang="ts">
import type {Component} from 'vue';
import {PhCamera as Camera, PhLockKey as LockKeyhole, PhPencilSimple as Pencil, PhBarcode as ScanBarcode, PhTable as NutritionLabel} from '@phosphor-icons/vue';
import type {FoodSearchResult, MealType} from '../../foodLogging';
import FoodSearchPanel from './FoodSearchPanel.vue';
import Button from '../ui/button/Button.vue';

const props = withDefaults(defineProps<{
    date: string;
    meal?: MealType | null;
    subscriptionActive?: boolean;
    autoFocus?: boolean;
}>(), {
    meal: null,
    subscriptionActive: false,
    autoFocus: false,
});

export type AddChoiceMode = 'food' | 'custom' | 'photo';

interface AddChoice {
    mode: AddChoiceMode;
    extra?: Record<string, string>;
    label: string;
    icon: Component;
}

const foodChoices: AddChoice[] = [
    {mode: 'food', extra: {scan: '1'}, label: 'Scan barcode', icon: ScanBarcode},
    {mode: 'custom', label: 'Custom food', icon: Pencil},
    {mode: 'photo', label: 'Meal photo', icon: Camera},
    {mode: 'photo', extra: {kind: 'nutrition_label'}, label: 'Nutrition label', icon: NutritionLabel},
];

const emit = defineEmits<{
    select: [mode: AddChoiceMode, extra?: Record<string, string>];
    selectFood: [result: FoodSearchResult];
}>();
</script>

<template>
    <FoodSearchPanel
        :date="date"
        :meal="meal"
        :auto-focus="autoFocus"
        chooser
        load-recent
        @select="emit('selectFood', $event)"
        @custom="emit('select', 'custom')"
    >
        <template #actions>
            <div class="grid grid-cols-2 gap-2 pb-1" role="group" aria-label="Food entry methods">
                <Button
                    v-for="choice in foodChoices"
                    :key="choice.label"
                    type="button"
                    variant="surface"
                    class="h-auto min-h-12 min-w-0 w-full justify-start gap-1.5 whitespace-normal px-2.5 py-3 text-left text-[0.8125rem] leading-tight motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out motion-safe:active:scale-[0.97]"
                    @click="emit('select', choice.mode, choice.extra)"
                >
                    <component :is="choice.icon" :size="18" aria-hidden="true" />
                    <span class="min-w-0 flex-1">{{ choice.label }}</span>
                    <span v-if="choice.mode === 'photo' && !props.subscriptionActive" class="inline-flex shrink-0 items-center text-muted-foreground">
                        <LockKeyhole :size="11" aria-hidden="true" />
                        <span class="sr-only">Buff+ required</span>
                    </span>
                </Button>
            </div>
        </template>
    </FoodSearchPanel>
</template>
