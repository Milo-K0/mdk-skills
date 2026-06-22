<template>
  <div class="settings">
    <div class="page-header">
      <h2>设置</h2>
    </div>

    <!-- 技能目录管理 -->
    <n-card title="技能目录" size="small" class="section">
      <div class="source-status">
        <n-alert v-if="sourceInfo.connected && !editing" type="success" :bordered="false">
          <template #header>已设置</template>
          <div class="path-row">
            <span class="path-text">{{ sourceInfo.path }}</span>
            <n-button text size="tiny" @click="startEditing" class="path-edit-btn">更换</n-button>
          </div>
        </n-alert>
        <n-alert v-else type="warning" :bordered="false">
          {{ editing ? '修改技能目录路径' : '尚未设置技能目录，请指定包含 .claude/skills 的仓库路径' }}
        </n-alert>
      </div>

      <!-- 初始化提示 -->
      <n-alert v-if="sourceInfo.connected && sourceInfo.needsInit" type="warning" :bordered="false" class="init-alert">
        <template #header>技能目录缺少必要文件</template>
        <div class="missing-list">
          <template v-if="sourceInfo.missingConfig?.length">
            <div class="missing-item" v-for="f in sourceInfo.missingConfig" :key="f">
              缺少配置文件：<code>{{ f }}</code>
            </div>
          </template>
          <template v-if="sourceInfo.missingSkillDocs?.length">
            <div class="missing-item">
              以下技能缺少 SKILL.md 文档：
              <code v-for="name in sourceInfo.missingSkillDocs" :key="name" class="skill-tag">{{ name }}</code>
            </div>
          </template>
          <div class="missing-hint">可手动检测该文件夹是否为skill，若该目录不是 skill，可手动删除</div>
        </div>
      </n-alert>

      <div class="source-actions">
        <div v-if="editing" class="path-edit-row">
          <n-input v-model:value="editPath" placeholder="输入本地仓库路径..." clearable>
            <template #prefix>📁</template>
          </n-input>
          <div class="edit-actions">
            <n-button size="small" @click="cancelEditing">取消</n-button>
            <n-button size="small" type="primary" :loading="connecting" @click="onUpdatePath">确认</n-button>
          </div>
        </div>
        <n-input
          v-else-if="!sourceInfo.connected"
          v-model:value="repoPath"
          placeholder="输入本地仓库路径..."
          clearable
        >
          <template #prefix>📁</template>
        </n-input>

        <!-- 独立于 init：仅 README.md 缺失时的创建入口 -->
        <n-alert
          v-if="sourceInfo.connected && sourceInfo.needsInit === false && hasReadmeMissing"
          type="info"
          :bordered="false"
          class="init-alert"
        >
          <template #header>缺少 README.md 文档</template>
          创建后将生成模板文件，可在对应目录中自行编辑
        </n-alert>

        <div class="action-buttons">
          <n-button
            v-if="!sourceInfo.connected"
            type="primary"
            :disabled="!repoPath"
            :loading="connecting"
            @click="onConnect"
          >
            设置
          </n-button>
          <n-button
            v-if="sourceInfo.connected && sourceInfo.needsInit"
            type="warning"
            :loading="initializing"
            @click="onInit"
          >
            初始化
          </n-button>
          <n-button
            v-if="sourceInfo.connected"
            :loading="syncing"
            @click="onSync"
          >
            同步到仓库
          </n-button>
          <n-button
            v-if="sourceInfo.connected && sourceInfo.needsInit === false && hasReadmeMissing"
            ghost
            @click="onShowCreateReadme"
          >
            创建文档
          </n-button>
          <n-button ghost size="small" @click="showDirPicker = true">
            浏览
          </n-button>
        </div>

        <!-- 危险操作区 -->
        <div v-if="sourceInfo.connected" class="danger-zone">
          <n-divider />
          <div class="danger-zone-inner">
            <span class="danger-label">危险操作</span>
            <n-button type="error" ghost size="tiny" @click="onDisconnect">
              清除
            </n-button>
          </div>
        </div>
      </div>
    </n-card>

    <!-- AI 助手设置 -->
    <n-card title="AI 助手" size="small" class="section">
      <div class="agent-select-row">
        <n-select
          v-model:value="currentAgent"
          :options="agentOptions"
          :loading="loadingAgent"
          style="flex:1"
          @update:value="onSwitchAgent"
        />
        <n-button size="small" @click="showAgentManager = true">管理</n-button>
      </div>
      <div v-if="currentAgentConfig" class="agent-config-info">
        <span class="agent-config-label">技能目录：</span>
        <code>{{ currentAgentConfig.skillsDir }}</code>
        <span v-if="currentAgentConfig.configFile" class="agent-config-sep">|</span>
        <span v-if="currentAgentConfig.configFile" class="agent-config-label">配置文件：</span>
        <code v-if="currentAgentConfig.configFile">{{ currentAgentConfig.configFile }}</code>
      </div>
    </n-card>

    <AgentManagerModal
      v-model:show="showAgentManager"
      :agents="allAgents"
      @save="onSaveAgents"
    />

    <!-- 创建 README.md 对话框 -->
    <ModalComp
      :show="showReadmeDialog"
      title="创建文档"
      width="520px"
      :mask-closable="false"
      @update:show="(v) => { if (!v) showReadmeDialog = false }"
    >
      <div class="readme-dialog-desc">检测到缺少以下文档，是否创建？</div>

      <n-checkbox v-model:checked="readmeForm.root" class="readme-checkbox">
        <div class="readme-checkbox-content">
          <span class="readme-checkbox-title">根目录 README.md</span>
          <span class="readme-checkbox-desc">仪表盘 → "仓库说明"折叠面板，适合写项目简介、维护团队、许可证</span>
        </div>
      </n-checkbox>

      <n-checkbox v-model:checked="readmeForm.skills" class="readme-checkbox">
        <div class="readme-checkbox-content">
          <span class="readme-checkbox-title">.claude/skills/README.md</span>
          <span class="readme-checkbox-desc">场景切换 → "技能说明"折叠面板，适合写使用指南、场景搭配建议</span>
        </div>
      </n-checkbox>

      <n-divider />

      <n-form label-placement="top">
        <n-form-item label="项目名称（选填）">
          <n-input v-model:value="readmeForm.projectName" placeholder="我的技能仓库" />
        </n-form-item>
        <n-form-item label="维护团队（选填）">
          <n-input v-model:value="readmeForm.teamName" placeholder="未设定" />
        </n-form-item>
      </n-form>

      <template #footer>
        <n-button @click="showReadmeDialog = false">跳过</n-button>
        <n-button type="primary" :loading="creatingReadme" @click="onCreateReadme">
          创建
        </n-button>
      </template>
    </ModalComp>

    <DirPickerModal
      v-model:show="showDirPicker"
      :current-path="sourceInfo.connected ? sourceInfo.path : ''"
      :connecting="dirConnecting"
      :error="dirError"
      @confirm="onDirSelect"
    />

  </div>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import { useMessage, useDialog } from "naive-ui";
import ModalComp from "../components/ModalComp.vue";
import DirPickerModal from "../components/DirPickerModal.vue";
import AgentManagerModal from "../components/AgentManagerModal.vue";
import {
  getSource,
  connectSource,
  clearSource,
  syncSource,
  initSource,
  createReadme,
  getAgent,
  switchAgent,
  saveAgents,
} from "../api/skills";
import { useAction } from "../composables/useAction";

const emit = defineEmits(["refresh"]);
const message = useMessage();
const dialog = useDialog();
const { exec } = useAction();

const sourceInfo = ref({ connected: false, path: null, needsInit: false });
const repoPath = ref("");
const editing = ref(false);
const editPath = ref("");
const connecting = ref(false);
const initializing = ref(false);
const syncing = ref(false);

// 创建 README.md 对话框
const showReadmeDialog = ref(false);
const creatingReadme = ref(false);
const readmeForm = ref({
  root: true,
  skills: true,
  projectName: "",
  teamName: "",
});

// 目录树选择器
const showDirPicker = ref(false);
const dirConnecting = ref(false);
const dirError = ref("");

// Agent 设置
const currentAgent = ref("");
const loadingAgent = ref(false);
const allAgents = ref([]);
const showAgentManager = ref(false);

const currentAgentConfig = computed(() => {
  return allAgents.value.find((a) => a.name === currentAgent.value) || null;
});

const agentOptions = computed(() => {
  return allAgents.value.map((a) => ({
    label: a.name + (a.isDefault ? "" : " (自定义)"),
    value: a.name,
  }));
});

async function loadAgent() {
  loadingAgent.value = true;
  try {
    const res = await getAgent();
    if (res) {
      currentAgent.value = res.current;
      allAgents.value = res.agents || [];
    }
  } catch {} finally {
    loadingAgent.value = false;
  }
}

async function onSwitchAgent(name) {
  const res = await switchAgent(name);
  if (!res?.ok) {
    message.error(res?.error || "切换失败");
    await loadAgent();
  } else {
    message.success(`已切换到 ${name}`);
    emit("refresh");
  }
}

async function onSaveAgents(customList) {
  const res = await saveAgents(customList);
  if (res?.ok) {
    message.success("Agent 列表已保存");
    await loadAgent();
    emit("refresh");
  } else {
    message.error(res?.error || "保存失败");
  }
}

const hasReadmeMissing = computed(() => {
  if (!sourceInfo.value.readmeStatus) return false;
  return !sourceInfo.value.readmeStatus.root || !sourceInfo.value.readmeStatus.skills;
});

async function loadSource() {
  sourceInfo.value = await getSource();
}

async function onConnect() {
  const res = await exec(connecting, () => connectSource(repoPath.value), "技能目录已设置");
  if (res) {
    await loadSource();
    emit("refresh");
  }
}

function startEditing() {
  editPath.value = sourceInfo.value.path || "";
  editing.value = true;
}

function cancelEditing() {
  editing.value = false;
  editPath.value = "";
}

async function onUpdatePath() {
  const res = await exec(connecting, () => connectSource(editPath.value));
  if (res) {
    editing.value = false;
    editPath.value = "";
    await loadSource();
    emit("refresh");
  }
}

async function onSync() {
  dialog.warning({
    title: "确认同步",
    content: "同步将把当前技能配置（settings.json、profiles.json 等）写入仓库目录，可能覆盖已有文件。确定继续吗？",
    positiveText: "确认同步",
    negativeText: "取消",
    onPositiveClick: async () => {
      const res = await exec(syncing, syncSource, "已同步到仓库");
      return !!res;
    },
  });
}

async function onInit() {
  const res = await exec(initializing, initSource);
  if (!res) return;

  const parts = [];
  if (res.profiles) parts.push("profiles.json");
  if (res.settings) parts.push("settings.json");
  if (res.metaFiles > 0) parts.push(`${res.metaFiles} 个 .meta.json`);
  message.success(`初始化完成：${parts.join("、") || "无缺失文件"}`);

  if (res.readmeStatus) {
    const anyMissing = !res.readmeStatus.root || !res.readmeStatus.skills;
    if (anyMissing) {
      readmeForm.value.root = !res.readmeStatus.root;
      readmeForm.value.skills = !res.readmeStatus.skills;
      showReadmeDialog.value = true;
    }
  }

  await loadSource();
  emit("refresh");
}

async function onCreateReadme() {
  const res = await exec(creatingReadme, () =>
    createReadme({
      root: readmeForm.value.root,
      skills: readmeForm.value.skills,
      projectName: readmeForm.value.projectName.trim(),
      teamName: readmeForm.value.teamName.trim(),
    })
  );
  if (res) {
    const parts = res.created || [];
    message.success(`已创建：${parts.join("、") || "无"}`);
    showReadmeDialog.value = false;
  }
}

function onShowCreateReadme() {
  readmeForm.value.root = !sourceInfo.value.readmeStatus?.root;
  readmeForm.value.skills = !sourceInfo.value.readmeStatus?.skills;
  showReadmeDialog.value = true;
}

async function onDisconnect() {
  dialog.warning({
    title: "确认清除",
    content: "清除后将断开技能目录连接，需重新设置。确定继续吗？",
    positiveText: "确认清除",
    negativeText: "取消",
    onPositiveClick: async () => {
      try {
        const res = await clearSource();
        if (res.ok) {
          message.success("技能目录已清除");
          await loadSource();
          emit("refresh");
          return true;
        }
        message.error(res.error || "清除失败");
      } catch {
        message.error("清除失败");
      }
      return false;
    },
  });
}

async function onDirSelect(path) {
  if (sourceInfo.value.connected) {
    dirConnecting.value = true;
    dirError.value = "";
    try {
      const res = await connectSource(path);
      if (res?.ok) {
        message.success("技能目录已切换");
        showDirPicker.value = false;
        await loadSource();
        emit("refresh");
      } else {
        dirError.value = res?.error || "切换失败，请重试";
      }
    } catch {
      dirError.value = "网络错误，请重试";
    } finally {
      dirConnecting.value = false;
    }
  } else {
    repoPath.value = path;
    showDirPicker.value = false;
    message.success("已选择路径，点击「设置」确认");
  }
}

onMounted(() => {
  loadSource();
  loadAgent();
});
</script>

<style scoped>
.page-header {
  margin-bottom: 20px;
}

.page-header h2 {
  font-size: 20px;
  font-weight: 600;
}

.section {
  margin-bottom: 20px;
}

.init-alert {
  margin-bottom: 12px;
}

.missing-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.missing-item {
  font-size: 13px;
  line-height: 1.6;
}

.missing-item code {
  font-size: 12px;
  background: rgba(0, 0, 0, 0.06);
  padding: 1px 6px;
  border-radius: 3px;
}

.skill-tag {
  display: inline-block;
  margin: 1px 2px;
}

.missing-hint {
  margin-top: 4px;
  font-size: 12px;
  opacity: 0.7;
}

.source-status {
  margin-bottom: 16px;
}

.path-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.path-text {
  font-size: 13px;
  word-break: break-all;
  flex: 1;
}

.path-edit-btn {
  flex-shrink: 0;
}

.path-edit-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.edit-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.source-actions {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.action-buttons {
  display: flex;
  gap: 8px;
}

.danger-zone-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.agent-select-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.agent-config-info {
  margin-top: 8px;
  font-size: 12px;
  color: #666;
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.agent-config-info code {
  font-size: 12px;
  background: rgba(0, 0, 0, 0.06);
  padding: 1px 6px;
  border-radius: 3px;
}
.agent-config-label {
  color: #999;
}
.agent-config-sep {
  color: #ddd;
}

.danger-label {
  font-size: 12px;
  color: #d03050;
  opacity: 0.6;
}

.readme-dialog-desc {
  margin-bottom: 16px;
  font-size: 14px;
  color: #555;
}

.readme-checkbox {
  display: flex;
  align-items: flex-start;
  margin-bottom: 12px;
}

.readme-checkbox-content {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.readme-checkbox-title {
  font-size: 14px;
  font-weight: 500;
}

.readme-checkbox-desc {
  font-size: 12px;
  color: #999;
}

.diag-group {
  margin-bottom: 16px;
}

.diag-group:last-child {
  margin-bottom: 0;
}

.diag-group-header {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  padding: 6px 0;
}

.diag-group-error {
  color: #d03050;
}

</style>

<style>
[data-theme="dark"] .missing-item code {
  background: rgba(255, 255, 255, 0.08) !important;
}
[data-theme="dark"] .readme-dialog-desc {
  color: #a6adc8 !important;
}
[data-theme="dark"] .readme-checkbox-desc {
  color: #6c7086 !important;
}
</style>
