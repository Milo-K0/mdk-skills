<template>
  <div class="status-bar">
    <div class="status-item">
      <n-icon size="18" color="#18a058">
        <CheckmarkCircleOutline />
      </n-icon>
      <span>已启用 <strong>{{ data.enabledCount }}</strong> / {{ data.totalCount }} 个技能</span>
    </div>
    <div class="status-divider" />
    <div class="status-item">
      <n-icon size="18" color="#2080f0">
        <SwapHorizontalOutline />
      </n-icon>
      <span>
        当前场景：
        <n-tag size="small" type="info">
          {{ data.activeProfile?.name || "自定义" }}
        </n-tag>
      </span>
    </div>
    <div class="status-divider" />
    <div class="status-item clickable" @click="$router.push({ name: 'ClaudeMd' })">
      <n-icon size="18" :color="data.hasClaudeMd ? '#18a058' : '#d03050'">
        <DocumentTextOutline />
      </n-icon>
      <span>CLAUDE.md {{ data.hasClaudeMd ? "已就绪" : "未创建" }}</span>
    </div>
  </div>
</template>

<script setup>
import { CheckmarkCircleOutline, SwapHorizontalOutline, DocumentTextOutline } from "@vicons/ionicons5";

defineProps({
  data: {
    type: Object,
    required: true,
  },
});
</script>

<style scoped>
.status-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 24px;
  background: #fff;
  border-bottom: 1px solid #e5e7eb;
  flex-wrap: wrap;
}

.status-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: #555;
}

.status-item.clickable {
  cursor: pointer;
}

.status-item.clickable:hover {
  color: #2080f0;
}

.status-divider {
  width: 1px;
  height: 20px;
  background: #e0e0e0;
}
</style>

<style>
[data-theme="dark"] .status-bar {
  background: #1e1e2e !important;
  border-bottom-color: #363650 !important;
}
[data-theme="dark"] .status-item {
  color: #a6adc8 !important;
}
[data-theme="dark"] .status-divider {
  background: #363650 !important;
}
</style>
