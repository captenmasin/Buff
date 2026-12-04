<script setup lang="ts">
import {computed, defineAsyncComponent, onMounted, onUnmounted, ref} from 'vue';
import axios from 'axios';
import {backgroundGet} from '../backgroundGet';
import {PhCamera as Camera, PhPlus as Plus} from '@phosphor-icons/vue';
import Button from './ui/button/Button.vue';
import ConfirmSheet from './ConfirmSheet.vue';
import {formatDisplayDate} from '../dateFormat';
import {photoDataUrl} from '../photoDataUrl';
import {isProgressPhotoPose, progressPhotoLabels, progressPhotoPoses, selectPoseOverlays, type ProgressPhotoPose, type SelectedProgressPhoto} from '../progressPhotos';

const ProgressPhotoViewer = defineAsyncComponent(() => import('./ProgressPhotoViewer.vue'));
const ProgressPhotoSession = defineAsyncComponent(() => import('./ProgressPhotoSession.vue'));

interface Photo {id: string; url: string; pose?: string | null; pending?: boolean}
interface PhotoGroup {id: string; date: string; photos: Photo[]}
const props = defineProps<{today: string}>();
const groups = ref<PhotoGroup[]>([]);
const loading = ref(false);
const loadError = ref('');
const viewingDate = ref<string | null>(null);
const initialPhotoId = ref('');
const sessionOpen = ref(false);
const sessionDate = ref(props.today);
const initialPose = ref<ProgressPhotoPose>('front');
const startAtPose = ref(false);
const saving = ref(false);
const saveError = ref('');
const pendingDelete = ref<Photo | null>(null);
const deleting = ref(false);
const deleteError = ref('');
let loadRequest = 0;
const latest = computed(() => groups.value[0]);
const viewingPhotos = computed(() => groups.value.find(group => group.date === viewingDate.value)?.photos ?? []);
const savedPhotos = computed(() => groups.value.find(group => group.date === sessionDate.value)?.photos ?? []);
const overlays = computed(() => selectPoseOverlays(groups.value, sessionDate.value));

async function refresh(): Promise<void> {
    const request = ++loadRequest;
    loading.value = true;
    loadError.value = '';
    try {
        const {data} = await backgroundGet<{groups: PhotoGroup[]}>('/progress/photos');
        if (request === loadRequest) groups.value = (Array.isArray(data.groups) ? data.groups : []).toSorted((a: PhotoGroup, b: PhotoGroup) => b.date.localeCompare(a.date));
    } catch {
        if (request === loadRequest) loadError.value = 'Could not load progress photos.';
    } finally {
        if (request === loadRequest) loading.value = false;
    }
}

function showDate(date: string, photoId = ''): void {
    viewingDate.value = date;
    initialPhotoId.value = photoId;
    void refresh();
}

function startSession(date = props.today, pose?: string | null): void {
    sessionDate.value = date;
    initialPose.value = isProgressPhotoPose(pose) ? pose : 'front';
    startAtPose.value = isProgressPhotoPose(pose);
    saveError.value = '';
    sessionOpen.value = true;
}

function changeDate(date: string): void {
    sessionDate.value = date;
    saveError.value = '';
}

async function savePhotos(selected: Partial<Record<ProgressPhotoPose, SelectedProgressPhoto>>): Promise<void> {
    if (saving.value) return;
    if (!sessionDate.value || sessionDate.value > props.today) {
        saveError.value = 'Choose today or an earlier date.';
        return;
    }
    const poses = progressPhotoPoses.filter(pose => selected[pose]);
    if (!poses.length) return;
    saving.value = true;
    saveError.value = '';
    try {
        const photos = await Promise.all(poses.map(pose => photoDataUrl(selected[pose]!.file)));
        await axios.post('/progress/photos', {date: sessionDate.value, poses, photos});
        sessionOpen.value = false;
        viewingDate.value = sessionDate.value;
        initialPhotoId.value = '';
        await refresh();
    } catch (error) {
        saveError.value = (axios.isAxiosError(error) ? error.response?.data?.message : null) || 'Could not save progress photos. Try again.';
    } finally {
        saving.value = false;
    }
}

function requestDelete(photo: Photo): void {
    pendingDelete.value = photo;
    deleteError.value = '';
}

async function deletePhoto(): Promise<void> {
    if (!pendingDelete.value || deleting.value) return;
    deleting.value = true;
    deleteError.value = '';
    try {
        await axios.delete(`/progress/photos/${encodeURIComponent(pendingDelete.value.id)}`);
        const deletedId = pendingDelete.value.id;
        groups.value = groups.value.map(group => ({...group, photos: group.photos.filter(photo => photo.id !== deletedId)})).filter(group => group.photos.length);
        pendingDelete.value = null;
        await refresh();
    } catch (error) {
        deleteError.value = (axios.isAxiosError(error) ? error.response?.data?.message : null) || 'Could not delete this photo. Try again.';
    } finally {
        deleting.value = false;
    }
}

onMounted(() => void refresh());
onUnmounted(() => loadRequest++);
defineExpose({showDate});
</script>

<template>
    <section aria-labelledby="mobile-photos-title" class="space-y-3 border-t border-border pt-5">
        <div class="flex items-center justify-between gap-3">
            <h2 id="mobile-photos-title" class="card-title">Progress photos</h2>
            <Button v-if="latest" type="button" variant="ghost" size="sm" aria-label="Add progress photos" @click="startSession()"><Plus weight="regular" :size="18" aria-hidden="true" />Add</Button>
        </div>
        <p v-if="loading && !latest" role="status" class="text-sm text-muted-foreground">Loading progress photos…</p>
        <div v-if="loadError" class="space-y-2">
            <p role="alert" class="text-sm text-destructive">{{ loadError }}</p>
            <Button type="button" variant="surface" @click="refresh">Retry loading photos</Button>
        </div>
        <div v-if="latest" class="space-y-2">
            <div class="grid grid-cols-3 gap-3">
                <button v-for="photo in latest.photos" :key="photo.id" type="button" class="min-w-0 space-y-2 text-left" :aria-label="`View ${isProgressPhotoPose(photo.pose) ? progressPhotoLabels[photo.pose].toLowerCase() : 'progress'} photo from ${latest.date}`" @click="showDate(latest.date, photo.id)">
                    <img :src="photo.url" :alt="isProgressPhotoPose(photo.pose) ? progressPhotoLabels[photo.pose] : 'Progress photo'" class="aspect-[3/4] w-full rounded-xl object-cover">
                    <span class="block text-sm">{{ isProgressPhotoPose(photo.pose) ? progressPhotoLabels[photo.pose] : 'Photo' }}</span>
                </button>
            </div>
            <p class="text-xs text-muted-foreground">{{ formatDisplayDate(latest.date, {weekday: 'short', year: false}) }}</p>
        </div>
        <Button v-else type="button" variant="surface" class="w-full" @click="startSession()"><Camera weight="regular" :size="20" aria-hidden="true" />Add progress photos</Button>
        <ProgressPhotoViewer v-if="viewingDate && !sessionOpen" :initial-photo-id="initialPhotoId" :metric-id="viewingDate" :date="viewingDate" :photos="viewingPhotos" :groups="groups" :loading="loading" :error="loadError" allow-pending-delete @close="viewingDate = null" @select="showDate" @retry="refresh" @add="startSession(viewingDate!)" @retake="photo => startSession(viewingDate!, photo.pose)" @delete="requestDelete" />
        <ProgressPhotoSession v-if="sessionOpen" mobile :date-editable="!startAtPose" :date="sessionDate" :today="today" :initial-pose="initialPose" :start-at-pose="startAtPose" :initial-photos="{}" :saved-photos="savedPhotos" :overlays="overlays" :saving="saving" :error="saveError" save-immediately @update-date="changeDate" @save="savePhotos" @close="sessionOpen = false" />
        <ConfirmSheet :open="Boolean(pendingDelete)" title="Delete progress photo" message="Delete this progress photo?" content-class="z-60" overlay-class="z-60" :processing="deleting" processing-label="Deleting photo…" :error="deleteError" @cancel="!deleting && (pendingDelete = null)" @confirm="deletePhoto" />
    </section>
</template>
