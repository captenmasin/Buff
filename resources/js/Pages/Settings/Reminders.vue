<script setup lang="ts">
import {Head, useForm, usePage} from '@inertiajs/vue3';
import axios from 'axios';
import {computed, onBeforeUnmount, onMounted, ref} from 'vue';
import {toast} from '@yusufceng1z/ding-vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Button from '../../Components/ui/button/Button.vue';
import Input from '../../Components/ui/input/Input.vue';
import Switch from '../../Components/ui/switch/Switch.vue';
import {reminderDays, reminderOptions, reminderSettingsValid, type NotificationStatus, type ReminderId, type ReminderSettings} from '../../reminders';

const props = defineProps<{reminders: ReminderSettings; notificationStatus: NotificationStatus}>();
const form = useForm<ReminderSettings>({
    breakfast: {...props.reminders.breakfast, days: [...props.reminders.breakfast.days]},
    lunch: {...props.reminders.lunch, days: [...props.reminders.lunch.days]},
    dinner: {...props.reminders.dinner, days: [...props.reminders.dinner.days]},
    supplements: {...props.reminders.supplements, days: [...props.reminders.supplements.days]},
});
const page = usePage<{flash?: {save_status?: string}}>();
const notificationStatus = ref(props.notificationStatus.status);
const notificationBusy = ref(false);
const actionBusy = ref<ReminderId | null>(null);
const valid = computed(() => reminderSettingsValid(form.data()));
const nativeSupported = computed(() => notificationStatus.value !== 'unsupported');
const notificationMessage = computed(() => ({
    enabled: 'Notifications are on.', scheduled: 'Notifications are on.', disabled: 'Notifications are on.',
    not_determined: 'Allow notifications to receive reminders.',
    notifications_disabled: 'Notifications are off in your device settings.',
    error: 'Couldn’t check notification settings.',
}[notificationStatus.value] ?? 'Check notification settings to receive reminders.'));

function errorFor(id: ReminderId, field: string): string | undefined {
    return (form.errors as Record<string, string | undefined>)[`${id}.${field}`];
}
function toggleDay(id: ReminderId, day: number): void {
    form[id].days = form[id].days.includes(day) ? form[id].days.filter(value => value !== day) : [...form[id].days, day].sort();
    form.clearErrors(`${id}.days`);
}
function saveReminders(): void {
    if (!form.isDirty || form.processing || !valid.value) return;
    form.put('/settings/reminders', {
        preserveScroll: true,
        onSuccess: () => {
            form.defaults();
            const message = page.props.flash?.save_status ?? 'Saved';
            if (message === 'Saved') toast.success(message);
            else toast.info(message);
            void refreshStatus();
        },
    });
}
async function refreshStatus(): Promise<void> {
    if (document.visibilityState !== 'visible' || !nativeSupported.value) return;
    try {
        const {data} = await axios.get<NotificationStatus>('/settings/reminders/status');
        notificationStatus.value = data.status;
    } catch { notificationStatus.value = 'error'; }
}
async function notificationAction(action: 'test' | 'notification-settings'): Promise<void> {
    if (notificationBusy.value) return;
    notificationBusy.value = true;
    try {
        const {data} = await axios.post<NotificationStatus>(`/settings/reminders/${action}`);
        if (data.status === 'sent') toast.success('Test notification sent');
        else if (data.status === 'permission_requested') toast.info('Allow notifications when prompted.');
        else if (data.status === 'notifications_disabled') toast.info('Enable notifications in your device settings.');
        else if (data.status !== 'opened') toast.error('Couldn’t send the notification. Try again.');
        await refreshStatus();
    } catch { toast.error('Couldn’t update notification settings. Try again.'); }
    finally { notificationBusy.value = false; }
}
async function reminderAction(id: ReminderId, action: 'snooze' | 'skip'): Promise<void> {
    if (form.isDirty || actionBusy.value) return;
    actionBusy.value = id;
    try {
        const {data} = await axios.post<NotificationStatus>('/settings/reminders/action', {reminder: id, action});
        if (data.status === 'snoozed') toast.success('Snoozed for 30 minutes');
        else if (data.status === 'skipped') toast.success('Skipped for today');
        else toast.error('Couldn’t update this reminder. Try again.');
    } catch { toast.error('Couldn’t update this reminder. Try again.'); }
    finally { actionBusy.value = null; }
}
onMounted(() => document.addEventListener('visibilitychange', refreshStatus));
onBeforeUnmount(() => document.removeEventListener('visibilitychange', refreshStatus));
</script>

<template>
    <Head title="Reminders"/>
    <section class="settings-editor flex flex-1 flex-col gap-6">
        <SettingsPageHeader>Reminders</SettingsPageHeader>
        <form class="flex w-full max-w-xl flex-1 flex-col gap-8" @submit.prevent="saveReminders" v-form-feedback="form">
            <div class="grid gap-6">
                <div v-if="nativeSupported" class="grid gap-3">
                    <p class="text-sm" :class="notificationStatus === 'notifications_disabled' || notificationStatus === 'error' ? 'text-destructive' : 'text-muted-foreground'">{{ notificationMessage }}</p>
                    <div class="flex flex-wrap gap-2">
                        <Button type="button" variant="surface" size="sm" :loading="notificationBusy" loading-label="Please wait…" @click="notificationAction('test')">Send test</Button>
                        <Button v-if="notificationStatus === 'notifications_disabled'" type="button" variant="surface" size="sm" :disabled="notificationBusy" @click="notificationAction('notification-settings')">Open settings</Button>
                        <Button v-if="notificationStatus === 'error'" type="button" variant="surface" size="sm" @click="refreshStatus">Check again</Button>
                    </div>
                </div>
                <p v-if="(form.errors as Record<string, string>).reminders" class="text-sm text-destructive" role="alert">{{ (form.errors as Record<string, string>).reminders }}</p>
                <div class="-mx-4 divide-y divide-border/60 border-y border-border/60">
                    <section v-for="reminder in reminderOptions" :key="reminder.id" class="grid gap-4 px-4 py-5" :aria-labelledby="`${reminder.id}-label`">
                        <div class="flex items-center gap-3 max-[360px]:gap-2">
                            <label :id="`${reminder.id}-label`" :for="`${reminder.id}-reminder-enabled`" class="min-w-0 flex-1 text-base font-medium max-[360px]:text-sm">{{ reminder.label }}</label>
                            <Input :id="`${reminder.id}-reminder-time`" v-model="form[reminder.id].time" :name="`${reminder.id}.time`" type="time" required :disabled="form.processing" :aria-label="`${reminder.label} reminder time`" :aria-invalid="Boolean(errorFor(reminder.id, 'time')) || undefined" :aria-describedby="errorFor(reminder.id, 'time') ? `${reminder.id}-time-error` : undefined" class="h-12 w-34 shrink-0 rounded-xl border-0 bg-muted/50 px-2 text-base tabular-nums shadow-none dark:bg-muted/50" />
                            <Switch :id="`${reminder.id}-reminder-enabled`" v-model="form[reminder.id].enabled" :name="`${reminder.id}.enabled`" :disabled="form.processing" :aria-label="`Enable ${reminder.label.toLowerCase()} reminder`" class="shrink-0" />
                        </div>
                        <div v-if="reminder.id === 'supplements'" class="grid gap-2">
                            <label for="supplement-name" class="text-sm font-medium">Supplement name</label>
                            <Input id="supplement-name" v-model="form.supplements.name" name="supplements.name" maxlength="80" :required="form.supplements.enabled" :disabled="form.processing" placeholder="e.g. Creatine" class="h-12 rounded-xl border-0 bg-muted/50 px-4 dark:bg-muted/50" :aria-invalid="Boolean(errorFor('supplements', 'name')) || (form.supplements.enabled && !form.supplements.name?.trim()) || undefined" :aria-describedby="errorFor('supplements', 'name') || (form.supplements.enabled && !form.supplements.name?.trim()) ? 'supplements-name-error' : undefined" />
                            <p v-if="errorFor('supplements', 'name') || (form.supplements.enabled && !form.supplements.name?.trim())" id="supplements-name-error" class="text-sm text-destructive" role="alert">{{ errorFor('supplements', 'name') ?? 'Enter a supplement name.' }}</p>
                        </div>
                        <div class="flex gap-1" role="group" :aria-label="`${reminder.label} repeat days`">
                            <Button v-for="day in reminderDays" :key="day.value" type="button" variant="ghost" class="h-11 min-w-0 flex-1 rounded-full p-0 hover:bg-transparent" :aria-label="`${reminder.label} ${day.label}`" :aria-pressed="form[reminder.id].days.includes(day.value)" :disabled="form.processing" @click="toggleDay(reminder.id, day.value)">
                                <span class="grid size-8 place-items-center rounded-full text-sm" :class="form[reminder.id].days.includes(day.value) ? 'bg-primary font-semibold text-primary-foreground' : 'bg-muted/60 text-muted-foreground'">{{ day.short }}</span>
                            </Button>
                        </div>
                        <p v-if="!form[reminder.id].days.length || errorFor(reminder.id, 'days')" class="text-sm text-destructive" role="alert">{{ errorFor(reminder.id, 'days') ?? 'Choose at least one day.' }}</p>
                        <p v-if="errorFor(reminder.id, 'time')" :id="`${reminder.id}-time-error`" class="text-sm text-destructive" role="alert">{{ errorFor(reminder.id, 'time') }}</p>
                        <div v-if="form[reminder.id].enabled && nativeSupported && form[reminder.id].days.includes((new Date().getDay() + 6) % 7 + 1)" class="flex flex-wrap gap-2">
                            <Button type="button" variant="ghost" size="sm" class="px-0" :disabled="form.isDirty || form.processing || actionBusy !== null" @click="reminderAction(reminder.id, 'snooze')">Snooze 30 min</Button>
                            <Button type="button" variant="ghost" size="sm" :disabled="form.isDirty || form.processing || actionBusy !== null" @click="reminderAction(reminder.id, 'skip')">Skip today</Button>
                        </div>
                    </section>
                </div>
            </div>
            <div data-form-actions class="settings-form-actions mt-auto grid grid-cols-2 gap-3">
                <Button type="button" variant="surface" :disabled="form.processing || !form.isDirty" @click="form.resetAndClearErrors()">Reset</Button>
                <Button type="submit" :disabled="!form.isDirty || !valid" :loading="form.processing" loading-label="Saving changes…">Save changes</Button>
            </div>
        </form>
    </section>
</template>
