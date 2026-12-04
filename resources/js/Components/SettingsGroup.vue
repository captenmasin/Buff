<script setup lang="ts">
defineProps<{
    title?: string;
}>();
</script>

<template>
    <section class="space-y-2">
        <h2 v-if="title" class="text-base font-semibold tracking-tight">{{ title }}</h2>
        <div class="divide-y divide-border border-y border-border">
            <slot />
        </div>
    </section>
</template>
