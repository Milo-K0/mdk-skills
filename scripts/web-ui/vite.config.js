const { defineConfig } = require("vite");
const vue = require("@vitejs/plugin-vue");

module.exports = defineConfig({
  root: __dirname,
  plugins: [vue()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});