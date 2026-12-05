<script setup lang="ts">
import {Head, useForm} from '@inertiajs/vue3';
import {ref} from 'vue';
import BodyProfileEditor from '../../Components/BodyProfileEditor.vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Button from '../../Components/ui/button/Button.vue';
import {type ActivityLevel, type Sex} from '../../bodyProfile';
import {heightFromCm, heightToCm, type HeightUnit, type WeightUnit} from '../../bodyUnits';

const props = defineProps<{
    preferences: {
        weight_unit: WeightUnit;
        height_unit: HeightUnit;
    };
    bodyProfile: {
        height_cm: number | null;
        age: number | null;
        sex: Sex | null;
        activity_level: ActivityLevel | null;
    };
}>();

const profileForm = useForm({
    height_cm: heightFromCm(props.bodyProfile.height_cm, props.preferences.height_unit) ?? '',
    age: props.bodyProfile.age ?? '',
    sex: props.bodyProfile.sex ?? '',
    activity_level: props.bodyProfile.activity_level ?? '',
});
const profileEditorKey = ref(0);

function resetBodyProfile(): void {
    profileForm.resetAndClearErrors();
    profileEditorKey.value += 1;
}

function saveBodyProfile() {
    profileForm.transform((data) => ({
        ...data,
        height_cm: heightToCm(data.height_cm, props.preferences.height_unit),
    })).put('/settings/body-profile', {
        preserveScroll: true,
        onSuccess: () => profileForm.defaults(),
    });
}
</script>

<template>
    <Head title="Body profile"/>

    <section class="settings-editor flex flex-1 flex-col gap-6">
        <SettingsPageHeader>Body profile</SettingsPageHeader>

        <form class="flex w-full max-w-xl flex-1 flex-col gap-8" @submit.prevent="saveBodyProfile" v-form-feedback="profileForm">
            <BodyProfileEditor
                :key="profileEditorKey"
                v-model:age="profileForm.age"
                v-model:sex="profileForm.sex"
                v-model:height="profileForm.height_cm"
                v-model:activity_level="profileForm.activity_level"
                :height-unit="preferences.height_unit"
                :errors="profileForm.errors"
            />
            <div data-form-actions class="settings-form-actions mt-auto grid grid-cols-2 gap-3">
                <Button type="button" variant="surface" :disabled="profileForm.processing || !profileForm.isDirty" @click="resetBodyProfile">Reset</Button>
                <Button type="submit" :disabled="!profileForm.isDirty" :loading="profileForm.processing" loading-label="Saving profile…">Save profile</Button>
            </div>
        </form>
    </section>
</template>
