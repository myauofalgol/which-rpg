#!/usr/bin/env node
/*
 * Static and rendered accessibility smoke checks for the picker and audit pages.
 *
 * Run with: node scripts/test-accessibility.js
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { bootPage, descendants } = require("./dom-stub.js");

const REPO_ROOT = path.join(__dirname, "..");

function readPage(file) {
  return fs.readFileSync(path.join(REPO_ROOT, file), "utf8");
}

function staticIds(html) {
  const ids = [];
  const pattern = /\sid="([^"]+)"/g;
  let match;
  while ((match = pattern.exec(html))) ids.push(match[1]);
  return ids;
}

function accessibleText(node) {
  if (!node) return "";
  if (node.attributes && (node.attributes["aria-hidden"] === "true" || node.hidden)) return "";
  if (node.tagName === "IMG") return node.getAttribute("alt") || "";
  if (node.childNodes && node.childNodes.length) {
    return node.childNodes.map(accessibleText).join("");
  }
  if (node.tagName) return "";
  return node.textContent || "";
}

function hasAccessibleName(app, element) {
  const ownText = (element.childNodes || []).map(accessibleText).join("");
  if (ownText.trim()) return true;
  if (element.getAttribute("aria-label") && element.getAttribute("aria-label").trim()) return true;
  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy) {
    const target = app.document.getElementById(labelledBy.split(/\s+/)[0]);
    if (target && accessibleText(target).trim()) return true;
  }
  return false;
}

function inputHasName(app, input) {
  if (input.getAttribute("aria-label") && input.getAttribute("aria-label").trim()) return true;
  const labelledBy = input.getAttribute("aria-labelledby");
  if (labelledBy) {
    const target = app.document.getElementById(labelledBy.split(/\s+/)[0]);
    if (target && accessibleText(target).trim()) return true;
  }
  if (input.id) {
    const label = app.document.elements.find((element) =>
      element.tagName === "LABEL" &&
      element.getAttribute("for") === input.id &&
      accessibleText(element).trim()
    );
    if (label) return true;
  }
  const wrapped = input.closest("label");
  return !!(wrapped && accessibleText(wrapped).trim());
}

function assertRenderedAccessibility(app, pageName) {
  const { document } = app;
  const ids = new Map();
  document.elements.forEach((element) => {
    if (!element.id) return;
    if (ids.has(element.id) && ids.get(element.id) !== element) {
      assert.fail(pageName + " has duplicate id " + element.id);
    }
    ids.set(element.id, element);
  });

  const buttons = document.elements.filter((element) => element.tagName === "BUTTON");
  assert.ok(buttons.length > 0);
  buttons.forEach((button) => {
    assert.ok(hasAccessibleName(app, button), pageName + " button has no accessible name");
  });

  const links = document.elements.filter((element) => element.tagName === "A");
  links.forEach((link) => {
    assert.ok(link.getAttribute("href"), pageName + " link has no href: " + link.textContent.trim());
    assert.ok(hasAccessibleName(app, link), pageName + " link has no accessible name");
  });

  const inputs = document.elements.filter((element) => element.tagName === "INPUT");
  inputs.forEach((input) => {
    assert.ok(
      inputHasName(app, input),
      pageName + " input has no accessible name: " + (input.id || input.attributes.name || input.attributes.type)
    );
  });

  const summaries = document.elements.filter((element) => element.tagName === "SUMMARY");
  summaries.forEach((summary) => {
    const name = (summary.childNodes || []).map(accessibleText).join("").replace(/\s+/g, " ").trim();
    assert.ok(name, pageName + " summary has no accessible name");
    assert.ok(
      !/[\u25B6\u25BC]|&#(?:9654|9660|x25b6|x25bc);/i.test(name),
      pageName + " summary name includes a disclosure glyph: " + name
    );
    const carets = descendants(summary, (node) =>
      node.classList && node.classList.contains("disclosure-caret")
    );
    assert.strictEqual(carets.length, 1, pageName + " summary needs one disclosure caret");
    assert.strictEqual(
      carets[0].getAttribute("aria-hidden"),
      "true",
      pageName + " disclosure caret must be aria-hidden"
    );
  });

  document.elements.forEach((element) => {
    ["aria-labelledby", "aria-describedby"].forEach((attr) => {
      const value = element.getAttribute(attr);
      if (!value) return;
      value.split(/\s+/).forEach((id) => {
        assert.ok(document.getElementById(id), pageName + " missing " + attr + " target " + id);
        assert.ok(document.getElementById(id).textContent.trim(), pageName + " empty " + attr + " target " + id);
      });
    });
    const controls = element.getAttribute("aria-controls");
    if (controls) {
      controls.split(/\s+/).forEach((id) => {
        assert.ok(document.getElementById(id), pageName + " missing aria-controls target " + id);
      });
    }
    const expanded = element.getAttribute("aria-expanded");
    if (expanded !== null) {
      assert.ok(
        expanded === "true" || expanded === "false",
        pageName + " invalid aria-expanded value " + expanded
      );
    }
  });

  const headings = document.elements.filter((element) => /^H[1-6]$/.test(element.tagName));
  assert.strictEqual(headings.filter((heading) => heading.tagName === "H1").length, 1);
  headings.forEach((heading) => {
    assert.ok(heading.textContent.trim(), pageName + " empty heading " + heading.tagName);
  });
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test("static pages declare language, title, viewport, one h1, skip link and unique ids", () => {
  const expectedSkipTargets = { "index.html": "results", "catalogue.html": "audit" };
  Object.keys(expectedSkipTargets).forEach((file) => {
    const html = readPage(file);
    assert.ok(/^<!doctype html>/i.test(html.trim()), file + " missing doctype");
    assert.ok(/<html[^>]*\slang="[^"]+"/i.test(html), file + " missing html lang");
    assert.match(html, /<title>[^<]+<\/title>/i);
    assert.match(html, /<meta[^>]*name="viewport"[^>]*content="[^"]+"/i);
    assert.strictEqual((html.match(/<h1[\s>]/gi) || []).length, 1, file + " should have one h1");

    const target = expectedSkipTargets[file];
    assert.ok(
      new RegExp('<a[^>]*class="skip-link"[^>]*href="#' + target + '"').test(html),
      file + " missing skip link"
    );
    const ids = staticIds(html);
    assert.ok(ids.includes(target), file + " skip target missing");
    const targetTag = (html.match(new RegExp("<[^>]*\\bid=\"" + target + "\"[^>]*>")) || [""])[0];
    assert.ok(
      /\btabindex="-1"/.test(targetTag),
      file + " skip target should be programmatically focusable"
    );
    assert.strictEqual(new Set(ids).size, ids.length, file + " has duplicate ids");

    (html.match(/<img\b[^>]*>/g) || []).forEach((tag) => {
      assert.ok(/\balt="[^"]*"/.test(tag), file + " image missing alt: " + tag);
    });
    (html.match(/<svg\b[^>]*>/g) || []).forEach((tag) => {
      const decorative = /\baria-hidden="true"/.test(tag);
      const informative = /\brole="img"/.test(tag) && /\baria-label="[^"]+"/.test(tag);
      assert.ok(
        decorative || informative,
        file + " svg needs aria-hidden or an accessible role/name: " + tag
      );
    });
  });
});

test("rendered picker has unique ids, named controls, valid references and one h1", () => {
  const app = bootPage({ html: "index.html" });
  assertRenderedAccessibility(app, "index.html");
  const summaries = app.document.elements.filter((element) => element.tagName === "SUMMARY");
  assert.ok(summaries.length >= 5);
  ["version-title", "fan-title", "fame-title", "mood-title"].forEach((id) => {
    const heading = app.document.getElementById(id);
    assert.ok(heading, "missing optional-section heading " + id);
    assert.strictEqual(heading.tagName, "H2");
    assert.ok(accessibleText(heading).trim());
    assert.ok(heading.parent && heading.parent.tagName === "SUMMARY", id + " should be inside summary");
    assert.ok(
      accessibleText(heading.parent).includes(accessibleText(heading).trim()),
      id + " summary should include its heading text"
    );
    const details = heading.closest("details");
    assert.ok(details, id + " should live in a details section");
    assert.strictEqual(details.getAttribute("aria-labelledby"), id);
  });
  const announcer = app.document.getElementById("announcer");
  assert.ok(announcer);
  assert.strictEqual(announcer.getAttribute("aria-live"), "polite");
  assert.strictEqual(app.document.getElementById("game-search").getAttribute("role"), "combobox");
  assert.ok(app.document.getElementById("game-options").getAttribute("aria-label"));
});

test("rendered audit page has unique ids, named controls, valid references and one h1", () => {
  const app = bootPage({ html: "catalogue.html" });
  assertRenderedAccessibility(app, "catalogue.html");
  assert.ok(app.document.getElementById("audit-nav").getAttribute("aria-label"));
  assert.ok(app.document.getElementById("audit-summary").textContent.trim());
});

function relativeLuminance(hex) {
  const channels = hex.match(/[0-9a-f]{2}/gi).map((part) => parseInt(part, 16) / 255)
    .map((value) => value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(first, second) {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test("theme text tokens meet WCAG AA contrast", () => {
  const css = fs.readFileSync(path.join(REPO_ROOT, "css", "style.css"), "utf8");
  const token = (name) => {
    const match = css.match(new RegExp("--" + name + ":\\s*(#[0-9a-fA-F]{6})"));
    assert.ok(match, "missing CSS token --" + name);
    return match[1];
  };
  const faint = token("faint");
  ["win-top", "win-bottom", "night"].forEach((surface) => {
    const ratio = contrastRatio(faint, token(surface));
    assert.ok(
      ratio >= 4.5,
      "--faint on --" + surface + " has contrast " + ratio.toFixed(2) + ":1 (needs 4.5:1)"
    );
  });
});

test("search suggestions paint above the mobile jump bar", () => {
  const css = fs.readFileSync(path.join(REPO_ROOT, "css", "style.css"), "utf8");
  const maxZIndex = (selector) => {
    const pattern = new RegExp("\\" + selector + "\\s*\\{([^}]*)\\}", "g");
    let zIndex = null;
    let match;
    while ((match = pattern.exec(css))) {
      const found = match[1].match(/z-index:\s*(\d+)/);
      if (found) zIndex = Number(found[1]);
    }
    return zIndex;
  };
  const optionsZ = maxZIndex(".options");
  const jumpZ = maxZIndex(".jump");
  assert.ok(optionsZ !== null && jumpZ !== null);
  assert.ok(optionsZ > jumpZ, "search options z-index must beat the fixed jump bar");
});

let failures = 0;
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
  console.error(`Accessibility tests failed: ${failures} of ${tests.length} cases.`);
  process.exit(1);
}
console.log(`Accessibility tests passed: ${tests.length} cases.`);
