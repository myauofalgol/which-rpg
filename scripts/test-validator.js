#!/usr/bin/env node
/*
 * Exercises scripts/validate-catalogue.js against small synthetic catalogues so
 * the rules added or changed here are checked on their failure paths as well as
 * the passing path.
 *
 * Run with: node scripts/test-validator.js
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const util = require("util");
const { spawnSync } = require("child_process");

const validatorSource = fs.readFileSync(path.join(__dirname, "validate-catalogue.js"), "utf8");
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "which-rpg-validator-"));
const tempScripts = path.join(tempRoot, "scripts");
const tempJs = path.join(tempRoot, "js");
fs.mkdirSync(tempScripts);
fs.mkdirSync(tempJs);
const tempValidator = path.join(tempScripts, "validate-catalogue.js");
const tempGames = path.join(tempJs, "games.js");
fs.writeFileSync(tempValidator, validatorSource);

function makeData() {
  return {
    updated: "December 2026",
    version: "1.0.0",
    platforms: [
      { key: "pc", label: "PC", short: "PC", coverage: "living", era: 1980 },
      { key: "steamdeck", label: "Steam Deck", short: "Steam Deck", coverage: "partial", era: 2022 },
      { key: "switch", label: "Nintendo Switch", short: "Switch", coverage: "living", era: 2017 }
    ],
    tags: {
      "turn-based": { label: "turn-based battles", mood: "Turn-based battles", group: "play" },
      japanese: { label: "a Japanese studio behind it", mood: "From Japan", group: "origin" }
    },
    fameLevels: {
      1: { label: "Deep cut", blurb: "a hidden gem most people have not heard of" },
      2: { label: "Known to RPG fans", blurb: "a favourite among RPG players" },
      3: { label: "Well-known", blurb: "recognised by most gamers" },
      4: { label: "Household name", blurb: "famous well beyond RPG fans" }
    },
    reviewLevels: { mixedBelow: 75, floor: 50, mixedLabel: "Mixed reception" },
    games: [
      {
        id: "base",
        title: "Base Game",
        year: 2020,
        fame: 2,
        review: { score: 80, source: "Metacritic" },
        series: "test",
        preferred: "remaster",
        deck: 3,
        home: ["pc"],
        platforms: ["pc"],
        hours: 20,
        tags: ["turn-based"],
        aka: ["base"],
        pitch: "A base game for validator tests."
      },
      {
        id: "remaster",
        title: "Base Game Remaster",
        year: 2024,
        fame: 2,
        series: "test",
        of: "base",
        platforms: ["switch"],
        hours: 20,
        tags: ["turn-based"],
        pitch: "A remaster for validator tests."
      }
    ]
  };
}

const cases = [
  {
    name: "valid baseline, with an unused origin tag still exempt",
    mutate: () => {},
    expected: null
  },
  {
    name: "bad updated format",
    mutate: (data) => { data.updated = "Dec 2026"; },
    expected: 'data.updated must use "Month YYYY" format.'
  },
  {
    name: "empty fame label",
    mutate: (data) => { data.fameLevels[1].label = ""; },
    expected: "fameLevels[1].label must be a non-empty string."
  },
  {
    name: "empty fame blurb",
    mutate: (data) => { data.fameLevels[1].blurb = ""; },
    expected: "fameLevels[1].blurb must be a non-empty string."
  },
  {
    name: "review levels out of order",
    mutate: (data) => { data.reviewLevels.mixedBelow = 50; },
    expected: "reviewLevels.mixedBelow must be greater than reviewLevels.floor."
  },
  {
    name: "review mixedBelow above 100",
    mutate: (data) => { data.reviewLevels.mixedBelow = 101; },
    expected: "reviewLevels.mixedBelow must be from 0 to 100."
  },
  {
    name: "review floor below 0",
    mutate: (data) => { data.reviewLevels.floor = -1; },
    expected: "reviewLevels.floor must be from 0 to 100."
  },
  {
    name: "review levels are not finite",
    mutate: (data) => { data.reviewLevels.mixedBelow = Infinity; },
    expected: "reviewLevels must define numeric mixedBelow and floor values."
  },
  {
    name: "review level is NaN",
    mutate: (data) => { data.reviewLevels.floor = NaN; },
    expected: "reviewLevels must define numeric mixedBelow and floor values."
  },
  {
    name: "empty review mixedLabel",
    mutate: (data) => { data.reviewLevels.mixedLabel = ""; },
    expected: "reviewLevels.mixedLabel must be a non-empty string."
  },
  {
    name: "deck on a game without pc",
    mutate: (data) => { data.games[1].deck = 2; },
    expected: 'deck must only be set on games with the "pc" platform.'
  },
  {
    name: "deck without a steamdeck platform definition",
    mutate: (data) => {
      data.platforms = data.platforms.filter((platform) => platform.key !== "steamdeck");
    },
    expected: 'deck requires the "steamdeck" platform to be defined.'
  },
  {
    name: "home platform not listed in platforms",
    mutate: (data) => { data.games[0].home = ["switch"]; },
    expected: 'home platform "switch" must also be in platforms.'
  },
  {
    name: "duplicate home platform",
    mutate: (data) => { data.games[0].home = ["pc", "pc"]; },
    expected: 'duplicate home platform "pc".'
  },
  {
    name: "preferred target does not point back with of",
    mutate: (data) => {
      data.games.push({
        id: "solo",
        title: "Solo Game",
        year: 2021,
        fame: 1,
        series: "solo",
        platforms: ["pc"],
        hours: 10,
        tags: ["turn-based"],
        pitch: "A solo game for validator tests."
      });
      data.games[0].preferred = "solo";
    },
    expected: 'preferred "solo" must set of "base".'
  },
  {
    name: "edition series differs from its base",
    mutate: (data) => { data.games[1].series = "other"; },
    expected: 'series must match its base game "base".'
  },
  {
    name: "of chain loops back on itself",
    mutate: (data) => {
      data.games.push({
        id: "deluxe",
        title: "Base Game Deluxe",
        year: 2025,
        fame: 2,
        series: "test",
        of: "remaster",
        platforms: ["pc"],
        hours: 20,
        tags: ["turn-based"],
        pitch: "A deluxe edition for validator tests."
      });
      data.games[0].of = "deluxe";
    },
    expected: "of chain loops back"
  },
  {
    name: "unused non-origin tag",
    mutate: (data) => { data.tags.unused = { label: "unused" }; },
    expected: 'tag "unused" is defined but not used by any game.'
  },
  {
    name: "unused platform",
    mutate: (data) => {
      data.platforms.push({
        key: "extra",
        label: "Extra",
        short: "Extra",
        coverage: "complete",
        era: 1990
      });
    },
    expected: 'platform "extra" is defined but not used by any game.'
  }
];

let failures = 0;
try {
  for (const testCase of cases) {
    const data = makeData();
    testCase.mutate(data);
    fs.writeFileSync(tempGames, `window.RPG_DATA = ${util.inspect(data, { depth: null, breakLength: 120 })};\n`);

    const result = spawnSync(process.execPath, [tempValidator], { encoding: "utf8" });
    const output = `${result.stdout || ""}${result.stderr || ""}`;

    if (testCase.expected === null) {
      if (result.status === 0 && output.includes("Catalogue validation passed")) {
        console.log(`PASS: ${testCase.name}`);
      } else {
        failures += 1;
        console.error(`FAIL: ${testCase.name}`);
        console.error(output.trim());
      }
      continue;
    }

    if (result.status === 0) {
      failures += 1;
      console.error(`FAIL: ${testCase.name} (expected failure, but validation passed)`);
    } else if (!output.includes(testCase.expected)) {
      failures += 1;
      console.error(`FAIL: ${testCase.name} (expected "${testCase.expected}")`);
      console.error(output.trim());
    } else {
      console.log(`PASS: ${testCase.name}`);
    }
  }
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}

if (failures > 0) {
  console.error(`Validator tests failed: ${failures} of ${cases.length} cases.`);
  process.exit(1);
}
console.log(`Validator tests passed: ${cases.length} cases.`);
