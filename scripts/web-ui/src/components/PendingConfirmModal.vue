<template>
  <ModalComp
    :show="show"
    title="当前场景未就绪"
    width="420px"
    @update:show="(v) => { if (!v) emit('close') }"
  >
    <div class="pending-confirm-body">
      <p v-if="sceneFailed">
        当前场景 <strong>{{ currentProfileName }}</strong> 还有未就绪的技能
      </p>
      <div v-if="sceneFailed?.failedDelete?.length" class="pending-confirm-section">
        <div class="pending-confirm-title">🔒 删除失败（被占用）</div>
        <div v-for="name in sceneFailed.failedDelete" :key="'pd-'+name" class="pending-confirm-item">{{ name }}</div>
      </div>
      <div v-if="sceneFailed?.failedInstall?.length" class="pending-confirm-section">
        <div class="pending-confirm-title">⚠️ 安装失败</div>
        <div v-for="name in sceneFailed.failedInstall" :key="'pi-'+name" class="pending-confirm-item">{{ name }}</div>
      </div>
      <p class="pending-confirm-hint">确定要切换到其他场景吗？</p>
    </div>
    <template #footer>
      <n-button size="small" @click="emit('close')">取消</n-button>
      <n-button size="small" @click="emit('ignoreAndSwitch')">忽略并切换</n-button>
      <n-button size="small" type="primary" @click="emit('handlePending')">处理未就绪</n-button>
    </template>
  </ModalComp>
</template>

<script setup>
import ModalComp from "./ModalComp.vue";

defineProps({
  show: Boolean,
  sceneFailed: Object,
  currentProfileName: String,
});
const emit = defineEmits(["close", "ignoreAndSwitch", "handlePending"]);
</script>

<style scoped>
.pending-confirm-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pending-confirm-body p {
  margin: 0;
  font-size: 14px;
}
.pending-confirm-section {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pending-confirm-title {
  font-size: 12px;
  font-weight: 600;
}
.pending-confirm-item {
  font-size: 13px;
  padding: 2px 0 2px 12px;
  color: #555;
}
.pending-confirm-hint {
  margin-top: 4px;
  font-size: 13px;
  color: #999;
}
</style>

<style>
[data-theme="dark"] .pending-confirm-item {
  color: #b0b6cc !important;
}
[data-theme="dark"] .pending-confirm-hint {
  color: #6c7086 !important;
}
</style>
