<script setup lang="ts">
withDefaults(defineProps<{
    text?: string;
}>(), {text: 'Buff+'});
</script>

<template>
    <span>
        <template v-for="(part, index) in text.split(/(Buff\+)/)" :key="index">
            <span v-if="part === 'Buff+'" class="whitespace-nowrap">
                <span class="sr-only">Buff Plus</span>
                <span aria-hidden="true">Buff<svg viewBox="0 0 154 144" fill="currentColor" class="ml-[0.03em] inline-block h-[0.6em] w-[0.642em] align-[0.16em]" aria-hidden="true"><path d="M10 50H154L144 94H0L10 50ZM72 0H117L85 144H40L72 0Z" /></svg></span>
            </span>
            <template v-else>{{ part }}</template>
        </template>
    </span>
</template>
