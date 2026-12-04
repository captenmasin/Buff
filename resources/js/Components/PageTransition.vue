<script setup lang="ts">
import {ref, watch} from 'vue';
import {disableLeavingPage, focusPage, pageTransitionDirection} from '../pageTransitions';

const props = defineProps<{path: string}>();
const direction = ref(1);

watch(() => props.path, (path, previousPath) => {
    direction.value = pageTransitionDirection(previousPath, path);
});
</script>

<template>
    <div class="app-route-frame" :style="{'--page-slide-direction': direction}">
        <Transition name="page-slide" @before-leave="disableLeavingPage" @after-enter="focusPage">
            <div :key="path" class="app-route-content">
                <slot />
            </div>
        </Transition>
    </div>
</template>
