<script setup lang="ts">
import {Link, usePage} from '@inertiajs/vue3';
import {PhCaretRight as ChevronRight} from '@phosphor-icons/vue';
import {computed, type Component} from 'vue';
import {settingsInstantProps, settingsPages} from '../settingsNavigation';

const props = withDefaults(defineProps<{
    href?: string;
    method?: 'get' | 'post' | 'put' | 'patch' | 'delete';
    supporting?: string;
    detail?: string;
    destructive?: boolean;
    disclose?: boolean;
    icon?: Component;
}>(), {
    href: '',
    method: 'get',
    supporting: '',
    detail: '',
    destructive: false,
    disclose: undefined,
});

const showChevron = computed(() => props.disclose ?? (props.href !== '' && props.method === 'get'));
const page = usePage();
const isCurrent = computed(() => props.method === 'get' && props.href !== '' && new URL(page.url, 'http://localhost').pathname === props.href);
const rowClass = computed(() => [
    '-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-xl bg-transparent px-2 py-3 text-left text-sm leading-snug no-underline',
    props.destructive ? 'text-destructive' : 'text-foreground',
]);
</script>

<template>
    <Link
        v-if="href && method === 'get'"
        :href="href"
        :component="settingsPages[href]?.component"
        :page-props="(_currentProps, sharedProps) => settingsInstantProps(href, sharedProps)"
        :aria-current="isCurrent ? 'page' : undefined"
        prefetch
        :class="rowClass"
    >
        <component :is="icon" v-if="icon" :size="20" class="shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="min-w-0 flex-1">
            <span class="block font-medium"><slot /></span>
            <span v-if="supporting" class="settings-row-supporting mt-0.5 block break-words text-xs text-muted-foreground">{{ supporting }}</span>
        </span>
        <span v-if="detail" class="settings-row-detail max-w-[45%] text-right text-xs text-muted-foreground">{{ detail }}</span>
        <ChevronRight weight="regular" v-if="showChevron" class="shrink-0 text-muted-foreground" :size="18" />
    </Link>
    <Link
        v-else-if="href"
        :href="href"
        :method="method"
        as="button"
        :class="rowClass"
    >
        <component :is="icon" v-if="icon" :size="20" class="shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="min-w-0 flex-1">
            <span class="block font-medium"><slot /></span>
            <span v-if="supporting" class="mt-0.5 block break-words text-xs text-muted-foreground">{{ supporting }}</span>
        </span>
        <span v-if="detail" class="max-w-[45%] text-right text-xs text-muted-foreground">{{ detail }}</span>
        <ChevronRight weight="regular" v-if="showChevron" class="shrink-0 text-muted-foreground" :size="18" />
    </Link>
    <button
        v-else
        type="button"
        :class="rowClass"
    >
        <component :is="icon" v-if="icon" :size="20" class="shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="min-w-0 flex-1">
            <span class="block font-medium"><slot /></span>
            <span v-if="supporting" class="mt-0.5 block break-words text-xs text-muted-foreground">{{ supporting }}</span>
        </span>
        <span v-if="detail" class="max-w-[45%] text-right text-xs text-muted-foreground">{{ detail }}</span>
        <ChevronRight weight="regular" v-if="showChevron" class="shrink-0 text-muted-foreground" :size="18" />
    </button>
</template>
