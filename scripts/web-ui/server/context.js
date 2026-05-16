const fs = require("fs");
const path = require("path");
const core = require("../../core");
const utils = require("./utils");

// ---------- 路径（与 cli.js 保持一致）----------

const projectRoot = (() => {
  try {
    return fs.realpathSync.native(process.cwd());
  } catch {
    return process.cwd();
  }
})();

// 初始为 null，refreshSource() 执行后赋值
let skillsSource = null;
const claudeDest = path.join(projectRoot, ".claude");
const skillsDest = path.join(claudeDest, "skills");
const settingsPath = path.join(claudeDest, "settings.json");
let pkgSkillsSource = null;

// skills 包二进制路径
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

async function refreshSource() {
  skillsSource = await core.getSkillsSource(projectRoot);
  pkgSkillsSource = skillsSource ? path.join(skillsSource, ".claude", "skills") : null;
}

// ---------- Settings（异步）----------

async function pathExists(p) {
  try { await fs.promises.access(p); return true; } catch { return false; }
}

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
  if (!(await pathExists(claudeDest))) {
    await fs.promises.mkdir(claudeDest, { recursive: true });
  }
  await fs.promises.writeFile(
    settingsPath,
    JSON.stringify(settings, null, 2) + "\n",
    "utf-8",
  );
}

// ---------- pull-source 存储 ----------

function getPullSourcePath() {
  return path.join(pkgSkillsSource, ".pull-source.json");
}

async function readPullSource() {
  if (!pkgSkillsSource) return {};
  const filePath = getPullSourcePath();
  if (!(await pathExists(filePath))) return {};
  try {
    return JSON.parse(await fs.promises.readFile(filePath, "utf-8"));
  } catch {
    return {};
  }
}

async function writePullSource(data) {
  await fs.promises.writeFile(getPullSourcePath(), JSON.stringify(data, null, 2) + "\n", "utf-8");
}

async function addPullSource(skillName, url) {
  const data = await readPullSource();
  data[skillName] = { url, pulledAt: new Date().toISOString() };
  await writePullSource(data);
}

// ---------- profiles ----------

async function loadProfiles() {
  if (!skillsSource) return null;
  const profilesPath = path.join(skillsSource, ".claude", "profiles.json");
  if (!(await pathExists(profilesPath))) return null;
  try {
    return JSON.parse(await fs.promises.readFile(profilesPath, "utf-8")).profiles;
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

  if (!(await pathExists(skillsDest))) {
    await fs.promises.mkdir(skillsDest, { recursive: true });
  }
  for (const name of pkgSkills) {
    const src = path.join(pkgSkillsSource, name);
    const dest = path.join(skillsDest, name);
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
    if (profile.always_apply) {
      settings.always_apply_skills = profile.always_apply;
    }
    settings._active_profile = profile.id;
    await writeSettings(settings);

    const profilesSource = path.join(skillsSource, ".claude", "profiles.json");
    const profilesDest = path.join(claudeDest, "profiles.json");
    if (await pathExists(profilesSource)) {
      await fs.promises.copyFile(profilesSource, profilesDest);
    }

    const mdSource = path.join(skillsSource, "CLAUDE.md");
    const mdDest = path.join(projectRoot, "CLAUDE.md");
    if (await pathExists(mdSource) && !(await pathExists(mdDest))) {
      await fs.promises.copyFile(mdSource, mdDest);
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
  if (!(await pathExists(skillsDest))) {
    await fs.promises.mkdir(skillsDest, { recursive: true });
  }
  const allPkgSkills = await core.listSkillDirs(pkgSkillsSource);
  let installedCount = 0;
  const locked = [];

  for (const name of allPkgSkills) {
    const src = path.join(pkgSkillsSource, name);
    const dest = path.join(skillsDest, name);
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

  const mdSource = path.join(skillsSource, "CLAUDE.md");
  const mdDest = path.join(projectRoot, "CLAUDE.md");
  if (await pathExists(mdSource) && !(await pathExists(mdDest))) {
    await fs.promises.copyFile(mdSource, mdDest);
  }

  return { installed: installedCount, locked };
}

// ---------- 导出的 context 单例 ----------

const ctx = {
  projectRoot,
  claudeDest,
  skillsDest,
  get skillsSource() { return skillsSource; },
  get pkgSkillsSource() { return pkgSkillsSource; },
  skillsBin,
  refreshSource,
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
