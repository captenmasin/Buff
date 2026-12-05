<script setup lang="ts">
import {Head, Link, useForm, usePage} from '@inertiajs/vue3';
import {computed} from 'vue';
import PasswordInput from '../../Components/PasswordInput.vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Button from '../../Components/ui/button/Button.vue';

interface BuffAccount {
    email: string;
}

const page = usePage<{
    buff: {
        account: BuffAccount | null;
    };
}>();

const passwordForm = useForm({
    current_password: '',
    password: '',
    password_confirmation: '',
});
const passwordResetUrl = computed(() => {
    const email = page.props.buff.account?.email;

    return email
        ? `/account/forgot-password?${new URLSearchParams({email}).toString()}`
        : '/account/forgot-password';
});

function updatePassword() {
    passwordForm.put('/account/password', {
        preserveScroll: true,
        onSuccess: () => passwordForm.reset(),
    });
}
</script>

<template>
    <Head title="Change password"/>

    <section class="settings-editor flex flex-1 flex-col gap-6">
        <SettingsPageHeader>Change password</SettingsPageHeader>

        <form class="flex w-full max-w-xl flex-1 flex-col gap-8" @submit.prevent="updatePassword" v-form-feedback="passwordForm">
            <div class="grid gap-6">
                <div class="grid gap-2">
                    <div class="flex items-center justify-between gap-3">
                        <label for="current-password" class="text-sm font-medium">Current password</label>
                        <Link :href="passwordResetUrl" class="shrink-0 text-sm text-link">Forgot password?</Link>
                    </div>
                    <PasswordInput
                        id="current-password"
                        v-model="passwordForm.current_password"
                        autocomplete="current-password"
                        required
                        input-class="rounded-xl border-transparent bg-muted/50 dark:bg-muted/50"
                        name="current_password"
                    />
                    <p v-if="passwordForm.errors.current_password" class="text-sm text-destructive" role="alert">{{ passwordForm.errors.current_password }}</p>
                </div>
                <div class="grid gap-6">
                    <div class="grid gap-2">
                        <label for="new-password" class="text-sm font-medium">New password</label>
                        <PasswordInput
                            id="new-password"
                            v-model="passwordForm.password"
                            autocomplete="new-password"
                            minlength="8"
                            required
                            aria-describedby="password-requirements"
                            input-class="rounded-xl border-transparent bg-muted/50 dark:bg-muted/50"
                            name="password"
                        />
                        <p id="password-requirements" class="text-xs text-muted-foreground">At least 8 characters</p>
                        <p v-if="passwordForm.errors.password" class="text-sm text-destructive" role="alert">{{ passwordForm.errors.password }}</p>
                    </div>
                    <div class="grid gap-2">
                        <label for="new-password-confirmation" class="text-sm font-medium">Repeat new password</label>
                        <PasswordInput
                            id="new-password-confirmation"
                            v-model="passwordForm.password_confirmation"
                            autocomplete="new-password"
                            minlength="8"
                            required
                            input-class="rounded-xl border-transparent bg-muted/50 dark:bg-muted/50"
                            name="password_confirmation"
                        />
                        <p v-if="passwordForm.errors.password_confirmation" class="text-sm text-destructive" role="alert">{{ passwordForm.errors.password_confirmation }}</p>
                    </div>
                </div>
            </div>
            <div data-form-actions class="settings-form-actions mt-auto grid grid-cols-2 gap-3">
                <Button type="button" variant="surface" :disabled="passwordForm.processing || !passwordForm.isDirty" @click="passwordForm.resetAndClearErrors()">Clear</Button>
                <Button type="submit" :disabled="!passwordForm.isDirty" :loading="passwordForm.processing" loading-label="Updating password…">Update password</Button>
            </div>
        </form>
    </section>
</template>
