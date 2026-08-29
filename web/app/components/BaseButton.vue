<template>
  <button
    :type="type"
    :class="[
      'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] font-medium',
      'transition-[transform,background-color,border-color] duration-[var(--duration-fast)]',
      'ease-[var(--ease-spring)] active:scale-[0.97] disabled:opacity-45',
      'disabled:pointer-events-none focus-visible:outline-2',
      sizeClasses,
      variantClasses
    ]"
    :disabled="disabled || loading"
    v-bind="$attrs"
  >
    <span v-if="loading" class="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
    <slot />
  </button>
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
    size?: 'sm' | 'md'
    type?: 'button' | 'submit'
    disabled?: boolean
    loading?: boolean
  }>(),
  { variant: 'secondary', size: 'md', type: 'button', disabled: false, loading: false }
)

const sizeClasses = computed(() =>
  props.size === 'sm' ? 'h-7 px-2.5 text-[13px]' : 'h-9 px-3.5 text-sm'
)

// A soft top highlight and a one-pixel inner line is what makes a macOS
// button read as a physical control rather than a coloured rectangle.
const variantClasses = computed(() => {
  switch (props.variant) {
    case 'primary':
      return [
        'bg-brand text-on-brand border border-transparent',
        'shadow-[inset_0_1px_0_rgb(255_255_255/0.22),var(--shadow-soft)]',
        'bg-linear-to-b from-[color-mix(in_oklab,var(--color-accent)_92%,white)] to-brand'
      ].join(' ')
    case 'danger':
      return 'bg-bad text-on-brand border border-transparent shadow-[inset_0_1px_0_rgb(255_255_255/0.2)]'
    case 'ghost':
      return 'bg-transparent text-secondary hover:bg-hover border border-transparent'
    default:
      return 'bg-surface text-primary border border-subtle hover:bg-hover shadow-[var(--shadow-soft)]'
  }
})
</script>
