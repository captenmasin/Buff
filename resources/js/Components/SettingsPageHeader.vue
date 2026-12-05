<script setup lang="ts">
import {backFromSettings} from '../settingsNavigation';
import {PhCaretLeft as ChevronLeft} from '@phosphor-icons/vue';

const props = withDefaults(defineProps<{
    backHref?: string;
    backLabel?: string;
}>(), {
    backHref: '/settings',
    backLabel: 'Back to settings',
});

function goBack() {
    backFromSettings(props.backHref);
}
</script>

<template>
    <header class="flex min-h-11 items-center gap-1">
        <button
            type="button"
            class="settings-back -ml-2 grid size-11 flex-none place-items-center rounded-full text-foreground"
            :aria-label="backLabel"
            @click="goBack"
        >
            <ChevronLeft weight="regular" :size="26" />
        </button>
        <h1 class="page-title page-title-compact">
            <slot />
        </h1>
    </header>
</template>
