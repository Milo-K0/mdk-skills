<template>
  <ModalComp
    :show="show"
    title="管理 Agent"
    width="600px"
    @update:show="(v) => emit('update:show', v)"
  >
    <!-- 预设 Agent -->
    <div class="agent-section">
      <div class="agent-section-title">预设 Agent</div>
      <div class="agent-list">
        <div v-for="agent in defaultAgents" :key="agent.name" class="agent-item preset">
          <div class="agent-info">
            <span class="agent-name">{{ agent.name }}</span>
            <span class="agent-dir">{{ agent.skillsDir }}</span>
            <span v-if="agent.configFile" class="agent-config">{{ agent.configFile }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 自定义 Agent -->
    <div class="agent-section">
      <div class="agent-section-title">
        自定义 Agent
        <n-button text size="tiny" @click="onAdd">+ 新增</n-button>
      </div>
      <div v-if="customAgents.length === 0" class="empty-hint">暂无自定义 Agent</div>
      <div class="agent-list">
        <div v-for="(agent, i) in customAgents" :key="agent.name" class="agent-item custom">
          <div class="agent-info">
            <span class="agent-name">{{ agent.name }}</span>
            <span class="agent-dir">{{ agent.skillsDir }}</span>
            <span v-if="agent.configFile" class="agent-config">{{ agent.configFile }}</span>
          </div>
          <div class="agent-actions">
            <n-button text size="tiny" @click="onEdit(i)">编辑</n-button>
            <n-button text size="tiny" type="error" @click="onDelete(i)">删除</n-button>
          </div>
        </div>
      </div>
    </div>

    <!-- 新增/编辑弹窗 -->
    <ModalComp
      :show="showForm"
      :title="editingIndex === null ? '新增 Agent' : '编辑 Agent'"
      width="480px"
      @update:show="(v) => { if (!v) showForm = false }"
    >
      <n-form label-placement="top">
        <n-form-item label="名称">
          <n-input v-model:value="form.name" placeholder="例如: MyAgent" :disabled="editingIndex !== null" />
        </n-form-item>
        <n-form-item label="技能目录">
          <n-input v-model:value="form.skillsDir" placeholder="例如: .myagent/skills" />
        </n-form-item>
        <n-form-item label="配置文件（可选）">
          <n-input v-model:value="form.configFile" placeholder="例如: MYAGENT.md" />
        </n-form-item>
      </n-form>
      <template #footer>
        <n-button @click="showForm = false">取消</n-button>
        <n-button type="primary" :loading="saving" @click="onSaveForm">保存</n-button>
      </template>
    </ModalComp>

    <template #footer>
      <n-button @click="emit('update:show', false)">关闭</n-button>
      <n-button type="primary" :loading="savingAll" @click="onSaveAll">保存</n-button>
    </template>
  </ModalComp>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import { useMessage } from "naive-ui";
import ModalComp from "./ModalComp.vue";

const props = defineProps({
  show: Boolean,
  agents: { type: Array, default: () => [] },
});

const emit = defineEmits(["update:show", "save"]);

const message = useMessage();
const saving = ref(false);
const savingAll = ref(false);

const defaultAgents = computed(() => props.agents.filter((a) => a.isDefault));
const customAgents = ref([]);
const originalCustom = ref([]);

watch(
  () => props.agents,
  (list) => {
    customAgents.value = list.filter((a) => !a.isDefault).map((a) => ({ ...a }));
    originalCustom.value = customAgents.value.map((a) => ({ ...a }));
  },
  { immediate: true },
);

// 新增/编辑表单
const showForm = ref(false);
const editingIndex = ref(null);
const form = ref({ name: "", skillsDir: "", configFile: "" });

function onAdd() {
  editingIndex.value = null;
  form.value = { name: "", skillsDir: "", configFile: "" };
  showForm.value = true;
}

function onEdit(i) {
  editingIndex.value = i;
  const a = customAgents.value[i];
  form.value = { name: a.name, skillsDir: a.skillsDir, configFile: a.configFile || "" };
  showForm.value = true;
}

function onSaveForm() {
  if (!form.value.name || !form.value.skillsDir) {
    message.warning("名称和技能目录不能为空");
    return;
  }
  if (editingIndex.value === null) {
    customAgents.value.push({ ...form.value, isDefault: false });
  } else {
    customAgents.value[editingIndex.value] = { ...form.value, isDefault: false };
  }
  showForm.value = false;
}

function onDelete(i) {
  customAgents.value.splice(i, 1);
}

async function onSaveAll() {
  savingAll.value = true;
  try {
    emit("save", [...customAgents.value]);
    emit("update:show", false);
  } finally {
    savingAll.value = false;
  }
}
</script>

<style scoped>
.agent-section {
  margin-bottom: 20px;
}
.agent-section-title {
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.agent-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.agent-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 13px;
}
.agent-item.preset {
  background: rgba(0, 0, 0, 0.03);
}
.agent-item.custom {
  background: rgba(24, 160, 88, 0.05);
}
.agent-info {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.agent-name {
  font-weight: 600;
}
.agent-dir {
  font-size: 12px;
  color: #666;
  font-family: monospace;
}
.agent-config {
  font-size: 12px;
  color: #999;
  font-family: monospace;
}
.agent-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}
.empty-hint {
  font-size: 13px;
  color: #999;
  padding: 8px 0;
}
</style>

<style>
[data-theme="dark"] .agent-item.preset {
  background: rgba(255, 255, 255, 0.03) !important;
}
[data-theme="dark"] .agent-item.custom {
  background: rgba(24, 160, 88, 0.08) !important;
}
[data-theme="dark"] .agent-dir {
  color: #aaa !important;
}
[data-theme="dark"] .agent-config {
  color: #777 !important;
}
</style>
