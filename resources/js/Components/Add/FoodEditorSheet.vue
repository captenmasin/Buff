<script setup lang="ts">
import CloseButton from '../CloseButton.vue';
import BackButton from '../BackButton.vue';
import axios from 'axios';
import {defineAsyncComponent, onUnmounted, ref} from 'vue';
import type {MealType, PreviousMeal} from '../../foodLogging';
import AppSheet from '../AppSheet.vue';
import Button from '../ui/button/Button.vue';
const MealEditor = defineAsyncComponent(() => import('./MealEditor.vue'));

const props = defineProps<{date: string; mealTypes: MealType[]; inline?: boolean}>();
const emit = defineEmits<{back: []; dismiss: []}>();
const opened = ref(false);
const busy = ref(false);
const loading = ref(false);
const loaded = ref(false);
const error = ref('');
const session = ref(0);
const context = ref<{mode: 'custom'; date: string; meal: MealType | null} | null>(null);
const previousCustomMeals = ref<PreviousMeal[]>([]);
const title = 'Custom food';
let request: AbortController | null = null;

function open(mode: 'custom', meal: MealType | null = null) {
    context.value = {mode, date: props.date, meal};
    session.value++;
    busy.value = false;
    loaded.value = false;
    previousCustomMeals.value = [];
    opened.value = true;
    void loadEditorData();
}

function close() {
    if (busy.value) return;
    finish();
}

function back() {
    if (busy.value) return;
    finish();
    emit('back');
}

function dismiss() {
    if (busy.value) return;
    finishAndDismiss();
}

function finishAndDismiss() {
    finish();
    emit('dismiss');
}

function finish() {
    opened.value = false;
    request?.abort();
}

async function loadEditorData() {
    if (!context.value) return;
    request?.abort();
    const currentRequest = new AbortController();
    request = currentRequest;
    const {mode, date} = context.value;
    loading.value = true;
    error.value = '';
    try {
        const {data} = await axios.get('/add', {
            params: {mode, date},
            headers: {Accept: 'application/json'},
            signal: currentRequest.signal,
        });
        if (currentRequest.signal.aborted) return;
        previousCustomMeals.value = data.props.previousCustomMeals ?? [];
        loaded.value = true;
    } catch {
        if (!currentRequest.signal.aborted) error.value = 'Could not load custom food. Please try again.';
    } finally {
        if (request === currentRequest) loading.value = false;
    }
}

onUnmounted(() => request?.abort());
defineExpose({open, close, opened, busy});
</script>

<template>
    <AppSheet
        :inline="inline"
        :open="opened"
        labelled-by="food-editor-title"
        :title="title"
        description="Enter food details before adding it to your day."
        variant="drawer"
        viewport
        back-navigation
        :dismissible="!busy"
        class="food-editor-drawer px-5 pt-2"
        @close="dismiss"
        @back="back"
    >
        <header class="mb-3 flex shrink-0 items-center justify-between gap-3">
            <BackButton :disabled="busy" @click="back" />
            <h2 id="food-editor-title" class="min-w-0 flex-1 text-xl font-semibold outline-none" tabindex="-1">{{ title }}</h2>
            <CloseButton :aria-label="`Close ${title.toLowerCase()}`" :disabled="busy" @click="dismiss" />
        </header>
        <div class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain pb-(--drawer-bottom-padding)">
            <p v-if="loading && !loaded" class="py-4 text-sm text-muted-foreground" role="status">Loading…</p>
            <div v-if="error" class="mb-4 space-y-2 text-sm text-destructive" role="alert">
                <p>{{ error }}</p>
                <Button type="button" variant="ghost" :disabled="loading" @click="loadEditorData">Retry</Button>
            </div>
            <MealEditor
                v-if="context && loaded"
                :key="session"
                :date="context.date"
                :meal="context.meal"
                :meal-types="mealTypes"
                :previous-custom-meals="previousCustomMeals"
                embedded
                @busy="busy = $event"
                @saved="finishAndDismiss"
            />
        </div>
    </AppSheet>
</template>
