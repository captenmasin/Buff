<script lang="ts" setup>
import type { CalendarRootEmits, CalendarRootProps, DateValue } from 'reka-ui'
import type { HTMLAttributes, Ref } from 'vue'
import type { LayoutTypes } from '.'
import { getLocalTimeZone, isSameDay, isSameMonth, today } from '@internationalized/date'
import { createReusableTemplate, reactiveOmit, useVModel } from '@vueuse/core'
import { CalendarRoot, useDateFormatter, useForwardPropsEmits } from 'reka-ui'
import { createMonths, createYear, createYearRange, toDate } from 'reka-ui/date'
import { computed, nextTick, onBeforeUnmount, toRaw, useTemplateRef, watch } from 'vue'
import { cn } from '@/lib/utils'
import { NativeSelect, NativeSelectOption } from '@/Components/ui/native-select'
import { CalendarCell, CalendarCellTrigger, CalendarGrid, CalendarGridBody, CalendarGridHead, CalendarGridRow, CalendarHeadCell, CalendarHeader, CalendarHeading, CalendarNextButton, CalendarPrevButton } from '.'

const props = withDefaults(defineProps<CalendarRootProps & {
  class?: HTMLAttributes['class']
  layout?: LayoutTypes
  yearRange?: DateValue[]
  trackedDates?: string[]
}>(), {
  modelValue: undefined,
  layout: undefined,
})
const emits = defineEmits<CalendarRootEmits>()

const delegatedProps = reactiveOmit(props, 'class', 'layout', 'placeholder', 'trackedDates')
const trackedDays = computed(() => new Set(props.trackedDates))

const placeholder = useVModel(props, 'placeholder', emits, {
  passive: true,
  defaultValue: props.defaultPlaceholder
    ?? (Array.isArray(props.modelValue) ? props.modelValue[0] : props.modelValue)
    ?? today(getLocalTimeZone()),
}) as Ref<DateValue>

const formatter = useDateFormatter(props.locale ?? 'en')

const yearRange = computed(() => {
  return props.yearRange ?? createYearRange({
    start: props?.minValue ?? (toRaw(props.placeholder) ?? props.defaultPlaceholder ?? today(getLocalTimeZone()))
      .cycle('year', -100),

    end: props?.maxValue ?? (toRaw(props.placeholder) ?? props.defaultPlaceholder ?? today(getLocalTimeZone()))
      .cycle('year', 10),
  })
})

const [DefineMonthTemplate, ReuseMonthTemplate] = createReusableTemplate<{ date: DateValue }>()
const [DefineYearTemplate, ReuseYearTemplate] = createReusableTemplate<{ date: DateValue }>()
const [DefineGrid, ReuseGrid] = createReusableTemplate<{
  months: ReturnType<typeof createMonths>
  weekDays: string[]
  preview?: boolean
}>()

const navigation = useTemplateRef<HTMLElement>('navigation')
const monthTrack = useTemplateRef<HTMLDivElement>('monthTrack')
const forwarded = useForwardPropsEmits(delegatedProps, emits)

function previewMonths(date: DateValue, direction: -1 | 1, locale: string, weekStartsOn: NonNullable<CalendarRootProps['weekStartsOn']>, fixedWeeks: boolean) {
  const navigate = direction < 0 ? props.prevPage : props.nextPage
  const step = props.pagedNavigation ? (props.numberOfMonths ?? 1) : 1

  return createMonths({
    dateObj: navigate ? navigate(date) : date.add({ months: step * direction }),
    numberOfMonths: props.numberOfMonths,
    locale,
    weekStartsOn,
    fixedWeeks,
  })
}

function previewDayClass(day: DateValue, month: DateValue) {
  const selected = Array.isArray(props.modelValue) ? props.modelValue : [props.modelValue]
  if (selected.some(value => value && isSameDay(day, value))) {
    return 'bg-primary-container text-primary-container-foreground dark:bg-primary dark:text-primary-foreground'
  }

  if (isSameDay(day, today(getLocalTimeZone()))) return 'bg-muted text-foreground'
  if (!isSameMonth(day, month)) return 'text-muted-foreground'
}

watch(() => placeholder.value.set({ day: 1 }).toString(), resetSwipe)
onBeforeUnmount(resetSwipe)

let swipeStart: { pointerId: number, x: number, y: number, offset: number, width: number, time: number, rtl: boolean } | undefined
let suppressDayClick = false
let slideOffset = 0
let settlement: Animation | undefined

function moveTrack(offset: number) {
  slideOffset = offset
  if (monthTrack.value) monthTrack.value.style.transform = offset ? `translateX(${offset}px)` : ''
}

function resetSwipe() {
  swipeStart = undefined
  settlement?.cancel()
  settlement = undefined
  moveTrack(0)
}

function pageButton(offset: number, rtl: boolean): HTMLButtonElement | undefined {
  const page = (offset < 0) !== rtl ? 'next' : 'prev'
  const button = navigation.value?.querySelector<HTMLButtonElement>(`[data-slot="calendar-${page}-button"]`)
  if (button && !button.disabled) return button
}

function startSwipe(event: PointerEvent) {
  if (!event.isPrimary) {
    resetSwipe()
    return
  }
  if (event.button !== 0) return

  const frame = event.currentTarget as HTMLElement
  const caughtSlide = settlement && monthTrack.value
    ? monthTrack.value.getBoundingClientRect().left - frame.getBoundingClientRect().left
    : 0
  resetSwipe()
  moveTrack(caughtSlide)
  suppressDayClick = false
  swipeStart = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    offset: caughtSlide,
    width: frame.clientWidth,
    time: event.timeStamp,
    rtl: getComputedStyle(frame).direction === 'rtl',
  }
}

function trackSwipe(event: PointerEvent) {
  if (swipeStart?.pointerId !== event.pointerId) return

  const frame = event.currentTarget as HTMLElement
  const horizontal = event.clientX - swipeStart.x

  // Capture only after horizontal movement so ordinary taps still reach the day.
  if (!frame.hasPointerCapture(event.pointerId)) {
    if (Math.abs(horizontal) < 6 || Math.abs(horizontal) <= Math.abs(event.clientY - swipeStart.y)) return
    frame.setPointerCapture(event.pointerId)
  }

  const offset = Math.max(-swipeStart.width, Math.min(swipeStart.width, swipeStart.offset + horizontal))
  moveTrack(pageButton(offset, swipeStart.rtl) ? offset : offset * 0.2)
}

function endSwipe(event: PointerEvent) {
  if (swipeStart?.pointerId !== event.pointerId) return

  const start = swipeStart
  swipeStart = undefined
  const horizontal = event.clientX - start.x
  const vertical = event.clientY - start.y
  const offset = start.offset + horizontal
  const released = event.type === 'pointerup'
  const frame = event.currentTarget as HTMLElement
  const captured = frame.hasPointerCapture(event.pointerId)
  const flick = Math.abs(horizontal) >= 24 && Math.abs(horizontal) / Math.max(1, event.timeStamp - start.time) >= 0.45
  const horizontalSwipe = Math.abs(horizontal) >= Math.abs(vertical) * 1.25
  const advance = released && horizontalSwipe && (Math.abs(offset) >= start.width * 0.3 || flick)
  const button = advance ? pageButton(offset, start.rtl) : undefined

  suppressDayClick = released && (captured || start.offset !== 0 || Math.hypot(horizontal, vertical) >= 6)
  settleTrack(button ? Math.sign(offset) * start.width : 0, button)
}

function settleTrack(target: number, button?: HTMLButtonElement) {
  const track = monthTrack.value
  const reducedMotion = track?.ownerDocument.documentElement.hasAttribute('data-reduce-motion')
    || track?.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!track || slideOffset === target || reducedMotion || !track.animate) {
    button?.click()
    moveTrack(0)
    return
  }

  const animation = track.animate([
    { transform: `translateX(${slideOffset}px)` },
    { transform: `translateX(${target}px)` },
  ], { duration: 200, easing: getComputedStyle(track).getPropertyValue('--ease-out').trim() || 'ease-out', fill: 'forwards' })
  settlement = animation
  animation.onfinish = async () => {
    if (settlement !== animation) return
    button?.click()
    await nextTick()
    if (settlement === animation) resetSwipe()
  }
}

function preventSwipeClick(event: MouseEvent) {
  if (!suppressDayClick || event.detail === 0) return

  suppressDayClick = false
  event.preventDefault()
  event.stopPropagation()
}
</script>

<template>
  <DefineMonthTemplate v-slot="{ date }">
    <NativeSelect
      :model-value="date.month"
      class="min-w-20"
      aria-label="Month"
      @update:model-value="placeholder = placeholder.set({ month: Number($event) })"
    >
      <NativeSelectOption v-for="(month) in createYear({ dateObj: date })" :key="month.toString()" :value="month.month">
        {{ formatter.custom(toDate(month), { month: 'short' }) }}
      </NativeSelectOption>
    </NativeSelect>
  </DefineMonthTemplate>

  <DefineYearTemplate v-slot="{ date }">
    <NativeSelect
      :model-value="date.year"
      class="min-w-20"
      aria-label="Year"
      @update:model-value="placeholder = placeholder.set({ year: Number($event) })"
    >
      <NativeSelectOption v-for="(year) in yearRange" :key="year.toString()" :value="year.year">
        {{ formatter.custom(toDate(year), { year: 'numeric' }) }}
      </NativeSelectOption>
    </NativeSelect>
  </DefineYearTemplate>

  <DefineGrid v-slot="{ months, weekDays, preview }">
    <CalendarGrid v-for="month in months" :key="month.value.toString()">
      <CalendarGridHead>
        <CalendarGridRow>
          <CalendarHeadCell v-for="day in weekDays" :key="day">
            {{ day }}
          </CalendarHeadCell>
        </CalendarGridRow>
      </CalendarGridHead>
      <CalendarGridBody>
        <CalendarGridRow v-for="(weekDates, index) in month.rows" :key="index" class="w-full" :class="trackedDates ? 'mt-1' : 'mt-2'">
          <CalendarCell
            v-for="weekDate in weekDates"
            :key="weekDate.toString()"
            :date="weekDate"
            :class="trackedDates && 'pb-2'"
          >
            <span v-if="preview" class="inline-flex size-8 items-center justify-center rounded-full" :class="previewDayClass(weekDate, month.value)">
              {{ weekDate.day }}
            </span>
            <CalendarCellTrigger
              v-else
              :day="weekDate"
              :month="month.value"
              :aria-description="trackedDays.has(weekDate.toString()) ? 'Food or workout logged' : undefined"
            />
            <span
              v-if="trackedDays.has(weekDate.toString())"
              class="absolute inset-x-0 bottom-0.5 mx-auto size-1 rounded-full bg-foreground/75"
              aria-hidden="true"
            />
          </CalendarCell>
        </CalendarGridRow>
      </CalendarGridBody>
    </CalendarGrid>
  </DefineGrid>

  <CalendarRoot
    v-slot="{ grid, weekDays, date, locale, weekStartsOn, fixedWeeks }"
    v-bind="forwarded"
    v-model:placeholder="placeholder"
    data-slot="calendar"
    :class="cn('p-2 [--cell-radius:var(--radius-md)] [--cell-size:--spacing(7)] group/calendar bg-background in-data-[slot=card-content]:bg-transparent in-data-[slot=popover-content]:bg-transparent', props.class)"
  >
    <CalendarHeader class="pt-0">
      <nav ref="navigation" class="flex items-center gap-1 absolute top-0 inset-x-0 justify-between">
        <CalendarPrevButton>
          <slot name="calendar-prev-icon" />
        </CalendarPrevButton>
        <CalendarNextButton>
          <slot name="calendar-next-icon" />
        </CalendarNextButton>
      </nav>

      <slot name="calendar-heading" :date="date" :month="ReuseMonthTemplate" :year="ReuseYearTemplate">
        <template v-if="layout === 'month-and-year'">
          <div class="flex items-center justify-center gap-1">
            <ReuseMonthTemplate :date="date" />
            <ReuseYearTemplate :date="date" />
          </div>
        </template>
        <template v-else-if="layout === 'month-only'">
          <div class="flex items-center justify-center gap-1">
            <ReuseMonthTemplate :date="date" />
            {{ formatter.custom(toDate(date), { year: 'numeric' }) }}
          </div>
        </template>
        <template v-else-if="layout === 'year-only'">
          <div class="flex items-center justify-center gap-1">
            {{ formatter.custom(toDate(date), { month: 'short' }) }}
            <ReuseYearTemplate :date="date" />
          </div>
        </template>
        <template v-else>
          <CalendarHeading />
        </template>
      </slot>
    </CalendarHeader>

    <div
      class="mt-4 touch-pan-y touch-pinch-zoom overflow-clip"
      @pointerdown.passive="startSwipe"
      @pointermove.passive="trackSwipe"
      @pointerup="endSwipe"
      @pointercancel="endSwipe"
      @pointerleave="endSwipe"
      @click.capture="preventSwipeClick"
    >
      <div ref="monthTrack" class="relative select-none">
        <div class="flex flex-col gap-4 sm:flex-row">
          <ReuseGrid :months="grid" :week-days="weekDays" />
        </div>
        <template v-if="!disabled && grid[0]">
          <div class="pointer-events-none absolute end-full top-0 flex w-full flex-col gap-4 sm:flex-row" inert aria-hidden="true">
            <ReuseGrid :months="previewMonths(grid[0].value, -1, locale, weekStartsOn, fixedWeeks)" :week-days="weekDays" :preview="true" />
          </div>
          <div class="pointer-events-none absolute start-full top-0 flex w-full flex-col gap-4 sm:flex-row" inert aria-hidden="true">
            <ReuseGrid :months="previewMonths(grid[0].value, 1, locale, weekStartsOn, fixedWeeks)" :week-days="weekDays" :preview="true" />
          </div>
        </template>
      </div>
    </div>
  </CalendarRoot>
</template>
