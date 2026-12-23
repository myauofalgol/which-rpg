#!/usr/bin/env node
/*
 * Real-browser smoke test: loads the pages in headless Chrome/Edge (when one is
 * installed) and checks that JavaScript rendered the picker and audit content.
 * Skips when no browser executable is found locally; fails in CI instead.
 *
 * Run with: node scripts/test-browser.js
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { spawnSync } = require("child_process");
const { pathToFileURL } = require("url");

const REPO_ROOT = path.join(__dirname, "..");
const CANDIDATES = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/opt/google/chrome/google-chrome",
  "/snap/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
].filter(Boolean);

const browser = CANDIDATES.find((candidate) => fs.existsSync(candidate));
if (!browser) {
  if (process.env.CI) {
    console.error("Browser smoke test failed: no Chrome or Edge executable found in CI.");
    process.exit(1);
  }
  console.log("Browser smoke test skipped: no Chrome or Edge executable found.");
  process.exit(0);
}

function loadCatalogueData() {
  const source = fs.readFileSync(path.join(REPO_ROOT, "js", "games.js"), "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(source, sandbox);
  return sandbox.window.RPG_DATA;
}

const DATA = loadCatalogueData();

function dumpDom(fileName, hash) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "which-rpg-browser-"));
  const url = pathToFileURL(path.join(REPO_ROOT, fileName)).href + (hash || "");
  try {
    const result = spawnSync(browser, [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--force-prefers-reduced-motion",
      "--user-data-dir=" + profile,
      "--virtual-time-budget=2000",
      "--dump-dom",
      url
    ], { encoding: "utf8", timeout: 30000, maxBuffer: 64 * 1024 * 1024 });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(
        "Headless browser exited with " + result.status + "\n" + (result.stderr || "")
      );
    }
    return result.stdout || "";
  } finally {
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test("picker renders recommendations and quick picks in a real browser", () => {
  const html = dumpDom("index.html");
  assert.ok(html.includes("Well-loved starting points"));
  assert.ok(html.includes("Top pick"));
  assert.ok(html.includes("chip-btn"));
  assert.ok(html.includes('id="more-machines"'));
  const jumpMatch = html.match(/id="jump-top-pick"[^>]*>([^<]+)</);
  assert.ok(jumpMatch);
  assert.ok(jumpMatch[1].trim().length > 0);
  assert.ok(!/^(?:\u2014|&mdash;)$/.test(jumpMatch[1].trim()));
});

test("picker restores a shared link in a real browser", () => {
  const shared = DATA.games.slice(0, 2);
  const hash = "#p=" + shared.map((game) => game.id + ".l").join(",") + "&m=pc";
  const html = dumpDom("index.html", hash);
  assert.ok(html.includes("Matched against 2 games"));
  assert.ok((html.match(/class="[^"]*\bplayed-row\b[^"]*"/g) || []).length >= 2);
});

test("audit page renders machine sections and summary in a real browser", () => {
  const html = dumpDom("catalogue.html");
  assert.ok(html.includes(
    DATA.games.length + " games across " + DATA.platforms.length + " machines."
  ));
  assert.ok(html.includes("Complete NA/EU list"));
  assert.ok(html.includes('id="mach-pc"'));
  assert.ok(html.includes("audit-list"));
});

let failures = 0;
console.log("Using browser: " + browser);
for (const testCase of tests) {
  try {
    testCase.fn();
    console.log(`PASS: ${testCase.name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL: ${testCase.name}`);
    console.error(error instanceof Error ? error.message : String(error));
  }
}

if (failures > 0) {
  console.error(`Browser smoke tests failed: ${failures} of ${tests.length} cases.`);
  process.exit(1);
}
console.log(`Browser smoke tests passed: ${tests.length} cases.`);
