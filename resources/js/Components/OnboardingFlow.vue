<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { PhArrowRight, PhCaretLeft } from '@phosphor-icons/vue';
import BuffLogo from './BuffLogo.vue';
import type { FormFeedback } from '../formFeedback';
import Button from './ui/button/Button.vue';
import OfflineStatus from './OfflineStatus.vue';

const props = defineProps<{
    step: string;
    stepIndex: number;
    stepCount: number;
    nextLabel: string;
    nextDisabled: boolean;
    processing: boolean;
    canSkip: boolean;
    formFeedback: FormFeedback;
}>();
const emit = defineEmits<{ back: []; next: []; skip: [] }>();
const content = ref<HTMLElement>();
const footer = ref<HTMLElement>();
const keyboardInset = ref(0);
let footerObserver: ResizeObserver | undefined;
function updateToastOffset(): void {
    document.documentElement.style.setProperty('--toast-actions-offset', `${Math.ceil((footer.value?.getBoundingClientRect().height ?? 0) + keyboardInset.value)}px`);
}
function updateKeyboardInset(): void {
    const viewport = window.visualViewport;
    keyboardInset.value = viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
    updateToastOffset();
}
onMounted(() => {
    updateKeyboardInset();
    window.addEventListener('resize', updateKeyboardInset);
    window.visualViewport?.addEventListener('resize', updateKeyboardInset);
    window.visualViewport?.addEventListener('scroll', updateKeyboardInset);
    footerObserver = new ResizeObserver(updateToastOffset);
    if (footer.value) footerObserver.observe(footer.value);
});
onUnmounted(() => {
    window.removeEventListener('resize', updateKeyboardInset);
    window.visualViewport?.removeEventListener('resize', updateKeyboardInset);
    window.visualViewport?.removeEventListener('scroll', updateKeyboardInset);
    footerObserver?.disconnect();
    document.documentElement.style.removeProperty('--toast-actions-offset');
});
watch(() => props.step, async () => {
    await nextTick();
    content.value?.scrollTo({ top: 0 });
    focusHeading();
});
function focusHeading(): void {
    content.value?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
}
function next(): void {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    emit('next');
}
</script>

<template>
    <main class="onboarding-flow bg-header text-foreground">
        <form v-form-feedback.toast="formFeedback" action="/onboarding" method="post" novalidate @submit.prevent="next">
            <header class="flow-header text-header-foreground">
                <BuffLogo :subscription-active="false" on-accent class="[&>span:first-child]:w-22" />
                <div class="flex items-center gap-3"><OfflineStatus /><p class="text-sm font-semibold tabular-nums">{{ stepIndex + 1 }} <span class="font-normal text-header-foreground/60">/ {{ stepCount }}</span></p></div>
            </header>
            <div class="flow-card" :style="{ paddingBottom: `${keyboardInset}px` }">
                <div class="flow-progress" role="progressbar" aria-label="Setup progress" :aria-valuenow="stepIndex" :aria-valuemax="stepCount" aria-valuemin="0">
                    <div :style="{ transform: `scaleX(${stepIndex / stepCount})` }" />
                </div>
                <section ref="content" class="flow-content overflow-y-auto overscroll-contain">
                    <div :key="step"><slot /></div>
                </section>
                <footer ref="footer" class="flow-footer">
                    <div class="footer-actions flex gap-3">
                        <Button type="button" variant="surface" size="icon" class="size-13.5 shrink-0 rounded-full" aria-label="Go back" :disabled="stepIndex === 0 || processing" @click="emit('back')"><PhCaretLeft weight="regular" :size="24" /></Button>
                        <Button type="submit" class="h-13.5 min-w-0 flex-1 justify-between rounded-[17px] px-5.5 text-base font-medium" :disabled="nextDisabled" :loading="processing" loading-label="Please wait…">{{ nextLabel }}<PhArrowRight weight="regular" :size="20" /></Button>
                    </div>
                    <button v-if="canSkip" type="button" class="skip-button" :disabled="processing" @click="emit('skip')">Skip this question</button>
                </footer>
            </div>
        </form>
    </main>
</template>

<style scoped>
.onboarding-flow { position: fixed; inset: 0; overflow: hidden; }
form { height: 100%; display: flex; flex-direction: column; width: 100%; }
.flow-header { display: flex; align-items: center; justify-content: space-between; flex-shrink: 0; width: 100%; max-width: 480px; min-height: calc(var(--app-inset-top) + 68px); margin-inline: auto; padding: calc(var(--app-inset-top) + 12px) 24px 12px; }
.flow-card { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; border-radius: 2rem 2rem 0 0; background: var(--background); }
.flow-progress { flex-shrink: 0; width: calc(100% - 48px); max-width: 432px; height: 3px; background: var(--secondary); margin: 24px auto 12px; overflow: hidden; }
.flow-progress > div { height: 100%; background: var(--brand-violet); transform-origin: left center; }
.flow-content { min-height: 0; flex: 1; padding: 14px 24px 40px; scroll-padding-block: 14px 40px; }
.flow-content > div, .footer-actions { width: 100%; max-width: 432px; margin-inline: auto; }
.flow-footer { position: relative; z-index: 1; flex-shrink: 0; background: var(--background); padding: 18px 24px calc(var(--app-inset-bottom) + 18px); }
.flow-footer::before { content: ''; position: absolute; inset-inline: 0; bottom: 100%; height: 32px; background: linear-gradient(to top, var(--background), transparent); pointer-events: none; }
.skip-button { display: block; min-height: 44px; padding: 12px; margin: 2px auto -8px; background: transparent; color: var(--muted-foreground); font-size: 13px; }
:deep(.daily-targets-editor p.text-destructive), :deep(#calorie-target-error.text-destructive) { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
@media (prefers-reduced-motion: no-preference) {
    html:not([data-reduce-motion]) .flow-progress > div { transition: transform 240ms var(--ease-out); }
}
@media (min-width: 768px) {
    .flow-header { max-width: 864px; padding-inline: 32px; }
    .flow-card { width: calc(100% - 48px); max-width: 864px; margin: 0 auto; border-radius: 32px 32px 0 0; overflow: clip; }
    .flow-progress { width: calc(100% - 64px); max-width: 640px; }
    .flow-content { padding-inline: 32px; }
    .flow-content > div, .footer-actions { max-width: 640px; }
}
</style>
