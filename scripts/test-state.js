#!/usr/bin/env node
/*
 * Exercises the shared-link state codec in js/state.js with synthetic contexts
 * plus the documented example against the real catalogue.
 *
 * Run with: node scripts/test-state.js
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const State = require(path.join(__dirname, "..", "js", "state.js"));
const Engine = require(path.join(__dirname, "..", "js", "recommend.js"));

global.window = {};
require(path.join(__dirname, "..", "js", "games.js"));
const CATALOGUE = global.window.RPG_DATA;

function makeContext(overrides) {
  const byId = {};
  ["a", "b", "c", "d", "e", "f"].forEach((id) => { byId[id] = { id: id }; });
  return Object.assign({
    byId: byId,
    machines: ["pc", "ps5", "switch", "snes"],
    moods: ["story", "sci-fi", "cozy"],
    lengths: ["short", "medium", "long", "epic", "any"]
  }, overrides || {});
}

function decode(encoded, context) {
  const state = State.create();
  State.apply(state, encoded, context || makeContext());
  return state;
}

function realContext() {
  const index = Engine.buildIndex(CATALOGUE);
  const orderedPlatforms = CATALOGUE.platforms.slice().sort((a, b) => {
    if (a.key === "pc") return -1;
    if (b.key === "pc") return 1;
    return b.era - a.era;
  });
  return {
    byId: index.byId,
    machines: orderedPlatforms.map((platform) => platform.key),
    moods: Object.keys(CATALOGUE.tags).filter((key) => CATALOGUE.tags[key] && CATALOGUE.tags[key].mood),
    lengths: ["short", "medium", "long", "epic", "any"]
  };
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test("create returns fresh default state", () => {
  const defaults = {
    played: [],
    skipped: [],
    machines: [],
    native: false,
    home: false,
    different: false,
    preferOriginal: false,
    fan: false,
    length: "any",
    moods: [],
    fame: 50
  };
  const a = State.create();
  const b = State.create();
  assert.deepStrictEqual(a, defaults);
  a.played.push({ id: "a", feel: "loved" });
  assert.strictEqual(b.played.length, 0);
});

test("empty state encodes to an empty string and hasState is false", () => {
  const state = State.create();
  assert.strictEqual(State.encode(state), "");
  assert.strictEqual(State.hasState(state), false);
});

test("reset restores the defaults in place", () => {
  const context = makeContext();
  const state = decode("p=a.l&s=b&m=pc&n=1&h=1&d=1&o=1&f=1&t=long&v=cozy&w=80", context);
  assert.strictEqual(State.hasState(state), true);
  state.extra = "stale";
  State.reset(state);
  assert.ok(!("extra" in state));
  assert.deepStrictEqual(state, State.create());
  assert.strictEqual(State.hasState(state), false);
});

test("documented README example parses and re-encodes unchanged", () => {
  const encoded = "p=bg3.l,dos2.l,skyrim.d&m=pc,ps5&t=long&v=sci-fi";
  const state = decode(encoded, realContext());
  assert.deepStrictEqual(state.played, [
    { id: "bg3", feel: "loved" },
    { id: "dos2", feel: "loved" },
    { id: "skyrim", feel: "disliked" }
  ]);
  assert.deepStrictEqual(state.machines, ["pc", "ps5"]);
  assert.strictEqual(state.length, "long");
  assert.deepStrictEqual(state.moods, ["sci-fi"]);
  assert.strictEqual(State.encode(state), encoded);
  assert.strictEqual(State.hasState(state), true);
});

test("all fields round-trip in readable order without URL-encoding commas", () => {
  const context = makeContext();
  const state = State.create();
  state.played = [
    { id: "a", feel: "loved" },
    { id: "b", feel: "fine" },
    { id: "c", feel: "bad" },
    { id: "d", feel: "disliked" }
  ];
  state.skipped = ["e", "f"];
  state.machines = ["pc", "snes"];
  state.native = true;
  state.home = true;
  state.different = true;
  state.preferOriginal = true;
  state.fan = true;
  state.length = "epic";
  state.moods = ["story", "cozy"];
  state.fame = 80;

  const encoded = State.encode(state);
  assert.strictEqual(
    encoded,
    "p=a.l,b.f,c.b,d.d&s=e,f&m=pc,snes&n=1&h=1&d=1&o=1&f=1&t=epic&v=story,cozy&w=80"
  );
  assert.ok(!encoded.includes("%2C"));
  assert.deepStrictEqual(decode(encoded, context), state);
});

test("parsing filters unknown values, duplicates and played ids from skipped", () => {
  const state = decode(
    "p=a.l,a.f,missing.l,b.x,c&s=missing,a,b,d,d&m=switch,nope,pc&n=1&h=0&d=1&o=0&f=1&t=weird&v=cozy,unknown,sci-fi&w=101"
  );
  assert.deepStrictEqual(state.played, [
    { id: "a", feel: "loved" },
    { id: "b", feel: "loved" },
    { id: "c", feel: "loved" }
  ]);
  assert.deepStrictEqual(state.skipped, ["d"]);
  assert.deepStrictEqual(state.machines, ["pc", "switch"]);
  assert.strictEqual(state.native, true);
  assert.strictEqual(state.home, false);
  assert.strictEqual(state.different, true);
  assert.strictEqual(state.preferOriginal, false);
  assert.strictEqual(state.fan, true);
  assert.strictEqual(state.length, "any");
  assert.deepStrictEqual(state.moods, ["cozy", "sci-fi"]);
  assert.strictEqual(state.fame, 50);
});

test("prototype keys and non-1 flags are ignored", () => {
  const state = decode(
    "p=constructor.l,toString.f,__proto__.d&s=constructor,toString&n=0&h=0&d=2&o=0&f=true"
  );
  assert.deepStrictEqual(state.played, []);
  assert.deepStrictEqual(state.skipped, []);
  assert.strictEqual(state.native, false);
  assert.strictEqual(state.home, false);
  assert.strictEqual(state.different, false);
  assert.strictEqual(state.preferOriginal, false);
  assert.strictEqual(state.fan, false);
  assert.strictEqual(State.hasState(state), false);

  const feelState = decode("p=a.constructor,b.toString,c.__proto__,d");
  assert.deepStrictEqual(feelState.played, [
    { id: "a", feel: "loved" },
    { id: "b", feel: "loved" },
    { id: "c", feel: "loved" },
    { id: "d", feel: "loved" }
  ]);
  assert.strictEqual(State.encode(feelState), "p=a.l,b.l,c.l,d.l");
});

test("machines decode into display order regardless of URL order", () => {
  const state = decode("m=snes,switch,pc");
  assert.deepStrictEqual(state.machines, ["pc", "switch", "snes"]);
});

test("duplicate moods in a link are deduplicated", () => {
  const state = decode("v=cozy,cozy,sci-fi,cozy");
  assert.deepStrictEqual(state.moods, ["cozy", "sci-fi"]);
});

test("fame accepts 0-100 finite numbers and ignores everything else", () => {
  assert.strictEqual(decode("w=0").fame, 0);
  assert.ok(State.hasState(decode("w=0")));
  assert.strictEqual(State.encode(decode("w=0")), "w=0");
  assert.strictEqual(decode("w=100").fame, 100);
  assert.strictEqual(decode("w=73.5").fame, 73.5);
  assert.strictEqual(decode("w=-1").fame, 50);
  assert.strictEqual(decode("w=101").fame, 50);
  assert.strictEqual(decode("w=NaN").fame, 50);
  assert.strictEqual(decode("w=").fame, 50);
});

test("length accepts only known keys", () => {
  const allowed = ["short", "medium", "long", "epic", "any"];
  allowed.forEach((key) => {
    assert.strictEqual(decode("t=" + key).length, key);
  });
  assert.strictEqual(decode("t=weird").length, "any");
});

test("apply leaves defaults alone for an empty string", () => {
  const state = decode("");
  assert.deepStrictEqual(state, State.create());
});

test("hasState responds to each non-default field", () => {
  const changes = [
    { played: [{ id: "a", feel: "loved" }] },
    { skipped: ["a"] },
    { machines: ["pc"] },
    { native: true },
    { home: true },
    { different: true },
    { preferOriginal: true },
    { fan: true },
    { length: "long" },
    { moods: ["story"] },
    { fame: 49 }
  ];
  changes.forEach((change) => {
    assert.ok(State.hasState(Object.assign(State.create(), change)));
  });
  assert.ok(!State.hasState(Object.assign(State.create(), { length: "any", fame: 50 })));
});

test("browser global exposes the API and index.html loads it before app.js", () => {
  const repoRoot = path.join(__dirname, "..");
  const source = fs.readFileSync(path.join(repoRoot, "js", "state.js"), "utf8");
  const context = {};
  vm.runInNewContext(source, context);
  assert.ok(context.RPGState);
  assert.deepStrictEqual(Object.keys(context.RPGState).sort(), [
    "apply",
    "create",
    "encode",
    "hasState",
    "reset"
  ]);

  const html = fs.readFileSync(path.join(repoRoot, "index.html"), "utf8");
  const stateTag = html.indexOf('src="js/state.js"');
  const appTag = html.indexOf('src="js/app.js"');
  assert.ok(stateTag !== -1 && appTag !== -1 && stateTag < appTag);

  const appSource = fs.readFileSync(path.join(repoRoot, "js", "app.js"), "utf8");
  assert.ok(appSource.includes("window.RPGState"));
  assert.ok(appSource.includes("State.apply(state, encoded, STATE_CONTEXT)"));
  assert.ok(appSource.includes("State.reset(state)"));
  assert.ok(appSource.includes("return State.hasState(state)"));
  assert.ok(appSource.includes("return State.encode(state)"));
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
  console.error(`State tests failed: ${failures} of ${tests.length} cases.`);
  process.exit(1);
}
console.log(`State tests passed: ${tests.length} cases.`);
