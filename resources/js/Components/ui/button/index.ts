import type { VariantProps } from 'class-variance-authority'
import { cva } from 'class-variance-authority'

export { default as Button } from './Button.vue'

export const buttonVariants = cva(
  'aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 rounded-xl border border-transparent bg-clip-padding text-sm font-medium shadow-none group/button inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap outline-none select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        outline: 'bg-muted text-foreground hover:bg-secondary aria-expanded:bg-secondary aria-expanded:text-foreground',
        secondary: 'bg-muted text-foreground hover:bg-secondary aria-expanded:bg-secondary aria-expanded:text-foreground',
        ghost: 'hover:bg-muted hover:text-foreground dark:hover:bg-muted/50 aria-expanded:bg-muted aria-expanded:text-foreground',
        destructive: 'bg-destructive/10 hover:bg-destructive/20 dark:bg-destructive/20 text-destructive dark:hover:bg-destructive/30',
        'destructive-solid': 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
        link: 'text-link underline-offset-4 hover:underline',
        /** Camera and scanner chrome sitting on a dark photo surface. */
        inverse: 'bg-card text-foreground hover:bg-muted',
        surface: 'bg-muted text-foreground hover:bg-secondary',
      },
      size: {
        'default': 'h-12 px-5 py-3 has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4',
        'xs': 'h-8 gap-1 px-3 text-xs has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        'sm': 'h-11 gap-1.5 px-4 text-sm',
        'lg': 'h-14 gap-1.5 px-4 text-base',
        'icon': 'size-12 rounded-full',
        'icon-xs': 'size-8 rounded-full',
        'icon-sm': 'size-9 rounded-full',
        'icon-lg': 'size-14 rounded-full',
        'nav': 'min-h-12 flex-col gap-0.5 px-1 py-1.5 text-xs font-semibold tracking-wide',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)
export type ButtonVariants = VariantProps<typeof buttonVariants>
