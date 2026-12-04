<script setup lang="ts">
import {onMounted, onUnmounted, ref} from 'vue';
import {PhArrowClockwise} from '@phosphor-icons/vue';
import {createPullToRefresh, pullRefreshThreshold} from '../pullToRefresh';
import {hapticImpact} from '../haptics';

const props = defineProps<{
    disabled: boolean;
    refreshing: boolean;
    refresh: () => Promise<void>;
}>();
const surface = ref<HTMLElement | null>(null);
const content = ref<HTMLElement | null>(null);
const indicator = ref<HTMLElement | null>(null);
const ring = ref<HTMLElement | null>(null);
const glyph = ref<HTMLElement | null>(null);
const armed = ref(false);
let cleanup: (() => void) | undefined;

function updatePull(distance: number, dragging: boolean) {
    if (!content.value || !indicator.value) return;

    content.value.style.transition = dragging ? 'none' : '';
    content.value.style.transform = distance > 0 ? `translateY(${distance}px)` : '';
    indicator.value.style.transition = dragging ? 'none' : '';
    indicator.value.style.transform = `translateY(${(distance - 44) / 2}px)`;
    indicator.value.style.opacity = String(Math.min(1, distance / 32));

    const progress = Math.min(1, distance / pullRefreshThreshold);
    ring.value?.style.setProperty('--pull-progress', `${progress}turn`);
    if (glyph.value) {
        glyph.value.style.transition = dragging ? 'none' : '';
        glyph.value.style.transform = dragging ? `rotate(${progress * 180}deg)` : '';
    }

    const nextArmed = dragging && progress === 1;
    if (nextArmed && !armed.value) void hapticImpact(12);
    armed.value = nextArmed;
}

onMounted(() => {
    cleanup = createPullToRefresh(surface.value!, {
        canRefresh: () => !props.disabled && navigator.onLine && !document.querySelector(
            '[data-slot="sheet-overlay"], [data-slot="dialog-overlay"], [data-slot="alert-dialog-overlay"], [data-native-overlay]',
        ),
        refresh: () => props.refresh(),
        onPull: updatePull,
    });
});

onUnmounted(() => cleanup?.());
</script>

<template>
    <div ref="surface" class="relative" data-pull-to-refresh>
        <slot name="header" />
        <div class="pointer-events-none relative z-30" aria-hidden="true">
            <div class="absolute inset-x-0 top-0 flex justify-center">
                <div ref="indicator" class="pull-refresh-indicator size-11 opacity-0">
                    <div class="pull-refresh-orb relative grid size-full place-items-center rounded-full border border-border bg-card text-foreground shadow-card" :data-armed="armed">
                        <div ref="ring" class="pull-refresh-ring absolute inset-0.5 rounded-full" :class="{'opacity-0': refreshing}" />
                        <div ref="glyph" class="pull-refresh-glyph">
                            <PhArrowClockwise weight="regular" :size="20" :class="{'animate-spin': refreshing}" />
                        </div>
                    </div>
                </div>
            </div>
        </div>
        <span class="sr-only" role="status">{{ refreshing ? 'Refreshing' : armed ? 'Release to refresh' : '' }}</span>
        <div ref="content" class="pull-refresh-content flex min-w-0 flex-1 flex-col">
            <slot />
        </div>
    </div>
</template>

<style>
html:has([data-pull-to-refresh]) {
    overscroll-behavior-y: none;
}

[data-pull-to-refresh] {
    /* Sampled from a spring with mass 1, stiffness 100 and damping 10. */
    --ease-pull-refresh: linear(0, 0.1044, 0.3403, 0.6105, 0.8494, 1.0234, 1.1244, 1.1616, 1.1531, 1.1184, 1.0746, 1.0336, 1.0023, 0.9828, 0.9744, 0.9742, 0.979, 0.986, 0.9929, 0.9985, 1.0022, 1.004, 1.0043, 1.0037, 1);
}

.pull-refresh-content,
.pull-refresh-indicator {
    transition: transform 500ms var(--ease-out);
    transition-timing-function: var(--ease-pull-refresh);
}

.pull-refresh-orb {
    transition: transform 200ms var(--ease-pull-refresh), background-color 150ms ease, color 150ms ease;
}

.pull-refresh-orb[data-armed='true'] {
    transform: scale(1.08);
    background-color: var(--brand-acid);
    color: var(--brand-night);
}

.pull-refresh-glyph {
    transition: transform 200ms var(--ease-out);
}

.pull-refresh-ring {
    border: 2px solid transparent;
    background: conic-gradient(currentColor var(--pull-progress, 0turn), transparent 0);
    background-origin: border-box;
    background-clip: border-area;
    transition: opacity 150ms ease;
}

@supports not (background-clip: border-area) {
    .pull-refresh-ring {
        border: 0;
        mask-image: radial-gradient(transparent calc(50% - 2px), black calc(50% - 1.5px));
    }
}

@media (forced-colors: active) {
    .pull-refresh-ring {
        forced-color-adjust: none;
        color: CanvasText;
    }
}

.pull-refresh-indicator {
    transition-property: transform, opacity;
    transition-duration: 500ms, 150ms;
    transition-timing-function: var(--ease-pull-refresh), var(--ease-out);
}

@media (prefers-reduced-motion: reduce) {
    .pull-refresh-orb[data-armed='true'] {
        transform: none;
    }

    .pull-refresh-content,
    .pull-refresh-indicator {
        transition-duration: 150ms;
        transition-timing-function: var(--ease-out);
    }
}

html[data-reduce-motion] .pull-refresh-content,
html[data-reduce-motion] .pull-refresh-indicator {
    transition-duration: 150ms;
    transition-timing-function: var(--ease-out);
}

html[data-reduce-motion] .pull-refresh-orb[data-armed='true'] {
    transform: none;
}
</style>
