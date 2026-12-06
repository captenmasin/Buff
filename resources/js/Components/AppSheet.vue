<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { DrawerBackgroundGesture } from '../drawerBackground'
import Card from './Card.vue'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { Sheet, SheetContent } from './ui/sheet'
import { cn } from '../lib/utils'

defineOptions({inheritAttrs: false})

const props = withDefaults(defineProps<{
    open: boolean
    labelledBy: string
    title: string
    description: string
    variant?: 'modal' | 'drawer'
    class?: string
    viewport?: boolean
    backNavigation?: boolean
    initialFocus?: string
    inline?: boolean
    /** When false, outside click and Escape will not dismiss the sheet. */
    dismissible?: boolean
}>(), {
    variant: 'modal',
    class: '',
    dismissible: true,
})

const emit = defineEmits<{
    back: []
    close: []
    closeAutoFocus: [event: Event]
}>()

const dragY = ref(0)
const dragging = ref(false)
const dismissedByDrag = ref(false)
const backgroundGesture = inject<DrawerBackgroundGesture>('drawerBackgroundGesture')
let drawerHeight = 1
let pointerStartY = 0
let lastY = 0
let lastT = 0
let velocity = 0
let dragSamples: { y: number; time: number }[] = []
let activePointerId: number | null = null
let contentTouch: { id: number; x: number; y: number; time: number; target: Element; surface: HTMLElement } | null = null
let suppressContentClick = false
let inlineTrigger: HTMLElement | null = null

function focusInlinePage() {
    const heading = document.getElementById(props.initialFocus ?? props.labelledBy)
    if (!heading) return

    if (/^H[1-6]$/.test(heading.tagName)) heading.tabIndex = -1
    heading.focus({preventScroll: true})
}

function leaveInlinePage(element: Element) {
    if (!(element instanceof HTMLElement)) return
    element.inert = true
    element.dataset.state = 'closed'
}

function restoreInlineFocus() {
    if (inlineTrigger?.isConnected && !inlineTrigger.closest('[inert]')) {
        inlineTrigger.focus({preventScroll: true})
    }
}

const drawerStyle = computed(() => {
    if (props.variant !== 'drawer') {
        return undefined
    }

    const style: Record<string, string> = {}

    if (dragY.value > 0) {
        // SheetContent animates the CSS `translate` property — keep drag on the same axis.
        style.translate = `0 ${dragY.value}px`
    }

    if (dragging.value) {
        style.transitionDuration = '0ms'
        style.transitionProperty = 'none'
    }

    return Object.keys(style).length > 0 ? style : undefined
})

function canDrag(): boolean {
    return props.variant === 'drawer'
        && props.dismissible
        && props.open
}

function onOpenChange(open: boolean) {
    if (!open) {
        if (!props.dismissible) {
            return
        }

        resetDrag(true)
        emit('close')
    }
}

function preventDismiss(event: Event) {
    const target = event.target
    if (!props.dismissible || (target instanceof Element && target.closest('.tst-viewport'))) {
        event.preventDefault()
    }
}

function focusViewportHeading(event: Event) {
    if (!props.viewport) return

    const heading = document.getElementById(props.initialFocus ?? props.labelledBy)
    if (!heading) return

    event.preventDefault()
    heading.focus({ preventScroll: true })
}

function handleNativeAndroidBack(event: Event) {
    if (!props.open || event.defaultPrevented) {
        return
    }

    const openSheets = document.querySelectorAll<HTMLElement>('[data-app-sheet][data-state="open"]')

    if (openSheets.item(openSheets.length - 1)?.dataset.appSheet !== props.labelledBy) {
        return
    }

    event.preventDefault()

    if (props.dismissible) {
        if (props.inline || props.backNavigation) emit('back')
        else emit('close')
    }
}

function beginDrag(clientY: number, timeStamp: number, handle: EventTarget | null) {
    drawerHeight = handle instanceof HTMLElement
        ? handle.closest<HTMLElement>('[data-app-sheet]')?.getBoundingClientRect().height ?? window.innerHeight
        : window.innerHeight
    dragging.value = true
    pointerStartY = clientY
    lastY = clientY
    lastT = timeStamp
    velocity = 0
    dragSamples = [{ y: clientY, time: timeStamp }]
    backgroundGesture?.startDrag()
}

function moveDrag(clientY: number, timeStamp: number) {
    if (!dragging.value) {
        return
    }

    dragY.value = Math.max(0, clientY - pointerStartY)
    backgroundGesture?.moveDrag(dragY.value / Math.max(1, drawerHeight))
    dragSamples.push({ y: clientY, time: timeStamp })
    while (dragSamples.length > 2 && dragSamples[0].time < timeStamp - 100) {
        dragSamples.shift()
    }
    const sample = dragSamples[0]
    const elapsed = timeStamp - sample.time

    if (elapsed > 0) {
        velocity = (clientY - sample.y) / elapsed
    }

    lastY = clientY
    lastT = timeStamp
}

function endDrag(timeStamp = lastT) {
    if (!dragging.value) {
        return
    }

    const shouldClose = canDrag() && (dragY.value > 96
        || (dragY.value >= 12 && timeStamp - lastT <= 100 && velocity > 0.45))
    dismissedByDrag.value = shouldClose
    resetDrag(shouldClose)

    if (shouldClose) {
        emit('close')
    }
}

function resetDrag(closing = false) {
    if (dragging.value) backgroundGesture?.endDrag(closing)
    dragging.value = false
    dragY.value = 0
    activePointerId = null
    velocity = 0
    dragSamples = []
    contentTouch = null
}

function contentCanScroll(target: Element, surface: HTMLElement): boolean {
    for (let node: Element | null = target; node; node = node.parentElement) {
        if (node.scrollTop > 0) return true
        if (node === surface) break
    }
    return false
}

function onContentTouchStart(event: TouchEvent) {
    if (!(event.target instanceof Element) || event.target.closest('[data-drawer-handle]')) return
    suppressContentClick = false
    if (contentTouch) resetDrag()
    if (!canDrag() || dragging.value || event.touches.length !== 1 || !(event.currentTarget instanceof HTMLElement)) return
    if (event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="listbox"], [data-drawer-no-drag]')) return
    if (contentCanScroll(event.target, event.currentTarget)) return

    const touch = event.touches.item(0)
    if (!touch) return
    contentTouch = {id: touch.identifier, x: touch.clientX, y: touch.clientY, time: event.timeStamp, target: event.target, surface: event.currentTarget}
}

function onContentTouchMove(event: TouchEvent) {
    if (!contentTouch) return
    const touch = event.touches.item(0)
    if (!canDrag() || event.touches.length !== 1 || !touch || touch.identifier !== contentTouch.id
        || contentCanScroll(contentTouch.target, contentTouch.surface)) {
        resetDrag()
        return
    }

    if (!dragging.value) {
        const deltaY = touch.clientY - contentTouch.y
        const deltaX = Math.abs(touch.clientX - contentTouch.x)
        if (Math.max(deltaX, Math.abs(deltaY)) <= 8) {
            if (event.cancelable && deltaY > 0 && deltaY >= deltaX) event.preventDefault()
            return
        }
        if (deltaY <= 0 || deltaX > deltaY) {
            contentTouch = null
            return
        }
        beginDrag(contentTouch.y, contentTouch.time, contentTouch.surface)
    }

    if (event.cancelable) event.preventDefault()
    suppressContentClick = true
    moveDrag(touch.clientY, event.timeStamp)
}

function onContentTouchEnd(event: TouchEvent) {
    if (!contentTouch || event.changedTouches.item(0)?.identifier !== contentTouch.id) return
    if (dragging.value) {
        if (event.cancelable) event.preventDefault()
        onHandleTouchEnd(event)
    }
    contentTouch = null
}

function onContentTouchCancel() {
    if (contentTouch) resetDrag()
}

function onContentClick(event: MouseEvent) {
    if (!suppressContentClick || event.detail === 0) return
    suppressContentClick = false
    event.preventDefault()
    event.stopPropagation()
}

function onHandlePointerDown(event: PointerEvent) {
    if (!canDrag() || event.button > 0 || dragging.value) {
        return
    }

    activePointerId = event.pointerId
    beginDrag(event.clientY, event.timeStamp, event.currentTarget)

    if (event.currentTarget instanceof HTMLElement) {
        event.currentTarget.setPointerCapture(event.pointerId)
    }
}

function onHandlePointerMove(event: PointerEvent) {
    if (!dragging.value || (activePointerId !== null && event.pointerId !== activePointerId)) {
        return
    }

    event.preventDefault()
    moveDrag(event.clientY, event.timeStamp)
}

function onHandlePointerUp(event: PointerEvent) {
    if (activePointerId !== null && event.pointerId !== activePointerId) {
        return
    }

    if (dragging.value && event.clientY !== lastY) {
        moveDrag(event.clientY, event.timeStamp)
    }
    endDrag(event.timeStamp)
}

function onHandlePointerCancel(event: PointerEvent) {
    if (activePointerId !== null && event.pointerId !== activePointerId) return
    resetDrag()
}

function onHandleTouchStart(event: TouchEvent) {
    if (!canDrag() || event.touches.length !== 1 || activePointerId !== null || dragging.value) {
        return
    }

    const touch = event.touches.item(0)

    if (!touch) {
        return
    }

    beginDrag(touch.clientY, event.timeStamp, event.currentTarget)
}

function onHandleTouchMove(event: TouchEvent) {
    if (!dragging.value || activePointerId !== null || event.touches.length !== 1) {
        return
    }

    const touch = event.touches.item(0)

    if (!touch) {
        return
    }

    event.preventDefault()
    moveDrag(touch.clientY, event.timeStamp)
}

function onHandleTouchEnd(event: TouchEvent) {
    if (activePointerId !== null) {
        return
    }

    const touch = event.changedTouches.item(0)
    if (dragging.value && touch && touch.clientY !== lastY) {
        moveDrag(touch.clientY, event.timeStamp)
    }
    endDrag(event.timeStamp)
}

function onHandleTouchCancel() {
    if (activePointerId === null) resetDrag()
}

watch(() => props.open, open => {
    if (open) dismissedByDrag.value = false
    if (!open) resetDrag(true)
    if (open && props.inline) {
        inlineTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
        void nextTick(focusInlinePage)
    }
})

onMounted(() => window.addEventListener('buff:android-back', handleNativeAndroidBack))
onBeforeUnmount(() => {
    window.removeEventListener('buff:android-back', handleNativeAndroidBack)
    resetDrag()
})
</script>

<template>
    <Transition v-if="inline" name="drawer-page" appear @before-leave="leaveInlinePage" @after-leave="restoreInlineFocus">
        <section
            v-bind="$attrs"
            v-if="open"
            :aria-labelledby="labelledBy"
            :data-app-sheet="labelledBy"
            data-state="open"
            :class="cn('drawer-page absolute inset-0 z-10 flex min-h-0 flex-col bg-popover px-5 pt-2 text-sm text-popover-foreground', viewport ? 'overflow-hidden' : 'overflow-y-auto overscroll-contain pb-(--drawer-bottom-padding)', props.class)"
        >
            <slot />
        </section>
    </Transition>

    <Sheet v-else-if="variant === 'drawer'" :open="open" @update:open="onOpenChange">
        <SheetContent
            v-bind="$attrs"
            side="bottom"
            :show-close-button="false"
            role="dialog"
            aria-modal="true"
            :aria-labelledby="labelledBy"
            :data-app-sheet="labelledBy"
            :data-dragging="dragging || undefined"
            :data-dismissed-by-drag="dismissedByDrag || undefined"
            :class="cn('max-h-[88dvh] gap-0 overflow-y-auto overscroll-contain border-0 px-6 pb-(--drawer-bottom-padding) pt-2 max-[360px]:px-5 sm:max-w-lg', viewport ? 'viewport-drawer tablet-centered-drawer mx-auto min-h-0 overflow-hidden pb-0' : 'bottom-drawer', dragging && 'select-none', props.class)"
            :style="drawerStyle"
            @open-auto-focus="focusViewportHeading"
            @close-auto-focus="emit('closeAutoFocus', $event)"
            @pointer-down-outside="preventDismiss"
            @interact-outside="preventDismiss"
            @escape-key-down="preventDismiss"
            @touchstart="onContentTouchStart"
            @touchmove="onContentTouchMove"
            @touchend="onContentTouchEnd"
            @touchcancel="onContentTouchCancel"
            @click.capture="onContentClick"
        >
            <DialogTitle class="sr-only">{{ title }}</DialogTitle>
            <DialogDescription class="sr-only">{{ description }}</DialogDescription>
            <div
                class="relative z-20 flex shrink-0 cursor-grab touch-none justify-center pb-2 pt-1 before:absolute before:-top-2 before:left-1/2 before:h-11 before:w-24 before:-translate-x-1/2 before:content-[''] active:cursor-grabbing"
                data-drawer-handle
                @pointerdown="onHandlePointerDown"
                @pointermove="onHandlePointerMove"
                @pointerup="onHandlePointerUp"
                @pointercancel="onHandlePointerCancel"
                @lostpointercapture="onHandlePointerCancel"
                @touchstart="onHandleTouchStart"
                @touchmove="onHandleTouchMove"
                @touchend="onHandleTouchEnd"
                @touchcancel="onHandleTouchCancel"
            >
                <span class="h-1 w-9 rounded-full bg-muted-foreground/30" aria-hidden="true" />
                <span class="sr-only">Drag down to close</span>
            </div>
            <slot />
        </SheetContent>
    </Sheet>

    <Dialog v-else :open="open" @update:open="onOpenChange">
        <DialogContent
            v-bind="$attrs"
            :show-close-button="false"
            role="dialog"
            aria-modal="true"
            :aria-labelledby="labelledBy"
            :data-app-sheet="labelledBy"
            :class="cn('max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm gap-0 overflow-x-hidden overflow-y-auto overscroll-contain p-0', props.class)"
            @close-auto-focus="emit('closeAutoFocus', $event)"
            @pointer-down-outside="preventDismiss"
            @interact-outside="preventDismiss"
            @escape-key-down="preventDismiss"
        >
            <DialogTitle class="sr-only">{{ title }}</DialogTitle>
            <DialogDescription class="sr-only">{{ description }}</DialogDescription>
            <Card class="rounded-none border-0 p-6 max-[360px]:p-5 shadow-none ring-0">
                <slot />
            </Card>
        </DialogContent>
    </Dialog>
</template>
