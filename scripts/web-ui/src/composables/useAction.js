/**
 * 通用异步操作工具
 * 统一处理 loading 状态和错误提示，减少重复的 try-catch 模版代码
 */
import { useMessage } from "naive-ui";

export function useAction() {
  const message = useMessage();

  /**
   * 执行异步操作，自动管理 loading 状态和错误提示
   * @param {import("vue").Ref<boolean>} loadingRef - loading 状态 ref
   * @param {() => Promise<any>} actionFn - 异步操作函数
   * @param {string} [successMsg] - 成功提示文案，不传则不提示
   * @returns {Promise<object|null>} 成功返回 res，失败返回 null
   */
  async function exec(loadingRef, actionFn, successMsg) {
    loadingRef.value = true;
    try {
      const res = await actionFn();
      if (res?.ok) {
        if (successMsg) message.success(successMsg);
        return res;
      }
      message.error(res?.error || "操作失败");
    } catch {
      message.error("操作失败");
    } finally {
      loadingRef.value = false;
    }
    return null;
  }

  return { exec };
}
