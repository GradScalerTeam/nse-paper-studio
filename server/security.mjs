/**
 * Bridge access control.
 *
 * The bridge can start an AI agent on this machine, so only the Zubi Dubi app
 * may talk to it:
 *  - a random per-run token is required on every /api request (except health).
 *    It is written to server/.runtime/bridge-token and attached server-side by
 *    the Vite dev proxy, so it never reaches the browser.
 *  - the Host header must be localhost (blocks DNS-rebinding attacks).
 *  - browser requests must come from the app's own origin.
 *  - POST bodies must be JSON and are size-limited.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The desktop app points ZUBI_DATA_DIR at its app-data folder, since the bundled
// server folder may be read-only.
export const RUNTIME_DIR = process.env.ZUBI_DATA_DIR
  ? path.join(process.env.ZUBI_DATA_DIR, "runtime")
  : path.join(path.dirname(fileURLToPath(import.meta.url)), ".runtime");
export const TOKEN_FILE = path.join(RUNTIME_DIR, "bridge-token");
export const TOKEN_HEADER = "x-zubi-token";
const MAX_BODY_BYTES = 1024 * 1024;

const ALLOWED_ORIGINS = new Set([
  "http://localhost:1420",
  "http://127.0.0.1:1420",
  "tauri://localhost",
  "http://tauri.localhost",
  "https://tauri.localhost",
  ...String(process.env.ZUBI_ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
]);

/** Creates (or reuses ZUBI_BRIDGE_TOKEN) the per-run token. */
export function initToken() {
  return process.env.ZUBI_BRIDGE_TOKEN || crypto.randomBytes(32).toString("hex");
}

/**
 * Stores the token for the dev proxy. Call only once the port is bound, so a
 * second bridge that fails to start can't overwrite the running bridge's token.
 */
export function writeToken(token) {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  fs.writeFileSync(TOKEN_FILE, token, { mode: 0o600 });
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function hostAllowed(host, port) {
  const h = String(host || "").toLowerCase();
  return h === `127.0.0.1:${port}` || h === `localhost:${port}` || h === "127.0.0.1" || h === "localhost";
}

export function originAllowed(origin) {
  return !origin || ALLOWED_ORIGINS.has(origin);
}

export function setCors(res) {
  const origin = res.req?.headers?.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", `Content-Type, ${TOKEN_HEADER}`);
  }
}

function deny(res, status, message) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ error: message }));
  return false;
}

/** Returns true if the request may proceed; otherwise responds and returns false. */
export function guardRequest(req, res, { token, port }) {
  if (!hostAllowed(req.headers.host, port)) return deny(res, 403, "Forbidden host");
  if (!originAllowed(req.headers.origin)) return deny(res, 403, "Forbidden origin");

  if (req.method === "OPTIONS") {
    setCors(res);
    res.writeHead(204);
    res.end();
    return false;
  }

  const pathname = new URL(req.url || "/", "http://localhost").pathname;
  if (pathname === "/api/health") return true;

  if (!safeEqual(req.headers[TOKEN_HEADER], token)) return deny(res, 401, "Missing or invalid bridge token");

  if (req.method === "POST" && !String(req.headers["content-type"] || "").includes("application/json")) {
    return deny(res, 415, "Expected application/json");
  }
  return true;
}

export async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error("Request body too large");
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

/**
 * Session-only agy settings for every agent run started by the bridge.
 * Headless runs need --dangerously-skip-permissions to avoid prompts, but
 * explicit deny rules still apply: no shell commands, no file writes, no
 * browser actions. NSE MCP tools, web search and page reading stay allowed.
 */
export const AGENT_SETTINGS = JSON.stringify({
  permissions: {
    deny: ["command(*)", "write_file(*)", "execute_url(*)"],
  },
});
