import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const workspaceRoot = fileURLToPath(new URL("..", import.meta.url));
const backendRoot = resolve(workspaceRoot, "backend");

export default defineConfig(({ mode }) => {
  const backendEnv = loadEnv(mode, backendRoot, "BACKEND_");
  const workspaceEnv = loadEnv(mode, workspaceRoot, "BACKEND_");
  const backendTarget = backendEnv.BACKEND_URL || workspaceEnv.BACKEND_URL || "http://deepuappu.duckdns.org:3000";
  return {
    envDir: workspaceRoot,
    plugins: [react()],
    server: {
      proxy: {
        "/api": { target: backendTarget },
        "/uploads": { target: backendTarget },
      },
    },
  };
});
