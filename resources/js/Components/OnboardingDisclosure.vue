<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { PhCaretDown } from '@phosphor-icons/vue';

defineProps<{ title: string; open?: boolean }>();
const closing = ref(false);
let animation: Animation | null = null;

function toggleFallback(event: MouseEvent): void {
    if (CSS.supports('interpolate-size', 'allow-keywords')) return;
    event.preventDefault();
    const summary = event.currentTarget as HTMLElement;
    const details = summary.parentElement as HTMLDetailsElement;
    const expanding = animation ? closing.value : !details.open;
    const from = details.getBoundingClientRect().height;
    animation?.cancel();
    animation = null;
    closing.value = !expanding;
    if (!event.detail || window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.hasAttribute('data-reduce-motion')) {
        details.open = expanding;
        closing.value = false;
        return;
    }
    details.open = true;
    const to = expanding ? details.getBoundingClientRect().height : summary.getBoundingClientRect().height + 1;
    animation = details.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: 200,
        easing: getComputedStyle(details).getPropertyValue('--ease-out').trim(),
    });
    animation.onfinish = () => {
        details.open = expanding;
        closing.value = false;
        animation = null;
    };
}

onBeforeUnmount(() => animation?.cancel());
</script>

<template>
    <details class="onboarding-disclosure" :open="open" :data-closing="closing || undefined">
        <summary @click="toggleFallback"><span>{{ title }}</span><PhCaretDown class="disclosure-caret" :size="18" aria-hidden="true" /></summary>
        <div class="disclosure-content"><slot /></div>
    </details>
</template>

<style scoped>
.onboarding-disclosure { margin-inline: -24px; border-bottom: 1px solid var(--border); overflow: hidden; }
summary { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 56px; padding: 16px 24px; list-style: none; cursor: pointer; font-size: 14px; font-weight: 500; color: var(--foreground); }
summary::-webkit-details-marker { display: none; }
.disclosure-caret { flex-shrink: 0; color: var(--muted-foreground); }
[open]:not([data-closing]) .disclosure-caret { transform: rotate(180deg); }
.disclosure-content { padding: 0 24px 20px; color: var(--muted-foreground); font-size: 13px; line-height: 1.6; }
.onboarding-disclosure::details-content { interpolate-size: allow-keywords; overflow: clip; contain: layout; }
.onboarding-disclosure:not([open])::details-content { block-size: 0; }
@media (hover: hover) and (pointer: fine) { summary:hover { background: var(--muted); } }
@media (prefers-reduced-motion: no-preference) {
    html:not([data-reduce-motion]) .onboarding-disclosure::details-content { transition: block-size 200ms var(--ease-out), content-visibility 200ms; transition-behavior: allow-discrete; }
    html:not([data-reduce-motion]) .disclosure-caret { transition: transform 200ms var(--ease-out); }
}
</style>
