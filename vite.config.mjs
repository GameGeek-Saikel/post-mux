import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { createMockWebhook } from "./scripts/mock-webhook.mjs";
import { createWindowsFill } from "./scripts/windows-fill/index.mjs";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const outDir = path("./dist/");

const webhook = {
  name: "post-mux-local-webhook",
  configureServer(server) {
    const handle = createMockWebhook();
    const fill = createWindowsFill();
    server.middlewares.use((req, res, next) => {
      fill(req, res)
        .then((handled) => handled || handle(req, res))
        .then((handled) => {
          if (!handled) next();
        }, next);
    });
  },
};

export default defineConfig({
  root: path("./apps/workbench/"),
  base: "./",
  publicDir: path("./apps/extension/public/"),
  plugins: [webhook],
  server: { host: "127.0.0.1", port: 4386, strictPort: true, headers: { "X-Frame-Options": "DENY" } },
  build: {
    outDir,
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        workbench: path("./apps/workbench/index.html"),
        lab: path("./apps/workbench/lab.html"),
      },
    },
  },
});
