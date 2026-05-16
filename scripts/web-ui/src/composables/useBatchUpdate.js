import { ref } from "vue";
import { useMessage } from "naive-ui";
import { batchUpdateSkills } from "../api/skills";

export function useBatchUpdate({ onComplete }) {
  const message = useMessage();

  const showBatchModal = ref(false);
  const batchPhase = ref("confirm");
  const batchGroup = ref(null);
  const batchResult = ref(null);
  const batchError = ref("");

  async function batchUpdateGroup(group) {
    batchGroup.value = group;
    batchResult.value = null;
    batchError.value = "";
    batchPhase.value = "confirm";
    showBatchModal.value = true;
  }

  async function doBatchUpdate() {
    batchPhase.value = "executing";
    try {
      const names = batchGroup.value.skills.map((s) => s.name);
      const res = await batchUpdateSkills(names, batchGroup.value.url);
      if (res.ok) {
        batchResult.value = { updated: res.updated, unchanged: res.unchanged, notFound: res.notFound };
        batchPhase.value = "done";
        if (onComplete) await onComplete();
      } else {
        batchError.value = res.error || "批量更新失败";
        batchPhase.value = "error";
      }
    } catch {
      batchError.value = "批量更新失败";
      batchPhase.value = "error";
    }
  }

  async function handleSiblingUpdate(selected, url) {
    const res = await batchUpdateSkills(selected, url);
    if (res.ok) {
      message.success(`${res.updated.length} 个技能已更新`);
      if (onComplete) await onComplete();
    }
  }

  return {
    showBatchModal, batchPhase, batchGroup, batchResult, batchError,
    batchUpdateGroup, doBatchUpdate, handleSiblingUpdate,
  };
}
