<script setup lang="ts" generic="T extends string | number">
import Button from './ui/button/Button.vue';

defineProps<{
    modelValue: T;
    options: ReadonlyArray<{value: T; label: string}>;
    label: string;
}>();

const emit = defineEmits<{
    'update:modelValue': [value: T];
}>();
</script>

<template>
    <div class="flex gap-2" role="group" :aria-label="label">
        <Button
            v-for="option in options"
            :key="option.value"
            type="button"
            size="sm"
            variant="ghost"
            class="rounded-full border border-border px-3.5 font-semibold text-muted-foreground hover:bg-transparent hover:text-foreground aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground aria-pressed:hover:text-background"
            :aria-pressed="modelValue === option.value"
            @click="emit('update:modelValue', option.value)"
        >
            {{ option.label }}
        </Button>
    </div>
</template>
