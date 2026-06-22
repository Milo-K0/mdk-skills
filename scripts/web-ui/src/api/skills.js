const BASE = "/api";

async function request(path, options = {}) {
  const { timeout = 30000, retry = 0, ...fetchOptions } = options;

  // GET 请求加时间戳，绕开浏览器缓存
  const url = (fetchOptions.method || "GET") === "GET"
    ? BASE + path + (path.includes("?") ? "&" : "?") + "_t=" + Date.now()
    : BASE + path;

  for (let attempt = 0; attempt <= retry; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const res = await fetch(url, {
        headers: { "Content-Type": "application/json" },
        signal: fetchOptions.signal
          ? (AbortSignal.any ? AbortSignal.any([fetchOptions.signal, controller.signal]) : controller.signal)
          : controller.signal,
        ...fetchOptions,
      });
      clearTimeout(timeoutId);
      // 防止非 JSON 响应（如 500 HTML 页面）导致崩溃
      const body = await res.json().catch(() => ({}));
      // 非成功状态码但没有具体错误信息时，补一个默认消息
      if (!res.ok && !body.error) {
        body.error = `请求失败 (${res.status})`;
      }
      return body;
    } catch (err) {
      clearTimeout(timeoutId);
      if (err.name === "AbortError") {
        return { error: "请求超时或已取消" };
      }
      if (attempt < retry) {
        // 指数退避：1s, 2s, 3s ...
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
}

export function getSkills() {
  return request("/skills");
}

export function toggleSkill(name, enabled) {
  return request("/skills/toggle", {
    method: "POST",
    body: JSON.stringify({ name, enabled }),
  });
}

export function installSkills(selected) {
  return request("/skills/install", {
    method: "POST",
    body: JSON.stringify({ selected }),
  });
}

export function getProfiles() {
  return request("/profiles");
}

export function applyProfile(profileId) {
  return request("/profiles/apply", {
    method: "POST",
    body: JSON.stringify({ profileId }),
  });
}

export function saveProfile(data) {
  return request("/profiles/save", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function deleteProfile(id) {
  return request("/profiles/delete", {
    method: "POST",
    body: JSON.stringify({ id }),
  });
}

export function getStatus() {
  return request("/status");
}

export function getSource() {
  return request("/source");
}

export function connectSource(path) {
  return request("/source/connect", {
    method: "POST",
    body: JSON.stringify({ path }),
  });
}

export function clearSource() {
  return request("/source/clear", { method: "POST" });
}

export function syncSource() {
  return request("/source/sync", { method: "POST" });
}

export function initSource() {
  return request("/source/init", { method: "POST" });
}

export function getReadme() {
  return request("/readme");
}

export function getSkillsReadme() {
  return request("/skills-readme");
}

export function getClaudeMd() {
  return request("/claudemd");
}

export function getSkillReadme(name) {
  return request("/skills/" + encodeURIComponent(name) + "/readme");
}

export function updateSkillMeta(name, data) {
  return request("/skills/" + encodeURIComponent(name) + "/meta", {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export function pullSkills(url, names = []) {
  return request("/skills/pull", {
    method: "POST",
    body: JSON.stringify({ url, names }),
  });
}

export function cancelPull(url) {
  return request("/skills/pull-cancel", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}

export function deleteSkill(name) {
  return request("/skills/" + encodeURIComponent(name), {
    method: "DELETE",
  });
}

export function getSkillSource(name) {
  return request("/skills/" + encodeURIComponent(name) + "/source");
}

export function updateSkill(name) {
  return request("/skills/" + encodeURIComponent(name) + "/update", {
    method: "POST",
  });
}

export function batchUpdateSkills(names, url) {
  return request("/skills/batch-update", {
    method: "POST",
    body: JSON.stringify({ names, url }),
  });
}

export function openSkillDir(name) {
  return request("/skills/" + encodeURIComponent(name) + "/open", {
    method: "POST",
  });
}

export function retryDelete(name) {
  return request("/skills/" + encodeURIComponent(name) + "/retry-delete", {
    method: "POST",
  });
}

export function retryInstall(name) {
  return request("/skills/" + encodeURIComponent(name) + "/retry-install", {
    method: "POST",
  });
}

export function openSkillsDest() {
  return request("/skills-dest/open", {
    method: "POST",
  });
}

export function createReadme(data) {
  return request("/readme/create", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function cancelTask(taskId) {
  return fetch("/api/tasks/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ taskId }),
  }).catch(() => {});
}

export function listDir(path) {
  return request("/fs/list", {
    method: "POST",
    body: JSON.stringify({ path }),
  });
}

export function validateDir(path) {
  return request("/fs/validate", {
    method: "POST",
    body: JSON.stringify({ path }),
  });
}

export function getSourceNames() {
  return request("/source-names");
}

export function saveSourceNames(names) {
  return request("/source-names", {
    method: "POST",
    body: JSON.stringify({ names }),
  });
}

export function bulkToggleSkills(names, enabled) {
  return request("/skills/bulk-toggle", {
    method: "POST",
    body: JSON.stringify({ names, enabled }),
  });
}

export function bulkDeleteSkills(names) {
  return request("/skills/bulk-delete", {
    method: "POST",
    body: JSON.stringify({ names }),
  });
}

export function searchSkills(keyword, { signal } = {}) {
  return request("/skills/search", {
    method: "POST",
    body: JSON.stringify({ keyword }),
    signal,
  });
}

export function installFromMarket(repo, skillName) {
  return request("/skills/search/install", {
    method: "POST",
    body: JSON.stringify({ repo, skillName }),
  });
}

export function getAgent() {
  return request("/agent");
}

export function switchAgent(agent) {
  return request("/agent", {
    method: "POST",
    body: JSON.stringify({ agent }),
  });
}

export function saveAgents(agents) {
  return request("/agents", {
    method: "POST",
    body: JSON.stringify({ agents }),
  });
}
