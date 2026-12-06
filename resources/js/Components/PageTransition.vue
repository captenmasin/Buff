<script setup lang="ts">
import {ref, watch} from 'vue';
import {focusPage} from '../pageTransitions';

const props = defineProps<{path: string}>();
const content = ref<HTMLElement | null>(null);

watch(() => props.path, () => {
    if (content.value) focusPage(content.value);
}, {flush: 'post'});
</script>

<template>
    <div class="app-route-frame">
        <div ref="content" class="app-route-content">
            <slot />
        </div>
    </div>
</template>
