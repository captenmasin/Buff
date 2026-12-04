<script setup lang="ts">
import {computed, ref, watch} from 'vue';
import AppSheet from './AppSheet.vue';
import CloseButton from './CloseButton.vue';
import Button from './ui/button/Button.vue';
import Tabs from './Tabs.vue';
import ProgressPhotoComparePanel from './ProgressPhotoComparePanel.vue';
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger} from './ui/dropdown-menu';
import {PhCamera as Camera, PhDotsThreeVertical as More, PhMagnifyingGlassPlus as ZoomIn, PhMagnifyingGlassMinus as ZoomOut, PhTrash as Trash} from '@phosphor-icons/vue';
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from './ui/select';
import {formatDisplayDate} from '../dateFormat';
import {isProgressPhotoPose, progressPhotoLabels} from '../progressPhotos';

interface Photo {id: string; url: string; pose?: string | null; pending?: boolean}
interface PhotoGroup {id: string; date: string; photos: Photo[]}
const props = defineProps<{
    initialPhotoId?: string;
    allowPendingDelete?: boolean;
    metricId: string;
    date: string;
    photos: Photo[];
    groups: PhotoGroup[];
    loading: boolean;
    error: string;
}>();
const emit = defineEmits<{
    close: [];
    select: [id: string];
    retry: [];
    add: [];
    retake: [photo: Photo];
    delete: [photo: Photo];
}>();
const actionsOpen = ref(false);
const selectedId = ref(props.initialPhotoId ?? '');
const compareId = ref('');
const zoom = ref(1);
const imageFailed = ref(false);
const active = computed(() => props.photos.find(photo => photo.id === selectedId.value) ?? props.photos[0]);
const comparisonGroups = computed(() => isProgressPhotoPose(active.value?.pose)
    ? props.groups.filter(group => group.id !== props.metricId && group.photos.some(photo => photo.pose === active.value?.pose))
    : []);
const missingPoses = computed(() => ['front', 'side', 'back'].some(pose => !props.photos.some(photo => photo.pose === pose)));
function label(photo: Photo): string {
    return isProgressPhotoPose(photo.pose) ? progressPhotoLabels[photo.pose] : 'Photo';
}
watch(() => [props.metricId, active.value?.id], () => {
    actionsOpen.value = false;
    zoom.value = 1;
    imageFailed.value = false;
    if (!comparisonGroups.value.some(group => group.id === compareId.value)) compareId.value = '';
});
</script>

<template>
    <AppSheet :open="true" variant="drawer" viewport :labelled-by="compareId ? 'photo-compare-title' : 'photo-viewer-title'" :title="compareId ? 'Compare photos' : 'Progress photos'" description="View progress photos and compare the same pose across dates." class="px-5" :class="active ? 'h-[min(46rem,88dvh)]!' : 'h-auto!'" @close="emit('close')">
        <ProgressPhotoComparePanel v-if="compareId && active && isProgressPhotoPose(active.pose)" :groups="groups" :initial-group-id="metricId" :initial-compare-id="compareId" :initial-pose="active.pose" @close="emit('close')" />
        <header v-if="!compareId" class="mb-3 flex shrink-0 items-center gap-2">
            <h2 id="photo-viewer-title" class="min-w-0 flex-1 text-xl font-semibold outline-none" tabindex="-1">Progress photos</h2>
            <DropdownMenu v-if="active && !loading && !error" v-model:open="actionsOpen">
                <DropdownMenuTrigger as-child aria-label="Photo actions"><Button data-drawer-no-drag type="button" variant="ghost" size="icon" class="size-10 data-[state=open]:bg-muted"><More weight="regular" :size="20" aria-hidden="true" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent data-drawer-no-drag align="end" class="z-60 w-48">
                    <DropdownMenuItem v-if="isProgressPhotoPose(active.pose)" @select="emit('retake', active)"><Camera weight="regular" aria-hidden="true" />Replace photo</DropdownMenuItem>
                    <DropdownMenuItem v-if="!active.pending || (allowPendingDelete && active.id.startsWith('pending:'))" variant="destructive" @select="emit('delete', active)"><Trash weight="regular" aria-hidden="true" />Delete photo</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
            <CloseButton aria-label="Close photo viewer" @click="emit('close')" />
        </header>
        <div v-if="!compareId" class="flex min-h-0 flex-col gap-3 pb-(--drawer-bottom-padding)" :class="{'flex-1': active}">
            <div class="flex shrink-0 flex-wrap items-center justify-between gap-x-3">
                <Select v-if="groups.length > 1" :model-value="metricId" @update:model-value="value => emit('select', String(value))">
                    <SelectTrigger aria-label="Photo date" class="h-11 w-auto gap-2 border-0 bg-transparent px-0 text-sm shadow-none dark:bg-transparent"><SelectValue :placeholder="formatDisplayDate(date, {weekday: 'short', year: false})" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem v-for="group in groups" :key="group.id" :value="group.id">{{ formatDisplayDate(group.date, {weekday: 'short'}) }}</SelectItem>
                        <SelectItem v-if="!groups.some(group => group.id === metricId)" :value="metricId">{{ formatDisplayDate(date, {weekday: 'short'}) }}</SelectItem>
                    </SelectContent>
                </Select>
                <p v-else class="text-sm text-muted-foreground">{{ formatDisplayDate(date, {weekday: 'short', year: false}) }}</p>
                <p v-if="photos.length === 1" class="text-sm text-muted-foreground">{{ label(photos[0]) }}</p>
            </div>
            <p v-if="loading" role="status" class="py-10 text-center text-sm text-muted-foreground">Loading progress photos…</p>
            <div v-else-if="error" class="space-y-3" role="alert">
                <p class="text-sm text-destructive">{{ error }}</p>
                <Button variant="surface" @click="emit('retry')">Retry loading photos</Button>
            </div>
            <template v-else-if="active">
                <Tabs v-if="photos.length > 1" :model-value="active.id" :options="photos.map(photo => ({value: photo.id, label: label(photo)}))" label="Photo pose" @update:model-value="selectedId = $event" />
                <div class="relative grid min-h-0 flex-1 grid-cols-1 gap-2">
                    <figure class="flex min-h-0 min-w-0 flex-col gap-2">
                        <div data-drawer-no-drag class="relative min-h-0 flex-1 overflow-auto overscroll-contain" :aria-label="`${label(active)} photo, ${formatDisplayDate(date)}`" tabindex="0">
                            <div class="absolute top-0 left-0" :style="{width: `${zoom * 100}%`, height: zoom === 1 ? '100%' : 'auto'}">
                                <img :src="active.url" :alt="`${label(active)} progress on ${formatDisplayDate(date)}`" draggable="false" :class="zoom === 1 ? 'size-full object-contain' : 'h-auto w-full max-w-none'" @error="imageFailed = true">
                            </div>
                        </div>
                    </figure>
                    <Button type="button" variant="secondary" size="icon" class="absolute right-2 bottom-2 size-10" :aria-label="zoom === 1 ? 'Zoom in on photo' : 'Reset photo zoom'" :aria-pressed="zoom > 1" @click="zoom = zoom === 1 ? 2 : 1"><component :is="zoom === 1 ? ZoomIn : ZoomOut" weight="regular" :size="20" aria-hidden="true" /></Button>
                </div>
                <p v-if="imageFailed" role="alert" class="text-sm text-destructive">Could not display the photo. Check your connection and reopen it.</p>
                <p v-if="active.pending" role="status" class="text-xs text-muted-foreground">Waiting to upload</p>
            </template>
            <div v-else class="flex flex-col items-center gap-3 px-4 py-6 text-center">
                <Camera weight="regular" :size="32" class="text-muted-foreground" aria-hidden="true" />
                <p class="text-sm font-medium">No photos for this date</p>
            </div>
            <footer v-if="!loading && !error && !compareId && (missingPoses || comparisonGroups.length)" class="flex shrink-0 gap-3">
                <Button v-if="comparisonGroups.length" variant="surface" class="flex-1" @click="compareId = comparisonGroups[0].id">Compare</Button>
                <Button v-if="missingPoses" class="flex-1" @click="emit('add')">Add photos</Button>
            </footer>
        </div>
    </AppSheet>
</template>
