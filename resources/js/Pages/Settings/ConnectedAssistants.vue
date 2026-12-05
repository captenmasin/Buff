<script setup lang="ts">
import {Head, useForm} from '@inertiajs/vue3';
import {PhArrowUpRight as ArrowUpRight, PhCaretDown as ChevronDown, PhCopy as Copy, PhCheck as Check} from '@phosphor-icons/vue';
import {computed, ref} from 'vue';
import SettingsPageHeader from '../../Components/SettingsPageHeader.vue';
import Button from '../../Components/ui/button/Button.vue';
import Input from '../../Components/ui/input/Input.vue';

interface Connection {
    id: string;
    clientName: string;
    linkedAt: string | null;
    lastUsedAt: string | null;
    revokedAt: string | null;
    accessMode?: 'read_only' | 'read_write';
    activity?: {tool: string; outcome: string; createdAt: string}[];
}

const props = defineProps<{
    connections: Connection[];
    error: string | null;
    mcpEndpoint: string | null;
}>();

const revocationForm = useForm({connection: ''});
const revokingId = ref<string | null>(null);
const accessForm = useForm({access_mode: 'read_only', connection: ''});
const accessModes = ref<Record<string, string>>({});
const updatingAccessId = ref<string | null>(null);
const accessOptions = [{value: 'read_only', label: 'Read only'}, {value: 'read_write', label: 'Read & write'}];
const copyStatus = ref<string | null>(null);
const authorizedConnections = computed(() => props.connections.filter((connection) => !connection.revokedAt));
const revokedConnections = computed(() => props.connections.filter((connection) => connection.revokedAt));

async function copyMcpEndpoint(): Promise<void> {
    if (!props.mcpEndpoint) {
        return;
    }

    copyStatus.value = null;

    if (!navigator.clipboard) {
        copyStatus.value = 'Select the address above and copy it manually.';

        return;
    }

    try {
        await navigator.clipboard.writeText(props.mcpEndpoint);
        copyStatus.value = null;
        window.dispatchEvent(new CustomEvent('buff:toast', {detail: 'MCP address copied.'}));
    } catch {
        copyStatus.value = 'Select the address above and copy it manually.';
    }
}

async function openAssistantSetup(url: string): Promise<void> {
    try {
        const {Browser} = await import('#nativephp');

        if (await Browser.open(url) || await Browser.inApp(url)) {
            return;
        }
    } catch {
        // Fall through to the system browser.
    }

    window.open(url, '_blank', 'noopener,noreferrer');
}

function formatTimestamp(timestamp: string | null): string {
    if (!timestamp) {
        return 'Never';
    }

    const date = new Date(timestamp);

    return Number.isNaN(date.getTime())
        ? 'Unknown'
        : date.toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'});
}

function revoke(connection: Connection) {
    if (connection.revokedAt || revocationForm.processing || accessForm.processing) {
        return;
    }

    revokingId.value = connection.id;
    revocationForm.delete(`/settings/connected-assistants/${connection.id}`, {
        preserveScroll: true,
        onFinish: () => {
            revokingId.value = null;
        },
    });
}

function saveAccess(connection: Connection): void {
    const mode = accessModes.value[connection.id];
    if (!mode || mode === (connection.accessMode ?? 'read_write') || accessForm.processing || revocationForm.processing) return;
    updatingAccessId.value = connection.id;
    accessForm.access_mode = mode;
    accessForm.put(`/settings/connected-assistants/${connection.id}`, {
        preserveScroll: true,
        onSuccess: () => { delete accessModes.value[connection.id]; },
        onFinish: () => { updatingAccessId.value = null; },
    });
}

function activityOutcome(outcome: string): string {
    return ({success: 'Completed', pending_confirmation: 'Requested approval', pending_upload: 'Requested upload', rejected: 'Not allowed', error: 'Failed'} as Record<string, string>)[outcome] ?? outcome;
}
</script>

<template>
    <Head title="Connected AI assistants"/>

    <section class="settings-editor flex flex-1 flex-col gap-6">
        <SettingsPageHeader>Connected AI assistants</SettingsPageHeader>

        <div class="flex w-full max-w-xl flex-1 flex-col gap-8">
            <div class="grid gap-8">
                <p v-if="error" class="text-sm leading-relaxed text-destructive" role="alert">{{ error }}</p>
                <p v-if="revocationForm.errors.connection" class="text-sm leading-relaxed text-destructive" role="alert">{{ revocationForm.errors.connection }}</p>
                <p v-if="accessForm.errors.connection || accessForm.errors.access_mode" class="text-sm leading-relaxed text-destructive" role="alert">{{ accessForm.errors.connection || accessForm.errors.access_mode }}</p>

                <section v-if="!error && authorizedConnections.length" class="grid gap-3" aria-label="Authorized assistants">
                    <h2 class="text-base font-semibold">Connected</h2>
                    <TransitionGroup
                        tag="ul"
                        class="-mx-4 divide-y divide-border/60 border-y border-border/60"
                        enter-active-class="transition-[opacity,transform] duration-200 ease-out motion-reduce:duration-150 motion-reduce:transition-opacity"
                        enter-from-class="scale-[0.97] opacity-0 motion-reduce:scale-100"
                        enter-to-class="scale-100 opacity-100"
                        leave-active-class="transition-[opacity,transform] duration-150 ease-in-out motion-reduce:transition-opacity"
                        leave-from-class="scale-100 opacity-100"
                        leave-to-class="scale-[0.97] opacity-0 motion-reduce:scale-100"
                    >
                        <li v-for="connection in authorizedConnections" :key="connection.id" data-motion-transform class="grid gap-3 px-4 py-5">
                            <div class="flex items-start justify-between gap-3">
                                <h3 class="min-w-0 pt-2 text-base font-medium [overflow-wrap:anywhere]">{{ connection.clientName }}</h3>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    class="shrink-0 text-destructive hover:text-destructive"
                                    :aria-label="`Revoke ${connection.clientName}`"
                                    :disabled="revocationForm.processing || accessForm.processing"
                                    :loading="revokingId === connection.id"
                                    loading-label="Revoking…"
                                    @click="revoke(connection)"
                                >Revoke access</Button>
                            </div>
                            <dl class="grid gap-2 text-sm">
                                <div class="flex justify-between gap-4">
                                    <dt class="text-muted-foreground">Connected</dt>
                                    <dd class="text-right">{{ formatTimestamp(connection.linkedAt) }}</dd>
                                </div>
                                <div class="flex justify-between gap-4">
                                    <dt class="shrink-0 text-muted-foreground">Last used</dt>
                                    <dd class="text-right">{{ formatTimestamp(connection.lastUsedAt) }}</dd>
                                </div>
                            </dl>
                            <form class="grid gap-3" :aria-label="`Access for ${connection.clientName}`" @submit.prevent="saveAccess(connection)">
                                <fieldset :disabled="accessForm.processing || revocationForm.processing">
                                    <legend class="mb-2 text-sm text-muted-foreground">Access</legend>
                                    <div class="grid grid-cols-2 gap-2">
                                        <label v-for="mode in accessOptions" :key="mode.value" class="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm" :class="(accessModes[connection.id] ?? connection.accessMode ?? 'read_write') === mode.value ? 'bg-primary/15 font-medium' : 'bg-muted text-muted-foreground'">
                                            <input type="radio" :name="`access-${connection.id}`" :value="mode.value" :checked="(accessModes[connection.id] ?? connection.accessMode ?? 'read_write') === mode.value" class="sr-only" @change="accessModes[connection.id] = mode.value" />
                                            {{ mode.label }}
                                            <Check v-if="(accessModes[connection.id] ?? connection.accessMode ?? 'read_write') === mode.value" :size="16" aria-hidden="true"/>
                                        </label>
                                    </div>
                                </fieldset>
                                <div v-if="accessModes[connection.id] && accessModes[connection.id] !== (connection.accessMode ?? 'read_write')" class="grid grid-cols-2 gap-2">
                                    <Button type="button" variant="surface" :disabled="accessForm.processing" @click="delete accessModes[connection.id]">Reset</Button>
                                    <Button type="submit" :loading="updatingAccessId === connection.id" :disabled="revocationForm.processing" loading-label="Updating…">Save access</Button>
                                </div>
                            </form>
                            <details v-if="connection.activity?.length" class="group">
                                <summary class="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">Recent activity <ChevronDown :size="16" class="text-muted-foreground group-open:rotate-180" aria-hidden="true"/></summary>
                                <ol class="divide-y divide-border/60">
                                    <li v-for="(event, index) in connection.activity" :key="index" class="grid gap-1 py-3 text-sm">
                                        <span class="capitalize">{{ event.tool.replaceAll('-', ' ') }}</span>
                                        <span class="text-xs text-muted-foreground">{{ activityOutcome(event.outcome) }} · {{ formatTimestamp(event.createdAt) }}</span>
                                    </li>
                                </ol>
                            </details>
                        </li>
                    </TransitionGroup>
                </section>

                <section v-if="mcpEndpoint" class="grid gap-4" aria-labelledby="assistant-setup-heading">
                    <div class="grid gap-2">
                        <h2 id="assistant-setup-heading" class="text-base font-semibold">Connect an assistant</h2>
                        <p class="text-sm leading-relaxed text-muted-foreground">Add Buff’s MCP address in your assistant, then approve access in Buff.</p>
                    </div>
                    <div class="grid gap-2">
                        <label for="mcp-address" class="text-sm font-medium">MCP server address</label>
                        <div class="relative">
                            <Input id="mcp-address" :model-value="mcpEndpoint" readonly class="min-w-0 pr-14 font-mono text-xs" />
                            <Button type="button" variant="ghost" size="icon" class="absolute inset-y-0 right-0 rounded-xl" aria-label="Copy MCP server address" @click="copyMcpEndpoint"><Copy :size="18" aria-hidden="true"/></Button>
                        </div>
                        <p v-if="copyStatus" class="text-sm text-destructive" role="alert">{{ copyStatus }}</p>
                    </div>

                    <div class="-mx-4 divide-y divide-border/60 border-y border-border/60">
                        <details class="group px-4">
                            <summary class="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 py-4 text-base font-medium [&::-webkit-details-marker]:hidden">
                                Claude
                                <ChevronDown :size="18" class="shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true"/>
                            </summary>
                            <div class="grid gap-4 pb-5">
                                <ol class="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
                                    <li>Open Customize → Connectors and add a custom connector.</li>
                                    <li>Paste Buff’s MCP address and choose OAuth with automatic registration (DCR).</li>
                                    <li>Connect and approve access in Buff.</li>
                                </ol>
                                <Button type="button" variant="surface" class="w-full" @click="openAssistantSetup('https://claude.ai/settings/connectors')">Open Claude <ArrowUpRight :size="16" aria-hidden="true"/></Button>
                            </div>
                        </details>
                        <details class="group px-4">
                            <summary class="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 py-4 text-base font-medium [&::-webkit-details-marker]:hidden">
                                ChatGPT
                                <ChevronDown :size="18" class="shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true"/>
                            </summary>
                            <div class="grid gap-4 pb-5">
                                <ol class="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
                                    <li>Open ChatGPT in a browser. In Plugins, add a custom MCP server.</li>
                                    <li>Name it Buff, paste the MCP address and choose OAuth authentication.</li>
                                    <li>Create the connection and approve access in Buff.</li>
                                </ol>
                                <p class="text-sm leading-relaxed text-muted-foreground">Your account or workspace must allow custom MCP connections. In the older Apps settings, use Create instead.</p>
                                <Button type="button" variant="surface" class="w-full" @click="openAssistantSetup('https://chatgpt.com')">Open ChatGPT <ArrowUpRight :size="16" aria-hidden="true"/></Button>
                            </div>
                        </details>
                        <details class="group px-4">
                            <summary class="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 py-4 text-base font-medium [&::-webkit-details-marker]:hidden">
                                Gemini
                                <ChevronDown :size="18" class="shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true"/>
                            </summary>
                            <div class="grid gap-4 pb-5">
                                <ol class="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
                                    <li>Open Gemini on the web, then Settings → Connected Apps.</li>
                                    <li>Under Custom apps, add Buff’s MCP address.</li>
                                    <li>Continue and approve access in Buff.</li>
                                </ol>
                                <p class="text-sm leading-relaxed text-muted-foreground">Setup requires Gemini on a computer. Custom apps currently require a personal Google account in the US, age 18 or over, with History on.</p>
                                <Button type="button" variant="surface" class="w-full" @click="openAssistantSetup('https://gemini.google.com/app')">Open Gemini <ArrowUpRight :size="16" aria-hidden="true"/></Button>
                            </div>
                        </details>
                    </div>
                </section>

                <details v-if="!error && revokedConnections.length" class="group -mx-4 border-y border-border/60 px-4">
                    <summary class="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 py-4 [&::-webkit-details-marker]:hidden">
                        <span class="text-base font-medium">Connection history</span>
                        <span class="flex items-center gap-3 text-sm text-muted-foreground">{{ revokedConnections.length }} revoked <ChevronDown :size="18" class="shrink-0 group-open:rotate-180" aria-hidden="true"/></span>
                    </summary>
                    <ul class="divide-y divide-border/60 border-t border-border/60">
                        <li v-for="connection in revokedConnections" :key="connection.id" class="grid gap-1 py-4 text-sm">
                            <span class="font-medium [overflow-wrap:anywhere]">{{ connection.clientName }}</span>
                            <span class="text-muted-foreground">Revoked {{ formatTimestamp(connection.revokedAt) }}</span>
                        </li>
                    </ul>
                </details>
            </div>

        </div>
    </section>
</template>
