<script setup lang="ts">
import {computed} from 'vue';
import {workoutEfforts} from '../workoutLogging';

const props = defineProps<{effort: string}>();
const effortIndex = computed(() => workoutEfforts.findIndex(effort => effort.value === props.effort));
</script>

<template>
    <span class="inline-flex h-4 shrink-0 items-end gap-0.5" aria-hidden="true">
        <span v-for="(height, bar) in ['h-1.5', 'h-2.5', 'h-3.5']" :key="height" class="w-1.5 rounded-sm" :class="[height, bar <= effortIndex ? 'bg-current' : 'bg-current/15']" />
    </span>
</template>
