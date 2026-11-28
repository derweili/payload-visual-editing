<script setup lang="ts">
import { trackEvent } from '../analytics'

const props = withDefaults(
  defineProps<{
    href: string
    variant?: 'primary' | 'ghost'
    /** Sends a Vercel Analytics `CTA Click` event with these properties when the button is clicked. */
    trackAs?: { cta: string; location: string }
  }>(),
  { variant: 'primary' },
)

function onClick() {
  if (props.trackAs) trackEvent('CTA Click', props.trackAs)
}
</script>

<template>
  <a
    :href="href"
    :class="[
      'inline-flex h-11 items-center justify-center gap-2 rounded-md px-5 text-sm font-medium transition-all',
      variant === 'primary'
        ? 'bg-primary text-primary-foreground hover:brightness-110'
        : 'border border-border bg-card text-foreground hover:bg-muted',
    ]"
    @click="onClick"
  >
    <slot />
  </a>
</template>
