<script setup lang="ts">
import {PhCamera as Camera, PhBarcode as ScanBarcode, PhMagnifyingGlass as Search} from '@phosphor-icons/vue';
import Button from '../ui/button/Button.vue';

withDefaults(defineProps<{
    searchButton?: boolean;
    scanning?: boolean;
    tools?: boolean;
}>(), {searchButton: false, scanning: false, tools: true});

const emit = defineEmits<{
    scan: [];
    photo: [];
    search: [];
}>();
</script>

<template>
    <div :class="searchButton ? 'flex items-center gap-2' : 'grid grid-cols-2 gap-3'" role="group" aria-label="Food logging">
        <Button v-if="searchButton" type="button" variant="ghost" class="min-w-0 flex-1 justify-start gap-3 border-transparent bg-muted" @click="emit('search')">
            <Search :size="18" class="shrink-0" aria-hidden="true" />Search food and drinks
        </Button>
        <div v-else class="col-span-2 flex min-h-14 min-w-0 items-center gap-3 rounded-2xl border border-border bg-muted py-1 pr-1 pl-4">
            <Search :size="18" class="shrink-0 text-muted-foreground" aria-hidden="true" />
            <slot />
        </div>
        <Button v-if="tools" type="button" variant="ghost" :size="searchButton ? 'icon' : 'default'" :class="searchButton ? 'border-transparent bg-muted' : 'h-auto min-h-12 min-w-0 whitespace-normal bg-muted px-3'" aria-label="Log food from a photo" @click="emit('photo')">
            <Camera :size="20" aria-hidden="true" /><span v-if="!searchButton">Take a photo</span>
        </Button>
        <Button v-if="tools" type="button" variant="ghost" :size="searchButton ? 'icon' : 'default'" :class="searchButton ? 'border-transparent bg-muted' : 'h-auto min-h-12 min-w-0 whitespace-normal bg-muted px-3'" :disabled="scanning" :aria-busy="scanning || undefined" aria-label="Scan barcode" @click="emit('scan')">
            <ScanBarcode :size="20" aria-hidden="true" /><span v-if="!searchButton">Scan barcode</span>
        </Button>
    </div>
</template>
