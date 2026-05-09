#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { getPackageSkills, getUserSkills } = require("./core");

// npx 运行时：process.cwd() 是用户项目目录
// __dirname 是包内 scripts/ 目录
// 用 fs.realpathSync.native() 归一化 Windows 路径，处理中文/Unicode 编码问题
const projectRoot = (() => {
  try {
    return fs.realpathSync.native(process.cwd());
  } catch {
    return process.cwd();
  }
})();
const packageDir = path.join(__dirname, "..");
const claudeDest = path.join(projectRoot, ".claude");
const skillsDest = path.join(claudeDest, "skills");
const settingsPath = path.join(claudeDest, "settings.json");
const pkgSkillsSource = path.join(packageDir, ".claude", "skills");

// ---------- 文件写入 ----------

function readSettings() {
  if (!fs.existsSync(settingsPath))
    return { skills: {}, always_apply_skills: [] };
  try {
    return JSON.parse(fs.readFileSync(settingsPath, "utf-8"));
  } catch {
    return { skills: {}, always_apply_skills: [] };
  }
}

function writeSettings(settings) {
  if (!fs.existsSync(claudeDest)) {
    fs.mkdirSync(claudeDest, { recursive: true });
  }
  fs.writeFileSync(
    settingsPath,
    JSON.stringify(settings, null, 2) + "\n",
    "utf-8",
  );
}

// ---------- 安装勾选的技能 ----------

// 手动递归拷贝目录，绕开 Windows 中文路径下 fs.cpSync({ recursive: true }) 死锁的 bug
function copyDirSync(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const item of fs.readdirSync(src)) {
    const srcPath = path.join(src, item);
    const destPath = path.join(dest, item);
    if (fs.statSync(srcPath).isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function installSelectedSkills(selectedNames) {
  // 创建 .claude/ 和 skills/ 目录
  if (!fs.existsSync(skillsDest)) {
    fs.mkdirSync(skillsDest, { recursive: true });
  }

  const allPkgSkills = fs.readdirSync(pkgSkillsSource);
  let installedCount = 0;

  for (const name of allPkgSkills) {
    const src = path.join(pkgSkillsSource, name);
    const dest = path.join(skillsDest, name);

    if (selectedNames.includes(name)) {
      // 勾选了的 → 安装（不存在才装）
      if (!fs.existsSync(dest)) {
        try {
          copyDirSync(src, dest);
          installedCount++;
        } catch (err) {
          console.error(`  ❌ 安装技能 "${name}" 失败:`, err.message);
        }
      }
    } else {
      // 没勾选的 → 如果之前装了，删掉
      if (fs.existsSync(dest)) {
        fs.rmSync(dest, { recursive: true, force: true });
      }
    }
  }

  // 生成 settings.json
  const settings = readSettings();
  if (!settings.skills) settings.skills = {};

  for (const name of allPkgSkills) {
    const enabled = selectedNames.includes(name);
    if (!settings.skills[name]) {
      settings.skills[name] = {};
    }
    settings.skills[name].enabled = enabled;
  }

  writeSettings(settings);

  // 安装 CLAUDE.md（没有才装）
  const mdSource = path.join(packageDir, "CLAUDE.md");
  const mdDest = path.join(projectRoot, "CLAUDE.md");
  if (fs.existsSync(mdSource) && !fs.existsSync(mdDest)) {
    fs.copyFileSync(mdSource, mdDest);
    console.log("  📝 CLAUDE.md 已创建\n");
  }

  return installedCount;
}

// ---------- 命令：list ----------

async function cmdList() {
  if (!fs.existsSync(claudeDest)) {
    console.log("\n  ⚠️  尚未安装技能，请先运行 npx dk-frontend-skills\n");
    return;
  }

  const chalk = (await import("chalk")).default;
  const pkgSkills = getPackageSkills(packageDir);
  const userSkills = getUserSkills(claudeDest);

  const skillMap = new Map();
  for (const s of userSkills) skillMap.set(s.name, s);
  for (const s of pkgSkills) {
    if (!skillMap.has(s.name)) {
      skillMap.set(s.name, { ...s, enabled: false });
    }
  }

  const allSkills = [...skillMap.values()];

  console.log(`\n${chalk.bold("📋 dk-frontend-skills 技能清单")}\n`);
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
    `\n  ${chalk.cyan("💡")} ${chalk.dim("运行 npx dk-frontend-skills 进入交互选择模式")}\n`,
  );
}

// ---------- 交互式菜单（选完即装） ----------

async function startInteractiveMenu() {
  const { checkbox } = await import("@inquirer/prompts");

  if (!fs.existsSync(pkgSkillsSource)) {
    console.log("  ⚠️  包内没有找到技能文件\n");
    return;
  }

  const pkgSkills = getPackageSkills(packageDir);

  if (pkgSkills.length === 0) {
    console.log("  ⚠️  包内没有可用技能\n");
    return;
  }

  // 读取已安装状态：已装且启用的默认勾选
  const userSkills = getUserSkills(claudeDest);
  const enabledSet = new Set(
    userSkills.filter((s) => s.enabled).map((s) => s.name),
  );
  const installedSet = new Set(userSkills.map((s) => s.name));

  // 首次运行全部默认勾选（省事），再次运行沿用已有状态
  const hasExistingInstall = fs.existsSync(claudeDest);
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
    message: "选择要安装的技能（未勾选的将从 .claude/ 中移除）",
    instructions: "(↑↓ 导航, 空格 开关, Enter 确认)",
    choices,
    pageSize: 15,
    loop: false,
  });

  const newCount = selected.filter((name) => !installedSet.has(name)).length;
  const removedCount = [...installedSet].filter(
    (name) => !selected.includes(name),
  ).length;

  const installed = installSelectedSkills(selected);

  const parts = [];
  if (newCount > 0) parts.push(`新装 ${newCount} 个`);
  if (removedCount > 0) parts.push(`移除 ${removedCount} 个`);
  const summary = parts.length > 0 ? `（${parts.join("，")}）` : "";

  console.log(`\n  ✅ 技能安装完成 ${summary}\n`);
}

// ---------- 主入口 ----------

const COMMANDS = ["list", "enable", "disable"];

async function main() {
  const command = process.argv[2];
  const args = process.argv.slice(3);

  if (!command) {
    await startInteractiveMenu();
  } else if (command === "--help" || command === "-h") {
    console.log(`
  dk-frontend-skills CLI

  用法:
    npx dk-frontend-skills             交互式选择并安装技能
    npx dk-frontend-skills list        查看已安装的技能
    npx dk-frontend-skills --help      显示帮助

  首次运行会自动创建 .claude/ 目录，勾选要安装的技能即可

  示例:
    npx dk-frontend-skills
    npx dk-frontend-skills list
`);
  } else if (command === "list") {
    await cmdList();
  } else if (command === "enable" || command === "disable") {
    console.log(
      `  ⚠️  该命令已废弃，请直接运行 npx dk-frontend-skills 使用交互菜单\n`,
    );
  } else {
    console.log(`  未知命令: ${command}\n  可用: ${COMMANDS.join(", ")}\n`);
    process.exit(1);
  }
}

main().catch(console.error);
