<script setup lang="ts">
import {computed, ref, useId} from 'vue';
import {PhImage as ImageIcon, PhPencilSimple as Pencil, PhTrash as Trash2} from '@phosphor-icons/vue';
import {formatWeight, formatBodyValue, measurementFromCm, weightFromKg, type MeasurementUnit, type WeightUnit} from '../bodyUnits';
import {formatDisplayDate} from '../dateFormat';
import {measurementFields, type BodyMetric} from '../progressMeasurements';
import AppSheet from './AppSheet.vue';
import CloseButton from './CloseButton.vue';
import Button from './ui/button/Button.vue';

const props = withDefaults(defineProps<{metric: BodyMetric | null; weightUnit: WeightUnit; measurementUnit: MeasurementUnit; photoCount?: number}>(), {photoCount: 0});
const emit = defineEmits<{close: []; edit: [metric: BodyMetric]; photos: [metric: BodyMetric]; delete: [metric: BodyMetric]; closeAutoFocus: [event: Event]}>();
const titleId = useId();
const measurements = computed(() => measurementFields.map(field => ({
    ...field,
    value: measurementFromCm(props.metric?.[field.key], props.measurementUnit),
})).filter(field => field.value !== null));
const nextAction = ref<{kind: 'edit' | 'photos'; metric: BodyMetric} | null>(null);

function requestAction(kind: 'edit' | 'photos') {
    if (!props.metric) return;

    nextAction.value = {kind, metric: props.metric};
    emit('close');
}

function finishClose(event: Event) {
    const action = nextAction.value;
    if (!action) {
        emit('closeAutoFocus', event);
        return;
    }

    event.preventDefault();
    nextAction.value = null;
    if (action.kind === 'edit') emit('edit', action.metric);
    else emit('photos', action.metric);
}
</script>

<template>
    <AppSheet :open="metric !== null" :labelled-by="titleId" title="Progress details" description="Review, edit, or delete this progress update." @close="emit('close')" @close-auto-focus="finishClose">
        <div v-if="metric" data-dialog-layout class="flex flex-col gap-6">
            <div class="flex items-start justify-between gap-3">
                <h2 :id="titleId" class="min-w-0 flex-1 wrap-anywhere text-xl font-semibold leading-tight">{{ formatDisplayDate(metric.date, {weekday: 'short'}) }}</h2>
                <CloseButton aria-label="Close progress details" @click="emit('close')" />
            </div>

            <p class="flex min-w-0 flex-wrap items-baseline gap-x-2 tabular-nums">
                <span class="break-all text-4xl font-medium tracking-tight">{{ weightUnit === 'st_lb' ? formatWeight(weightFromKg(metric.weight_kg, weightUnit), weightUnit) : formatBodyValue(weightFromKg(metric.weight_kg, weightUnit)) }}</span>
                <span v-if="weightUnit !== 'st_lb'" class="text-sm text-muted-foreground">{{ weightUnit }}</span>
            </p>

            <dl v-if="metric.body_fat_percent !== null || measurements.length || metric.notes" class="-mx-6 divide-y divide-border border-y border-border max-[360px]:-mx-5 [&>div]:px-6 max-[360px]:[&>div]:px-5">
                <div v-if="metric.body_fat_percent !== null" class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3">
                    <dt class="text-sm text-muted-foreground">Body fat</dt>
                    <dd class="text-right text-xl font-medium tabular-nums">{{ formatBodyValue(metric.body_fat_percent) }}<span class="ml-1 text-sm font-normal text-muted-foreground">%</span></dd>
                </div>
                <div v-for="measurement in measurements" :key="measurement.key" class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3">
                    <dt class="text-sm text-muted-foreground">{{ measurement.label }}</dt>
                    <dd class="text-right text-xl font-medium tabular-nums">{{ formatBodyValue(measurement.value) }}<span class="ml-1 text-sm font-normal text-muted-foreground">{{ measurementUnit }}</span></dd>
                </div>
                <div v-if="metric.notes" class="py-3">
                    <dt class="text-sm text-muted-foreground">Notes</dt>
                    <dd class="mt-2 wrap-anywhere whitespace-pre-line text-sm leading-relaxed">{{ metric.notes }}</dd>
                </div>
            </dl>

            <div data-dialog-actions class="flex flex-col gap-6">
                <Button v-if="photoCount" type="button" variant="surface" class="w-full" @click="requestAction('photos')"><ImageIcon weight="regular" :size="18" aria-hidden="true" />View {{ photoCount }} progress {{ photoCount === 1 ? 'photo' : 'photos' }}</Button>

                <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                    <Button type="button" variant="secondary" class="min-w-0 px-3" aria-label="Edit measurement" @click="requestAction('edit')"><Pencil weight="regular" :size="18" aria-hidden="true" />Edit</Button>
                    <Button type="button" variant="ghost" size="icon" class="rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/10" aria-label="Delete progress update" @click="emit('delete', metric)"><Trash2 weight="regular" :size="18" aria-hidden="true" /></Button>
                </div>
            </div>
        </div>
    </AppSheet>
</template>
