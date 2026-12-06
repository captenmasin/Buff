<script setup lang="ts">
import { NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput } from './ui/number-field';
import ActivityLevelPicker from './ActivityLevelPicker.vue';
import Select from './ui/select/Select.vue';
import SelectContent from './ui/select/SelectContent.vue';
import SelectItem from './ui/select/SelectItem.vue';
import SelectTrigger from './ui/select/SelectTrigger.vue';
import SelectValue from './ui/select/SelectValue.vue';
import { computed, ref, watch } from 'vue';
import { type ActivityLevel, type Sex, sexOptions } from '../bodyProfile';
import { feetAndInchesFromInches, inchesFromFeetAndInches, type HeightUnit } from '../bodyUnits';

const age = defineModel<string | number>('age', { required: true });
const sex = defineModel<string | Sex>('sex', { required: true });
const height = defineModel<string | number>('height', { required: true });
const activityLevel = defineModel<string | ActivityLevel>('activity_level', { required: true });
const unsetSelection = '__unset__';
const sexSelection = computed({
    get: () => sex.value || unsetSelection,
    set: (value: string) => {
        sex.value = value === unsetSelection ? '' : value as Sex;
    },
});
const initialHeight = feetAndInchesFromInches(height.value);
const heightFeet = ref<string | number>(initialHeight.feet);
const heightInches = ref<string | number>(initialHeight.inches);
let syncingHeight = false;

watch(height, (value) => {
    if (syncingHeight) {
        return;
    }

    syncingHeight = true;
    const parts = feetAndInchesFromInches(value);
    heightFeet.value = parts.feet;
    heightInches.value = parts.inches;
    syncingHeight = false;
}, { flush: 'sync' });

watch([heightFeet, heightInches], ([feet, inches]) => {
    if (syncingHeight) {
        return;
    }

    syncingHeight = true;
    height.value = inchesFromFeetAndInches(feet, inches);
    syncingHeight = false;
}, { flush: 'sync' });

defineProps<{
    heightUnit: HeightUnit;
    errors?: Partial<Record<string, string>>;
}>();
</script>

<template>
    <div class="grid gap-6">
        <div class="grid grid-cols-2 gap-3">
            <div class="grid content-start gap-2">
                <label for="profile-age" class="text-sm font-medium">Age</label>
                <NumberField id="profile-age" :model-value="age === '' ? null : Number(age)" :min="13" :max="120" :step="1" :format-options="{useGrouping: false, maximumFractionDigits: 0}" :focus-on-change="false" disable-wheel-change name="age" @update:model-value="value => age = value ?? ''">
                    <div class="relative min-w-0 rounded-xl bg-muted/50">
                        <NumberFieldDecrement class="flex size-11 items-center justify-center p-0" aria-label="Decrease age" />
                        <NumberFieldInput class="h-12 rounded-xl border-0 bg-transparent px-11 text-base font-medium tabular-nums md:text-base dark:bg-transparent" placeholder="—" :aria-invalid="Boolean(errors?.age)" :aria-describedby="errors?.age ? 'profile-age-error' : undefined" />
                        <NumberFieldIncrement class="flex size-11 items-center justify-center p-0" aria-label="Increase age" />
                    </div>
                </NumberField>
                <span v-if="errors?.age" id="profile-age-error" class="text-sm text-destructive" role="alert">{{ errors.age }}</span>
            </div>
            <div class="grid content-start gap-2">
                <label for="profile-sex" class="text-sm font-medium">Sex</label>
                <Select v-model="sexSelection" name="sex">
                    <SelectTrigger id="profile-sex" class="rounded-xl border-transparent bg-muted/50 dark:bg-muted/50" :aria-invalid="Boolean(errors?.sex)" :aria-describedby="errors?.sex ? 'profile-sex-error' : undefined">
                        <SelectValue placeholder="Not set" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem :value="unsetSelection">Not set</SelectItem>
                        <SelectItem v-for="option in sexOptions" :key="option.value" :value="option.value">
                            {{ option.label }}
                        </SelectItem>
                    </SelectContent>
                </Select>
                <span v-if="errors?.sex" id="profile-sex-error" class="text-sm text-destructive" role="alert">{{ errors.sex }}</span>
            </div>
        </div>
        <fieldset v-if="heightUnit === 'in'" class="grid min-w-0 gap-2">
            <legend class="mb-2 text-sm font-medium">Height</legend>
            <div class="grid grid-cols-2 gap-3">
                <div class="grid content-start gap-2">
                    <label for="profile-height-feet" class="text-sm text-muted-foreground">Feet</label>
                    <NumberField id="profile-height-feet" :model-value="heightFeet === '' ? null : Number(heightFeet)" :min="1" :max="8" :step="1" :format-options="{useGrouping: false, maximumFractionDigits: 0}" :focus-on-change="false" disable-wheel-change name="height_feet" @update:model-value="value => heightFeet = value ?? ''">
                        <div class="relative min-w-0 rounded-xl bg-muted/50">
                            <NumberFieldDecrement class="flex size-11 items-center justify-center p-0" aria-label="Decrease height feet" />
                            <NumberFieldInput class="h-12 rounded-xl border-0 bg-transparent px-11 text-base font-medium tabular-nums md:text-base dark:bg-transparent" placeholder="—" :aria-invalid="Boolean(errors?.height_cm)" :aria-describedby="errors?.height_cm ? 'profile-height-error' : undefined" />
                            <NumberFieldIncrement class="flex size-11 items-center justify-center p-0" aria-label="Increase height feet" />
                        </div>
                    </NumberField>
                </div>
                <div class="grid content-start gap-2">
                    <label for="profile-height-inches" class="text-sm text-muted-foreground">Inches</label>
                    <NumberField id="profile-height-inches" :model-value="heightInches === '' ? null : Number(heightInches)" :min="0" :max="11.9" :step="0.1" :step-snapping="false" :format-options="{useGrouping: false, maximumFractionDigits: 1}" :focus-on-change="false" disable-wheel-change name="height_inches" @update:model-value="value => heightInches = value ?? ''">
                        <div class="relative min-w-0 rounded-xl bg-muted/50">
                            <NumberFieldDecrement class="flex size-11 items-center justify-center p-0" aria-label="Decrease height inches" />
                            <NumberFieldInput class="h-12 rounded-xl border-0 bg-transparent px-11 text-base font-medium tabular-nums md:text-base dark:bg-transparent" placeholder="—" :aria-invalid="Boolean(errors?.height_cm)" :aria-describedby="errors?.height_cm ? 'profile-height-error' : undefined" />
                            <NumberFieldIncrement class="flex size-11 items-center justify-center p-0" aria-label="Increase height inches" />
                        </div>
                    </NumberField>
                </div>
            </div>
            <span v-if="errors?.height_cm" id="profile-height-error" class="text-sm text-destructive" role="alert">{{ errors.height_cm }}</span>
        </fieldset>
        <div v-else class="grid gap-2">
            <label for="profile-height" class="text-sm font-medium">Height (cm)</label>
            <NumberField id="profile-height" :model-value="height === '' ? null : Number(height)" :min="50" :max="260" :step="1" :step-snapping="false" :format-options="{useGrouping: false, maximumFractionDigits: 1}" :focus-on-change="false" disable-wheel-change name="height_cm" @update:model-value="value => height = value ?? ''">
                <div class="relative min-w-0 rounded-xl bg-muted/50">
                    <NumberFieldDecrement class="flex size-11 items-center justify-center p-0" aria-label="Decrease height" />
                    <NumberFieldInput class="h-12 rounded-xl border-0 bg-transparent px-11 text-base font-medium tabular-nums md:text-base dark:bg-transparent" placeholder="—" :aria-invalid="Boolean(errors?.height_cm)" :aria-describedby="errors?.height_cm ? 'profile-height-error' : undefined" />
                    <NumberFieldIncrement class="flex size-11 items-center justify-center p-0" aria-label="Increase height" />
                </div>
            </NumberField>
            <span v-if="errors?.height_cm" id="profile-height-error" class="text-sm text-destructive" role="alert">{{ errors.height_cm }}</span>
        </div>
        <div class="grid gap-2 border-t border-border/60 pt-6">
            <div class="flex items-center justify-between gap-3">
                <p class="text-sm font-medium">Activity level</p>
                <button type="button" class="min-h-11 text-sm text-link disabled:opacity-50" :disabled="!activityLevel" aria-label="Clear activity level" @click="activityLevel = ''">Clear</button>
            </div>
            <ActivityLevelPicker v-model="activityLevel" :error="errors?.activity_level" />
        </div>
    </div>
</template>
