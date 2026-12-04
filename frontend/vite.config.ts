import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import { fileURLToPath } from "node:url";

const workspaceRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, workspaceRoot, "BACKEND_");
  return {
    envDir: workspaceRoot,
    plugins: [react()],
    server: {
      proxy: {
        "/api": {
          target: env.BACKEND_URL || "http://localhost:3000",
        },
      },
    },
  };
});
