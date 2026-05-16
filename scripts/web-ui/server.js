/**
 * mdk-skills Web UI Server
 * XiaoMa
 */
const path = require("path");
const http = require("http");
const fs = require("fs");
const os = require("os");

const { Router } = require("./server/router");
const utils = require("./server/utils");
const { refreshSource } = require("./server/context");

// ===================== 路由注册 =====================

const router = new Router();

require("./server/routes/skills").register(router);
require("./server/routes/profiles").register(router);
require("./server/routes/source").register(router);
require("./server/routes/others").register(router);

// ===================== API 分发 =====================

async function handleApi(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;
  const method = req.method;

  // CORS & 防缓存
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");

  if (method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    const matched = await router.dispatch(method, pathname, req, res);
    if (!matched) {
      utils.sendJSON(res, { error: "Not Found: " + pathname }, 404);
    }
  } catch (err) {
    console.error("API 错误:", err);
    utils.sendJSON(res, { error: err.message }, 500);
  }
}

// ===================== 静态文件 =====================

const MIME_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

function startProduction(distDir) {
  const server = http.createServer((req, res) => {
    if (req.url.startsWith("/api")) {
      handleApi(req, res);
      return;
    }
    const urlPath = req.url === "/" ? "/index.html" : req.url.split("?")[0];
    const filePath = path.join(distDir, urlPath);

    fs.stat(filePath, (err, stat) => {
      if (!err && stat.isFile()) {
        const ext = path.extname(filePath);
        res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
        const stream = fs.createReadStream(filePath);
        stream.pipe(res);
        stream.on("error", () => { res.end(); });
      } else {
        // SPA fallback: 返回 index.html
        const indexPath = path.join(distDir, "index.html");
        fs.stat(indexPath, (err2, stat2) => {
          if (err2) {
            res.writeHead(404);
            res.end("Not Found");
            return;
          }
          res.writeHead(200, { "Content-Type": "text/html" });
          const stream = fs.createReadStream(indexPath);
          stream.pipe(res);
          stream.on("error", () => { res.end(); });
        });
      }
    });
  });
  server.listen(3344, () => {
    console.log(`\n  🖥️  mdk-skills Web UI`);
    console.log(`  ─────────────────────`);
    console.log(`  地址: http://localhost:3344\n`);
    console.log(`  按 Ctrl+C 停止服务\n`);
  });
}

async function startDev() {
  const { createServer: createViteServer } = require("vite");
  const vue = require("@vitejs/plugin-vue");
  const vite = await createViteServer({
    root: __dirname,
    server: { port: 3344, open: false },
    plugins: [
      vue(),
      {
        name: "api-routes",
        configureServer(viteServer) {
          viteServer.middlewares.use((req, res, next) => {
            if (req.url.startsWith("/api")) {
              handleApi(req, res);
            } else {
              next();
            }
          });
        },
      },
    ],
  });
  await vite.listen();
  const port = vite.config.server.port;
  console.log(`\n  🖥️  mdk-skills Web UI`);
  console.log(`  ─────────────────────`);
  console.log(`  地址: http://localhost:${port}\n`);
  console.log(`  按 Ctrl+C 停止服务\n`);
}

// ===================== 启动 =====================

// 启动时清理残留的预览临时目录
async function cleanOrphanedTempDirs() {
  const tmpDir = os.tmpdir();
  try {
    const entries = await fs.promises.readdir(tmpDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name.startsWith("mdk-preview-")) {
        const full = path.join(tmpDir, entry.name);
        try {
          await fs.promises.rm(full, { recursive: true, force: true });
          console.log(`[清理孤儿临时目录] ${full}`);
        } catch {}
      }
    }
  } catch {}
}

async function start() {
  await refreshSource();
  await cleanOrphanedTempDirs();
  // 打包后 cli.js 与前端资源同在 dist/，__dirname 即为资源目录
  const isBundled = process.argv[1] && path.basename(process.argv[1]) === "cli.js";
  const distBuildPath = path.join(__dirname, "dist");
  const hasDistBuild = fs.existsSync(path.join(distBuildPath, "index.html"));
  const distDir = hasDistBuild
    ? distBuildPath
    : isBundled
      ? __dirname
      : null;
  if (!distDir) {
    await startDev();
    return;
  }
  let stats;
  try { stats = await fs.promises.stat(distDir); } catch {}
  if (stats) {
    startProduction(distDir);
  } else {
    await startDev();
  }
}

start().catch((err) => {
  console.error("启动失败:", err);
  process.exit(1);
});
