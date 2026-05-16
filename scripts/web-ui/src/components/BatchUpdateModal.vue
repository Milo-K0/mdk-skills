<template>
  <ModalComp
    :show="show"
    :title="title"
    width="480px"
    :mask-closable="phase !== 'executing'"
    @update:show="(v) => { if (!v) emit('close'); }"
  >
    <div class="batch-modal-body">
      <template v-if="phase === 'confirm'">
        <p class="batch-desc">确定更新 "{{ group?.url }}" 下的 {{ group?.skills?.length }} 个技能吗？</p>
        <div class="batch-actions">
          <n-button size="small" @click="emit('close')">取消</n-button>
          <n-button size="small" type="primary" @click="emit('confirm')">开始更新</n-button>
        </div>
      </template>
      <template v-if="phase === 'executing'">
        <div class="batch-executing">
          <n-spin size="small" />
          <span>正在更新，请稍候...</span>
        </div>
      </template>
      <template v-if="phase === 'done'">
        <div class="batch-result" v-if="result">
          <div v-if="result.updated?.length > 0" class="batch-result-line">
            <span class="batch-result-label">已更新：</span>
            <n-tag v-for="name in result.updated" :key="name" size="small" type="success">{{ name }}</n-tag>
          </div>
          <div v-if="result.unchanged?.length > 0" class="batch-result-line">
            <span class="batch-result-label">已是最新：</span>
            <n-tag v-for="name in result.unchanged" :key="name" size="small">{{ name }}</n-tag>
          </div>
          <div v-if="result.notFound?.length > 0" class="batch-result-line">
            <span class="batch-result-label">未找到：</span>
            <n-tag v-for="name in result.notFound" :key="name" size="small" type="warning">{{ name }}</n-tag>
          </div>
        </div>
        <div class="batch-actions">
          <n-button size="small" type="primary" @click="emit('close')">完成</n-button>
        </div>
      </template>
      <template v-if="phase === 'error'">
        <n-alert type="error" :bordered="false">{{ error }}</n-alert>
        <div class="batch-actions" style="margin-top: 12px;">
          <n-button size="small" type="primary" @click="emit('close')">关闭</n-button>
        </div>
      </template>
    </div>
  </ModalComp>
</template>

<script setup>
import ModalComp from "./ModalComp.vue";
import { computed } from "vue";

const props = defineProps({
  show: Boolean,
  phase: { type: String, default: "confirm" },
  group: Object,
  result: Object,
  error: String,
});
defineEmits(["close", "confirm"]);

const title = computed(() => {
  switch (props.phase) {
    case "confirm": return "批量更新确认";
    case "executing": return "正在更新...";
    case "done": return "更新完成";
    case "error": return "更新失败";
    default: return "批量更新";
  }
});
</script>

<style scoped>
.batch-modal-body {
  min-height: 60px;
}
.batch-desc {
  font-size: 13px;
  line-height: 1.6;
  margin-bottom: 16px;
}
.batch-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.batch-executing {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 24px 0;
  justify-content: center;
  color: #666;
  font-size: 13px;
}
.batch-result {
  margin-bottom: 16px;
}
.batch-result-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
  font-size: 13px;
}
.batch-result-label {
  color: #888;
  flex-shrink: 0;
}
</style>

<style>
[data-theme="dark"] .batch-executing {
  color: #a6adc8 !important;
}
[data-theme="dark"] .batch-desc {
  color: #cdd6f4 !important;
}
[data-theme="dark"] .batch-result-label {
  color: #9399b2 !important;
}
</style>
