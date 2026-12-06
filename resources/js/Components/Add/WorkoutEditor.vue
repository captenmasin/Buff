<script setup lang="ts">
import {useForm} from '@inertiajs/vue3';
import {computed, nextTick, onBeforeUnmount, ref, useId} from 'vue';
import {PhBarbell as Barbell, PhCaretDown as CaretDown} from '@phosphor-icons/vue';
import {hapticImpact} from '../../haptics';
import Button from '../ui/button/Button.vue';
import Input from '../ui/input/Input.vue';
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '../ui/select';
import Textarea from '../ui/textarea/Textarea.vue';
import {workoutTypes, workoutTypeIcons, workoutEfforts, workoutDrafts, type WorkoutDraft, type WorkoutEntry} from '../../workoutLogging';
import WorkoutEffortIcon from '../WorkoutEffortIcon.vue';
import {NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput} from '../ui/number-field';

const props = defineProps<{date: string; workout?: WorkoutEntry; drawer?: boolean}>();
const emit = defineEmits<{busy: [busy: boolean]; saved: []}>();
const titleId = useId();
const caloriesId = useId();
const timeId = useId();
const dateId = useId();
const formElement = ref<HTMLFormElement | null>(null);
const typeId = useId();
const durationId = useId();
const effortId = useId();
const notesId = useId();
const notesPanelId = useId();
const draftKey = props.workout ? `edit:${props.workout.id}` : `add:${props.date}`;
const initialData: WorkoutDraft = {
    date: props.date,
    title: props.workout?.title ?? '',
    workout_type: props.workout?.workout_type ?? '',
    duration_seconds: props.workout?.duration_seconds ?? null as number | null,
    effort: props.workout?.effort ?? '',
    notes: props.workout?.notes ?? '',
    calories_burned: props.workout?.calories_burned ?? null as number | null,
    time: props.workout?.logged_time ?? new Date().toTimeString().slice(0, 5),
};
const workoutForm = useForm(initialData);
Object.assign(workoutForm, workoutDrafts.get(draftKey));
let saved = false;
onBeforeUnmount(() => {
    const data = workoutForm.data();
    if (!saved && Object.entries(data).some(([field, value]) => value !== initialData[field])) {
        workoutDrafts.set(draftKey, data);
    } else {
        workoutDrafts.delete(draftKey);
    }
});
const importedProvider = computed(() => ({health_connect: 'Health Connect', apple_health: 'Apple Health'})[props.workout?.source_type ?? '']);

function focusFirstError(): void {
    void nextTick(() => formElement.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}

const unsetWorkoutType = '__unset__';
const workoutTypeSelection = computed({
    get: () => workoutForm.workout_type || unsetWorkoutType,
    set: (value: string) => {
        const previousLabel = workoutTypes.find(type => type.value === workoutForm.workout_type)?.label;
        const workoutType = value === unsetWorkoutType ? '' : value;
        if (!workoutForm.title.trim() || workoutForm.title === previousLabel) {
            workoutForm.title = workoutTypes.find(type => type.value === workoutType)?.label ?? '';
            workoutForm.clearErrors('title');
        }
        workoutForm.workout_type = workoutType;
        workoutForm.clearErrors('workout_type');
    },
});
const notesExpanded = ref(false);
const notesOpen = computed(() => notesExpanded.value || Boolean(workoutForm.errors.notes));
const durationMinutes = computed({
    get: () => workoutForm.duration_seconds == null ? undefined : Number((workoutForm.duration_seconds / 60).toFixed(2)),
    set: (minutes: string | number | undefined) => {
        workoutForm.duration_seconds = minutes == null || minutes === '' ? null : Math.round(Number(minutes) * 60);
        workoutForm.clearErrors('duration_seconds');
    },
});

function toggleEffort(effort: string): void {
    workoutForm.effort = workoutForm.effort === effort ? '' : effort;
    workoutForm.clearErrors('effort');
}

function addWorkout() {
    if (workoutForm.processing) return;
    hapticImpact();
    workoutForm.submit(props.workout ? 'put' : 'post', props.workout ? `/workouts/${props.workout.id}` : '/workouts', {
        replace: true,
        onStart: () => emit('busy', true),
        onSuccess: () => {
            saved = true;
            workoutDrafts.delete(draftKey);
            emit('saved');
        },
        onError: focusFirstError,
        onFinish: () => emit('busy', false),
    });
}
</script>

<template>
    <form ref="formElement" class="workout-editor flex min-h-0 flex-1 flex-col" :class="drawer ? '-mx-5 overflow-hidden' : 'gap-3'" @invalid.capture="focusFirstError" :aria-label="workout ? 'Edit workout' : 'Add workout'" @submit.prevent="addWorkout" v-form-feedback.summary="workoutForm">
        <div class="flex flex-col gap-3" :class="drawer ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4' : ''">
            <p v-if="importedProvider" class="text-sm leading-relaxed text-muted-foreground">Saving makes this a manual workout in Buff. Future {{ importedProvider }} imports won’t replace your edits.</p>
            <div class="min-w-0">
                <label :for="typeId" class="field-label">Workout type</label>
                <Select v-model="workoutTypeSelection" name="workout_type" class="mt-1">
                    <SelectTrigger :id="typeId" class="rounded-xl px-3" :aria-invalid="Boolean(workoutForm.errors.workout_type)" :aria-describedby="workoutForm.errors.workout_type ? `${typeId}-error` : undefined">
                        <SelectValue class="min-w-0 flex-1 gap-2">
                            <component :is="workoutTypeIcons[workoutForm.workout_type] ?? Barbell" :size="20" weight="regular" class="shrink-0" :class="workoutForm.workout_type ? 'text-link' : 'text-muted-foreground'" aria-hidden="true" />
                            <span class="min-w-0 truncate">{{ workoutTypes.find(type => type.value === workoutForm.workout_type)?.label ?? 'Not set' }}</span>
                        </SelectValue>
                    </SelectTrigger>
                    <SelectContent align="start" class="min-w-56">
                        <SelectItem :value="unsetWorkoutType" class="text-muted-foreground">Not set</SelectItem>
                        <SelectItem v-for="type in workoutTypes" :key="type.value" :value="type.value" :text-value="type.label" class="data-[state=checked]:bg-brand-violet/10 data-[state=checked]:text-link">
                            <span class="flex items-center gap-2.5">
                                <component :is="workoutTypeIcons[type.value]" :size="20" weight="regular" class="size-5" aria-hidden="true" />
                                {{ type.label }}
                            </span>
                        </SelectItem>
                    </SelectContent>
                </Select>
                <span v-if="workoutForm.errors.workout_type" :id="`${typeId}-error`" class="sr-only text-destructive">{{ workoutForm.errors.workout_type }}</span>
            </div>
            <div>
                <label :for="titleId" class="field-label">Workout name</label>
                <Input
                    :id="titleId"
                    v-model="workoutForm.title"
                    name="title"
                    required
                    type="text"
                    maxlength="120"
                    class="mt-1"
                    :aria-invalid="Boolean(workoutForm.errors.title)"
                    :aria-describedby="workoutForm.errors.title ? `${titleId}-error` : undefined"
                    @update:model-value="workoutForm.clearErrors('title')"
                />
                <span v-if="workoutForm.errors.title" :id="`${titleId}-error`" class="sr-only text-destructive">{{ workoutForm.errors.title }}</span>
            </div>

            <div class="grid grid-cols-2 items-start gap-3 max-[360px]:grid-cols-1">
                <div class="workout-number-field min-w-0">
                    <label :for="durationId" class="field-label">Duration (min, optional)</label>
                    <NumberField
                        v-model="durationMinutes"
                        :min="0.01"
                        :max="10080"
                        :step="1"
                        :starting-value="1"
                        :step-snapping="false"
                        :format-options="{useGrouping: false, maximumFractionDigits: 2}"
                        :focus-on-change="false"
                        disable-wheel-change
                        class="mt-1"
                    >
                        <div class="relative min-w-0">
                            <NumberFieldDecrement class="size-12" aria-label="Decrease duration" />
                            <NumberFieldInput :id="durationId" name="duration_seconds" placeholder="Optional" class="h-12 bg-card px-12 text-base font-semibold" :aria-invalid="Boolean(workoutForm.errors.duration_seconds)" :aria-describedby="workoutForm.errors.duration_seconds ? `${durationId}-error` : undefined" />
                            <NumberFieldIncrement class="size-12" aria-label="Increase duration" />
                        </div>
                    </NumberField>
                    <span v-if="workoutForm.errors.duration_seconds" :id="`${durationId}-error`" class="sr-only text-destructive">{{ workoutForm.errors.duration_seconds }}</span>
                </div>
                <div class="workout-number-field min-w-0">
                    <label :for="caloriesId" class="field-label">Calories burned (kcal)</label>
                    <NumberField
                        v-model="workoutForm.calories_burned"
                        :min="1"
                        :max="10000"
                        :step="1"
                        :format-options="{useGrouping: false, maximumFractionDigits: 0}"
                        :focus-on-change="false"
                        disable-wheel-change
                        class="mt-1"
                        @update:model-value="workoutForm.clearErrors('calories_burned')"
                    >
                        <div class="relative min-w-0">
                            <NumberFieldDecrement class="size-12" aria-label="Decrease calories burned" />
                            <NumberFieldInput
                                :id="caloriesId"
                                name="calories_burned"
                                required
                                placeholder="Required"
                                class="h-12 bg-card px-12 text-base font-semibold"
                                :aria-invalid="Boolean(workoutForm.errors.calories_burned)"
                                :aria-describedby="workoutForm.errors.calories_burned ? `${caloriesId}-error` : undefined"
                            />
                            <NumberFieldIncrement class="size-12" aria-label="Increase calories burned" />
                        </div>
                    </NumberField>
                    <span v-if="workoutForm.errors.calories_burned" :id="`${caloriesId}-error`" class="sr-only text-destructive">{{ workoutForm.errors.calories_burned }}</span>
                </div>

                <div class="min-w-0">
                    <label :for="dateId" class="field-label">Date</label>
                    <Input
                        :id="dateId"
                        v-model="workoutForm.date"
                        name="date"
                        type="date"
                        required
                        class="mt-1"
                        :aria-invalid="Boolean(workoutForm.errors.date)"
                        :aria-describedby="workoutForm.errors.date ? `${dateId}-error` : undefined"
                        @update:model-value="workoutForm.clearErrors('date')"
                    />
                    <span v-if="workoutForm.errors.date" :id="`${dateId}-error`" class="sr-only text-destructive">{{ workoutForm.errors.date }}</span>
                </div>
                <div class="min-w-0">
                    <label :for="timeId" class="field-label">Time</label>
                    <Input
                        :id="timeId"
                        v-model="workoutForm.time"
                        name="time"
                        type="time"
                        required
                        class="mt-1 font-semibold"
                        :aria-invalid="Boolean(workoutForm.errors.time)"
                        :aria-describedby="workoutForm.errors.time ? `${timeId}-error` : undefined"
                        @update:model-value="workoutForm.clearErrors('time')"
                    />
                    <span v-if="workoutForm.errors.time" :id="`${timeId}-error`" class="sr-only text-destructive">{{ workoutForm.errors.time }}</span>
                </div>
            </div>

            <fieldset :aria-describedby="workoutForm.errors.effort ? `${effortId}-error` : undefined">
                <legend class="field-label">Effort</legend>
                <div class="mt-1 grid grid-cols-3 gap-2">
                    <Button
                        v-for="effort in workoutEfforts"
                        :key="effort.value"
                        type="button"
                        name="effort"
                        :value="effort.value"
                        variant="ghost"
                        class="h-16 min-w-0 flex-col gap-1.5 rounded-xl border px-2"
                        :class="workoutForm.effort === effort.value ? 'border-brand-violet/35 bg-brand-violet/10 text-link hover:bg-brand-violet/15' : 'border-border text-muted-foreground'"
                        :aria-pressed="workoutForm.effort === effort.value"
                        @click="toggleEffort(effort.value)"
                    >
                        <WorkoutEffortIcon :effort="effort.value" />
                        {{ effort.label }}
                    </Button>
                </div>
                <span v-if="workoutForm.errors.effort" :id="`${effortId}-error`" class="sr-only text-destructive">{{ workoutForm.errors.effort }}</span>
            </fieldset>

            <div class="t-acc border-t border-border" :class="{'-mx-5 px-5': drawer}" :data-open="notesOpen">
                <button type="button" class="flex min-h-14 w-full items-center justify-between gap-3 text-left text-sm font-semibold" :aria-expanded="notesOpen" :aria-controls="notesPanelId" @click="notesExpanded = !notesExpanded">
                    <span>Notes</span>
                    <span class="flex min-w-0 items-center gap-2">
                        <span v-if="workoutForm.notes" class="max-w-40 truncate text-xs font-normal text-muted-foreground" aria-hidden="true">{{ workoutForm.notes }}</span>
                        <CaretDown weight="regular" :size="16" class="t-acc-chevron shrink-0 text-muted-foreground" aria-hidden="true" />
                    </span>
                </button>
                <div :id="notesPanelId" class="t-acc-panel" :inert="!notesOpen" :aria-hidden="!notesOpen">
                    <div class="t-acc-panel-inner">
                        <label :for="notesId" class="sr-only">Notes</label>
                        <Textarea :id="notesId" v-model="workoutForm.notes" name="notes" maxlength="2000" rows="3" class="mb-3 min-h-20" :aria-invalid="Boolean(workoutForm.errors.notes)" :aria-describedby="workoutForm.errors.notes ? `${notesId}-error` : undefined" @update:model-value="notesExpanded = true; workoutForm.clearErrors('notes')" />
                    </div>
                </div>
                <span v-if="workoutForm.errors.notes" :id="`${notesId}-error`" class="sr-only text-destructive">{{ workoutForm.errors.notes }}</span>
            </div>

        </div>
        <div class="workout-footer shrink-0 pt-3" :class="drawer ? 'border-t border-border bg-popover px-5 pb-(--drawer-bottom-padding)' : 'mt-auto'">
            <Button type="submit" class="w-full" :loading="workoutForm.processing" :loading-label="workout ? 'Saving workout…' : 'Adding workout…'">
                {{ workout ? 'Save workout' : 'Add workout' }}
            </Button>
        </div>
    </form>
</template>
