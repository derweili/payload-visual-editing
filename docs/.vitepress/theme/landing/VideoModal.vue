<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { trackEvent } from '../analytics'

const props = defineProps<{ videoId: string; title: string }>()

const YOUTUBE_ORIGIN = 'https://www.youtube-nocookie.com'

const dialog = ref<HTMLDialogElement>()
const iframe = ref<HTMLIFrameElement>()
// The iframe only exists while the modal is open: no YouTube request on page load,
// and closing the modal stops playback.
const open = ref(false)

// `enablejsapi` makes the player report its state via postMessage (see onPlayerMessage).
const embed = () =>
  `${YOUTUBE_ORIGIN}/embed/${props.videoId}?autoplay=1&rel=0&modestbranding=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`

// Each opening of the modal reports `play` and `complete` at most once.
let reported = new Set<string>()

function show() {
  reported = new Set()
  open.value = true
  dialog.value?.showModal()
}

function close() {
  dialog.value?.close()
}

/** Clicks on the backdrop land on the <dialog> itself. */
function onBackdrop(event: MouseEvent) {
  if (event.target === dialog.value) close()
}

/** Asks the player to send its state changes to this window. */
function onIframeLoad() {
  iframe.value?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), YOUTUBE_ORIGIN)
}

/** YouTube player states: 1 = playing, 0 = ended. */
function onPlayerMessage(event: MessageEvent) {
  if (event.origin !== YOUTUBE_ORIGIN || event.source !== iframe.value?.contentWindow) return
  let data: { event?: string; info?: unknown }
  try {
    data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
  } catch {
    return
  }
  const state =
    data.event === 'onStateChange'
      ? data.info
      : data.event === 'infoDelivery' && data.info && typeof data.info === 'object'
        ? (data.info as { playerState?: number }).playerState
        : undefined
  const action = state === 1 ? 'play' : state === 0 ? 'complete' : undefined
  if (!action || reported.has(action)) return
  reported.add(action)
  trackEvent('Demo Video', { action })
}

onMounted(() => window.addEventListener('message', onPlayerMessage))
onBeforeUnmount(() => window.removeEventListener('message', onPlayerMessage))

defineExpose({ show, close })
</script>

<template>
  <dialog
    ref="dialog"
    :aria-label="title"
    class="pve-video-modal m-auto w-[min(64rem,calc(100vw-2rem))] max-w-none overflow-visible bg-transparent p-0 text-foreground"
    @click="onBackdrop"
    @close="open = false"
  >
    <div class="relative">
      <button
        type="button"
        aria-label="Close video"
        class="absolute -top-11 right-0 inline-flex size-9 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        @click="close"
      >
        <X class="size-4" />
      </button>
      <div class="aspect-video overflow-hidden rounded-xl border border-border bg-black shadow-2xl">
        <iframe
          v-if="open"
          ref="iframe"
          :src="embed()"
          :title="title"
          class="size-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerpolicy="strict-origin-when-cross-origin"
          allowfullscreen
          @load="onIframeLoad"
        />
      </div>
    </div>
  </dialog>
</template>

<style>
.pve-video-modal::backdrop {
  background: rgb(0 0 0 / 0.75);
  backdrop-filter: blur(4px);
}
</style>
