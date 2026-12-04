<script setup lang="ts">
withDefaults(defineProps<{
    kicker?: string;
}>(), {
    kicker: '',
});
</script>

<template>
    <header class="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div class="flex min-w-0 items-center gap-1">
            <div v-if="$slots.leading" class="flex shrink-0 items-center pt-0.5">
                <slot name="leading" />
            </div>
            <div class="min-w-0">
                <h1 class="page-title">
                    <slot />
                </h1>
                <p v-if="kicker" class="mt-1 text-xs text-muted-foreground">{{ kicker }}</p>
            </div>
        </div>
        <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2">
            <slot name="actions" />
        </div>
    </header>
</template>
