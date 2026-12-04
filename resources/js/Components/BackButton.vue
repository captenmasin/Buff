<script setup lang="ts">
import {PhCaretLeft as ChevronLeft} from '@phosphor-icons/vue'
import Button from './ui/button/Button.vue'
</script>

<template>
    <Button type="button" variant="secondary" size="icon" class="size-10 shrink-0" aria-label="Back">
        <ChevronLeft weight="regular" :size="20" aria-hidden="true" />
    </Button>
</template>
