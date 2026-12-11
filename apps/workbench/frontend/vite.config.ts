import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 允许 E2E 用独立后端端口，避免和开发预览（8780）抢资源
const apiTarget = process.env.SLP_API_TARGET || "http://127.0.0.1:8780";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          pdfjs: ['pdfjs-dist'],
        },
      },
    },
  },
});
