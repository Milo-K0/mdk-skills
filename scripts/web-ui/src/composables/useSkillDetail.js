import { ref, computed, nextTick } from "vue";
import { useMessage, createDiscreteApi, darkTheme } from "naive-ui";
import { getSkillReadme, getSkillSource, updateSkillMeta, deleteSkill, updateSkill, openSkillDir, cancelTask } from "../api/skills";
import { renderMd } from "../utils/markdown";

function getDialog() {
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  return createDiscreteApi(["dialog"], {
    configProviderProps: { theme: isDark ? darkTheme : undefined },
  }).dialog;
}

export function useSkillDetail({ onUpdate, onSiblingsUpdate }) {
  const message = useMessage();

  const detailVisible = ref(false);
  const detailSkill = ref(null);
  const detailLoading = ref(false);
  const detailContent = ref(null);
  const renderedDetail = ref("");

  // 编辑面板
  const editVersion = ref("");
  const editDescription = ref("");
  const editTags = ref([]);
  const savingMeta = ref(false);
  const originalMeta = ref(null);

  const isMetaDirty = computed(() => {
    if (!originalMeta.value) return false;
    return editVersion.value !== originalMeta.value.version
      || editDescription.value !== originalMeta.value.description
      || JSON.stringify([...editTags.value].sort()) !== JSON.stringify([...originalMeta.value.tags].sort());
  });

  // 来源
  const skillSource = ref(null);
  const updatingSkill = ref(false);
  const updatedSiblings = ref(null);
  const siblingCheck = ref({});
  const updatingSiblings = ref(false);

  async function showSkillDetail(skill) {
    const savedY = window.scrollY;
    detailSkill.value = skill;
    detailVisible.value = true;
    detailLoading.value = true;
    detailContent.value = null;
    renderedDetail.value = "";
    skillSource.value = null;
    editVersion.value = skill.version || "1.0.0";
    editDescription.value = skill.description || "";
    editTags.value = [...(skill.tags || [])];
    originalMeta.value = {
      version: editVersion.value,
      description: editDescription.value,
      tags: [...editTags.value],
    };
    nextTick(() => window.scrollTo(0, savedY));
    try {
      const res = await getSkillSource(skill.name);
      skillSource.value = res;
    } catch { /* ignore */ }
    try {
      const res = await getSkillReadme(skill.name);
      if (res.content) {
        detailContent.value = res.content;
        await nextTick();
        renderedDetail.value = renderMd(res.content);
      }
    } catch {
      detailContent.value = null;
    } finally {
      detailLoading.value = false;
    }
  }

  function handleDetailClose(v) {
    if (!v) {
      if (isMetaDirty.value) {
        getDialog().warning({
          title: "未保存的修改",
          content: "编辑面板中有未保存的修改，确定关闭吗？",
          positiveText: "确定关闭",
          negativeText: "取消",
          onPositiveClick: () => closeDetailModal(),
        });
        return;
      }
      closeDetailModal();
    }
  }

  function closeDetailModal() {
    detailVisible.value = false;
    updatingSkill.value = false;
    detailLoading.value = false;
    cancelTask();
  }

  async function saveMeta() {
    if (!detailSkill.value) return;
    savingMeta.value = true;
    try {
      const res = await updateSkillMeta(detailSkill.value.name, {
        version: editVersion.value,
        description: editDescription.value,
        tags: editTags.value,
      });
      if (res.ok) {
        message.success("技能信息已更新");
        detailSkill.value.version = editVersion.value;
        detailSkill.value.description = editDescription.value;
        detailSkill.value.tags = [...editTags.value];
        originalMeta.value = {
          version: editVersion.value,
          description: editDescription.value,
          tags: [...editTags.value],
        };
        if (onUpdate) await onUpdate();
      }
    } catch {
      message.error("保存失败");
    } finally {
      savingMeta.value = false;
    }
  }

  async function handleDelete() {
    if (!detailSkill.value) return;
    const ok = window.confirm(`确定要删除技能 "${detailSkill.value.name}" 吗？\n将同时删除源目录和项目目录中的文件。`);
    if (!ok) return;
    try {
      const res = await deleteSkill(detailSkill.value.name);
      if (res.ok) {
        message.success(`技能 "${detailSkill.value.name}" 已删除`);
        detailVisible.value = false;
        if (onUpdate) await onUpdate();
      } else if (res.locked) {
        message.warning(res.error || `技能 "${detailSkill.value.name}" 被其他程序占用，无法删除`);
      }
    } catch {
      message.error("删除失败");
    }
  }

  async function handleUpdate() {
    if (!detailSkill.value) return;
    updatingSkill.value = true;
    try {
      const res = await updateSkill(detailSkill.value.name);
      if (!detailVisible.value) return;
      if (res.ok) {
        if (res.updated === false) {
          message.info("已是最新版本，无需更新");
        } else {
          message.success("技能已更新到最新版本");
          if (res.siblings && res.siblings.length > 0) {
            updatedSiblings.value = {
              name: detailSkill.value.name,
              url: skillSource.value?.url || "",
              siblings: res.siblings,
            };
            const sel = {};
            res.siblings.forEach((n) => { sel[n] = true; });
            siblingCheck.value = sel;
          }
          if (res.updatedAt) {
            skillSource.value = { type: "remote", url: res.url, pulledAt: res.updatedAt };
          }
        }
        if (onUpdate) await onUpdate();
      } else {
        message.error(res.error || "更新失败");
      }
    } catch {
      if (!detailVisible.value) return;
      message.error("更新失败");
    } finally {
      updatingSkill.value = false;
    }
  }

  function openDir() {
    if (!detailSkill.value) return;
    openSkillDir(detailSkill.value.name);
    message.info("已打开技能目录");
  }

  async function handleSiblingUpdate(url) {
    const selected = Object.keys(siblingCheck.value).filter((k) => siblingCheck.value[k]);
    if (selected.length === 0) {
      message.info("未选择任何技能");
      updatedSiblings.value = null;
      return;
    }
    updatingSiblings.value = true;
    try {
      if (onSiblingsUpdate) await onSiblingsUpdate(selected, url);
    } catch {
      message.error("更新失败");
    } finally {
      updatingSiblings.value = false;
      updatedSiblings.value = null;
    }
  }

  return {
    detailVisible, detailSkill, detailLoading, detailContent, renderedDetail,
    editVersion, editDescription, editTags, savingMeta,
    skillSource, updatingSkill,
    updatedSiblings, siblingCheck, updatingSiblings,
    showSkillDetail, handleDetailClose,
    saveMeta, handleDelete, handleUpdate, openDir, handleSiblingUpdate,
  };
}
