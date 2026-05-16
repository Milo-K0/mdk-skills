<template>
  <ModalComp
    :show="show"
    title="从远程仓库拉取"
    width="600px"
    :mask-closable="true"
    @update:show="onShowChange"
  >
    <div class="pull-modal-body">
      <div class="pull-input-row">
        <n-input v-model:value="pullUrl" placeholder="输入 GitHub 仓库地址..." size="small" @keyup.enter="handlePreview" />
        <n-button size="small" type="primary" @click="handlePreview" :loading="previewing">预览</n-button>
        <n-button size="small" @click="toggleSourceManager">管理源</n-button>
      </div>

      <div v-if="showSourceManager" class="source-manager">
        <div class="source-manager-header">
          <span class="source-manager-title">远程源别名</span>
          <n-button size="tiny" text @click="showSourceManager = false">关闭</n-button>
        </div>
        <div class="source-manager-list">
          <div v-for="url in knownUrlsList" :key="url" class="source-manager-row">
            <span class="source-manager-url" :title="url">{{ url }}</span>
            <n-input v-model:value="editSourceNames[url]" placeholder="输入别名..." size="tiny" style="width:180px" clearable />
          </div>
          <div v-if="knownUrlsList.length === 0" class="source-manager-empty">暂无已拉取的远程源</div>
        </div>
        <div class="source-manager-actions">
          <n-button size="small" type="primary" @click="doSaveSourceNames" :loading="savingSourceNames">保存</n-button>
        </div>
      </div>

      <div v-if="pullError" class="pull-error">
        <n-alert type="error" :bordered="false" closable @close="pullError = ''">{{ pullError }}</n-alert>
      </div>

      <div v-if="previewing" class="pull-status">
        <n-spin size="small" />
        <span>正在获取远程技能列表...</span>
      </div>

      <div v-if="previewDone && !pulling && !pullResult" class="preview-result">
        <div class="preview-info">
          发现 <strong>{{ previewSkillList.length }}</strong> 个技能：
          <n-button size="tiny" text @click="togglePullAll">全选/取消</n-button>
        </div>
        <n-input
          v-model:value="pullSearch"
          placeholder="搜索技能..."
          size="small"
          clearable
          class="pull-search-input"
        />
        <div class="preview-list">
          <n-checkbox
            v-for="name in filteredPullSkills"
            :key="name"
            v-model:checked="pullCheck[name]"
          >
            {{ name }}
            <n-tag v-if="existingSkillNames.has(name)" size="tiny" type="success" :bordered="false" class="installed-tag">已安装</n-tag>
          </n-checkbox>
        </div>
        <div class="preview-actions">
          <n-button size="small" @click="onCancel">取消</n-button>
          <n-button size="small" type="primary" @click="handlePull" :loading="pulling" :disabled="selectedPullCount === 0">
            拉取选中 ({{ selectedPullCount }})
          </n-button>
        </div>
      </div>

      <div v-if="pulling" class="pull-status">
        <n-spin size="small" />
        <span>正在拉取选中技能...</span>
      </div>

      <div v-if="pullResult" class="pull-result">
        <div class="pull-result-line">
          <span class="pull-result-label">已导入：</span>
          <n-tag v-for="name in pullResult.imported" :key="name" size="small" type="success" style="margin: 2px">{{ name }}</n-tag>
        </div>
        <div v-if="pullResult.skipped?.length" class="pull-result-line">
          <span class="pull-result-label">跳过：</span>
          <n-tag v-for="name in pullResult.skipped" :key="name" size="small" style="margin: 2px">{{ name }}</n-tag>
          <span class="pull-result-hint">（无 SKILL.md）</span>
        </div>
        <div class="preview-actions" style="margin-top: 12px;">
          <n-button size="small" type="primary" @click="emit('close')">完成</n-button>
        </div>
      </div>
    </div>
  </ModalComp>
</template>

<script setup>
import { watch } from "vue";
import ModalComp from "./ModalComp.vue";
import { cancelPull, cancelTask } from "../api/skills";
import { useSkillPull } from "../composables/useSkillPull";
import { useSourceAlias } from "../composables/useSourceAlias";

const props = defineProps({
  show: Boolean,
  existingSkillNames: { type: Set, default: () => new Set() },
});
const emit = defineEmits(["close", "refresh"]);

const {
  pullUrl, previewing, previewDone, previewSkillList,
  pullCheck, pulling, pullResult, pullError, pullSearch,
  selectedPullCount, filteredPullSkills,
  openPullModal, togglePullAll, handlePreview, handlePull,
} = useSkillPull({ onComplete: () => emit("refresh") });

const {
  showSourceManager, knownUrlsList,
  editSourceNames, savingSourceNames,
  toggleSourceManager, doSaveSourceNames, loadSourceNames,
} = useSourceAlias();

watch(() => props.show, (v) => {
  if (v) openPullModal(loadSourceNames);
});

function onShowChange(v) {
  if (!v) {
    cancelTask();
    cancelPull(pullUrl.value).catch(() => {});
    emit("close");
  }
}

function onCancel() {
  emit("close");
}
</script>

<style scoped>
.pull-modal-body {
  min-height: 100px;
}
.pull-input-row {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}
.pull-input-row .n-input {
  flex: 1;
}
.pull-status {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 24px 0;
  justify-content: center;
  color: #666;
  font-size: 13px;
}
.preview-result {
  margin-top: 8px;
}
.pull-search-input {
  margin-bottom: 8px;
}
.preview-info {
  font-size: 13px;
  margin-bottom: 10px;
  color: #555;
  display: flex;
  align-items: center;
  gap: 8px;
}
.preview-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 6px;
  margin-bottom: 14px;
  padding: 10px;
  background: rgba(0, 0, 0, 0.02);
  border-radius: 6px;
  max-height: 300px;
  overflow-y: auto;
}
.preview-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.pull-error {
  margin-bottom: 8px;
}
.pull-result {
  margin-top: 8px;
}
.pull-result-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 8px;
  font-size: 13px;
}
.pull-result-label {
  color: #888;
  flex-shrink: 0;
}
.pull-result-hint {
  color: #999;
  font-size: 12px;
}
.installed-tag {
  margin-left: 4px;
}
.source-manager {
  margin-top: 8px;
  padding: 10px;
  background: rgba(0, 0, 0, 0.02);
  border-radius: 6px;
}
.source-manager-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.source-manager-title {
  font-size: 13px;
  font-weight: 600;
}
.source-manager-list {
  max-height: 240px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.source-manager-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.source-manager-url {
  font-size: 11px;
  font-family: monospace;
  color: #888;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.source-manager-empty {
  font-size: 12px;
  color: #999;
  padding: 12px 0;
  text-align: center;
}
.source-manager-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}
</style>

<style>
[data-theme="dark"] .preview-info {
  color: #a6adc8 !important;
}
[data-theme="dark"] .pull-status {
  color: #a6adc8 !important;
}
[data-theme="dark"] .pull-result-hint {
  color: #6c7086 !important;
}
[data-theme="dark"] .pull-result-label {
  color: #9399b2 !important;
}
[data-theme="dark"] .preview-list {
  background: rgba(255, 255, 255, 0.03) !important;
}
[data-theme="dark"] .source-manager {
  background: rgba(255, 255, 255, 0.03) !important;
}
[data-theme="dark"] .source-manager-url {
  color: #6c7086 !important;
}
[data-theme="dark"] .source-manager-title {
  color: #e4e4ef !important;
}
</style>
