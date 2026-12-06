<script setup lang="ts">
import CloseButton from '../CloseButton.vue';
import { router } from '@inertiajs/vue3';
import axios from 'axios';
import { computed, ref, watch } from 'vue';
import {PhRepeat as Repeat2, PhX as X} from '@phosphor-icons/vue';
import { currentMealType, foodPortionLabel, portionNutrition, type MealType, type RecentFood, type RecentMeal } from '../../quickLog';
import { responseErrorMessage } from '../../foodRequests';
import { formatDisplayDate } from '../../dateFormat';
import { hapticImpact } from '../../haptics';
import AppSheet from '../AppSheet.vue';
import MealTypePicker from './MealTypePicker.vue';
import MacroSummary from './MacroSummary.vue';
import Button from '../ui/button/Button.vue';
import Input from '../ui/input/Input.vue';

const props = withDefaults(defineProps<{
    date: string;
    meals: RecentMeal[];
    meal?: MealType | null;
}>(), { meal: null });

const selectedMealType = ref<MealType>(props.meal ?? currentMealType());
watch(() => props.meal, (meal) => {
    if (meal) selectedMealType.value = meal;
});
const mealTypes: MealType[] = ['breakfast', 'lunch', 'dinner', 'snacks'];
const busy = ref(false);
const error = ref('');
const result = ref<{ entries: RecentFood[]; undo_token: string; message: string } | null>(null);
const notice = ref('');
const editor = ref<{ food: RecentFood; editing: boolean } | null>(null);
const quantity = ref<number | string>(0);
const editorError = ref('');
const reviewingMeal = ref<RecentMeal | null>(null);
const nutrition = computed(() => editor.value ? portionNutrition(editor.value.food, Number(quantity.value)) : null);

function refresh(): Promise<void> {
    return new Promise(resolve => router.reload({
        only: ['summary', 'week', 'trackedDates', 'previousFoodEntries', 'recentMeals'],
        onFinish: () => resolve(),
    }));
}

async function add(foods: RecentFood[], message: string, portion?: number): Promise<void> {
    if (busy.value) return;
    busy.value = true;
    error.value = '';
    editorError.value = '';
    try {
        const { data } = await axios.post('/meals/quick-log', {
            date: props.date,
            meal_ids: foods.map(food => food.id),
            meal_type: selectedMealType.value,
            ...(portion !== undefined ? {portion_quantity: portion} : {}),
        });
        result.value = {...data, message};
        notice.value = '';
        editor.value = null;
        reviewingMeal.value = null;
        hapticImpact();
        await refresh();
    } catch (failure) {
        const message = responseErrorMessage(failure, 'portion_quantity', 'Could not add this food. Please try again.');
        if (editor.value) editorError.value = message;
        else error.value = message;
    } finally {
        busy.value = false;
    }
}

function reviewMeal(meal: RecentMeal): void {
    selectedMealType.value = props.meal ?? meal.meal_type;
    reviewingMeal.value = meal;
    error.value = '';
}

async function repeat(): Promise<void> {
    if (!reviewingMeal.value) return;
    const meal = reviewingMeal.value;
    await add(meal.entries, `${meal.name} added · ${meal.entries.length} food${meal.entries.length === 1 ? '' : 's'}`);
}

async function undo(): Promise<void> {
    if (!result.value || busy.value) return;
    busy.value = true;
    error.value = '';
    try {
        await axios.delete(`/meals/quick-log/${result.value.undo_token}`);
        result.value = null;
        notice.value = 'Addition undone.';
        await refresh();
    } catch (failure) {
        error.value = responseErrorMessage(failure, 'undo', 'Could not undo this addition. Please try again.');
    } finally {
        busy.value = false;
    }
}

function openPortion(food: RecentFood, editing = false): void {
    editor.value = {food, editing};
    selectedMealType.value = editing ? food.meal_type ?? currentMealType() : props.meal ?? currentMealType();
    quantity.value = food.portion_quantity ?? 1;
    editorError.value = '';
}

async function savePortion(): Promise<void> {
    if (!editor.value || busy.value) return;
    const { food, editing } = editor.value;
    const amount = food.portion_quantity !== null ? Number(quantity.value) : undefined;
    if (amount !== undefined && (!Number.isFinite(amount) || amount < 0.1 || amount > 10000)) {
        editorError.value = 'Enter a portion between 0.1 and 10,000.';
        return;
    }
    if (!editing) {
        await add([food], `${food.name} added`, amount);
        return;
    }
    busy.value = true;
    editorError.value = '';
    try {
        const {data} = await axios.put(`/meals/${food.id}`, {
            date: props.date,
            meal_type: selectedMealType.value,
            name: food.name,
            ...(amount !== undefined ? {
                edit_mode: 'portion',
                portion_quantity: amount,
                portion_unit: food.portion_unit,
            } : {
                edit_mode: 'macros',
                protein_g: food.protein_g,
                carbs_g: food.carbs_g,
                fat_g: food.fat_g,
            }),
        });
        if (result.value) {
            result.value.entries = [data.entry];
            result.value.message = 'Food updated.';
        }
        editor.value = null;
        await refresh();
    } catch (failure) {
        editorError.value = responseErrorMessage(failure, 'portion_quantity', 'Could not update this portion. Please try again.');
    } finally {
        busy.value = false;
    }
}

defineExpose({ addFood: (food: RecentFood) => openPortion(food) });
</script>

<template>
    <section class="space-y-1">
        <h2 class="flex min-h-11 items-center text-sm font-semibold">Previous meals</h2>

        <section>
            <div v-if="meals.length" class="divide-y divide-border">
                <div v-for="meal in meals" :key="meal.id" class="flex min-h-19 items-center gap-3">
                    <Button variant="ghost" class="h-auto min-h-11 min-w-0 flex-1 justify-start whitespace-normal px-0 py-3 text-left hover:bg-transparent" :disabled="busy" :aria-label="`View ${meal.name} from ${meal.date}`" @click="reviewMeal(meal)">
                        <span class="min-w-0">
                            <span class="block font-medium">{{ meal.name }} <span class="text-xs font-normal text-muted-foreground">· {{ formatDisplayDate(meal.date, {weekday: 'short', year: false}) }}</span></span>
                            <span class="mt-1 block break-words text-xs text-muted-foreground">{{ meal.entries.map(food => food.name).join(' + ') }} · {{ meal.calories }} kcal</span>
                        </span>
                    </Button>
                    <Button type="button" variant="outline" size="icon" class="size-11 shrink-0" :disabled="busy" :aria-label="`Repeat ${meal.name} from ${meal.date}`" @click="reviewMeal(meal)"><Repeat2 weight="regular" :size="18" aria-hidden="true" /></Button>
                </div>
            </div>
            <p v-else class="py-4 text-sm text-muted-foreground">Meals from earlier days will appear here to repeat together.</p>
        </section>

        <p v-if="error" class="rounded-lg bg-danger-soft p-3 text-sm text-danger-soft-foreground" role="alert">{{ error }}</p>
        <p v-if="busy" class="text-sm text-muted-foreground" role="status">Saving…</p>

        <div v-if="result || notice" class="fixed inset-x-4 bottom-[calc(var(--app-inset-bottom)+5.5rem)] z-40 mx-auto flex max-w-md items-center gap-2 rounded-xl bg-foreground p-3 text-sm text-background shadow-card" role="status" aria-live="polite">
            <span class="min-w-0 flex-1 break-words">{{ result?.message ?? notice }}</span>
            <button v-if="result?.entries.length === 1" type="button" class="min-h-11 px-2 underline underline-offset-4 disabled:opacity-50" :disabled="busy" @click="openPortion(result.entries[0], true)">Edit</button>
            <button v-if="result" type="button" class="min-h-11 px-2 underline underline-offset-4 disabled:opacity-50" :disabled="busy" @click="undo">Undo</button>
            <button v-else type="button" class="size-11 shrink-0" aria-label="Dismiss message" @click="notice = ''"><X weight="regular" :size="18" /></button>
        </div>

        <AppSheet :open="Boolean(editor)" labelled-by="quick-portion-title" :title="editor?.editing ? 'Edit food' : 'Add food'" description="Choose the meal and portion before saving." :dismissible="!busy" @close="editor = null">
            <form v-if="editor" data-dialog-layout class="flex flex-col gap-5" @submit.prevent="savePortion" v-form-feedback="{errors: {portion_quantity: editorError}}">
                <div class="flex items-start justify-between gap-3"><h2 id="quick-portion-title" class="text-xl font-semibold tracking-tight">{{ editor.food.name }}</h2><CloseButton aria-label="Close portion editor" :disabled="busy" @click="editor = null" /></div>
                <fieldset :disabled="busy"><legend class="sr-only">Meal type</legend><MealTypePicker v-model="selectedMealType" :meal-types="mealTypes" /></fieldset>
                <label v-if="editor.food.portion_quantity !== null" class="block"><span class="field-label">Portion ({{ editor.food.portion_unit ?? 'servings' }})</span><Input v-model="quantity" name="portion_quantity" required type="number" min="0.1" max="10000" step="any" class="mt-2" :disabled="busy" :aria-invalid="Boolean(editorError)" :aria-describedby="editorError ? 'quick-portion-error' : undefined" @update:model-value="editorError = ''" /></label>
                <MacroSummary v-if="nutrition" :macros="nutrition" />
                <p v-if="editorError" id="quick-portion-error" class="text-sm text-destructive" role="alert">{{ editorError }}</p>
                <Button data-dialog-actions type="submit" class="w-full" :loading="busy" loading-label="Saving…">{{ editor.editing ? 'Save changes' : 'Add food' }}</Button>
            </form>
        </AppSheet>

        <AppSheet :open="Boolean(reviewingMeal)" labelled-by="quick-meal-title" title="Repeat meal" description="Review the foods and saved portions in this meal." :dismissible="!busy" @close="reviewingMeal = null">
            <form v-if="reviewingMeal" data-dialog-layout class="flex flex-col gap-6" @submit.prevent="repeat" v-form-feedback="{errors: {meal: error}}">
                <div class="space-y-2">
                    <div class="flex items-center justify-between gap-3"><h2 id="quick-meal-title" class="text-2xl font-semibold tracking-tight">{{ reviewingMeal.name }}</h2><CloseButton aria-label="Close meal review" :disabled="busy" @click="reviewingMeal = null" /></div>
                    <p class="text-sm text-muted-foreground">From {{ formatDisplayDate(reviewingMeal.date) }}</p>
                    <p class="text-sm font-medium">Add to {{ formatDisplayDate(date, {weekday: 'short', year: false}) }}</p>
                </div>
                <fieldset :disabled="busy"><legend class="sr-only">Meal type</legend><MealTypePicker v-model="selectedMealType" :meal-types="mealTypes" /></fieldset>
                <div class="-mx-6 divide-y divide-border max-[360px]:-mx-5 [&>div]:px-6 max-[360px]:[&>div]:px-5"><div v-for="food in reviewingMeal.entries" :key="food.id" class="flex items-center justify-between gap-3 py-3"><span>{{ food.name }}<small v-if="food.portion_quantity !== null" class="block text-muted-foreground">{{ foodPortionLabel(food) }}</small></span><span class="shrink-0 tabular-nums">{{ food.calories }} kcal</span></div></div>
                <div data-dialog-actions class="flex flex-col gap-6">
                    <Button type="submit" class="w-full" :loading="busy" loading-label="Adding…"><Repeat2 weight="regular" :size="18" />Add meal · {{ reviewingMeal.calories }} kcal</Button>
                    <p v-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>
                </div>
            </form>
        </AppSheet>
    </section>
</template>
