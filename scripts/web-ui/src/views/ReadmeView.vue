<template>
  <div class="readme-view">
    <div class="page-header">
      <h2>CLAUDE.md 文档</h2>
      <n-button size="small" @click="loadClaudeMd">
        <template #icon><n-icon><RefreshOutline /></n-icon></template>
        刷新
      </n-button>
    </div>

    <n-spin :show="loading">
      <transition name="fade">
        <div v-if="content" class="markdown-content" v-html="rendered" />
        <n-empty v-else-if="loaded" description="暂无 CLAUDE.md 文档" />
      </transition>
    </n-spin>
  </div>
</template>

<script setup>
import { ref, onMounted, nextTick } from "vue";
import { NIcon } from "naive-ui";
import { RefreshOutline } from "@vicons/ionicons5";
import { renderMd } from "../utils/markdown";
import { getClaudeMd } from "../api/skills";

const loading = ref(false);
const loaded = ref(false);
const content = ref(null);
const rendered = ref("");

async function loadClaudeMd() {
  loading.value = true;
  loaded.value = false;
  try {
    const res = await getClaudeMd();
    if (res.content) {
      content.value = res.content;
      await nextTick();
      rendered.value = renderMd(res.content);
    } else {
      content.value = null;
    }
  } catch {
    content.value = null;
  } finally {
    loading.value = false;
    loaded.value = true;
  }
}

onMounted(loadClaudeMd);
</script>

<style scoped>
.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}

.page-header h2 {
  font-size: 20px;
  font-weight: 600;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>