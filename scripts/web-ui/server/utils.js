const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");
const core = require("../../core");

// ===================== 异步路径检查 =====================

async function pathExists(p) {
  try { await fs.promises.access(p); return true; } catch { return false; }
}

// ===================== HTTP 工具 =====================

function sendJSON(res, data, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      try {
        resolve(JSON.parse(body));
      } catch {
        resolve({});
      }
    });
  });
}

// ===================== 文件系统（异步）======================

// 安全删除目录/文件，处理 Windows 文件锁定（EBUSY）
async function safeRm(dir, label) {
  if (!(await pathExists(dir))) return { removed: false, reason: "not_found" };
  try {
    await fs.promises.rm(dir, { recursive: true, force: true });
    return { removed: true };
  } catch (err) {
    if (err.code === "EBUSY") {
      console.error(`跳过删除 "${label || dir}"（文件被其他程序占用）`);
      return { removed: false, reason: "locked" };
    }
    console.error(`删除 "${label || dir}" 失败:`, err.message);
    return { removed: false, reason: "error", message: err.message };
  }
}

// 清理 npx 临时目录
async function cleanNpxTemp() {
  const tmp = os.tmpdir();
  let names;
  try { names = await fs.promises.readdir(tmp); } catch { return; }
  for (const name of names) {
    if (/^skills-[A-Za-z0-9]+$/.test(name)) {
      const p = path.join(tmp, name);
      try { await fs.promises.rm(p, { recursive: true, force: true }); } catch {}
    }
  }
}

// Windows 下获取可用盘符
async function getWindowsDrives() {
  const drives = [];
  for (let i = 65; i <= 90; i++) {
    const letter = String.fromCharCode(i);
    const root = letter + ":\\";
    try {
      if (await pathExists(root)) {
        drives.push({ name: root, isDir: true });
      }
    } catch {}
  }
  return drives;
}

// ===================== Skills 解析 =====================

function stripAnsi(str) {
  return str.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
}

function escapeShellArg(str) {
  const s = String(str);
  if (process.platform === "win32") {
    // Windows cmd.exe: 双引号内用 "" 转义
    return '"' + s.replace(/"/g, '""') + '"';
  }
  // Unix: 单引号包裹，内嵌单引号用 '\'' 跳出
  return "'" + s.replace(/'/g, "'\\''") + "'";
}

function parseInstallCount(str) {
  const num = parseFloat(str);
  if (str.endsWith('K')) return Math.round(num * 1000);
  if (str.endsWith('M')) return Math.round(num * 1000000);
  if (str.endsWith('B')) return Math.round(num * 1000000000);
  return Math.round(num);
}

function parseSkillsFindOutput(stdout) {
  const lines = stripAnsi(stdout).split('\n').map(l => l.trim()).filter(Boolean);
  const results = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('Install with') || line.startsWith('npx skills')) continue;
    const match = line.match(/^(\S+?)\/(\S+?)@(\S+?)\s+([\d.]+[KMB]?)\s+installs$/);
    if (match) {
      const [, owner, repo, skillName, installStr] = match;
      const urlLine = lines[i + 1] || '';
      const urlMatch = urlLine.match(/^[└┌├─]\s+(https?:\/\/\S+)$/);
      results.push({
        id: `${owner}/${repo}@${skillName}`,
        owner,
        repo,
        skillName,
        installCount: parseInstallCount(installStr),
        installLabel: installStr,
        sourceUrl: urlMatch?.[1] || `https://skills.sh/${owner}/${repo}/${skillName}`,
        source: `${owner}/${repo}`,
      });
      i++;
    }
  }
  return results;
}

// ===================== 指纹 & 元信息 =====================

// 计算技能目录的文件指纹（MD5，排除 .meta.json）
async function calcSkillFingerprint(dir) {
  if (!(await pathExists(dir))) return "";
  const hash = crypto.createHash("md5");
  const walk = async (d) => {
    let items;
    try { items = await fs.promises.readdir(d); } catch { return; }
    items.sort();
    for (const item of items) {
      const p = path.join(d, item);
      if (item === ".meta.json") continue;
      let stat;
      try { stat = await fs.promises.stat(p); } catch { continue; }
      if (stat.isDirectory()) {
        await walk(p);
      } else {
        hash.update(item);
        const content = await fs.promises.readFile(p);
        hash.update(content);
      }
    }
  };
  await walk(dir);
  return hash.digest("hex");
}

// 写入技能元信息（异步版）
async function writeSkillMeta(dest, wasUpdated) {
  const fm = await core.parseFrontmatter(dest);
  if (!fm) return;
  const metaPath = path.join(dest, ".meta.json");
  let oldMeta = {};
  if (await pathExists(metaPath)) {
    try { oldMeta = JSON.parse(await fs.promises.readFile(metaPath, "utf-8")); } catch {}
  }
  const hasUpstream = !!fm.version;
  const meta = {
    version: fm.version || "1.0.0",
    description: fm.description || "",
    tags: fm.tags || [],
  };
  if (hasUpstream) {
    meta._updateCount = 0;
  } else if (wasUpdated) {
    meta._updateCount = (oldMeta._updateCount || 0) + 1;
  } else {
    meta._updateCount = oldMeta._updateCount || 0;
  }
  await fs.promises.writeFile(metaPath, JSON.stringify(meta, null, 2) + "\n", "utf-8");
}

// ===================== 幽灵技能清理 =====================

async function cleanGhostSkills(sourcePath) {
  const claudeDir = path.join(sourcePath, ".claude");
  const skillsDir = path.join(claudeDir, "skills");
  if (!(await pathExists(skillsDir))) return { cleaned: false, reason: "skills 目录不存在" };

  const actualSkills = await pathExists(skillsDir) ? await core.listSkillDirs(skillsDir) : [];
  const skillSet = new Set(actualSkills);
  const cleaned = { profiles: 0, alwaysApply: 0, settings: 0, removed: [] };

  const profilesPath = path.join(claudeDir, "profiles.json");
  if (await pathExists(profilesPath)) {
    try {
      const profilesData = JSON.parse(await fs.promises.readFile(profilesPath, "utf-8"));
      let changed = false;
      for (const profile of profilesData.profiles || []) {
        if (!profile.skills || !Array.isArray(profile.skills)) continue;
        const filtered = profile.skills.filter((s) => {
          const exists = skillSet.has(s);
          if (!exists) { cleaned.removed.push(s); changed = true; }
          return exists;
        });
        if (changed) profile.skills = filtered;
      }
      if (changed) {
        cleaned.profiles++;
        await fs.promises.writeFile(profilesPath, JSON.stringify(profilesData, null, 2) + "\n", "utf-8");
      }
    } catch {}
  }

  const settingsPathInRepo = path.join(claudeDir, "settings.json");
  if (await pathExists(settingsPathInRepo)) {
    try {
      const settings = JSON.parse(await fs.promises.readFile(settingsPathInRepo, "utf-8"));
      let changed = false;
      if (Array.isArray(settings.always_apply_skills)) {
        const filtered = settings.always_apply_skills.filter((s) => {
          const exists = skillSet.has(s);
          if (!exists) { if (!cleaned.removed.includes(s)) cleaned.removed.push(s); changed = true; }
          return exists;
        });
        if (changed) settings.always_apply_skills = filtered;
      }
      if (settings.skills && typeof settings.skills === "object") {
        for (const name of Object.keys(settings.skills)) {
          if (!skillSet.has(name)) {
            delete settings.skills[name];
            if (!cleaned.removed.includes(name)) cleaned.removed.push(name);
            changed = true;
          }
        }
      }
      if (changed) {
        cleaned.settings++;
        await fs.promises.writeFile(settingsPathInRepo, JSON.stringify(settings, null, 2) + "\n", "utf-8");
      }
    } catch {}
  }

  return cleaned;
}

module.exports = {
  // HTTP
  sendJSON,
  parseBody,
  // 文件系统
  pathExists,
  safeRm,
  copyDir: core.copyDir,
  cleanNpxTemp,
  getWindowsDrives,
  // 技能解析
  stripAnsi,
  escapeShellArg,
  parseInstallCount,
  parseSkillsFindOutput,
  // 指纹 & 元信息
  calcSkillFingerprint,
  writeSkillMeta,
  // 幽灵清理
  cleanGhostSkills,
};
