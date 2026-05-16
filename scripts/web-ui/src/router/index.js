import { createRouter, createWebHistory } from "vue-router";
import Dashboard from "../views/Dashboard.vue";
import SceneSwitch from "../views/SceneSwitch.vue";
import Settings from "../views/Settings.vue";
import ReadmeView from "../views/ReadmeView.vue";
import MarketPage from "../views/MarketPage.vue";

const routes = [
  { path: "/", name: "Dashboard", component: Dashboard, meta: { title: "仪表盘" } },
  { path: "/market", name: "Market", component: MarketPage, meta: { title: "技能市场" } },
  { path: "/scenes", name: "Scenes", component: SceneSwitch, meta: { title: "场景切换" } },
  { path: "/settings", name: "Settings", component: Settings, meta: { title: "设置" } },
  { path: "/readme", name: "ClaudeMd", component: ReadmeView, meta: { title: "CLAUDE.md" } },
];

export default createRouter({
  history: createWebHistory(),
  routes,
});
