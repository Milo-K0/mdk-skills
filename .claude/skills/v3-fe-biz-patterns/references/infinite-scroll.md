# 滚动触底自动加载方案

## 概述

列表页滚动到底部时自动加载下一页数据，是 B 端中最常见的需求之一。本方案提供一套开箱即用的实现，覆盖主流业务场景。

## 核心思路

采用 **IntersectionObserver** 监听一个不可见的"哨兵元素"，当该元素进入视口时触发加载。

```
┌──────────────────┐
│    列表内容       │  ← 已加载的数据
│    ...            │
│    ...            │
│  ┌──────────┐    │
│  │ loading  │    │  ← 加载状态提示
│  └──────────┘    │
│  ▲ sentinel ◄────│── IntersectionObserver 监听此元素
└──────────────────┘
```

> 为什么不用 scroll 事件？IntersectionObserver 性能更好、不触发重排、且不依赖滚动容器的具体滚动逻辑。

## 自定义 Hook

```ts
import { ref, nextTick, onMounted, onUnmounted, type Ref } from 'vue'
import { useLoading } from '@/hooks/useLoading'

interface UseInfiniteScrollOptions<T> {
  /** 分页请求函数，返回当前页的数据数组。返回空数组时视为加载完毕 */
  fetcher: (page: number) => Promise<T[]>
  /** 滚动容器，不传则默认使用 viewport */
  root?: Ref<HTMLElement | null>
  /** 触发加载的提前量，默认 '100px'（提前 100px 触发） */
  rootMargin?: string
  /** 阈值，默认 0 */
  threshold?: number
  /** 是否立即加载第一页，默认 true */
  immediate?: boolean
}

export function useInfiniteScroll<T>(options: UseInfiniteScrollOptions<T>) {
  const { fetcher, root, rootMargin = '100px', threshold = 0, immediate = true } = options

  const data = ref<T[]>([]) as Ref<T[]>
  const { loading, withLoading } = useLoading()  // 详见 [use-loading.md](use-loading.md)
  const error = ref<Error | null>(null)
  const isFinished = ref(false)
  const page = ref(0)
  const sentinelRef = ref<HTMLElement | null>(null)

  let observer: IntersectionObserver | null = null
  let stopLoading = false  // 防止竞态：卸载或刷新时中断

  /** 加载下一页 */
  async function loadMore() {
    if (loading.value || isFinished.value) return

    error.value = null
    const currentPage = page.value + 1

    try {
      await withLoading(async () => {
        const res = await fetcher(currentPage)
        // 卸载后丢弃结果
        if (stopLoading) return

        if (res.length === 0) {
          isFinished.value = true
        } else {
          data.value.push(...res)
          page.value = currentPage
        }
      })
    } catch (e) {
      if (stopLoading) return
      error.value = e as Error
    }
  }

  /** 重置并重新加载 */
  async function refresh() {
    // 中断当前请求
    stopLoading = true
    await nextTick()
    stopLoading = false

    data.value = []
    page.value = 0
    isFinished.value = false
    error.value = null

    if (immediate) {
      await loadMore()
    }
  }

  /** 手动触发加载（对外暴露） */
  function triggerLoadMore() {
    loadMore()
  }

  function setupObserver() {
    observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMore()
        }
      },
      {
        root: root?.value ?? null,
        rootMargin,
        threshold,
      }
    )

    if (sentinelRef.value) {
      observer.observe(sentinelRef.value)
    }
  }

  onMounted(() => {
    setupObserver()
    if (immediate) {
      loadMore()
    }
  })

  onUnmounted(() => {
    stopLoading = true
    observer?.disconnect()
  })

  return {
    data,
    loading,
    error,
    isFinished,
    sentinelRef,
    refresh,
    loadMore: triggerLoadMore,
  }
}
```

## 组件中使用

```vue
<script setup lang="ts">
import { useInfiniteScroll } from '@/composables/useInfiniteScroll'

interface Item {
  id: number
  title: string
}

async function fetchList(page: number): Promise<Item[]> {
  const res = await fetch(`/api/list?page=${page}&size=20`)
  const json = await res.json()
  return json.data  // 假设接口返回 { data: Item[], total: number }
}

const { data, loading, error, isFinished, sentinelRef, refresh } = useInfiniteScroll<Item>({
  fetcher: fetchList,
})
</script>

<template>
  <div class="list-page">
    <div class="list-header">
      <button @click="refresh">刷新</button>
    </div>

    <div class="list-items">
      <div v-for="item in data" :key="item.id" class="list-item">
        {{ item.title }}
      </div>
    </div>

    <!-- 加载状态 -->
    <div v-if="loading && data.length === 0" class="status">首次加载中...</div>
    <div v-if="loading && data.length > 0" class="status">加载更多...</div>

    <!-- 错误状态 -->
    <div v-if="error" class="status error">
      加载失败：{{ error.message }}
      <button @click="loadMore">重试</button>
    </div>

    <!-- 加载完成 -->
    <div v-if="isFinished && data.length > 0" class="status">没有更多了</div>

    <!-- 空数据 -->
    <div v-if="!loading && data.length === 0 && isFinished" class="status empty">
      暂无数据
    </div>

    <!-- 哨兵元素：当此元素进入视口时触发加载 -->
    <div v-if="!isFinished" ref="sentinelRef" class="sentinel" />
  </div>
</template>

<style scoped>
.sentinel {
  height: 1px;
  pointer-events: none;
}
.status {
  padding: 16px;
  text-align: center;
  color: #999;
}
.status.error {
  color: #e74c3c;
}
</style>
```

## 适配不同场景

### 场景 1：指定滚动容器

在弹窗或固定高度的容器内滚动时：

```vue
<template>
  <div ref="scrollContainer" class="scroll-container">
    <div v-for="item in data" :key="item.id">{{ item.title }}</div>
    <div ref="sentinelRef" />
  </div>
</template>

<script setup lang="ts">
const scrollContainer = ref<HTMLElement | null>(null)

const { data, sentinelRef } = useInfiniteScroll<Item>({
  fetcher: fetchList,
  root: scrollContainer,
  rootMargin: '50px',
})
</script>
```

### 场景 2：带搜索/筛选

```vue
<script setup lang="ts">
const keyword = ref('')
const categoryId = ref('')

// 搜索条件变化时重置列表
watch([keyword, categoryId], () => {
  refresh()
})

const { data, ...rest } = useInfiniteScroll({
  fetcher: (page) => fetchList({ page, keyword: keyword.value, categoryId: categoryId.value }),
})
</script>
```

### 场景 3：手动触发（适用于"点击加载更多"）

```vue
<template>
  <div v-for="item in data" :key="item.id">{{ item.title }}</div>
  <button v-if="!isFinished" @click="loadMore" :disabled="loading">
    {{ loading ? '加载中...' : '点击加载更多' }}
  </button>
</template>
```

## 边界情况处理

| 场景 | 处理方式 |
|------|---------|
| 快速滚动到低部 | IntersectionObserver 自带节流，无需额外处理 |
| 组件卸载时请求未完成 | `stopLoading` 标志位丢弃回调结果，避免内存泄漏 |
| 请求失败 | 捕获异常，显示错误状态，提供重试按钮 |
| 接口返回空数组 | `isFinished` 置为 true，停止监听 |
| 搜索条件变化 | `refresh()` 重置全部状态并重新加载 |
| 上一次请求未完成时触发刷新 | `stopLoading` 中断旧请求 |
| 列表已有数据时 loading 态 | 区分首次加载（全屏 loading）和加载更多（底部 loading） |

## 注意事项

1. **分页从 1 开始**：绝大多数后端接口分页从 1 开始，按需调整 `page.value + 1` 的写法
2. **key 绑定**：列表渲染务必绑定 `:key`，避免 Vue 的 diff 问题
3. **容器 overflow**：如果容器内滚动，需要设置 `overflow-y: auto` 和固定高度
4. **数据量过大**：列表超过 1000 条建议配合虚拟滚动，不要单纯依赖无限加载
