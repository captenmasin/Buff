<script setup lang="ts">
import {publicAssetUrl} from '../publicAssetUrl';

defineProps<{
    subscriptionActive: boolean;
    large?: boolean;
    onAccent?: boolean;
}>();
</script>

<template>
    <span class="flex w-fit items-center gap-2">
        <span class="block shrink-0" :class="large ? 'w-32' : 'w-20'">
            <img :src="publicAssetUrl(onAccent ? '/logo-ink.svg' : '/logo.svg')" :alt="subscriptionActive ? 'Buff Plus' : 'Buff'" class="h-auto w-full" :class="{'dark:hidden': !onAccent}" />
            <img v-if="!onAccent" :src="publicAssetUrl('/logo-dark.svg')" :alt="subscriptionActive ? 'Buff Plus' : 'Buff'" class="hidden h-auto w-full dark:block" />
        </span>
        <span v-if="subscriptionActive" class="inline-flex min-h-5 items-center rounded-md bg-primary-container px-1.5 py-0.5 text-xs leading-none font-semibold text-primary-container-foreground" aria-hidden="true">
            Plus
        </span>
    </span>
</template>
