#!/usr/bin/env node
/*
 * Exercises the played-game search index and ranking in js/search.js with
 * synthetic games plus smoke tests against the real catalogue.
 *
 * Run with: node scripts/test-search.js
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const search = require(path.join(__dirname, "..", "js", "search.js"));

global.window = {};
require(path.join(__dirname, "..", "js", "games.js"));
const CATALOGUE = global.window.RPG_DATA;

function game(id, overrides) {
  return Object.assign({ id, title: id }, overrides);
}

function ids(index, query, taken) {
  return search.findGames(index, query, taken).map((result) => result.id);
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test("normalise ignores case, accents, apostrophes and punctuation and collapses spaces", () => {
  assert.strictEqual(search.normalise("  Pokémon  Legends: Arceus! "), "pokemon legends arceus");
  assert.strictEqual(search.normalise("Rent-A-Hero No.1"), "rent a hero no 1");
  assert.strictEqual(search.normalise("Yu-Gi-Oh!"), "yu gi oh");
  assert.strictEqual(search.normalise("Baldur's Gate 3"), "baldurs gate 3");
  assert.strictEqual(search.normalise("Lucifer\u2019s Call"), "lucifers call");
  assert.strictEqual(search.normalise("Lucifer\u2018s Call"), "lucifers call");
  assert.strictEqual(search.normalise("Lucifer\u02bcs Call"), "lucifers call");
  assert.strictEqual(search.normalise("   "), "");
});

test("buildIndex includes title, regional names and aliases, deduplicating them", () => {
  const index = search.buildIndex([
    game("mystic", {
      title: "Final Fantasy Mystic Quest",
      na: "Final Fantasy Mystic Quest",
      eu: "Mystic Quest Legend",
      aka: ["ffmq", "FFMQ!"]
    })
  ]);
  assert.deepStrictEqual(index[0].hay, [
    { text: "final fantasy mystic quest", alias: false },
    { text: "mystic quest legend", alias: false },
    { text: "ffmq", alias: true }
  ]);
});

test("regional display names rank as titles, above aliases", () => {
  const index = search.buildIndex([
    game("exact-title", { title: "Alpha" }),
    game("region-name", { title: "Zebra Game", eu: "Alpha" }),
    game("alias-game", { title: "Aardvark Game", aka: ["Alpha"] })
  ]);
  assert.deepStrictEqual(ids(index, "alpha"), [
    "exact-title",
    "region-name",
    "alias-game"
  ]);
});

test("names that collide with Object.prototype keys still index", () => {
  const index = search.buildIndex([game("c", { title: "Constructor", aka: ["toString"] })]);
  assert.deepStrictEqual(index[0].hay, [
    { text: "constructor", alias: false },
    { text: "tostring", alias: true }
  ]);
  assert.deepStrictEqual(ids(index, "constructor"), ["c"]);
  assert.deepStrictEqual(ids(index, "toString"), ["c"]);
});

test("browser global exposes the API and index.html loads it before app.js", () => {
  const repoRoot = path.join(__dirname, "..");
  const source = fs.readFileSync(path.join(repoRoot, "js", "search.js"), "utf8");
  const context = {};
  vm.runInNewContext(source, context);
  assert.ok(context.RPGSearch);
  assert.deepStrictEqual(Object.keys(context.RPGSearch).sort(), [
    "buildIndex",
    "findGames",
    "normalise"
  ]);

  const html = fs.readFileSync(path.join(repoRoot, "index.html"), "utf8");
  const searchTag = html.indexOf('src="js/search.js"');
  const appTag = html.indexOf('src="js/app.js"');
  assert.ok(searchTag !== -1 && appTag !== -1 && searchTag < appTag);

  const appSource = fs.readFileSync(path.join(repoRoot, "js", "app.js"), "utf8");
  assert.ok(appSource.includes("window.RPGSearch"));
});

test("exact title matches outrank exact aliases, prefixes, word starts and substrings", () => {
  const index = search.buildIndex([
    game("exact-title", { title: "Alpha" }),
    game("exact-alias", { title: "B Game", aka: ["alpha"] }),
    game("prefix-title", { title: "Alpha Quest" }),
    game("prefix-alias", { title: "C Game", aka: ["alpha quest"] }),
    game("word-title", { title: "The Alpha" }),
    game("word-alias", { title: "D Game", aka: ["the alpha"] }),
    game("substring-title", { title: "XalphaY" }),
    game("substring-alias", { title: "E Game", aka: ["xalphay"] })
  ]);
  assert.deepStrictEqual(ids(index, "alpha"), [
    "exact-title",
    "exact-alias",
    "prefix-title",
    "prefix-alias",
    "word-title",
    "word-alias",
    "substring-title",
    "substring-alias"
  ]);
});

test("multi-word queries also match when the words are out of order", () => {
  const index = search.buildIndex([
    game("direct", { title: "Final Fantasy VII" }),
    game("reordered", { title: "Final VII Fantasy" }),
    game("alias", { title: "X Game", aka: ["fantasy final"] })
  ]);
  assert.deepStrictEqual(ids(index, "final fantasy"), ["direct", "reordered", "alias"]);
});

test("results are capped at ten games", () => {
  const games = [];
  for (let i = 1; i <= 12; i += 1) {
    const suffix = String(i).padStart(2, "0");
    games.push(game("g" + suffix, { title: "Alpha " + suffix }));
  }
  const result = ids(search.buildIndex(games), "alpha");
  assert.strictEqual(result.length, 10);
  assert.deepStrictEqual(result, [
    "g01", "g02", "g03", "g04", "g05",
    "g06", "g07", "g08", "g09", "g10"
  ]);
});

test("taken ids are excluded whether passed as a Set or an array", () => {
  const index = search.buildIndex([
    game("a", { title: "Alpha" }),
    game("b", { title: "Alpha Too" })
  ]);
  assert.deepStrictEqual(ids(index, "alpha", new Set(["a"])), ["b"]);
  assert.deepStrictEqual(ids(index, "alpha", ["a"]), ["b"]);
  assert.deepStrictEqual(ids(index, "alpha", new Set()), ["a", "b"]);
});

test("empty or punctuation-only queries return no results", () => {
  const index = search.buildIndex([game("a", { title: "Alpha" })]);
  assert.deepStrictEqual(ids(index, ""), []);
  assert.deepStrictEqual(ids(index, " !!! "), []);
});

test("regional display names and punctuation variants are searchable", () => {
  const index = search.buildIndex([
    game("smt3", {
      title: "Shin Megami Tensei III: Nocturne",
      eu: "Shin Megami Tensei: Lucifer's Call"
    }),
    game("dq8", {
      title: "Dragon Quest VIII: Journey of the Cursed King",
      eu: "Dragon Quest: The Journey of the Cursed King"
    }),
    game("na-only", {
      title: "Illusion of Time",
      na: "Illusion of Gaia"
    }),
    game("pokemon", { title: "Pokémon Emerald" }),
    game("ygo", { title: "Yu-Gi-Oh! The Falsebound Kingdom", aka: ["yu-gi-oh"] })
  ]);
  assert.deepStrictEqual(ids(index, "lucifers call"), ["smt3"]);
  assert.deepStrictEqual(ids(index, "lucifer's call"), ["smt3"]);
  assert.deepStrictEqual(ids(index, "dragon quest the journey of the cursed king"), ["dq8"]);
  assert.deepStrictEqual(ids(index, "illusion of gaia"), ["na-only"]);
  assert.deepStrictEqual(ids(index, "pokemon"), ["pokemon"]);
  assert.deepStrictEqual(ids(index, "yu gi oh"), ["ygo"]);
});

test("ambiguous aliases return every matching game", () => {
  const index = search.buildIndex([
    game("pillars", { title: "Pillars of Eternity", aka: ["poe"] }),
    game("exile", { title: "Path of Exile", aka: ["poe"] })
  ]);
  assert.deepStrictEqual(ids(index, "poe"), ["exile", "pillars"]);
});

test("real catalogue: common aliases and regional names resolve", () => {
  const index = search.buildIndex(CATALOGUE.games);
  assert.ok(ids(index, "bg3").includes("bg3"));
  assert.ok(ids(index, "baldurs gate 3").includes("bg3"));
  assert.ok(ids(index, "poe").includes("pillars"));
  assert.ok(ids(index, "poe").includes("path-of-exile"));
  assert.ok(ids(index, "ff7").includes("ff7"));
  assert.ok(ids(index, "ff7").includes("ff7r"));
  assert.ok(ids(index, "ff7").includes("ff7rb"));
  assert.ok(ids(index, "mystic quest").includes("ff-mystic-quest"));
  assert.ok(ids(index, "mystic quest").includes("final-fantasy-adventure"));
  assert.ok(ids(index, "mystic quest legend").includes("ff-mystic-quest"));
  assert.ok(ids(index, "lucifers call").includes("smt3"));
  assert.ok(ids(index, "lufia").includes("lufia-2"));
  assert.ok(ids(index, "story of thor 2").includes("legend-of-oasis"));
  assert.ok(ids(index, "mystaria").includes("blazing-heroes"));
  assert.ok(ids(index, "yu gi oh").includes("falsebound"));
  assert.ok(ids(index, "rent a hero no 1").includes("rent-a-hero-no-1"));
});

test("real catalogue: every regional display name finds its game", () => {
  const index = search.buildIndex(CATALOGUE.games);
  let checked = 0;
  CATALOGUE.games.forEach((entry) => {
    [entry.na, entry.eu].filter(Boolean).forEach((name) => {
      checked += 1;
      assert.ok(
        ids(index, name).includes(entry.id),
        `expected "${name}" to find ${entry.id}`
      );
    });
  });
  assert.ok(checked > 0);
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
  console.error(`Search tests failed: ${failures} of ${tests.length} cases.`);
  process.exit(1);
}
console.log(`Search tests passed: ${tests.length} cases.`);
