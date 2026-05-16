<template>
  <ModalComp
    :show="!!siblings"
    title="同源技能更新"
    width="480px"
    :mask-closable="true"
    @update:show="(v) => { if (!v) emit('close'); }"
  >
    <div v-if="siblings" class="siblings-body">
      <p class="siblings-desc">
        <strong>{{ siblings.name }}</strong> 已更新。同仓库还有以下技能，是否一起更新？
      </p>
      <div class="siblings-list">
        <n-checkbox
          v-for="name in siblings.list"
          :key="name"
          v-model:checked="check[name]"
        >
          {{ name }}
        </n-checkbox>
      </div>
      <div class="siblings-actions">
        <n-button size="small" @click="emit('close')">跳过</n-button>
        <n-button size="small" type="primary" @click="emit('update', check)" :loading="loading">
          更新选中
        </n-button>
      </div>
    </div>
  </ModalComp>
</template>

<script setup>
import ModalComp from "./ModalComp.vue";
defineProps({
  siblings: Object,
  check: { type: Object, default: () => ({}) },
  loading: Boolean,
});
const emit = defineEmits(["close", "update"]);
</script>

<style scoped>
.siblings-body {
  min-height: 60px;
}
.siblings-desc {
  font-size: 13px;
  margin-bottom: 12px;
  line-height: 1.6;
}
.siblings-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
}
.siblings-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>

<style>
[data-theme="dark"] .siblings-desc {
  color: #cdd6f4 !important;
}
</style>
