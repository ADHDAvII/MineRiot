#!/usr/bin/env node
/**
 * Persistent headless-Chrome worker for zero-API website monitoring.
 *
 * Keeps one browser context (and one tab per monitored URL) open so each
 * poll cycle simply reloads the page and reads visible rendered DOM text.
 */

import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROFILE_DIR = process.env.CHROME_PROFILE_DIR || path.join(__dirname, ".chrome-profile");
const DEFAULT_CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function isPrivateOrRestrictedHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  const allowLoopback = ["1", "true", "yes"].includes(String(process.env.MINERIOT_ALLOW_LOOPBACK_MONITOR || "").trim().toLowerCase());
  if (host === "localhost" || host === "ip6-localhost" || host === "::1" || host.startsWith("127.")) {
    return !allowLoopback;
  }
  if (net.isIPv4(host)) {
    const parts = host.split(".").map(Number);
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] >= 224) return true;
  } else if (net.isIPv6(host)) {
    if (host === "::" || host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("ff")) {
      return true;
    }
  }
  return false;
}

function isAllowedBrowserRequest(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    return !isPrivateOrRestrictedHost(parsed.hostname);
  } catch {
    return false;
  }
}

function resolveChromePath() {
  const pwExecutable = typeof chromium.executablePath === "function" ? chromium.executablePath() : "";
  const localAppData = process.env.LOCALAPPDATA || "";
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const candidates = [
    process.env.CHROME_PATH,
    DEFAULT_CHROME_PATH,
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
    path.join(programFiles, "Google\\Chrome\\Application\\chrome.exe"),
    path.join(programFilesX86, "Google\\Chrome\\Application\\chrome.exe"),
    localAppData ? path.join(localAppData, "Google\\Chrome\\Application\\chrome.exe") : "",
    path.join(programFilesX86, "Microsoft\\Edge\\Application\\msedge.exe"),
    pwExecutable,
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error("Chrome/Chromium binary not found; set CHROME_PATH or run npx playwright-core install chromium.");
}

async function runInteractiveLogin(url) {
  const executablePath = resolveChromePath();
  console.log(`\nChrome khul raha hai: ${url}`);
  console.log("Apni website mein login karein, aur jab dashboard dikh jaye tab Chrome window band kar dein (ya yahan Enter dabayein)...\n");

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    executablePath,
    headless: false,
    viewport: null,
  });

  const page = context.pages()[0] || (await context.newPage());
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });

  await new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    context.on("close", done);
    process.stdin.resume();
    process.stdin.once("data", done);
  });

  await context.close().catch(() => {});
  console.log("Login session .chrome-profile mein save ho gaya!");
}

async function extractVisibleFields(page, rules) {
  const title = (await page.title().catch(() => "")) || "";
  const data = {};
  if (title) {
    data.title = title;
  }

  const entries = Object.entries(rules || {});
  if (entries.length === 0) {
    const bodyText = await page
      .evaluate(() => (document.body ? document.body.innerText : ""))
      .catch(() => "");
    const lines = bodyText
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 5);
    data.visible_preview = lines.join(" | ") || null;
    return data;
  }

  let cachedBodyText = null;
  for (const [label, rule] of entries) {
    const selector = String(rule).trim();
    if (selector === "title") {
      data[label] = title || null;
      continue;
    }
    if (selector === "body_text") {
      if (cachedBodyText === null) {
        cachedBodyText = await page
          .evaluate(() => (document.body ? document.body.innerText : ""))
          .catch(() => "");
      }
      data[label] = cachedBodyText || null;
      continue;
    }
    if (selector.startsWith("regex:")) {
      if (cachedBodyText === null) {
        cachedBodyText = await page
          .evaluate(() => (document.body ? document.body.innerText : ""))
          .catch(() => "");
      }
      const pattern = new RegExp(selector.slice(6), "i");
      const match = cachedBodyText.match(pattern);
      data[label] = match ? (match[1] ?? match[0]).trim() : null;
      continue;
    }

    if (selector.startsWith("all:")) {
      const css = selector.slice(4).trim();
      const items = await page.locator(css).evaluateAll((els) =>
        els.slice(0, 12).map((el) => {
          const alt = el.querySelector("img")?.getAttribute("alt")?.trim();
          const txt = (el.innerText || "").replace(/\s+/g, " ").trim();
          if (alt && txt && !txt.startsWith(alt)) {
            return `${alt}: ${txt}`;
          }
          return txt;
        }).filter(Boolean)
      ).catch(() => []);
      data[label] = items.length > 0 ? items : null;
      continue;
    }
    if (selector.startsWith("rows:")) {
      const allMatch = selector.match(/^rows:all:(.+)$/);
      const numMatch = selector.match(/^rows:(\d+):(.+)$/);
      const limit = allMatch ? null : (numMatch ? Number(numMatch[1]) : 5);
      const css = (allMatch ? allMatch[1] : (numMatch ? numMatch[2] : selector.slice(5))).trim();
      const rows = await page.locator(css).evaluateAll(
        (els, maxRows) =>
          (maxRows ? els.slice(0, maxRows) : els).map((row) => {
            const cells = Array.from(row.querySelectorAll("td, th"));
            if (cells.length > 0) {
              return cells
                .map((c) => (c.innerText || "").replace(/\s+/g, " ").trim())
                .filter(Boolean)
                .join(" | ");
            }
            return (row.innerText || "").replace(/\s+/g, " ").trim();
          }).filter(Boolean),
        limit
      ).catch(() => []);
      data[label] = rows.length > 0 ? rows : null;
      continue;
    }

    const locator = page.locator(selector).first();
    const count = await locator.count().catch(() => 0);
    if (count === 0) {
      data[label] = null;
      continue;
    }
    const text = await locator.innerText({ timeout: 2000 }).catch(() => null);
    data[label] = text ? text.replace(/\s+/g, " ").trim() : null;
  }

  return data;
}

async function detectPageHint(page, data) {
  const hasLoginField = (await page.locator("input[type='password']").count().catch(() => 0)) > 0;
  if (hasLoginField) {
    return "Login screen dikh raha hai — login_site.command chalakar ek baar Chrome mein login save karein.";
  }
  const hasMissing = Object.entries(data).some(([k, v]) => k !== "title" && v === null);
  if (hasMissing) {
    return "Kuch selectors match nahi hue; page structure ya wait_ms badha kar check karein.";
  }
  return null;
}

async function handleCheck(context, tabs, req) {
  const start = Date.now();
  const key = req.name || req.url;
  const timeout = Number(req.timeout_ms || 15000);
  const waitMs = Number(req.wait_ms ?? 600);

  if (!isAllowedBrowserRequest(req.url)) {
    return {
      id: req.id,
      ok: false,
      status: null,
      latency_ms: Date.now() - start,
      data: {},
      hint: null,
      error: "Blocked restricted or non-HTTP URL in browser monitor",
    };
  }

  let page = tabs.get(key);
  let response = null;

  if (!page || page.isClosed()) {
    page = await context.newPage();
    await page.route("**/*", (route) => {
      const targetUrl = route.request().url();
      if (!isAllowedBrowserRequest(targetUrl)) {
        return route.abort("blockedbyclient");
      }
      return route.continue();
    });
    tabs.set(key, page);
    response = await page.goto(req.url, { waitUntil: "domcontentloaded", timeout });
  } else if (page.url() !== req.url) {
    response = await page.goto(req.url, { waitUntil: "domcontentloaded", timeout });
  } else {
    response = await page.reload({ waitUntil: "domcontentloaded", timeout });
  }

  if (req.wait_for) {
    await page.waitForSelector(req.wait_for, { timeout: Math.min(timeout, 10000) }).catch(() => {});
  }
  if (waitMs > 0) {
    await page.waitForTimeout(waitMs);
  }

  const httpStatus = response ? response.status() : 200;
  let data = await extractVisibleFields(page, req.extract);
  const hasMissingRows = Object.entries(data).some(([k, v]) => k !== "title" && v === null);
  if (hasMissingRows) {
    await page.waitForTimeout(900);
    data = await extractVisibleFields(page, req.extract);
  }
  const hint = await detectPageHint(page, data);
  const ok = httpStatus < 400;

  return {
    id: req.id,
    ok,
    status: httpStatus,
    latency_ms: Date.now() - start,
    data,
    hint,
    error: ok ? null : `HTTP ${httpStatus}`,
  };
}

async function launchContextSafe(executablePath) {
  const launchArgs = process.platform === "linux" ? ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--no-zygote"] : [];
  try {
    return await chromium.launchPersistentContext(PROFILE_DIR, {
      executablePath,
      headless: true,
      args: launchArgs,
    });
  } catch (err) {
    const msg = String(err?.message || err);
    if (msg.includes("ProcessSingleton") || msg.includes("SingletonLock")) {
      const browser = await chromium.launch({ executablePath, headless: true, args: launchArgs });
      return await browser.newContext();
    }
    throw err;
  }
}

async function runWorkerDaemon() {
  const executablePath = resolveChromePath();
  const context = await launchContextSafe(executablePath);
  const tabs = new Map();

  const shutdown = async () => {
    await context.close().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let req;
    try {
      req = JSON.parse(line);
    } catch (err) {
      process.stdout.write(`${JSON.stringify({ id: null, ok: false, error: err.message })}\n`);
      continue;
    }

    if (req.cmd === "quit") {
      await shutdown();
      return;
    }

    try {
      const res = await handleCheck(context, tabs, req);
      process.stdout.write(`${JSON.stringify(res)}\n`);
    } catch (err) {
      process.stdout.write(
        `${JSON.stringify({
          id: req.id,
          ok: false,
          status: null,
          latency_ms: null,
          data: {},
          hint: null,
          error: err.message || String(err),
        })}\n`
      );
    }
  }

  await shutdown();
}

const args = process.argv.slice(2);
if (args[0] === "--login") {
  const targetUrl = args[1];
  if (!targetUrl) {
    console.error("Usage: node browser_worker.mjs --login <url>");
    process.exit(1);
  }
  runInteractiveLogin(targetUrl).catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  runWorkerDaemon().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
