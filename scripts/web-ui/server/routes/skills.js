const path = require("path");
const fs = require("fs");
const os = require("os");
const { execSync, exec } = require("child_process");
const core = require("../../../core");

const utils = require("../utils");
const { ctx } = require("../context");

// 跨平台打开文件管理器
function openInExplorer(dirPath) {
  const cmd = process.platform === "win32"
    ? `start "" "${dirPath}"`
    : process.platform === "darwin"
      ? `open "${dirPath}"`
      : `xdg-open "${dirPath}"`;
  execSync(cmd, { stdio: "ignore" });
}

function requireSource(res) {
  if (!ctx.skillsSource || !ctx.pkgSkillsSource) {
    utils.sendJSON(res, { error: "未设置技能目录，请在设置中连接" }, 400);
    return false;
  }
  return true;
}

async function cleanPullCache() {
  const now = Date.now();
  for (const [url, entry] of ctx.pullCache) {
    if (now - entry.createdAt > 10 * 60 * 1000) {
      try { await fs.promises.rm(entry.tmpDir, { recursive: true, force: true }); } catch (e) { console.error("清除 pull 缓存失败:", e.message); }
      ctx.pullCache.delete(url);
    }
  }
}

function runAsync(cmd, options = {}) {
  const { cwd, timeout = 120000, taskId = "default" } = options;
  return new Promise((resolve, reject) => {
    if (ctx.runningTasks.has(taskId)) {
      const old = ctx.runningTasks.get(taskId);
      old.kill();
      ctx.runningTasks.delete(taskId);
    }
    const proc = exec(cmd, { cwd, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      clearTimeout(timer);
      ctx.runningTasks.delete(taskId);
      if (err) {
        const e = new Error(err.killed ? "已取消" : (stderr || err.message));
        e.stdout = stdout || "";
        e.stderr = stderr || "";
        e.killed = err.killed;
        reject(e);
      } else {
        resolve({ stdout: stdout || "", stderr: stderr || "" });
      }
    });
    const timer = setTimeout(() => {
      proc.kill();
      ctx.runningTasks.delete(taskId);
      const e = new Error("操作超时");
      e.stdout = ""; e.stderr = ""; e.killed = true;
      reject(e);
    }, timeout);
    proc.on("error", () => { clearTimeout(timer); ctx.runningTasks.delete(taskId); });
    ctx.runningTasks.set(taskId, proc);
  });
}

function register(router) {

  // ----------------------------------------------------------------
  // GET /api/skills — 获取所有技能列表
  // ----------------------------------------------------------------
  router.get("/api/skills", async (req, res) => {
    if (!requireSource(res)) return;
    const pkgSkills = await core.getPackageSkills(ctx.skillsSource);
    const pkgNames = new Set(pkgSkills.map((s) => s.name));
    const userSkills = await core.getUserSkills(ctx.claudeDest);
    let cleaned = false;
    for (const us of userSkills) {
      if (!pkgNames.has(us.name)) {
        const dest = path.join(ctx.skillsDest, us.name);
        if (await utils.pathExists(dest)) {
          const r = await utils.safeRm(dest, us.name);
          if (r.removed) cleaned = true;
        }
      }
    }
    const settings = await ctx.readSettings();
    let settingsChanged = cleaned;
    for (const name of Object.keys(settings.skills || {})) {
      if (!pkgNames.has(name)) {
        delete settings.skills[name];
        settingsChanged = true;
      }
    }
    if (settingsChanged) await ctx.writeSettings(settings);
    const refreshed = await core.getUserSkills(ctx.claudeDest);
    const userMap = new Map(refreshed.map((s) => [s.name, s]));
    const pullSource = await ctx.readPullSource();
    const result = pkgSkills.map((s) => ({
      ...s,
      enabled: userMap.has(s.name) ? userMap.get(s.name).enabled : false,
      installed: userMap.has(s.name),
      source: pullSource[s.name] ? { type: "remote", url: pullSource[s.name].url } : { type: "local" },
    }));
    return utils.sendJSON(res, result);
  });

  // ----------------------------------------------------------------
  // POST /api/skills/toggle — 开关技能
  // ----------------------------------------------------------------
  router.post("/api/skills/toggle", async (req, res) => {
    if (!requireSource(res)) return;
    const body = await utils.parseBody(req);
    const { name, enabled } = body;
    if (!name) return utils.sendJSON(res, { error: "缺少技能名" }, 400);
    const src = path.join(ctx.pkgSkillsSource, name);
    const dest = path.join(ctx.skillsDest, name);
    if (enabled) {
      if (await utils.pathExists(src) && !(await utils.pathExists(dest))) {
        await utils.copyDir(src, dest);
      }
    } else {
      if (await utils.pathExists(dest)) {
        const r = await utils.safeRm(dest, name);
        if (!r.removed && r.reason === "locked") {
          return utils.sendJSON(res, { error: `技能 "${name}" 正被其他程序使用，无法停用` }, 409);
        }
      }
    }
    const settings = await ctx.readSettings();
    if (!settings.skills) settings.skills = {};
    if (!settings.skills[name]) settings.skills[name] = {};
    settings.skills[name].enabled = enabled;
    await ctx.writeSettings(settings);
    return utils.sendJSON(res, { ok: true, name, enabled: !!enabled });
  });

  // ----------------------------------------------------------------
  // POST /api/skills/install — 自定义勾选安装
  // ----------------------------------------------------------------
  router.post("/api/skills/install", async (req, res) => {
    if (!requireSource(res)) return;
    const body = await utils.parseBody(req);
    const { selected } = body;
    if (!Array.isArray(selected))
      return utils.sendJSON(res, { error: "参数错误" }, 400);
    const result = await ctx.installSelectedSkills(selected);
    return utils.sendJSON(res, { ok: true, ...result });
  });

  // ----------------------------------------------------------------
  // POST /api/skills/pull — 智能路由：预览或拉取远程技能
  // ----------------------------------------------------------------
  router.post("/api/skills/pull", async (req, res) => {
    if (!requireSource(res)) return;
    const body = await utils.parseBody(req);
    const url = (body.url || "").trim();
    if (!url) return utils.sendJSON(res, { error: "请输入仓库地址" }, 400);
    const names = body.names;

    // ---------- 预览模式 ----------
    if (!Array.isArray(names) || names.length === 0) {
      await cleanPullCache();
      const cached = ctx.pullCache.get(url);
      if (cached) {
        const skillsDir = path.join(cached.tmpDir, ".claude", "skills");
        const skills = await utils.pathExists(skillsDir) ? await core.listSkillDirs(skillsDir) : [];
        return utils.sendJSON(res, { ok: true, skills, total: skills.length });
      }
      const tmpDir = path.join(os.tmpdir(), "mdk-preview-" + Date.now());
      await fs.promises.mkdir(path.join(tmpDir, ".claude", "skills"), { recursive: true });
      try {
        await runAsync(ctx.skillsBin + " add " + utils.escapeShellArg(url) + " --copy -y -a claude-code", { cwd: tmpDir, taskId: "skills-pull-preview" });
      } catch (e) {
        await utils.cleanNpxTemp();
        await utils.safeRm(tmpDir, "临时目录");
        if (e.killed) return utils.sendJSON(res, { cancelled: true }, 499);
        return utils.sendJSON(res, { error: "预览失败：" + (e.stderr || e.message) }, 400);
      }
      await utils.cleanNpxTemp();
      const skillsDir = path.join(tmpDir, ".claude", "skills");
      const skills = await utils.pathExists(skillsDir) ? await core.listSkillDirs(skillsDir) : [];
      if (skills.length === 0) {
        await utils.safeRm(tmpDir, "临时目录");
        return utils.sendJSON(res, { error: "未找到有效技能" }, 400);
      }
      ctx.pullCache.set(url, { tmpDir, createdAt: Date.now() });
      return utils.sendJSON(res, { ok: true, skills, total: skills.length });
    }

    // ---------- 拉取模式 ----------
    const entry = ctx.pullCache.get(url);
    if (!entry) {
      return utils.sendJSON(res, { error: "请先预览该仓库" }, 400);
    }
    const tmpDir = entry.tmpDir;
    const imported = [];
    const skipped = [];
    const skillsDir = path.join(tmpDir, ".claude", "skills");
    for (const name of names) {
      const skillPath = path.join(skillsDir, name);
      if (!(await utils.pathExists(path.join(skillPath, "SKILL.md")))) {
        skipped.push(name);
        continue;
      }
      const dest = path.join(ctx.pkgSkillsSource, name);
      if (await utils.pathExists(dest)) {
        const r = await utils.safeRm(dest, name + "(源目录)");
        if (!r.removed && r.reason === "locked") {
          skipped.push(name);
          continue;
        }
      }
      await utils.copyDir(skillPath, dest);
      await utils.writeSkillMeta(dest, false);
      await ctx.addPullSource(name, url);
      imported.push(name);
    }
    ctx.pullCache.delete(url);
    try { await fs.promises.rm(tmpDir, { recursive: true, force: true }); } catch (e) { console.error("清理拉取临时目录失败:", e.message); }
    if (imported.length === 0) {
      return utils.sendJSON(res, { error: "所选技能均无效（需包含 SKILL.md）", skipped }, 400);
    }
    return utils.sendJSON(res, { ok: true, imported, skipped });
  });

  // ----------------------------------------------------------------
  // GET /api/source-names — 获取别名映射
  // ----------------------------------------------------------------
  router.get("/api/source-names", async (req, res) => {
    const mdkSettings = await ctx.readMdkSettings();
    const sourceNames = mdkSettings._sourceNames || {};
    const pullSource = await ctx.readPullSource();
    const knownUrls = [...new Set(Object.values(pullSource).map(v => v.url))].filter(Boolean);
    return utils.sendJSON(res, { names: sourceNames, knownUrls });
  });

  // POST /api/source-names — 保存别名映射
  router.post("/api/source-names", async (req, res) => {
    const body = await utils.parseBody(req);
    const mdkSettings = await ctx.readMdkSettings();
    mdkSettings._sourceNames = body.names || {};
    await ctx.writeMdkSettings(mdkSettings);
    return utils.sendJSON(res, { ok: true });
  });

  // ----------------------------------------------------------------
  // POST /api/skills/bulk-toggle — 批量启用/禁用
  // ----------------------------------------------------------------
  router.post("/api/skills/bulk-toggle", async (req, res) => {
    if (!requireSource(res)) return;
    const body = await utils.parseBody(req);
    const { names, enabled } = body;
    if (!Array.isArray(names)) return utils.sendJSON(res, { error: "参数错误" }, 400);
    const settings = await ctx.readSettings();
    if (!settings.skills) settings.skills = {};
    const locked = [];
    for (const name of names) {
      const src = path.join(ctx.pkgSkillsSource, name);
      const dest = path.join(ctx.skillsDest, name);
      if (enabled) {
        if (await utils.pathExists(src) && !(await utils.pathExists(dest))) await utils.copyDir(src, dest);
      } else {
        if (await utils.pathExists(dest)) {
          const r = await utils.safeRm(dest, name);
          if (!r.removed && r.reason === "locked") {
            locked.push(name);
            continue;
          }
        }
      }
      if (enabled) {
        if (!settings.skills[name]) settings.skills[name] = {};
        settings.skills[name].enabled = true;
      } else {
        if (!settings.skills[name]) settings.skills[name] = {};
        settings.skills[name].enabled = false;
      }
    }
    await ctx.writeSettings(settings);
    return utils.sendJSON(res, { ok: true, locked });
  });

  // ----------------------------------------------------------------
  // POST /api/skills/bulk-delete — 批量删除技能
  // ----------------------------------------------------------------
  router.post("/api/skills/bulk-delete", async (req, res) => {
    if (!requireSource(res)) return;
    const body = await utils.parseBody(req);
    const { names } = body;
    if (!Array.isArray(names) || names.length === 0) return utils.sendJSON(res, { error: "参数错误" }, 400);
    const settings = await ctx.readSettings();
    const locked = [];
    const deleted = [];
    for (const name of names) {
      const sourceDir = path.join(ctx.pkgSkillsSource, name);
      const destDir = path.join(ctx.skillsDest, name);
      const r1 = await utils.safeRm(sourceDir, name + "(源目录)");
      const r2 = await utils.safeRm(destDir, name + "(项目目录)");
      if (r1.reason === "locked" || r2.reason === "locked") {
        locked.push(name);
        continue;
      }
      if (settings.skills && settings.skills[name] !== undefined) delete settings.skills[name];
      deleted.push(name);
    }
    // 清理 pullSource 中已删除技能的记录
    const pullSource = await ctx.readPullSource();
    let pullDirty = false;
    for (const name of deleted) {
      if (pullSource[name]) { delete pullSource[name]; pullDirty = true; }
    }
    if (pullDirty) await ctx.writePullSource(pullSource);
    await ctx.writeSettings(settings);
    return utils.sendJSON(res, { ok: true, deleted, locked });
  });

  // ----------------------------------------------------------------
  // POST /api/skills/pull-cancel — 取消预览清理缓存
  // ----------------------------------------------------------------
  router.post("/api/skills/pull-cancel", async (req, res) => {
    await cleanPullCache();
    const body = await utils.parseBody(req);
    const url = (body.url || "").trim();
    if (url && ctx.pullCache.has(url)) {
      const entry = ctx.pullCache.get(url);
      ctx.pullCache.delete(url);
      try { await fs.promises.rm(entry.tmpDir, { recursive: true, force: true }); } catch (e) { console.error("取消拉取清理失败:", e.message); }
    }
    return utils.sendJSON(res, { ok: true });
  });

  // ----------------------------------------------------------------
  // GET /api/skills/:name/source — 查询技能来源
  // ----------------------------------------------------------------
  router.get("/api/skills/:name/source", async (req, res, params) => {
    if (!requireSource(res)) return;
    const name = params.name;
    const pullSource = await ctx.readPullSource();
    if (pullSource[name]) {
      return utils.sendJSON(res, { type: "remote", ...pullSource[name] });
    }
    const skillDir = path.join(ctx.pkgSkillsSource, name);
    if (await utils.pathExists(skillDir)) {
      return utils.sendJSON(res, { type: "local", path: skillDir });
    }
    return utils.sendJSON(res, null);
  });

  // ----------------------------------------------------------------
  // POST /api/skills/:name/update — 更新单个技能
  // ----------------------------------------------------------------
  router.post("/api/skills/:name/update", async (req, res, params) => {
    if (!requireSource(res)) return;
    const name = params.name;
    const pullSource = await ctx.readPullSource();
    const source = pullSource[name];
    if (!source) return utils.sendJSON(res, { error: "该技能无远程来源，无法更新" }, 400);

    const tmpDir = path.join(os.tmpdir(), "mdk-update-" + Date.now());
    await fs.promises.mkdir(path.join(tmpDir, ".claude", "skills"), { recursive: true });
    try {
      await runAsync(ctx.skillsBin + " add " + utils.escapeShellArg(source.url) + " --copy -y -a claude-code", { cwd: tmpDir, taskId: "skills-update-" + name });
    } catch (e) {
      await utils.cleanNpxTemp();
      await utils.safeRm(tmpDir, "临时目录");
      if (e.killed) return utils.sendJSON(res, { cancelled: true }, 499);
      return utils.sendJSON(res, { error: "重新拉取失败：" + (e.stderr || e.message) }, 400);
    }
    await utils.cleanNpxTemp();
    const skillPath = path.join(tmpDir, ".claude", "skills", name);
    if (!(await utils.pathExists(path.join(skillPath, "SKILL.md")))) {
      await utils.safeRm(tmpDir, "临时目录");
      return utils.sendJSON(res, { error: "远程仓库中未找到该技能" }, 400);
    }

    const dest = path.join(ctx.pkgSkillsSource, name);
    const oldFingerprint = await utils.calcSkillFingerprint(dest);
    const newFingerprint = await utils.calcSkillFingerprint(skillPath);
    if (oldFingerprint === newFingerprint) {
      await utils.safeRm(tmpDir, "临时目录");
      return utils.sendJSON(res, { ok: true, updated: false });
    }

    const rSrc = await utils.safeRm(dest, name + "(源目录)");
    if (!rSrc.removed && rSrc.reason === "locked") {
      await utils.safeRm(tmpDir, "临时目录");
      return utils.sendJSON(res, { error: `技能"${name}"被其他程序占用，无法更新`, locked: true }, 409);
    }
    await utils.copyDir(skillPath, dest);

    const projectSkill = path.join(ctx.skillsDest, name);
    if (await utils.pathExists(projectSkill)) {
      const rProj = await utils.safeRm(projectSkill, name + "(项目目录)");
      if (!rProj.removed && rProj.reason === "locked") {
        await utils.safeRm(tmpDir, "临时目录");
        return utils.sendJSON(res, { error: `技能"${name}"项目目录被其他程序占用，无法更新`, locked: true }, 409);
      }
      await utils.copyDir(skillPath, projectSkill);
    }

    await utils.writeSkillMeta(dest, true);
    source.pulledAt = new Date().toISOString();
    await ctx.writePullSource(pullSource);
    const siblings = Object.keys(pullSource).filter(k => k !== name && pullSource[k].url === source.url);

    await utils.safeRm(tmpDir, "临时目录");
    return utils.sendJSON(res, { ok: true, name, updatedAt: source.pulledAt, siblings });
  });

  // ----------------------------------------------------------------
  // POST /api/skills/search — 搜索技能市场
  // ----------------------------------------------------------------
  router.post("/api/skills/search", async (req, res) => {
    const body = await utils.parseBody(req);
    const keyword = (body.keyword || "").trim();
    if (!keyword) return utils.sendJSON(res, { results: [] });
    try {
      const { stdout } = await runAsync(ctx.skillsBin + " find " + utils.escapeShellArg(keyword), {
        cwd: ctx.projectRoot,
        timeout: 30000,
        taskId: "skills-search",
      });
      return utils.sendJSON(res, { results: utils.parseSkillsFindOutput(stdout) });
    } catch (e) {
      if (e.killed) return utils.sendJSON(res, { results: [], cancelled: true });
      return utils.sendJSON(res, { results: [] });
    }
  });

  // ----------------------------------------------------------------
  // POST /api/skills/search/install — 从市场安装技能
  // ----------------------------------------------------------------
  router.post("/api/skills/search/install", async (req, res) => {
    if (!requireSource(res)) return;
    const body = await utils.parseBody(req);
    const { repo, skillName } = body;
    if (!repo || !skillName) return utils.sendJSON(res, { error: "参数错误" }, 400);

    const tmpDir = path.join(os.tmpdir(), "mdk-market-" + Date.now());
    await fs.promises.mkdir(path.join(tmpDir, ".claude", "skills"), { recursive: true });
    try {
      await runAsync(ctx.skillsBin + " add " + utils.escapeShellArg(repo) + " --skill " + utils.escapeShellArg(skillName) + " --copy -y -a claude-code", {
        cwd: tmpDir,
        taskId: "skills-install-" + skillName,
      });
    } catch (e) {
      await utils.cleanNpxTemp();
      await utils.safeRm(tmpDir, "临时目录");
      if (e.killed) return utils.sendJSON(res, { cancelled: true }, 499);
      return utils.sendJSON(res, { error: "安装失败：" + (e.stderr || e.message) }, 400);
    }
    await utils.cleanNpxTemp();

    const skillPath = path.join(tmpDir, ".claude", "skills", skillName);
    if (!(await utils.pathExists(path.join(skillPath, "SKILL.md")))) {
      await utils.safeRm(tmpDir, "临时目录");
      return utils.sendJSON(res, { error: "未找到技能文件" }, 400);
    }

    const dest = path.join(ctx.pkgSkillsSource, skillName);
    await utils.safeRm(dest, skillName + "(源目录)");
    await utils.copyDir(skillPath, dest);
    await utils.writeSkillMeta(dest, true);

    const projectSkill = path.join(ctx.skillsDest, skillName);
    await utils.safeRm(projectSkill, skillName + "(项目目录)");
    await utils.copyDir(skillPath, projectSkill);
    const settings = await ctx.readSettings();
    if (!settings.skills) settings.skills = {};
    settings.skills[skillName] = { enabled: true };
    await ctx.writeSettings(settings);

    await ctx.addPullSource(skillName, repo);

    await utils.safeRm(tmpDir, "临时目录");
    return utils.sendJSON(res, { ok: true, name: skillName });
  });

  // ----------------------------------------------------------------
  // POST /api/skills/batch-update — 批量更新同源技能
  // ----------------------------------------------------------------
  router.post("/api/skills/batch-update", async (req, res) => {
    if (!requireSource(res)) return;
    const body = await utils.parseBody(req);
    const { names, url } = body;
    if (!Array.isArray(names) || names.length === 0 || !url) {
      return utils.sendJSON(res, { error: "参数错误" }, 400);
    }

    const tmpDir = path.join(os.tmpdir(), "mdk-batch-" + Date.now());
    await fs.promises.mkdir(path.join(tmpDir, ".claude", "skills"), { recursive: true });
    try {
      await runAsync(ctx.skillsBin + " add " + utils.escapeShellArg(url) + " --copy -y -a claude-code", { cwd: tmpDir, taskId: "skills-batch" });
    } catch (e) {
      await utils.cleanNpxTemp();
      await utils.safeRm(tmpDir, "临时目录");
      if (e.killed) return utils.sendJSON(res, { cancelled: true }, 499);
      return utils.sendJSON(res, { error: "拉取失败：" + (e.stderr || e.message) }, 400);
    }
    await utils.cleanNpxTemp();

    const updated = [];
    const unchanged = [];
    const notFound = [];
    const locked = [];
    for (const name of names) {
      const skillPath = path.join(tmpDir, ".claude", "skills", name);
      if (!(await utils.pathExists(path.join(skillPath, "SKILL.md")))) {
        notFound.push(name);
        continue;
      }
      const dest = path.join(ctx.pkgSkillsSource, name);
      const newFingerprint = await utils.calcSkillFingerprint(skillPath);
      const oldFingerprint = await utils.calcSkillFingerprint(dest);
      if (oldFingerprint === newFingerprint) {
        unchanged.push(name);
        continue;
      }
      const rSrc = await utils.safeRm(dest, name + "(源目录)");
      if (!rSrc.removed && rSrc.reason === "locked") {
        locked.push(name);
        continue;
      }
      await utils.copyDir(skillPath, dest);

      const projectSkill = path.join(ctx.skillsDest, name);
      if (await utils.pathExists(projectSkill)) {
        const rProj = await utils.safeRm(projectSkill, name + "(项目目录)");
        if (!rProj.removed && rProj.reason === "locked") {
          locked.push(name);
          continue;
        }
        await utils.copyDir(skillPath, projectSkill);
      }

      await utils.writeSkillMeta(dest, true);
      updated.push(name);
    }

    const pullSource = await ctx.readPullSource();
    for (const name of updated) {
      if (pullSource[name]) {
        pullSource[name].pulledAt = new Date().toISOString();
      }
    }
    await ctx.writePullSource(pullSource);

    await utils.safeRm(tmpDir, "临时目录");
    return utils.sendJSON(res, { ok: true, updated, unchanged, notFound, locked });
  });

  // ----------------------------------------------------------------
  // POST /api/skills/:name/open — 打开技能目录
  // ----------------------------------------------------------------
  router.post("/api/skills/:name/open", async (req, res, params) => {
    if (!requireSource(res)) return;
    const name = params.name;
    const skillDir = path.join(ctx.pkgSkillsSource, name);
    if (!(await utils.pathExists(skillDir))) {
      return utils.sendJSON(res, { error: "技能目录不存在" }, 404);
    }
    try {
      openInExplorer(skillDir);
      return utils.sendJSON(res, { ok: true });
    } catch (e) {
      console.error("打开技能目录失败:", e.message);
      return utils.sendJSON(res, { error: "打开目录失败" }, 500);
    }
  });

  // ----------------------------------------------------------------
  // POST /api/skills/:name/retry-delete — 重试删除
  // ----------------------------------------------------------------
  router.post("/api/skills/:name/retry-delete", async (req, res, params) => {
    if (!requireSource(res)) return;
    const name = params.name;
    const dest = path.join(ctx.skillsDest, name);
    if (!(await utils.pathExists(dest))) return utils.sendJSON(res, { ok: true, name, skipped: true });
    const r = await utils.safeRm(dest, name);
    if (r.removed) return utils.sendJSON(res, { ok: true, name });
    if (r.reason === "locked") return utils.sendJSON(res, { error: `技能"${name}"被其他程序占用，无法删除`, locked: true }, 409);
    return utils.sendJSON(res, { error: `删除"${name}"失败: ${r.message || "未知错误"}` }, 500);
  });

  // ----------------------------------------------------------------
  // POST /api/skills/:name/retry-install — 重试安装
  // ----------------------------------------------------------------
  router.post("/api/skills/:name/retry-install", async (req, res, params) => {
    if (!requireSource(res)) return;
    const name = params.name;
    const src = path.join(ctx.pkgSkillsSource, name);
    const dest = path.join(ctx.skillsDest, name);
    if (await utils.pathExists(dest)) {
      const r = await utils.safeRm(dest, name);
      if (!r.removed) return utils.sendJSON(res, { error: `无法覆盖现有目录: ${r.reason}` }, r.reason === "locked" ? 409 : 500);
    }
    if (!(await utils.pathExists(src))) return utils.sendJSON(res, { error: `源目录不存在: ${name}` }, 404);
    try {
      await utils.copyDir(src, dest);
      return utils.sendJSON(res, { ok: true, name });
    } catch (err) {
      return utils.sendJSON(res, { error: `安装"${name}"失败: ${err.message}` }, 500);
    }
  });

  // ----------------------------------------------------------------
  // POST /api/skills-dest/open — 打开项目技能目录
  // ----------------------------------------------------------------
  router.post("/api/skills-dest/open", async (req, res) => {
    if (!requireSource(res)) return;
    try {
      openInExplorer(ctx.skillsDest);
      return utils.sendJSON(res, { ok: true });
    } catch (e) {
      console.error("打开技能目录失败:", e.message);
      return utils.sendJSON(res, { error: "打开目录失败" }, 500);
    }
  });

  // ----------------------------------------------------------------
  // GET /api/skills/:name/readme — 获取 SKILL.md
  // ----------------------------------------------------------------
  router.get("/api/skills/:name/readme", async (req, res, params) => {
    if (!requireSource(res)) return;
    const name = params.name;
    const skillDir = path.join(ctx.skillsDest, name);
    const altDir = path.join(ctx.pkgSkillsSource, name);
    let readmePath = null;
    for (const p of [path.join(skillDir, "SKILL.md"), path.join(altDir, "SKILL.md")]) {
      if (await utils.pathExists(p)) { readmePath = p; break; }
    }
    const content = readmePath ? await fs.promises.readFile(readmePath, "utf-8") : null;
    return utils.sendJSON(res, { content, found: !!readmePath });
  });

  // ----------------------------------------------------------------
  // PATCH /api/skills/:name/meta — 更新技能元信息
  // ----------------------------------------------------------------
  router.patch("/api/skills/:name/meta", async (req, res, params) => {
    if (!requireSource(res)) return;
    const name = params.name;
    const skillDir = path.join(ctx.pkgSkillsSource, name);
    if (!(await utils.pathExists(skillDir))) {
      return utils.sendJSON(res, { error: "技能不存在" }, 404);
    }
    const metaPath = path.join(skillDir, ".meta.json");
    let meta = {};
    if (await utils.pathExists(metaPath)) {
      try { meta = JSON.parse(await fs.promises.readFile(metaPath, "utf-8")); } catch (e) { console.error("解析 .meta.json 失败:", e.message); }
    }
    const body = await utils.parseBody(req);
    if (body.version !== undefined) meta.version = String(body.version);
    if (body.description !== undefined) meta.description = String(body.description);
    if (body.tags !== undefined) {
      meta.tags = Array.isArray(body.tags) ? body.tags.filter((t) => typeof t === "string") : [];
    }
    await fs.promises.writeFile(metaPath, JSON.stringify(meta, null, 2) + "\n", "utf-8");
    return utils.sendJSON(res, { ok: true, meta });
  });

  // ----------------------------------------------------------------
  // DELETE /api/skills/:name — 删除技能
  // ----------------------------------------------------------------
  router.delete("/api/skills/:name", async (req, res, params) => {
    if (!requireSource(res)) return;
    const name = params.name;
    const sourceDir = path.join(ctx.pkgSkillsSource, name);
    const destDir = path.join(ctx.skillsDest, name);
    let deleted = [];
    let locked = false;

    const r1 = await utils.safeRm(sourceDir, name + "(源目录)");
    if (r1.removed) deleted.push("源目录");
    else if (r1.reason === "locked") locked = true;

    const r2 = await utils.safeRm(destDir, name + "(项目目录)");
    if (r2.removed) deleted.push("项目目录");
    else if (r2.reason === "locked") locked = true;

    if (locked) {
      return utils.sendJSON(res, { error: `技能"${name}"被其他程序占用，无法删除`, locked: true }, 409);
    }

    const settings = await ctx.readSettings();
    if (settings.skills && settings.skills[name] !== undefined) {
      delete settings.skills[name];
    }
    // 清理 pullSource 中该技能的记录
    const pullSource = await ctx.readPullSource();
    if (pullSource[name]) {
      delete pullSource[name];
      await ctx.writePullSource(pullSource);
    }
    await ctx.writeSettings(settings);

    if (deleted.length === 0) {
      return utils.sendJSON(res, { error: "技能不存在" }, 404);
    }
    return utils.sendJSON(res, { ok: true, name, deleted });
  });
}

module.exports = { register };
