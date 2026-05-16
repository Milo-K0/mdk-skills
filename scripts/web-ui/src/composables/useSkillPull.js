import { ref, computed, nextTick } from "vue";
import { useMessage } from "naive-ui";
import { pullSkills, installSkills } from "../api/skills";
import { recordUsage } from "../utils/usage";

export function useSkillPull({ onComplete }) {
  const message = useMessage();

  const pullUrl = ref("");
  const previewing = ref(false);
  const previewDone = ref(false);
  const previewSkillList = ref([]);
  const pullCheck = ref({});
  const pulling = ref(false);
  const pullResult = ref(null);
  const pullError = ref("");
  const showPullModal = ref(false);
  const pullSearch = ref("");

  const selectedPullCount = computed(() => {
    return Object.keys(pullCheck.value).filter(k => pullCheck.value[k]).length;
  });

  const filteredPullSkills = computed(() => {
    if (!pullSearch.value) return previewSkillList.value;
    const q = pullSearch.value.toLowerCase();
    return previewSkillList.value.filter((n) => n.toLowerCase().includes(q));
  });

  function openPullModal(loadSourceNames) {
    const savedY = window.scrollY;
    showPullModal.value = true;
    pullUrl.value = "";
    previewDone.value = false;
    previewing.value = false;
    previewSkillList.value = [];
    pullCheck.value = {};
    pullResult.value = null;
    pullError.value = "";
    if (loadSourceNames) loadSourceNames();
    nextTick(() => window.scrollTo(0, savedY));
  }

  function togglePullAll() {
    const checked = Object.values(pullCheck.value).some(v => !v);
    for (const key of Object.keys(pullCheck.value)) {
      pullCheck.value[key] = checked;
    }
  }

  async function handlePreview() {
    if (!pullUrl.value.trim()) {
      pullError.value = "请输入仓库地址";
      return;
    }
    previewing.value = true;
    previewDone.value = false;
    pullResult.value = null;
    pullError.value = "";
    try {
      const res = await pullSkills(pullUrl.value.trim());
      if (!showPullModal.value) return;
      if (res.ok) {
        previewSkillList.value = res.skills || [];
        const check = {};
        (res.skills || []).forEach(n => { check[n] = true; });
        pullCheck.value = check;
        previewDone.value = true;
      } else {
        pullError.value = res.error || "预览失败";
      }
    } catch {
      if (!showPullModal.value) return;
      pullError.value = "预览失败，请检查地址或网络";
    } finally {
      previewing.value = false;
    }
  }

  async function handlePull() {
    const selected = Object.keys(pullCheck.value).filter(k => pullCheck.value[k]);
    if (selected.length === 0) {
      pullError.value = "请至少选择一个技能";
      return;
    }
    pulling.value = true;
    pullError.value = "";
    try {
      const res = await pullSkills(pullUrl.value.trim(), selected);
      if (!showPullModal.value) return;
      if (res.ok) {
        pullResult.value = { imported: res.imported, skipped: res.skipped || [] };
        await installSkills(selected);
        message.success(`已拉取并安装 ${selected.length} 个技能`);
        selected.forEach(recordUsage);
        if (onComplete) await onComplete();
      } else {
        pullError.value = res.error || "拉取失败";
      }
    } catch {
      if (!showPullModal.value) return;
      pullError.value = "拉取失败，请检查地址或网络";
    } finally {
      pulling.value = false;
    }
  }

  return {
    pullUrl, previewing, previewDone, previewSkillList,
    pullCheck, pulling, pullResult, pullError, pullSearch,
    selectedPullCount, filteredPullSkills,
    openPullModal, togglePullAll, handlePreview, handlePull,
  };
}
