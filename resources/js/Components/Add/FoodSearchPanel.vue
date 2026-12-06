<script setup lang="ts">
import axios from 'axios';
import {computed, inject, onMounted, onUnmounted, ref, useId} from 'vue';
import {PhArrowRight as ArrowRight, PhWarningCircle as CircleAlert, PhSpinnerGap as LoaderCircle, PhPencilSimple as Pencil, PhPlus as Plus, PhX as X} from '@phosphor-icons/vue';
import {foodSearchUrl, responseErrorMessage} from '../../foodRequests';
import {previousMealPortionLabel, recipeItemFromSearchResult, type MealType, type FoodSearchResult, type PreviousMeal} from '../../foodLogging';
import type {RecentMeal} from '../../quickLog';
import FoodLoggingBar from './FoodLoggingBar.vue';
import QuickFoodLog from './QuickFoodLog.vue';
import FoodThumbnail from '../FoodThumbnail.vue';
import Button from '../ui/button/Button.vue';
import Input from '../ui/input/Input.vue';

const props = withDefaults(defineProps<{
    date: string;
    meal?: MealType | null;
    recentMeals?: RecentMeal[];
    autoFocus?: boolean;
    scanning?: boolean;
    loadRecent?: boolean;
    chooser?: boolean;
    insideForm?: boolean;
    ingredientsOnly?: boolean;
}>(), {meal: null, recentMeals: () => [], autoFocus: false, scanning: false, loadRecent: false, chooser: false, insideForm: false, ingredientsOnly: false});
const emit = defineEmits<{
    select: [result: FoodSearchResult];
    scan: [];
    photo: [];
    custom: [];
}>();
const searchInputId = useId();
const openFoodEditor = inject<(mode: 'custom', meal?: MealType) => void>('openFoodEditor');
const meals = ref(props.recentMeals);
const recentFoods = ref<PreviousMeal[]>([]);
const recentLoading = ref(false);
const recentError = ref('');
const recentRequest = new AbortController();

async function loadPreviousMeals() {
    if (recentLoading.value) return;
    recentLoading.value = true;
    try {
        const {data} = await axios.get('/meals/recent', {
            params: {date: props.date},
            headers: {Accept: 'application/json'},
            signal: recentRequest.signal,
        });
        if (recentRequest.signal.aborted) return;
        recentError.value = '';
        meals.value = data.recentMeals ?? [];
        recentFoods.value = data.previousFoodEntries ?? [];
    } catch (error) {
        if (recentRequest.signal.aborted) return;
        recentError.value = props.chooser ? 'Couldn’t load recent foods' : 'Couldn’t load previous meals';
    } finally {
        recentLoading.value = false;
    }
}

const foodSearch = ref('');
const foodSearchField = ref<InstanceType<typeof Input> | null>(null);
const foodSearchError = ref('');
const foodSearchLoading = ref(false);
const foodSearchResults = ref<FoodSearchResult[]>([]);
const foodSearchSubmitted = ref(false);
let foodSearchRequestId = 0;
const foodSearchQuery = computed(() => foodSearch.value.trim());
const displayedFoodResults = computed(() => {
    const results = props.chooser && !foodSearchQuery.value ? recentFoods.value.slice(0, 3) : foodSearchResults.value;
    return props.ingredientsOnly ? results.filter(result => recipeItemFromSearchResult(result) !== null) : results;
});

function submitEmbeddedSearch(event: KeyboardEvent): void {
    if (!props.insideForm || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    retryFoodSearch();
}

function addCustomFood(): void {
    if (props.chooser) {
        emit('custom');
        return;
    }

    openFoodEditor?.('custom', props.meal ?? undefined);
}

function resetFoodSearch(): void {
    foodSearchRequestId++;
    foodSearchError.value = '';
    foodSearchResults.value = [];
    foodSearchLoading.value = false;
    foodSearchSubmitted.value = false;
}

function clearFoodSearch(): void {
    foodSearch.value = '';
    resetFoodSearch();
    foodSearchField.value?.$el.focus();
}

function retryFoodSearch(): void {
    const query = foodSearch.value.trim();
    const requestId = ++foodSearchRequestId;

    foodSearchSubmitted.value = query.length >= 2;
    if (foodSearchSubmitted.value) foodSearchField.value?.$el.blur();
    void searchFoodProducts(query, requestId);
}

async function searchFoodProducts(query: string, requestId: number): Promise<void> {
    foodSearchError.value = '';

    if (query.length < 2) {
        foodSearchResults.value = [];
        foodSearchLoading.value = false;
        return;
    }

    foodSearchLoading.value = true;

    try {
        const {data} = await axios.get(foodSearchUrl(query, navigator.language));

        if (requestId === foodSearchRequestId) {
            foodSearchResults.value = data.products || [];
        }
    } catch (error) {
        if (requestId === foodSearchRequestId) {
            foodSearchResults.value = [];
            foodSearchError.value = responseErrorMessage(error, 'q', 'Food search is unavailable. Check your connection and try again.');
        }
    } finally {
        if (requestId === foodSearchRequestId) {
            foodSearchLoading.value = false;
        }
    }
}

onMounted(() => {
    if (props.autoFocus) foodSearchField.value?.$el.focus();
    if (props.loadRecent) void loadPreviousMeals();
});
onUnmounted(() => {
    foodSearchRequestId++;
    recentRequest.abort();
});
</script>

<template>
    <section class="space-y-3">
        <search aria-label="Find food and drinks">
            <FoodLoggingBar
                :tools="!chooser && !foodSearchQuery"
                @photo="emit('photo')"
                :scanning="scanning"
                @scan="emit('scan')"
            >
                <component :is="insideForm ? 'div' : 'form'" class="flex min-w-0 flex-1 items-center" @submit.prevent="retryFoodSearch">
                    <label :for="searchInputId" class="sr-only">Search food and drinks</label>
                    <Input :id="searchInputId" ref="foodSearchField" v-model="foodSearch" :form="insideForm ? '' : undefined" name="q" type="search" placeholder="Search food and drinks" aria-label="Search food and drinks" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="none" :spellcheck="false" :autofocus="autoFocus" class="h-12 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-0 shadow-none dark:bg-transparent [&::-webkit-search-cancel-button]:appearance-none" @input="resetFoodSearch" @keydown.enter="submitEmbeddedSearch" />
                    <Button v-if="foodSearch" type="button" variant="ghost" size="icon" class="size-11 shrink-0 text-muted-foreground" aria-label="Clear food search" @click="clearFoodSearch"><X weight="regular" :size="18" aria-hidden="true" /></Button>
                    <Button :type="insideForm ? 'button' : 'submit'" variant="ghost" size="icon" class="size-11 shrink-0" :disabled="foodSearchQuery.length < 2" aria-label="Search food and drinks" @click="insideForm && retryFoodSearch()"><ArrowRight weight="regular" :size="18" aria-hidden="true" /></Button>
                </component>
            </FoodLoggingBar>
        </search>
        <slot v-if="!foodSearchQuery" name="actions" />
        <div v-if="foodSearchLoading" class="flex items-center gap-2 py-4 text-sm text-muted-foreground" role="status" aria-live="polite">
            <LoaderCircle weight="regular" :size="17" class="animate-spin text-link" />
            Searching...
        </div>

        <div v-else-if="foodSearchError" class="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger-soft-foreground" role="alert">
            <p>{{ foodSearchError }}</p>
            <Button type="button" variant="ghost" class="mt-2" @click="retryFoodSearch">Retry</Button>
        </div>

        <div v-else-if="displayedFoodResults.length" class="sm:max-h-[min(28rem,60dvh)] sm:overflow-y-auto sm:overscroll-contain" :aria-label="chooser && !foodSearchQuery ? 'Recent foods' : 'Search results'">
            <h2 v-if="chooser && !foodSearchQuery" class="mb-1 pt-2 text-sm font-medium text-muted-foreground">Recent foods</h2>
            <div>
                <Button
                    v-for="result in displayedFoodResults"
                    :key="`${result.type ?? 'product'}-${result.id}`"
                    type="button"
                    variant="ghost"
                    class="h-auto min-h-18 w-full min-w-0 justify-start gap-3 whitespace-normal rounded-2xl px-3 py-3 text-left hover:bg-muted/50 active:bg-muted/70 dark:active:bg-muted/70"
                    @click="emit('select', result)"
                >
                    <FoodThumbnail :src="result.image_url" :icon="result.type === 'previous_meal' && result.source_type === 'custom' ? 'custom' : 'utensils'" class="size-10 shrink-0" />
                    <span class="min-w-0 flex-1">
                        <span class="block break-words font-medium">{{ result.name }}</span>
                        <span v-if="result.brand && result.brand !== 'Previous item'" class="mt-1 block text-xs text-muted-foreground">{{ result.brand }}</span>
                    </span>
                    <span class="shrink-0 text-right">
                        <span class="block text-sm font-semibold tabular-nums">{{ Math.round(result.type === 'previous_meal' ? result.calories : result.calories_per_100) }} <span class="font-normal text-muted-foreground">kcal</span></span>
                        <span class="mt-1 block text-xs text-muted-foreground">{{ result.type === 'previous_meal' ? previousMealPortionLabel(result) : `per 100 ${result.nutrition_unit || 'g'}` }}</span>
                    </span>
                    <Plus weight="regular" :size="18" class="shrink-0" aria-hidden="true" />
                </Button>
            </div>
        </div>

        <div v-else-if="!foodSearchQuery && recentLoading && !recentError" class="py-4 text-sm text-muted-foreground" role="status">{{ chooser ? 'Loading recent foods…' : 'Loading previous meals…' }}</div>
        <div v-else-if="!foodSearchQuery && recentError" class="flex items-center gap-2 border-t border-border pt-3">
            <CircleAlert :size="16" class="shrink-0 text-muted-foreground" aria-hidden="true" />
            <p class="min-w-0 flex-1 text-sm leading-relaxed text-muted-foreground" role="alert">{{ recentError }}</p>
            <Button type="button" variant="ghost" size="sm" class="w-28 px-2 text-link" :loading="recentLoading" loading-label="Retrying…" @click="loadPreviousMeals">
                Retry
            </Button>
        </div>
        <QuickFoodLog v-else-if="!foodSearchQuery && !chooser" :date="date" :meals="meals" :meal="meal" />

        <div v-else-if="foodSearchSubmitted && foodSearchQuery.length >= 2 && !foodSearchLoading" class="space-y-3 border-t border-border py-5">
            <p class="text-sm text-muted-foreground">No foods found for “{{ foodSearchQuery }}”.</p>
            <Button type="button" variant="secondary" @click="addCustomFood"><Pencil :size="16" aria-hidden="true" />Add manually</Button>
        </div>

        <p v-else-if="foodSearchQuery.length === 1" class="mt-4 text-sm text-muted-foreground">Enter one more character to search.</p>
        <slot name="footer" :query="foodSearchQuery" />
    </section>
</template>
