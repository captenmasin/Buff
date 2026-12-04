<script setup lang="ts">
import { ref } from 'vue';

defineProps<{label: string}>();

const row = ref<HTMLElement | null>(null);
const actions = ref<HTMLElement | null>(null);
const trigger = ref<HTMLElement | null>(null);
const expanded = ref(false);

function syncExpanded() {
    const width = actions.value?.offsetWidth ?? 0;
    expanded.value = width > 0 && Math.abs(row.value?.scrollLeft ?? 0) >= width - 1;
}

function closeActions() {
    if (actions.value?.contains(document.activeElement)) {
        trigger.value?.focus({preventScroll: true});
    }
    row.value?.scrollTo({left: 0});
}

function toggleActions() {
    if (expanded.value) {
        closeActions();
    } else {
        row.value?.scrollTo({left: row.value.scrollWidth});
    }
}

function handleEscape(event: KeyboardEvent) {
    if (!expanded.value) return;

    event.stopPropagation();
    closeActions();
}

function handleContentFocus(event: FocusEvent) {
    if (event.target !== trigger.value && event.target instanceof Element && event.target.matches(':focus-visible')) {
        closeActions();
    }
}
</script>

<template>
    <div ref="row" class="swipe-actions grid grid-cols-[100%_max-content] snap-x snap-mandatory overflow-x-auto sm:rounded-xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" @scroll.passive="syncExpanded" @keydown.esc="handleEscape">
        <div ref="trigger" tabindex="-1" class="flex min-w-0 snap-start items-stretch" @focusin="handleContentFocus">
            <slot :expanded="expanded" :toggle-actions="toggleActions" />
        </div>
        <div
            ref="actions"
            class="flex snap-end items-center gap-2 py-1 pr-4 pl-2 sm:pr-0 sm:pl-6"
            role="group"
            :aria-label="`Actions for ${label}`"
            :inert="!expanded"
            @click="closeActions"
        >
            <slot name="actions" :trigger="trigger" :close="closeActions" />
        </div>
    </div>
</template>

<style scoped>
.swipe-actions {
    overscroll-behavior-x: chain;
}

@media (prefers-reduced-motion: no-preference) {
    :global(html:not([data-reduce-motion])) .swipe-actions {
        scroll-behavior: smooth;
    }
}
</style>
