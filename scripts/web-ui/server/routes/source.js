const path = require("path");
const fs = require("fs");
const core = require("../../../core");
const utils = require("../utils");
const { ctx } = require("../context");

function register(router) {

  // ----------------------------------------------------------------
  // GET /api/status — 当前状态总览
  // ----------------------------------------------------------------
  router.get("/api/status", async (req, res) => {
    const mdkSettings = await ctx.readMdkSettings();
    const settings = await ctx.readSettings();
    const userSkills = await core.getUserSkills(ctx.claudeDest);
    const pkgSkills = ctx.skillsSource ? await core.getPackageSkills(ctx.skillsSource) : [];
    const profiles = await ctx.loadProfiles();
    const activeProfile = profiles?.find(
      (p) => p.id === settings._active_profile,
    );
    const enabledCount = userSkills.filter((s) => s.enabled).length;
    const agentCfg = ctx.getAgentConfig();
    const configFileName = agentCfg.configFile || "CLAUDE.md";
    const mdExists = await utils.pathExists(path.join(ctx.projectRoot, configFileName));
    return utils.sendJSON(res, {
      pkgSkills,
      enabledCount,
      totalCount: pkgSkills.length,
      activeProfile: activeProfile
        ? { id: activeProfile.id, name: activeProfile.name }
        : null,
      sourcePath: mdkSettings.sourcePath || null,
      hasClaudeMd: mdExists,
    });
  });

  // ----------------------------------------------------------------
  // GET /api/source — 获取技能目录信息
  // ----------------------------------------------------------------
  router.get("/api/source", async (req, res) => {
    const mdkSettings = await ctx.readMdkSettings();
    const sourcePath = mdkSettings.sourcePath || null;
    const agentCfg = ctx.getAgentConfig();
    const configFileName = agentCfg.configFile || "CLAUDE.md";

    let needsInit = false;
    const missingConfig = [];
    const missingSkillDocs = [];
    if (sourcePath) {
      const skillsDir = path.join(sourcePath, "skills");
      if (await utils.pathExists(skillsDir)) {
        for (const name of await core.listSkillDirs(skillsDir)) {
          if (!(await utils.pathExists(path.join(skillsDir, name, "SKILL.md")))) {
            missingSkillDocs.push(name);
          }
        }
        if (!(await utils.pathExists(path.join(sourcePath, configFileName)))) {
          missingConfig.push(configFileName);
        }
      } else {
        needsInit = true;
      }
    }

    let readmeStatus = null;
    if (sourcePath) {
      const skillsDir = path.join(sourcePath, "skills");
      readmeStatus = {
        root: await utils.pathExists(path.join(sourcePath, "README.md")),
        skills: await utils.pathExists(path.join(skillsDir, "README.md")),
      };
    }

    return utils.sendJSON(res, {
      connected: !!sourcePath,
      path: sourcePath,
      needsInit,
      missingConfig,
      missingSkillDocs,
      readmeStatus,
    });
  });

  // ----------------------------------------------------------------
  // POST /api/source/connect — 设置技能目录
  // ----------------------------------------------------------------
  router.post("/api/source/connect", async (req, res) => {
    const body = await utils.parseBody(req);
    const repoPath = body.path;
    if (!repoPath) return utils.sendJSON(res, { error: "缺少目录路径" }, 400);
    const resolved = path.resolve(repoPath);

    const skillsDir = path.join(resolved, "skills");
    if (!(await utils.pathExists(skillsDir))) {
      return utils.sendJSON(
        res,
        { error: `路径 "${resolved}" 下没有 skills/ 目录` },
        400,
      );
    }

    // 校验每个技能目录的 SKILL.md
    const missingSkillDocs = [];
    for (const name of await core.listSkillDirs(skillsDir)) {
      if (!(await utils.pathExists(path.join(skillsDir, name, "SKILL.md")))) {
        missingSkillDocs.push(name);
      }
    }

    if (missingSkillDocs.length > 0) {
      return utils.sendJSON(res, {
        error: `以下技能缺少 SKILL.md: ${missingSkillDocs.join(", ")}`,
        detail: { missingSkillDocs },
      }, 400);
    }

    // 存储源路径到 mdk 设置
    const mdkSettings = await ctx.readMdkSettings();
    mdkSettings.sourcePath = resolved;
    await ctx.writeMdkSettings(mdkSettings);

    // 复制 Agent 配置文件（不存在才装）
    const agentCfg = ctx.getAgentConfig();
    if (agentCfg.configFile) {
      const configSource = path.join(resolved, agentCfg.configFile);
      const configDest = path.join(ctx.projectRoot, agentCfg.configFile);
      if (await utils.pathExists(configSource) && !(await utils.pathExists(configDest))) {
        await fs.promises.copyFile(configSource, configDest);
      }
    }

    ctx.refreshSource();
    return utils.sendJSON(res, { ok: true, path: resolved });
  });

  // ----------------------------------------------------------------
  // POST /api/source/clear — 清除技能目录
  // ----------------------------------------------------------------
  router.post("/api/source/clear", async (req, res) => {
    const mdkSettings = await ctx.readMdkSettings();
    if (!mdkSettings.sourcePath) {
      return utils.sendJSON(res, { error: "当前未设置技能目录" }, 400);
    }
    delete mdkSettings.sourcePath;
    await ctx.writeMdkSettings(mdkSettings);
    ctx.refreshSource();
    return utils.sendJSON(res, { ok: true });
  });

  // ----------------------------------------------------------------
  // POST /api/source/sync — 同步到本地源
  // ----------------------------------------------------------------
  router.post("/api/source/sync", async (req, res) => {
    const mdkSettings = await ctx.readMdkSettings();
    const sourcePath = mdkSettings.sourcePath;
    if (!sourcePath) return utils.sendJSON(res, { error: "尚未绑定技能源" }, 400);
    if (!(await utils.pathExists(path.join(sourcePath, "skills")))) {
      return utils.sendJSON(res, { error: "绑定的路径已失效" }, 400);
    }

    await core.backupDir(path.join(sourcePath, "skills"));

    // 技能反推
    const repoSkills = path.join(sourcePath, "skills");
    if (!(await utils.pathExists(repoSkills)))
      await fs.promises.mkdir(repoSkills, { recursive: true });
    if (await utils.pathExists(ctx.skillsDest)) {
      for (const name of await core.listSkillDirs(ctx.skillsDest)) {
        const src = path.join(ctx.skillsDest, name);
        const dest = path.join(repoSkills, name);
        if (await utils.pathExists(dest))
          await utils.safeRm(dest, name);
        await utils.copyDir(src, dest);
      }
    }

    // Agent 配置文件反推
    const agentCfg = ctx.getAgentConfig();
    if (agentCfg.configFile) {
      const projectConfig = path.join(ctx.projectRoot, agentCfg.configFile);
      if (await utils.pathExists(projectConfig)) {
        await fs.promises.copyFile(projectConfig, path.join(sourcePath, agentCfg.configFile));
      }
    }

    return utils.sendJSON(res, { ok: true });
  });

  // ----------------------------------------------------------------
  // POST /api/source/init — 初始化本地源骨架文件
  // ----------------------------------------------------------------
  router.post("/api/source/init", async (req, res) => {
    const mdkSettings = await ctx.readMdkSettings();
    const sourcePath = mdkSettings.sourcePath;
    if (!sourcePath) return utils.sendJSON(res, { error: "未绑定本地源" }, 400);

    const skillsDir = path.join(sourcePath, "skills");
    const created = { metaFiles: 0 };

    // 确保 skills/ 目录存在
    if (!(await utils.pathExists(skillsDir))) {
      await fs.promises.mkdir(skillsDir, { recursive: true });
    }

    // 每个 skill 目录的 .meta.json
    for (const name of await core.listSkillDirs(skillsDir)) {
      const skillDir = path.join(skillsDir, name);
      const metaPath = path.join(skillDir, ".meta.json");
      if (!(await utils.pathExists(metaPath))) {
        await utils.writeSkillMeta(skillDir, false);
        created.metaFiles++;
      }
    }

    const readmeStatus = {
      root: await utils.pathExists(path.join(sourcePath, "README.md")),
      skills: await utils.pathExists(path.join(skillsDir, "README.md")),
    };

    return utils.sendJSON(res, { ok: true, ...created, readmeStatus });
  });

  // ----------------------------------------------------------------
  // GET /api/agent — 获取当前 Agent 及可用列表
  // ----------------------------------------------------------------
  router.get("/api/agent", async (req, res) => {
    const agentCfg = ctx.getAgentConfig();
    const agents = ctx.getAgentList();
    return utils.sendJSON(res, {
      current: agentCfg.skillsDir.replace("/skills", ""),
      agents,
    });
  });

  // ----------------------------------------------------------------
  // POST /api/agent — 切换 Agent
  // ----------------------------------------------------------------
  router.post("/api/agent", async (req, res) => {
    const body = await utils.parseBody(req);
    const { agent } = body;
    if (!agent) return utils.sendJSON(res, { error: "缺少 agent 名称" }, 400);
    const config = ctx.getAgentConfig(agent);
    if (!config) return utils.sendJSON(res, { error: "不支持的 Agent" }, 400);
    const mdkSettings = await ctx.readMdkSettings();
    mdkSettings.agent = agent;
    await ctx.writeMdkSettings(mdkSettings);
    ctx.reloadAgentConfig();
    return utils.sendJSON(res, { ok: true, agent });
  });

  // ----------------------------------------------------------------
  // POST /api/agents — 保存自定义 Agent 列表
  // ----------------------------------------------------------------
  router.post("/api/agents", async (req, res) => {
    const body = await utils.parseBody(req);
    const { agents } = body;
    if (!Array.isArray(agents)) return utils.sendJSON(res, { error: "参数错误" }, 400);
    const obj = {};
    for (const a of agents) {
      if (a.name && a.skillsDir) {
        obj[a.name] = { skillsDir: a.skillsDir, configFile: a.configFile || null };
      }
    }
    await fs.promises.mkdir(path.dirname(ctx.mdkAgentsPath), { recursive: true });
    await fs.promises.writeFile(ctx.mdkAgentsPath, JSON.stringify(obj, null, 2) + "\n", "utf-8");
    ctx.reloadAgentConfig();
    return utils.sendJSON(res, { ok: true });
  });
}

module.exports = { register };
