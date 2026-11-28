<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { ref } from 'vue'

const props = defineProps<{ videoId: string; title: string }>()

const dialog = ref<HTMLDialogElement>()
// The iframe only exists while the modal is open: no YouTube request on page load,
// and closing the modal stops playback.
const open = ref(false)

const embed = () =>
  `https://www.youtube-nocookie.com/embed/${props.videoId}?autoplay=1&rel=0&modestbranding=1`

function show() {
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
          :src="embed()"
          :title="title"
          class="size-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerpolicy="strict-origin-when-cross-origin"
          allowfullscreen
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
