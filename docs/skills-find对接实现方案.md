# skills find 对接实现方案

---

## 一、数据流

```
用户输入 "vue" → 输入框（300ms 防抖）
                    ↓
              POST /api/skills/search { keyword: "vue" }
                    ↓
              server.js exec npx skills find vue
                    ↓
              捕获 stdout，解析 ANSI 文本 → JSON
                    ↓
              返回 [{ skillName, repo, installCount, sourceUrl, ... }]
                    ↓
              前端渲染技能卡片列表
                    ↓
              用户点击"安装"
                    ↓
              POST /api/skills/search/install
              → exec npx skills add owner/repo --skill skillName
```

---

## 二、`skills find` 输出格式分析

**实际输出**（以 `skills find vue` 为例）：

```
Install with npx skills add <owner/repo@skill>

antfu/skills@vue                         21.9K installs
└ https://skills.sh/antfu/skills/vue

hyf0/vue-skills@vue-best-practices       21.4K installs
└ https://skills.sh/hyf0/vue-skills/vue-best-practices

hyf0/vue-skills@vue-debug-guides         13.1K installs
└ https://skills.sh/hyf0/vue-skills/vue-debug-guides
...
```

**规律**：
- 首行是提示头，跳过
- 每条结果 **固定占两行**：
  - 行1：`<owner>/<repo>@<skill>` + install count（带 ANSI 颜色码）
  - 行2：`└ https://skills.sh/<owner>/<repo>/<skill>`
- 结果之间空行分隔

---

## 三、后端解析逻辑

### 3.1 去除 ANSI 颜色码

`skills find` 输出带颜色，需要先剥离：

```js
function stripAnsi(str) {
  // eslint-disable-next-line no-control-regex
  return str.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '')
}
```

也可以用现成的 `strip-ansi` 包（周下载 2 亿+），不过这种小功能自己写两行就行。

### 3.2 解析单条结果

```js
// 行1: antfu/skills@vue                         21.9K installs
// 行2: └ https://skills.sh/antfu/skills/vue
// ──────────── 解析 ────────────
// { owner: "antfu", repo: "skills", skillName: "vue", installCount: 21900 }

const INSTALL_RE = /^(\S+)\/(\S+)@(\S+)\s+([\d.]+[KMB]?)\s+installs$/
const URL_RE = /^└\s+(https?:\/\/\S+)$/
```

### 3.3 主解析函数

```js
function parseSkillsFindOutput(stdout) {
  const lines = stripAnsi(stdout).split('\n').filter(Boolean)
  const results = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()

    // 跳过提示头
    if (line.startsWith('Install with') || line.startsWith('npx skills')) continue

    const match = line.match(/^(\S+?)\/(\S+?)@(\S+?)\s{2,}([\d.]+[KMB]?)\s+installs$/)
    if (match) {
      const [, owner, repo, skillName, installStr] = match
      const urlLine = lines[i + 1]?.trim() || ''
      const urlMatch = urlLine.match(/^└\s+(https?:\/\/\S+)$/)

      results.push({
        id: `${owner}/${repo}@${skillName}`,
        owner,
        repo,
        skillName,
        installCount: parseInstallCount(installStr),
        installLabel: installStr,
        sourceUrl: urlMatch?.[1] || `https://skills.sh/${owner}/${repo}/${skillName}`,
        installCommand: `${owner}/${repo}`
      })
      i++ // 跳过 URL 行
    }
  }

  return results
}

function parseInstallCount(str) {
  const num = parseFloat(str)
  if (str.endsWith('K')) return Math.round(num * 1000)
  if (str.endsWith('M')) return Math.round(num * 1000000)
  if (str.endsWith('B')) return Math.round(num * 1000000000)
  return Math.round(num)
}
```

### 3.4 API 端点

```js
// server.js 新增

// POST /api/skills/search
if (url === '/api/skills/search' && method === 'POST') {
  const { keyword } = JSON.parse(body)
  if (!keyword || keyword.trim().length < 1) {
    res.end(JSON.stringify({ results: [] }))
    return
  }

  try {
    const stdout = execSync(`npx skills find ${escapeShellArg(keyword)}`, {
      cwd: projectDir,
      timeout: 30000
    })
    const results = parseSkillsFindOutput(stdout.toString())
    res.end(JSON.stringify({ results }))
  } catch (e) {
    // skills find 无匹配时可能非0退出
    res.end(JSON.stringify({ results: [] }))
  }
}
```

### 3.5 安装端点

```js
// POST /api/skills/search/install
if (url === '/api/skills/search/install' && method === 'POST') {
  const { repo, skillName, scope } = JSON.parse(body)
  // scope: "project" | "global"
  const scopeFlag = scope === 'global' ? '-g' : ''
  try {
    execSync(`npx skills add ${repo} --skill "${skillName}" ${scopeFlag}`, {
      cwd: projectDir,
      timeout: 60000
    })
    res.end(JSON.stringify({ success: true }))
  } catch (e) {
    res.end(JSON.stringify({ success: false, error: e.message }))
  }
}
```

---

## 四、前端实现

### 4.1 市场页设计

新路由 `/market`，或者作为 Dashboard 的一个 Tab。

**页面结构**：

```
┌──────────────────────────────────────────┐
│  技能市场                                  │
│  ┌──────────────────────────────────────┐ │
│  │  🔍 搜索技能...              [搜索]  │ │
│  └──────────────────────────────────────┘ │
│                                           │
│  搜索结果（6 条）                          │
│  ┌────────┐ ┌────────┐ ┌────────┐        │
│  │ vue    │ │ vue-   │ │ vue-   │        │
│  │ 21.9K  │ │ best-  │ │ debug- │        │
│  │ antfu  │ │ pract. │ │ guides │        │
│  │ [安装] │ │ 21.4K  │ │ 13.1K  │        │
│  │        │ │ hyf0   │ │ hyf0   │        │
│  │        │ │ [安装] │ │ [安装] │        │
│  └────────┘ └────────┘ └────────┘        │
│  ┌────────┐ ┌────────┐ ┌────────┐        │
│  │ ...    │ │ ...    │ │ ...    │        │
│  └────────┘ └────────┘ └────────┘        │
└──────────────────────────────────────────┘
```

### 4.2 交互细节

| 交互 | 行为 |
|------|------|
| 输入关键词 | 300ms 防抖后自动搜索（或点搜索按钮） |
| 搜索中 | 卡片区域显示加载骨架屏 |
| 无结果 | 显示空状态提示 |
| 有结果 | 渲染技能卡片网格 |
| 点安装 | 按钮变 loading → 调安装接口 → 成功后变"已安装" |
| 已安装标记 | 对比本地已安装技能列表，给已安装的加标记 |

### 4.3 API 调用

```js
// src/api/skills.js 新增

export async function searchSkills(keyword) {
  const res = await fetch('/api/skills/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keyword })
  })
  return res.json()
}

export async function installFromMarket(repo, skillName, scope = 'project') {
  const res = await fetch('/api/skills/search/install', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repo, skillName, scope })
  })
  return res.json()
}
```

### 4.4 核心组件

```vue
<!-- MarketPage.vue（新页面）-->
<template>
  <n-input
    v-model:value="keyword"
    placeholder="搜索技能，如 vue、react、git..."
    clearable
    @input="onSearchInput"
  >
    <template #prefix>
      <n-icon><SearchOutline /></template>
  </n-input>

  <n-grid v-if="results.length" :cols="3" :x-gap="16" :y-gap="16">
    <n-gi v-for="skill in results" :key="skill.id">
      <n-card :title="skill.skillName" size="small">
        <template #header-extra>
          <n-tag>{{ skill.installLabel }}</n-tag>
        </template>
        <p class="repo-info">{{ skill.owner }}/{{ skill.repo }}</p>
        <n-button
          size="small"
          type="primary"
          :loading="installing === skill.id"
          :disabled="isInstalled(skill)"
          @click="handleInstall(skill)"
        >
          {{ isInstalled(skill) ? '已安装' : '安装' }}
        </n-button>
      </n-card>
    </n-gi>
  </n-grid>

  <n-empty v-else-if="searched && !loading" description="未找到匹配的技能" />
</template>
```

---

## 五、调用方式

**选择方案 B：将 `skills` 安装为 npm 依赖，直接调二进制。**

```json
// package.json
"dependencies": {
  "skills": "^1.5.6"
}
```

### 5.1 二进制路径

不经过 npx，直接调 `node_modules/.bin/skills`：

```js
// server.js 顶部，路径定义区新增
const skillsBin = (() => {
  const binDir = path.join(projectRoot, 'node_modules', '.bin');
  const candidates = ['skills', 'skills.cmd', 'skills.ps1'];
  for (const name of candidates) {
    const full = path.join(binDir, name);
    if (fs.existsSync(full)) return `"${full}"`;
  }
  // fallback
  return `"${path.join(binDir, process.platform === 'win32' ? 'skills.cmd' : 'skills')}"`;
})();
```

> 注：加双引号包裹路径，防止 Windows 路径含空格导致 exec 失败。

### 5.2 与 npx 调用的区别

| | npx 调用 | 直接调二进制 |
|--|---------|------------|
| 命令 | `npx --yes skills add` | `${skillsBin} add` |
| `--yes` | npx 的自动确认标志 | 去掉（非 npx 不需要） |
| `-y` | skills add 的静默标志 | 保留 |
| 下载延迟 | 首次需下载 | 无（已安装） |
| 版本 | 取决于 npx 缓存 | package.json 锁定 |

---

## 六、涉及改动的文件

### 6.1 `package.json` — 新增依赖

```json
"dependencies": {
  "skills": "^1.5.6"
}
```

### 6.2 `server.js` — 二进制路径 + 替换 3 处 + 新增 2 处

**① 顶部新增 skillsBin 定义**（第 22 行附近）：

```js
const skillsBin = (() => {
  const binDir = path.join(projectRoot, 'node_modules', '.bin');
  const candidates = ['skills', 'skills.cmd', 'skills.ps1'];
  for (const name of candidates) {
    const full = path.join(binDir, name);
    if (fs.existsSync(full)) return `"${full}"`;
  }
  return `"${path.join(binDir, process.platform === 'win32' ? 'skills.cmd' : 'skills')}"`;
})();
```

**② 替换第 625 行（pull 预览）**：

```js
// before
await runAsync("npx --yes skills add \"" + url + "\" --copy -y -a claude-code", { cwd: tmpDir, taskId: "npx-pull-preview" });
// after
await runAsync(skillsBin + " add \"" + url + "\" --copy -y -a claude-code", { cwd: tmpDir, taskId: "skills-pull-preview" });
```

**③ 替换第 801 行（更新单个技能）**：

```js
// before
await runAsync("npx --yes skills add \"" + source.url + "\" --copy -y -a claude-code", { cwd: tmpDir, taskId: "npx-update-" + name });
// after
await runAsync(skillsBin + " add \"" + source.url + "\" --copy -y -a claude-code", { cwd: tmpDir, taskId: "skills-update-" + name });
```

**④ 替换第 871 行（批量更新）**：

```js
// before
await runAsync("npx --yes skills add \"" + url + "\" --copy -y -a claude-code", { cwd: tmpDir, taskId: "npx-batch" });
// after
await runAsync(skillsBin + " add \"" + url + "\" --copy -y -a claude-code", { cwd: tmpDir, taskId: "skills-batch" });
```

**⑤ 新增 search 端点**：

```js
// POST /api/skills/search
if (url === '/api/skills/search' && method === 'POST') {
  const { keyword } = JSON.parse(body)
  if (!keyword || keyword.trim().length < 1) {
    res.end(JSON.stringify({ results: [] }))
    return
  }
  try {
    const stdout = execSync(skillsBin + " find " + escapeShellArg(keyword), {
      cwd: projectRoot,
      timeout: 30000
    })
    const results = parseSkillsFindOutput(stdout.toString())
    res.end(JSON.stringify({ results }))
  } catch (e) {
    res.end(JSON.stringify({ results: [] }))
  }
}
```

**⑥ 新增 install-from-market 端点**：

```js
// POST /api/skills/search/install
if (url === '/api/skills/search/install' && method === 'POST') {
  const { repo, skillName } = JSON.parse(body)
  try {
    await runAsync(skillsBin + " add " + repo + " --skill \"" + skillName + "\" -y", {
      cwd: projectRoot,
      taskId: "skills-install-" + skillName
    })
    // 写入 pull-source，供 Dashboard 分组
    addPullSource(skillName, repo)
    res.end(JSON.stringify({ success: true }))
  } catch (e) {
    res.end(JSON.stringify({ success: false, error: e.message }))
  }
}
```

### 6.3 前端文件（增量，不改现有）

| 文件 | 改动 |
|------|------|
| `src/api/skills.js` | 新增 `searchSkills()` 和 `installFromMarket()` |
| `src/router/index.js` | 新增 `/market` 路由 |
| `src/views/MarketPage.vue` | 新建：技能市场搜索页 |

### 汇总

```
改动文件清单：
  package.json             +1 行（dependencies）
  server.js                ~3 行替换 + ~50 行新增
  src/api/skills.js        +2 个函数
  src/router/index.js      +1 条路由
  src/views/MarketPage.vue 新建文件
  cli.js / core.js         不动
```

---

## 七、使用 npx 的遗留代码

`cleanNpxTemp()` 函数（第 231 行）会清理 `os.tmpdir()` 下 `skills-*` 和 `mdk-*` 开头的临时目录。改用直接调用后不再产生 `skills-*` 目录，但保留此函数无害，可继续清理旧的残留。

cli.js 中的 `npx mdk-skills` 字样（帮助文本）不需要改动，那是用户调用 mdk-skills 自身的方式，不是调用 skills 包。

---

## 八、Dashboard 按仓库归类

从技能市场安装的技能，在 Dashboard 首页**自动按 Git 仓库归类**，不需要额外开发。

### 工作原理

Dashboard 现有的分组逻辑（Dashboard.vue 第 666-691 行 `groupedSkills`）是按 `skill.source.url` 分组的：

```js
// Dashboard.vue 已有逻辑
const key = isRemote ? skill.source.url : "__local__";
// 同一 url 的技能自动归为一组
```

所以只要安装时把 `owner/repo` 记录到 `.pull-source.json` 中，Dashboard 就自动分组。

### 安装时的记录逻辑

从市场安装时，`search/install` 端点不仅要调用 `skills add`，还要写 `.pull-source.json`（已在第六节 ⑥ 中实现）：

```js
addPullSource(skillName, repo)
// → { "vue-best-practices": { url: "hyf0/vue-skills", installedAt: "..." } }
```

### 最终效果

```
Dashboard 首页
  ┌─────────────────────────────────────────┐
  │ ● hyf0/vue-skills（远程）         [2个技能] │
  │  ┌────────────┐ ┌────────────────────┐   │
  │  │ vue-best   │ │ vue-debug-guides   │   │
  │  │ practices  │ │                    │   │
  │  └────────────┘ └────────────────────┘   │
  ├─────────────────────────────────────────┤
  │ ● antfu/skills（远程）            [1个技能] │
  │  ┌────────────┐                          │
  │  │ vue        │                          │
  │  └────────────┘                          │
  └─────────────────────────────────────────┘
```

不加一行分组代码，全复用现有逻辑。

---

## 九、潜在问题及处理

| 问题 | 处理 |
|------|------|
| `skills find` 无匹配时非0退出 | try-catch 兜底，返回空数组 |
| 搜索超时 | timeout 设 30s，超时返回空 |
| 频繁搜索 | 前端 300ms 防抖，同一关键词重复请求走缓存 |
| 安装时 `skills add` 需要用户确认 | `skills add owner/repo --skill name -y` 静默安装 |
| ANSI 转义影响解析 | 先 stripAnsi 再 regex |
| 搜索结果含特殊字符 | shell 参数 escape |

---

*文档版本: 1.0*
*作者: XiaoMa*
