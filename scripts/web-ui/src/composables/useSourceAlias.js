import { ref } from "vue";
import { getSourceNames, saveSourceNames } from "../api/skills";

// 模块级单例，确保多处调用共享同一份状态
const sourceNames = ref({});
const knownUrlsList = ref([]);

export function useSourceAlias() {
  const editingAlias = ref(null);
  const editAliasValue = ref("");

  // 源管理面板（拉取弹窗内）
  const showSourceManager = ref(false);
  const editSourceNames = ref({});
  const savingSourceNames = ref(false);

  async function loadSourceNames() {
    try {
      const res = await getSourceNames();
      sourceNames.value = res.names || {};
      knownUrlsList.value = res.knownUrls || [];
    } catch { /* 静默 */ }
  }

  function toggleSourceManager() {
    showSourceManager.value = !showSourceManager.value;
    if (showSourceManager.value) {
      editSourceNames.value = { ...sourceNames.value };
      loadSourceNames();
    }
  }

  async function doSaveSourceNames() {
    savingSourceNames.value = true;
    try {
      const names = {};
      for (const [url, alias] of Object.entries(editSourceNames.value)) {
        if (alias && alias.trim()) names[url] = alias.trim();
      }
      const res = await saveSourceNames(names);
      if (res.ok) {
        sourceNames.value = names;
        showSourceManager.value = false;
      }
    } catch { /* 静默 */ }
    savingSourceNames.value = false;
  }

  // 分组 header 原地编辑
  function startEditAlias(group) {
    editingAlias.value = group.key;
    editAliasValue.value = sourceNames.value[group.url] || "";
  }

  async function saveAlias(group) {
    if (!editingAlias.value) return;
    const url = group.url;
    const alias = editAliasValue.value.trim();
    const names = { ...sourceNames.value };
    if (alias) names[url] = alias;
    else delete names[url];
    editingAlias.value = null;
    try {
      const res = await saveSourceNames(names);
      if (res.ok) sourceNames.value = names;
    } catch { /* 静默 */ }
  }

  return {
    sourceNames, knownUrlsList,
    editingAlias, editAliasValue,
    showSourceManager, editSourceNames, savingSourceNames,
    loadSourceNames, toggleSourceManager, doSaveSourceNames,
    startEditAlias, saveAlias,
  };
}
