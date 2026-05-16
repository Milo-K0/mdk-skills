<template>
  <div class="scene-switch">
    <!-- 技能说明文档 -->
    <div class="readme-fold" v-if="skillsReadmeContent">
      <div class="fold-header" @click="skillsReadmeOpen = !skillsReadmeOpen">
        <span class="fold-arrow" :class="{ open: skillsReadmeOpen }">▶</span>
        技能说明
      </div>
      <div class="fold-body" v-show="skillsReadmeOpen">
        <div class="markdown-content" v-html="renderedSkillsReadme" />
      </div>
    </div>

    <div class="page-header">
      <h2>场景切换</h2>
      <n-button
        size="small"
        type="primary"
        @click="openCreate"
      >
        <template #icon
          ><n-icon><AddOutline /></n-icon
        ></template>
        新建场景
      </n-button>
    </div>

    <n-spin :show="loading">
      <div class="scene-grid">
        <SceneCard
          v-for="profile in filteredProfiles"
          :key="profile.id"
          :profile="profile"
          :active-id="activeId"
          :scene-failed="sceneFailed"
          :applying="applying"
          @edit="openEdit"
          @delete="onDelete"
          @apply="onApply"
          @open-custom="openCustomDialog"
          @reopen-failed="reopenFailedModal"
        />
      </div>
    </n-spin>

    <!-- 切换确认弹窗 -->
    <ApplyConfirmModal
      :show="showApplyConfirm"
      :apply-state="applyState"
      :target-profile="targetProfile"
      :current-profile-name="currentProfileName"
      :diff-result="diffResult"
      :failed-delete="failedDelete"
      :failed-install="failedInstall"
      :confirm-loading="confirmLoading"
      @close="showApplyConfirm = false"
      @confirm-apply="onConfirmApply"
      @retry-single="retrySingle"
      @retry-all="retryAll"
      @abandon="onAbandon"
      @open-skills-dest="openSkillsDestFolder"
    />

    <!-- 未就绪时切换确认弹窗 -->
    <PendingConfirmModal
      :show="showPendingConfirm"
      :scene-failed="sceneFailed"
      :current-profile-name="currentProfileName"
      @close="showPendingConfirm = false"
      @ignore-and-switch="onIgnoreAndSwitch"
      @handle-pending="handlePendingRetry"
    />

    <!-- 自定义勾选弹窗 -->
    <ModalComp
      :show="showCustom"
      title="自定义技能组合"
      width="560px"
      @update:show="(v) => { if (!v) showCustom = false }"
    >
      <SkillGroupPicker
        v-model="customSelected"
        v-model:search="customSearch"
        :grouped-skills="groupedSkills"
        :group-open="groupOpen"
        @toggle-group="toggleGroup"
        @select-all="customSelected = selectAllVisible(customSearch, customSelected)"
        @invert-select="customSelected = invertVisible(customSearch, customSelected)"
        @clear-all="customSelected = clearAll()"
      />
      <template #footer>
        <n-button
          type="primary"
          :loading="customLoading"
          @click="onApplyCustom"
        >
          确认安装
        </n-button>
      </template>
    </ModalComp>

    <!-- 编辑弹窗 -->
    <ModalComp
      :show="showEditor"
      :title="editingProfile ? '编辑场景' : '新建场景'"
      width="560px"
      :mask-closable="false"
      @update:show="(v) => { if (!v) showEditor = false }"
    >
      <n-form :model="formData" label-placement="top">
        <n-form-item label="场景名称" required>
          <n-input
            v-model:value="formData.name"
            placeholder="给场景起个名字"
            :maxlength="30"
          />
        </n-form-item>
        <n-form-item label="场景描述">
          <n-input
            v-model:value="formData.description"
            type="textarea"
            :rows="2"
            placeholder="简短描述这个场景的用途"
          />
        </n-form-item>
        <n-divider />
        <n-form-item label="包含的技能">
          <SkillGroupPicker
            v-model="formData.skills"
            v-model:search="formSearch"
            :grouped-skills="groupedSkills"
            :group-open="groupOpen"
            @toggle-group="toggleGroup"
            @select-all="formData.skills = selectAllVisible(formSearch, formData.skills)"
            @invert-select="formData.skills = invertVisible(formSearch, formData.skills)"
            @clear-all="formData.skills = clearAll()"
          />
        </n-form-item>
        <n-divider />
        <n-form-item label="始终加载（always_apply）">
          <template v-if="formData.skills.length === 0">
            <span class="hint-text">请先勾选包含的技能</span>
          </template>
          <n-checkbox-group v-else v-model:value="formData.always_apply">
            <div class="always-apply-grid">
              <n-checkbox
                v-for="skillName in formData.skills"
                :key="skillName"
                :value="skillName"
                :label="skillName"
              />
            </div>
          </n-checkbox-group>
        </n-form-item>
      </n-form>
      <template #footer>
        <n-button @click="showEditor = false">取消</n-button>
        <n-button type="primary" :loading="saving" @click="onSave">
          保存
        </n-button>
      </template>
    </ModalComp>
  </div>
</template>

<script setup>
import { NIcon } from "naive-ui";
import { AddOutline } from "@vicons/ionicons5";
import ModalComp from "../components/ModalComp.vue";
import SceneCard from "../components/SceneCard.vue";
import ApplyConfirmModal from "../components/ApplyConfirmModal.vue";
import PendingConfirmModal from "../components/PendingConfirmModal.vue";
import SkillGroupPicker from "../components/SkillGroupPicker.vue";
import { useSceneSwitch } from "../composables/useSceneSwitch";

const emit = defineEmits(["refresh"]);
const {
  skillsReadmeContent, skillsReadmeOpen, renderedSkillsReadme,
  profiles, activeId, allSkills, loading, applying,
  showApplyConfirm, confirmLoading, targetProfile, diffResult,
  applyState, failedDelete, failedInstall, sceneFailed,
  showPendingConfirm, currentProfileName,
  showCustom, customSelected, customLoading, customSearch,
  showEditor, editingProfile, saving, formSearch, formData,
  groupOpen, filteredProfiles, groupedSkills,
  toggleGroup,
  selectAllVisible, invertVisible, clearAll,
  openCreate, openEdit, openCustomDialog,
  onApplyCustom, onSave, onDelete,
  onApply, onIgnoreAndSwitch, handlePendingRetry,
  onConfirmApply, retrySingle, retryAll, onAbandon,
  openSkillsDestFolder, reopenFailedModal,
} = useSceneSwitch({ emit });
</script>

<style scoped>
.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}
.page-header h2 {
  font-size: 20px;
  font-weight: 600;
}
.scene-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
  margin: 2px;
}
.hint-text {
  font-size: 12px;
  color: #999;
}
.always-apply-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
}
</style>

<style>
[data-theme="dark"] .hint-text {
  color: #6c7086 !important;
}
</style>
