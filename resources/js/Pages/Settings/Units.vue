<script setup lang="ts">
import {Head, useForm} from '@inertiajs/vue3';
import {PhCheck as Check} from '@phosphor-icons/vue';
import {toast} from '@yusufceng1z/ding-vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Button from '../../Components/ui/button/Button.vue';
import {type HeightUnit, type MeasurementUnit, type WeightUnit} from '../../bodyUnits';

const props = defineProps<{
    preferences: {
        weight_unit: WeightUnit;
        height_unit: HeightUnit;
        measurement_unit: MeasurementUnit;
    };
}>();

const unitForm = useForm({
    weight_unit: props.preferences.weight_unit,
    height_unit: props.preferences.height_unit,
    measurement_unit: props.preferences.measurement_unit,
});
const unitFields = [
    {key: 'weight_unit', label: 'Weight', options: [
        {value: 'kg', label: 'Kilograms', symbol: 'kg'},
        {value: 'lb', label: 'Pounds', symbol: 'lb'},
        {value: 'st_lb', label: 'Stones and pounds', symbol: 'st / lb'},
    ]},
    {key: 'height_unit', label: 'Height', options: [
        {value: 'cm', label: 'Centimetres', symbol: 'cm'},
        {value: 'in', label: 'Feet and inches', symbol: 'ft / in'},
    ]},
    {key: 'measurement_unit', label: 'Body measurements', options: [
        {value: 'cm', label: 'Centimetres', symbol: 'cm'},
        {value: 'in', label: 'Inches', symbol: 'in'},
    ]},
] as const;

function saveUnits(): void {
    if (!unitForm.isDirty || unitForm.processing) {
        return;
    }

    unitForm.put('/settings/units', {
        preserveScroll: true,
        onSuccess: () => {
            unitForm.defaults();
            toast.success('Saved');
        },
    });
}
</script>

<template>
    <Head title="Units"/>

    <section class="settings-editor flex flex-1 flex-col gap-6">
        <SettingsPageHeader>Units</SettingsPageHeader>

        <form class="flex w-full max-w-xl flex-1 flex-col gap-8" @submit.prevent="saveUnits" v-form-feedback="unitForm">
            <div class="grid gap-7">
                <fieldset v-for="field in unitFields" :key="field.key" :disabled="unitForm.processing">
                    <legend class="mb-3 text-base font-medium">{{ field.label }}</legend>
                    <div class="grid grid-cols-2 gap-3">
                        <label
                            v-for="option in field.options"
                            :key="option.value"
                            :for="`${field.key}-${option.value}`"
                            class="relative flex min-h-24 cursor-pointer items-start justify-between gap-2 rounded-2xl p-4 select-none"
                            :class="[unitForm[field.key] === option.value ? 'bg-primary/15' : 'bg-muted/50', option.value === 'st_lb' ? 'col-span-2' : '', unitForm.processing ? 'pointer-events-none opacity-50' : '']"
                        >
                            <input
                                :id="`${field.key}-${option.value}`"
                                v-model="unitForm[field.key]"
                                type="radio"
                                :name="field.key"
                                :value="option.value"
                                :aria-invalid="Boolean(unitForm.errors[field.key]) || undefined"
                                :aria-describedby="unitForm.errors[field.key] ? `${field.key}-error` : undefined"
                                class="sr-only"
                            />
                            <span class="grid min-w-0 gap-1">
                                <span class="text-xl font-semibold" aria-hidden="true">{{ option.symbol }}</span>
                                <span class="text-sm text-muted-foreground">{{ option.label }}</span>
                            </span>
                            <span class="mt-1 grid size-5 shrink-0 place-items-center rounded-full border" :class="unitForm[field.key] === option.value ? 'border-transparent bg-primary text-primary-foreground' : 'border-input'" aria-hidden="true">
                                <Check v-if="unitForm[field.key] === option.value" :size="14" weight="regular" />
                            </span>
                        </label>
                    </div>
                    <p v-if="unitForm.errors[field.key]" :id="`${field.key}-error`" class="mt-2 text-sm text-destructive" role="alert">{{ unitForm.errors[field.key] }}</p>
                </fieldset>
            </div>

            <div data-form-actions class="settings-form-actions mt-auto grid grid-cols-2 gap-3">
                <Button type="button" variant="surface" :disabled="unitForm.processing || !unitForm.isDirty" @click="unitForm.resetAndClearErrors()">Reset</Button>
                <Button type="submit" :disabled="!unitForm.isDirty" :loading="unitForm.processing" loading-label="Saving changes…">Save changes</Button>
            </div>
        </form>
    </section>
</template>
