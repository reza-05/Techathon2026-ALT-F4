import "dotenv/config";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { createApp } from "./app.js";
import { OfficeStore } from "./office-store.js";

function normalizeOrigin(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "*") return trimmed;
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/+$/, "");
  }
}

const port = Number(process.env.PORT ?? 4000);
const configuredOrigins = (process.env.WEB_ORIGIN ?? "")
  .split(",")
  .map(normalizeOrigin)
  .filter(Boolean);
const allowAllOrigins = configuredOrigins.includes("*");
const allowedOrigins = Array.from(
  new Set([
    ...configuredOrigins.filter((origin) => origin !== "*"),
    "https://reza-05.github.io",
    "http://localhost:5173",
    "http://127.0.0.1:5173"
  ])
);
const store = new OfficeStore();
const app = createApp(store);
const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: allowAllOrigins ? true : allowedOrigins,
    methods: ["GET", "POST"]
  }
});

io.on("connection", (socket) => {
  socket.emit("snapshot", store.getSnapshot());
});

store.subscribe((snapshot) => {
  io.emit("snapshot", snapshot);
});

const simulationTimer = setInterval(() => {
  store.runAutomaticStep();
}, 1_000);

// Optional Keep-Alive pulse when deployed on Render (only runs when target URL is configured)
const keepAliveTarget = process.env.RENDER_EXTERNAL_URL ?? process.env.KEEP_ALIVE_URL;
const keepAliveTimer = keepAliveTarget
  ? setInterval(() => {
      fetch(`${keepAliveTarget.replace(/\/+$/, "")}/health`)
        .then(() => console.log(`[Keep-Alive Pulse] Pinged ${keepAliveTarget}/health`))
        .catch(() => {});
    }, 5 * 60 * 1000)
  : null;

httpServer.listen(port, () => {
  console.log(`PowerDown API listening on http://localhost:${port}`);
});

function shutdown() {
  clearInterval(simulationTimer);
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
  }
  io.close();
  httpServer.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
