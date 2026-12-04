<script setup lang="ts">
import type { SelectItemProps } from 'reka-ui'

import type { HTMLAttributes } from 'vue'
import {PhCheck as CheckIcon} from '@phosphor-icons/vue'
import { reactiveOmit } from '@vueuse/core'
import {
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  useForwardProps,
} from 'reka-ui'
import { cn } from '@/lib/utils'

const props = defineProps<SelectItemProps & { class?: HTMLAttributes['class'] }>()

const delegatedProps = reactiveOmit(props, 'class')

const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <SelectItem
    data-slot="select-item"
    v-bind="forwardedProps"
    :class="
      cn(
        'data-highlighted:bg-muted data-highlighted:text-foreground gap-0.5 min-h-11 rounded-xl py-2.5 pr-9 pl-3 text-sm font-medium [&_svg:not([class*=size-])]:size-4 relative flex w-full cursor-default outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
        $slots.description ? 'flex-col items-start' : 'items-center',
        props.class,
      )
    "
  >
    <span
      class="pointer-events-none absolute right-2 flex size-4 items-center justify-center"
      :class="$slots.description ? 'top-3.5' : ''"
    >
      <SelectItemIndicator>
        <slot name="indicator-icon">
          <CheckIcon weight="regular" class="pointer-events-none" />
        </slot>
      </SelectItemIndicator>
    </span>

    <SelectItemText>
      <slot />
    </SelectItemText>
    <span v-if="$slots.description" class="text-xs text-muted-foreground">
      <slot name="description" />
    </span>
  </SelectItem>
</template>
