<script setup lang="ts">
import axios from 'axios';
import {computed, ref} from 'vue';
import {router} from '@inertiajs/vue3';
import {toast} from '@yusufceng1z/ding-vue';
import {PhDotsThreeVertical as More, PhLightning as Lightning} from '@phosphor-icons/vue';
import {foodPortionLabel, portionNutrition, type MealRoutine, type MealType, type RecentFood} from '../quickLog';
import {responseErrorMessage} from '../foodRequests';
import {hapticImpact} from '../haptics';
import AppSheet from './AppSheet.vue';
import CloseButton from './CloseButton.vue';
import MacroSummary from './Add/MacroSummary.vue';
import Button from './ui/button/Button.vue';
import Input from './ui/input/Input.vue';
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger} from './ui/dropdown-menu';

const props = defineProps<{date: string; routines: MealRoutine[]; loggedMeals: MealType[]}>();
const hidden = ref<string[]>([]);
const expandedStorageKey = 'buff.quickActionsExpanded';
const expanded = ref(storedExpanded());
const reviewing = ref<MealRoutine | null>(null);
const foods = ref<{food: RecentFood; included: boolean; quantity: number | string}[]>([]);
const busy = ref<string | null>(null);
const error = ref('');
const announcement = ref('');
const labels: Record<MealType, string> = {breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks'};
const suggestions = computed(() => (props.routines ?? []).filter(routine => !hidden.value.includes(routine.id) && !props.loggedMeals.includes(routine.meal_type)));
const included = computed(() => foods.value.filter(item => item.included));
const totals = computed(() => included.value.reduce((total, item) => {
    const nutrition = Number(item.food.portion_quantity) > 0 ? portionNutrition(item.food, Number(item.quantity)) : item.food;
    return {
        calories: total.calories + nutrition.calories,
        protein_g: Math.round((total.protein_g + nutrition.protein_g) * 100) / 100,
        carbs_g: Math.round((total.carbs_g + nutrition.carbs_g) * 100) / 100,
        fat_g: Math.round((total.fat_g + nutrition.fat_g) * 100) / 100,
    };
}, {calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0}));

function storedExpanded(): boolean {
    try {
        return typeof window === 'undefined' || window.localStorage.getItem(expandedStorageKey) !== 'false';
    } catch {
        return true;
    }
}

function toggleExpanded(): void {
    expanded.value = !expanded.value;
    try {
        window.localStorage.setItem(expandedStorageKey, String(expanded.value));
    } catch {
        // Keep the toggle usable when device storage is unavailable.
    }
}

function review(routine: MealRoutine): void {
    if (busy.value) return;
    error.value = '';
    reviewing.value = routine;
    foods.value = routine.entries.map(food => ({food, included: true, quantity: food.portion_quantity ?? 1}));
}

function refresh(): Promise<void> {
    return new Promise(resolve => router.reload({only: ['summary', 'week', 'trackedDates', 'mealRoutines'], onFinish: () => resolve()}));
}

async function add(routine: MealRoutine, adjusted = false): Promise<void> {
    if (busy.value) return;
    error.value = '';
    const entries = adjusted ? included.value.map(item => item.food) : routine.entries;
    if (!entries.length) {
        error.value = 'Select at least one food.';
        return;
    }
    const quantities: Record<string, number> = {};
    if (adjusted) {
        for (const item of included.value) {
            if (Number(item.food.portion_quantity) <= 0) continue;
            const quantity = Number(item.quantity);
            if (!Number.isFinite(quantity) || quantity < 0.1 || quantity > 10000) {
                error.value = 'Enter portions between 0.1 and 10,000.';
                return;
            }
            if (quantity !== Number(item.food.portion_quantity)) quantities[item.food.id] = quantity;
        }
    }
    busy.value = routine.id;
    try {
        const {data} = await axios.post('/meals/quick-log', {
            date: props.date,
            meal_type: routine.meal_type,
            meal_ids: entries.map(food => food.id),
            require_empty_meal: true,
            ...(Object.keys(quantities).length ? {portion_quantities: quantities} : {}),
        });
        hidden.value.push(routine.id);
        reviewing.value = null;
        hapticImpact();
        await refresh();
        toast.success(`${labels[routine.meal_type]} added`, {
            id: `quick-log:${data.undo_token}`,
            action: {label: 'Undo', onClick: () => busy.value ? {} : undo(data.undo_token)},
        });
    } catch (failure) {
        error.value = responseErrorMessage(failure, 'meal_type', 'Couldn’t add this meal. Try again.');
    } finally {
        busy.value = null;
    }
}

async function dismiss(routine: MealRoutine, permanent: boolean): Promise<void> {
    if (busy.value) return;
    busy.value = `dismiss:${routine.id}`;
    error.value = '';
    try {
        await axios.post(`/meal-routines/${routine.id}/dismiss`, {permanent});
        hidden.value.push(routine.id);
        announcement.value = permanent ? 'This meal will no longer be suggested.' : 'Suggestion dismissed for today.';
        await refresh();
    } catch (failure) {
        error.value = responseErrorMessage(failure, 'permanent', 'Couldn’t dismiss this suggestion. Try again.');
    } finally {
        busy.value = null;
    }
}

async function undo(token: string): Promise<void> {
    if (busy.value) return;
    busy.value = 'undo';
    error.value = '';
    try {
        await axios.delete(`/meals/quick-log/${token}`);
        hidden.value = [];
        await refresh();
        toast.success('Undone');
    } catch (failure) {
        toast.error(responseErrorMessage(failure, 'undo', 'Couldn’t undo this addition. Try again.'), {
            action: {label: 'Undo', onClick: () => busy.value ? {} : undo(token)},
        });
    } finally {
        busy.value = null;
    }
}
</script>

<template>
    <div class="contents">
        <section v-if="suggestions.length" class="t-acc mb-4 overflow-hidden rounded-2xl bg-food/8" :data-open="expanded">
            <h2 class="px-4 py-1.5 text-base font-semibold tracking-tight">
                <button type="button" class="flex min-h-11 w-full items-center justify-between gap-3 text-left" :aria-expanded="expanded" aria-controls="quick-actions-meals" @click="toggleExpanded">
                    <span class="flex min-w-0 items-center gap-2"><Lightning weight="regular" :size="18" class="shrink-0 text-food" aria-hidden="true" />Quick actions</span>
                    <span class="t-acc-chevron shrink-0 text-muted-foreground" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1"><path d="M4 6.5L8 10.5L12 6.5" /></svg></span>
                </button>
            </h2>
            <div id="quick-actions-meals" class="t-acc-panel" :inert="!expanded" :aria-hidden="!expanded">
                <ul role="list" class="t-acc-panel-inner min-h-0 divide-y divide-border">
                    <li v-for="routine in suggestions" :key="routine.id" class="px-4 py-3 last:pb-4">
                        <div class="flex items-start gap-2">
                            <button type="button" class="min-h-11 min-w-0 flex-1 text-left" :disabled="Boolean(busy)" :aria-label="`Review ${routine.name} for ${labels[routine.meal_type].toLowerCase()}`" @click="review(routine)">
                                <span class="block break-words text-sm font-semibold">{{ routine.name }}</span>
                                <span class="mt-1 block text-xs text-muted-foreground">{{ routine.reason }}</span>
                            </button>
                            <DropdownMenu>
                                <DropdownMenuTrigger as-child>
                                    <Button type="button" variant="ghost" size="icon-sm" class="min-h-11 min-w-11" :disabled="Boolean(busy)" :aria-label="`Options for ${routine.name}`"><More weight="regular" :size="22" aria-hidden="true" /></Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                    <DropdownMenuItem @select="dismiss(routine, false)">Dismiss for today</DropdownMenuItem>
                                    <DropdownMenuItem @select="dismiss(routine, true)">Stop suggesting this</DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                        <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <p class="text-xs text-muted-foreground">{{ routine.calories }} kcal · {{ Math.round(routine.protein_g) }} g protein</p>
                            <Button type="button" size="sm" :disabled="Boolean(busy)" :loading="busy === routine.id" loading-label="Adding…" :aria-label="`Add ${labels[routine.meal_type].toLowerCase()}: ${routine.name}`" @click="add(routine)">Add {{ labels[routine.meal_type].toLowerCase() }}</Button>
                        </div>
                    </li>
                </ul>
            </div>
        </section>
        <p v-if="error && !reviewing" class="rounded-lg bg-danger-soft p-3 text-sm text-danger-soft-foreground" role="alert">{{ error }}</p>
        <p class="sr-only" role="status">{{ announcement }}</p>

        <AppSheet :open="Boolean(reviewing)" variant="drawer" class="meal-review-drawer" labelled-by="routine-title" title="Review meal" description="Adjust the saved portions before adding this meal to today’s diary." :dismissible="!busy" @close="reviewing = null">
            <form v-if="reviewing" data-dialog-layout class="flex flex-col gap-5" @submit.prevent="add(reviewing, true)">
                <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0"><h2 id="routine-title" class="break-words text-xl font-semibold">{{ reviewing.name }}</h2><p class="mt-1 text-sm text-muted-foreground">{{ labels[reviewing.meal_type] }} · Today</p></div>
                    <CloseButton aria-label="Close meal review" :disabled="Boolean(busy)" @click="reviewing = null" />
                </div>
                <fieldset :disabled="Boolean(busy)" class="divide-y divide-border">
                    <legend class="sr-only">Foods and portions</legend>
                    <div v-for="item in foods" :key="item.food.id" class="flex flex-wrap items-center gap-3 py-3">
                        <label :for="`routine-food-${item.food.id}`" class="flex min-h-11 min-w-0 flex-1 items-center gap-3">
                            <input :id="`routine-food-${item.food.id}`" v-model="item.included" type="checkbox" class="size-5 shrink-0 accent-brand-violet" />
                            <span class="min-w-0 break-words text-sm font-medium">{{ item.food.name }}<small v-if="!Number(item.food.portion_quantity)" class="block text-muted-foreground">{{ item.food.calories }} kcal</small></span>
                        </label>
                        <label v-if="Number(item.food.portion_quantity) > 0" :for="`routine-portion-${item.food.id}`" class="flex items-center gap-2">
                            <span class="sr-only">Portion for {{ item.food.name }}</span>
                            <Input :id="`routine-portion-${item.food.id}`" v-model="item.quantity" type="number" inputmode="decimal" required min="0.1" max="10000" step="any" class="w-22" :disabled="!item.included || Boolean(busy)" />
                            <span class="min-w-8 text-xs text-muted-foreground">{{ item.food.portion_unit ?? 'servings' }}</span>
                        </label>
                        <span v-else class="text-xs text-muted-foreground">{{ foodPortionLabel(item.food) === 'Review' ? 'Saved nutrition' : foodPortionLabel(item.food) }}</span>
                    </div>
                </fieldset>
                <MacroSummary :macros="totals" />
                <p class="text-xs text-muted-foreground">Changes apply to this entry only.</p>
                <p v-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>
                <Button type="submit" class="w-full" :disabled="!included.length || Boolean(busy)" :loading="Boolean(busy)" loading-label="Adding…">Add {{ labels[reviewing.meal_type].toLowerCase() }} · {{ totals.calories }} kcal</Button>
            </form>
        </AppSheet>
    </div>
</template>
