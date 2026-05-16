<template>
  <ModalComp
    :show="show"
    :title="skill?.name || '技能详情'"
    width="720px"
    :mask-closable="true"
    @update:show="(v) => !v && emit('close')"
  >
    <div class="detail-body">
      <div class="edit-panel" v-if="skill">
        <div class="edit-row">
          <span class="edit-label">版本</span>
          <n-input :value="editVersion" @update:value="emit('update:editVersion', $event)" size="small" style="width: 120px" />
          <span v-if="skill._updateCount > 0" class="update-count-hint">r{{ skill._updateCount }}</span>
        </div>
        <div class="edit-row">
          <span class="edit-label">描述</span>
          <n-input :value="editDescription" @update:value="emit('update:editDescription', $event)" type="textarea" size="small" :rows="2" />
        </div>
        <div class="edit-row">
          <span class="edit-label">标签</span>
          <n-dynamic-tags :value="editTags" @update:value="emit('update:editTags', $event)" size="small" />
        </div>
        <div class="edit-actions">
          <n-button size="small" type="primary" @click="emit('save')" :loading="saving">保存</n-button>
          <n-button size="small" type="error" @click="emit('delete')">删除技能</n-button>
        </div>

        <div v-if="source" class="source-info">
          <template v-if="source.type === 'remote'">
            <div class="source-row">
              <span class="source-label">来源</span>
              <span class="source-value">{{ sourceNames[source.url] || source.url }}</span>
            </div>
            <div class="source-row">
              <span class="source-label">拉取时间</span>
              <span class="source-value">{{ new Date(source.pulledAt).toLocaleString() }}</span>
            </div>
            <div class="source-actions">
              <n-button size="small" @click="emit('update')" :loading="updating">检查更新</n-button>
            </div>
          </template>
          <template v-else>
            <div class="source-row">
              <span class="source-label">类型</span>
              <span class="source-value local-tag">本地技能</span>
            </div>
            <div v-if="source.path" class="source-row">
              <span class="source-label">路径</span>
              <span class="source-value path-text">{{ source.path }}</span>
            </div>
            <div class="source-actions">
              <n-button size="small" @click="emit('open-dir')">打开目录</n-button>
            </div>
            <div class="local-hint">
              本地技能暂不支持远程更新。推送到 Git 仓库后可使用"拉取"功能分享给团队。
            </div>
          </template>
        </div>
        <n-divider style="margin: 12px 0" />
      </div>

      <div v-if="loading" class="detail-status">
        <n-spin />
      </div>
      <div
        v-else-if="content"
        class="markdown-content"
        v-html="rendered"
      />
      <n-empty v-else description="该技能没有 SKILL.md 文档" />
    </div>
  </ModalComp>
</template>

<script setup>
import ModalComp from "./ModalComp.vue";
defineProps({
  show: Boolean,
  skill: Object,
  loading: Boolean,
  content: String,
  rendered: String,
  editVersion: String,
  editDescription: String,
  editTags: Array,
  saving: Boolean,
  source: Object,
  updating: Boolean,
  sourceNames: { type: Object, default: () => ({}) },
});
const emit = defineEmits(["close", "save", "delete", "update", "open-dir", "update:editVersion", "update:editDescription", "update:editTags"]);
</script>

<style scoped>
.detail-body {
  max-height: 65vh;
  overflow-y: auto;
}
.detail-status {
  display: flex;
  justify-content: center;
  padding: 40px 0;
}
.edit-panel {
  margin-bottom: 4px;
}
.edit-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 10px;
}
.edit-label {
  width: 50px;
  font-size: 13px;
  color: #888;
  line-height: 30px;
  flex-shrink: 0;
}
.update-count-hint {
  font-size: 12px;
  color: #e68a00;
  font-family: monospace;
  margin-left: 8px;
}
.edit-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.source-info {
  margin-bottom: 4px;
}
.source-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
  font-size: 13px;
}
.source-label {
  width: 70px;
  color: #888;
  flex-shrink: 0;
}
.source-value {
  word-break: break-all;
}
.local-tag {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 3px;
  font-size: 12px;
  background: #e8f5e9;
  color: #2e7d32;
}
.path-text {
  font-family: monospace;
  font-size: 12px;
  color: #666;
}
.source-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}
.local-hint {
  margin-top: 8px;
  font-size: 12px;
  color: #999;
  line-height: 1.5;
  padding: 8px;
  background: rgba(0, 0, 0, 0.02);
  border-radius: 4px;
}
</style>

<style>
[data-theme="dark"] .edit-label,
[data-theme="dark"] .source-label {
  color: #9399b2 !important;
}
[data-theme="dark"] .update-count-hint {
  color: #fbbf24 !important;
}
[data-theme="dark"] .source-value {
  color: #cdd6f4 !important;
}
[data-theme="dark"] .local-tag {
  background: rgba(74, 222, 128, 0.15) !important;
  color: #4ade80 !important;
}
[data-theme="dark"] .local-hint {
  color: #6c7086 !important;
  background: rgba(255, 255, 255, 0.03) !important;
}
[data-theme="dark"] .path-text {
  color: #a6adc8 !important;
}
</style>
