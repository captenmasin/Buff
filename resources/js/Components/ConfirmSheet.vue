<script setup lang="ts">
import { onBeforeUnmount, onMounted, useId } from 'vue'
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from './ui/alert-dialog'
import Button from './ui/button/Button.vue'

const props = withDefaults(defineProps<{
    open: boolean
    title: string
    message: string
    confirmLabel?: string
    cancelLabel?: string
    processing?: boolean
    processingLabel?: string
    error?: string
    contentClass?: string
    overlayClass?: string
}>(), {
    confirmLabel: 'Delete',
    cancelLabel: 'Cancel',
    processingLabel: 'Deleting…',
    error: '',
})

const emit = defineEmits<{
    cancel: []
    confirm: []
}>()

const sheetId = useId()

function onOpenChange(open: boolean) {
    if (!open && !props.processing) {
        emit('cancel')
    }
}

function handleNativeAndroidBack(event: Event) {
    if (!props.open || event.defaultPrevented) {
        return
    }

    const openSheets = document.querySelectorAll<HTMLElement>('[data-app-sheet][data-state="open"]')

    if (openSheets.item(openSheets.length - 1)?.dataset.appSheet !== sheetId) {
        return
    }

    event.preventDefault()
    onOpenChange(false)
}

onMounted(() => window.addEventListener('buff:android-back', handleNativeAndroidBack))
onBeforeUnmount(() => window.removeEventListener('buff:android-back', handleNativeAndroidBack))
</script>

<template>
    <AlertDialog :open="open" @update:open="onOpenChange">
        <AlertDialogContent size="sm" class="gap-5 rounded-[20px] p-5" :class="contentClass" :overlay-class="overlayClass" :data-app-sheet="sheetId">
            <AlertDialogHeader class="min-w-0 place-items-start gap-2 text-left">
                <AlertDialogTitle id="confirm-sheet-title" class="text-lg">{{ title }}</AlertDialogTitle>
                <AlertDialogDescription class="text-pretty leading-relaxed [overflow-wrap:anywhere]">{{ message }}</AlertDialogDescription>
            </AlertDialogHeader>
            <p v-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>
            <AlertDialogFooter class="pt-0">
                <AlertDialogCancel data-dialog-cancel variant="ghost" size="sm" :disabled="processing" @click="emit('cancel')">{{ cancelLabel }}</AlertDialogCancel>
                <Button
                    type="button"
                    variant="destructive-solid"
                    size="sm"
                    class="min-w-0 disabled:opacity-100 [&[aria-busy=true]>span]:sr-only"
                    :loading="processing"
                    :loading-label="processingLabel"
                    @click="emit('confirm')"
                >
                    {{ confirmLabel }}
                </Button>
            </AlertDialogFooter>
        </AlertDialogContent>
    </AlertDialog>
</template>
