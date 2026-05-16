<template>
  <n-card
    class="scene-card"
    :class="{ active: profile.id === activeId }"
    :title="profile.name"
    size="small"
  >
    <template #header-extra>
      <n-space
        v-if="profile.id !== 'custom' && profile.skills !== null"
        :size="4"
      >
        <n-button size="tiny" quaternary @click="emit('edit', profile)">
          <template #icon
            ><n-icon size="16"><PencilOutline /></n-icon
          ></template>
        </n-button>
        <n-popconfirm
          :negative-text="'取消'"
          :positive-text="'确认删除'"
          @positive-click="emit('delete', profile)"
        >
          <template #trigger>
            <n-button size="tiny" quaternary>
              <template #icon
                ><n-icon size="16"><TrashOutline /></n-icon
              ></template>
            </n-button>
          </template>
          确定删除场景「{{ profile.name }}」？
        </n-popconfirm>
      </n-space>
    </template>

    <p class="scene-desc">{{ profile.description }}</p>

    <template #footer>
      <div class="scene-footer">
        <n-space :size="6">
          <n-tag v-if="profile.id === activeId" type="success" size="small">
            当前场景
          </n-tag>
          <n-popover
            v-if="profile.id === activeId && sceneFailed"
            trigger="hover"
            placement="top"
            width="280"
          >
            <template #trigger>
              <n-tag type="warning" size="small" style="cursor:pointer">
                ⚠ 未就绪
              </n-tag>
            </template>
            <div class="popover-fail-detail">
              <div v-if="sceneFailed.failedDelete?.length" class="popover-fail-section">
                <div class="popover-fail-title">🔒 删除失败（被占用）</div>
                <div v-for="name in sceneFailed.failedDelete" :key="'fd-'+name" class="popover-fail-item">
                  {{ name }}
                </div>
              </div>
              <div v-if="sceneFailed.failedInstall?.length" class="popover-fail-section">
                <div class="popover-fail-title">⚠️ 安装失败</div>
                <div v-for="name in sceneFailed.failedInstall" :key="'fi-'+name" class="popover-fail-item">
                  {{ name }}
                </div>
              </div>
              <div style="margin-top:8px;border-top:1px solid #eee;padding-top:6px;text-align:center">
                <n-button size="tiny" type="warning" secondary @click="emit('reopenFailed')">
                  🔄 重新尝试处理
                </n-button>
              </div>
            </div>
          </n-popover>
          <n-popover
            v-if="profile.skills !== null"
            trigger="hover"
            placement="top"
            width="240"
          >
            <template #trigger>
              <n-tag size="small" style="cursor:pointer">
                {{ profile.skills.length }} 个技能
              </n-tag>
            </template>
            <div class="skill-preview-list">
              <div
                v-for="skillName in profile.skills"
                :key="skillName"
                class="skill-preview-item"
              >
                {{ skillName }}
              </div>
            </div>
          </n-popover>
          <n-tag v-else-if="profile.skills === null" size="small">
            自定义
          </n-tag>
        </n-space>

        <n-button
          v-if="profile.id !== activeId && profile.skills !== null"
          size="small"
          type="primary"
          :loading="applying === profile.id"
          @click="emit('apply', profile)"
        >
          应用
        </n-button>
        <n-button
          v-if="profile.id !== activeId && profile.skills === null"
          size="small"
          @click="emit('openCustom')"
        >
          自定义勾选
        </n-button>
      </div>
    </template>
  </n-card>
</template>

<script setup>
import { PencilOutline, TrashOutline } from "@vicons/ionicons5";

defineProps({
  profile: Object,
  activeId: [String, Number],
  sceneFailed: Object,
  applying: [String, Number],
});
const emit = defineEmits(["edit", "delete", "apply", "openCustom", "reopenFailed"]);
</script>

<style scoped>
.scene-card {
  transition: box-shadow 0.2s;
}
.scene-card.active {
  box-shadow: 0 0 0 2px #2080f0;
}
.scene-desc {
  font-size: 13px;
  color: #666;
  margin: 0;
}
.scene-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.skill-preview-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 240px;
  overflow-y: auto;
}
.skill-preview-item {
  font-size: 13px;
  padding: 2px 0;
}
.popover-fail-detail {
  font-size: 13px;
}
.popover-fail-section {
  margin-bottom: 6px;
}
.popover-fail-section:last-child {
  margin-bottom: 0;
}
.popover-fail-title {
  font-weight: 600;
  margin-bottom: 3px;
  font-size: 12px;
}
.popover-fail-item {
  padding: 1px 0 1px 8px;
  font-size: 12px;
  color: #555;
}
</style>

<style>
[data-theme="dark"] .scene-card.active {
  box-shadow: 0 0 0 2px #2080f0 !important;
}
[data-theme="dark"] .popover-fail-item {
  color: #b0b6cc !important;
}
</style>
