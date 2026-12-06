<script setup lang="ts">
import {Head} from '@inertiajs/vue3';
import axios from 'axios';
import {computed, onBeforeUnmount, onMounted, ref, watch} from 'vue';
import {toast} from '@yusufceng1z/ding-vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Button from '../../Components/ui/button/Button.vue';
import Progress from '../../Components/ui/progress/Progress.vue';
import Switch from '../../Components/ui/switch/Switch.vue';
import Select from '../../Components/ui/select/Select.vue';
import SelectContent from '../../Components/ui/select/SelectContent.vue';
import SelectItem from '../../Components/ui/select/SelectItem.vue';
import SelectTrigger from '../../Components/ui/select/SelectTrigger.vue';
import SelectValue from '../../Components/ui/select/SelectValue.vue';

type CatalogueManifest = {
    country: string;
    status?: string;
    version?: string;
    products?: number;
    snapshot?: {bytes: number};
    delta?: {from_version: string; bytes: number} | null;
};

const props = defineProps<{
    countries: Record<string, string>;
    browserDownloadsAvailable: boolean;
    nativeDownloads: boolean;
    automaticUpdates: boolean;
    downloadCountry: string | null;
    installedCatalogues: CatalogueManifest[];
}>();

const country = ref(props.downloadCountry ?? '');
const automaticUpdates = ref(props.automaticUpdates);
const preferenceStatus = ref<'saving' | 'saved' | 'error' | ''>('');
let savingPreference = false;
const installed = ref(props.installedCatalogues);
const manifest = ref<CatalogueManifest | null>(null);
const busy = ref<'check' | 'download' | 'remove' | null>(null);
const error = ref('');
const downloadProgress = ref({stage: 'downloading', percent: 0});
let activeDownloadId: string | null = null;
let progressTimer: ReturnType<typeof setTimeout> | null = null;
let preparationTimer: ReturnType<typeof setTimeout> | null = null;
let disposed = false;
const selectedInstalled = computed(() => installed.value.find(catalogue => catalogue.country === country.value));
const current = computed(() => Boolean(manifest.value?.version && selectedInstalled.value?.version === manifest.value.version));
const canDownload = computed(() => Boolean(manifest.value?.version && (manifest.value.products ?? 0) > 0 && !current.value));
const downloadBytes = computed(() => {
    const latest = manifest.value;
    return latest?.country === selectedInstalled.value?.country && latest?.delta?.from_version === selectedInstalled.value?.version
        ? latest?.delta?.bytes ?? 0 : latest?.snapshot?.bytes ?? 0;
});

watch(automaticUpdates, () => { void saveAutomaticUpdates(); });
async function saveAutomaticUpdates(): Promise<void> {
    if (savingPreference || !props.browserDownloadsAvailable) return;
    savingPreference = true;
    preferenceStatus.value = 'saving';
    try {
        let saved: boolean;
        do {
            saved = automaticUpdates.value;
            try {
                await axios.patch('/settings/offline-barcodes/preferences', {automatic_updates: saved});
            } catch (exception) {
                if (saved === automaticUpdates.value) throw exception;
            }
        } while (saved !== automaticUpdates.value);
        preferenceStatus.value = 'saved';
    } catch {
        preferenceStatus.value = 'error';
    } finally {
        savingPreference = false;
    }
}

function fileSize(bytes: number): string {
    return bytes < 1_000_000 ? `${(bytes / 1000).toFixed(1)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

watch(country, () => {
    stopPreparationCheck();
    manifest.value = null;
    error.value = '';
    void catalogueAction('check');
});
onMounted(() => { void catalogueAction('check'); });
onBeforeUnmount(() => {
    disposed = true;
    stopDownloadProgress();
    stopPreparationCheck();
});

function stopPreparationCheck(): void {
    if (preparationTimer !== null) clearTimeout(preparationTimer);
    preparationTimer = null;
}

function schedulePreparationCheck(): void {
    if (disposed || manifest.value?.status !== 'preparing' || error.value) return;
    preparationTimer = setTimeout(() => {
        preparationTimer = null;
        if (document.visibilityState === 'visible') void catalogueAction('check');
        else schedulePreparationCheck();
    }, 10_000);
}

function stopDownloadProgress(): void {
    activeDownloadId = null;
    if (progressTimer !== null) clearTimeout(progressTimer);
    progressTimer = null;
}

async function pollDownloadProgress(downloadId: string): Promise<void> {
    try {
        const {data} = await axios.get(`/settings/offline-barcodes/progress/${downloadId}`);
        if (activeDownloadId !== downloadId) return;
        downloadProgress.value = data;
        if (data.stage === 'finished' || data.stage === 'failed') {
            if (data.stage === 'failed') error.value = data.error;
            else {
                installed.value = data.catalogues;
                manifest.value = data.manifest;
                if (data.manifest.status !== 'preparing') toast.success('Items downloaded');
            }
            stopDownloadProgress();
            busy.value = null;
            schedulePreparationCheck();
        }
    } catch {
        // Keep polling if a progress request is interrupted.
    } finally {
        if (activeDownloadId === downloadId) progressTimer = setTimeout(() => { void pollDownloadProgress(downloadId); }, 400);
    }
}

async function catalogueAction(action: 'check' | 'download' | 'remove', removalCountry?: string): Promise<void> {
    if (!props.browserDownloadsAvailable || busy.value || (action !== 'remove' && !country.value)) return;
    stopPreparationCheck();
    busy.value = action;
    error.value = '';
    const payload: {country: string; download_id?: string} = {country: country.value};
    let backgroundDownload = false;
    if (action === 'download') {
        downloadProgress.value = {stage: 'downloading', percent: 0};
        activeDownloadId = payload.download_id = crypto.randomUUID();
        if (!props.nativeDownloads) void pollDownloadProgress(activeDownloadId);
    }
    try {
        const {data} = action === 'remove'
            ? await axios.delete('/settings/offline-barcodes/download', {data: {country: removalCountry ?? country.value}})
            : await axios.post(`/settings/offline-barcodes/${action}`, payload);
        if (disposed) return;
        if (data.pending) {
            backgroundDownload = true;
            activeDownloadId = data.download_id;
            void pollDownloadProgress(data.download_id);
            return;
        }
        installed.value = data.catalogues;
        if (action !== 'remove') manifest.value = data.manifest;
        if (action === 'remove') toast.success('Download removed');
        if (action === 'download' && data.manifest.status !== 'preparing') toast.success('Items downloaded');
    } catch (exception) {
        const data = axios.isAxiosError(exception) ? exception.response?.data : null;
        error.value = data?.errors?.catalogue?.[0] ?? data?.errors?.country?.[0] ?? 'Couldn’t update offline barcodes. Try again.';
    } finally {
        if (!backgroundDownload) {
            stopDownloadProgress();
            busy.value = null;
            schedulePreparationCheck();
        }
    }
}
</script>

<template>
    <section class="settings-editor flex flex-1 flex-col gap-6">
        <Head title="Offline barcodes"/>
        <SettingsPageHeader>Offline barcodes</SettingsPageHeader>

        <div class="flex w-full max-w-xl flex-1 flex-col gap-8">
            <div class="grid gap-6">
                <p class="text-sm leading-relaxed text-muted-foreground">Download items for the country you shop in to scan barcodes without an internet connection.</p>
                <p v-if="browserDownloadsAvailable && !nativeDownloads" class="text-sm text-muted-foreground">Browser testing saves foods on the local server, not in your browser.</p>

                <div class="grid gap-3">
                    <label for="offline-food-country" class="text-base font-medium">Country</label>
                    <Select v-model="country" :disabled="busy !== null">
                        <SelectTrigger id="offline-food-country" class="rounded-xl border-0 bg-muted/50 px-4 dark:bg-muted/50 dark:hover:bg-muted">
                            <SelectValue placeholder="Choose a country" />
                        </SelectTrigger>
                        <SelectContent class="max-h-72">
                            <SelectItem v-for="(name, code) in countries" :key="code" :value="code">{{ name }}</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
                <div v-if="browserDownloadsAvailable" class="grid gap-2">
                    <div class="flex items-center justify-between gap-4">
                        <label for="offline-food-updates" class="font-medium">Automatically download updates</label>
                        <Switch id="offline-food-updates" v-model="automaticUpdates" />
                    </div>
                    <p class="text-sm text-muted-foreground">Updates download when you open Buff and use your internet connection.</p>
                    <p v-if="preferenceStatus" class="text-sm" :class="preferenceStatus === 'error' ? 'text-destructive' : 'text-muted-foreground'" role="status">
                        {{ preferenceStatus === 'saving' ? 'Saving…' : preferenceStatus === 'saved' ? 'Saved' : 'Couldn’t save changes.' }}
                        <button v-if="preferenceStatus === 'error'" type="button" class="ml-1 underline" @click="saveAutomaticUpdates">Try again</button>
                    </p>
                </div>
                <div v-if="manifest && !current && !error" class="grid gap-2 text-sm" role="status">
                    <p v-if="manifest.status === 'preparing'" class="text-muted-foreground">Preparing this country’s download…</p>
                    <p v-else-if="manifest.products === 0" class="text-muted-foreground">No foods are available for this country yet.</p>
                    <template v-else>
                        <p>{{ (manifest.products ?? 0).toLocaleString() }} items · {{ fileSize(downloadBytes) }} download</p>
                    </template>
                </div>
                <div v-if="installed.length" class="-mx-4 divide-y divide-border/60 border-y border-border/60">
                    <div v-for="catalogue in installed" :key="catalogue.country" class="flex items-center justify-between gap-4 px-4 py-4">
                        <div class="grid min-w-0 gap-1">
                            <p class="font-medium">{{ countries[catalogue.country] ?? catalogue.country }}</p>
                            <p class="text-sm text-muted-foreground">{{ (catalogue.products ?? 0).toLocaleString() }} items saved</p>
                        </div>
                        <Button type="button" variant="destructive" size="sm" :disabled="busy !== null" :aria-label="`Remove ${countries[catalogue.country] ?? catalogue.country} download`" @click="catalogueAction('remove', catalogue.country)">Remove</Button>
                    </div>
                </div>
                <p v-if="installed.length || manifest?.version" class="text-xs text-muted-foreground">Item data: Open Food Facts · ODbL 1.0</p>
                <p v-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>
            </div>

            <div class="settings-form-actions mt-auto grid gap-3">
                <p v-if="!browserDownloadsAvailable" id="offline-food-download-help" class="text-center text-sm text-muted-foreground">Open Buff on your phone to download foods.</p>
                <div v-if="busy === 'download'" class="grid min-h-12 content-center gap-3">
                    <div class="flex items-center justify-between gap-3 text-sm">
                        <span role="status">{{ downloadProgress.stage !== 'downloading' ? 'Saving items…' : 'Downloading items…' }}</span>
                        <span v-if="downloadProgress.stage === 'downloading'" class="tabular-nums">{{ downloadProgress.percent }}%</span>
                    </div>
                    <Progress :model-value="downloadProgress.percent" :aria-label="downloadProgress.stage !== 'downloading' ? 'Saving items' : 'Downloading items'" class="h-2" indicator-class="bg-foreground motion-reduce:transition-none" />
                </div>
                <Button v-else type="button" :disabled="!browserDownloadsAvailable || !country || busy !== null" :loading="busy !== null || (manifest?.status === 'preparing' && !error)" :loading-label="busy === 'remove' ? 'Removing download…' : manifest?.status === 'preparing' ? 'Preparing download…' : 'Checking download…'" :aria-describedby="!browserDownloadsAvailable ? 'offline-food-download-help' : undefined" @click="catalogueAction(canDownload ? 'download' : 'check')">
                    {{ !browserDownloadsAvailable ? 'Download items' : canDownload ? (selectedInstalled ? 'Download update' : 'Download items') : error ? 'Try again' : selectedInstalled ? 'Check for updates' : manifest ? 'Check again' : 'Download items' }}
                </Button>
            </div>
        </div>
    </section>
</template>
