#!/usr/bin/env node
/*
 * Loads index.html's DOM stubs and runs the real js/app.js wiring in a Node VM,
 * exercising search, state links, resets and the name toggle without a browser.
 *
 * The stub is deliberately minimal: static markup is flat (no parent nesting
 * between HTML elements), timers are no-ops and matchMedia reports reduced
 * motion. It covers the selectors and interactions app.js uses today.
 *
 * Run with: node scripts/test-app.js
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const REPO_ROOT = path.join(__dirname, "..");
const INDEX_HTML = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");

class Node {
  constructor() {
    this.childNodes = [];
    this.parent = null;
  }
  get children() {
    return this.childNodes.filter((node) => node instanceof Element);
  }
}

class Text extends Node {
  constructor(value) {
    super();
    this.value = String(value);
  }
  get textContent() { return this.value; }
  set textContent(value) { this.value = String(value); }
}

class Element extends Node {
  constructor(tag, ownerDocument) {
    super();
    this.tagName = String(tag).toUpperCase();
    this.ownerDocument = ownerDocument;
    this.attributes = Object.create(null);
    this.dataset = {};
    this.listeners = Object.create(null);
    this.hidden = false;
    this.value = "";
    this.checked = false;
    this._classes = new Set();
    const self = this;
    this.classList = {
      contains(name) { return self._classes.has(name); },
      add(name) { self._classes.add(name); self._syncClassAttribute(); },
      remove(name) { self._classes.delete(name); self._syncClassAttribute(); },
      toggle(name, force) {
        const on = force === undefined ? !self._classes.has(name) : !!force;
        if (on) self._classes.add(name); else self._classes.delete(name);
        self._syncClassAttribute();
        return on;
      }
    };
  }

  _syncClassAttribute() {
    this.attributes.class = Array.from(this._classes).join(" ");
  }

  get className() { return this.attributes.class || ""; }
  set className(value) {
    this.attributes.class = String(value);
    this._classes = new Set(this.className.split(/\s+/).filter(Boolean));
  }

  get id() { return this.attributes.id || ""; }
  set id(value) {
    this.attributes.id = String(value);
    if (this.ownerDocument) this.ownerDocument.register(this);
  }

  get textContent() {
    return this.childNodes.map((child) => child.textContent).join("");
  }
  set textContent(value) {
    (this.childNodes || []).forEach((child) => {
      if (this.ownerDocument) this.ownerDocument.forget(child);
    });
    this.childNodes = [];
    if (value !== "") {
      const child = new Text(value);
      child.parent = this;
      this.childNodes.push(child);
    }
  }

  append(...items) {
    items.forEach((item) => {
      const child = item instanceof Node ? item : new Text(item);
      child.parent = this;
      this.childNodes.push(child);
    });
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === "class") {
      this._classes = new Set(this.className.split(/\s+/).filter(Boolean));
    } else if (name === "hidden") {
      this.hidden = true;
    } else if (name === "checked") {
      this.checked = true;
    } else if (name === "value") {
      this.value = String(value);
    } else if (name === "id" && this.ownerDocument) {
      this.ownerDocument.register(this);
    } else if (name.startsWith("data-")) {
      const key = name.slice(5).replace(/-([a-z])/g, (_m, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }

  removeAttribute(name) {
    delete this.attributes[name];
    if (name === "hidden") this.hidden = false;
  }

  addEventListener(type, fn) {
    (this.listeners[type] = this.listeners[type] || []).push(fn);
  }

  fire(type, props) {
    const event = Object.assign({
      type: type,
      target: this,
      currentTarget: this,
      preventDefault() {}
    }, props || {});
    (this.listeners[type] || []).slice().forEach((fn) => fn(event));
    return event;
  }

  click() { this.fire("click"); }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  scrollIntoView() {}
}

class Document {
  constructor() {
    this.elements = [];
    this.byId = new Map();
    this.activeElement = null;
  }
  createElement(tag) {
    const element = new Element(tag, this);
    this.elements.push(element);
    return element;
  }
  createTextNode(value) { return new Text(value); }
  register(element) {
    if (element.id) this.byId.set(element.id, element);
  }
  forget(node) {
    const removed = new Set();
    (function walk(current) {
      removed.add(current);
      (current.childNodes || []).forEach(walk);
    })(node);
    removed.forEach((element) => {
      if (element.id && this.byId.get(element.id) === element) {
        this.byId.delete(element.id);
      }
    });
    this.elements = this.elements.filter((element) => !removed.has(element));
  }
  querySelector(selector) {
    if (/^#[\w-]+$/.test(selector)) return this.byId.get(selector.slice(1)) || null;
    return this.querySelectorAll(selector)[0] || null;
  }
  querySelectorAll(selector) {
    const parts = selector.trim().split(/\s+/);
    const last = parts[parts.length - 1];
    const matchesLast = (element) => {
      if (last.startsWith("#")) return element.id === last.slice(1);
      if (last.startsWith(".")) return element._classes.has(last.slice(1));
      return element.tagName.toLowerCase() === last.toLowerCase();
    };
    let matches = this.elements.filter(matchesLast);
    if (parts.length > 1) {
      const ancestors = parts.slice(0, -1);
      matches = matches.filter((element) => {
        let parent = element.parent;
        while (parent) {
          if (ancestors.every((part) => {
            if (part.startsWith(".")) return parent._classes && parent._classes.has(part.slice(1));
            if (part.startsWith("#")) return parent.id === part.slice(1);
            return parent.tagName && parent.tagName.toLowerCase() === part.toLowerCase();
          })) return true;
          parent = parent.parent;
        }
        return false;
      });
    }
    return matches;
  }
}

function parseStaticElements(document) {
  const tagPattern = /<([a-zA-Z][\w:-]*)([^>]*)>/g;
  let match;
  while ((match = tagPattern.exec(INDEX_HTML))) {
    const tag = match[1];
    const attrs = match[2] || "";
    const element = document.createElement(tag);
    const attrPattern = /([^\s=/]+)(?:\s*=\s*"([^"]*)")?/g;
    let attr;
    while ((attr = attrPattern.exec(attrs))) {
      element.setAttribute(attr[1], attr[2] !== undefined ? attr[2] : "");
    }
  }
  const dialogueMatch = INDEX_HTML.match(/<p[^>]*id="dialogue"[^>]*>([\s\S]*?)<\/p>/);
  const dialogue = document.byId.get("dialogue");
  if (dialogue && dialogueMatch) {
    dialogue.textContent = dialogueMatch[1].replace(/<[^>]*>/g, "").trim();
  }
}

function makeStorage(initial) {
  const store = new Map(Object.entries(initial || {}));
  return {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); },
    removeItem(key) { store.delete(key); }
  };
}

function boot(options) {
  const settings = options || {};
  const document = new Document();
  parseStaticElements(document);

  const location = {
    hash: settings.hash || "",
    pathname: "/",
    search: ""
  };
  Object.defineProperty(location, "href", {
    get() { return "http://localhost" + location.pathname + location.search + location.hash; }
  });
  const history = {
    replaceState(_state, _title, url) {
      if (typeof url !== "string") return;
      if (url.startsWith("#")) {
        location.hash = url;
        return;
      }
      location.hash = "";
      const queryAt = url.indexOf("?");
      location.pathname = queryAt === -1 ? url || "/" : url.slice(0, queryAt) || "/";
      location.search = queryAt === -1 ? "" : url.slice(queryAt);
    }
  };
  const storage = makeStorage(settings.storage);
  const windowListeners = Object.create(null);

  const sandbox = {
    console: console,
    URLSearchParams: URLSearchParams,
    Node: Node,
    document: document,
    location: location,
    history: history,
    localStorage: storage,
    navigator: {},
    matchMedia() { return { matches: true }; },
    setTimeout() { return 0; },
    clearTimeout() {},
    isSecureContext: false,
    prompt() {}
  };
  sandbox.addEventListener = function (type, fn) {
    (windowListeners[type] = windowListeners[type] || []).push(fn);
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);

  const scriptSources = [];
  const scriptPattern = /<script\s+src="([^"]+)"/g;
  let scriptMatch;
  while ((scriptMatch = scriptPattern.exec(INDEX_HTML))) {
    scriptSources.push(scriptMatch[1]);
  }
  scriptSources.forEach((src) => {
    const source = fs.readFileSync(path.join(REPO_ROOT, src), "utf8");
    vm.runInContext(source, context, { filename: src });
  });

  return {
    document: document,
    window: sandbox,
    location: location,
    storage: storage,
    scriptSources: scriptSources,
    fireWindow(type, props) {
      const event = Object.assign({ type: type, preventDefault() {} }, props || {});
      (windowListeners[type] || []).slice().forEach((fn) => fn(event));
    }
  };
}

function descendants(root, predicate) {
  const found = [];
  (function walk(node) {
    if (predicate(node)) found.push(node);
    (node.childNodes || []).forEach(walk);
  })(root);
  return found;
}

function inputsWithType(root, type) {
  return descendants(root, (node) => node.tagName === "INPUT" && node.attributes.type === type);
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test("initial load renders controls, quick picks and default recommendations", () => {
  const app = boot();
  const { document } = app;
  assert.deepStrictEqual(app.scriptSources, [
    "js/games.js",
    "js/recommend.js",
    "js/search.js",
    "js/state.js",
    "js/app.js"
  ]);
  assert.strictEqual(document.querySelector("#version").textContent, app.window.RPG_DATA.version);
  assert.strictEqual(document.querySelector("#updated").textContent, app.window.RPG_DATA.updated);
  assert.strictEqual(document.querySelector("#played-list").children.length, 0);
  assert.strictEqual(document.querySelector("#quick-add").children.length, 8);
  assert.strictEqual(document.querySelector("#machines").children.length, app.window.RPG_DATA.platforms.length);
  assert.strictEqual(document.querySelector("#lengths").children.length, 5);
  assert.strictEqual(document.querySelector("#moods").children.length, 3);
  assert.strictEqual(document.querySelector("#game-options").hidden, true);
  assert.ok(document.querySelector("#picks").children.length > 0);
  assert.ok(document.querySelector("#results-summary").textContent.includes("Well-loved starting points"));
  assert.strictEqual(app.location.hash, "");
  assert.strictEqual(app.storage.getItem("which-rpg-state"), null);
});

test("a shared link fills the form, played list and results", () => {
  const app = boot({
    hash: "#p=bg3.l,dos2.l&m=pc,ps5&t=long&v=sci-fi&w=70&f=1"
  });
  const { document } = app;
  const rows = document.querySelector("#played-list").children;
  assert.strictEqual(rows.length, 2);
  assert.ok(rows[0].textContent.includes("Baldur's Gate 3"));
  assert.ok(rows[1].textContent.includes("Divinity: Original Sin 2"));

  const machineInputs = inputsWithType(document.querySelector("#machines"), "checkbox");
  assert.deepStrictEqual(
    machineInputs.filter((input) => input.checked).map((input) => input.value),
    ["pc", "ps5"]
  );
  const lengthInputs = inputsWithType(document.querySelector("#lengths"), "radio");
  assert.deepStrictEqual(
    lengthInputs.filter((input) => input.checked).map((input) => input.value),
    ["long"]
  );
  const moodInputs = inputsWithType(document.querySelector("#moods"), "checkbox");
  assert.deepStrictEqual(
    moodInputs.filter((input) => input.checked).map((input) => input.value),
    ["sci-fi"]
  );
  assert.strictEqual(String(document.querySelector("#fame-range").value), "70");
  assert.strictEqual(document.querySelector("#fan-toggle").checked, true);
  assert.strictEqual(document.querySelector("#machine-filter").hidden, false);
  assert.strictEqual(document.querySelector("#different-section").hidden, false);
  assert.ok(document.querySelector("#results-summary").textContent.includes("Matched against 2 games"));
});

test("search adds games with Enter and click, updating the hash and saved state", () => {
  const app = boot();
  const { document, location, storage } = app;
  const searchBox = document.querySelector("#game-search");
  const listbox = document.querySelector("#game-options");

  searchBox.value = "bg3";
  searchBox.fire("input");
  assert.strictEqual(listbox.hidden, false);
  assert.ok(listbox.children.length > 0);
  assert.ok(listbox.children[0].textContent.includes("Baldur's Gate 3"));

  searchBox.fire("keydown", { key: "Enter" });
  assert.strictEqual(document.querySelector("#played-list").children.length, 1);
  assert.strictEqual(location.hash, "#p=bg3.l");
  assert.strictEqual(storage.getItem("which-rpg-state"), "p=bg3.l");
  assert.strictEqual(searchBox.value, "");
  assert.strictEqual(listbox.hidden, true);

  searchBox.value = "skyrim";
  searchBox.fire("input");
  assert.ok(listbox.children.length > 0);
  assert.ok(listbox.children[0].textContent.includes("The Elder Scrolls V: Skyrim"));
  listbox.children[0].click();
  assert.strictEqual(document.querySelector("#played-list").children.length, 2);
  assert.strictEqual(location.hash, "#p=bg3.l,skyrim.l");
  assert.strictEqual(storage.getItem("which-rpg-state"), "p=bg3.l,skyrim.l");
});

test("saved state restores on load and Start over clears everything", () => {
  const app = boot({ storage: { "which-rpg-state": "p=bg3.l&m=pc" } });
  const { document, location, storage } = app;
  assert.strictEqual(document.querySelector("#played-list").children.length, 1);
  assert.strictEqual(location.hash, "#p=bg3.l&m=pc");
  const machineInputs = inputsWithType(document.querySelector("#machines"), "checkbox");
  assert.deepStrictEqual(
    machineInputs.filter((input) => input.checked).map((input) => input.value),
    ["pc"]
  );

  document.querySelector("#reset").click();
  assert.strictEqual(document.querySelector("#played-list").children.length, 0);
  assert.strictEqual(location.hash, "");
  assert.strictEqual(storage.getItem("which-rpg-state"), null);
  const resetMachineInputs = inputsWithType(document.querySelector("#machines"), "checkbox");
  assert.deepStrictEqual(
    resetMachineInputs.filter((input) => input.checked).map((input) => input.value),
    []
  );
  assert.ok(document.querySelector("#results-summary").textContent.includes("Well-loved starting points"));
});

test("hashchange reloads state from the new link and clears stale UI", () => {
  const app = boot({ hash: "#p=bg3.l" });
  const { document, location, fireWindow } = app;
  const searchBox = document.querySelector("#game-search");
  const listbox = document.querySelector("#game-options");
  searchBox.value = "skyrim";
  searchBox.fire("input");
  assert.strictEqual(listbox.hidden, false);

  location.hash = "#p=skyrim.f&m=switch&n=1";
  fireWindow("hashchange");
  const rows = document.querySelector("#played-list").children;
  assert.strictEqual(rows.length, 1);
  assert.ok(rows[0].textContent.includes("The Elder Scrolls V: Skyrim"));
  assert.ok(!rows[0].textContent.includes("Baldur's Gate 3"));
  assert.strictEqual(searchBox.value, "");
  assert.strictEqual(listbox.hidden, true);
  const feelInputs = inputsWithType(rows[0], "radio");
  assert.deepStrictEqual(
    feelInputs.filter((input) => input.checked).map((input) => input.value),
    ["fine"]
  );
  const machineInputs = inputsWithType(document.querySelector("#machines"), "checkbox");
  assert.deepStrictEqual(
    machineInputs.filter((input) => input.checked).map((input) => input.value),
    ["switch"]
  );
  assert.strictEqual(document.querySelector("#native-only").checked, true);
  assert.ok(document.querySelector("#results-summary").textContent.includes("Matched against 1 game"));
});

test("search Enter adds the active arrow-key result and Escape closes options", () => {
  const app = boot();
  const { document, location } = app;
  const searchBox = document.querySelector("#game-search");
  const listbox = document.querySelector("#game-options");

  searchBox.value = "pillars";
  searchBox.fire("input");
  assert.strictEqual(listbox.children.length, 2);
  assert.ok(listbox.children[0].textContent.includes("Pillars of Eternity"));
  assert.ok(listbox.children[1].textContent.includes("Pillars of Eternity II: Deadfire"));
  searchBox.fire("keydown", { key: "ArrowDown" });
  assert.strictEqual(listbox.children[0].classList.contains("is-active"), false);
  assert.strictEqual(listbox.children[1].classList.contains("is-active"), true);
  searchBox.fire("keydown", { key: "Enter" });

  const rows = document.querySelector("#played-list").children;
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(visiblePlayedTitle(document, 0), "Pillars of Eternity II: Deadfire");
  assert.ok(location.hash.startsWith("#p=deadfire."));

  searchBox.value = "pillars";
  searchBox.fire("input");
  assert.strictEqual(listbox.hidden, false);
  searchBox.fire("keydown", { key: "Escape" });
  assert.strictEqual(listbox.hidden, true);
  assert.strictEqual(searchBox.value, "pillars");
});

function visiblePlayedTitle(document, index) {
  const row = document.querySelector("#played-list").children[index];
  return row.children[0].childNodes[0].textContent;
}

test("the regional name toggle repaints names, remembers the choice and restores it", () => {
  const app = boot({ hash: "#p=ff-mystic-quest.l" });
  const { document, storage } = app;
  assert.strictEqual(document.querySelector("#played-list").children.length, 1);
  assert.strictEqual(visiblePlayedTitle(document, 0), "Mystic Quest Legend");
  const markBefore = document.querySelector("#played-list").children[0].children[0].children[0];
  assert.ok(markBefore && markBefore.classList.contains("region-mark"));
  assert.strictEqual(
    markBefore.attributes.title,
    "Also known as Final Fantasy Mystic Quest in North America"
  );

  const nameButtons = document.querySelectorAll(".name-opt");
  const naButton = nameButtons.find((button) => button.dataset.name === "na");
  const euButton = nameButtons.find((button) => button.dataset.name === "eu");
  assert.ok(naButton && euButton);
  naButton.click();
  assert.strictEqual(visiblePlayedTitle(document, 0), "Final Fantasy Mystic Quest");
  const markAfter = document.querySelector("#played-list").children[0].children[0].children[0];
  assert.strictEqual(
    markAfter.attributes.title,
    "Also known as Mystic Quest Legend in Europe"
  );
  assert.strictEqual(naButton.attributes["aria-pressed"], "true");
  assert.strictEqual(euButton.attributes["aria-pressed"], "false");
  assert.strictEqual(storage.getItem("which-rpg-names"), "na");

  const restored = boot({
    hash: "#p=ff-mystic-quest.l",
    storage: { "which-rpg-names": "na" }
  });
  const restoredButtons = restored.document.querySelectorAll(".name-opt");
  assert.strictEqual(
    restoredButtons.find((button) => button.dataset.name === "na").attributes["aria-pressed"],
    "true"
  );
  assert.strictEqual(
    restoredButtons.find((button) => button.dataset.name === "eu").attributes["aria-pressed"],
    "false"
  );
  assert.strictEqual(
    visiblePlayedTitle(restored.document, 0),
    "Final Fantasy Mystic Quest"
  );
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
  console.error(`App tests failed: ${failures} of ${tests.length} cases.`);
  process.exit(1);
}
console.log(`App tests passed: ${tests.length} cases.`);
