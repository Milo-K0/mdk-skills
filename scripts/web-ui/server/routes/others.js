const path = require("path");
const fs = require("fs");
const core = require("../../../core");
const utils = require("../utils");
const { ctx } = require("../context");

function register(router) {

  // ----------------------------------------------------------------
  // GET /api/readme — 获取根目录 README.md
  // ----------------------------------------------------------------
  router.get("/api/readme", async (req, res) => {
    if (!ctx.skillsSource) return utils.sendJSON(res, { content: null, found: false });
    const p = path.join(ctx.skillsSource, "README.md");
    let content = null;
    if (await utils.pathExists(p)) {
      content = await fs.promises.readFile(p, "utf-8");
    }
    return utils.sendJSON(res, { content, found: !!content });
  });

  // ----------------------------------------------------------------
  // GET /api/skills-readme — 获取技能目录 README.md
  // ----------------------------------------------------------------
  router.get("/api/skills-readme", async (req, res) => {
    if (!ctx.skillsSource) return utils.sendJSON(res, { content: null, found: false });
    const p = path.join(ctx.skillsSource, "skills", "README.md");
    let content = null;
    if (await utils.pathExists(p)) {
      content = await fs.promises.readFile(p, "utf-8");
    }
    return utils.sendJSON(res, { content, found: !!content });
  });

  // ----------------------------------------------------------------
  // GET /api/claudemd — 获取 Agent 配置文件内容
  // ----------------------------------------------------------------
  router.get("/api/claudemd", async (req, res) => {
    const agentCfg = ctx.getAgentConfig();
    const configFileName = agentCfg.configFile;
    const configPaths = ctx.skillsSource && configFileName
      ? [path.join(ctx.skillsSource, configFileName), path.join(ctx.projectRoot, configFileName)]
      : [path.join(ctx.projectRoot, "CLAUDE.md")];
    let content = null;
    for (const p of configPaths) {
      if (await utils.pathExists(p)) {
        content = await fs.promises.readFile(p, "utf-8");
        break;
      }
    }
    return utils.sendJSON(res, { content, found: !!content });
  });

  // ----------------------------------------------------------------
  // POST /api/readme/create — 创建 README.md 文档
  // ----------------------------------------------------------------
  router.post("/api/readme/create", async (req, res) => {
    const body = await utils.parseBody(req);
    const mdkSettings = await ctx.readMdkSettings();
    const sourcePath = mdkSettings.sourcePath;
    if (!sourcePath) return utils.sendJSON(res, { error: "未绑定本地源" }, 400);

    const { root, skills, projectName, teamName } = body;
    const name = projectName || "我的技能仓库";
    const team = teamName || "未设定";
    const created = [];
    const skipped = [];

    const skillsDir = path.join(sourcePath, "skills");
    const skillNames = await utils.pathExists(skillsDir)
      ? await core.listSkillDirs(skillsDir)
      : [];
    const skillsList = skillNames.length
      ? skillNames.map((s) => `- \`${s}\``).join("\n")
      : "<!-- 暂无技能 -->";

    // 根目录 README.md
    if (root) {
      const rootPath = path.join(sourcePath, "README.md");
      if (!(await utils.pathExists(rootPath))) {
        const tmpl = `# ${name}

> 维护团队：${team}

## 简介

<!--
在这里写这个技能仓库的简介。

示例：
本仓库包含面向 mdk-engineer 的前端开发技能集，涵盖 Vue3 组件开发、Chrome DevTools 使用、性能优化等方向。
-->

## 技能列表

${skillsList}

## 使用方式

本仓库通过 mdk-skills 管理技能，连接本地源后即可在 Web UI 中查看和安装技能。

## License

<!-- 许可证信息 -->
`;
        await fs.promises.writeFile(rootPath, tmpl, "utf-8");
        created.push("README.md");
      } else {
        skipped.push("README.md");
      }
    }

    // skills/README.md
    if (skills) {
      const skillsReadmePath = path.join(skillsDir, "README.md");
      if (!(await utils.pathExists(skillsReadmePath))) {
        const tmpl = `# 技能说明

## 快速开始

<!--
安装 mdk-skills 后连接本仓库，即可在 Web UI 中查看所有技能。
-->

## 场景建议

<!--
这里可以写哪些技能适合一起使用，不同开发场景下的推荐组合。

示例：
- 日常开发：启用代码格式化、ESLint 校验、Git 辅助
- 性能优化：启用 Lighthouse、Bundle Analysis
-->

## 注意事项

<!--
技能使用过程中的注意事项。
-->
`;
        await fs.promises.writeFile(skillsReadmePath, tmpl, "utf-8");
        created.push("skills/README.md");
      } else {
        skipped.push("skills/README.md");
      }
    }

    return utils.sendJSON(res, { ok: true, created, skipped });
  });

  // ----------------------------------------------------------------
  // GET /api/diagnose — 健康检查
  // ----------------------------------------------------------------
  router.get("/api/diagnose", async (req, res) => {
    if (!ctx.skillsSource || !ctx.pkgSkillsSource) {
      return utils.sendJSON(res, { error: "未设置技能目录，请在设置中连接" }, 400);
    }
    const results = [];
    const pkgSkills = await core.getPackageSkills(ctx.skillsSource);
    for (const skill of pkgSkills) {
      const skillDir = path.join(ctx.skillsDest, skill.name);
      const issues = [];
      if (!(await utils.pathExists(skillDir))) {
        issues.push("未安装");
      } else {
        if (!(await utils.pathExists(path.join(skillDir, "SKILL.md")))) {
          issues.push("缺少 SKILL.md");
        } else if (!(await core.parseFrontmatter(skillDir))) {
          issues.push("SKILL.md frontmatter 格式异常");
        }
      }
      results.push({
        name: skill.name,
        healthy: issues.length === 0,
        issues,
      });
    }
    return utils.sendJSON(res, results);
  });

  // ----------------------------------------------------------------
  // POST /api/tasks/cancel — 取消正在执行的 npx 操作
  // ----------------------------------------------------------------
  router.post("/api/tasks/cancel", async (req, res) => {
    const body = await utils.parseBody(req);
    if (body.taskId) {
      const proc = ctx.runningTasks.get(body.taskId);
      if (proc) { proc.kill(); ctx.runningTasks.delete(body.taskId); }
    }
    return utils.sendJSON(res, { ok: true });
  });

  // ----------------------------------------------------------------
  // POST /api/fs/list — 列出指定路径下的子目录
  // ----------------------------------------------------------------
  router.post("/api/fs/list", async (req, res) => {
    const body = await utils.parseBody(req);
    const dirPath = body.path || "";
    let entries = [];

    if (!dirPath || dirPath === "") {
      if (process.platform === "win32") {
        entries = await utils.getWindowsDrives();
      } else {
        entries = [{ name: "/", isDir: true }];
      }
    } else {
      try {
        const items = await fs.promises.readdir(dirPath, { withFileTypes: true });
        entries = items
          .filter((item) => item.isDirectory())
          .map((item) => ({ name: item.name, isDir: true }))
          .sort((a, b) => a.name.localeCompare(b.name));
      } catch (e) {
        console.error("读取目录失败:", e.message);
        return utils.sendJSON(res, { ok: false, error: "无法读取目录" }, 400);
      }
    }
    return utils.sendJSON(res, { ok: true, entries, path: dirPath });
  });

  // ----------------------------------------------------------------
  // POST /api/fs/validate — 验证路径是否为有效技能目录
  // ----------------------------------------------------------------
  router.post("/api/fs/validate", async (req, res) => {
    const body = await utils.parseBody(req);
    const dirPath = body.path;
    if (!dirPath) return utils.sendJSON(res, { error: "缺少路径" }, 400);

    const skillsDir = path.join(dirPath, "skills");
    const valid = await utils.pathExists(skillsDir);
    let skillCount = 0;
    if (valid) {
      skillCount = (await core.listSkillDirs(skillsDir)).length;
    }
    return utils.sendJSON(res, {
      ok: true,
      valid,
      hasClaudeDir: valid,
      skillCount,
      path: dirPath,
    });
  });
}

module.exports = { register };
