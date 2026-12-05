<script setup lang="ts">
import {Head, useForm} from '@inertiajs/vue3';
import {toast} from '@yusufceng1z/ding-vue';
import {PhCheck as Check} from '@phosphor-icons/vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Button from '../../Components/ui/button/Button.vue';
import {type HeightUnit, type WeightUnit} from '../../bodyUnits';

type EatBack = 'all' | 'half' | 'none';

const props = defineProps<{
    preferences: {
        weight_unit: WeightUnit;
        height_unit: HeightUnit;
        eat_back: EatBack;
    };
}>();

const eatBackForm = useForm({
    eat_back: props.preferences.eat_back,
});
const eatBackOptions: Array<{ value: EatBack; label: string; description: string }> = [
    {value: 'all', label: 'All calories', description: 'Add 100% of calories burned.'},
    {value: 'half', label: 'Half the calories', description: 'Add 50% of calories burned.'},
    {value: 'none', label: 'No extra calories', description: 'Keep daily targets unchanged.'},
];

function saveEatBack(): void {
    if (!eatBackForm.isDirty || eatBackForm.processing) {
        return;
    }

    eatBackForm.put('/settings/eat-back', {
        preserveScroll: true,
        onSuccess: () => {
            eatBackForm.defaults();
            toast.success('Saved');
        },
    });
}
</script>

<template>
    <Head title="Exercise calories"/>

    <section class="settings-editor flex flex-1 flex-col gap-6">
        <SettingsPageHeader>Exercise calories</SettingsPageHeader>

        <form class="flex w-full max-w-xl flex-1 flex-col gap-8" @submit.prevent="saveEatBack" v-form-feedback="eatBackForm">
            <div class="grid gap-5">
                <p class="text-sm text-muted-foreground">Choose how many calories burned during workouts to add to what you can eat each day.</p>
                <div class="grid gap-3" role="radiogroup" aria-label="Exercise calorie eat-back">
                    <Button
                        v-for="option in eatBackOptions"
                        :key="option.value"
                        type="button"
                        variant="surface"
                        class="h-auto min-h-22 w-full min-w-0 justify-between gap-4 whitespace-normal rounded-2xl px-4 py-4 text-left"
                        :class="eatBackForm.eat_back === option.value ? 'bg-primary/15 hover:bg-primary/20' : 'bg-muted/50 hover:bg-muted'"
                        role="radio"
                        :aria-checked="eatBackForm.eat_back === option.value"
                        :disabled="eatBackForm.processing"
                        @click="eatBackForm.eat_back = option.value"
                    >
                        <span class="grid min-w-0 gap-1">
                            <span class="text-base font-medium">{{ option.label }}</span>
                            <span class="text-sm font-normal text-muted-foreground">{{ option.description }}</span>
                        </span>
                        <span class="grid size-6 shrink-0 place-items-center rounded-full border" :class="eatBackForm.eat_back === option.value ? 'border-transparent bg-primary' : 'border-input'" aria-hidden="true">
                            <Check v-if="eatBackForm.eat_back === option.value" :size="16" weight="regular" />
                        </span>
                    </Button>
                </div>
                <p v-if="eatBackForm.errors.eat_back" class="text-sm text-destructive" role="alert">{{ eatBackForm.errors.eat_back }}</p>
            </div>
            <div data-form-actions class="settings-form-actions mt-auto grid grid-cols-2 gap-3">
                <Button type="button" variant="surface" :disabled="eatBackForm.processing || !eatBackForm.isDirty" @click="eatBackForm.resetAndClearErrors()">Reset</Button>
                <Button type="submit" :disabled="!eatBackForm.isDirty" :loading="eatBackForm.processing" loading-label="Saving changes…">Save changes</Button>
            </div>
        </form>
    </section>
</template>
