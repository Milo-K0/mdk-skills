import { ref, computed, onMounted } from "vue";
import { useMessage } from "naive-ui";
import { renderMd } from "../utils/markdown";
import {
  getProfiles,
  applyProfile,
  getSkills,
  saveProfile,
  deleteProfile,
  installSkills,
  getSkillsReadme,
  retryDelete,
  retryInstall,
  openSkillsDest,
} from "../api/skills";
import { recordUsage } from "../utils/usage";

export function useSceneSwitch({ emit } = {}) {
  const message = useMessage();

  // ── 技能说明 README ──
  const skillsReadmeContent = ref(null);
  const skillsReadmeOpen = ref(true);
  const renderedSkillsReadme = ref("");

  // ── 数据 ──
  const profiles = ref([]);
  const activeId = ref(null);
  const allSkills = ref([]);
  const loading = ref(false);
  const applying = ref(null);

  // ── 切换确认弹窗 ──
  const showApplyConfirm = ref(false);
  const confirmLoading = ref(false);
  const targetProfile = ref(null);
  const diffResult = ref({ added: [], removed: [], kept: [] });
  const applyState = ref("preview"); // preview → executing → failed
  const failedDelete = ref([]);
  const failedInstall = ref([]);
  const sceneFailed = ref(null);
  const showPendingConfirm = ref(false);
  const pendingApplyProfile = ref(null);

  const currentProfileName = computed(() => {
    if (!activeId.value) return "无";
    const p = profiles.value.find((p) => p.id === activeId.value);
    return p ? p.name : "无";
  });

  // ── 自定义勾选 ──
  const showCustom = ref(false);
  const customSelected = ref([]);
  const customLoading = ref(false);
  const customSearch = ref("");

  // ── 编辑器 ──
  const showEditor = ref(false);
  const editingProfile = ref(null);
  const saving = ref(false);
  const formSearch = ref("");
  const formData = ref({
    name: "",
    description: "",
    skills: [],
    always_apply: [],
  });

  // ── 技能分组 ──
  const groupOpen = ref({});
  function toggleGroup(key) {
    groupOpen.value[key] = !groupOpen.value[key];
  }

  const groupedSkills = computed(() => {
    const groups = {};
    for (const skill of allSkills.value) {
      const isRemote = skill.source?.type === "remote";
      const key = isRemote ? skill.source.url : "__local__";
      if (!groups[key]) {
        groups[key] = {
          key,
          type: isRemote ? "remote" : "local",
          url: skill.source?.url || "",
          skills: [],
        };
      }
      groups[key].skills.push(skill);
    }
    for (const key of Object.keys(groups)) {
      if (groupOpen.value[key] === undefined) groupOpen.value[key] = true;
    }
    return Object.values(groups).sort((a, b) => {
      if (a.type === "remote" && b.type === "local") return -1;
      if (a.type === "local" && b.type === "remote") return 1;
      return 0;
    });
  });

  const filteredProfiles = computed(() => profiles.value);

  function filteredGroupSkills(group, searchText) {
    if (!searchText) return group.skills;
    const q = searchText.toLowerCase();
    return group.skills.filter((s) => s.name.toLowerCase().includes(q));
  }

  function getFilteredSkillNames(searchText) {
    const names = [];
    for (const group of groupedSkills.value) {
      names.push(...filteredGroupSkills(group, searchText).map((s) => s.name));
    }
    return names;
  }

  function selectAllVisible(searchText, selectedList) {
    const visible = getFilteredSkillNames(searchText);
    return [...new Set([...selectedList, ...visible])];
  }

  function invertVisible(searchText, selectedList) {
    const visible = getFilteredSkillNames(searchText);
    const visibleSet = new Set(visible);
    const kept = selectedList.filter((s) => !visibleSet.has(s));
    const added = visible.filter((s) => !selectedList.includes(s));
    return [...kept, ...added];
  }

  function clearAll() {
    return [];
  }

  // ── 数据加载 ──
  async function loadSkillsReadme() {
    try {
      const res = await getSkillsReadme();
      if (res.content) {
        renderedSkillsReadme.value = renderMd(res.content);
        skillsReadmeContent.value = res.content;
      }
    } catch { /* 静默 */ }
  }

  async function loadData() {
    loading.value = true;
    try {
      const res = await getProfiles();
      profiles.value = res.profiles || [];
      activeId.value = res.activeProfile;
      allSkills.value = await getSkills();
    } finally {
      loading.value = false;
    }
  }

  // ── 弹窗操作 ──
  function openCreate() {
    editingProfile.value = null;
    formData.value = {
      name: "",
      description: "",
      skills: [],
      always_apply: [],
    };
    showEditor.value = true;
  }

  function openEdit(profile) {
    editingProfile.value = profile;
    formData.value = {
      name: profile.name,
      description: profile.description || "",
      skills: [...(profile.skills || [])],
      always_apply: [...(profile.always_apply || [])],
    };
    showEditor.value = true;
  }

  function openCustomDialog() {
    customSelected.value = allSkills.value
      .filter((s) => s.enabled)
      .map((s) => s.name);
    showCustom.value = true;
  }

  async function onApplyCustom() {
    customLoading.value = true;
    try {
      const res = await installSkills(customSelected.value);
      if (res.ok) {
        if (res.locked?.length) {
          message.warning(`已安装 ${customSelected.value.length - res.locked.length} 个技能，${res.locked.length} 个被占用`);
        } else {
          message.success(`已安装 ${customSelected.value.length} 个技能`);
        }
        activeId.value = "custom";
        showCustom.value = false;
        customSelected.value.forEach(recordUsage);
        if (emit) emit("refresh");
      }
    } catch {
      message.error("安装失败");
    } finally {
      customLoading.value = false;
    }
  }

  async function onSave() {
    if (!formData.value.name.trim()) {
      message.warning("请填写场景名称");
      return;
    }
    saving.value = true;
    try {
      const data = {
        id: editingProfile.value?.id,
        name: formData.value.name.trim(),
        description: formData.value.description.trim(),
        skills: formData.value.skills,
        always_apply: formData.value.always_apply,
      };
      const res = await saveProfile(data);
      if (res.ok) {
        profiles.value = res.profiles;
        message.success(editingProfile.value ? "场景已更新" : "场景已创建");
        showEditor.value = false;
        if (emit) emit("refresh");
      } else if (res.error) {
        message.error(res.error);
      }
    } catch {
      message.error("保存失败");
    } finally {
      saving.value = false;
    }
  }

  async function onDelete(profile) {
    try {
      const res = await deleteProfile(profile.id);
      if (res.ok) {
        profiles.value = profiles.value.filter((p) => p.id !== profile.id);
        message.success(`场景「${profile.name}」已删除`);
        if (emit) emit("refresh");
      } else if (res.error) {
        message.error(res.error);
      }
    } catch {
      message.error("删除失败");
    }
  }

  function calcDiff(profile) {
    const currentProfile = profiles.value.find((p) => p.id === activeId.value);
    let currentSkills;
    if (currentProfile && currentProfile.skills !== null) {
      currentSkills = [
        ...currentProfile.skills,
        ...(currentProfile.always_apply || []),
      ];
    } else {
      currentSkills = allSkills.value
        .filter((s) => s.enabled)
        .map((s) => s.name);
    }
    const targetSkills = [
      ...(profile.skills || []),
      ...(profile.always_apply || []),
    ];
    return {
      added: targetSkills.filter((s) => !currentSkills.includes(s)),
      removed: currentSkills.filter((s) => !targetSkills.includes(s)),
      kept: currentSkills.filter((s) => targetSkills.includes(s)),
    };
  }

  function onApply(profile) {
    if (sceneFailed.value) {
      pendingApplyProfile.value = profile;
      showPendingConfirm.value = true;
      return;
    }
    targetProfile.value = profile;
    diffResult.value = calcDiff(profile);
    failedDelete.value = [];
    failedInstall.value = [];
    applyState.value = "preview";
    showApplyConfirm.value = true;
  }

  function onIgnoreAndSwitch() {
    sceneFailed.value = null;
    showPendingConfirm.value = false;
    const profile = pendingApplyProfile.value;
    pendingApplyProfile.value = null;
    if (profile) onApply(profile);
  }

  function handlePendingRetry() {
    showPendingConfirm.value = false;
    if (!sceneFailed.value) return;
    failedDelete.value = [...(sceneFailed.value.failedDelete || [])];
    failedInstall.value = [...(sceneFailed.value.failedInstall || [])];
    applyState.value = "failed";
    targetProfile.value = profiles.value.find((p) => p.id === activeId.value) || null;
    showApplyConfirm.value = true;
  }

  async function onConfirmApply() {
    if (!targetProfile.value) return;
    applyState.value = "executing";
    confirmLoading.value = true;
    applying.value = targetProfile.value.id;
    try {
      const res = await applyProfile(targetProfile.value.id);
      if (res.ok) {
        activeId.value = targetProfile.value.id;
        failedDelete.value = res.failedDelete || [];
        failedInstall.value = res.failedInstall || [];
        const hasFailed = failedDelete.value.length > 0 || failedInstall.value.length > 0;

        if (hasFailed) {
          applyState.value = "failed";
          sceneFailed.value = {
            failedDelete: [...failedDelete.value],
            failedInstall: [...failedInstall.value],
          };
        } else {
          sceneFailed.value = null;
          message.success(`已切换到「${targetProfile.value.name}」`);
          showApplyConfirm.value = false;
        }
        (targetProfile.value.skills || []).forEach(recordUsage);
        if (emit) emit("refresh");
        allSkills.value = await getSkills();
      }
    } catch {
      message.error("切换失败");
      applyState.value = "preview";
    } finally {
      confirmLoading.value = false;
      applying.value = null;
    }
  }

  async function retrySingle(type, name) {
    const fn = type === "delete" ? retryDelete : retryInstall;
    const label = type === "delete" ? "删除" : "安装";
    try {
      const res = await fn(name);
      if (res.ok) {
        message.success(`技能 "${name}" ${label}成功`);
        if (type === "delete") {
          failedDelete.value = failedDelete.value.filter((n) => n !== name);
        } else {
          failedInstall.value = failedInstall.value.filter((n) => n !== name);
        }
        if (failedDelete.value.length === 0 && failedInstall.value.length === 0) {
          sceneFailed.value = null;
        } else if (sceneFailed.value) {
          sceneFailed.value = {
            failedDelete: [...failedDelete.value],
            failedInstall: [...failedInstall.value],
          };
        }
        if (failedDelete.value.length === 0 && failedInstall.value.length === 0) {
          await syncApplySettings();
        }
      } else if (res.locked) {
        message.warning(`技能 "${name}" 仍被占用，请关闭相关程序后重试`);
      } else {
        message.error(res.error || `${label}失败`);
      }
    } catch {
      message.error(`${label}失败`);
    }
  }

  async function retryAll() {
    for (const name of [...failedInstall.value]) {
      await retrySingle("install", name);
      if (showApplyConfirm.value === false) return;
    }
    for (const name of [...failedDelete.value]) {
      await retrySingle("delete", name);
      if (showApplyConfirm.value === false) return;
    }
  }

  function onAbandon() {
    showApplyConfirm.value = false;
    if (sceneFailed.value) {
      const parts = [];
      if (sceneFailed.value.failedDelete?.length) parts.push(`删除失败 ${sceneFailed.value.failedDelete.length} 个`);
      if (sceneFailed.value.failedInstall?.length) parts.push(`安装失败 ${sceneFailed.value.failedInstall.length} 个`);
      message.warning(`部分技能未就绪：${parts.join("、")}`);
    }
  }

  function openSkillsDestFolder() {
    openSkillsDest().catch(() => message.error("打开目录失败"));
  }

  async function syncApplySettings() {
    if (!targetProfile.value) return;
    const res = await applyProfile(targetProfile.value.id);
    if (res.ok) {
      message.success(`已切换到「${targetProfile.value.name}」`);
      showApplyConfirm.value = false;
      if (emit) emit("refresh");
      allSkills.value = await getSkills();
    }
  }

  function reopenFailedModal() {
    if (!sceneFailed.value) return;
    failedDelete.value = [...(sceneFailed.value.failedDelete || [])];
    failedInstall.value = [...(sceneFailed.value.failedInstall || [])];
    applyState.value = "failed";
    targetProfile.value = profiles.value.find((p) => p.id === activeId.value) || null;
    showApplyConfirm.value = true;
  }

  // ── 生命周期 ──
  onMounted(() => {
    loadData();
    loadSkillsReadme();
  });

  return {
    // 数据
    skillsReadmeContent, skillsReadmeOpen, renderedSkillsReadme,
    profiles, activeId, allSkills, loading, applying,
    currentProfileName,
    // 切换弹窗
    showApplyConfirm, confirmLoading, targetProfile, diffResult,
    applyState, failedDelete, failedInstall, sceneFailed,
    showPendingConfirm,
    // 自定义勾选
    showCustom, customSelected, customLoading, customSearch,
    // 编辑器
    showEditor, editingProfile, saving, formSearch, formData,
    // 技能分组
    groupOpen, filteredProfiles, groupedSkills,
    // 方法
    toggleGroup,
    selectAllVisible, invertVisible, clearAll,
    openCreate, openEdit, openCustomDialog,
    onApplyCustom, onSave, onDelete,
    onApply, onIgnoreAndSwitch, handlePendingRetry,
    onConfirmApply, retrySingle, retryAll, onAbandon,
    openSkillsDestFolder, reopenFailedModal,
  };
}
