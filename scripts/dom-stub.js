/*
 * A deliberately minimal DOM/VM stub shared by the page-level test scripts.
 * Static markup is parsed into a simple element tree; timers are no-ops and
 * matchMedia reports reduced motion. It covers the selectors and interactions
 * app.js and catalogue.js use today.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const REPO_ROOT = path.join(__dirname, "..");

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

function matchesSimpleSelector(element, selector) {
  if (selector.startsWith("#")) return element.id === selector.slice(1);
  if (selector.startsWith(".")) return element.classList.contains(selector.slice(1));
  return element.tagName.toLowerCase() === selector.toLowerCase();
}

function isDescendantOf(node, ancestor) {
  let parent = node.parent;
  while (parent) {
    if (parent === ancestor) return true;
    parent = parent.parent;
  }
  return false;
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
    this.open = false;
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

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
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

  closest(selector) {
    let node = this;
    while (node && node instanceof Element) {
      if (matchesSimpleSelector(node, selector)) return node;
      node = node.parent;
    }
    return null;
  }

  querySelector(selector) {
    const document = this.ownerDocument;
    return document.querySelectorAll(selector)
      .find((element) => isDescendantOf(element, this)) || null;
  }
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
  getElementById(id) {
    return this.byId.get(id) || null;
  }
  querySelector(selector) {
    if (/^#[\w-]+$/.test(selector)) return this.byId.get(selector.slice(1)) || null;
    return this.querySelectorAll(selector)[0] || null;
  }
  querySelectorAll(selector) {
    const parts = selector.trim().split(/\s+/);
    const last = parts[parts.length - 1];
    let matches = this.elements.filter((element) => matchesSimpleSelector(element, last));
    if (parts.length > 1) {
      const ancestors = parts.slice(0, -1);
      matches = matches.filter((element) => {
        let parent = element.parent;
        for (let i = ancestors.length - 1; i >= 0; i -= 1) {
          while (parent && !matchesSimpleSelector(parent, ancestors[i])) parent = parent.parent;
          if (!parent) return false;
          parent = parent.parent;
        }
        return true;
      });
    }
    return matches;
  }
}

const VOID_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "param", "source", "track", "wbr"
]);

function parseStaticElements(document, html) {
  const source = html
    .replace(/<!doctype[^>]*>/i, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const tokenPattern = /<\/?([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
  const attrPattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  const stack = [];
  let match;
  while ((match = tokenPattern.exec(source))) {
    if (match[3] !== undefined) {
      if (stack.length) stack[stack.length - 1].append(new Text(match[3]));
      continue;
    }
    const tag = match[1];
    const attrs = match[2] || "";
    if (match[0].startsWith("</")) {
      for (let index = stack.length - 1; index >= 0; index -= 1) {
        if (stack[index].tagName.toLowerCase() === tag.toLowerCase()) {
          stack.length = index;
          break;
        }
      }
      continue;
    }
    const element = document.createElement(tag);
    let attr;
    while ((attr = attrPattern.exec(attrs))) {
      const value = attr[2] !== undefined ? attr[2]
        : attr[3] !== undefined ? attr[3]
          : attr[4] !== undefined ? attr[4] : "";
      element.setAttribute(attr[1], value);
    }
    if (stack.length) stack[stack.length - 1].append(element);
    const selfClosing = /\/\s*$/.test(attrs) || VOID_TAGS.has(tag.toLowerCase());
    if (!selfClosing) stack.push(element);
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

function bootPage(options) {
  const settings = options || {};
  const htmlFile = settings.html || "index.html";
  const html = fs.readFileSync(path.join(REPO_ROOT, htmlFile), "utf8");
  const document = new Document();
  parseStaticElements(document, html);

  const location = {
    hash: settings.hash || "",
    pathname: "/" + htmlFile,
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
  while ((scriptMatch = scriptPattern.exec(html))) {
    scriptSources.push(scriptMatch[1]);
  }
  scriptSources.forEach((src) => {
    if (settings.data !== undefined && /(^|\/)games\.js$/.test(src)) {
      sandbox.window.RPG_DATA = settings.data;
      return;
    }
    const source = fs.readFileSync(path.join(REPO_ROOT, src), "utf8");
    vm.runInContext(source, context, { filename: src });
  });

  return {
    html: html,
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

module.exports = {
  bootPage: bootPage,
  descendants: descendants,
  inputsWithType: inputsWithType
};
