<template>
  <div class="flex flex-col items-center gap-2">
    <img v-if="dataUrl" :src="dataUrl" :alt="$t('item.showQr')" class="size-48 rounded-[var(--radius-card)]" />
    <p class="text-[13px] text-tertiary">{{ ssid }}</p>
  </div>
</template>

<script setup lang="ts">
import QRCode from 'qrcode'

const props = defineProps<{ ssid: string; password: string; security: string }>()

const dataUrl = ref('')

/** Escapes the characters that are structural in a WIFI: payload. */
function escapeValue(value: string): string {
  return value.replace(/([\;,:"])/g, '\\$1')
}

async function render() {
  if (!props.ssid) {
    dataUrl.value = ''
    return
  }
  const type = props.security === 'nopass' ? 'nopass' : props.security || 'WPA'
  const payload = `WIFI:T:${type};S:${escapeValue(props.ssid)};P:${escapeValue(props.password)};;`
  // Rendered locally into a data URL — no request, and the password never
  // reaches a QR service.
  dataUrl.value = await QRCode.toDataURL(payload, { margin: 1, width: 384 })
}

onMounted(render)
watch(() => [props.ssid, props.password, props.security], render)
</script>
