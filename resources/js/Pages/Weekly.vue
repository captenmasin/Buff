<script setup lang="ts">
import { Head, Link, router, usePage } from '@inertiajs/vue3';
import { parseDate } from '@internationalized/date';
import { PhCalendarBlank as CalendarIcon, PhCaretLeft as ChevronLeft, PhCaretRight as ChevronRight } from '@phosphor-icons/vue';
import { computed, ref } from 'vue';
import AppSheet from '../Components/AppSheet.vue';
import CloseButton from '../Components/CloseButton.vue';
import DayStatusIndicator from '../Components/DayStatusIndicator.vue';
import PageHeader from '../Components/PageHeader.vue';
import Tabs from '../Components/Tabs.vue';
import Button from '../Components/ui/button/Button.vue';
import { Calendar } from '../Components/ui/calendar';
import Input from '../Components/ui/input/Input.vue';
import Progress from '../Components/ui/progress/Progress.vue';
import { formatChartTickDate, formatDisplayDate, parseLocalDate } from '../dateFormat';
import { dayStatusLabel, type DayStatus } from '../dayStatus';

interface WeekDay {
    date: string;
    label: string;
    status: DayStatus;
    is_today: boolean;
    is_selected: boolean;
    consumed_calories: number;
    burned_calories: number;
    effective_target?: number | null;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
}

interface WeekRoundup {
    start_date: string;
    end_date: string;
    calories: number;
    burned_calories: number;
    effective_target: number | null;
    average_calories: number | null;
    average_target: number | null;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    protein_goal_g: number | null;
    carbs_goal_g: number | null;
    fat_goal_g: number | null;
}

interface WeekInsight {
    id: string;
    text: string;
}

const props = defineProps<{
    mode: 'week' | 'range';
    selectedDate: string;
    controls: {
        date: string;
        start_date: string;
        end_date: string;
    };
    rejectedControls: {
        start_date?: string | null;
        end_date?: string | null;
    };
    week: WeekDay[];
    roundup: WeekRoundup;
    insights: WeekInsight[];
}>();
const page = usePage<{errors?: Record<string, string>}>();

const hasRangeError = Boolean(page.props.errors?.start_date || page.props.errors?.end_date);
const selectedMode = ref<'week' | 'range'>(hasRangeError ? 'range' : props.mode);
const weekDate = ref(props.controls.date);
const startDate = ref(hasRangeError ? (props.rejectedControls.start_date ?? '') : props.controls.start_date);
const endDate = ref(hasRangeError ? (props.rejectedControls.end_date ?? '') : props.controls.end_date);
const dateDrawerOpen = ref(hasRangeError);
const pendingDestination = ref<string | null>(null);
const dateModes = [{value: 'week', label: 'Week'}, {value: 'range', label: 'Custom range'}] as const;

const loggedDays = computed(() => props.week.filter(day => day.consumed_calories > 0).length);
const macroCards = computed(() => [
    { label: 'Protein', consumed: props.roundup.protein_g, goal: props.roundup.protein_goal_g, color: 'bg-protein' },
    { label: 'Carbs', consumed: props.roundup.carbs_g, goal: props.roundup.carbs_goal_g, color: 'bg-carbs' },
    { label: 'Fat', consumed: props.roundup.fat_g, goal: props.roundup.fat_goal_g, color: 'bg-fat' },
].map(macro => ({
    ...macro,
    consumed: loggedDays.value ? Math.round(macro.consumed / loggedDays.value) : null,
    goal: macro.goal == null || !props.week.length ? null : Math.round(macro.goal / props.week.length),
})));

const heroCalories = computed(() => props.roundup.average_calories);
const heroTarget = computed(() => props.roundup.average_target);
const periodLabel = computed(() => `${formatChartTickDate(parseLocalDate(props.roundup.start_date))} – ${formatChartTickDate(parseLocalDate(props.roundup.end_date))}`);
const chartMaximum = computed(() => Math.max(1, ...props.week.flatMap(day => [day.consumed_calories, day.effective_target ?? 0])) * 1.1);
const weekdayFormatter = new Intl.DateTimeFormat('en-GB', { weekday: 'short' });

function progress(consumed: number | null, goal?: number | null): number {
    if (consumed === null || !goal) return 0;

    return Math.min(100, Math.round((consumed / goal) * 100));
}

function visitWeek(date: string): void {
    router.visit(`/weekly?date=${date}`, { preserveScroll: true });
}

function shiftWeek(offset: number): void {
    visitWeek(parseDate(props.controls.date).add({ weeks: offset }).toString());
}

function applySelection(): void {
    pendingDestination.value = selectedMode.value === 'range'
        ? `/weekly?start_date=${startDate.value}&end_date=${endDate.value}`
        : `/weekly?date=${weekDate.value}`;
    dateDrawerOpen.value = false;
}

function finishDateDrawerClose(event: Event): void {
    if (!pendingDestination.value) return;

    event.preventDefault();
    const destination = pendingDestination.value;
    pendingDestination.value = null;
    router.visit(destination, { preserveScroll: true });
}
</script>

<template>
    <section class="@container mx-auto w-full max-w-4xl space-y-8">
        <Head title="Weekly roundup" />
        <div class="flex flex-col gap-6 @2xl:flex-row @2xl:items-center @2xl:justify-between">
            <PageHeader class="min-w-0">
                Weekly roundup
                <template #leading>
                    <Button :as="Link" :href="`/?date=${selectedDate}`" variant="ghost" size="icon" class="-ml-2" aria-label="Back to today">
                        <ChevronLeft weight="regular" :size="26" aria-hidden="true" />
                    </Button>
                </template>
            </PageHeader>

            <nav class="flex items-center gap-2 @2xl:shrink-0" aria-label="Roundup dates">
                <Button v-if="mode === 'week'" variant="secondary" size="sm" class="size-11 shrink-0 p-0" aria-label="Previous week" @click="shiftWeek(-1)">
                    <ChevronLeft weight="regular" :size="18" aria-hidden="true" />
                </Button>
                <Button
                    variant="secondary"
                    size="sm"
                    class="min-w-0 flex-1 gap-2 whitespace-normal py-2 leading-snug"
                    :aria-label="`Change dates, ${periodLabel}`"
                    aria-haspopup="dialog"
                    :aria-expanded="dateDrawerOpen"
                    @click="dateDrawerOpen = true"
                >
                    <CalendarIcon :size="18" aria-hidden="true" />
                    {{ periodLabel }}
                </Button>
                <Button v-if="mode === 'week'" variant="secondary" size="sm" class="size-11 shrink-0 p-0" aria-label="Next week" @click="shiftWeek(1)">
                    <ChevronRight weight="regular" :size="18" aria-hidden="true" />
                </Button>
            </nav>
        </div>

        <div class="grid gap-6 @3xl:gap-10 @3xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] @3xl:items-start">
        <section aria-label="Nutrition summary" class="min-w-0 space-y-5">
            <div class="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h2 class="text-sm text-muted-foreground">Daily calorie average</h2>
                    <p class="mt-1 text-4xl font-semibold tabular-nums tracking-tight">{{ heroCalories === null ? '—' : heroCalories.toLocaleString('en-GB') }}<span class="ml-1 text-sm font-normal tracking-normal text-muted-foreground">kcal</span></p>
                </div>
                <p v-if="heroTarget !== null" class="pb-1 text-right text-sm text-muted-foreground">
                    <span class="block font-medium tabular-nums text-foreground">{{ heroTarget.toLocaleString('en-GB') }} kcal</span>
                    daily target
                </p>
            </div>

            <div class="overflow-x-auto rounded-xl" role="region" aria-label="Daily calorie chart. Each bar opens that day’s diary." tabindex="0">
                <div class="grid grid-flow-col" :class="week.length <= 7 ? 'auto-cols-fr gap-0.5' : 'auto-cols-[minmax(2.75rem,1fr)] gap-2'">
                    <Link
                        v-for="day in week"
                        :key="day.date"
                        :href="`/?date=${day.date}`"
                        class="group flex min-w-0 flex-col items-center gap-2 rounded-lg px-1 pt-2 pb-1 hover:bg-muted"
                        :aria-label="`${formatDisplayDate(day.date, { weekday: 'short' })}: ${day.consumed_calories ? `${day.consumed_calories} kcal` : 'No food logged'}${day.effective_target ? `, target ${day.effective_target} kcal` : ''}`"
                    >
                        <div class="relative h-32 w-full max-w-8" aria-hidden="true">
                            <div class="absolute inset-x-0 bottom-0 rounded-t-md" :class="day.consumed_calories ? 'bg-food/70 group-hover:bg-food' : 'bg-border'" :style="{ height: day.consumed_calories ? `${day.consumed_calories / chartMaximum * 100}%` : '2px' }" />
                            <div v-if="day.effective_target" class="absolute -inset-x-1 border-t border-dashed border-foreground/50" :style="{ bottom: `${day.effective_target / chartMaximum * 100}%` }" />
                        </div>
                        <span class="whitespace-nowrap text-xs" :class="day.is_today ? 'font-semibold text-foreground' : 'text-muted-foreground'">{{ week.length > 7 ? formatChartTickDate(parseLocalDate(day.date)) : weekdayFormatter.format(parseLocalDate(day.date)) }}</span>
                    </Link>
                </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <p>{{ loggedDays ? `Based on ${loggedDays} logged ${loggedDays === 1 ? 'day' : 'days'}` : 'No food logged in this period' }}</p>
                <span v-if="week.some(day => day.effective_target)" class="flex items-center gap-1.5"><span class="w-4 border-t border-dashed border-foreground/50" aria-hidden="true" />Daily target</span>
            </div>

            <dl class="grid grid-cols-3 gap-3 border-y border-border py-4">
                <div class="min-w-0">
                    <dt class="text-xs text-muted-foreground">Days logged</dt>
                    <dd class="mt-1 text-lg font-semibold tabular-nums">{{ loggedDays }}<span class="text-xs font-normal text-muted-foreground"> / {{ week.length }}</span></dd>
                </div>
                <div class="min-w-0">
                    <dt class="text-xs text-muted-foreground">Total logged</dt>
                    <dd class="mt-1 font-semibold tabular-nums">{{ roundup.calories.toLocaleString('en-GB') }} <span class="text-xs font-normal text-muted-foreground">kcal</span></dd>
                </div>
                <div class="min-w-0">
                    <dt class="text-xs text-muted-foreground">Total burned</dt>
                    <dd class="mt-1 font-semibold tabular-nums">{{ roundup.burned_calories.toLocaleString('en-GB') }} <span class="text-xs font-normal text-muted-foreground">kcal</span></dd>
                </div>
            </dl>
        </section>

        <section aria-labelledby="weekly-macros-title" class="min-w-0">
            <h2 id="weekly-macros-title" class="card-title">Daily macro averages</h2>
            <div class="mt-4 grid grid-cols-3 gap-3">
                <div v-for="macro in macroCards" :key="macro.label" class="min-w-0">
                    <p class="text-xs text-muted-foreground">{{ macro.label }}</p>
                    <p class="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{{ macro.consumed ?? '—' }}<span class="ml-0.5 text-xs font-normal text-muted-foreground">g</span></p>
                    <Progress class="mt-2" :model-value="progress(macro.consumed, macro.goal)" :indicator-class="macro.color" :aria-label="`${macro.label} daily target progress`" />
                    <p v-if="macro.goal !== null" class="mt-2 text-xs tabular-nums text-muted-foreground">{{ macro.goal }} g target</p>
                </div>
            </div>
            <p class="mt-4 text-xs leading-relaxed text-muted-foreground">Averages include days with food logged. Targets use your current goal and update when that goal changes.</p>
        </section>

        </div>
        <section v-if="insights.length" class="border-t border-border pt-5">
            <h2 class="card-title">Insights</h2>
            <div class="mt-1 divide-y divide-border/60">
                <p v-for="insight in insights" :key="insight.id" class="py-3 text-sm leading-relaxed first:pt-3 last:pb-1">{{ insight.text }}</p>
            </div>
        </section>

        <section aria-labelledby="weekly-daily-title" class="border-t border-border pt-5">
            <h2 id="weekly-daily-title" class="card-title">Daily totals</h2>
            <div class="mt-2 divide-y divide-border">
                <Link
                    v-for="day in week"
                    :key="day.date"
                    :href="`/?date=${day.date}`"
                    class="-mx-2 flex items-center gap-3 rounded-lg px-2 py-3.5 hover:bg-muted"
                    :aria-current="day.is_selected ? 'date' : undefined"
                >
                    <div class="min-w-0 flex-1">
                        <p class="text-sm font-medium">{{ formatChartTickDate(parseLocalDate(day.date)) }}<span class="ml-2 font-normal text-muted-foreground">{{ weekdayFormatter.format(parseLocalDate(day.date)) }}</span></p>
                        <p class="mt-1 whitespace-normal text-xs text-muted-foreground">
                            <template v-if="day.consumed_calories">P {{ Math.round(day.protein_g) }}g · C {{ Math.round(day.carbs_g) }}g · F {{ Math.round(day.fat_g) }}g</template>
                            <template v-else>No food logged</template>
                            <span v-if="day.burned_calories"> · {{ day.burned_calories }} kcal burned</span>
                        </p>
                    </div>
                    <div class="flex shrink-0 items-center gap-3">
                        <div class="text-right">
                            <p class="text-sm font-semibold tabular-nums">{{ day.consumed_calories.toLocaleString('en-GB') }} <span class="text-xs font-normal text-muted-foreground">kcal</span></p>
                            <p v-if="day.effective_target" class="mt-1 text-xs tabular-nums text-muted-foreground">/ {{ day.effective_target.toLocaleString('en-GB') }}</p>
                        </div>
                        <DayStatusIndicator :status="day.status" :size="18" />
                        <span class="sr-only">{{ dayStatusLabel(day.status) }}</span>
                        <ChevronRight weight="regular" :size="16" class="text-muted-foreground" aria-hidden="true" />
                    </div>
                </Link>
            </div>
        </section>

        <AppSheet
            :open="dateDrawerOpen"
            labelled-by="roundup-dates-title"
            title="Roundup dates"
            description="Choose a week or a custom date range."
            variant="drawer"
            class="max-h-[calc(100dvh-max(1rem,var(--app-inset-top)))] overflow-y-auto pt-2 sm:max-w-sm"
            @close="dateDrawerOpen = false"
            @close-auto-focus="finishDateDrawerClose"
        >
            <div class="mb-4 flex items-center justify-between gap-3">
                <h2 id="roundup-dates-title" class="text-xl font-semibold tracking-tight">Roundup dates</h2>
                <CloseButton aria-label="Close date selection" @click="dateDrawerOpen = false" />
            </div>
            <Tabs v-model="selectedMode" :options="dateModes" label="Date selection mode" />
            <form class="mt-4 space-y-4" @submit.prevent="applySelection" v-form-feedback="{errors: page.props.errors ?? {}}">
                <Calendar v-if="selectedMode === 'week'" :model-value="parseDate(weekDate)" locale="en-GB" layout="month-and-year" calendar-label="Week containing" class="bg-transparent p-0" fixed-weeks prevent-deselect @update:model-value="value => { if (value) weekDate = value.toString(); }" />
                <div v-else class="grid grid-cols-2 gap-3">
                    <label class="min-w-0">
                        <span class="field-label">Start</span>
                        <Input v-model="startDate" name="start_date" type="date" class="mt-1" :aria-invalid="Boolean(page.props.errors?.start_date)" :aria-describedby="page.props.errors?.start_date ? 'roundup-start-error' : undefined" />
                        <span v-if="page.props.errors?.start_date" id="roundup-start-error" class="mt-1 block text-sm text-destructive" role="alert">{{ page.props.errors.start_date }}</span>
                    </label>
                    <label class="min-w-0">
                        <span class="field-label">End</span>
                        <Input v-model="endDate" name="end_date" type="date" class="mt-1" :aria-invalid="Boolean(page.props.errors?.end_date)" :aria-describedby="page.props.errors?.end_date ? 'roundup-end-error' : undefined" />
                        <span v-if="page.props.errors?.end_date" id="roundup-end-error" class="mt-1 block text-sm text-destructive" role="alert">{{ page.props.errors.end_date }}</span>
                    </label>
                </div>
                <Button type="submit" class="w-full">Apply</Button>
            </form>
        </AppSheet>
    </section>
</template>
