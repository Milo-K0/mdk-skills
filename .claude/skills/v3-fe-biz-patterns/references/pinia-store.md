# Pinia Store 封装方案

## 概述

基于 Pinia Setup Store（Composition API 风格）的状态管理方案。

核心模式：
1. **Setup Store 格局** — `defineStore` + Composition API，天然支持响应式
2. **异步 action + loading 分离** — store 只管理数据，loading 状态交给 view 层的 `useLoading`
3. **分页数据管理** — 首屏替换 / 翻页追加的通用模式

## 目录结构

```
src/stores/
  home.ts    -- 首页 store
  city.ts    -- 城市 store
```

每个文件对应一个业务域，与 service/modules 一一对应。

## Setup Store 格局

```ts
export const useHomeStore = defineStore('home', () => {
  // --- 状态 ---
  const xxx = ref<T>(...)

  // --- 计算属性（可选） ---
  const xxxName = computed(() => ...)

  // --- 异步操作 ---
  const fetchXxx = async () => {
    const res = await getXxx()
    xxx.value = res.data || []
  }

  // --- 同步操作 ---
  const setXxx = (val: T) => { xxx.value = val }

  return { xxx, xxxName, fetchXxx, setXxx }
})
```

### 命名规范

| 项目 | 规范 |
|------|------|
| Store 变量 | `use[Name]Store` |
| Store ID | 小写英文，与文件名一致 |
| 导出方式 | `export const`（统一使用命名导出） |
| 状态 | `ref()` 定义原始数据 |
| 派生 | `computed()` 定义计算属性 |
| 异步操作 | `fetch` / `load` 前缀 |
| 同步操作 | `set` / `select` 前缀，动词主导 |

## 异步 Action 模式

### 原则：Store 只管数据，不管 UI 状态

store 中的异步函数只负责获取数据、更新状态，不管理 loading/error：

```ts
const fetchHotSuggests = async () => {
  const res = await getHotSuggests()
  hotSuggests.value = res.data || []
}
```

View 层通过 `useLoading` 组合多个 action：

```ts
// Home.vue
const { loading: initLoading, withLoading } = useLoading()

onMounted(() => {
  withLoading(async () => {
    await fetchHotSuggests()
    await fetchCategories()
    await fetchHouseList()
  })
})
```

这样 store 保持纯数据逻辑，view 控制 UI 状态粒度（可以多个 action 共享一个 loading，也可以各自独立）。

## 分页数据管理

### 核心状态

```ts
const list = ref<T[]>([])      // 列表数据
const currentPage = ref(1)      // 当前页码
const hasMore = ref(true)       // 是否还有更多
```

### 加载函数

```ts
const fetchList = async (page: number = 1) => {
  const res = await getList(page)
  // 假设后端返回 { errcode: 0, data: [...] }
  if (res.errcode === 0) {
    if (page === 1) {
      list.value = res.data || []          // 首页：替换
    } else {
      list.value.push(...(res.data || [])) // 翻页：追加
    }
    currentPage.value = page
    hasMore.value = (res.data || []).length > 0
  }
}
```

### View 层使用

```vue
<script setup>
const { list, currentPage, hasMore } = storeToRefs(store)
const { fetchList } = store

// 首次加载
onMounted(() => fetchList())

// 加载更多
function onLoadMore() {
  if (!hasMore.value) return
  fetchList(currentPage.value + 1)
}
</script>

<template>
  <div v-for="item in list" :key="item.id">{{ item.name }}</div>
  <div v-if="hasMore" @click="onLoadMore">加载更多</div>
</template>
```

### 边界处理

| 场景 | 处理 |
|------|------|
| 空数据 | `res.data || []` 保底，避免 `.push(undefined)` |
| 已加载完毕 | `hasMore` 为 false 时拦截加载请求 |
| 搜索条件变化 | 重置 page = 1，重新 fetchList |
| 后端页码不从 1 开始 | 调整 `page === 1` 的判断逻辑 |

## View 层消费 Store 的方式

### 推荐：解构响应式状态 + 保留 action

```ts
import { useHomeStore } from '@/stores/home'
import { storeToRefs } from 'pinia'

const store = useHomeStore()
// 响应式状态：必须用 storeToRefs 包裹，否则会丢失响应性
const { hotSuggests, houseList, hasMore } = storeToRefs(store)
// 非响应式方法/action：直接从 store 实例解构
const { fetchHotSuggests, fetchHouseList } = store
```

### storeToRefs 规则

| 类型 | 解构方式 | 原因 |
|------|---------|------|
| `ref` / `computed` | `storeToRefs(store)` | 保持响应性 |
| 函数（action） | `store.xxx` 或解构 | 本身就是普通函数，无响应式问题 |
| 普通值 | `store.xxx` | 非响应式属性 |

## 注意事项

1. **不要在 store 外直接修改 `storeToRefs` 的值**：`storeToRefs` 返回的是 ref，改 `xxx.value = ...` 会直接修改 store 状态。如果只是想取值不改值，用 `toRef(store, 'xxx')` 只读
2. **避免 store 循环依赖**：Store A 调用 Store B 的 action 时，在 action 内部 `useXxxStore()`，不要在模块顶层调用
3. **SSR 兼容**：`useStore()` 调用要在组件的 `setup` 或 `pinia` 实例已挂载后执行
