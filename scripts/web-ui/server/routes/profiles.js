const path = require("path");
const fs = require("fs");
const utils = require("../utils");
const { ctx } = require("../context");

function register(router) {

  // ----------------------------------------------------------------
  // GET /api/profiles — 获取场景列表
  // ----------------------------------------------------------------
  router.get("/api/profiles", async (req, res) => {
    if (!ctx.skillsSource || !ctx.pkgSkillsSource) {
      return utils.sendJSON(res, { error: "未设置技能目录，请在设置中连接" }, 400);
    }
    const profiles = await ctx.loadProfiles();
    const settings = await ctx.readSettings();
    return utils.sendJSON(res, {
      profiles: profiles || [],
      activeProfile: settings._active_profile || null,
      readonly: false,
    });
  });

  // ----------------------------------------------------------------
  // POST /api/profiles/apply — 应用场景
  // ----------------------------------------------------------------
  router.post("/api/profiles/apply", async (req, res) => {
    if (!ctx.skillsSource || !ctx.pkgSkillsSource) {
      return utils.sendJSON(res, { error: "未设置技能目录，请在设置中连接" }, 400);
    }
    const body = await utils.parseBody(req);
    const { profileId } = body;
    if (!profileId) return utils.sendJSON(res, { error: "缺少场景 ID" }, 400);
    const profiles = await ctx.loadProfiles();
    const profile = profiles?.find((p) => p.id === profileId);
    if (!profile)
      return utils.sendJSON(res, { error: "场景不存在: " + profileId }, 404);
    const result = await ctx.applyProfile(profile);
    return utils.sendJSON(res, { ok: true, ...result });
  });

  // ----------------------------------------------------------------
  // POST /api/profiles/save — 新增/编辑场景
  // ----------------------------------------------------------------
  router.post("/api/profiles/save", async (req, res) => {
    const body = await utils.parseBody(req);
    if (!ctx.skillsSource || !ctx.pkgSkillsSource) {
      return utils.sendJSON(res, { error: "未设置技能目录，请在设置中连接" }, 400);
    }

    const profilesPath = path.join(ctx.skillsSource, ".claude", "profiles.json");
    let data = { version: 1, profiles: [] };
    if (await utils.pathExists(profilesPath)) {
      try {
        data = JSON.parse(await fs.promises.readFile(profilesPath, "utf-8"));
      } catch (e) { console.error("读取 profiles.json 失败:", e.message); }
    }

    const { id, name, description, skills, always_apply } = body;
    if (!name) return utils.sendJSON(res, { error: "场景名称不能为空" }, 400);

    if (id) {
      const index = data.profiles.findIndex((p) => p.id === id);
      if (index === -1) return utils.sendJSON(res, { error: "场景不存在" }, 404);
      data.profiles[index] = {
        ...data.profiles[index],
        name,
        description: description || "",
        skills: skills || [],
        always_apply: always_apply || [],
      };
    } else {
      const newId = "profile_" + Date.now().toString(36);
      data.profiles.push({
        id: newId,
        name,
        description: description || "",
        skills: skills || [],
        always_apply: always_apply || [],
      });
    }

    await fs.promises.writeFile(profilesPath, JSON.stringify(data, null, 2) + "\n", "utf-8");

    // 同步到项目 .claude
    const projectProfilesPath = path.join(ctx.claudeDest, "profiles.json");
    await fs.promises.writeFile(projectProfilesPath, JSON.stringify(data, null, 2) + "\n", "utf-8");

    return utils.sendJSON(res, { ok: true, profiles: data.profiles });
  });

  // ----------------------------------------------------------------
  // POST /api/profiles/delete — 删除场景
  // ----------------------------------------------------------------
  router.post("/api/profiles/delete", async (req, res) => {
    const body = await utils.parseBody(req);
    if (!ctx.skillsSource || !ctx.pkgSkillsSource) {
      return utils.sendJSON(res, { error: "未设置技能目录，请在设置中连接" }, 400);
    }

    const { id } = body;
    if (!id) return utils.sendJSON(res, { error: "缺少场景 ID" }, 400);
    if (id === "custom")
      return utils.sendJSON(res, { error: "不能删除内置场景" }, 403);

    const profilesPath = path.join(ctx.skillsSource, ".claude", "profiles.json");
    if (!(await utils.pathExists(profilesPath)))
      return utils.sendJSON(res, { error: "场景文件不存在" }, 404);

    const data = JSON.parse(await fs.promises.readFile(profilesPath, "utf-8"));
    const index = data.profiles.findIndex((p) => p.id === id);
    if (index === -1) return utils.sendJSON(res, { error: "场景不存在" }, 404);

    data.profiles.splice(index, 1);
    await fs.promises.writeFile(profilesPath, JSON.stringify(data, null, 2) + "\n", "utf-8");

    // 同步到项目 .claude
    const projectProfilesPath = path.join(ctx.claudeDest, "profiles.json");
    await fs.promises.writeFile(projectProfilesPath, JSON.stringify(data, null, 2) + "\n", "utf-8");

    return utils.sendJSON(res, { ok: true });
  });
}

module.exports = { register };
