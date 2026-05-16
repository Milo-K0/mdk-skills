<template>
  <ModalComp :show="show" title="选择技能目录" width="560px" @update:show="(v) => { if (!v) emit('update:show', false) }">
    <div class="dir-picker">
      <n-input v-model:value="dirSelectedPath" placeholder="当前路径..." readonly>
        <template #prefix>📁</template>
      </n-input>
      <div v-if="dirValidation" class="dir-validate" :class="dirValidation.valid ? 'valid' : 'invalid'">
        <span v-if="dirValidation.valid">
          ✓ 有效技能目录（{{ dirValidation.skillCount }} 个技能）
        </span>
        <span v-else>
          ✗ 该目录下没有 .claude/skills
        </span>
      </div>
      <div class="dir-tree-wrap">
        <n-tree
          :data="treeData"
          :on-load="handleTreeLoad"
          :selected-keys="treeSelectedKeys"
          :expanded-keys="treeExpandedKeys"
          block-line
          selectable
          @update:selected-keys="onTreeSelect"
          @update:expanded-keys="treeExpandedKeys = $event"
        />
        <n-spin v-if="treeLoading" class="dir-tree-loading" size="small" />
      </div>
      <n-alert v-if="error" type="error" :bordered="false" class="dir-error">
        {{ error }}
      </n-alert>
    </div>
    <template #footer>
      <n-button @click="emit('update:show', false)" :disabled="connecting">取消</n-button>
      <n-button type="primary" :disabled="!dirValidation?.valid" :loading="connecting" @click="emit('confirm', dirSelectedPath)">确认选择</n-button>
    </template>
  </ModalComp>
</template>

<script setup>
import { ref, watch } from "vue";
import { useMessage } from "naive-ui";
import ModalComp from "./ModalComp.vue";
import { listDir, validateDir } from "../api/skills";

const props = defineProps({
  show: Boolean,
  currentPath: { type: String, default: "" },
  connecting: Boolean,
  error: String,
});

const emit = defineEmits(["update:show", "confirm"]);
const message = useMessage();

const treeData = ref([]);
const treeSelectedKeys = ref([]);
const treeLoading = ref(false);
const dirSelectedPath = ref("");
const dirValidation = ref(null);
const dirCache = {};
const treeExpandedKeys = ref([]);

function splitPath(p) {
  const sep = p.includes("\\") ? "\\" : "/";
  return p.endsWith(sep) ? p.slice(0, -1).split(sep) : p.split(sep);
}

function joinPath(parent, child) {
  const sep = parent.includes("\\") ? "\\" : "/";
  return parent.endsWith(sep) ? parent + child : parent + sep + child;
}

async function loadTreeRoot() {
  try {
    const res = await listDir("");
    if (res?.ok) {
      treeData.value = res.entries.map((e) => ({
        key: e.name,
        label: e.name,
        isLeaf: false,
      }));
    }
  } catch {
    message.error("加载目录失败");
  }
}

function getCachedChildren(path) {
  return dirCache[path] || null;
}

function setCachedChildren(path, entries) {
  dirCache[path] = entries;
}

async function handleTreeLoad(node) {
  const cached = getCachedChildren(node.key);
  if (cached) {
    node.children = cached;
    return;
  }
  treeLoading.value = true;
  try {
    const res = await listDir(node.key);
    if (res?.ok) {
      const children = res.entries.map((e) => ({
        key: joinPath(node.key, e.name),
        label: e.name,
        isLeaf: false,
      }));
      setCachedChildren(node.key, children);
      node.children = children;
    }
  } catch {
    message.error("加载目录失败");
  } finally {
    treeLoading.value = false;
  }
}

async function onTreeSelect(keys) {
  if (!keys.length) return;
  const key = keys[0];
  treeSelectedKeys.value = [key];
  dirSelectedPath.value = key;
  dirValidation.value = null;
  const res = await validateDir(key);
  if (res?.ok) {
    dirValidation.value = res;
  }
}

async function loadTreeToPath(targetPath) {
  const rootRes = await listDir("");
  if (!rootRes?.ok) return;

  const isUnix = targetPath.startsWith("/");
  const parts = targetPath.split(/[/\\]/).filter(Boolean);

  const rootNodes = rootRes.entries.map((e) => ({
    key: e.name,
    label: e.name,
    isLeaf: false,
  }));

  const targetRoot = rootNodes.find((n) => {
    if (isUnix) return n.key === "/";
    return n.key.replace(/[/\\]$/, "") === parts[0];
  });
  if (!targetRoot) {
    treeData.value = rootNodes;
    return;
  }

  const sep = isUnix ? "/" : "\\";
  const segments = [targetRoot.key];
  let acc = targetRoot.key.replace(/[/\\]$/, "");
  const startIdx = isUnix ? 0 : 1;
  for (let i = startIdx; i < parts.length; i++) {
    acc = acc + sep + parts[i];
    segments.push(acc);
  }

  let parentNode = targetRoot;
  const expanded = [segments[0]];

  for (let i = 0; i < segments.length - 1; i++) {
    const res = await listDir(segments[i]);
    if (!res?.ok) break;
    const children = res.entries.map((e) => ({
      key: joinPath(segments[i], e.name),
      label: e.name,
      isLeaf: false,
    }));
    setCachedChildren(segments[i], children);
    parentNode.children = children;

    const nextPath = segments[i + 1];
    const nextNode = children.find((c) => c.key === nextPath);
    if (!nextNode) break;

    expanded.push(nextPath);
    parentNode = nextNode;
  }

  treeData.value = rootNodes;
  treeExpandedKeys.value = expanded;
  treeSelectedKeys.value = [targetPath];
  dirSelectedPath.value = targetPath;

  const vr = await validateDir(targetPath);
  if (vr?.ok) dirValidation.value = vr;
}

watch(() => props.show, async (v) => {
  if (v) {
    treeSelectedKeys.value = [];
    dirSelectedPath.value = "";
    dirValidation.value = null;
    treeExpandedKeys.value = [];
    treeData.value = [];

    if (props.currentPath) {
      await loadTreeToPath(props.currentPath);
    } else {
      await loadTreeRoot();
    }
  }
});
</script>

<style scoped>
.dir-picker {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.dir-tree-wrap {
  max-height: 360px;
  overflow-y: auto;
  border: 1px solid #e0e0e0;
  border-radius: 6px;
  padding: 6px 0;
  position: relative;
}

.dir-tree-loading {
  position: absolute;
  bottom: 8px;
  right: 8px;
}

.dir-validate {
  font-size: 13px;
  padding: 8px 12px;
  border-radius: 6px;
}

.dir-validate.valid {
  background: #e8f5e9;
  color: #2e7d32;
}

.dir-validate.invalid {
  background: #fce4ec;
  color: #c62828;
}

.dir-error {
  margin-top: 0;
}
</style>

<style>
[data-theme="dark"] .dir-tree-wrap {
  border-color: #363650 !important;
}
[data-theme="dark"] .dir-validate.valid {
  background: rgba(46, 125, 50, 0.15) !important;
  color: #4ade80 !important;
}
[data-theme="dark"] .dir-validate.invalid {
  background: rgba(198, 40, 40, 0.15) !important;
  color: #f87171 !important;
}
</style>
