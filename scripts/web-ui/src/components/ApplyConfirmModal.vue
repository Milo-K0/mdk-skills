<template>
  <ModalComp
    :show="show"
    :title="applyState === 'executing' ? '正在切换场景' : applyState === 'failed' ? '切换未完成' : '确认切换场景'"
    width="540px"
    :mask-closable="false"
    @update:show="(v) => { if (!v && applyState !== 'executing') emit('close') }"
  >
    <!-- 状态：diff 预览 -->
    <div v-if="applyState === 'preview' && targetProfile" class="diff-preview">
      <p class="diff-hint">
        从 <strong>{{ currentProfileName }}</strong> 切换到
        <strong>{{ targetProfile.name }}</strong>
      </p>
      <div v-if="diffResult.added.length > 0" class="diff-section">
        <div class="diff-label added-label">
          <n-icon size="16" color="#18a058"><AddOutline /></n-icon>
          <span>新增（{{ diffResult.added.length }}）</span>
        </div>
        <div class="diff-tags">
          <n-tag
            v-for="name in diffResult.added"
            :key="name"
            size="tiny"
            type="success"
            :bordered="false"
          >
            {{ name }}
          </n-tag>
        </div>
      </div>
      <div v-if="diffResult.removed.length > 0" class="diff-section">
        <div class="diff-label removed-label">
          <n-icon size="16" color="#d03050"><TrashOutline /></n-icon>
          <span>移除（{{ diffResult.removed.length }}）</span>
        </div>
        <div class="diff-tags">
          <n-tag
            v-for="name in diffResult.removed"
            :key="name"
            size="tiny"
            type="error"
            :bordered="false"
          >
            {{ name }}
          </n-tag>
        </div>
      </div>
      <div v-if="diffResult.kept.length > 0" class="diff-section">
        <div class="diff-label kept-label">
          <n-icon size="16" color="#999"><CheckmarkOutline /></n-icon>
          <span>不变（{{ diffResult.kept.length }}）</span>
        </div>
        <div class="diff-tags">
          <n-tag
            v-for="name in diffResult.kept"
            :key="name"
            size="tiny"
            :bordered="false"
          >
            {{ name }}
          </n-tag>
        </div>
      </div>
    </div>

    <!-- 状态：执行中 -->
    <div v-if="applyState === 'executing'" class="executing-state">
      <div class="executing-spinner">
        <n-spin size="large" />
      </div>
      <p class="executing-text">正在切换到「{{ targetProfile?.name }}」...</p>
      <p class="executing-hint">处理中，请稍候</p>
    </div>

    <!-- 状态：失败详情 -->
    <div v-if="applyState === 'failed'" class="diff-preview">
      <p class="diff-hint">
        切换到 <strong>{{ targetProfile?.name }}</strong> 时部分技能未能处理
      </p>
      <div v-if="diffResult.added.length > 0" class="diff-section">
        <div class="diff-label added-label">
          <n-icon size="16" color="#18a058"><AddOutline /></n-icon>
          <span>新增（{{ diffResult.added.length }}）</span>
        </div>
        <div class="diff-tags">
          <n-tag
            v-for="name in diffResult.added"
            :key="name"
            size="tiny"
            type="success"
            :bordered="false"
          >
            {{ name }}
          </n-tag>
        </div>
      </div>
      <div v-if="diffResult.removed.length > 0" class="diff-section">
        <div class="diff-label removed-label">
          <n-icon size="16" color="#d03050"><TrashOutline /></n-icon>
          <span>移除（{{ diffResult.removed.length }}）</span>
        </div>
        <div class="diff-tags">
          <n-tag
            v-for="name in diffResult.removed"
            :key="name"
            size="tiny"
            type="error"
            :bordered="false"
          >
            {{ name }}<span v-if="failedDelete.includes(name)" class="fail-marker" title="删除失败（被占用）">🔒</span>
          </n-tag>
        </div>
      </div>
      <div v-if="diffResult.kept.length > 0" class="diff-section">
        <div class="diff-label kept-label">
          <n-icon size="16" color="#999"><CheckmarkOutline /></n-icon>
          <span>不变（{{ diffResult.kept.length }}）</span>
        </div>
        <div class="diff-tags">
          <n-tag
            v-for="name in diffResult.kept"
            :key="name"
            size="tiny"
            :bordered="false"
          >
            {{ name }}
          </n-tag>
        </div>
      </div>
      <div v-if="failedDelete.length > 0" class="failure-section">
        <div class="failure-title removal-failure">
          <n-icon size="16" color="#d03050"><TrashOutline /></n-icon>
          <span>删除失败（被程序占用）</span>
        </div>
        <div class="failure-list">
          <div v-for="name in failedDelete" :key="'del-'+name" class="failure-item">
            <span class="failure-name">🔒 {{ name }}</span>
            <n-button size="tiny" secondary type="warning" @click="emit('retrySingle', 'delete', name)">
              重试
            </n-button>
          </div>
        </div>
      </div>
      <div v-if="failedInstall.length > 0" class="failure-section">
        <div class="failure-title install-failure">
          <n-icon size="16" color="#d03050"><AddOutline /></n-icon>
          <span>安装失败</span>
        </div>
        <div class="failure-list">
          <div v-for="name in failedInstall" :key="'inst-'+name" class="failure-item">
            <span class="failure-name">⚠️ {{ name }}</span>
            <n-button size="tiny" secondary type="warning" @click="emit('retrySingle', 'install', name)">
              重试
            </n-button>
          </div>
        </div>
      </div>
      <p class="failure-tip">请关闭相关程序后重试，或打开技能目录手动处理</p>
    </div>

    <template #footer>
      <template v-if="applyState === 'preview'">
        <n-button @click="emit('close')">取消</n-button>
        <n-button type="primary" :loading="confirmLoading" @click="emit('confirmApply')">
          确认切换
        </n-button>
      </template>
      <template v-if="applyState === 'failed'">
        <n-button size="small" @click="emit('openSkillsDest')">📂 打开技能目录</n-button>
        <n-button size="small" @click="emit('abandon')">放弃</n-button>
        <n-button
          size="small"
          type="primary"
          :loading="confirmLoading"
          @click="emit('retryAll')"
        >
          重试所有失败项
        </n-button>
      </template>
    </template>
  </ModalComp>
</template>

<script setup>
import ModalComp from "./ModalComp.vue";
import { AddOutline, TrashOutline, CheckmarkOutline } from "@vicons/ionicons5";

defineProps({
  show: Boolean,
  applyState: { type: String, default: "preview" },
  targetProfile: Object,
  currentProfileName: String,
  diffResult: { type: Object, default: () => ({ added: [], removed: [], kept: [] }) },
  failedDelete: { type: Array, default: () => [] },
  failedInstall: { type: Array, default: () => [] },
  confirmLoading: Boolean,
});
const emit = defineEmits(["close", "confirmApply", "retrySingle", "retryAll", "abandon", "openSkillsDest"]);
</script>

<style scoped>
.diff-preview {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.diff-hint {
  margin: 0 0 4px;
  font-size: 14px;
}
.diff-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.diff-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  font-weight: 600;
}
.diff-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.executing-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 32px 0;
  gap: 12px;
}
.executing-text {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.executing-hint {
  margin: 0;
  font-size: 13px;
  color: #999;
}
.failure-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
}
.failure-title {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  font-weight: 600;
}
.failure-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.failure-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px;
  background: #fff1f0;
  border-radius: 4px;
  font-size: 13px;
}
.failure-name {
  font-weight: 500;
}
.failure-tip {
  margin: 4px 0 0;
  font-size: 12px;
  color: #999;
}
.fail-marker {
  margin-left: 2px;
  font-size: 12px;
}
</style>

<style>
[data-theme="dark"] .executing-hint {
  color: #6c7086 !important;
}
[data-theme="dark"] .failure-tip {
  color: #6c7086 !important;
}
[data-theme="dark"] .failure-item {
  background: rgba(208, 48, 80, 0.15) !important;
}
</style>
