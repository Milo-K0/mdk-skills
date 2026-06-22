const fs = require("fs");
const path = require("path");
const core = require("../../core");
const utils = require("./utils");

// ---------- 预设 Agent ----------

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

// ---------- 路径 ----------

const projectRoot = (() => {
  try {
    return fs.realpathSync.native(process.cwd());
  } catch {
    return process.cwd();
  }
})();

const mdkRoot = path.join(projectRoot, ".skills-manager");
const mdkSettingsPath = path.join(mdkRoot, "settings.json");
const mdkAgentsPath = path.join(mdkRoot, "agents.json");
const mdkProfilesPath = path.join(mdkRoot, "profiles.json");
const mdkPullSourcePath = path.join(mdkRoot, "pull-source.json");

// 初始为 null，refreshSource() 执行后赋值
let skillsSource = null;
let pkgSkillsSource = null;

// ---------- Agent 配置 ----------

function loadAgentsMap() {
  const all = { ...DEFAULT_AGENTS };
  try {
    if (fs.existsSync(mdkAgentsPath)) {
      const custom = JSON.parse(fs.readFileSync(mdkAgentsPath, "utf-8"));
      Object.assign(all, custom);
    }
  } catch {}
  return all;
}

let agentsMap = loadAgentsMap();
let currentAgentName = "Claude Code";
let _agentDest = path.join(projectRoot, ".claude");
let _agentSkillsDest = path.join(_agentDest, "skills");
let _agentSettingsPath = path.join(_agentDest, "settings.json");

function reloadAgentConfig() {
  agentsMap = loadAgentsMap();
  try {
    if (fs.existsSync(mdkSettingsPath)) {
      const s = JSON.parse(fs.readFileSync(mdkSettingsPath, "utf-8"));
      currentAgentName = s.agent || "Claude Code";
    }
  } catch {}
  const cfg = agentsMap[currentAgentName] || agentsMap["Claude Code"];
  const parent = path.dirname(cfg.skillsDir);
  _agentDest = path.join(projectRoot, parent);
  _agentSkillsDest = path.join(projectRoot, cfg.skillsDir);
  _agentSettingsPath = path.join(_agentDest, "settings.json");
  return cfg;
}

reloadAgentConfig();

function getAgentConfig(name) {
  if (name) return agentsMap[name] || agentsMap["Claude Code"];
  return agentsMap[currentAgentName] || agentsMap["Claude Code"];
}

function getAgentList() {
  return Object.entries(agentsMap).map(([name, cfg]) => ({
    name,
    skillsDir: cfg.skillsDir,
    configFile: cfg.configFile,
    isDefault: !!DEFAULT_AGENTS[name],
  }));
}

// ---------- skills 包二进制路径 ----------

const skillsBin = (() => {
  try {
    const skillsPkg = require.resolve("skills/package.json");
    const nmDir = path.dirname(path.dirname(skillsPkg));
    for (const name of ["skills.cmd", "skills.ps1", "skills"]) {
      const full = path.join(nmDir, ".bin", name);
      if (fs.existsSync(full)) return `"${full}"`;
    }
  } catch {}
  const binDir = path.join(projectRoot, "node_modules", ".bin");
  for (const name of ["skills.cmd", "skills.ps1", "skills"]) {
    const full = path.join(binDir, name);
    if (fs.existsSync(full)) return `"${full}"`;
  }
  return `"${path.join(binDir, process.platform === "win32" ? "skills.cmd" : "skills")}"`;
})();

// ---------- 刷新源 ----------

async function refreshSource() {
  const s = await readMdkSettings();
  skillsSource = s.sourcePath || null;
  pkgSkillsSource = skillsSource ? path.join(skillsSource, "skills") : null;
}

// ---------- 文件工具 ----------

async function pathExists(p) {
  try { await fs.promises.access(p); return true; } catch { return false; }
}

// ---------- mdk-skills 自有设置 ----------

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

// ---------- Agent 目录 Settings（通用 skills 启用状态）----------

async function readSettings() {
  if (!(await pathExists(_agentSettingsPath)))
    return { skills: {}, always_apply_skills: [] };
  try {
    return JSON.parse(await fs.promises.readFile(_agentSettingsPath, "utf-8"));
  } catch {
    return { skills: {}, always_apply_skills: [] };
  }
}

async function writeSettings(settings) {
  if (!(await pathExists(_agentDest))) {
    await fs.promises.mkdir(_agentDest, { recursive: true });
  }
  await fs.promises.writeFile(
    _agentSettingsPath,
    JSON.stringify(settings, null, 2) + "\n",
    "utf-8",
  );
}

// ---------- pull-source 存储 ----------

async function readPullSource() {
  if (!(await pathExists(mdkPullSourcePath))) return {};
  try {
    return JSON.parse(await fs.promises.readFile(mdkPullSourcePath, "utf-8"));
  } catch {
    return {};
  }
}

async function writePullSource(data) {
  if (!(await pathExists(mdkRoot))) {
    await fs.promises.mkdir(mdkRoot, { recursive: true });
  }
  await fs.promises.writeFile(mdkPullSourcePath, JSON.stringify(data, null, 2) + "\n", "utf-8");
}

async function addPullSource(skillName, url) {
  const data = await readPullSource();
  data[skillName] = { url, pulledAt: new Date().toISOString() };
  await writePullSource(data);
}

// ---------- profiles ----------

async function loadProfiles() {
  if (!(await pathExists(mdkProfilesPath))) return null;
  try {
    return JSON.parse(await fs.promises.readFile(mdkProfilesPath, "utf-8")).profiles;
  } catch {
    return null;
  }
}

// ---------- 异步 npx 管理 ----------

const runningTasks = new Map();

// ---------- pull 缓存 ----------

const pullCache = new Map();

// ---------- 应用场景 / 安装（异步）----------

async function applyProfile(profile, { copyDir, safeRm }) {
  const pkgSkills = await core.listSkillDirs(pkgSkillsSource);
  const failedDelete = [];
  const failedInstall = [];

  let selected;
  if (profile.skills === null) {
    return { selected: [], message: "自定义场景，不做自动切换" };
  } else if (profile.skills.length === 0) {
    selected = [];
  } else {
    selected = profile.skills.filter((s) => pkgSkills.includes(s));
  }

  if (!(await pathExists(_agentSkillsDest))) {
    await fs.promises.mkdir(_agentSkillsDest, { recursive: true });
  }
  for (const name of pkgSkills) {
    const src = path.join(pkgSkillsSource, name);
    const dest = path.join(_agentSkillsDest, name);
    if (selected.includes(name)) {
      if (!(await pathExists(dest))) {
        try { await copyDir(src, dest); } catch (err) {
          console.error(`安装技能 "${name}" 失败:`, err.message);
          failedInstall.push(name);
        }
      }
    } else {
      if (await pathExists(dest)) {
        const r = await safeRm(dest, name);
        if (!r.removed) failedDelete.push(name);
      }
    }
  }

  const hasFailed = failedDelete.length > 0 || failedInstall.length > 0;
  if (!hasFailed) {
    const settings = await readSettings();
    if (!settings.skills) settings.skills = {};
    for (const name of selected) {
      if (!settings.skills[name]) settings.skills[name] = {};
      settings.skills[name].enabled = true;
    }
    for (const name of Object.keys(settings.skills)) {
      if (!selected.includes(name) && name[0] !== '_') {
        delete settings.skills[name];
      }
    }
    await writeSettings(settings);

    // 写 Agent 配置文件（从源复制，首次）
    const agentCfg = getAgentConfig();
    if (agentCfg.configFile) {
      const configSource = path.join(skillsSource, agentCfg.configFile);
      const configDest = path.join(projectRoot, agentCfg.configFile);
      if (await pathExists(configSource) && !(await pathExists(configDest))) {
        await fs.promises.copyFile(configSource, configDest);
      }
    }
  }

  return {
    selected,
    enabled: selected.length,
    disabled: pkgSkills.length - selected.length,
    failedDelete,
    failedInstall,
  };
}

async function installSelectedSkills(selectedNames, { copyDir, safeRm }) {
  if (!(await pathExists(pkgSkillsSource))) return { installed: 0, locked: [] };
  if (!(await pathExists(_agentSkillsDest))) {
    await fs.promises.mkdir(_agentSkillsDest, { recursive: true });
  }
  const allPkgSkills = await core.listSkillDirs(pkgSkillsSource);
  let installedCount = 0;
  const locked = [];

  for (const name of allPkgSkills) {
    const src = path.join(pkgSkillsSource, name);
    const dest = path.join(_agentSkillsDest, name);
    if (selectedNames.includes(name)) {
      if (!(await pathExists(dest))) {
        try { await copyDir(src, dest); installedCount++; } catch (err) {
          console.error(`安装技能 "${name}" 失败:`, err.message);
        }
      }
    } else {
      if (await pathExists(dest)) {
        const r = await safeRm(dest, name);
        if (!r.removed && r.reason === 'locked') locked.push(name);
      }
    }
  }

  const settings = await readSettings();
  if (!settings.skills) settings.skills = {};
  for (const name of allPkgSkills) {
    const enabled = selectedNames.includes(name);
    if (!settings.skills[name]) settings.skills[name] = {};
    settings.skills[name].enabled = enabled;
  }
  await writeSettings(settings);

  // 写 Agent 配置文件（从源复制，首次）
  const agentCfg = getAgentConfig();
  if (agentCfg.configFile) {
    const configSource = path.join(skillsSource, agentCfg.configFile);
    const configDest = path.join(projectRoot, agentCfg.configFile);
    if (await pathExists(configSource) && !(await pathExists(configDest))) {
      await fs.promises.copyFile(configSource, configDest);
    }
  }

  return { installed: installedCount, locked };
}

// ---------- 导出的 context 单例 ----------

const ctx = {
  projectRoot,
  get claudeDest() { return _agentDest; },
  get skillsDest() { return _agentSkillsDest; },
  get settingsPath() { return _agentSettingsPath; },
  get skillsSource() { return skillsSource; },
  get pkgSkillsSource() { return pkgSkillsSource; },
  skillsBin,
  mdkRoot,
  mdkSettingsPath,
  mdkProfilesPath,
  mdkPullSourcePath,
  refreshSource,
  reloadAgentConfig,
  getAgentConfig,
  getAgentList,
  readMdkSettings,
  writeMdkSettings,
  readSettings,
  writeSettings,
  readPullSource,
  writePullSource,
  addPullSource,
  loadProfiles,
  applyProfile: (profile) => applyProfile(profile, { copyDir: utils.copyDir, safeRm: utils.safeRm }),
  installSelectedSkills: (names) => installSelectedSkills(names, { copyDir: utils.copyDir, safeRm: utils.safeRm }),
  runningTasks,
  pullCache,
};

module.exports = { ctx, refreshSource };
