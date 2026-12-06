<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import {PhCaretLeft as ChevronLeft} from '@phosphor-icons/vue';
import { computed } from 'vue';
import FoodThumbnail from '../Components/FoodThumbnail.vue';
import PageHeader from '../Components/PageHeader.vue';
import Button from '../Components/ui/button/Button.vue';
import Progress from '../Components/ui/progress/Progress.vue';
import { formatDisplayDate } from '../dateFormat';

type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snacks';
type MacroKey = 'protein_g' | 'carbs_g' | 'fat_g';

interface MacroSummary {
    slug: string;
    key: MacroKey;
    label: string;
    consumed_g: number;
    goal_g: number;
    current_percentage: number;
    goal_percentage: number;
}

interface MacroEntry {
    id: number;
    meal_type: MealType;
    name: string;
    brand?: string | null;
    image_url?: string | null;
    portion_quantity: number | null;
    portion_unit: string | null;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
}

const props = defineProps<{
    date: string;
    macro: MacroSummary;
    entries: MacroEntry[];
}>();

const mealLabels: Record<MealType, string> = {
    breakfast: 'Breakfast',
    lunch: 'Lunch',
    dinner: 'Dinner',
    snacks: 'Snacks',
};

const macroColors: Record<MacroKey, string> = {
    protein_g: 'bg-protein',
    carbs_g: 'bg-carbs',
    fat_g: 'bg-fat',
};

const displayDate = computed(() => formatDisplayDate(props.date, { weekday: 'short' }));
const hasGoal = computed(() => props.macro.goal_g > 0);
const progressWidth = computed(() => hasGoal.value ? Math.min(100, Math.max(0, props.macro.consumed_g / props.macro.goal_g * 100)) : 0);
const remainingGrams = computed(() => Math.round(props.macro.goal_g) - Math.round(props.macro.consumed_g));

function grams(value: number | string | null | undefined): string {
    return `${Math.round(Number(value || 0)).toLocaleString('en-GB')} g`;
}

function contribution(entry: MacroEntry): number {
    return props.macro.consumed_g > 0
        ? Math.min(100, Math.max(0, Math.round(entry[props.macro.key] / props.macro.consumed_g * 100)))
        : 0;
}

function portionLabel(entry: MacroEntry): string {
    if (entry.portion_quantity === null) {
        return '';
    }

    return entry.portion_unit === null
        ? `${entry.portion_quantity} serving${Number(entry.portion_quantity) === 1 ? '' : 's'}`
        : `${entry.portion_quantity}${entry.portion_unit}`;
}
</script>

<template>
    <section class="@container mx-auto w-full max-w-4xl space-y-6">
        <Head :title="`${macro.label} breakdown`" />
        <PageHeader :kicker="displayDate">
            {{ macro.label }}
            <template #leading>
                <Button :as="Link" :href="`/?date=${date}`" variant="ghost" size="icon" class="-ml-2" aria-label="Back to today">
                    <ChevronLeft weight="regular" :size="26" aria-hidden="true" />
                </Button>
            </template>
        </PageHeader>

        <div class="grid gap-8 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section aria-label="Macro summary" class="min-w-0 space-y-4">
            <div class="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h2 class="text-sm text-muted-foreground">Logged</h2>
                    <p class="mt-1 text-4xl font-semibold tabular-nums tracking-tight">{{ Math.round(macro.consumed_g).toLocaleString('en-GB') }}<span class="ml-1 text-sm font-normal tracking-normal text-muted-foreground">g</span></p>
                </div>
                <p v-if="hasGoal" class="pb-1 text-right text-sm text-muted-foreground">
                    <span class="block font-medium tabular-nums text-foreground">{{ grams(macro.goal_g) }}</span>
                    daily target
                </p>
                <Button v-else :as="Link" href="/settings/goals" variant="secondary" size="sm">Set goals</Button>
            </div>

            <template v-if="hasGoal">
                <Progress :model-value="progressWidth" :indicator-class="macroColors[macro.key]" :aria-label="`${macro.label} daily target`" :aria-valuetext="`${grams(macro.consumed_g)} of ${grams(macro.goal_g)}`" />
                <p class="text-sm tabular-nums text-muted-foreground">
                    <template v-if="remainingGrams > 0">{{ grams(remainingGrams) }} remaining</template>
                    <template v-else-if="remainingGrams < 0">{{ grams(Math.abs(remainingGrams)) }} over target</template>
                    <template v-else>Target reached</template>
                </p>
            </template>

            <dl class="grid grid-cols-2 gap-4 border-y border-border py-4">
                <div class="min-w-0">
                    <dt class="text-xs text-muted-foreground">Share of food calories</dt>
                    <dd class="mt-1 text-lg font-semibold tabular-nums">{{ macro.current_percentage }}<span class="ml-0.5 text-xs font-normal text-muted-foreground">%</span></dd>
                </div>
                <div v-if="hasGoal" class="min-w-0">
                    <dt class="text-xs text-muted-foreground">Target share</dt>
                    <dd class="mt-1 text-lg font-semibold tabular-nums">{{ macro.goal_percentage }}<span class="ml-0.5 text-xs font-normal text-muted-foreground">%</span></dd>
                </div>
            </dl>
        </section>

        <section aria-labelledby="macro-foods-title" class="min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 id="macro-foods-title" class="card-title">Foods</h2>
                <span v-if="entries.length" class="text-xs text-muted-foreground">Highest {{ macro.label.toLowerCase() }} first</span>
            </div>

            <p v-if="!entries.length" class="mt-3 text-sm text-muted-foreground">No food logged for this day.</p>

            <ul v-else class="mt-2 divide-y divide-border">
                <li v-for="entry in entries" :key="entry.id" class="py-4">
                    <div class="flex items-start gap-3">
                        <FoodThumbnail v-if="entry.image_url" :src="entry.image_url" class="size-11" :icon-size="20" />
                        <div class="min-w-0 flex-1">
                            <p class="break-words text-sm font-medium [overflow-wrap:anywhere]">{{ entry.name }}</p>
                            <p class="mt-1 text-xs leading-relaxed text-muted-foreground">
                                {{ mealLabels[entry.meal_type] ?? entry.meal_type }}<span v-if="entry.portion_quantity !== null"> · {{ portionLabel(entry) }}</span>
                                <span> · {{ entry.calories.toLocaleString('en-GB') }} kcal</span>
                            </p>
                        </div>
                        <div class="shrink-0 text-right tabular-nums">
                            <p class="text-lg font-semibold tracking-tight">{{ grams(entry[macro.key]) }}</p>
                            <p v-if="macro.consumed_g > 0" class="mt-1 text-xs text-muted-foreground">{{ contribution(entry) }}% of total</p>
                        </div>
                    </div>
                    <Progress v-if="macro.consumed_g > 0" class="mt-3" :model-value="contribution(entry)" :indicator-class="macroColors[macro.key]" aria-hidden="true" />
                </li>
            </ul>
        </section>
        </div>
    </section>
</template>
