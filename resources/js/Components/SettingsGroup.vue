<script setup lang="ts">
defineProps<{
    title?: string;
}>();
</script>

<template>
    <section class="space-y-1">
        <h2 v-if="title" class="text-sm font-semibold text-muted-foreground">{{ title }}</h2>
        <div class="settings-rows">
            <slot />
        </div>
    </section>
</template>

<style scoped>
.settings-rows > :deep(:not(:last-child)) {
    position: relative;
}

.settings-rows > :deep(:not(:last-child))::after {
    position: absolute;
    inset-inline: 2.5rem 0.5rem;
    bottom: 0;
    border-bottom: 1px solid color-mix(in oklab, var(--border) 60%, transparent);
    content: '';
    pointer-events: none;
}
</style>
