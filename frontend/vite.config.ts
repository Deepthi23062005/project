import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import { fileURLToPath } from "node:url";

const workspaceRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, workspaceRoot, "BACKEND_");
  const backendTarget = env.BACKEND_URL || "http://localhost:3000";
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
