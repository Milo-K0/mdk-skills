<template>
  <div class="dashboard">
    <div class="page-header">
      <h2>技能列表</h2>
      <div class="header-actions">
        <n-button-group size="small">
          <n-button
            :type="layoutMode === 'group' ? 'primary' : 'default'"
            @click="layoutMode = 'group'"
          >
            <template #icon><n-icon><ListOutline /></n-icon></template>
          </n-button>
          <n-button
            :type="layoutMode === 'flat' ? 'primary' : 'default'"
            @click="layoutMode = 'flat'"
          >
            <template #icon><n-icon><GridOutline /></n-icon></template>
          </n-button>
        </n-button-group>
        <n-select
          v-model:value="sortBy"
          :options="sortOptions"
          size="small"
          style="width: 140px"
        />
        <n-button size="small" @click="loadSkills">
          <template #icon
            ><n-icon><RefreshOutline /></n-icon
          ></template>
          刷新
        </n-button>
        <n-button v-if="!needsSetup" size="small" @click="openPullModal">
          拉取
        </n-button>
      </div>
    </div>

    <div class="tag-filter" v-if="allTags.length > 0">
      <n-tag
        size="small"
        :bordered="false"
        :type="selectedTags.length === 0 ? 'primary' : 'default'"
        style="cursor: pointer"
        @click="selectedTags = []"
      >
        全部
      </n-tag>
      <n-tag
        v-for="tag in allTags"
        :key="tag"
        size="small"
        :bordered="false"
        :type="selectedTags.includes(tag) ? 'primary' : 'default'"
        style="cursor: pointer"
        @click="toggleTag(tag)"
      >
        {{ tag }}
      </n-tag>
    </div>

    <div class="search-bar" v-if="!needsSetup && skills.length > 0">
      <n-input
        v-model:value="searchQuery"
        placeholder="搜索技能名称或描述..."
        size="small"
        clearable
      >
        <template #prefix>
          <n-icon><SearchOutline /></n-icon>
        </template>
      </n-input>
    </div>

    <n-spin :show="loading">
      <!-- 引导卡片：未设置技能目录时显示 -->
      <n-card v-if="needsSetup" class="setup-card" size="small">
        <div class="setup-card-content">
          <div class="setup-icon">
            <n-icon size="48" color="#2080f0"><FolderOpenOutline /></n-icon>
          </div>
          <h3 class="setup-title">欢迎使用 mdk-skills</h3>
          <p class="setup-desc">
            请先设置技能目录，指向包含 <code>.claude/skills</code> 的仓库路径。
            设置后即可浏览和安装技能。
          </p>
          <n-button type="primary" size="small" @click="$router.push({ name: 'Settings' })">
            前往设置
          </n-button>
        </div>
      </n-card>

      <div v-if="!needsSetup && layoutMode === 'group'" v-for="group in groupedSkills" :key="group.key" class="skill-group" :class="'group-' + group.type">
        <div class="group-header" @click="toggleGroup(group.key)">
          <span class="fold-arrow" :class="{ open: groupOpen[group.key] }">▶</span>
          <span class="group-indicator" :class="'indicator-' + group.type"></span>
          <span class="group-label">
            <template v-if="group.type === 'remote'">
              <span v-if="editingAlias === group.key" class="alias-edit-inline" @click.stop>
                <n-input v-model:value="editAliasValue" size="tiny" style="width:200px" autofocus @blur="saveAlias(group)" @keyup.enter="saveAlias(group)" @keyup.escape="editingAlias = null" />
              </span>
              <span v-else>
                {{ sourceNames[group.url] || group.url }}
              </span>
              <span class="alias-edit-trigger" @click.stop="startEditAlias(group)">
                <n-icon size="13" class="alias-edit-icon"><PencilOutline /></n-icon>
              </span>
            </template>
            <template v-else>本地技能</template>
          </span>
          <span class="group-count">{{ group.skills.length }} 个</span>
          <span v-if="group.type === 'remote'" @click.stop>
            <n-dropdown trigger="click" :options="getBatchMenuOptions(group)" @select="(key) => onBatchMenuSelect(key, group)">
              <n-button size="tiny" class="group-menu-btn">
                <template #icon><n-icon><EllipsisHorizontalOutline /></n-icon></template>
              </n-button>
            </n-dropdown>
          </span>
        </div>
        <div class="group-body" v-show="groupOpen[group.key]">
          <SkillCard
            v-for="skill in group.skills"
            :key="skill.name"
            :skill="skill"
            :usages="getUsage(skill.name)"
            @refresh="loadSkills"
            @click="showSkillDetail(skill)"
          />
        </div>
      </div>

      <!-- 平铺模式 -->
      <template v-if="!needsSetup && layoutMode === 'flat'">
        <n-grid :cols="3" :x-gap="12" :y-gap="12">
          <n-gi v-for="skill in displaySkills" :key="skill.name">
            <n-card class="flat-card" size="small" hoverable @click="showSkillDetail(skill)">
              <template #header>
                <span class="flat-skill-name" v-html="highlightText(skill.name, debouncedSearchQuery)"></span>
              </template>
              <div class="flat-card-body">
                <div class="flat-skill-meta">
                  <span class="flat-skill-version">{{ skill._updateCount > 0 ? 'r' + skill._updateCount : 'v' + skill.version }}</span>
                  <span class="flat-skill-source">
                    <n-tag size="tiny" :bordered="false" :type="skill.source?.type === 'local' ? 'success' : 'default'">
                      <span class="source-label-text">{{ skill.source?.type === 'local' ? 'localhost' : (sourceNames[skill.source.url] || shortSource(skill.source.url)) }}</span>
                    </n-tag>
                  </span>
                  <n-tag v-for="tag in skill.tags || []" :key="tag" size="tiny" :bordered="false">{{ tag }}</n-tag>
                  <span @click.stop class="flat-card-switch">
                    <n-switch
                      :value="skill.enabled"
                      :loading="togglingSkills.has(skill.name)"
                      size="small"
                      @update:value="(v) => onFlatToggle(skill, v)"
                    />
                  </span>
                </div>
                <p class="flat-skill-desc" v-html="highlightText(skill.description || '暂无描述', debouncedSearchQuery)"></p>
              </div>
            </n-card>
          </n-gi>
        </n-grid>
      </template>
    </n-spin>

    <n-empty v-if="!loading && skills.length === 0 && !needsSetup" description="暂无技能数据">
      <template #extra>
        <n-button size="small" @click="openPullModal">去拉取技能</n-button>
      </template>
    </n-empty>

    <n-empty v-if="!loading && skills.length > 0 && displaySkills.length === 0" description="没有匹配的技能">
      <template #extra>
        <n-button size="small" @click="selectedTags = []; searchQuery = ''">清除筛选</n-button>
      </template>
    </n-empty>

    <!-- 仓库 README（页面底部） -->
    <div class="readme-fold" v-if="readmeContent">
      <div class="fold-header" @click="readmeOpen = !readmeOpen">
        <span class="fold-arrow" :class="{ open: readmeOpen }">▶</span>
        仓库说明
      </div>
      <div class="fold-body" v-show="readmeOpen">
        <div class="markdown-content" v-html="renderedReadme" />
      </div>
    </div>

    <!-- 技能详情弹窗 -->
    <SkillDetailModal
      :show="detailVisible"
      :skill="detailSkill"
      :loading="detailLoading"
      :content="detailContent"
      :rendered="renderedDetail"
      v-model:edit-version="editVersion"
      v-model:edit-description="editDescription"
      v-model:edit-tags="editTags"
      :saving="savingMeta"
      :source="skillSource"
      :updating="updatingSkill"
      :source-names="sourceNames"
      @close="handleDetailClose"
      @save="saveMeta"
      @delete="handleDelete"
      @update="handleUpdate"
      @open-dir="openDir"
    />

    <!-- 拉取弹窗 -->
    <PullModal
      :show="showPullModal"
      :existing-skill-names="existingSkillNames"
      @close="showPullModal = false"
      @refresh="loadSkills"
    />

    <!-- 同源兄弟更新提示 -->
    <SiblingUpdateModal
      :siblings="updatedSiblings"
      :check="siblingCheck"
      :loading="updatingSiblings"
      @close="updatedSiblings = null"
      @update="(check) => handleSiblingUpdate(check)"
    />

    <!-- 批量更新弹窗 -->
    <BatchUpdateModal
      :show="showBatchModal"
      :phase="batchPhase"
      :group="batchGroup"
      :result="batchResult"
      :error="batchError"
      @close="showBatchModal = false"
      @confirm="doBatchUpdate"
    />
  </div>
</template>

<script setup>
import { ref, computed } from "vue";
import { NIcon, useMessage, createDiscreteApi, darkTheme } from "naive-ui";
import { RefreshOutline, FolderOpenOutline, SearchOutline, PencilOutline, EllipsisHorizontalOutline, GridOutline, ListOutline } from "@vicons/ionicons5";
import SkillCard from "../components/SkillCard.vue";
import SkillDetailModal from "../components/SkillDetailModal.vue";
import PullModal from "../components/PullModal.vue";
import SiblingUpdateModal from "../components/SiblingUpdateModal.vue";
import BatchUpdateModal from "../components/BatchUpdateModal.vue";
import { toggleSkill, bulkToggleSkills, bulkDeleteSkills } from "../api/skills";
import { recordUsage } from "../utils/usage";
import { useSkillBrowser } from "../composables/useSkillBrowser";
import { useSourceAlias } from "../composables/useSourceAlias";
import { useSkillDetail } from "../composables/useSkillDetail";
import { useBatchUpdate } from "../composables/useBatchUpdate";

const emit = defineEmits(["refresh"]);
const message = useMessage();

// 技能浏览（含生命周期、搜索、筛选、排序、分组、README）
const {
  skills, loading, needsSetup,
  readmeContent, renderedReadme, readmeOpen,
  searchQuery, debouncedSearchQuery,
  selectedTags, allTags, toggleTag,
  sortBy, sortOptions, layoutMode,
  displaySkills, groupedSkills, groupOpen, toggleGroup,
  highlightText, getUsage, shortSource,
  loadSkills,
} = useSkillBrowser({ emit });

// 源别名（模块级单例，多处共享同一份状态）
const {
  sourceNames, editingAlias, editAliasValue,
  startEditAlias, saveAlias,
} = useSourceAlias();

// 批量更新（一组技能一起更新）
const {
  showBatchModal, batchPhase, batchGroup, batchResult, batchError,
  batchUpdateGroup, doBatchUpdate,
  handleSiblingUpdate: batchSiblingUpdate,
} = useBatchUpdate({ onComplete: loadSkills });

// 技能详情弹窗（含编辑元数据、更新、删除）
const {
  detailVisible, detailSkill, detailLoading, detailContent, renderedDetail,
  editVersion, editDescription, editTags, savingMeta,
  skillSource, updatingSkill,
  updatedSiblings, siblingCheck, updatingSiblings,
  showSkillDetail, handleDetailClose,
  saveMeta, handleDelete, handleUpdate, openDir,
  handleSiblingUpdate: detailSiblingUpdate,
} = useSkillDetail({ onUpdate: loadSkills, onSiblingsUpdate: batchSiblingUpdate });

// 拉取弹窗的显示控制（PullModal 内部管理所有拉取逻辑）
const showPullModal = ref(false);

// 已安装技能名集合，供拉取弹窗标记已存在
const existingSkillNames = computed(() => new Set(skills.value.map(s => s.name)));

// 平铺模式单技能开关
const togglingSkills = ref(new Set());
async function onFlatToggle(skill, value) {
  togglingSkills.value = new Set([...togglingSkills.value, skill.name]);
  try {
    const res = await toggleSkill(skill.name, value);
    if (res.ok) {
      skill.enabled = value;
      if (value) recordUsage(skill.name);
      message.success(`"${skill.name}" 已${value ? "启用" : "停用"}`);
    } else if (res.locked) {
      message.warning(`"${skill.name}" 被其他程序占用`);
    }
  } catch {
    message.error("操作失败");
  } finally {
    const next = new Set(togglingSkills.value);
    next.delete(skill.name);
    togglingSkills.value = next;
  }
}

function openPullModal() {
  showPullModal.value = true;
}

// 分组批量操作菜单
function getBatchMenuOptions(group) {
  return [
    { label: "全部启用", key: "enable" },
    { label: "全部禁用", key: "disable" },
    { label: "全部更新", key: "update" },
    { type: "divider" },
    { label: "删除该源所有技能", key: "delete" },
  ];
}

async function onBatchMenuSelect(key, group) {
  const names = group.skills.map((s) => s.name);
  switch (key) {
    case "enable":
      try {
        const r1 = await bulkToggleSkills(names, true);
        if (r1.locked?.length) {
          message.warning(`已启用 ${names.length - r1.locked.length} 个技能，${r1.locked.length} 个被占用`);
        } else {
          message.success(`${names.length} 个技能已启用`);
        }
        await loadSkills();
      } catch { message.error("操作失败"); }
      break;
    case "disable":
      try {
        const r2 = await bulkToggleSkills(names, false);
        if (r2.locked?.length) {
          message.warning(`已停用 ${names.length - r2.locked.length} 个技能，${r2.locked.length} 个被占用`);
        } else {
          message.success(`${names.length} 个技能已停用`);
        }
        await loadSkills();
      } catch { message.error("操作失败"); }
      break;
    case "update":
      await batchUpdateGroup(group);
      break;
    case "delete": {
      const isDark = document.documentElement.getAttribute("data-theme") === "dark";
      createDiscreteApi(["dialog"], {
        configProviderProps: { theme: isDark ? darkTheme : undefined },
      }).dialog.warning({
        title: "删除确认",
        content: `确定要删除该源下的 ${names.length} 个技能吗？将同时删除源目录和项目目录中的文件。`,
        positiveText: "确定删除",
        negativeText: "取消",
        onPositiveClick: async () => {
          try {
            const r3 = await bulkDeleteSkills(names);
            if (r3.locked?.length) {
              message.warning(`已删除 ${r3.deleted?.length || 0} 个技能，${r3.locked.length} 个被占用`);
            } else {
              message.success(`${names.length} 个技能已删除`);
            }
            await loadSkills();
          } catch { message.error("删除失败"); }
        },
      });
      break;
    }
  }
}
</script>

<style scoped>
.dashboard {
  overflow-anchor: auto;
}

.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
  flex-wrap: wrap;
  gap: 8px;
}

.page-header h2 {
  font-size: 20px;
  font-weight: 600;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tag-filter {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.search-bar {
  margin-bottom: 12px;
}


.alias-edit-trigger {
  display: inline-flex;
  align-items: center;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s;
  vertical-align: middle;
}

.group-header:hover .alias-edit-trigger {
  opacity: 1;
}

.alias-edit-icon {
  color: #999;
}

.alias-edit-inline {
  display: inline-flex;
  align-items: center;
}

.group-menu-btn {
  flex-shrink: 0;
}


/* 分组折叠 */
.skill-group {
  margin-bottom: 4px;
}

.group-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 4px;
  cursor: pointer;
  border-radius: 4px;
  user-select: none;
}

.group-header:hover {
  background: rgba(0, 0, 0, 0.03);
}

.fold-arrow {
  font-size: 10px;
  transition: transform 0.2s;
  color: #999;
  flex-shrink: 0;
}

.fold-arrow.open {
  transform: rotate(90deg);
}

.group-label {
  font-size: 13px;
  font-weight: 600;
  color: inherit;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.group-count {
  font-size: 12px;
  color: #999;
  flex-shrink: 0;
}

.group-update-btn {
  flex-shrink: 0;
}

.group-body {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 8px;
}

/* 底部 README */
.readme-fold {
  margin-top: 24px;
  border-top: 1px solid rgba(128, 128, 128, 0.15);
  padding-top: 12px;
}
.setup-card {
  margin-bottom: 20px;
}

.setup-card-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 32px 16px;
  gap: 12px;
}

.setup-icon {
  margin-bottom: 4px;
}

.setup-title {
  font-size: 18px;
  font-weight: 600;
  margin: 0;
}

.setup-desc {
  font-size: 13px;
  color: #666;
  margin: 0;
  max-width: 420px;
  line-height: 1.6;
}

.setup-desc code {
  font-size: 12px;
  background: rgba(0, 0, 0, 0.06);
  padding: 1px 6px;
  border-radius: 3px;
}

/* 分组类型视觉区分 */
.skill-group.group-remote {
  border-left: 3px solid #2080f0;
  padding-left: 8px;
  margin-bottom: 12px;
}

.skill-group.group-local {
  border-left: 3px solid #18a058;
  padding-left: 8px;
  margin-bottom: 12px;
}

.group-indicator {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

.indicator-remote {
  background: #2080f0;
}

.indicator-local {
  background: #18a058;
}


/* 平铺模式卡片 */
.flat-card {
  cursor: pointer;
  transition: box-shadow 0.2s;
}

.flat-card:hover {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.flat-skill-name {
  font-weight: 600;
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flat-skill-source {
  max-width: 150px;
  overflow: hidden;
}

.source-label-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: inline-block;
  max-width: 100%;
  vertical-align: bottom;
}

.flat-card-switch {
  flex-shrink: 0;
  margin-left: auto;
  display: flex;
  align-items: center;
}

.flat-skill-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  flex-wrap: wrap;
}

.flat-skill-version {
  font-size: 12px;
  color: #888;
  font-family: monospace;
}

.flat-skill-desc {
  font-size: 13px;
  color: #666;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>

<style>
[data-theme="dark"] .group-count {
  color: #6c7086 !important;
}
[data-theme="dark"] .group-header:hover {
  background: rgba(255, 255, 255, 0.04) !important;
}
[data-theme="dark"] .skill-group.group-remote {
  border-left-color: #6a8cff !important;
}
[data-theme="dark"] .skill-group.group-local {
  border-left-color: #4ade80 !important;
}
[data-theme="dark"] .indicator-remote {
  background: #6a8cff !important;
}
[data-theme="dark"] .indicator-local {
  background: #4ade80 !important;
}
[data-theme="dark"] .setup-desc {
  color: #a6adc8 !important;
}
[data-theme="dark"] .setup-desc code {
  background: rgba(255, 255, 255, 0.08) !important;
}
[data-theme="dark"] .readme-fold {
  border-top-color: rgba(255, 255, 255, 0.08) !important;
}
[data-theme="dark"] .alias-edit-icon {
  color: #6c7086 !important;
}
[data-theme="dark"] .flat-skill-version {
  color: #9399b2 !important;
}
[data-theme="dark"] .flat-skill-desc {
  color: #a6adc8 !important;
}
[data-theme="dark"] .flat-card:hover {
  box-shadow: 0 2px 8px rgba(255, 255, 255, 0.06) !important;
}
</style>
