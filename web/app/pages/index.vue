<template>
  <div class="flex min-h-dvh items-center justify-center">
    <p class="text-sm text-tertiary">{{ $t('common.loading') }}</p>
  </div>
</template>

<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useVaultStore } from '~/stores/vault'

const auth = useAuthStore()
const vault = useVaultStore()
const router = useRouter()

onMounted(async () => {
  const signedIn = await auth.restore()
  if (!signedIn) return void router.replace('/login')
  // A live session does not mean an unlocked vault: the key lives only in
  // memory, so a reload always lands on the unlock screen.
  void router.replace(vault.unlocked ? '/vault' : '/unlock')
})
</script>
