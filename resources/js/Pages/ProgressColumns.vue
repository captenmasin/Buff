<script setup lang="ts">
defineProps<{
    columns: boolean;
    hasLatest: boolean;
}>();
</script>

<template>
    <div class="progress-page-content" :class="columns ? 'progress-columns' : 'space-y-6'" :scroll-region="!columns || undefined">
        <template v-if="columns">
            <div scroll-region class="progress-column space-y-6">
                <slot name="summary" />
                <slot name="details" />
            </div>
            <div scroll-region class="progress-column space-y-6">
                <slot name="trends" />
                <slot name="history" />
            </div>
        </template>
        <template v-else>
            <div v-if="hasLatest" class="progress-overview grid gap-6 @3xl:gap-10 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] @3xl:items-start">
                <slot name="summary" />
                <slot name="trends" />
            </div>
            <slot v-else name="summary" />
            <slot name="details" />
            <slot name="history" />
        </template>
    </div>
</template>
