<template>
  <form class="flex flex-col gap-4" @submit.prevent="save">
    <BaseInput v-model="draft.title" :label="$t('item.title')" required autofocus />

    <template v-for="field in fields" :key="field.key">
      <div v-if="field.kind === 'url-list'" class="flex flex-col gap-2">
        <span class="text-[13px] font-medium text-secondary">{{ $t(field.labelKey) }}</span>
        <div v-for="(url, index) in urlList" :key="index" class="flex items-center gap-2">
          <BaseInput
            :model-value="url"
            :ltr="true"
            class="flex-1"
            inputmode="url"
            @update:model-value="(value) => setUrl(index, value)"
          />
          <button
            type="button"
            class="rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-bad"
            :aria-label="$t('common.remove')"
            @click="removeUrl(index)"
          >
            <Minus :size="14" />
          </button>
        </div>
        <BaseButton size="sm" variant="ghost" class="self-start" @click="addUrl">
          {{ $t('item.addUrl') }}
        </BaseButton>
      </div>

      <label v-else-if="field.kind === 'select'" class="flex flex-col gap-1.5">
        <span class="text-[13px] font-medium text-secondary">{{ $t(field.labelKey) }}</span>
        <select
          :value="stringValue(field.key)"
          class="rounded-[var(--radius-control)] border border-subtle bg-surface px-2.5 py-1.5 text-sm text-primary"
          @change="setValue(field.key, ($event.target as HTMLSelectElement).value)"
        >
          <option value="">{{ $t('common.none') }}</option>
          <option v-for="option in field.options" :key="option" :value="option">{{ option }}</option>
        </select>
      </label>

      <label v-else-if="field.kind === 'multiline'" class="flex flex-col gap-1.5">
        <span class="text-[13px] font-medium text-secondary">{{ $t(field.labelKey) }}</span>
        <textarea
          :value="stringValue(field.key)"
          rows="4"
          :dir="field.ltr ? 'ltr' : 'auto'"
          :class="[
            'rounded-[var(--radius-control)] border border-subtle bg-surface px-2.5 py-1.5 text-sm text-primary',
            field.ltr ? 'secret-text' : 'bidi-auto'
          ]"
          @input="setValue(field.key, ($event.target as HTMLTextAreaElement).value)"
        />
      </label>

      <BaseInput
        v-else-if="field.kind === 'date'"
        :model-value="toInputDate(stringValue(field.key))"
        :label="$t(field.labelKey)"
        type="date"
        :ltr="true"
        @update:model-value="(value) => setValue(field.key, value)"
      />

      <BaseInput
        v-else-if="field.kind === 'card-number'"
        :model-value="stringValue(field.key)"
        :label="$t(field.labelKey)"
        :error="cardError"
        :ltr="true"
        inputmode="numeric"
        @update:model-value="(value) => setValue(field.key, formatCardNumber(value))"
      />

      <BaseInput
        v-else-if="field.kind === 'secret' || field.kind === 'totp'"
        :model-value="stringValue(field.key)"
        :label="$t(field.labelKey)"
        :type="visible[field.key] ? 'text' : 'password'"
        :ltr="true"
        autocomplete="new-password"
        @update:model-value="(value) => setValue(field.key, value)"
      >
        <template #trailing>
          <button
            type="button"
            class="rounded p-1 text-tertiary hover:text-primary"
            :aria-label="visible[field.key] ? $t('common.hide') : $t('common.show')"
            @click="visible[field.key] = !visible[field.key]"
          >
            <EyeOff v-if="visible[field.key]" :size="13" />
            <Eye v-else :size="13" />
          </button>
          <button
            v-if="field.key === 'password'"
            type="button"
            class="rounded p-1 text-tertiary hover:text-primary"
            :aria-label="$t('generator.title')"
            @click="generatorOpen = true"
          >
            <Wand :size="13" />
          </button>
        </template>
      </BaseInput>

      <BaseInput
        v-else
        :model-value="stringValue(field.key)"
        :label="$t(field.labelKey)"
        :ltr="field.ltr"
        @update:model-value="(value) => setValue(field.key, value)"
      />
    </template>

    <PasswordStrengthMeter
      v-if="hasPasswordField"
      :password="stringValue('password')"
      :user-inputs="[draft.title]"
    />

    <label class="flex flex-col gap-1.5">
      <span class="text-[13px] font-medium text-secondary">{{ $t('item.notes') }}</span>
      <textarea
        v-model="draft.notes"
        rows="4"
        dir="auto"
        class="bidi-plaintext rounded-[var(--radius-control)] border border-subtle bg-surface px-2.5 py-1.5 text-sm text-primary"
      />
    </label>

    <section class="flex flex-col gap-2">
      <span class="text-[13px] font-medium text-secondary">{{ $t('item.customFields') }}</span>
      <div
        v-for="(custom, index) in draft.customFields"
        :key="index"
        class="flex flex-wrap items-end gap-2"
      >
        <BaseInput
          v-model="custom.name"
          :label="$t('item.fieldName')"
          class="min-w-32 flex-1"
        />
        <label class="flex flex-col gap-1.5">
          <span class="text-[13px] font-medium text-secondary">{{ $t('item.fieldType') }}</span>
          <select
            v-model="custom.type"
            class="rounded-[var(--radius-control)] border border-subtle bg-surface px-2.5 py-1.5 text-sm text-primary"
          >
            <option v-for="kind in CUSTOM_FIELD_TYPES" :key="kind" :value="kind">
              {{ $t(`item.fieldTypes.${kind}`) }}
            </option>
          </select>
        </label>
        <BaseInput
          v-model="custom.value"
          :label="$t('common.select')"
          :ltr="custom.type === 'hidden'"
          :type="custom.type === 'hidden' ? 'password' : custom.type === 'date' ? 'date' : 'text'"
          class="min-w-32 flex-1"
        />
        <button
          type="button"
          class="mb-1.5 rounded-[var(--radius-control)] p-1.5 text-tertiary hover:bg-hover hover:text-bad"
          :aria-label="$t('common.remove')"
          @click="draft.customFields.splice(index, 1)"
        >
          <Minus :size="14" />
        </button>
      </div>
      <BaseButton size="sm" variant="ghost" class="self-start" @click="addCustomField">
        {{ $t('item.addCustomField') }}
      </BaseButton>
    </section>

    <div class="flex items-center gap-2">
      <BaseButton type="submit" variant="primary" :loading="saving">
        {{ $t('common.save') }}
      </BaseButton>
      <BaseButton variant="ghost" @click="$emit('cancel')">{{ $t('common.cancel') }}</BaseButton>
    </div>

    <SheetModal :open="generatorOpen" :title="$t('generator.title')" @close="generatorOpen = false">
      <PasswordGenerator show-use-button @use="applyGenerated" />
    </SheetModal>
  </form>
</template>

<script setup lang="ts">
import { Eye, EyeOff, Minus, Wand } from '@lucide/vue'

import { formatCardNumber, isPlausibleCardNumber } from '~/lib/card'
import { toInputDate } from '~/lib/dates'
import { TYPE_FIELDS, emptyItemData, type ItemData, type ItemType } from '~/lib/item'

const props = defineProps<{ type: ItemType; modelValue?: ItemData; saving?: boolean }>()
const emit = defineEmits<{ save: [ItemData]; cancel: [] }>()

const { t } = useI18n()

const CUSTOM_FIELD_TYPES = ['text', 'hidden', 'boolean', 'date', 'linked'] as const

const draft = reactive<ItemData>(
  structuredClone(toRaw(props.modelValue ?? emptyItemData(props.type))) as ItemData
)

const visible = reactive<Record<string, boolean>>({})
const generatorOpen = ref(false)

const fields = computed(() => TYPE_FIELDS[props.type])
const hasPasswordField = computed(() =>
  fields.value.some((field) => field.key === 'password')
)

const record = computed(() => draft as unknown as Record<string, unknown>)

function stringValue(key: string): string {
  const value = record.value[key]
  return typeof value === 'string' ? value : ''
}

function setValue(key: string, value: string) {
  record.value[key] = value
}

const urlList = computed<string[]>(() => {
  const value = record.value.urls
  return Array.isArray(value) ? (value as string[]) : []
})

function setUrl(index: number, value: string) {
  const list = [...urlList.value]
  list[index] = value
  record.value.urls = list
}

function addUrl() {
  record.value.urls = [...urlList.value, '']
}

function removeUrl(index: number) {
  record.value.urls = urlList.value.filter((_, position) => position !== index)
}

function addCustomField() {
  draft.customFields.push({ name: '', type: 'text', value: '' })
}

const cardError = computed(() => {
  if (props.type !== 'card') return ''
  const number = stringValue('cardNumber')
  if (!number || isPlausibleCardNumber(number)) return ''
  return t('errors.generic')
})

function applyGenerated(password: string) {
  setValue('password', password)
  draft.secretUpdatedAt = new Date().toISOString()
  generatorOpen.value = false
}

function save() {
  const previous = props.modelValue as Record<string, unknown> | undefined
  if (!previous || previous.password !== record.value.password) {
    draft.secretUpdatedAt = new Date().toISOString()
  }
  draft.customFields = draft.customFields.filter((field) => field.name.trim().length > 0)
  emit('save', structuredClone(toRaw(draft)) as ItemData)
}
</script>
