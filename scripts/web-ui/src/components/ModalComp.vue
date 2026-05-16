<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <div v-if="show" class="modal-overlay" @click.self="onMaskClick">
        <div class="modal-card" :style="{ maxWidth: width }">
          <div class="modal-header">
            <span class="modal-title">{{ title }}</span>
            <button class="modal-close" @click="close">&times;</button>
          </div>
          <div class="modal-body">
            <slot />
          </div>
          <div v-if="$slots.footer" class="modal-footer">
            <slot name="footer" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { watch, onUnmounted } from "vue";

const props = defineProps({
  show: Boolean,
  title: { type: String, default: "" },
  width: { type: String, default: "480px" },
  maskClosable: { type: Boolean, default: true },
});

const emit = defineEmits(["update:show"]);

function close() {
  emit("update:show", false);
}

function onMaskClick() {
  if (props.maskClosable) close();
}

// Escape 关闭 + body scroll lock
let escHandler = null;
let prevOverflow = null;
watch(
  () => props.show,
  (v) => {
    if (escHandler) {
      document.removeEventListener("keydown", escHandler);
      escHandler = null;
    }
    if (v) {
      prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      escHandler = (e) => {
        if (e.key === "Escape") close();
      };
      document.addEventListener("keydown", escHandler);
    } else {
      document.body.style.overflow = prevOverflow || "";
      prevOverflow = null;
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  if (escHandler) document.removeEventListener("keydown", escHandler);
  if (prevOverflow !== null) document.body.style.overflow = prevOverflow || "";
});
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
}

.modal-card {
  width: 90%;
  background: #fff;
  border-radius: 8px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.12);
  display: flex;
  flex-direction: column;
  max-height: 85vh;
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px 0;
}

.modal-title {
  font-size: 16px;
  font-weight: 600;
  color: #333;
}

.modal-close {
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  font-size: 20px;
  line-height: 1;
  color: #999;
  cursor: pointer;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s, color 0.15s;
}

.modal-close:hover {
  background: #f0f0f0;
  color: #333;
}

.modal-body {
  padding: 16px 20px;
  overflow-y: auto;
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px 16px;
  border-top: 1px solid #f0f0f0;
}

/* fade 过渡 */
.modal-fade-enter-active {
  transition: opacity 0.2s ease;
}

.modal-fade-leave-active {
  transition: opacity 0.15s ease;
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}
</style>

<style>
[data-theme="dark"] .modal-card {
  background: #2a2a42 !important;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5) !important;
}

[data-theme="dark"] .modal-title {
  color: #e4e4ef !important;
}

[data-theme="dark"] .modal-close {
  color: #6c7086 !important;
}

[data-theme="dark"] .modal-close:hover {
  background: #323250 !important;
  color: #cdd6f4 !important;
}

[data-theme="dark"] .modal-footer {
  border-top-color: #363650 !important;
}

[data-theme="dark"] .modal-overlay {
  background: rgba(0, 0, 0, 0.65) !important;
}
</style>