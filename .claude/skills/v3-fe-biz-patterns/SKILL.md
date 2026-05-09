---
name: v3-fe-biz-patterns
description: 前端Vue3业务模式库，收录 MaDeKang 在实际业务中沉淀的前端方案和最佳实践。当用户要求实现包含以下特征的功能时使用：loading/加载/加载态、滚动加载/无限滚动/触底加载、数据导入导出、批量操作、表单联动、权限控制、大列表渲染、文件上传、实时搜索、拖拽排序、Service层封装/请求层/axios封装、Pinia Store模式/状态管理/分页数据管理、Tab 锚点/TabAnchor/带锚点滚动的 Tab 切换/吸顶 Tab 栏/浮动 Tab 栏/Tab 滑动指示器等常见前端业务场景。
---

# 前端业务模式库

MaDeKang 实战沉淀的前端业务方案集合，覆盖日常开发中高频出现的业务场景。

每个方案独立成篇，按需加载，避免上下文浪费。

## 业务方案导航

| 方案 | 适用场景 | 参考文档 |
|------|---------|---------|
| 通用 loading 管理 | 表单提交、数据加载、异步操作的 loading 状态控制 | [use-loading.md](references/use-loading.md) |
| 滚动触底自动加载 | 列表滚动加载更多、无限滚动、分页拉取 | [infinite-scroll.md](references/infinite-scroll.md) |
| Service 层封装 | axios 实例封装、API 模块组织、拦截器管理、多 API 源隔离 | [service-layer.md](references/service-layer.md) |
| Pinia Store 模式 | Setup Store 格局、分页数据管理、storeToRefs 解构规范 | [pinia-store.md](references/pinia-store.md) |
| Tab 锚点滚动 | TabAnchor 锚点 Tab 组件：自动/手动模式、顶栏/侧栏布局、slide/scale 指示器、sticky 吸顶、float 浮动、IntersectionObserver 自动追踪、自定义 Tab 按钮 | [tab-anchor.md](references/tab-anchor.md) |

> **使用方式**：根据用户需求匹配上方方案，点击对应链接阅读完整实现文档，按文档中的模式生成代码。选择方案后**必须向用户确认**再执行。

## 扩展指南

新增业务方案时，在 `references/` 下创建对应的 `.md` 文件，并在上表补充一行。
