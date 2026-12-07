<script setup lang="ts">
import {publicAssetUrl} from '../publicAssetUrl';

defineProps<{
    subscriptionActive: boolean;
    large?: boolean;
    onAccent?: boolean;
}>();
</script>

<template>
    <span class="block w-fit">
        <span class="block shrink-0" :class="large ? 'w-32' : 'w-20'">
            <img :src="publicAssetUrl(subscriptionActive ? (onAccent ? '/logo-plus-ink.svg' : '/logo-plus.svg') : (onAccent ? '/logo-ink.svg' : '/logo.svg'))" :alt="subscriptionActive ? 'Buff Plus' : 'Buff'" class="h-auto w-full dark:hidden" />
            <img :src="publicAssetUrl(subscriptionActive ? '/logo-plus-green.svg' : (onAccent ? '/logo-green.svg' : '/logo-dark.svg'))" :alt="subscriptionActive ? 'Buff Plus' : 'Buff'" class="hidden h-auto w-full dark:block" />
        </span>
    </span>
</template>
