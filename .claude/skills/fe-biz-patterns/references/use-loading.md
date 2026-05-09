# 通用 Loading 管理方案

## 概述

异步操作的 loading 状态管理是前端最基础的需求之一。`useLoading` 是一个极简的通用 loading 包装器，用最小的代码量解决 loading 状态控制问题。

## 源码

```ts
// src/hooks/useLoading.ts
import { ref } from 'vue'

export function useLoading(initial = false) {
  const loading = ref(initial)

  async function withLoading<T>(fn: () => Promise<T>): Promise<T> {
    loading.value = true
    try {
      return await fn()
    } finally {
      loading.value = false
    }
  }

  return { loading, withLoading }
}
```

核心逻辑只有一行：执行前设 `true`，finally 中设回 `false`，保证无论成功还是失败 loading 都能复位。

## 使用示例

### 表单提交

```vue
<script setup lang="ts">
const { loading, withLoading } = useLoading()

const onSubmit = async () => {
  await withLoading(() => updateUser(form.value))
}
</script>

<template>
  <van-button :loading="loading" @click="onSubmit">提交</van-button>
</template>
```

### 初始数据加载

```vue
<script setup lang="ts">
const { loading, withLoading } = useLoading(true)  // 初始就为 true

onMounted(() => {
  withLoading(async () => {
    await fetchUserInfo()
    await fetchPermissions()
  })
})
</script>

<template>
  <BaseLoading :loading="loading" type="spinner" text="正在加载..." vertical />
  <template v-if="!loading">
    <!-- 主体内容 -->
  </template>
</template>
```

### 多个独立 loading（初始加载 + 加载更多）

```vue
<script setup lang="ts">
// 首次加载
const { loading: initLoading, withLoading: withInitLoading } = useLoading()
// 加载更多
const { loading: moreLoading, withLoading: withMoreLoading } = useLoading()

const onLoadMore = () => {
  withMoreLoading(() => fetchHouseList(page + 1))
}

onMounted(() => {
  withInitLoading(async () => {
    await fetchHotSuggests()
    await fetchCategories()
    await fetchHouseList()
  })
})
</script>

<template>
  <!-- 首次加载用全屏 loading -->
  <BaseLoading :loading="initLoading" type="spinner" vertical />
  <!-- 加载更多只影响底部 -->
  <div v-if="moreLoading">加载更多...</div>
</template>
```

## 常见问题

| 场景 | 处理方式 |
|------|---------|
| 重复点击提交 | `loading` 为 true 时按钮置灰 / `:loading` 属性，无需额外逻辑 |
| 多个请求并行 | 需要分别管理 loading 时创建多个 `useLoading` 实例 |
| 组件卸载 | 不影响，`withLoading` 的 finally 中赋值不会有问题（Vue 会处理） |
| 需要 loading 之外的状态 | 搭配 `error`、`data` 等额外 ref 使用，`useLoading` 只负责 loading |

## 注意事项

1. **不要滥用**：简单的 Boolean 控制直接写模板里就行，不需要每个异步操作都抽成一个 hook
2. **区分 loading 粒度**：页面级 loading 用一个实例，列表加载更多用另一个实例，互不干扰
3. **`withLoading` 的返回值**：它返回的是 `fn()` 的 Promise 结果，可以用它链式处理后续逻辑
