const fs = require("fs");
const path = require("path");
const {
  backupTimestamp,
  appendLog,
  backupDir,
  copyDirSync,
  installSkills,
  installSettings,
} = require("./core");

// 获取用户项目根目录
// npm lifecycle 脚本会设置 INIT_CWD 为执行命令时的目录，比从 __dirname 爬三级更可靠
const projectRoot =
  process.env.INIT_CWD || path.resolve(__dirname, "..", "..", "..");
const packageDir = path.join(__dirname, "..");

// 源路径
const claudeSource = path.join(packageDir, ".claude");
const mdSource = path.join(packageDir, "CLAUDE.md");

// 目标路径
const claudeDest = path.join(projectRoot, ".claude");
const mdDest = path.join(projectRoot, "CLAUDE.md");

// 日志文件
const logFile = path.join(claudeDest, ".install.log");

// ===================== 主流程 =====================

console.log("\n📦 dk-frontend-skills 技能包安装开始\n");

if (fs.existsSync(claudeSource)) {
  if (fs.existsSync(claudeDest)) {
    // .claude 已存在 → 备份后再操作
    appendLog(logFile, "INFO", "Install started (upgrade)");
    backupDir(claudeDest);

    const skillsSource = path.join(claudeSource, "skills");
    const skillsDest = path.join(claudeDest, "skills");

    installSkills(skillsSource, skillsDest, logFile);
    installSettings(claudeSource, claudeDest, logFile);
  } else {
    // 全新安装
    appendLog(logFile, "INFO", "Install started (fresh)");
    copyDirSync(claudeSource, claudeDest);
    appendLog(logFile, "INFO", `.claude/ directory created`);
  }
}

// 安装 CLAUDE.md
if (fs.existsSync(mdSource)) {
  if (!fs.existsSync(mdDest)) {
    fs.copyFileSync(mdSource, mdDest);
    appendLog(logFile, "INFO", "CLAUDE.md installed");
  } else {
    const backupsDir = path.join(claudeDest, "backups");
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }
    const bakName = `CLAUDE.md.${backupTimestamp()}`;
    const bakPath = path.join(backupsDir, bakName);
    fs.copyFileSync(mdDest, bakPath);
    appendLog(
      logFile,
      "BACKUP",
      `backups/${bakName} (CLAUDE.md user version preserved)`,
    );
  }
}

// 输出摘要
console.log("✅ dk-frontend-skills 安装完成！\n");

if (fs.existsSync(logFile)) {
  const logs = fs.readFileSync(logFile, "utf-8").trim().split("\n");
  const recent = logs.slice(-10);
  console.log("📋 操作日志：");
  for (const line of recent) {
    console.log(`  ${line}`);
  }
  console.log("");
}

console.log("💡 提示：运行 npx dk-skills 可交互选择启用/禁用技能\n");
