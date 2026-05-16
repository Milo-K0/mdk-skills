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
    const settings = await ctx.readSettings();
    const userSkills = await core.getUserSkills(ctx.claudeDest);
    const pkgSkills = ctx.skillsSource ? await core.getPackageSkills(ctx.skillsSource) : [];
    const profiles = ctx.skillsSource ? await ctx.loadProfiles() : null;
    const activeProfile = profiles?.find(
      (p) => p.id === settings._active_profile,
    );
    const enabledCount = userSkills.filter((s) => s.enabled).length;
    const mdExists = await utils.pathExists(path.join(ctx.projectRoot, "CLAUDE.md"));
    return utils.sendJSON(res, {
      pkgSkills,
      enabledCount,
      totalCount: pkgSkills.length,
      activeProfile: activeProfile
        ? { id: activeProfile.id, name: activeProfile.name }
        : null,
      sourcePath: settings._skill_source || null,
      hasClaudeMd: mdExists,
    });
  });

  // ----------------------------------------------------------------
  // GET /api/source — 获取技能目录信息
  // ----------------------------------------------------------------
  router.get("/api/source", async (req, res) => {
    const settings = await ctx.readSettings();
    const sourcePath = settings._skill_source || null;

    let needsInit = false;
    const missingConfig = [];
    const missingSkillDocs = [];
    if (sourcePath) {
      const claudeDir = path.join(sourcePath, ".claude");
      if (await utils.pathExists(claudeDir)) {
        if (!(await utils.pathExists(path.join(claudeDir, "profiles.json")))) {
          missingConfig.push("profiles.json");
        }
        if (!(await utils.pathExists(path.join(claudeDir, "settings.json")))) {
          missingConfig.push("settings.json");
        }
        const skillsDir = path.join(claudeDir, "skills");
        if (await utils.pathExists(skillsDir)) {
          for (const name of await core.listSkillDirs(skillsDir)) {
            if (!(await utils.pathExists(path.join(skillsDir, name, "SKILL.md")))) {
              missingSkillDocs.push(name);
            }
          }
        }
        needsInit = missingConfig.length > 0 || missingSkillDocs.length > 0;
      } else {
        needsInit = true;
      }
    }

    let readmeStatus = null;
    if (sourcePath) {
      const skillsDir = path.join(sourcePath, ".claude", "skills");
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

    // 校验技能目录结构
    const claudeDir = path.join(resolved, ".claude");
    if (!(await utils.pathExists(claudeDir))) {
      return utils.sendJSON(
        res,
        { error: `路径 "${resolved}" 下没有 .claude/ 目录` },
        400,
      );
    }
    const skillsDir = path.join(claudeDir, "skills");
    if (!(await utils.pathExists(skillsDir))) {
      return utils.sendJSON(
        res,
        { error: `路径 "${resolved}" 下没有 .claude/skills/` },
        400,
      );
    }

    // 校验配置完整性
    const missingConfig = [];
    if (!(await utils.pathExists(path.join(claudeDir, "settings.json")))) {
      missingConfig.push("settings.json");
    }
    if (!(await utils.pathExists(path.join(claudeDir, "profiles.json")))) {
      missingConfig.push("profiles.json");
    }

    // 校验每个技能目录的 SKILL.md
    const missingSkillDocs = [];
    if (await utils.pathExists(skillsDir)) {
      for (const name of await core.listSkillDirs(skillsDir)) {
        const skillDir = path.join(skillsDir, name);
        if (!(await utils.pathExists(path.join(skillDir, "SKILL.md")))) {
          missingSkillDocs.push(name);
        }
      }
    }

    if (missingConfig.length > 0 || missingSkillDocs.length > 0) {
      const warnings = [];
      if (missingConfig.length > 0) warnings.push(`缺少配置文件: ${missingConfig.join(", ")}`);
      if (missingSkillDocs.length > 0) warnings.push(`以下技能缺少 SKILL.md: ${missingSkillDocs.join(", ")}`);
      return utils.sendJSON(res, {
        error: `技能源结构不完整: ${warnings.join("; ")}`,
        detail: { missingConfig, missingSkillDocs },
      }, 400);
    }

    const settings = await ctx.readSettings();
    settings._skill_source = resolved;
    await ctx.writeSettings(settings);
    // 复制 CLAUDE.md（不存在才装）
    const mdSource = path.join(resolved, "CLAUDE.md");
    const mdDest = path.join(ctx.projectRoot, "CLAUDE.md");
    if (await utils.pathExists(mdSource) && !(await utils.pathExists(mdDest))) {
      await fs.promises.copyFile(mdSource, mdDest);
    }

    // 清理幽灵技能引用
    const cleanResult = await utils.cleanGhostSkills(resolved);
    if (cleanResult.removed.length > 0) {
      console.log(`[清理幽灵技能] ${cleanResult.removed.join(", ")}`);
    }

    ctx.refreshSource();
    return utils.sendJSON(res, { ok: true, path: resolved });
  });

  // ----------------------------------------------------------------
  // POST /api/source/clear — 清除技能目录
  // ----------------------------------------------------------------
  router.post("/api/source/clear", async (req, res) => {
    const settings = await ctx.readSettings();
    if (!settings._skill_source) {
      return utils.sendJSON(res, { error: "当前未设置技能目录" }, 400);
    }
    delete settings._skill_source;
    await ctx.writeSettings(settings);
    ctx.refreshSource();
    return utils.sendJSON(res, { ok: true });
  });

  // ----------------------------------------------------------------
  // POST /api/source/sync — 同步到本地源
  // ----------------------------------------------------------------
  router.post("/api/source/sync", async (req, res) => {
    const settings = await ctx.readSettings();
    const sourcePath = settings._skill_source;
    if (!sourcePath) return utils.sendJSON(res, { error: "尚未绑定技能源" }, 400);
    if (!(await utils.pathExists(path.join(sourcePath, ".claude")))) {
      return utils.sendJSON(res, { error: "绑定的路径已失效" }, 400);
    }

    const repoClaude = path.join(sourcePath, ".claude");
    await core.backupDir(repoClaude);

    // 技能反推
    const repoSkills = path.join(sourcePath, ".claude", "skills");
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

    // profiles.json 反推
    const projectProfiles = path.join(ctx.claudeDest, "profiles.json");
    if (await utils.pathExists(projectProfiles)) {
      await fs.promises.copyFile(
        projectProfiles,
        path.join(sourcePath, ".claude", "profiles.json"),
      );
    }

    // settings.json 反推
    const cleanSettings = { ...settings };
    delete cleanSettings._skill_source;
    delete cleanSettings._active_profile;
    await fs.promises.writeFile(
      path.join(sourcePath, ".claude", "settings.json"),
      JSON.stringify(cleanSettings, null, 2) + "\n",
      "utf-8",
    );

    // CLAUDE.md 反推
    const projectMd = path.join(ctx.projectRoot, "CLAUDE.md");
    if (await utils.pathExists(projectMd)) {
      await fs.promises.copyFile(projectMd, path.join(sourcePath, "CLAUDE.md"));
    }

    return utils.sendJSON(res, { ok: true });
  });

  // ----------------------------------------------------------------
  // POST /api/source/init — 初始化本地源骨架文件
  // ----------------------------------------------------------------
  router.post("/api/source/init", async (req, res) => {
    const settings = await ctx.readSettings();
    const sourcePath = settings._skill_source;
    if (!sourcePath) return utils.sendJSON(res, { error: "未绑定本地源" }, 400);

    const claudeDir = path.join(sourcePath, ".claude");
    const skillsDir = path.join(claudeDir, "skills");
    const profilesPath = path.join(claudeDir, "profiles.json");
    const settingsPath = path.join(claudeDir, "settings.json");

    const created = { profiles: false, settings: false, metaFiles: 0 };

    // 1. profiles.json
    if (!(await utils.pathExists(profilesPath))) {
      await fs.promises.writeFile(
        profilesPath,
        JSON.stringify(
          {
            version: 1,
            profiles: [
              {
                id: "custom",
                name: "自定义技能组合",
                description: "自由勾选技能项，按需个性化配置",
                skills: null,
              },
            ],
          },
          null,
          2,
        ) + "\n",
        "utf-8",
      );
      created.profiles = true;
    }

    // 2. settings.json
    if (!(await utils.pathExists(settingsPath))) {
      await fs.promises.writeFile(
        settingsPath,
        JSON.stringify({ skills: {}, always_apply_skills: [] }, null, 2) + "\n",
        "utf-8",
      );
      created.settings = true;
    }

    // 3. 每个 skill 目录的 .meta.json
    if (await utils.pathExists(skillsDir)) {
      for (const name of await core.listSkillDirs(skillsDir)) {
        const skillDir = path.join(skillsDir, name);
        const metaPath = path.join(skillDir, ".meta.json");
        if (!(await utils.pathExists(metaPath))) {
          await utils.writeSkillMeta(skillDir, false);
          created.metaFiles++;
        }
      }
    }

    const readmeStatus = {
      root: await utils.pathExists(path.join(sourcePath, "README.md")),
      skills: await utils.pathExists(path.join(skillsDir, "README.md")),
    };

    return utils.sendJSON(res, { ok: true, ...created, readmeStatus });
  });
}

module.exports = { register };
