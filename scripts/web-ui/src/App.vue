<template>
  <n-config-provider :theme="theme" :locale="zhCN" :date-locale="dateZhCN">
    <n-message-provider>
      <n-dialog-provider>
      <n-notification-provider>
        <n-layout class="app-layout">
          <!-- 导航栏 -->
          <n-layout-header class="app-header" bordered>
            <div class="header-inner">
              <div class="header-left">
                <span class="logo">mdk-skills</span>
                <n-menu
                  v-model:value="activeKey"
                  mode="horizontal"
                  :options="menuOptions"
                  @update:value="onMenuChange"
                />
              </div>
              <div class="header-right">
                <div v-if="statusData" class="header-status">
                  <span class="header-status-item" title="已启用技能数">
                    <n-icon size="14" color="#18a058"><CheckmarkCircleOutline /></n-icon>
                    <span>{{ statusData.enabledCount }}/{{ statusData.totalCount }}</span>
                  </span>
                  <span class="header-status-divider" />
                  <span class="header-status-item" title="当前场景">
                    <n-icon size="14" color="#2080f0"><SwapHorizontalOutline /></n-icon>
                    <span>{{ statusData.activeProfile?.name || "自定义" }}</span>
                  </span>
                  <span class="header-status-divider" />
                  <span
                    class="header-status-item clickable"
                    title="CLAUDE.md 状态，点击查看"
                    @click="$router.push({ name: 'ClaudeMd' })"
                  >
                    <n-icon size="14" :color="statusData.hasClaudeMd ? '#18a058' : '#d03050'"><DocumentTextOutline /></n-icon>
                    <span>{{ statusData.hasClaudeMd ? "已就绪" : "未创建" }}</span>
                  </span>
                </div>
                <n-tag
                  v-if="statusData"
                  :type="statusData.sourcePath ? 'success' : 'warning'"
                  size="small"
                >
                  {{ statusData.sourcePath ? "已连接" : "未设置" }}
                </n-tag>
                <n-button quaternary size="small" @click="$router.push({ name: 'Market' })">
                  <template #icon><n-icon><CartOutline /></n-icon></template>
                  市场
                </n-button>
                <n-button quaternary size="small" @click="toggleTheme">
                  <template #icon>
                    <n-icon><MoonOutline v-if="!darkMode" /><SunnyOutline v-else /></n-icon>
                  </template>
                </n-button>
              </div>
            </div>
          </n-layout-header>

          <!-- 内容区 -->
          <n-layout-content class="app-content">
            <transition name="fade" mode="out-in">
              <router-view @refresh="loadStatus" />
            </transition>
          </n-layout-content>
        </n-layout>
      </n-notification-provider>
      </n-dialog-provider>
    </n-message-provider>
  </n-config-provider>
</template>

<script setup>
import { h, ref, onMounted, computed, watch } from "vue";
import { useRouter, useRoute } from "vue-router";
import { NIcon, zhCN, dateZhCN, darkTheme } from "naive-ui";
import {
  AppsOutline,
  SwapHorizontalOutline,
  CogOutline,
  DocumentTextOutline,
  CheckmarkCircleOutline,
  MoonOutline,
  SunnyOutline,
  CartOutline,
} from "@vicons/ionicons5";
import { getStatus } from "./api/skills";

const router = useRouter();
const route = useRoute();

const statusData = ref(null);

const darkMode = ref(localStorage.getItem("mdk-theme") === "dark");

const theme = computed(() => (darkMode.value ? darkTheme : null));

watch(darkMode, (val) => {
  localStorage.setItem("mdk-theme", val ? "dark" : "light");
  document.documentElement.setAttribute("data-theme", val ? "dark" : "light");
});

function toggleTheme() {
  darkMode.value = !darkMode.value;
}

const menuOptions = [
  {
    label: "仪表盘",
    key: "Dashboard",
    icon: () => h(NIcon, null, { default: () => h(AppsOutline) }),
  },
  {
    label: "场景切换",
    key: "Scenes",
    icon: () => h(NIcon, null, { default: () => h(SwapHorizontalOutline) }),
  },
  {
    label: "设置",
    key: "Settings",
    icon: () => h(NIcon, null, { default: () => h(CogOutline) }),
  },
  {
    label: "CLAUDE.md",
    key: "ClaudeMd",
    icon: () => h(NIcon, null, { default: () => h(DocumentTextOutline) }),
  },
];

const activeKey = ref(route.name || "Dashboard");

function onMenuChange(key) {
  router.push({ name: key });
}

router.afterEach((to) => {
  activeKey.value = to.name;
});

async function loadStatus() {
  try {
    statusData.value = await getStatus();
  } catch {
    // 静默失败
  }
}

onMounted(() => {
  loadStatus();
  document.documentElement.setAttribute("data-theme", darkMode.value ? "dark" : "light");
});
</script>

<style>
@import "./styles/main.css";

.fade-enter-active,
.fade-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.fade-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.fade-leave-to {
  opacity: 0;
}

.header-status {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-right: 8px;
}

.header-status-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #666;
  white-space: nowrap;
}

.header-status-item.clickable {
  cursor: pointer;
}

.header-status-item.clickable:hover {
  color: #2080f0;
}

.header-status-divider {
  width: 1px;
  height: 14px;
  background: #e0e0e0;
}
</style>
