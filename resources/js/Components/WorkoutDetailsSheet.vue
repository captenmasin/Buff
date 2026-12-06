<script setup lang="ts">
import {computed, ref, useId} from 'vue';
import {PhPencilSimple as Pencil, PhTrash as Trash2} from '@phosphor-icons/vue';
import {workoutTypes, workoutTypeIcons, workoutEfforts, type WorkoutEntry} from '../workoutLogging';
import AppSheet from './AppSheet.vue';
import CloseButton from './CloseButton.vue';
import WorkoutEffortIcon from './WorkoutEffortIcon.vue';
import Button from './ui/button/Button.vue';

const props = defineProps<{workout: WorkoutEntry | null}>();
const emit = defineEmits<{close: []; edit: [workout: WorkoutEntry]; delete: [workout: WorkoutEntry]; closeAutoFocus: [event: Event]}>();
const titleId = useId();
const workoutType = computed(() => workoutTypes.find(type => type.value === props.workout?.workout_type));
const effort = computed(() => workoutEfforts.find(effort => effort.value === props.workout?.effort));
const workoutToEdit = ref<WorkoutEntry | null>(null);

function requestEdit() {
    workoutToEdit.value = props.workout;
    emit('close');
}

function finishClose(event: Event) {
    if (!workoutToEdit.value) {
        emit('closeAutoFocus', event);
        return;
    }

    event.preventDefault();
    const workout = workoutToEdit.value;
    workoutToEdit.value = null;
    emit('edit', workout);
}
</script>

<template>
    <AppSheet :open="workout !== null" :labelled-by="titleId" title="Workout details" description="Review, edit, or delete this workout." @close="emit('close')" @close-auto-focus="finishClose">
        <div v-if="workout" data-dialog-layout class="flex flex-col gap-6">
            <div class="flex items-start justify-between gap-3">
                <div class="min-w-0 flex-1">
                    <h2 :id="titleId" class="wrap-anywhere text-xl font-semibold leading-tight">{{ workout.title }}</h2>
                    <p v-if="workoutType || workout.logged_time" class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                        <span v-if="workoutType" class="inline-flex items-center gap-1.5">
                            <component :is="workoutTypeIcons[workoutType.value]" :size="18" weight="regular" class="shrink-0" aria-hidden="true" />
                            {{ workoutType.label }}
                        </span>
                        <span v-if="workoutType && workout.logged_time" aria-hidden="true">·</span>
                        <span v-if="workout.logged_time">{{ workout.logged_time }}</span>
                    </p>
                </div>
                <CloseButton aria-label="Close workout details" @click="emit('close')" />
            </div>

            <p class="flex min-w-0 flex-wrap items-baseline gap-x-2 tabular-nums">
                <span class="break-all text-4xl font-medium tracking-tight">{{ workout.calories_burned.toLocaleString('en-GB') }}</span>
                <span class="text-sm text-muted-foreground">kcal</span>
            </p>

            <dl v-if="workout.duration_seconds || effort || workout.notes" class="-mx-6 divide-y divide-border border-y border-border max-[360px]:-mx-5 [&>div]:px-6 max-[360px]:[&>div]:px-5">
                <div v-if="workout.duration_seconds && workout.duration_seconds > 0" class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3">
                    <dt class="text-sm text-muted-foreground">Duration</dt>
                    <dd class="text-right text-xl font-medium tabular-nums">{{ Math.max(1, Math.round(workout.duration_seconds / 60)).toLocaleString('en-GB') }}<span class="ml-1 text-sm font-normal text-muted-foreground">min</span></dd>
                </div>
                <div v-if="effort" class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3">
                    <dt class="text-sm text-muted-foreground">Effort</dt>
                    <dd class="flex items-center justify-end gap-2 text-sm font-medium">
                        <WorkoutEffortIcon :effort="effort.value" class="text-muted-foreground" />
                        {{ effort.label }}
                    </dd>
                </div>
                <div v-if="workout.notes" class="py-3">
                    <dt class="text-sm text-muted-foreground">Notes</dt>
                    <dd class="mt-2 wrap-anywhere whitespace-pre-line text-sm leading-relaxed">{{ workout.notes }}</dd>
                </div>
            </dl>

            <div data-dialog-actions class="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <Button type="button" variant="secondary" class="min-w-0 px-3" aria-label="Edit workout" @click="requestEdit"><Pencil weight="regular" :size="18" aria-hidden="true" />Edit</Button>
                <Button type="button" variant="ghost" size="icon" class="rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/10" aria-label="Delete workout" @click="emit('delete', workout)"><Trash2 weight="regular" :size="18" aria-hidden="true" /></Button>
            </div>
        </div>
    </AppSheet>
</template>
