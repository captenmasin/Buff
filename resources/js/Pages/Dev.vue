<script setup lang="ts">
import {Head} from '@inertiajs/vue3';
import {toast} from '@yusufceng1z/ding-vue';
import {ref} from 'vue';
import PageHeader from '../Components/PageHeader.vue';
import Button from '../Components/ui/button/Button.vue';
import Input from '../Components/ui/input/Input.vue';

const message = ref('Meal added.');
const description = ref('');
const statuses = ['success', 'error', 'warning', 'info', 'loading'] as const;

function showToast(status: typeof statuses[number]): void {
    toast[status](message.value.trim() || 'Test notification', {
        description: description.value.trim() || undefined,
    });
}

async function showPromise(shouldFail = false): Promise<void> {
    try {
        await toast.promise(new Promise<void>((resolve, reject) => {
            window.setTimeout(() => shouldFail ? reject(new Error('Test failure')) : resolve(), 1500);
        }), {
            loading: 'Saving test meal…',
            success: 'Test meal saved.',
            error: 'Could not save test meal.',
        });
    } catch {
        // Ding displays the simulated failure.
    }
}
</script>

<template>
    <section class="space-y-6">
        <Head title="Developer tools" />
        <PageHeader>Developer tools</PageHeader>

        <section aria-labelledby="toast-heading" class="space-y-4">
            <h2 id="toast-heading" class="text-lg font-semibold">Toasts</h2>
            <div class="grid gap-4">
                <div class="grid gap-2">
                    <label for="toast-message" class="text-sm font-medium">Message</label>
                    <Input id="toast-message" v-model="message" name="message" />
                </div>
                <div class="grid gap-2">
                    <label for="toast-description" class="text-sm font-medium">Description (optional)</label>
                    <Input id="toast-description" v-model="description" name="description" />
                </div>
            </div>
            <div class="flex flex-wrap gap-2">
                <Button v-for="status in statuses" :key="status" type="button" variant="surface" class="min-h-12 capitalize" @click="showToast(status)">
                    {{ status }}
                </Button>
            </div>
            <div class="flex flex-wrap gap-2">
                <Button type="button" variant="surface" class="min-h-12" @click="showPromise()">Loading → success</Button>
                <Button type="button" variant="surface" class="min-h-12" @click="showPromise(true)">Loading → error</Button>
                <Button type="button" variant="surface" class="min-h-12" @click="toast.info('This is a longer notification to check how text wraps above the navigation on smaller screens.', {description: 'The full message should remain readable without covering the navigation controls.'})">Long message</Button>
                <Button type="button" variant="surface" class="min-h-12" @click="toast.success('Meal removed.', {action: {label: 'Undo', onClick: () => ({type: 'success', title: 'Meal restored.'})}})">Undo action</Button>
                <Button type="button" variant="surface" class="min-h-12" @click="showToast('success'); showToast('success')">Repeated message</Button>
                <Button type="button" variant="surface" class="min-h-12" @click="toast.dismiss()">Dismiss all</Button>
            </div>
        </section>
    </section>
</template>
