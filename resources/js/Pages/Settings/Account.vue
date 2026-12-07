<script setup lang="ts">
import {Head, Link, useForm, usePage} from '@inertiajs/vue3';
import {computed} from 'vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Button from '../../Components/ui/button/Button.vue';
import Input from '../../Components/ui/input/Input.vue';
import Select from '../../Components/ui/select/Select.vue';
import SelectContent from '../../Components/ui/select/SelectContent.vue';
import SelectItem from '../../Components/ui/select/SelectItem.vue';
import SelectTrigger from '../../Components/ui/select/SelectTrigger.vue';
import SelectValue from '../../Components/ui/select/SelectValue.vue';

const props = defineProps<{
    timezones: string[];
}>();

interface BuffAccount {
    id: string;
    name: string;
    email: string;
    timezone: string;
    email_verified: boolean;
    marketing_emails_enabled?: boolean;
}

const page = usePage<{
    buff: {
        account: BuffAccount | null;
        has_local_account: boolean;
    };
}>();

const accountForm = useForm(() => ({
    name: page.props.buff.account?.name ?? '',
    email: page.props.buff.account?.email ?? '',
    timezone: page.props.buff.account?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC',
    marketing_emails_enabled: page.props.buff.account?.marketing_emails_enabled ?? true,
}));
const logoutForm = useForm({});
const timezoneOptions = computed(() => {
    const timezones = [...props.timezones];

    if (accountForm.timezone && !timezones.includes(accountForm.timezone)) {
        timezones.unshift(accountForm.timezone);
    }

    return timezones;
});

function saveAccount() {
    accountForm.patch('/account', {preserveScroll: true});
}
</script>

<template>
    <Head title="Edit profile"/>

    <section class="settings-editor flex flex-1 flex-col gap-6">
        <SettingsPageHeader>Edit profile</SettingsPageHeader>

        <form v-if="page.props.buff.account" class="flex w-full max-w-xl flex-1 flex-col gap-8" @submit.prevent="saveAccount" v-form-feedback="accountForm">
            <div class="grid gap-6">
                <div class="grid gap-2">
                    <label for="account-name" class="text-sm font-medium">Name</label>
                    <Input
                        id="account-name"
                        v-model="accountForm.name"
                        name="name"
                        autocomplete="name"
                        required
                        class="rounded-xl border-transparent bg-muted/50 dark:bg-muted/50"
                    />
                    <p v-if="accountForm.errors.name" class="text-sm text-destructive" role="alert">{{ accountForm.errors.name }}</p>
                </div>
                <div class="grid gap-2">
                    <label for="account-email" class="text-sm font-medium">Email</label>
                    <Input
                        id="account-email"
                        v-model="accountForm.email"
                        name="email"
                        type="email"
                        inputmode="email"
                        autocomplete="email"
                        autocapitalize="none"
                        autocorrect="off"
                        :spellcheck="false"
                        required
                        class="rounded-xl border-transparent bg-muted/50 dark:bg-muted/50"
                    />
                    <p v-if="accountForm.errors.email" class="text-sm text-destructive" role="alert">{{ accountForm.errors.email }}</p>
                </div>
                <div class="grid gap-2 border-t border-border/60 pt-6">
                    <label for="account-timezone" class="text-sm font-medium">Timezone</label>
                    <Select v-model="accountForm.timezone" name="timezone">
                        <SelectTrigger id="account-timezone" class="rounded-xl border-transparent bg-muted/50 dark:bg-muted/50">
                            <SelectValue placeholder="Select timezone" />
                        </SelectTrigger>
                        <SelectContent class="max-h-72">
                            <SelectItem v-for="timezone in timezoneOptions" :key="timezone" :value="timezone">
                                {{ timezone.replaceAll('_', ' ') }}
                            </SelectItem>
                        </SelectContent>
                    </Select>
                    <p v-if="accountForm.errors.timezone" class="text-sm text-destructive" role="alert">{{ accountForm.errors.timezone }}</p>
                </div>
                <div class="grid gap-2 border-t border-border/60 pt-6">
                    <label for="account-marketing-emails" class="flex min-h-12 cursor-pointer items-center gap-3 text-sm font-medium">
                        <input
                            id="account-marketing-emails"
                            v-model="accountForm.marketing_emails_enabled"
                            name="marketing_emails_enabled"
                            type="checkbox"
                            aria-describedby="account-marketing-emails-description"
                            :aria-invalid="!!accountForm.errors.marketing_emails_enabled"
                            :disabled="accountForm.processing"
                            class="size-5 shrink-0 accent-primary"
                        />
                        Allow marketing emails
                    </label>
                    <p id="account-marketing-emails-description" class="text-sm text-muted-foreground">Receive product news and offers from Buff by email.</p>
                    <p v-if="accountForm.errors.marketing_emails_enabled" class="text-sm text-destructive" role="alert">{{ accountForm.errors.marketing_emails_enabled }}</p>
                </div>
            </div>
            <div data-form-actions class="settings-form-actions mt-auto grid grid-cols-2 gap-3">
                <Button type="button" variant="surface" :disabled="accountForm.processing || !accountForm.isDirty" @click="accountForm.resetAndClearErrors()">Reset</Button>
                <Button type="submit" :disabled="!accountForm.isDirty" :loading="accountForm.processing" loading-label="Saving changes…">Save changes</Button>
            </div>
        </form>

        <div v-else class="flex max-w-xl flex-1 flex-col gap-4">
            <h2 class="card-title">Account sync paused</h2>
            <p class="text-sm text-muted-foreground">Your offline data remains on this device. Sign in before the next sync.</p>
            <div data-form-actions class="settings-form-actions mt-auto grid gap-3">
                <Button :as="Link" href="/account/login" class="w-full">Sign in</Button>
                <form v-if="page.props.buff.has_local_account" @submit.prevent="logoutForm.post('/account/logout')" v-form-feedback="logoutForm">
                    <Button variant="surface" class="w-full" :loading="logoutForm.processing" loading-label="Removing account…">Remove local account data</Button>
                </form>
            </div>
        </div>
    </section>
</template>
