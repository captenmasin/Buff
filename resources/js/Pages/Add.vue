<script setup lang="ts">
import { Head, Link, router, usePage } from '@inertiajs/vue3';
import { computed, inject, onMounted, ref } from 'vue';
import {PhCaretLeft as ChevronLeft} from '@phosphor-icons/vue';
import { formatDisplayDate } from '../dateFormat';
import AddChooser from '../Components/Add/AddChooser.vue';
import FoodSearchPanel from '../Components/Add/FoodSearchPanel.vue';
import MealEditor from '../Components/Add/MealEditor.vue';
import type {RecentMeal} from '../quickLog';
import FoodEntrySheet from '../Components/Add/FoodEntrySheet.vue';
import {smartMealType, type MealType, type PreviousMeal, type FoodSearchResult} from '../foodLogging';
import Card from "../Components/Card.vue";
import PageHeader from '../Components/PageHeader.vue';
import Button from '../Components/ui/button/Button.vue';
import WorkoutEditor from '../Components/Add/WorkoutEditor.vue';
import {isSubscriptionActive} from '../subscriptions';

const props = withDefaults(defineProps<{
    date: string;
    mealTypes: MealType[];
    mode: string;
    meal?: MealType | null;
    autoScan?: boolean;
    recentMeals?: RecentMeal[];
    previousCustomMeals?: PreviousMeal[];
}>(), {
    meal: null,
    autoScan: false,
    recentMeals: () => [],
    previousCustomMeals: () => [],
});
const page = usePage<{
    buff: {
        account?: {
            subscription?: {expires_at?: string | null} | null;
        } | null;
    };
}>();
const openPhotoMeal = inject<(meal?: MealType) => void>('openPhotoMeal');
const openNutritionLabel = inject<(meal?: MealType) => void>('openNutritionLabel');
const openWorkout = inject<(date?: string) => void>('openWorkout');
const openFoodEditor = inject<(mode: 'custom', meal?: MealType) => void>('openFoodEditor');

function startPhoto(kind: 'meal' | 'nutrition_label' = 'meal') {
    if (kind === 'nutrition_label') {
        openNutritionLabel?.(selectedMealType.value);
        return;
    }
    openPhotoMeal?.(selectedMealType.value);
}

const autoFocusFoodSearch = computed(() => !props.autoScan && new URLSearchParams(page.url.split('?')[1]).get('focus') === 'search');
const subscriptionActive = computed(() => isSubscriptionActive(page.props.buff.account?.subscription));

function addModeUrl(mode: string, extra: Record<string, string> = {}) {
    const params = new URLSearchParams({
        date: props.date,
        mode,
        ...extra,
    });

    if (!params.has('meal')) {
        params.set('meal', selectedMealType.value);
    }

    return `/add?${params.toString()}`;
}

function openAddMode(mode: string, extra?: Record<string, string>) {
    if (mode === 'custom' || mode === 'recipe') {
        openFoodEditor?.('custom', selectedMealType.value);
        return;
    }

    if (mode === 'food' && extra?.scan === '1') {
        startScan();
        return;
    }

    if (mode === 'photo') {
        startPhoto(extra?.kind === 'nutrition_label' ? 'nutrition_label' : 'meal');
        return;
    }

    if (mode === 'workout' && openWorkout) {
        openWorkout(props.date);
        return;
    }

    router.visit(addModeUrl(mode, extra ?? {}));
}

const selectedMealType = ref<MealType>(smartMealType());
const foodEntrySheet = ref<InstanceType<typeof FoodEntrySheet> | null>(null);

function startScan() {
    foodEntrySheet.value?.startScan();
}

function selectFoodResult(result: FoodSearchResult) {
    foodEntrySheet.value?.selectFoodResult(result);
}

const displayDate = computed(() => formatDisplayDate(props.date));

function setMealType(mealType: MealType) {
    selectedMealType.value = mealType;
}

onMounted(() => {
    if (props.meal) {
        selectedMealType.value = props.meal;
    }

    if (props.mode === 'food' && props.autoScan) {
        startScan();
    }
});

</script>

<template>
    <section class="space-y-5" :data-quick-log-page="mode === 'food' ? '' : undefined">
        <Head :title="mode === 'choose' ? 'Add food' : 'Add'" />
        <PageHeader :kicker="mode === 'food' ? '' : displayDate">
            {{ mode === 'food' ? 'Log food' : mode === 'custom' ? 'Custom food' : mode === 'photo' ? 'Take a photo' : mode === 'workout' ? 'Add workout' : 'Add food' }}
            <span v-if="meal && mode !== 'food'"> — {{ meal.charAt(0).toUpperCase() + meal.slice(1) }}</span>
            <template #leading>
                <Button :as="Link" :href="`/?date=${date}`" variant="ghost" size="icon" class="-ml-2 rounded-full" aria-label="Back to today">
                    <ChevronLeft weight="regular" :size="26" />
                </Button>
            </template>
        </PageHeader>

        <AddChooser v-if="mode === 'choose'" :date="date" :meal="selectedMealType" :subscription-active="subscriptionActive" @select="openAddMode" @select-food="selectFoodResult" />

        <FoodSearchPanel
            v-if="mode === 'food'"
            :date="date"
            :meal="selectedMealType"
            :recent-meals="recentMeals"
            :auto-focus="autoFocusFoodSearch"
            :scanning="foodEntrySheet?.scannerStarting"
            @select="selectFoodResult"
            @scan="startScan"
            @photo="startPhoto"
        />

        <FoodEntrySheet ref="foodEntrySheet" :date="date" :meal-types="mealTypes" :meal="selectedMealType" @update:meal="setMealType" />

        <MealEditor
            v-if="mode === 'custom' || mode === 'photo'"
            :date="date"
            :meal-types="mealTypes"
            :meal="selectedMealType"
            :photo="mode === 'photo'"
            :previous-custom-meals="previousCustomMeals"
            @update:meal="setMealType"
        />

        <Card v-if="mode === 'workout'">
            <WorkoutEditor :date="date" />
        </Card>
    </section>
</template>
