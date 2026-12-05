<script setup lang="ts">
import {Head} from '@inertiajs/vue3';
import {PhCheck as Check} from '@phosphor-icons/vue';
import {toast} from '@yusufceng1z/ding-vue';
import {computed, onBeforeUnmount, onMounted, reactive, ref, watch} from 'vue';
import {
    applyAppearance,
    saveAppearance,
    saveReducedMotion,
    storedAppearance,
    storedReducedMotion,
    type Appearance,
} from '../../appearance';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Button from '../../Components/ui/button/Button.vue';
import Switch from '../../Components/ui/switch/Switch.vue';

const savedPreferences = ref({appearance: storedAppearance(), reduceMotion: storedReducedMotion()});
const preferences = reactive({...savedPreferences.value});
const isDirty = computed(() => preferences.appearance !== savedPreferences.value.appearance || preferences.reduceMotion !== savedPreferences.value.reduceMotion);
const appearanceOptions: Array<{ value: Appearance; label: string }> = [
    {value: 'system', label: 'System'},
    {value: 'light', label: 'Light'},
    {value: 'dark', label: 'Dark'},
];

watch(() => preferences.appearance, previewAppearance, {flush: 'sync'});

const systemAppearance = window.matchMedia('(prefers-color-scheme: dark)');
onMounted(() => systemAppearance.addEventListener('change', previewAppearance));
onBeforeUnmount(() => {
    systemAppearance.removeEventListener('change', previewAppearance);
    applyAppearance(savedPreferences.value.appearance);
});

function previewAppearance(): void {
    applyAppearance(preferences.appearance);
}

function resetAppearance(): void {
    Object.assign(preferences, savedPreferences.value);
}

function savePreferences(): void {
    if (!isDirty.value) {
        return;
    }

    saveAppearance(preferences.appearance);
    saveReducedMotion(preferences.reduceMotion);
    savedPreferences.value = {...preferences};
    toast.success('Saved');
}
</script>

<template>
    <Head title="Appearance"/>

    <section class="settings-editor flex flex-1 flex-col gap-6">
        <SettingsPageHeader>Appearance</SettingsPageHeader>

        <form class="flex w-full max-w-xl flex-1 flex-col gap-8" @submit.prevent="savePreferences">
            <div class="grid gap-8">
                <fieldset class="grid grid-cols-3 gap-3">
                    <legend class="sr-only">Theme</legend>
                    <label
                        v-for="option in appearanceOptions"
                        :key="option.value"
                        class="grid min-w-0 cursor-pointer gap-3 rounded-2xl p-2 select-none"
                        :class="preferences.appearance === option.value ? 'bg-primary/15' : 'bg-muted/50'"
                    >
                        <input v-model="preferences.appearance" type="radio" name="appearance" :value="option.value" class="sr-only" />
                        <span class="flex overflow-hidden rounded-xl border border-border/50" aria-hidden="true">
                            <span
                                v-for="scheme in option.value === 'system' ? ['light', 'dark'] : [option.value]"
                                :key="scheme"
                                class="theme-preview min-w-0 flex-1"
                                :data-theme="scheme"
                            >
                                <span class="theme-preview-header"><span></span></span>
                                <span class="theme-preview-body">
                                    <span class="theme-preview-ring"></span>
                                    <span class="theme-preview-line"></span>
                                    <span class="theme-preview-line short"></span>
                                </span>
                            </span>
                        </span>
                        <span class="flex items-center justify-between gap-1 px-1 pb-1 text-sm font-medium">
                            {{ option.label }}
                            <span class="grid size-5 shrink-0 place-items-center rounded-full border" :class="preferences.appearance === option.value ? 'border-transparent bg-primary text-primary-foreground' : 'border-input'" aria-hidden="true">
                                <Check v-if="preferences.appearance === option.value" :size="14" weight="regular" />
                            </span>
                        </span>
                    </label>
                </fieldset>

                <div class="-mx-4 flex items-center gap-4 border-y border-border/70 px-4 py-5">
                    <label for="reduce-motion" class="min-w-0 flex-1">
                        <span class="block text-base font-medium">Reduce motion</span>
                        <span id="reduce-motion-description" class="mt-1 block text-sm text-muted-foreground">Limit movement and page transitions.</span>
                    </label>
                    <Switch id="reduce-motion" v-model="preferences.reduceMotion" aria-label="Reduce motion" aria-describedby="reduce-motion-description" class="shrink-0" />
                </div>
            </div>

            <div data-form-actions class="settings-form-actions mt-auto grid grid-cols-2 gap-3">
                <Button type="button" variant="surface" :disabled="!isDirty" @click="resetAppearance">Reset</Button>
                <Button type="submit" :disabled="!isDirty">Save changes</Button>
            </div>
        </form>
    </section>
</template>

<style scoped>
.theme-preview {
    --preview-surface: #fff;
    --preview-line: #e8e8eb;
    background: var(--preview-surface);
}

.theme-preview[data-theme='dark'] {
    --preview-surface: #171818;
    --preview-line: #373939;
}

.theme-preview-header {
    display: flex;
    align-items: center;
    height: 28px;
    padding: 8px;
    background: var(--brand-acid);
}

.theme-preview-header > span {
    width: 20px;
    height: 5px;
    border-radius: 2px;
    background: var(--brand-charcoal);
}

.theme-preview-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    gap: 8px;
    padding: 14px 8px;
}

.theme-preview-ring {
    width: 34px;
    height: 34px;
    border: 4px solid var(--fat);
    border-right-color: var(--protein);
    border-bottom-color: var(--carbs);
    border-radius: 50%;
}

.theme-preview-line {
    width: 100%;
    height: 5px;
    border-radius: 3px;
    background: var(--preview-line);
}

.theme-preview-line.short {
    width: 65%;
}
</style>
