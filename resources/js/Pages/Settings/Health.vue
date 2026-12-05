<script setup lang="ts">
import {Head} from '@inertiajs/vue3';
import axios from 'axios';
import {computed, onBeforeUnmount, onMounted, ref} from 'vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Button from '../../Components/ui/button/Button.vue';

interface HealthConnectState {
    code?: string;
    is_android: boolean;
    available: boolean | null;
    supported: boolean;
    status?: string | null;
    last_successful_sync_at?: string | null;
    last_synced_at?: string | null;
    last_status?: string | null;
    synced_records?: number | null;
    last_error?: string | null;
    message?: string | null;
    has_permissions?: boolean | null;
    foreground_granted?: boolean | null;
    background_granted?: boolean | null;
}

interface AppleHealthState {
    code?: string;
    is_ios: boolean;
    available: boolean | null;
    supported: boolean;
    status?: string | null;
    last_successful_sync_at?: string | null;
    last_synced_at?: string | null;
    last_status?: string | null;
    synced_records?: number | null;
    last_error?: string | null;
    message?: string | null;
    has_permissions?: boolean | null;
    foreground_granted?: boolean | null;
    background_granted?: boolean | null;
}

const props = defineProps<{
    healthConnect: HealthConnectState;
    appleHealth: AppleHealthState;
}>();

const healthConnectState = ref({...props.healthConnect});
const appleHealthState = ref({...props.appleHealth});
const healthConnectLoading = ref(false);
const healthConnectDisconnecting = ref(false);
const healthConnectManaging = ref(false);
const healthConnectRefreshTimer = ref<number | null>(null);
let healthConnectDisposed = false;

const healthImport = computed(() => {
    if (appleHealthState.value.is_ios === true) {
        return {name: 'Apple Health', prefix: '/apple-health', state: appleHealthState.value};
    }

    if (healthConnectState.value.is_android === true) {
        return {name: 'Health Connect', prefix: '/health-connect', state: healthConnectState.value};
    }

    return null;
});
const canSyncHealthConnect = computed(() => ['connected', 'sync_queued'].includes(healthImport.value?.state.status ?? ''));
const canDisconnectHealthConnect = computed(() => (
    healthImport.value?.prefix === '/health-connect' && (
        healthImport.value.state.foreground_granted === true || healthImport.value.state.background_granted === true
    )
));
const healthConnectUnavailable = computed(() => !healthImport.value || healthImport.value.state.available === false || healthImport.value.state.supported === false || healthImport.value.state.code === 'NO_DEVICE');
const healthConnectError = computed(() => healthConnectUnavailable.value ? null : healthImport.value?.state.last_error || (healthImport.value?.state.status === 'error' ? healthImport.value.state.message ?? 'Could not connect. Try again.' : null));
const healthConnectBusy = computed(() => healthConnectLoading.value || healthConnectDisconnecting.value || healthConnectManaging.value);
const healthConnectAwaitingStatus = computed(() => ['permission_requested', 'sync_queued'].includes(healthImport.value?.state.status ?? ''));
const healthConnectPending = computed(() => healthConnectAwaitingStatus.value && healthConnectRefreshTimer.value !== null && !healthConnectError.value);
const lastHealthSync = computed(() => healthImport.value?.state.last_successful_sync_at);
const lastHealthSyncLabel = computed(() => lastHealthSync.value ? new Date(lastHealthSync.value).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'}) : null);
const healthConnectLabel = computed(() => {
    const state = healthImport.value?.state;

    if (healthConnectUnavailable.value) return 'Unavailable';
    if (state?.status === 'connected' || state?.status === 'sync_queued') return 'Connected';
    if (state?.status === 'background_permission_required') return 'Limited access';
    if (state?.status === 'permission_requested') return 'Awaiting permission';
    return 'Not connected';
});
const healthConnectDetail = computed(() => {
    const state = healthImport.value?.state;

    if (state?.code === 'NO_DEVICE') {
        return `Open Buff on your ${healthImport.value?.prefix === '/apple-health' ? 'iPhone' : 'Android phone'} to connect ${healthImport.value?.name}.`;
    }
    if (healthConnectUnavailable.value) {
        return `${healthImport.value?.name ?? 'Health data'} is not available on this device.`;
    }
    if (state?.status === 'background_permission_required') {
        return 'Allow background access to import workouts when Buff is closed.';
    }
    if (state?.status === 'permission_requested') return 'Choose what Buff can read in the permission prompt.';
    return null;
});
const healthConnectButtonLabel = computed(() => {
    if (healthConnectAwaitingStatus.value) return 'Check status';
    if (healthImport.value?.state.status === 'background_permission_required') return 'Allow background access';
    if (canSyncHealthConnect.value) return 'Sync now';
    return `Connect ${healthImport.value?.name ?? 'health data'}`;
});

function applyHealthImportState(data: {native?: Record<string, unknown>} & Record<string, unknown>) {
    const nextState = {code: undefined, message: null, last_error: null, ...data, ...(data.native || {})};

    if (healthImport.value?.prefix === '/apple-health') {
        appleHealthState.value = {...appleHealthState.value, ...nextState};
        return;
    }

    healthConnectState.value = {...healthConnectState.value, ...nextState};
}

async function refreshHealthConnectStatus() {
    const prefix = healthImport.value?.prefix;

    if (!prefix) {
        return;
    }

    try {
        const {data} = await axios.get(`${prefix}/status`);
        applyHealthImportState(data);
    } catch {
        applyHealthImportState({last_error: `Could not check ${healthImport.value?.name ?? 'health data'}.`});
    }
}

async function connectHealthConnect() {
    const prefix = healthImport.value?.prefix;

    if (!prefix || healthConnectBusy.value || healthConnectUnavailable.value || healthConnectPending.value) {
        return;
    }

    healthConnectLoading.value = true;

    const isSync = canSyncHealthConnect.value;

    try {
        if (healthConnectAwaitingStatus.value) {
            await refreshHealthConnectStatusAndPoll();
            return;
        }
        const endpoint = isSync ? `${prefix}/sync` : `${prefix}/connect`;
        const {data} = await axios.post(endpoint);
        applyHealthImportState(data);

        if (healthConnectStatusNeedsRefresh()) {
            scheduleHealthConnectStatusRefresh();
        }
    } catch {
        applyHealthImportState({last_error: `Could not ${isSync ? 'sync' : 'connect'} ${healthImport.value?.name ?? 'health data'}.`});
    } finally {
        healthConnectLoading.value = false;
    }
}

async function disconnectHealthConnect() {
    if (!canDisconnectHealthConnect.value || healthConnectBusy.value || healthConnectPending.value) {
        return;
    }

    healthConnectDisconnecting.value = true;

    try {
        const {data} = await axios.delete('/health-connect');
        applyHealthImportState(data);
    } catch {
        applyHealthImportState({last_error: 'Could not disconnect Health Connect.'});
    } finally {
        healthConnectDisconnecting.value = false;
    }
}

async function manageHealthConnectAccess() {
    if (healthImport.value?.prefix !== '/health-connect' || healthConnectUnavailable.value || healthConnectBusy.value || healthConnectPending.value) return;
    healthConnectManaging.value = true;

    try {
        const {data} = await axios.post('/health-connect/manage-access');
        applyHealthImportState(data);
    } catch {
        applyHealthImportState({last_error: 'Could not open Health Connect access settings.'});
    } finally {
        healthConnectManaging.value = false;
    }
}

function healthConnectStatusNeedsRefresh() {
    return healthConnectAwaitingStatus.value && !healthConnectError.value;
}

function clearHealthConnectStatusRefresh() {
    if (healthConnectRefreshTimer.value === null) {
        return;
    }

    window.clearTimeout(healthConnectRefreshTimer.value);
    healthConnectRefreshTimer.value = null;
}

function scheduleHealthConnectStatusRefresh(attemptsRemaining = 20) {
    clearHealthConnectStatusRefresh();

    if (attemptsRemaining < 1 || healthConnectDisposed) {
        return;
    }

    healthConnectRefreshTimer.value = window.setTimeout(async () => {
        await refreshHealthConnectStatus();

        if (healthConnectStatusNeedsRefresh()) {
            scheduleHealthConnectStatusRefresh(attemptsRemaining - 1);
        } else {
            clearHealthConnectStatusRefresh();
        }
    }, 1000);
}

async function refreshHealthConnectStatusAndPoll() {
    await refreshHealthConnectStatus();

    if (healthConnectStatusNeedsRefresh()) {
        scheduleHealthConnectStatusRefresh();
    }
}

function handleHealthConnectResume() {
    void refreshHealthConnectStatusAndPoll();
}

function handleVisibilityChange() {
    if (document.visibilityState === 'visible') {
        void refreshHealthConnectStatusAndPoll();
    }
}

onMounted(() => {
    void refreshHealthConnectStatusAndPoll();
    window.addEventListener('focus', handleHealthConnectResume);
    document.addEventListener('visibilitychange', handleVisibilityChange);
});

onBeforeUnmount(() => {
    healthConnectDisposed = true;
    clearHealthConnectStatusRefresh();
    window.removeEventListener('focus', handleHealthConnectResume);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
});
</script>

<template>
    <Head :title="healthImport?.name ?? 'Health'"/>

    <section class="settings-editor flex flex-1 flex-col gap-6">
        <SettingsPageHeader>{{ healthImport?.name ?? 'Health' }}</SettingsPageHeader>

        <div class="flex w-full max-w-xl flex-1 flex-col gap-8">
            <div class="grid gap-6">
                <p class="text-sm leading-relaxed text-muted-foreground">Import workouts and calories burned automatically.</p>

                <dl class="-mx-4 divide-y divide-border/60 border-y border-border/60">
                    <div class="flex items-center justify-between gap-4 px-4 py-5">
                        <dt class="text-base font-medium">Connection</dt>
                        <dd class="text-right text-sm" :class="healthConnectLabel === 'Connected' ? 'text-success' : 'text-muted-foreground'" role="status">{{ healthConnectLabel }}</dd>
                    </div>
                    <div v-if="lastHealthSync" class="flex items-center justify-between gap-4 px-4 py-5">
                        <dt class="shrink-0 text-base font-medium">Last synced</dt>
                        <dd class="text-right text-sm text-muted-foreground"><time :datetime="lastHealthSync">{{ lastHealthSyncLabel }}</time></dd>
                    </div>
                </dl>

                <p v-if="healthConnectDetail && !healthConnectError" id="health-permission-help" class="text-sm leading-relaxed text-muted-foreground">{{ healthConnectDetail }}</p>
                <p v-if="healthConnectError" id="health-error" class="text-sm leading-relaxed text-destructive" role="alert">{{ healthConnectError }}</p>

                <div v-if="healthImport?.prefix === '/health-connect' && !healthConnectUnavailable" class="grid gap-3">
                    <Button type="button" variant="surface" class="w-full" :disabled="healthConnectBusy || healthConnectPending" :loading="healthConnectManaging" loading-label="Opening settings…" @click="manageHealthConnectAccess">Manage access</Button>
                    <p v-if="!healthImport.state.has_permissions" class="text-sm leading-relaxed text-muted-foreground">If the permission prompt doesn’t open, allow access in Health Connect settings.</p>
                </div>
            </div>

            <div class="settings-form-actions mt-auto grid gap-3">
                <Button
                    type="button"
                    class="w-full"
                    :disabled="healthConnectBusy || healthConnectUnavailable"
                    :loading="healthConnectLoading || healthConnectPending"
                    :loading-label="healthImport?.state.status === 'permission_requested' ? 'Waiting for permission…' : canSyncHealthConnect ? 'Syncing workouts…' : 'Opening permissions…'"
                    :aria-describedby="healthConnectError ? 'health-error' : healthConnectDetail ? 'health-permission-help' : undefined"
                    @click="connectHealthConnect"
                >{{ healthConnectButtonLabel }}</Button>
                <Button
                    v-if="canDisconnectHealthConnect"
                    type="button"
                    variant="destructive"
                    class="w-full"
                    :disabled="healthConnectBusy || healthConnectPending"
                    :loading="healthConnectDisconnecting"
                    loading-label="Disconnecting…"
                    @click="disconnectHealthConnect"
                >Disconnect Health Connect</Button>
            </div>
        </div>
    </section>
</template>
