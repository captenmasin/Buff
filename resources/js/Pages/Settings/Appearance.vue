<script setup lang="ts">
import {Head} from '@inertiajs/vue3';
import {ref} from 'vue';
import {
    saveAppearance,
    saveReducedMotion,
    storedAppearance,
    storedReducedMotion,
    type Appearance,
} from '../../appearance';
import Card from '../../Components/Card.vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Tabs from '../../Components/Tabs.vue';
import Switch from '../../Components/ui/switch/Switch.vue';

const appearance = ref<Appearance>(storedAppearance());
const reduceMotion = ref(storedReducedMotion());
const appearanceOptions: Array<{ value: Appearance; label: string }> = [
    {value: 'system', label: 'System'},
    {value: 'light', label: 'Light'},
    {value: 'dark', label: 'Dark'},
];

function selectAppearance(value: Appearance) {
    appearance.value = value;
    saveAppearance(value);
}

function updateReducedMotion() {
    saveReducedMotion(reduceMotion.value);
}
</script>

<template>
    <Head title="Appearance"/>

    <section class="space-y-5">
        <SettingsPageHeader>Appearance</SettingsPageHeader>

        <Card class="gap-4">
            <Tabs :model-value="appearance" :options="appearanceOptions" label="Appearance" @update:model-value="selectAppearance" />

            <div class="border-t border-border/70 pt-4" aria-label="Appearance preview">
                <div>
                    <div class="flex items-end justify-between gap-3">
                        <div>
                            <p class="text-xs text-muted-foreground">Calories left</p>
                            <p class="mt-1 text-3xl font-semibold tracking-tight">1,420 <span class="text-sm font-normal text-muted-foreground">kcal</span></p>
                        </div>
                        <p class="text-xs text-muted-foreground">630 logged</p>
                    </div>
                    <div class="mt-3 h-1 overflow-hidden rounded-full bg-muted">
                        <div class="h-full w-[30%] rounded-full bg-brand-violet"></div>
                    </div>
                </div>
            </div>
        </Card>

        <Card>
            <div class="flex items-center gap-4">
                <label for="reduce-motion" class="min-w-0 flex-1">
                    <span class="card-title block">Reduce motion</span>
                    <span class="mt-1 block text-sm text-muted-foreground">
                        Limit movement and page transitions.
                    </span>
                </label>
                <Switch
                    id="reduce-motion"
                    v-model="reduceMotion"
                    aria-label="Reduce motion"
                    class="shrink-0"
                    @change="updateReducedMotion"
                />
            </div>
        </Card>
    </section>
</template>
