<script setup lang="ts">
import {computed, onMounted, ref, watch} from 'vue';
import {PhMagnifyingGlassPlus as ZoomIn, PhMagnifyingGlassMinus as ZoomOut} from '@phosphor-icons/vue';
import CloseButton from './CloseButton.vue';
import ProgressPhotoComparison from './ProgressPhotoComparison.vue';
import Button from './ui/button/Button.vue';
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from './ui/select';
import {formatDisplayDate, parseLocalDate} from '../dateFormat';
import {progressPhotoLabels, progressPhotoPoses, type ProgressPhotoPose} from '../progressPhotos';

interface Photo {id: string; url: string; pose?: string | null}
interface PhotoGroup {id: string; date: string; photos: Photo[]}
const props = defineProps<{
    groups: PhotoGroup[];
    initialGroupId: string;
    initialCompareId: string;
    initialPose: ProgressPhotoPose;
}>();
const emit = defineEmits<{close: []}>();
const pose = ref(props.initialPose);
const beforeId = ref(props.initialCompareId);
const afterId = ref(props.initialGroupId);
const mode = ref<'side-by-side' | 'slider'>('slider');
const zoom = ref(1);
const imageFailed = ref(false);
const poses = computed(() => progressPhotoPoses.filter(pose => props.groups.filter(group => group.photos.some(photo => photo.pose === pose)).length >= 2));
const eligibleGroups = computed(() => props.groups.filter(group => group.photos.some(photo => photo.pose === pose.value)).toSorted((a, b) => a.date.localeCompare(b.date)));
const before = computed(() => eligibleGroups.value.find(group => group.id === beforeId.value));
const after = computed(() => eligibleGroups.value.find(group => group.id === afterId.value));
const items = computed(() => [before.value, after.value].filter((group): group is PhotoGroup => Boolean(group)).map(group => ({
    id: group.id,
    date: group.date,
    url: group.photos.find(photo => photo.pose === pose.value)!.url,
    alt: `${progressPhotoLabels[pose.value]} progress on ${formatDisplayDate(group.date)}`,
})));
const showYear = computed(() => new Set(props.groups.map(group => group.date.slice(0, 4))).size > 1);

function dateLabel(date: string): string {
    return new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'long', year: showYear.value ? 'numeric' : undefined}).format(parseLocalDate(date));
}

function orderDates(groups: PhotoGroup[]): void {
    const ordered = groups.toSorted((a, b) => a.date.localeCompare(b.date));
    beforeId.value = ordered[0]?.id ?? '';
    afterId.value = ordered[1]?.id ?? '';
}

function selectDate(slot: 'before' | 'after', id: string): void {
    const selected = eligibleGroups.value.find(group => group.id === id);
    const other = slot === 'before' ? after.value : before.value;
    if (!selected || !other || selected.id === other.id) return;
    orderDates([selected, other]);
}

watch(poses, available => {
    if (!available.includes(pose.value) && available.length) pose.value = available[0];
}, {immediate: true});
watch(eligibleGroups, groups => {
    const retained = [beforeId.value, afterId.value].map(id => groups.find(group => group.id === id)).filter((group): group is PhotoGroup => Boolean(group));
    for (const group of groups.toReversed()) {
        if (retained.length >= 2) break;
        if (!retained.some(item => item.id === group.id)) retained.push(group);
    }
    orderDates(retained);
}, {immediate: true});
watch(() => [pose.value, beforeId.value, afterId.value, mode.value, ...items.value.map(item => item.url)], () => {
    zoom.value = 1;
    imageFailed.value = false;
});
onMounted(() => document.getElementById('photo-compare-title')?.focus({preventScroll: true}));
</script>

<template>
    <div class="flex min-h-0 flex-1 flex-col gap-3 pb-(--drawer-bottom-padding)">
        <header class="flex shrink-0 items-center justify-between gap-3">
            <h2 id="photo-compare-title" class="text-xl font-semibold tracking-tight outline-none" tabindex="-1">Compare photos</h2>
            <CloseButton aria-label="Close photo comparison" @click="emit('close')" />
        </header>
        <template v-if="items.length === 2">
            <div class="flex shrink-0 gap-1" role="group" aria-label="Photo pose">
                <Button v-for="option in poses" :key="option" type="button" variant="ghost" class="h-11 flex-1 rounded-full font-medium text-muted-foreground hover:bg-transparent aria-pressed:bg-muted aria-pressed:text-foreground" :aria-pressed="pose === option" @click="pose = option">{{ progressPhotoLabels[option] }}</Button>
            </div>
            <div class="grid shrink-0 grid-cols-2 gap-3">
                <div v-for="(slot, index) in (['before', 'after'] as const)" :key="slot" class="min-w-0">
                    <span :id="`compare-${slot}-label`" class="text-xs text-muted-foreground">{{ index === 0 ? 'Before' : 'After' }}</span>
                    <Select :model-value="slot === 'before' ? beforeId : afterId" @update:model-value="value => selectDate(slot, String(value))">
                        <SelectTrigger :aria-labelledby="`compare-${slot}-label`" class="h-11 gap-2 border-0 bg-transparent px-0 text-base font-medium shadow-none dark:bg-transparent">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem v-for="group in eligibleGroups" :key="group.id" :value="group.id" :disabled="group.id === (slot === 'before' ? afterId : beforeId)">{{ dateLabel(group.date) }}</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </div>
            <ProgressPhotoComparison v-if="mode === 'slider'" :before="{...items[0], date: dateLabel(items[0].date)}" :after="{...items[1], date: dateLabel(items[1].date)}" @error="imageFailed = true" />
            <div v-else class="relative grid min-h-0 flex-1 grid-cols-2 gap-0.5 overflow-hidden rounded-xl bg-muted">
                <div v-for="item in items" :key="item.id" data-drawer-no-drag class="relative min-h-0 min-w-0 overflow-auto overscroll-contain" :aria-label="item.alt" tabindex="0">
                    <div class="absolute top-0 left-0" :style="{width: `${zoom * 100}%`, height: zoom === 1 ? '100%' : 'auto'}">
                        <img :src="item.url" :alt="item.alt" draggable="false" :class="zoom === 1 ? 'size-full object-contain object-top' : 'h-auto w-full max-w-none'" @error="imageFailed = true">
                    </div>
                </div>
                <Button type="button" variant="secondary" size="icon" class="absolute right-3 bottom-3 size-11 rounded-full" :aria-label="zoom === 1 ? 'Zoom comparison photos' : 'Reset comparison zoom'" :aria-pressed="zoom > 1" @click="zoom = zoom === 1 ? 2 : 1"><component :is="zoom === 1 ? ZoomIn : ZoomOut" weight="regular" :size="21" aria-hidden="true" /></Button>
            </div>
            <p v-if="imageFailed" role="alert" class="text-sm text-destructive">Could not display the photo. Check your connection and reopen it.</p>
            <div class="mx-auto flex w-full max-w-70 shrink-0 gap-0.5 rounded-xl bg-muted p-0.5" role="group" aria-label="Comparison view">
                <Button v-for="option in [{value: 'side-by-side', label: 'Side by side'}, {value: 'slider', label: 'Slider'}] as const" :key="option.value" type="button" variant="ghost" class="h-11 flex-1 rounded-[10px] px-3 font-medium text-muted-foreground hover:bg-transparent aria-pressed:bg-foreground aria-pressed:text-background" :aria-pressed="mode === option.value" @click="mode = option.value">{{ option.label }}</Button>
            </div>
        </template>
        <p v-else role="status" class="py-10 text-center text-sm text-muted-foreground">No matching photos to compare.</p>
    </div>
</template>
