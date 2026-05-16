<template>
  <div class="market-page">
    <div class="page-header">
      <h2>技能市场</h2>
      <n-button size="small" @click="loadSkills" :loading="refreshing">
        <template #icon><n-icon><RefreshOutline /></n-icon></template>
        刷新
      </n-button>
    </div>

    <div class="search-bar">
      <n-input
        v-model:value="keyword"
        placeholder="搜索技能，如 vue、react、git..."
        clearable
        size="large"
        :loading="searching"
        @input="onSearchInput"
        @keyup.enter="doSearch"
      >
        <template #prefix>
          <n-icon><SearchOutline /></n-icon>
        </template>
        <template #suffix>
          <n-button
            v-if="keyword && !searching"
            text
            type="primary"
            size="small"
            @click="doSearch"
          >搜索</n-button>
        </template>
      </n-input>
    </div>

    <!-- 搜索结果 -->
    <template v-if="results.length > 0">
      <p class="result-count">共 {{ results.length }} 条结果</p>
      <n-grid :cols="3" :x-gap="16" :y-gap="16">
        <n-gi v-for="skill in results" :key="skill.id">
          <n-card
            class="market-card"
            size="small"
            hoverable
            @click="handleCardClick(skill)"
          >
            <template #header>
              <div class="card-header">
                <span class="skill-name">{{ skill.skillName }}</span>
                <n-tag size="tiny" :bordered="false">{{ skill.installLabel }}</n-tag>
              </div>
            </template>
            <div class="card-body">
              <div class="repo-path">{{ skill.owner }}/{{ skill.repo }}</div>
            </div>
            <template #action>
              <n-button
                v-if="!isInstalled(skill)"
                size="small"
                type="primary"
                :loading="installing === skill.id"
                block
                @click.stop="handleInstall(skill)"
              >安装</n-button>
              <n-button
                v-else
                size="small"
                type="warning"
                ghost
                block
                @click.stop="handleUninstall(skill)"
              >卸载</n-button>
            </template>
          </n-card>
        </n-gi>
      </n-grid>
    </template>

    <!-- 搜索中：骨架屏 -->
    <template v-else-if="searching">
      <n-grid :cols="3" :x-gap="16" :y-gap="16">
        <n-gi v-for="i in 6" :key="i">
          <n-card class="skeleton-card" size="small">
            <template #header>
              <div class="card-header">
                <n-skeleton text style="width:55%" />
                <n-skeleton text style="width:25%" />
              </div>
            </template>
            <div class="card-body">
              <n-skeleton text style="width:70%" />
            </div>
            <template #action>
              <n-skeleton text style="width:100%" />
            </template>
          </n-card>
        </n-gi>
      </n-grid>
    </template>

    <!-- 无结果 -->
    <n-empty
      v-else-if="searched"
      description="未找到匹配的技能，试试其他关键词"
    >
      <template #extra>
        <n-button size="small" @click="keyword = ''; results = []; searched = false">清空搜索</n-button>
      </template>
    </n-empty>

    <!-- 初始引导 -->
    <div v-else class="welcome">
      <n-icon size="48" color="#ccc"><SearchOutline /></n-icon>
      <p>输入关键词搜索技能市场</p>
      <p class="hint">支持 vue、react、git、testing 等关键词</p>
    </div>

    <div class="market-footer">
      <span class="attribution">搜索由 <a href="https://www.npmjs.com/package/skills" target="_blank">skills</a> 提供</span>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from "vue";
import { NIcon, NSkeleton, useMessage } from "naive-ui";
import { RefreshOutline, SearchOutline } from "@vicons/ionicons5";
import { searchSkills, installFromMarket, getSkills, cancelTask, toggleSkill } from "../api/skills";
import { shortSource } from "../utils/source";

const message = useMessage();

const keyword = ref("");
const results = ref([]);
const searching = ref(false);
const searched = ref(false);
const refreshing = ref(false);
const installing = ref("");

// 已安装技能标识集（来源@技能名），用于判断"已安装"状态
const installedKeySet = ref(new Set());

let searchTimer = null;
let searchReqId = 0;

function onSearchInput() {
  clearTimeout(searchTimer);
  if (!keyword.value.trim()) {
    results.value = [];
    searched.value = false;
    return;
  }
  searchTimer = setTimeout(doSearch, 300);
}

async function doSearch() {
  const q = keyword.value.trim();
  if (!q) return;

  // 先让服务端杀掉上一次搜索进程
  cancelTask("skills-search");

  const reqId = ++searchReqId;
  searching.value = true;
  searched.value = true;
  try {
    const res = await searchSkills(q);
    // 旧请求的响应回来时直接丢弃
    if (reqId !== searchReqId) return;
    results.value = res.results || [];
  } catch (e) {
    if (reqId !== searchReqId) return;
    message.error("搜索失败");
    results.value = [];
  } finally {
    if (reqId === searchReqId) {
      searching.value = false;
    }
  }
}

function handleCardClick(skill) {
  window.open(skill.sourceUrl, "_blank");
}

function installedKey(skill) {
  return skill.source ? `${skill.source}@${skill.skillName}` : skill.skillName;
}

function isInstalled(skill) {
  return installedKeySet.value.has(installedKey(skill));
}

async function handleInstall(skill) {
  installing.value = skill.id;
  try {
    const res = await installFromMarket(skill.source, skill.skillName);
    if (res.ok) {
      message.success(`"${skill.skillName}" 安装成功`);
      installedKeySet.value.add(installedKey(skill));
      await loadSkills(); // 刷新已安装列表
    } else {
      message.error(res.error || "安装失败");
    }
  } catch {
    message.error("安装失败");
  } finally {
    installing.value = "";
  }
}

async function handleUninstall(skill) {
  installing.value = skill.id;
  try {
    const res = await toggleSkill(skill.skillName, false);
    if (res.ok) {
      message.success(`"${skill.skillName}" 已卸载`);
      installedKeySet.value.delete(installedKey(skill));
      await loadSkills();
    } else {
      message.error(res.error || "卸载失败");
    }
  } catch {
    message.error("卸载失败");
  } finally {
    installing.value = "";
  }
}

async function loadSkills() {
  refreshing.value = true;
  try {
    const res = await getSkills();
    if (Array.isArray(res)) {
      installedKeySet.value = new Set(
        res.map((s) => (s.source?.url ? `${shortSource(s.source.url)}@${s.name}` : s.name))
      );
    }
  } catch {
    // 静默失败
  } finally {
    refreshing.value = false;
  }
}

onMounted(() => {
  loadSkills();
});

onUnmounted(() => {
  cancelTask("skills-search");
});
</script>

<style scoped>
.market-page {
  padding: 0;
}

.search-bar {
  margin-bottom: 20px;
}

.result-count {
  font-size: 13px;
  color: #888;
  margin-bottom: 12px;
}

.market-card {
  cursor: pointer;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.skill-name {
  font-weight: 600;
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.repo-path {
  font-size: 12px;
  color: #888;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 0;
  gap: 12px;
  color: #999;
}

.welcome p {
  margin: 0;
  font-size: 14px;
}

.welcome .hint {
  font-size: 12px;
  color: #bbb;
}

.market-footer {
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid #efefef;
  text-align: center;
}

.market-footer .attribution {
  font-size: 12px;
  color: #bbb;
}

.market-footer .attribution a {
  color: #999;
  text-decoration: none;
}

.market-footer .attribution a:hover {
  color: #18a058;
}
</style>
