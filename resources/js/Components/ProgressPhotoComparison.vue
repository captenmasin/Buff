<script setup lang="ts">
import {ref, watch} from 'vue';
import {PhCaretLeft as CaretLeft, PhCaretRight as CaretRight} from '@phosphor-icons/vue';

interface ComparisonPhoto {url: string; date: string; alt: string}
const props = defineProps<{before: ComparisonPhoto; after: ComparisonPhoto}>();
const emit = defineEmits<{error: []}>();
const reveal = ref(50);
watch(() => [props.before.url, props.before.date, props.after.url, props.after.date], () => {
    reveal.value = 50;
});
</script>

<template>
    <figure class="flex min-h-0 flex-1 flex-col gap-2">
        <div data-drawer-no-drag class="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-muted select-none">
            <img :src="after.url" :alt="after.alt" draggable="false" class="absolute inset-0 size-full object-contain object-top" @error="emit('error')">
            <div class="absolute inset-0 bg-muted" :style="{clipPath: `inset(0 ${100 - reveal}% 0 0)`}">
                <img :src="before.url" :alt="before.alt" draggable="false" class="size-full object-contain object-top" @error="emit('error')">
            </div>
            <div aria-hidden="true" class="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-sm" :style="{left: `${reveal}%`}" />
            <div aria-hidden="true" class="pointer-events-none absolute top-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-slate-950 shadow-md" :style="{left: `clamp(22px, ${reveal}%, calc(100% - 22px))`}">
                <CaretLeft weight="regular" :size="18" />
                <CaretRight weight="regular" :size="18" />
            </div>
            <input v-model.number="reveal" type="range" min="0" max="100" step="1" dir="ltr" class="comparison-range absolute inset-y-0 -left-[22px] m-0 h-full w-[calc(100%+44px)] touch-none cursor-ew-resize appearance-none border-0 bg-transparent p-0 opacity-0" aria-label="Photo comparison" :aria-valuetext="`${reveal}% of ${before.date} revealed; ${100 - reveal}% of ${after.date} revealed`">
        </div>
    </figure>
</template>

<style scoped>
.comparison-range::-webkit-slider-thumb {
    appearance: none;
    width: 44px;
    height: 44px;
    border: 0;
}

.comparison-range::-moz-range-thumb {
    width: 44px;
    height: 44px;
    border: 0;
}
</style>
