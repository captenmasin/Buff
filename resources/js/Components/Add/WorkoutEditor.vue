<script setup lang="ts">
import {useForm} from '@inertiajs/vue3';
import {computed, useId} from 'vue';
import {hapticImpact} from '../../haptics';
import Button from '../ui/button/Button.vue';
import Input from '../ui/input/Input.vue';
import {NativeSelect} from '../ui/native-select';
import Textarea from '../ui/textarea/Textarea.vue';
import {workoutTypes, workoutEfforts, type WorkoutEntry} from '../../workoutLogging';
import {NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput} from '../ui/number-field';

const props = defineProps<{date: string; workout?: WorkoutEntry}>();
const emit = defineEmits<{busy: [busy: boolean]; saved: []}>();
const titleId = useId();
const caloriesId = useId();
const timeId = useId();
const typeId = useId();
const durationId = useId();
const effortId = useId();
const notesId = useId();
const workoutForm = useForm({
    date: props.date,
    title: props.workout?.title ?? '',
    workout_type: props.workout?.workout_type ?? '',
    duration_seconds: props.workout?.duration_seconds ?? null as number | null,
    effort: props.workout?.effort ?? '',
    notes: props.workout?.notes ?? '',
    calories_burned: props.workout?.calories_burned ?? null as number | null,
    time: props.workout?.logged_time ?? new Date().toTimeString().slice(0, 5),
});

const durationMinutes = computed({
    get: () => workoutForm.duration_seconds == null ? '' : Number((workoutForm.duration_seconds / 60).toFixed(2)),
    set: (minutes: string | number | undefined) => {
        workoutForm.duration_seconds = minutes == null || minutes === '' ? null : Math.round(Number(minutes) * 60);
        workoutForm.clearErrors('duration_seconds');
    },
});

function addWorkout() {
    if (workoutForm.processing) return;
    hapticImpact();
    workoutForm.submit(props.workout ? 'put' : 'post', props.workout ? `/workouts/${props.workout.id}` : '/workouts', {
        replace: true,
        onStart: () => emit('busy', true),
        onSuccess: () => emit('saved'),
        onFinish: () => emit('busy', false),
    });
}
</script>

<template>
    <form class="flex flex-1 flex-col gap-3" :aria-label="workout ? 'Edit workout' : 'Add workout'" @submit.prevent="addWorkout" v-form-feedback="workoutForm">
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
            <span v-if="workoutForm.errors.title" :id="`${titleId}-error`" class="mt-1 block text-sm text-destructive" role="alert">{{ workoutForm.errors.title }}</span>
        </div>

        <div class="grid grid-cols-2 items-start gap-3 max-[360px]:grid-cols-1">
            <div class="min-w-0">
                <label :for="typeId" class="field-label">Workout type</label>
                <NativeSelect :id="typeId" v-model="workoutForm.workout_type" name="workout_type" class="mt-1 w-full [&_select]:h-12 [&_select]:rounded-xl [&_select]:bg-card [&_select]:pl-3 [&_select]:pr-9" :aria-invalid="Boolean(workoutForm.errors.workout_type)" :aria-describedby="workoutForm.errors.workout_type ? `${typeId}-error` : undefined" @update:model-value="workoutForm.clearErrors('workout_type')">
                    <option value="">Not set</option>
                    <option v-for="type in workoutTypes" :key="type.value" :value="type.value">{{ type.label }}</option>
                </NativeSelect>
                <span v-if="workoutForm.errors.workout_type" :id="`${typeId}-error`" class="mt-1 block text-sm text-destructive" role="alert">{{ workoutForm.errors.workout_type }}</span>
            </div>
            <div class="min-w-0">
                <label :for="durationId" class="field-label">Duration (min, optional)</label>
                <Input :id="durationId" v-model="durationMinutes" name="duration_seconds" type="number" inputmode="decimal" min="0.01" max="10080" step="any" class="mt-1" :aria-invalid="Boolean(workoutForm.errors.duration_seconds)" :aria-describedby="workoutForm.errors.duration_seconds ? `${durationId}-error` : undefined" />
                <span v-if="workoutForm.errors.duration_seconds" :id="`${durationId}-error`" class="mt-1 block text-sm text-destructive" role="alert">{{ workoutForm.errors.duration_seconds }}</span>
            </div>
        </div>

        <div class="grid grid-cols-2 items-start gap-3 max-[360px]:grid-cols-1">
            <div class="min-w-0">
                <label :for="caloriesId" class="field-label">Calories burnt (kcal)</label>
                <NumberField
                    v-model="workoutForm.calories_burned"
                    name="calories_burned"
                    required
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
                        <NumberFieldDecrement class="size-12" aria-label="Decrease calories burnt" />
                        <NumberFieldInput
                            :id="caloriesId"
                            placeholder="0"
                            class="h-12 bg-card px-12 text-base font-semibold"
                            :aria-invalid="Boolean(workoutForm.errors.calories_burned)"
                            :aria-describedby="workoutForm.errors.calories_burned ? `${caloriesId}-error` : undefined"
                        />
                        <NumberFieldIncrement class="size-12" aria-label="Increase calories burnt" />
                    </div>
                </NumberField>
                <span v-if="workoutForm.errors.calories_burned" :id="`${caloriesId}-error`" class="mt-1 block text-sm text-destructive" role="alert">{{ workoutForm.errors.calories_burned }}</span>
            </div>

            <div class="min-w-0">
                <label :for="timeId" class="field-label">Time</label>
                <Input
                    :id="timeId"
                    v-model="workoutForm.time"
                    name="time"
                    type="time"
                    class="mt-1 font-semibold"
                    :aria-invalid="Boolean(workoutForm.errors.time)"
                    :aria-describedby="workoutForm.errors.time ? `${timeId}-error` : undefined"
                    @update:model-value="workoutForm.clearErrors('time')"
                />
                <span v-if="workoutForm.errors.time" :id="`${timeId}-error`" class="mt-1 block text-sm text-destructive" role="alert">{{ workoutForm.errors.time }}</span>
            </div>
        </div>

        <div>
            <label :for="effortId" class="field-label">Effort</label>
            <NativeSelect :id="effortId" v-model="workoutForm.effort" name="effort" class="mt-1 w-full [&_select]:h-12 [&_select]:rounded-xl [&_select]:bg-card [&_select]:pl-3 [&_select]:pr-9" :aria-invalid="Boolean(workoutForm.errors.effort)" :aria-describedby="workoutForm.errors.effort ? `${effortId}-error` : undefined" @update:model-value="workoutForm.clearErrors('effort')">
                <option value="">Not set</option>
                <option v-for="effort in workoutEfforts" :key="effort.value" :value="effort.value">{{ effort.label }}</option>
            </NativeSelect>
            <span v-if="workoutForm.errors.effort" :id="`${effortId}-error`" class="mt-1 block text-sm text-destructive" role="alert">{{ workoutForm.errors.effort }}</span>
        </div>

        <div>
            <label :for="notesId" class="field-label">Notes (optional)</label>
            <Textarea :id="notesId" v-model="workoutForm.notes" name="notes" maxlength="2000" rows="2" class="mt-1 min-h-20" :aria-invalid="Boolean(workoutForm.errors.notes)" :aria-describedby="workoutForm.errors.notes ? `${notesId}-error` : undefined" @update:model-value="workoutForm.clearErrors('notes')" />
            <span v-if="workoutForm.errors.notes" :id="`${notesId}-error`" class="mt-1 block text-sm text-destructive" role="alert">{{ workoutForm.errors.notes }}</span>
        </div>

        <div class="mt-auto shrink-0 pt-3">
            <Button type="submit" class="w-full" :loading="workoutForm.processing" :loading-label="workout ? 'Saving workout…' : 'Adding workout…'">
                {{ workout ? 'Save workout' : 'Add workout' }}
            </Button>
        </div>
    </form>
</template>
