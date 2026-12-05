<script setup lang="ts">
import { onBeforeUnmount, ref, useId } from 'vue';
import {PhDotsThree as More} from '@phosphor-icons/vue';
import AppSheet from './AppSheet.vue';
import CloseButton from './CloseButton.vue';
import Button from './ui/button/Button.vue';
import {DropdownMenu, DropdownMenuContent, DropdownMenuTrigger} from './ui/dropdown-menu';

defineProps<{label: string}>();

const row = ref<HTMLElement | null>(null);
const actions = ref<HTMLElement | null>(null);
const trigger = ref<HTMLElement | null>(null);
const expanded = ref(false);
const drawerOpen = ref(false);
const menuOpen = ref(false);
const titleId = useId();
let pressTimer: ReturnType<typeof setTimeout> | undefined;
let press: {id: number; x: number; y: number} | undefined;
let suppressClick = false;
let pendingAction: (() => void) | undefined;
let pendingMenuAction: (() => void) | undefined;

function cancelPress() {
    clearTimeout(pressTimer);
    pressTimer = undefined;
    press = undefined;
}

function isEditable(target: EventTarget | null): boolean {
    return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
}

function openDrawer() {
    cancelPress();
    closeActions();
    drawerOpen.value = true;
}

function startPress(event: PointerEvent) {
    cancelPress();
    suppressClick = false;
    if (!event.isPrimary || event.button !== 0 || isEditable(event.target)) return;

    press = {id: event.pointerId, x: event.clientX, y: event.clientY};
    pressTimer = setTimeout(() => {
        suppressClick = true;
        openDrawer();
    }, 500);
}

function movePress(event: PointerEvent) {
    if (press?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) cancelPress();
}

function preventPressClick(event: MouseEvent) {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
}

function openContextMenu(event: MouseEvent) {
    if (isEditable(event.target)) return;
    event.preventDefault();
    suppressClick = true;
    openDrawer();
}

function handleContextKey(event: KeyboardEvent) {
    if (isEditable(event.target) || event.repeat) return;
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
    event.preventDefault();
    event.stopPropagation();
    openDrawer();
}

function runSwipeAction(action: () => void) {
    action();
}

function runDrawerAction(action: () => void) {
    pendingAction = action;
    drawerOpen.value = false;
}

function setMenuOpen(open: boolean) {
    menuOpen.value = open;
    if (open) {
        cancelPress();
        closeActions();
    }
}

function runMenuAction(action: () => void) {
    pendingMenuAction = action;
    menuOpen.value = false;
}

function finishMenuClose(event: Event) {
    const action = pendingMenuAction;
    pendingMenuAction = undefined;
    if (!action) return;

    event.preventDefault();
    action();
}

function finishDrawerClose(event: Event) {
    event.preventDefault();
    trigger.value?.focus({preventScroll: true});
    const action = pendingAction;
    pendingAction = undefined;
    action?.();
}

onBeforeUnmount(() => {
    cancelPress();
    pendingAction = undefined;
    pendingMenuAction = undefined;
});

function syncExpanded() {
    cancelPress();
    const width = actions.value?.offsetWidth ?? 0;
    expanded.value = width > 0 && Math.abs(row.value?.scrollLeft ?? 0) >= width - 1;
}

function closeActions() {
    if (actions.value?.contains(document.activeElement)) {
        trigger.value?.focus({preventScroll: true});
    }
    row.value?.scrollTo({left: 0});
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
    <div ref="row" class="swipe-actions grid grid-cols-[100%_max-content] snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" @scroll.passive="syncExpanded" @keydown.esc="handleEscape">
        <div
            ref="trigger"
            tabindex="-1"
            class="flex min-w-0 snap-start select-none items-stretch rounded-lg hover:bg-muted/40 [-webkit-touch-callout:none]"
            :class="{'bg-muted/40': menuOpen}"
            @focusin="handleContentFocus"
            @pointerdown.passive="startPress"
            @pointermove.passive="movePress"
            @pointerup="cancelPress"
            @pointercancel="cancelPress"
            @pointerleave="cancelPress"
            @click.capture="preventPressClick"
            @contextmenu="openContextMenu"
            @keydown="handleContextKey"
        >
            <slot />
            <DropdownMenu :open="menuOpen" @update:open="setMenuOpen">
                <DropdownMenuTrigger as-child>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        class="mr-4 hidden size-10 shrink-0 self-center text-muted-foreground data-[state=open]:bg-muted md:inline-flex"
                        :aria-label="`Actions for ${label}`"
                        @pointerdown.stop
                    >
                        <More weight="bold" :size="24" aria-hidden="true" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" class="w-52" @close-auto-focus="finishMenuClose">
                    <slot name="menu" :trigger="trigger" :close="closeActions" :run="runMenuAction" />
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
        <div
            ref="actions"
            class="flex snap-end items-center gap-2 py-1 pr-4 pl-2 sm:pr-0 sm:pl-6"
            role="group"
            :aria-label="`Actions for ${label}`"
            :inert="!expanded"
            @click="closeActions"
        >
            <slot name="actions" :trigger="trigger" :close="closeActions" :drawer="false" :run="runSwipeAction" />
        </div>
        <AppSheet
            :open="drawerOpen"
            variant="drawer"
            :labelled-by="titleId"
            :title="`Actions for ${label}`"
            :description="`Choose an action for ${label}.`"
            @close="drawerOpen = false"
            @close-auto-focus="finishDrawerClose"
        >
            <div class="flex items-start justify-between gap-3 pb-4">
                <h2 :id="titleId" class="min-w-0 flex-1 wrap-anywhere text-xl font-semibold leading-tight">{{ label }}</h2>
                <CloseButton aria-label="Close actions" @click="drawerOpen = false" />
            </div>
            <div class="grid gap-2 has-[>:nth-child(2):last-child]:grid-cols-2">
                <slot name="actions" :trigger="trigger" :close="closeActions" :drawer="true" :run="runDrawerAction" />
            </div>
        </AppSheet>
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
