import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";
import Sitemap from "vite-plugin-sitemap";
import edgeWorker from "./worker/index";

type ConnectMiddleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void
) => void;

/**
 * Mounts the Cloudflare Worker (/api/health, /api/optimize, /api/evaluate)
 * directly inside `vite` and `vite preview` so local dev matches Cloudflare Edge 1:1
 * in a single terminal without needing a separate server.
 */
function localEdgeWorkerPlugin(): Plugin {
  const attachMiddleware = (middlewares: { use: (fn: ConnectMiddleware) => void }) => {
    middlewares.use(async (req, res, next) => {
      if (!req.url || !req.url.startsWith("/api/")) {
        next();
        return;
      }
      try {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
        }
        const bodyBuf = Buffer.concat(chunks);
        const fullUrl = `http://${req.headers.host || "localhost:5173"}${req.url}`;
        const headerInit: Record<string, string> = {};
        for (const [k, v] of Object.entries(req.headers)) {
          if (typeof v === "string") headerInit[k] = v;
          else if (Array.isArray(v)) headerInit[k] = v.join(", ");
        }

        const webReq = new Request(fullUrl, {
          method: req.method || "GET",
          headers: headerInit,
          body:
            req.method && !["GET", "HEAD"].includes(req.method.toUpperCase())
              ? bodyBuf
              : undefined,
        });

        const webRes = await edgeWorker.fetch(webReq, {});
        res.statusCode = webRes.status;
        webRes.headers.forEach((val, key) => res.setHeader(key, val));
        const respBuf = Buffer.from(await webRes.arrayBuffer());
        res.end(respBuf);
      } catch (err: unknown) {
        res.statusCode = 500;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ detail: String(err) }));
      }
    });
  };

  return {
    name: "local-cloudflare-worker-api",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    localEdgeWorkerPlugin(),
    nodePolyfills({
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
    }),
    Sitemap({
      hostname: "https://autoteambuild.my",
    }),
  ],
});
