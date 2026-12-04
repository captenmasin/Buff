<script setup lang="ts">
import { Head, useForm } from '@inertiajs/vue3';
import { computed, ref } from 'vue';
import DailyTargetsEditor from '../../Components/DailyTargetsEditor.vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Button from '../../Components/ui/button/Button.vue';
import Input from '../../Components/ui/input/Input.vue';
import { weightFromKg, weightToKg, type WeightUnit } from '../../bodyUnits';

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

function save(): void {
    if (!targetsValid.value) {
        form.setError('calories', 'Enter a valid calorie target.');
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
    <section class="space-y-5">
        <Head title="Goals" />
        <SettingsPageHeader>Goals</SettingsPageHeader>
        <form class="space-y-4" @submit.prevent="save" v-form-feedback="form">
            <DailyTargetsEditor
                v-model:calories="form.calories"
                v-model:protein_g="form.protein_g"
                v-model:carbs_g="form.carbs_g"
                v-model:fat_g="form.fat_g"
                :errors="form.errors"
                @valid="targetsValid = $event"
            />
            <section class="space-y-3 border-t border-border pt-5">
                <div>
                    <h2 class="card-title">Body targets</h2>
                    <p class="mt-1 text-sm text-muted-foreground">Shown on Progress trends when set.</p>
                </div>
                <div class="grid grid-cols-2 gap-3">
                    <label>
                        <span class="field-label">Weight ({{ preferences.weight_unit }})</span>
                        <Input v-model="form.target_weight_kg" type="number" :min="targetWeightMinimum" :max="targetWeightMaximum" step="0.1" class="mt-1" :aria-invalid="Boolean(form.errors.target_weight_kg) || !targetWeightIsValid" name="target_weight_kg" />
                        <span v-if="form.target_weight_kg !== '' && !targetWeightIsValid" class="text-sm text-destructive">Target weight must be between {{ targetWeightMinimum }} and {{ targetWeightMaximum }} {{ preferences.weight_unit }}.</span>
                        <span v-else-if="form.errors.target_weight_kg" class="text-sm text-destructive">{{ form.errors.target_weight_kg }}</span>
                    </label>
                    <label>
                        <span class="field-label">Target body fat %</span>
                        <Input v-model="form.target_body_fat_percent" type="number" min="1" max="80" step="0.1" class="mt-1" name="target_body_fat_percent" />
                        <span v-if="form.errors.target_body_fat_percent" class="text-sm text-destructive">{{ form.errors.target_body_fat_percent }}</span>
                    </label>
                </div>
            </section>
            <Button
                class="w-full"
                size="lg"
                :disabled="!form.isDirty"
                :loading="form.processing"
                loading-label="Saving goals…"
            >
                Save goals
            </Button>
        </form>
    </section>
</template>
