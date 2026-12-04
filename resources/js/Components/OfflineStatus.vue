<script setup lang="ts">
import {PhWifiSlash as WifiOff} from '@phosphor-icons/vue';
import { onMounted, onUnmounted, ref, useId } from 'vue';
import { isNavigatorOnline, subscribeToNetworkStatus } from '../networkStatus';
import {Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger} from './ui/dialog';

const online = ref(isNavigatorOnline());
const open = ref(false);
const dialogId = useId();
let unsubscribe: (() => void) | null = null;

function setOnline(value: boolean): void {
    online.value = value;
    if (value) open.value = false;
}

function handleNativeAndroidBack(event: Event): void {
    if (!open.value || event.defaultPrevented) return;
    const dialogs = document.querySelectorAll('[data-slot="dialog-content"][data-state="open"]');
    if (dialogs.item(dialogs.length - 1)?.id !== dialogId) return;

    event.preventDefault();
    open.value = false;
}

onMounted(() => {
    setOnline(isNavigatorOnline());
    unsubscribe = subscribeToNetworkStatus(setOnline);
    window.addEventListener('buff:android-back', handleNativeAndroidBack);
});

onUnmounted(() => {
    unsubscribe?.();
    unsubscribe = null;
    window.removeEventListener('buff:android-back', handleNativeAndroidBack);
});
</script>

<template>
    <span v-if="!online" class="inline-flex">
        <Dialog v-model:open="open">
            <DialogTrigger as-child>
                <button
                    type="button"
                    aria-label="No internet connection"
                    class="grid size-11 shrink-0 place-items-center rounded-full hover:bg-current/10"
                >
                    <WifiOff weight="regular" :size="20" aria-hidden="true" />
                </button>
            </DialogTrigger>
            <DialogContent :id="dialogId">
                <DialogTitle class="pr-8">No internet connection</DialogTitle>
                <DialogDescription>
                    Changes stay on this device and will sync automatically when you're back online.
                </DialogDescription>
            </DialogContent>
        </Dialog>
    </span>
</template>
