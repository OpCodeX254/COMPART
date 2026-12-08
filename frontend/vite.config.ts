import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Read VITE_DEV_* from the shell or from .env / .env.local files.
  const env = { ...loadEnv(mode, process.cwd(), "VITE_"), ...process.env };
  return {
    plugins: [react()],
    server: {
      // Listen on all interfaces so the dev server is reachable from other
      // devices on the network (set VITE_DEV_HOST=localhost to restrict).
      host: env.VITE_DEV_HOST || true,
      port: Number(env.VITE_DEV_PORT) || 5173,
    },
  };
});
