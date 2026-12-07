<script setup lang="ts">
import {onMounted, onUnmounted, ref} from 'vue';
import axios from 'axios';
import {subscriptionPlatform} from '../../subscriptions';
import {showRewardedMealScan, type AdAudience} from '../../ads';
import BuffPlus from '../BuffPlus.vue';
import {Link} from '@inertiajs/vue3';
import {PhArrowRight as ArrowRight} from '@phosphor-icons/vue';
import {publicAssetUrl} from '../../publicAssetUrl';
import Button from '../ui/button/Button.vue';

const props = defineProps<{
    kind: 'meal' | 'nutrition_label';
    audience: AdAudience;
}>();

const emit = defineEmits<{
    upgrade: [];
    unlocked: [creditId: string];
    busy: [busy: boolean];
}>();
const available = ref(false);
const ready = ref(false);
const busy = ref(false);
const error = ref('');
const status = ref('');
let disposed = false;
let platform: 'ios' | 'android' | 'unsupported' = 'unsupported';

onMounted(async () => {
    if (props.kind !== 'meal') return;
    platform = await subscriptionPlatform();
    if (disposed || platform === 'unsupported') return;
    try {
        const {data} = await axios.get(`/rewarded-scans?${new URLSearchParams({platform})}`);
        if (!disposed) {
            available.value = data.available === true;
            ready.value = data.verified === true;
        }
    } catch {
        // Keep the existing subscription option when the offer is unavailable.
    }
});
onUnmounted(() => { disposed = true; });

async function unlockScan() {
    if (busy.value || platform === 'unsupported') return;
    busy.value = true;
    emit('busy', true);
    error.value = '';
    status.value = 'Preparing ad…';
    try {
        let {data} = await axios.post('/rewarded-scans', {platform});
        if (!data.available || !data.id) throw new Error('A free scan is not available right now.');
        if (!data.verified) {
            if (!await showRewardedMealScan(props.audience, data.id)) {
                throw new Error('The ad was not completed. You can try again when an ad is available.');
            }
            status.value = 'Confirming your scan…';
            const creditId = data.id;
            for (let attempt = 0; attempt < 15 && !disposed; attempt++) {
                ({data} = await axios.get(`/rewarded-scans?${new URLSearchParams({platform})}`));
                if (data.verified && data.id === creditId) break;
                await new Promise(resolve => setTimeout(resolve, 2000));
            }
            if (!data.verified || data.id !== creditId) {
                throw new Error('Your scan is still being confirmed. Try again shortly; a confirmed scan won’t require another ad.');
            }
        }
        if (!disposed) emit('unlocked', data.id);
    } catch (exception) {
        if (!disposed) error.value = axios.isAxiosError(exception)
            ? exception.response?.data?.message || 'Could not confirm your scan. Check your connection and try again.'
            : exception instanceof Error ? exception.message : 'Could not unlock a scan. Try again.';
    } finally {
        busy.value = false;
        emit('busy', false);
    }
}
</script>

<template>
    <div class="flex w-full flex-1 flex-col gap-4 pt-1">
        <div class="relative rounded-3xl bg-brand-night p-4 text-brand-white">
            <img :src="publicAssetUrl('/logo-plus-green.svg')" alt="Buff Plus" class="block h-7 w-auto" />

            <svg viewBox="0 0 320 180" fill="none" class="mx-auto block h-32 w-full" role="img" :aria-label="kind === 'nutrition_label' ? 'Illustrated nutrition label in a scan frame' : 'Illustrated meal in a scan frame'">
                <g stroke="var(--brand-acid)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M64 48V32h16M240 32h16v16M256 132v16h-16M80 148H64v-16" />
                </g>
                <g v-if="kind === 'meal'">
                    <ellipse cx="160" cy="96" rx="67" ry="66" fill="white" fill-opacity=".08" />
                    <circle cx="160" cy="88" r="62" fill="#ededed" />
                    <circle cx="160" cy="88" r="50" stroke="#d5d5d5" stroke-width="2" />
                    <path d="M127 62c8-13 28-19 44-10 13 8 20 24 13 37-7 14-26 20-40 12-15-8-25-26-17-39Z" fill="var(--brand-acid)" />
                    <path d="m137 60 32 32m-23-37 30 29m-41-11 23 24" stroke="var(--brand-night)" stroke-opacity=".18" stroke-width="3" stroke-linecap="round" />
                    <path d="M166 111c-9-5-8-17 0-20-4-8 4-18 13-14 5-9 18-6 19 4 10 2 12 14 4 20 3 9-9 17-16 10-6 7-15 7-20 0Z" fill="#507b35" />
                    <path d="m184 89-2 19m0-8-8-4m9 1 8-6" stroke="var(--brand-acid)" stroke-width="2" stroke-linecap="round" />
                    <g stroke="var(--brand-night)" stroke-opacity=".25" stroke-width="3" stroke-linecap="round">
                        <path d="m134 111 3 2m9-5 3 2m-8 9 3 2m12-8 3 2m-5 9 3 2m-26-9 3 2" />
                    </g>
                    <g stroke="white" stroke-opacity=".65" stroke-width="3" stroke-linecap="round">
                        <path d="M84 65v21m-5-21v10c0 8 10 8 10 0V65m-5 21v30M235 65v51m0-51c-9 8-10 23 0 23" />
                    </g>
                </g>
                <g v-else transform="rotate(-6 160 90)">
                    <rect x="106" y="23" width="108" height="134" rx="8" fill="#ededed" />
                    <path d="M120 43h71" stroke="var(--brand-night)" stroke-width="7" />
                    <path d="M120 56h49" stroke="var(--brand-night)" stroke-opacity=".35" stroke-width="3" />
                    <path d="M120 68h80" stroke="var(--brand-night)" stroke-width="4" />
                    <rect x="116" y="76" width="88" height="21" rx="3" fill="var(--brand-acid)" />
                    <g stroke="var(--brand-night)" stroke-width="3">
                        <path d="M123 86h34m25 0h15M120 108h28m32 0h20M120 122h37m23 0h20M120 136h23m37 0h20" />
                    </g>
                </g>
            </svg>

            <div class="grid grid-cols-4 gap-2 rounded-2xl bg-brand-white p-3 text-center text-brand-night tabular-nums">
                <div><p class="text-lg leading-tight font-semibold">540</p><p class="mt-1 text-[11px] text-brand-night/60">kcal</p></div>
                <div><p class="text-lg leading-tight font-semibold">38<span class="text-xs font-normal">g</span></p><p class="mt-1 text-[11px] text-brand-night/60">Protein</p></div>
                <div><p class="text-lg leading-tight font-semibold">52<span class="text-xs font-normal">g</span></p><p class="mt-1 text-[11px] text-brand-night/60">Carbs</p></div>
                <div><p class="text-lg leading-tight font-semibold">20<span class="text-xs font-normal">g</span></p><p class="mt-1 text-[11px] text-brand-night/60">Fat</p></div>
            </div>
        </div>

        <div class="space-y-2">
            <h3 class="text-2xl leading-tight font-semibold text-balance">{{ kind === 'nutrition_label' ? 'Read nutrition labels from a photo' : 'Log meals from a photo' }}</h3>
            <p class="text-sm leading-normal text-muted-foreground"><BuffPlus :text="kind === 'nutrition_label' ? 'Buff+ reads calories, macros and serving sizes from the label. Review the values before saving.' : 'Buff+ estimates calories and macros from your meal photos. Review and edit before you log.'" /></p>
        </div>

        <div v-if="available" class="mt-auto flex flex-col gap-2">
            <Button type="button" class="w-full" :disabled="busy" @click="unlockScan">
                {{ busy ? status : ready ? 'Use your free meal scan' : 'Watch an ad for 1 meal scan' }}
            </Button>
            <p class="text-center text-xs text-muted-foreground">One free scan per day.</p>
            <p v-if="busy" role="status" class="sr-only">{{ status }}</p>
            <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
        </div>
        <Button :as="Link" href="/settings/subscription" :disabled="busy" :class="available ? 'w-full' : 'mt-auto w-full'" @start="emit('upgrade')">
            <BuffPlus text="View Buff+" /> <ArrowRight :size="18" aria-hidden="true" />
        </Button>
    </div>
</template>
