const fs = require("fs");
const path = require("path");

// ---------- 纯函数（无需 I/O，保持同步）----------

function timestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function backupTimestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function isPlainObject(val) {
  return Object.prototype.toString.call(val) === "[object Object]";
}

function deepMerge(userObj, pkgObj) {
  const result = { ...userObj };
  for (const key of Object.keys(pkgObj)) {
    if (!(key in result)) {
      result[key] = pkgObj[key];
    } else if (isPlainObject(pkgObj[key]) && isPlainObject(result[key])) {
      result[key] = deepMerge(result[key], pkgObj[key]);
    }
  }
  return result;
}

async function pathExists(p) {
  try { await fs.promises.access(p); return true; } catch { return false; }
}

// ---------- 日志 ----------

async function appendLog(logFile, level, message) {
  const dir = path.dirname(logFile);
  if (!(await pathExists(dir))) {
    await fs.promises.mkdir(dir, { recursive: true });
  }
  const line = `[${timestamp()}] [${level}] ${message}\n`;
  await fs.promises.appendFile(logFile, line, "utf-8");
}

// ---------- 备份 ----------

async function backupDir(dir) {
  if (!(await pathExists(dir))) return null;

  const backupsDir = path.join(dir, "backups");
  if (!(await pathExists(backupsDir))) {
    await fs.promises.mkdir(backupsDir, { recursive: true });
  }

  const ts = backupTimestamp();
  const bakPath = path.join(backupsDir, ts);
  await fs.promises.mkdir(bakPath, { recursive: true });

  const items = await fs.promises.readdir(dir);
  for (const item of items) {
    if (item === "backups") continue;
    const srcPath = path.join(dir, item);
    const destPath = path.join(bakPath, item);
    const stat = await fs.promises.stat(srcPath);
    if (stat.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else {
      await fs.promises.copyFile(srcPath, destPath);
    }
  }

  // 清理旧备份，只保留最近 3 份
  const backups = (await fs.promises.readdir(backupsDir))
    .filter((name) => /^\d{8}\.\d{6}$/.test(name))
    .sort()
    .reverse();

  if (backups.length > 3) {
    for (const old of backups.slice(3)) {
      const oldPath = path.join(backupsDir, old);
      await fs.promises.rm(oldPath, { recursive: true, force: true });
    }
  }

  return bakPath;
}

// ---------- 递归拷贝目录（异步，绕开 Windows fs.cpSync 中文路径 bug）----------

async function copyDir(src, dest) {
  await fs.promises.mkdir(dest, { recursive: true });
  const items = await fs.promises.readdir(src);
  for (const item of items) {
    const srcPath = path.join(src, item);
    const destPath = path.join(dest, item);
    const stat = await fs.promises.stat(srcPath);
    if (stat.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else {
      await fs.promises.copyFile(srcPath, destPath);
    }
  }
}

// ---------- 列出技能目录 ----------

async function listSkillDirs(skillsPath) {
  if (!(await pathExists(skillsPath))) return [];
  const names = await fs.promises.readdir(skillsPath);
  const result = [];
  for (const name of names) {
    if (name.startsWith(".")) continue;
    const fullPath = path.join(skillsPath, name);
    const stat = await fs.promises.stat(fullPath);
    if (stat.isDirectory()) result.push(name);
  }
  return result;
}

// ---------- 解析 SKILL.md frontmatter ----------

async function parseFrontmatter(skillDir) {
  const mdPath = path.join(skillDir, "SKILL.md");
  if (!(await pathExists(mdPath))) return null;
  let content;
  try { content = await fs.promises.readFile(mdPath, "utf-8"); } catch { return null; }
  content = content.replace(/\r\n/g, "\n");
  const match = content.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return null;
  const result = {};
  const lines = match[1].split("\n");
  let currentKey = null;
  for (const line of lines) {
    const kv = line.match(/^(\w+):\s*(.*)/);
    if (kv) {
      currentKey = kv[1];
      let val = kv[2].trim();
      if (currentKey === "tags") {
        if (val.startsWith("[")) {
          result[currentKey] = val.slice(1, -1).split(",").map(t => t.trim().replace(/['"]/g, "")).filter(Boolean);
        } else {
          result[currentKey] = [];
        }
      } else {
        result[currentKey] = val.replace(/^['"]|['"]$/g, "");
      }
    } else if (currentKey && Array.isArray(result[currentKey]) && line.match(/^\s*-\s/)) {
      const tag = line.replace(/^\s*-\s*/, "").trim().replace(/['"]/g, "");
      if (tag) result[currentKey].push(tag);
    }
  }
  return result;
}

// ---------- 读取技能元信息 ----------

async function readMeta(skillDir) {
  const metaPath = path.join(skillDir, ".meta.json");
  if (await pathExists(metaPath)) {
    try {
      return JSON.parse(await fs.promises.readFile(metaPath, "utf-8"));
    } catch {}
  }
  const fm = await parseFrontmatter(skillDir);
  if (fm) {
    return {
      version: fm.version || "1.0.0",
      description: fm.description || "",
      tags: fm.tags || [],
    };
  }
  return null;
}

// ---------- 获取包内技能列表 ----------

async function getPackageSkills(packageDir) {
  // skills/ 优先，.claude/skills/ 回退
  let skillsSource = path.join(packageDir, "skills");
  if (!(await pathExists(skillsSource))) {
    skillsSource = path.join(packageDir, ".claude", "skills");
  }
  const names = await listSkillDirs(skillsSource);
  const result = [];
  for (const name of names) {
    const meta = await readMeta(path.join(skillsSource, name));
    result.push({
      name,
      version: meta ? meta.version : "?",
      description: meta ? meta.description : "",
      tags: meta ? meta.tags : [],
      _updateCount: meta ? (meta._updateCount || 0) : 0,
    });
  }
  return result;
}

// ---------- 获取技能源路径 ----------

async function getSkillsSource(projectRoot) {
  // 新路径：.skills-manager/settings.json.sourcePath
  const mdkSettingsPath = path.join(projectRoot, ".skills-manager", "settings.json");
  if (await pathExists(mdkSettingsPath)) {
    try {
      const s = JSON.parse(await fs.promises.readFile(mdkSettingsPath, "utf-8"));
      if (s.sourcePath) return s.sourcePath;
    } catch {}
  }
  // 旧路径回退：.claude/settings.json._skill_source
  const oldSettingsPath = path.join(projectRoot, ".claude", "settings.json");
  if (await pathExists(oldSettingsPath)) {
    try {
      const s = JSON.parse(await fs.promises.readFile(oldSettingsPath, "utf-8"));
      if (s._skill_source) return s._skill_source;
    } catch {}
  }
  return null;
}

// ---------- 获取用户已安装技能 ----------

async function getUserSkills(claudeDest) {
  const skillsDest = path.join(claudeDest, "skills");
  if (!(await pathExists(skillsDest))) return [];

  const settingsPath = path.join(claudeDest, "settings.json");
  let settings = {};
  if (await pathExists(settingsPath)) {
    try {
      settings = JSON.parse(await fs.promises.readFile(settingsPath, "utf-8"));
    } catch {
      settings = {};
    }
  }

  const skillConfigs = settings.skills || {};
  const names = await listSkillDirs(skillsDest);
  const result = [];
  for (const name of names) {
    const meta = await readMeta(path.join(skillsDest, name));
    const config = skillConfigs[name] || {};
    result.push({
      name,
      version: meta ? meta.version : "?",
      description: meta ? meta.description : config.description || "",
      tags: meta ? meta.tags : [],
      enabled: config.enabled !== false,
    });
  }
  return result;
}

module.exports = {
  timestamp,
  backupTimestamp,
  appendLog,
  backupDir,
  copyDir,
  deepMerge,
  listSkillDirs,
  readMeta,
  parseFrontmatter,
  getPackageSkills,
  getUserSkills,
  getSkillsSource,
};
