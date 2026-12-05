<script setup lang="ts">
import { Head, useForm } from '@inertiajs/vue3';
import { computed, ref } from 'vue';
import DailyTargetsEditor from '../../Components/DailyTargetsEditor.vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import StonesPoundsInput from '../../Components/StonesPoundsInput.vue';
import Button from '../../Components/ui/button/Button.vue';
import { NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput } from '../../Components/ui/number-field';
import {PhCaretDown as ChevronDown} from '@phosphor-icons/vue';
import { formatWeight, weightUnitLabel, weightFromKg, weightToKg, type WeightUnit } from '../../bodyUnits';

const props = defineProps<{
    preferences: { weight_unit: WeightUnit };
    goal: {
        calories: number;
        protein_g: number;
        carbs_g: number;
        fat_g: number;
        target_weight_kg: number | null;
        target_body_fat_percent: number | null;
    };
}>();

const targetsValid = ref(true);
const targetsFeedback = ref('');
const targetsEditing = ref(false);
const targetsEditorKey = ref(0);
const bodyTargetsExpanded = ref(false);
const form = useForm({
    calories: props.goal.calories,
    protein_g: props.goal.protein_g,
    carbs_g: props.goal.carbs_g,
    fat_g: props.goal.fat_g,
    target_weight_kg: weightFromKg(props.goal.target_weight_kg, props.preferences.weight_unit) ?? '',
    target_body_fat_percent: props.goal.target_body_fat_percent ?? '',
});
const targetWeightMinimum = weightFromKg(20, props.preferences.weight_unit) ?? 20;
const targetWeightMaximum = weightFromKg(1000, props.preferences.weight_unit) ?? 1000;
const targetWeightIsValid = computed(() => {
    const weight = Number(form.target_weight_kg);

    return form.target_weight_kg === '' || (Number.isFinite(weight) && weight >= targetWeightMinimum && weight <= targetWeightMaximum);
});
const bodyTargetsSummary = computed(() => [
    form.target_weight_kg !== '' && Number.isFinite(Number(form.target_weight_kg)) ? formatWeight(form.target_weight_kg, props.preferences.weight_unit) : null,
    form.target_body_fat_percent !== '' && Number.isFinite(Number(form.target_body_fat_percent)) ? `${Number(form.target_body_fat_percent)}% body fat` : null,
].filter(Boolean).join(' · ') || 'Optional');

function resetGoals(): void {
    form.resetAndClearErrors();
    targetsEditorKey.value += 1;
}

function save(): void {
    if (!targetsValid.value) {
        return;
    }
    form.transform((data) => ({
        ...data,
        target_weight_kg: weightToKg(data.target_weight_kg, props.preferences.weight_unit),
    })).put('/settings/goals', {
        preserveScroll: true,
        onSuccess: () => form.defaults(),
    });
}
</script>

<template>
    <section class="goals-editor settings-editor flex flex-1 flex-col gap-6">
        <Head title="Goals" />
        <SettingsPageHeader>Goals</SettingsPageHeader>
        <form class="goals-form flex w-full flex-1 flex-col gap-8" @submit.prevent="save" v-form-feedback="form">
            <DailyTargetsEditor
                :key="targetsEditorKey"
                class="w-full max-w-xl"
                v-model:calories="form.calories"
                v-model:protein_g="form.protein_g"
                v-model:carbs_g="form.carbs_g"
                v-model:fat_g="form.fat_g"
                :errors="form.errors"
                @valid="targetsValid = $event"
                @feedback="targetsFeedback = $event"
                @editing="targetsEditing = $event"
            />
            <div class="t-acc -mx-4 border-y border-border/60 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8" :data-open="bodyTargetsExpanded">
                <button type="button" class="flex min-h-16 w-full items-center justify-between gap-3 text-left text-sm font-medium" :aria-expanded="bodyTargetsExpanded" aria-controls="body-targets-panel" @click="bodyTargetsExpanded = !bodyTargetsExpanded">
                    <span class="shrink-0">Body targets</span>
                    <span class="flex min-w-0 items-center gap-2 text-xs font-normal text-muted-foreground"><span class="truncate">{{ bodyTargetsSummary }}</span> <ChevronDown :size="16" class="t-acc-chevron shrink-0" aria-hidden="true" /></span>
                </button>
                <div id="body-targets-panel" class="t-acc-panel" :inert="!bodyTargetsExpanded" :aria-hidden="!bodyTargetsExpanded">
                    <div class="t-acc-panel-inner">
                        <div class="max-w-xl pb-6">
                            <p class="text-sm text-muted-foreground">These targets appear on Progress.</p>
                            <div class="mt-4 grid grid-cols-2 gap-3">
                                <div class="grid content-start gap-2" :class="{'col-span-2': preferences.weight_unit === 'st_lb'}">
                                    <label for="target-weight" class="text-sm font-medium">Weight ({{ weightUnitLabel(preferences.weight_unit) }})</label>
                                    <StonesPoundsInput v-if="preferences.weight_unit === 'st_lb'" id="target-weight" v-model="form.target_weight_kg" name="target_weight_kg" label="Target weight" :max="targetWeightMaximum" :invalid="Boolean(form.errors.target_weight_kg) || !targetWeightIsValid" :described-by="form.errors.target_weight_kg || !targetWeightIsValid ? 'target-weight-error' : undefined" />
                                    <NumberField v-else id="target-weight" :model-value="form.target_weight_kg === '' ? null : Number(form.target_weight_kg)" :min="targetWeightMinimum" :max="targetWeightMaximum" :step="0.1" :step-snapping="false" :format-options="{useGrouping: false, maximumFractionDigits: 1}" :focus-on-change="false" disable-wheel-change name="target_weight_kg" @update:model-value="value => form.target_weight_kg = value ?? ''">
                                        <div class="relative min-w-0 rounded-xl bg-muted/50">
                                            <NumberFieldDecrement class="flex size-11 items-center justify-center p-0" aria-label="Decrease target weight" />
                                            <NumberFieldInput class="h-12 rounded-xl border-0 bg-transparent px-11 text-base font-medium tabular-nums md:text-base dark:bg-transparent" :aria-invalid="Boolean(form.errors.target_weight_kg) || !targetWeightIsValid" :aria-describedby="form.errors.target_weight_kg || !targetWeightIsValid ? 'target-weight-error' : undefined" />
                                            <NumberFieldIncrement class="flex size-11 items-center justify-center p-0" aria-label="Increase target weight" />
                                        </div>
                                    </NumberField>
                                    <span v-if="form.target_weight_kg !== '' && !targetWeightIsValid" id="target-weight-error" class="text-sm text-destructive">Target weight must be between {{ formatWeight(targetWeightMinimum, preferences.weight_unit) }} and {{ formatWeight(targetWeightMaximum, preferences.weight_unit) }}.</span>
                                    <span v-else-if="form.errors.target_weight_kg" id="target-weight-error" class="text-sm text-destructive">{{ form.errors.target_weight_kg }}</span>
                                </div>
                                <div class="grid content-start gap-2">
                                    <label for="target-body-fat" class="text-sm font-medium">Body fat (%)</label>
                                    <NumberField id="target-body-fat" :model-value="form.target_body_fat_percent === '' ? null : Number(form.target_body_fat_percent)" :min="1" :max="80" :step="0.1" :step-snapping="false" :format-options="{useGrouping: false, maximumFractionDigits: 1}" :focus-on-change="false" disable-wheel-change name="target_body_fat_percent" @update:model-value="value => form.target_body_fat_percent = value ?? ''">
                                        <div class="relative min-w-0 rounded-xl bg-muted/50">
                                            <NumberFieldDecrement class="flex size-11 items-center justify-center p-0" aria-label="Decrease target body fat" />
                                            <NumberFieldInput class="h-12 rounded-xl border-0 bg-transparent px-11 text-base font-medium tabular-nums md:text-base dark:bg-transparent" :aria-invalid="Boolean(form.errors.target_body_fat_percent)" :aria-describedby="form.errors.target_body_fat_percent ? 'target-body-fat-error' : undefined" />
                                            <NumberFieldIncrement class="flex size-11 items-center justify-center p-0" aria-label="Increase target body fat" />
                                        </div>
                                    </NumberField>
                                    <span v-if="form.errors.target_body_fat_percent" id="target-body-fat-error" class="text-sm text-destructive">{{ form.errors.target_body_fat_percent }}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <div data-form-actions class="goals-actions settings-form-actions mt-auto grid w-full max-w-xl grid-cols-2 gap-3">
                <p id="goals-feedback" class="absolute inset-x-0 top-0 min-h-5 text-right text-sm font-medium tabular-nums text-destructive">{{ targetsFeedback }}</p>
                <Button type="button" variant="surface" :disabled="form.processing || (!form.isDirty && !targetsEditing)" @click="resetGoals">Reset</Button>
                <Button type="submit" :disabled="!form.isDirty || !targetsValid" :loading="form.processing" loading-label="Saving goals…">Save goals</Button>
            </div>
        </form>
    </section>
</template>

<style scoped>
.goals-actions {
    padding-block-start: 1.5rem;
}

@media (max-height: 700px) and (max-width: 639px) {
    .goals-editor {
        gap: 1rem;
    }

    .goals-form {
        gap: 1.5rem;
    }
}
</style>
