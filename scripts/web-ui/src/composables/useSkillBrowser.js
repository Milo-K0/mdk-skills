import { ref, computed, onMounted, onActivated, onUnmounted, watch } from "vue";
import { getSkills, getReadme } from "../api/skills";
import { sortSkills, getUsageMap } from "../utils/usage";
import { renderMd } from "../utils/markdown";
import { shortSource } from "../utils/source";

export function useSkillBrowser({ emit }) {
  const skills = ref([]);
  const loading = ref(false);
  const needsSetup = ref(false);

  // README
  const readmeContent = ref(null);
  const renderedReadme = ref("");
  const readmeOpen = ref(false);

  // 搜索
  const searchQuery = ref("");
  const debouncedSearchQuery = ref("");
  let searchDebounce = null;
  watch(searchQuery, (val) => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => { debouncedSearchQuery.value = val; }, 300);
  });

  // 标签筛选
  const selectedTags = ref([]);
  const allTags = computed(() => {
    const set = new Set();
    skills.value.forEach((s) => (s.tags || []).forEach((t) => set.add(t)));
    return [...set].sort();
  });
  function toggleTag(tag) {
    const idx = selectedTags.value.indexOf(tag);
    if (idx === -1) selectedTags.value.push(tag);
    else selectedTags.value.splice(idx, 1);
  }

  // 排序
  const sortBy = ref(localStorage.getItem("mdk-dashboard-sort") || "name");
  const sortOptions = [
    { label: "按名称", value: "name" },
    { label: "按来源", value: "source" },
    { label: "按启用状态", value: "enabled" },
    { label: "按频率", value: "frequency" },
    { label: "最近使用", value: "recent" },
    { label: "按更新次数", value: "updated" },
  ];
  watch(sortBy, (val) => localStorage.setItem("mdk-dashboard-sort", val));

  // 布局模式
  const layoutMode = ref(localStorage.getItem("mdk-dashboard-layout") || "group");
  watch(layoutMode, (val) => localStorage.setItem("mdk-dashboard-layout", val));

  // 筛选 + 排序后的展示列表
  const displaySkills = computed(() => {
    let filtered = skills.value;
    if (selectedTags.value.length > 0) {
      filtered = skills.value.filter((s) =>
        selectedTags.value.every((t) => (s.tags || []).includes(t))
      );
    }
    if (debouncedSearchQuery.value) {
      const q = debouncedSearchQuery.value.toLowerCase();
      filtered = filtered.filter((s) =>
        s.name.toLowerCase().includes(q)
        || (s.description || "").toLowerCase().includes(q)
      );
    }
    return sortSkills(filtered, sortBy.value);
  });

  // 按来源分组
  const groupOpen = ref({});
  const groupedSkills = computed(() => {
    const groups = {};
    for (const skill of displaySkills.value) {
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
  function toggleGroup(key) {
    groupOpen.value[key] = !groupOpen.value[key];
  }

  // 搜索高亮
  function highlightText(text, query) {
    if (!query || !text) return text;
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return text.replace(new RegExp(`(${escaped})`, 'gi'), '<mark class="search-highlight">$1</mark>');
  }

  // 使用统计
  function getUsage(name) {
    const usage = getUsageMap();
    return usage[name]?.count || 0;
  }


  // 加载技能列表
  async function loadSkills() {
    loading.value = true;
    needsSetup.value = false;
    try {
      const res = await getSkills();
      if (Array.isArray(res)) {
        skills.value = res;
        emit("refresh");
      } else if (res.error) {
        needsSetup.value = true;
        skills.value = [];
      }
    } catch {
      skills.value = [];
    } finally {
      loading.value = false;
    }
  }

  // 加载仓库 README
  async function loadReadme() {
    try {
      const res = await getReadme();
      if (res.content) {
        renderedReadme.value = renderMd(res.content);
        readmeContent.value = res.content;
      }
    } catch { /* 静默 */ }
  }

  // 生命周期
  onMounted(() => {
    loadSkills();
    loadReadme();
  });
  onActivated(loadSkills);

  function onFocus() {
    if (document.visibilityState === "visible") {
      loadSkills();
      loadReadme();
    }
  }
  onMounted(() => document.addEventListener("visibilitychange", onFocus));
  onUnmounted(() => {
    document.removeEventListener("visibilitychange", onFocus);
    clearTimeout(searchDebounce);
  });

  return {
    skills, loading, needsSetup,
    readmeContent, renderedReadme, readmeOpen,
    searchQuery, debouncedSearchQuery,
    selectedTags, allTags, toggleTag,
    sortBy, sortOptions, layoutMode,
    displaySkills, groupedSkills, groupOpen, toggleGroup,
    highlightText, getUsage, shortSource,
    loadSkills,
  };
}
