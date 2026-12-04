<script setup lang="ts">
import {useForm} from '@inertiajs/vue3';
import {useId} from 'vue';
import {hapticImpact} from '../../haptics';
import Button from '../ui/button/Button.vue';
import Input from '../ui/input/Input.vue';
import {NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput} from '../ui/number-field';

const props = defineProps<{date: string}>();
const emit = defineEmits<{busy: [busy: boolean]; saved: []}>();
const titleId = useId();
const caloriesId = useId();
const timeId = useId();
const workoutForm = useForm({
    date: props.date,
    title: '',
    calories_burned: null as number | null,
    time: new Date().toTimeString().slice(0, 5),
});

function addWorkout() {
    if (workoutForm.processing) return;
    hapticImpact();
    workoutForm.post('/workouts', {
        replace: true,
        onStart: () => emit('busy', true),
        onSuccess: () => emit('saved'),
        onFinish: () => emit('busy', false),
    });
}
</script>

<template>
    <form class="flex flex-1 flex-col gap-3" aria-label="Add workout" @submit.prevent="addWorkout" v-form-feedback="workoutForm">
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

        <div class="mt-auto shrink-0 pt-3">
            <Button type="submit" class="w-full" :loading="workoutForm.processing" loading-label="Adding workout…">
                Add workout
            </Button>
        </div>
    </form>
</template>
