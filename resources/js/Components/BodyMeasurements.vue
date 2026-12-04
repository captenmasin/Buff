<script setup lang="ts">
import {computed, defineAsyncComponent, ref} from 'vue';
import {PhCaretDown as CaretDown} from '@phosphor-icons/vue';
import {formatBodyValue, measurementFromCm, type MeasurementUnit} from '../bodyUnits';
import {measurementFields, measurementSparkline, measurementTrend, type MeasurementKey, type MeasurementMetric} from '../progressMeasurements';
const ProgressTrendChart = defineAsyncComponent(() => import('./ProgressTrendChart.vue'));

const props = defineProps<{
    history: MeasurementMetric[];
    measurements: Record<MeasurementKey, {value_cm: number; delta_cm: number | null} | null>;
    unit: MeasurementUnit;
    range: string;
    xDomain: [number, number];
}>();
const expanded = ref<MeasurementKey | null>(null);
const mountedCharts = ref(new Set<MeasurementKey>());

function toggleMeasurement(key: MeasurementKey): void {
    mountedCharts.value.add(key);
    expanded.value = expanded.value === key ? null : key;
}

const rows = computed(() => measurementFields.map(field => ({
    ...field,
    value: measurementFromCm(props.measurements[field.key]?.value_cm, props.unit),
    ...measurementTrend(props.history, field.key, props.unit),
})));
const period = computed(() => props.range === 'all' ? 'all time' : `${props.range} days`);
</script>

<template>
    <section class="-mx-4 border-t border-border px-4 pt-5 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8" aria-labelledby="body-measurements-title">
        <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="body-measurements-title" class="card-title">Body measurements</h2>
            <span class="text-xs text-muted-foreground">Change over {{ period }}</span>
        </div>
        <div class="-mx-4 divide-y divide-border sm:-mx-6 lg:-mx-8">
            <div v-for="row in rows" :key="row.key" class="t-acc px-4 sm:px-6 lg:px-8" :data-open="expanded === row.key">
                <button
                    type="button"
                    class="flex min-h-20 w-full items-center gap-3 py-3 text-left"
                    :aria-expanded="expanded === row.key"
                    :aria-controls="`measurement-${row.key}`"
                    @click="toggleMeasurement(row.key)"
                >
                    <div class="min-w-0 flex-1">
                        <p class="text-sm font-medium">{{ row.label }}</p>
                        <p class="mt-1 text-xs tabular-nums text-muted-foreground">
                            <template v-if="row.change !== null">{{ row.change > 0 ? '+' : '' }}{{ row.change }} {{ unit }} · </template>
                            {{ row.points.length ? `${row.points.length} ${row.points.length === 1 ? 'reading' : 'readings'}` : 'No readings in this period' }}
                        </p>
                    </div>
                    <svg v-if="row.points.length > 1" viewBox="0 0 96 32" class="hidden h-8 w-20 min-[361px]:block shrink-0 text-brand-violet sm:w-28" aria-hidden="true">
                        <polyline :points="measurementSparkline(row.points)" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                    <p class="shrink-0 text-right text-xl font-semibold tabular-nums tracking-tight">{{ formatBodyValue(row.value) }}<span v-if="row.value !== null" class="ml-1 text-xs font-normal text-muted-foreground">{{ unit }}</span></p>
                    <CaretDown weight="regular" :size="14" class="t-acc-chevron shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
                <div :id="`measurement-${row.key}`" class="t-acc-panel" :inert="expanded !== row.key" :aria-hidden="expanded !== row.key">
                    <div class="t-acc-panel-inner">
                        <div v-if="mountedCharts.has(row.key)" class="pb-4">
                            <div v-if="row.points.length" class="min-h-56">
                                <ProgressTrendChart :data="row.points" :config="{measurement: {label: row.label, color: 'var(--chart-1)'}}" :x-domain="xDomain" :lines="['measurement']" :value-suffix="` ${unit}`" />
                            </div>
                            <p v-else class="py-4 text-sm text-muted-foreground">Choose a longer date range to see {{ row.label.toLowerCase() }} measurements.</p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </section>
</template>
