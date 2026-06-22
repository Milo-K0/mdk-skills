#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { getPackageSkills, getUserSkills, getSkillsSource, backupDir, listSkillDirs, copyDir } = require("./core");

// npx 运行时：process.cwd() 是用户项目目录
// __dirname 是包内 scripts/ 目录
const projectRoot = (() => {
  try {
    return fs.realpathSync.native(process.cwd());
  } catch {
    return process.cwd();
  }
})();

const mdkRoot = path.join(projectRoot, ".skills-manager");
const mdkSettingsPath = path.join(mdkRoot, "settings.json");

let skillsSource;
let agentDest;
let skillsDest;
let settingsPath;
let pkgSkillsSource;

async function pathExists(p) {
  try { await fs.promises.access(p); return true; } catch { return false; }
}

// Agent 配置（简化版，不依赖 context.js）
const DEFAULT_AGENTS = {
  "Claude Code": { skillsDir: ".claude/skills", configFile: "CLAUDE.md" },
  "Cursor": { skillsDir: ".cursor/skills", configFile: ".cursorrules" },
  "GitHub Copilot": { skillsDir: ".agents/skills", configFile: ".github/copilot-instructions.md" },
  "Codex": { skillsDir: ".agents/skills", configFile: "AGENTS.md" },
  "OpenCode": { skillsDir: ".agents/skills", configFile: "AGENTS.md" },
  "Gemini CLI": { skillsDir: ".agents/skills", configFile: "GEMINI.md" },
  "OpenClaw": { skillsDir: "skills", configFile: "SKILL.md" },
  "Qwen Code": { skillsDir: ".qwen/skills", configFile: null },
  "Trae": { skillsDir: ".trae/skills", configFile: null },
  "Trae CN": { skillsDir: ".trae/skills", configFile: null },
};

function getAgentConfig() {
  try {
    if (fs.existsSync(mdkSettingsPath)) {
      const s = JSON.parse(fs.readFileSync(mdkSettingsPath, "utf-8"));
      const agentName = s.agent || "Claude Code";
      return DEFAULT_AGENTS[agentName] || DEFAULT_AGENTS["Claude Code"];
    }
  } catch {}
  return DEFAULT_AGENTS["Claude Code"];
}

async function readMdkSettings() {
  if (!(await pathExists(mdkSettingsPath))) return {};
  try {
    return JSON.parse(await fs.promises.readFile(mdkSettingsPath, "utf-8"));
  } catch {
    return {};
  }
}

async function writeMdkSettings(data) {
  if (!(await pathExists(mdkRoot))) {
    await fs.promises.mkdir(mdkRoot, { recursive: true });
  }
  await fs.promises.writeFile(mdkSettingsPath, JSON.stringify(data, null, 2) + "\n", "utf-8");
}

async function initPaths() {
  skillsSource = await getSkillsSource(projectRoot);
  const agentCfg = getAgentConfig();
  const parent = path.dirname(agentCfg.skillsDir);
  agentDest = path.join(projectRoot, parent);
  skillsDest = path.join(projectRoot, agentCfg.skillsDir);
  settingsPath = path.join(agentDest, "settings.json");
  pkgSkillsSource = skillsSource
    ? path.join(skillsSource, "skills")
    : null;
}

// ---------- 文件写入 ----------

async function readSettings() {
  if (!(await pathExists(settingsPath)))
    return { skills: {}, always_apply_skills: [] };
  try {
    return JSON.parse(await fs.promises.readFile(settingsPath, "utf-8"));
  } catch {
    return { skills: {}, always_apply_skills: [] };
  }
}

async function writeSettings(settings) {
  if (!(await pathExists(agentDest))) {
    await fs.promises.mkdir(agentDest, { recursive: true });
  }
  await fs.promises.writeFile(
    settingsPath,
    JSON.stringify(settings, null, 2) + "\n",
    "utf-8",
  );
}

// ---------- 安装勾选的技能 ----------

async function installSelectedSkills(selectedNames) {
  if (!(await pathExists(skillsDest))) {
    await fs.promises.mkdir(skillsDest, { recursive: true });
  }

  const allPkgSkills = await listSkillDirs(pkgSkillsSource);
  let installedCount = 0;

  for (const name of allPkgSkills) {
    const src = path.join(pkgSkillsSource, name);
    const dest = path.join(skillsDest, name);

    if (selectedNames.includes(name)) {
      if (!(await pathExists(dest))) {
        try {
          await copyDir(src, dest);
          installedCount++;
        } catch (err) {
          console.error(`  ❌ 安装技能 "${name}" 失败:`, err.message);
        }
      }
    } else {
      if (await pathExists(dest)) {
        await fs.promises.rm(dest, { recursive: true, force: true });
      }
    }
  }

  const settings = await readSettings();
  if (!settings.skills) settings.skills = {};

  for (const name of allPkgSkills) {
    const enabled = selectedNames.includes(name);
    if (!settings.skills[name]) {
      settings.skills[name] = {};
    }
    settings.skills[name].enabled = enabled;
  }

  await writeSettings(settings);

  // 复制 Agent 配置文件（首次）
  const agentCfg = getAgentConfig();
  if (agentCfg.configFile) {
    const configSource = path.join(skillsSource, agentCfg.configFile);
    const configDest = path.join(projectRoot, agentCfg.configFile);
    if (await pathExists(configSource) && !(await pathExists(configDest))) {
      await fs.promises.copyFile(configSource, configDest);
    }
  }

  return installedCount;
}

// ---------- 场景选择（场景 → 一键装技能） ----------

async function loadProfiles() {
  const profilesPath = path.join(mdkRoot, "profiles.json");
  if (!(await pathExists(profilesPath))) return null;
  try {
    return JSON.parse(await fs.promises.readFile(profilesPath, "utf-8")).profiles;
  } catch {
    return null;
  }
}

async function applyProfile(profile) {
  const pkgSkills = await listSkillDirs(pkgSkillsSource);
  const settings = await readSettings();

  let selected;
  if (profile.skills === null) {
    return;
  } else if (profile.skills.length === 0) {
    selected = [];
  } else {
    selected = profile.skills.filter((s) => pkgSkills.includes(s));
  }

  if (!(await pathExists(skillsDest))) {
    await fs.promises.mkdir(skillsDest, { recursive: true });
  }
  for (const name of pkgSkills) {
    const src = path.join(pkgSkillsSource, name);
    const dest = path.join(skillsDest, name);
    if (selected.includes(name)) {
      if (!(await pathExists(dest))) {
        try {
          await copyDir(src, dest);
        } catch (err) {
          console.error(`  ❌ 安装技能 "${name}" 失败:`, err.message);
        }
      }
    } else {
      if (await pathExists(dest)) {
        await fs.promises.rm(dest, { recursive: true, force: true });
      }
    }
  }

  if (!settings.skills) settings.skills = {};
  for (const name of pkgSkills) {
    const enabled = selected.includes(name);
    if (!settings.skills[name]) settings.skills[name] = {};
    settings.skills[name].enabled = enabled;
  }

  if (profile.always_apply) {
    settings.always_apply_skills = profile.always_apply;
  }

  settings._active_profile = profile.id;
  await writeSettings(settings);

  // 复制 Agent 配置文件（首次）
  const agentCfg = getAgentConfig();
  if (agentCfg.configFile) {
    const configSource = path.join(skillsSource, agentCfg.configFile);
    const configDest = path.join(projectRoot, agentCfg.configFile);
    if (await pathExists(configSource) && !(await pathExists(configDest))) {
      await fs.promises.copyFile(configSource, configDest);
    }
  }

  const enabledCount = selected.length;
  const disabledCount = pkgSkills.length - enabledCount;
  console.log(`\n  ✅ 已切换到「${profile.name}」`);
  console.log(`    启用 ${enabledCount} 个技能，停用 ${disabledCount} 个\n`);
}

async function startSceneSelection() {
  const { select } = await import("@inquirer/prompts");
  const chalk = (await import("chalk")).default;
  const profiles = await loadProfiles();
  const settings = await readSettings();
  const activeProfile = settings._active_profile;
  const hasExistingInstall = await pathExists(agentDest);

  const choices = profiles.map((p) => {
    const isActive = p.id === activeProfile;
    const prefix = isActive ? chalk.green("● ") : "  ";
    return {
      name: prefix + p.name,
      value: p.id,
      description: isActive
        ? chalk.dim("当前场景 · ") + (p.description || "")
        : p.description || "",
    };
  });

  choices.push(
    { name: chalk.dim("────────────────"), value: "__sep__", description: "" },
    { name: "  查看技能清单", value: "__list__", description: "列出所有技能状态" },
  );

  const selectedId = await select({
    message: hasExistingInstall
      ? "选择开发场景（切换将自动调整技能）"
      : "选择你的开发场景",
    instructions: `(↑↓ 导航, Enter 确认)`,
    choices,
    pageSize: 10,
    loop: false,
  });

  if (selectedId === "__sep__") {
    return startSceneSelection();
  }

  if (selectedId === "__list__") {
    await cmdList();
    console.log("");
    return startSceneSelection();
  }

  const profile = profiles.find((p) => p.id === selectedId);

  if (profile.skills === null) {
    await startInteractiveMenu();
    return;
  }

  if (profile.id === activeProfile) {
    const { confirm } = await import("@inquirer/prompts");
    const tweak = await confirm({
      message: "已是当前场景，是否进入自定义模式微调技能？",
      default: false,
    });
    if (tweak) {
      await startInteractiveMenu();
    }
    return;
  }

  await applyProfile(profile);
}

// ---------- 命令：list ----------

async function cmdList() {
  if (!(await pathExists(agentDest))) {
    console.log("\n  ⚠️  尚未安装技能，请先运行 npx mdk-skills\n");
    return;
  }

  const chalk = (await import("chalk")).default;
  const pkgSkills = await getPackageSkills(skillsSource);
  const userSkills = await getUserSkills(agentDest);

  const skillMap = new Map();
  for (const s of userSkills) skillMap.set(s.name, s);
  for (const s of pkgSkills) {
    if (!skillMap.has(s.name)) {
      skillMap.set(s.name, { ...s, enabled: false });
    }
  }

  const allSkills = [...skillMap.values()];

  console.log(`\n${chalk.bold("📋 mdk-skills 技能清单")}\n`);
  console.log(
    `  ${chalk.dim("状态        技能名                版本    描述")}`,
  );
  console.log(
    `  ${chalk.dim("─────────────────────────────────────────────────────")}`,
  );

  for (const skill of allSkills) {
    const status = skill.enabled ? chalk.green("● 启用") : chalk.gray("○ 停用");
    const name = chalk.white(skill.name.padEnd(20));
    const ver = chalk.dim(skill.version.padEnd(7));
    const desc = skill.description
      ? chalk.gray(skill.description)
      : chalk.dim("(无描述)");
    console.log(`  ${status}  ${name} ${ver} ${desc}`);
  }

  console.log(
    `\n  ${chalk.cyan("💡")} ${chalk.dim("运行 npx mdk-skills 进入场景选择")}\n`,
  );
}

// ---------- 交互式菜单（选完即装） ----------

async function startInteractiveMenu() {
  const { checkbox } = await import("@inquirer/prompts");

  if (!(await pathExists(pkgSkillsSource))) {
    console.log("  ⚠️  包内没有找到技能文件\n");
    return;
  }

  const pkgSkills = await getPackageSkills(skillsSource);

  if (pkgSkills.length === 0) {
    console.log("  ⚠️  没有可用技能\n");
    return;
  }

  const userSkills = await getUserSkills(agentDest);
  const enabledSet = new Set(
    userSkills.filter((s) => s.enabled).map((s) => s.name),
  );
  const installedSet = new Set(userSkills.map((s) => s.name));

  const hasExistingInstall = await pathExists(agentDest);
  const defaultChecked = hasExistingInstall
    ? enabledSet
    : new Set(pkgSkills.map((s) => s.name));

  const choices = pkgSkills.map((s) => ({
    name: s.name,
    value: s.name,
    description: s.description || undefined,
    checked: defaultChecked.has(s.name),
  }));

  const selected = await checkbox({
    message: "选择要安装的技能（未勾选的将从项目中移除）",
    instructions: "(↑↓ 导航, 空格 开关, Enter 确认)",
    choices,
    pageSize: 15,
    loop: false,
  });

  const newCount = selected.filter((name) => !installedSet.has(name)).length;
  const removedCount = [...installedSet].filter(
    (name) => !selected.includes(name),
  ).length;

  const installed = await installSelectedSkills(selected);

  const parts = [];
  if (newCount > 0) parts.push(`新装 ${newCount} 个`);
  if (removedCount > 0) parts.push(`移除 ${removedCount} 个`);
  const summary = parts.length > 0 ? `（${parts.join("，")}）` : "";

  console.log(`\n  ✅ 技能安装完成 ${summary}\n`);
}

// ---------- 本地源连接管理 ----------

async function cmdConnect(repoPath) {
  if (!repoPath) {
    console.log("  ⚠️  用法：npx mdk-skills connect <仓库路径>\n");
    return;
  }

  repoPath = path.resolve(repoPath);

  if (!(await pathExists(path.join(repoPath, "skills")))) {
    console.log(`  ❌ 路径 "${repoPath}" 下没有找到 skills/\n`);
    return;
  }

  const mdkSettings = await readMdkSettings();
  mdkSettings.sourcePath = repoPath;
  await writeMdkSettings(mdkSettings);

  console.log(`  ✅ 技能目录已设置: ${repoPath}\n`);
}

async function cmdSync() {
  const mdkSettings = await readMdkSettings();
  const sourcePath = mdkSettings.sourcePath;

  if (!sourcePath) {
    console.log("  ⚠️  尚未绑定技能源\n");
    return;
  }

  if (!(await pathExists(path.join(sourcePath, "skills")))) {
    console.log(`  ❌ 绑定的路径 "${sourcePath}" 已失效\n`);
    return;
  }

  await backupDir(path.join(sourcePath, "skills"));

  const repoSkills = path.join(sourcePath, "skills");
  if (!(await pathExists(repoSkills))) {
    await fs.promises.mkdir(repoSkills, { recursive: true });
  }
  for (const name of await listSkillDirs(skillsDest)) {
    const src = path.join(skillsDest, name);
    const dest = path.join(repoSkills, name);
    if (await pathExists(dest)) {
      await fs.promises.rm(dest, { recursive: true, force: true });
    }
    await copyDir(src, dest);
  }

  // 同步 Agent 配置文件
  const agentCfg = getAgentConfig();
  if (agentCfg.configFile) {
    const projectConfig = path.join(projectRoot, agentCfg.configFile);
    if (await pathExists(projectConfig)) {
      await fs.promises.copyFile(projectConfig, path.join(sourcePath, agentCfg.configFile));
    }
  }

  console.log("  ✅ 已同步到仓库\n");
}

async function cmdClearSource() {
  const mdkSettings = await readMdkSettings();
  if (!mdkSettings.sourcePath) {
    console.log("  ⚠️  当前未设置任何技能目录\n");
    return;
  }

  const oldPath = mdkSettings.sourcePath;
  delete mdkSettings.sourcePath;
  await writeMdkSettings(mdkSettings);

  console.log(`  ✅ 已清除技能目录设置: ${oldPath}\n`);
  console.log(`  💡 运行 npx mdk-skills ui 重新设置\n`);
}

// ---------- 主入口 ----------

const COMMANDS = ["list", "connect", "sync", "clear-source", "ui"];

async function main() {
  await initPaths();

  const command = process.argv[2];
  const args = process.argv.slice(3);

  if (!command) {
    const profiles = await loadProfiles();
    if (profiles) {
      await startSceneSelection();
    } else {
      await startInteractiveMenu();
    }
  } else if (command === "--help" || command === "-h") {
    console.log(`
  mdk-skills CLI

  用法:
    npx mdk-skills connect     设置本地技能目录路径
    npx mdk-skills sync        将项目中的技能修改推送到仓库
    npx mdk-skills clear-source 清除技能目录设置
    npx mdk-skills ui          启动 Web 管理面板
    npx mdk-skills --connect   设置本地目录后直接进入场景选择
    npx mdk-skills --help      显示帮助

  需要先设置技能目录后才能使用完整功能。
  首次使用请运行 npx mdk-skills ui 进行设置。

  示例:
    npx mdk-skills --connect D:/dev/mdk-skills
    npx mdk-skills connect D:/dev/mdk-skills
    npx mdk-skills sync
    npx mdk-skills ui
`);
  } else if (command === "--connect") {
    await cmdConnect(args[0]);
    await initPaths();
    if (skillsSource) {
      const profiles = await loadProfiles();
      if (profiles) {
        await startSceneSelection();
      } else {
        await startInteractiveMenu();
      }
    }
  } else if (command === "connect") {
    await cmdConnect(args[0]);
  } else if (command === "sync") {
    if (!skillsSource) { console.log("  ⚠️  未设置技能目录，请先运行 npx mdk-skills ui\n"); return; }
    await cmdSync();
  } else if (command === "clear-source") {
    await cmdClearSource();
  } else if (command === "ui") {
    require("./web-ui/server");
  } else {
    console.log(`  未知命令: ${command}\n  可用: ${COMMANDS.join(", ")}\n`);
    process.exit(1);
  }
}

main().catch(console.error);
