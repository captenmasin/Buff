<script setup lang="ts">
import {onBeforeUnmount, onMounted, ref, watch} from 'vue';
import {startMosaicScan} from '../../mosaicScan';

const props = withDefaults(defineProps<{
    src: string;
    active?: boolean;
}>(), {active: true});

const image = ref<HTMLImageElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const ready = ref(false);
let stop = () => {};

function start(): void {
    stop();
    ready.value = false;
    if (!canvas.value || !image.value || !props.src) return;

    stop = startMosaicScan(canvas.value, image.value, {
        onReady: value => { ready.value = value; },
        isPaused: () => !props.active,
    });
}

onMounted(start);
watch(() => props.src, start, {flush: 'post'});
onBeforeUnmount(() => stop());
</script>

<template>
    <div class="photo-analysis-loading relative isolate aspect-[302/328] overflow-hidden rounded-2xl bg-muted" :class="{'scan-paused': !active}">
        <img v-if="src" :key="src" ref="image" :src="src" alt="" class="absolute inset-0 size-full object-cover">
        <canvas :key="src" ref="canvas" aria-hidden="true" class="absolute inset-0 size-full forced-colors:hidden" :class="ready ? 'opacity-100' : 'opacity-0'" />
        <div v-if="!ready" class="scan-fallback pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true" />
        <div class="pointer-events-none absolute inset-0 bg-linear-to-b from-brand-night/60 via-transparent via-30% to-transparent" aria-hidden="true" />
    </div>
</template>

<style scoped>
.scan-fallback::after {
    content: '';
    position: absolute;
    inset: -20% -60%;
    background: linear-gradient(115deg, transparent 30%, color-mix(in srgb, var(--brand-violet) 20%, transparent) 40%, rgb(255 255 255 / .55) 50%, color-mix(in srgb, var(--brand-acid) 20%, transparent) 60%, transparent 70%);
    transform: translateX(-32%);
    mix-blend-mode: screen;
}

@media (prefers-reduced-motion: no-preference) {
    html:not([data-reduce-motion]) .scan-fallback::after {
        animation: scan-shimmer 3.6s linear infinite alternate;
    }
}

.scan-paused .scan-fallback::after {
    animation-play-state: paused;
}

@media (prefers-reduced-motion: reduce), (forced-colors: active) {
    .scan-fallback {
        display: none;
    }
}

@keyframes scan-shimmer {
    to { transform: translateX(32%); }
}
</style>
