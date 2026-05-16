const STORAGE_KEY = "mdk-usage";
let usageCache = null;

function getRaw() {
  if (usageCache) return usageCache;
  try {
    usageCache = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return usageCache;
  } catch {
    usageCache = {};
    return usageCache;
  }
}

function saveRaw(data) {
  usageCache = data;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

/** 记录某个技能被使用一次 */
export function recordUsage(name) {
  const data = getRaw();
  const entry = data[name] || { count: 0 };
  entry.count += 1;
  entry.lastUsed = Date.now();
  data[name] = entry;
  saveRaw(data);
}

/** 获取完整使用统计数据 */
export function getUsageMap() {
  return getRaw();
}

/**
 * 对技能列表排序
 * @param {Array} skills - 技能数组
 * @param {'name'|'frequency'|'recent'} by - 排序方式
 */
export function sortSkills(skills, by) {
  const usage = getRaw();
  const list = [...skills];
  if (by === "frequency") {
    list.sort((a, b) => (usage[b.name]?.count || 0) - (usage[a.name]?.count || 0));
  } else if (by === "recent") {
    list.sort((a, b) => (usage[b.name]?.lastUsed || 0) - (usage[a.name]?.lastUsed || 0));
  } else if (by === "source") {
    list.sort((a, b) => {
      const sa = a.source?.url || "";
      const sb = b.source?.url || "";
      return sa.localeCompare(sb) || a.name.localeCompare(b.name);
    });
  } else if (by === "enabled") {
    list.sort((a, b) => {
      if (a.enabled === b.enabled) return a.name.localeCompare(b.name);
      return a.enabled ? -1 : 1;
    });
  } else if (by === "updated") {
    list.sort((a, b) => (b._updateCount || 0) - (a._updateCount || 0) || a.name.localeCompare(b.name));
  } else {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }
  return list;
}