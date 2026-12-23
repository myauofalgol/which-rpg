#!/usr/bin/env node
/*
 * Exercises scripts/validate-catalogue.js against small synthetic catalogues so
 * every validator rule is checked on its failure path as well as the passing
 * path.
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
const searchSource = fs.readFileSync(path.join(__dirname, "..", "js", "search.js"), "utf8");

let failures = 0;
let tempRoot = null;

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
    expectedErrors: [
      "data.updated must use \"Month YYYY\" format."
    ]
  },
  {
    name: "empty fame label",
    mutate: (data) => { data.fameLevels[1].label = ""; },
    expectedErrors: [
      "fameLevels[1].label must be a non-empty string."
    ]
  },
  {
    name: "empty fame blurb",
    mutate: (data) => { data.fameLevels[1].blurb = ""; },
    expectedErrors: [
      "fameLevels[1].blurb must be a non-empty string."
    ]
  },
  {
    name: "review levels out of order",
    mutate: (data) => { data.reviewLevels.mixedBelow = 50; },
    expectedErrors: [
      "reviewLevels.mixedBelow must be greater than reviewLevels.floor."
    ]
  },
  {
    name: "review mixedBelow above 100",
    mutate: (data) => { data.reviewLevels.mixedBelow = 101; },
    expectedErrors: [
      "reviewLevels.mixedBelow must be from 0 to 100."
    ]
  },
  {
    name: "review floor below 0",
    mutate: (data) => { data.reviewLevels.floor = -1; },
    expectedErrors: [
      "reviewLevels.floor must be from 0 to 100."
    ]
  },
  {
    name: "review levels are not finite",
    mutate: (data) => { data.reviewLevels.mixedBelow = Infinity; },
    expectedErrors: [
      "reviewLevels must define numeric mixedBelow and floor values."
    ]
  },
  {
    name: "review level is NaN",
    mutate: (data) => { data.reviewLevels.floor = NaN; },
    expectedErrors: [
      "reviewLevels must define numeric mixedBelow and floor values."
    ]
  },
  {
    name: "empty review mixedLabel",
    mutate: (data) => { data.reviewLevels.mixedLabel = ""; },
    expectedErrors: [
      "reviewLevels.mixedLabel must be a non-empty string."
    ]
  },
  {
    name: "deck on a game without pc",
    mutate: (data) => { data.games[1].deck = 2; },
    expectedErrors: [
      "remaster: deck must only be set on games with the \"pc\" platform."
    ]
  },
  {
    name: "deck without a steamdeck platform definition",
    mutate: (data) => {
      data.platforms = data.platforms.filter((platform) => platform.key !== "steamdeck");
    },
    expectedErrors: [
      "base: deck requires the \"steamdeck\" platform to be defined."
    ]
  },
  {
    name: "home platform not listed in platforms",
    mutate: (data) => { data.games[0].home = ["switch"]; },
    expectedErrors: [
      "base: home platform \"switch\" must also be in platforms."
    ]
  },
  {
    name: "duplicate home platform",
    mutate: (data) => { data.games[0].home = ["pc", "pc"]; },
    expectedErrors: [
      "base: duplicate home platform \"pc\"."
    ]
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
    expectedErrors: [
      "base: preferred \"solo\" must set of \"base\"."
    ]
  },
  {
    name: "edition series differs from its base",
    mutate: (data) => { data.games[1].series = "other"; },
    expectedErrors: [
      "remaster: series must match its base game \"base\"."
    ]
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
    expectedErrors: [
      "base: of chain loops back to \"base\".",
      "remaster: of chain loops back to \"remaster\".",
      "deluxe: of chain loops back to \"deluxe\"."
    ]
  },
  {
    name: "unused non-origin tag",
    mutate: (data) => { data.tags.unused = { label: "unused" }; },
    expectedErrors: [
      "tag \"unused\" is defined but not used by any game."
    ]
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
    expectedErrors: [
      "platform \"extra\" is defined but not used by any game."
    ]
  },
  {
    name: "missing window.RPG_DATA",
    source: () => "window.RPG_DATA = null;\n",
    expected: "js/games.js did not define window.RPG_DATA."
  },
  {
    name: "unloadable games.js",
    source: () => "window.RPG_DATA = {\n",
    expected: "Could not load js/games.js:"
  },
  {
    name: "unloadable search.js",
    searchSource: () => "module.exports = {\n",
    source: () => "window.RPG_DATA = null;\n",
    expected: "Could not load js/search.js:"
  },
  {
    name: "search.js without normalise export",
    searchSource: () => "module.exports = {};\n",
    source: () => "window.RPG_DATA = null;\n",
    expected: "Could not load js/search.js:"
  },
  {
    name: "empty updated month",
    mutate: (data) => { data.updated = ""; },
    expectedErrors: [
      "data.updated must be a non-empty string."
    ]
  },
  {
    name: "bad version format",
    mutate: (data) => { data.version = "1.0"; },
    expectedErrors: [
      "data.version must use x.y.z format."
    ]
  },
  {
    name: "empty platforms list",
    mutate: (data) => { data.platforms = []; },
    expectedErrors: [
      "data.platforms must be a non-empty array.",
      "base: unknown platform \"pc\".",
      "base: deck requires the \"steamdeck\" platform to be defined.",
      "base: unknown home platform \"pc\".",
      "remaster: unknown platform \"switch\"."
    ]
  },
  {
    name: "platform is not an object",
    mutate: (data) => { data.platforms[0] = "pc"; },
    expectedErrors: [
      "platforms[0] must be an object.",
      "base: unknown platform \"pc\".",
      "base: unknown home platform \"pc\"."
    ]
  },
  {
    name: "platform without a key",
    mutate: (data) => { data.platforms[0].key = ""; },
    expectedErrors: [
      "platforms[0].key must be a non-empty string.",
      "base: unknown platform \"pc\".",
      "base: unknown home platform \"pc\"."
    ]
  },
  {
    name: "duplicate platform key",
    mutate: (data) => {
      data.platforms.push({
        key: "pc",
        label: "PC again",
        short: "PC",
        coverage: "living",
        era: 1980
      });
    },
    expectedErrors: [
      "Duplicate platform key \"pc\"."
    ]
  },
  {
    name: "platform without a label",
    mutate: (data) => { data.platforms[0].label = ""; },
    expectedErrors: [
      "platforms[0].label must be a non-empty string."
    ]
  },
  {
    name: "platform without a short name",
    mutate: (data) => { data.platforms[0].short = ""; },
    expectedErrors: [
      "platforms[0].short must be a non-empty string."
    ]
  },
  {
    name: "platform with invalid coverage",
    mutate: (data) => { data.platforms[0].coverage = "done"; },
    expectedErrors: [
      "platforms[0].coverage must be complete, partial or living."
    ]
  },
  {
    name: "platform with non-integer era",
    mutate: (data) => { data.platforms[0].era = "1980"; },
    expectedErrors: [
      "platforms[0].era must be an integer."
    ]
  },
  {
    name: "empty tags object",
    mutate: (data) => { data.tags = {}; },
    expectedErrors: [
      "data.tags must be a non-empty object.",
      "base: unknown tag \"turn-based\".",
      "remaster: unknown tag \"turn-based\"."
    ]
  },
  {
    name: "tag is not an object",
    mutate: (data) => { data.tags.bad = "nope"; },
    expectedErrors: [
      "tags[\"bad\"] must be an object.",
      "tag \"bad\" is defined but not used by any game."
    ]
  },
  {
    name: "tag without a label",
    mutate: (data) => { data.tags["turn-based"].label = ""; },
    expectedErrors: [
      "tags[\"turn-based\"].label must be a non-empty string."
    ]
  },
  {
    name: "tag with empty mood",
    mutate: (data) => { data.tags["turn-based"].mood = ""; },
    expectedErrors: [
      "tags[\"turn-based\"].mood must be a non-empty string."
    ]
  },
  {
    name: "tag with empty group",
    mutate: (data) => { data.tags["turn-based"].group = ""; },
    expectedErrors: [
      "tags[\"turn-based\"].group must be a non-empty string."
    ]
  },
  {
    name: "missing fame level",
    mutate: (data) => { delete data.fameLevels[1]; },
    expectedErrors: [
      "fameLevels[1] must be an object."
    ]
  },
  {
    name: "missing fourth fame level",
    mutate: (data) => { delete data.fameLevels[4]; },
    expectedErrors: [
      "fameLevels[4] must be an object."
    ]
  },
  {
    name: "non-numeric review levels",
    mutate: (data) => { data.reviewLevels.mixedBelow = "75"; },
    expectedErrors: [
      "reviewLevels must define numeric mixedBelow and floor values."
    ]
  },
  {
    name: "review mixedBelow below 0",
    mutate: (data) => { data.reviewLevels.mixedBelow = -1; },
    expectedErrors: [
      "reviewLevels.mixedBelow must be from 0 to 100.",
      "reviewLevels.mixedBelow must be greater than reviewLevels.floor."
    ]
  },
  {
    name: "review floor above 100",
    mutate: (data) => { data.reviewLevels.floor = 101; },
    expectedErrors: [
      "reviewLevels.floor must be from 0 to 100.",
      "reviewLevels.mixedBelow must be greater than reviewLevels.floor."
    ]
  },
  {
    name: "empty games list",
    mutate: (data) => { data.games = []; },
    expectedErrors: [
      "data.games must be a non-empty array."
    ]
  },
  {
    name: "game is not an object",
    mutate: (data) => { data.games[0] = null; },
    expectedErrors: [
      "games[0] must be an object.",
      "remaster: of references unknown game \"base\".",
      "platform \"pc\" is defined but not used by any game.",
      "platform \"steamdeck\" is defined but not used by any game."
    ]
  },
  {
    name: "game with empty id",
    mutate: (data) => { data.games[0].id = ""; },
    expectedErrors: [
      "games[0].id must be a non-empty string.",
      "remaster: of references unknown game \"base\"."
    ]
  },
  {
    name: "game with badly formed id",
    mutate: (data) => { data.games[0].id = "Base Game"; },
    expectedErrors: [
      "Base Game: id must be lowercase letters, numbers and hyphens only.",
      "Base Game: preferred \"remaster\" must set of \"Base Game\".",
      "remaster: of references unknown game \"base\"."
    ]
  },
  {
    name: "duplicate game id",
    mutate: (data) => { data.games[1].id = "base"; },
    expectedErrors: [
      "Duplicate game id \"base\".",
      "base: preferred references unknown game \"remaster\".",
      "base: of must not point to itself."
    ]
  },
  {
    name: "game without a title",
    mutate: (data) => { data.games[0].title = ""; },
    expectedErrors: [
      "base: title must be a non-empty string."
    ]
  },
  {
    name: "game year out of range",
    mutate: (data) => { data.games[0].year = 1800; },
    expectedErrors: [
      "base: year must be an integer between 1900 and 2100."
    ]
  },
  {
    name: "game fame out of range",
    mutate: (data) => { data.games[0].fame = 5; },
    expectedErrors: [
      "base: fame must be an integer from 1 to 4."
    ]
  },
  {
    name: "game hours not positive",
    mutate: (data) => { data.games[0].hours = 0; },
    expectedErrors: [
      "base: hours must be a positive number."
    ]
  },
  {
    name: "game without a pitch",
    mutate: (data) => { data.games[0].pitch = " "; },
    expectedErrors: [
      "base: pitch must be a non-empty string."
    ]
  },
  {
    name: "invalid origin",
    mutate: (data) => { data.games[0].origin = "jp"; },
    expectedErrors: [
      "base: origin must be \"west\" or \"other\"."
    ]
  },
  {
    name: "invalid deck rating",
    mutate: (data) => { data.games[0].deck = 4; },
    expectedErrors: [
      "base: deck must be 2 (Playable) or 3 (Verified)."
    ]
  },
  {
    name: "non-boolean starter",
    mutate: (data) => { data.games[0].starter = "yes"; },
    expectedErrors: [
      "base: starter must be a boolean."
    ]
  },
  {
    name: "non-boolean fan",
    mutate: (data) => { data.games[0].fan = 1; },
    expectedErrors: [
      "base: fan must be a boolean."
    ]
  },
  {
    name: "empty series",
    mutate: (data) => { data.games[0].series = ""; },
    expectedErrors: [
      "base: series must be a non-empty string.",
      "remaster: series must match its base game \"base\"."
    ]
  },
  {
    name: "empty note",
    mutate: (data) => { data.games[0].note = ""; },
    expectedErrors: [
      "base: note must be a non-empty string."
    ]
  },
  {
    name: "empty na name",
    mutate: (data) => { data.games[0].na = ""; },
    expectedErrors: [
      "base: na must be a non-empty string."
    ]
  },
  {
    name: "empty eu name",
    mutate: (data) => { data.games[0].eu = ""; },
    expectedErrors: [
      "base: eu must be a non-empty string."
    ]
  },
  {
    name: "na name without searchable characters",
    mutate: (data) => { data.games[0].na = "!!!"; },
    expectedErrors: [
      "base: na \"!!!\" has no searchable characters."
    ]
  },
  {
    name: "eu name without searchable characters",
    mutate: (data) => { data.games[0].eu = "!!!"; },
    expectedErrors: [
      "base: eu \"!!!\" has no searchable characters."
    ]
  },
  {
    name: "empty of link",
    mutate: (data) => { data.games[1].of = ""; },
    expectedErrors: [
      "remaster: of must be a non-empty string.",
      "base: preferred \"remaster\" must set of \"base\".",
      "remaster: of references unknown game \"\"."
    ]
  },
  {
    name: "empty preferred link",
    mutate: (data) => { data.games[0].preferred = ""; },
    expectedErrors: [
      "base: preferred must be a non-empty string.",
      "base: preferred references unknown game \"\"."
    ]
  },
  {
    name: "game without platforms",
    mutate: (data) => { data.games[0].platforms = []; },
    expectedErrors: [
      "base: platforms must be a non-empty array.",
      "base: home platform \"pc\" must also be in platforms.",
      "platform \"pc\" is defined but not used by any game.",
      "platform \"steamdeck\" is defined but not used by any game."
    ]
  },
  {
    name: "unknown platform in a game",
    mutate: (data) => { data.games[0].platforms.push("nope"); },
    expectedErrors: [
      "base: unknown platform \"nope\"."
    ]
  },
  {
    name: "steamdeck used as a platform",
    mutate: (data) => { data.games[0].platforms.push("steamdeck"); },
    expectedErrors: [
      "base: use the deck field instead of a steamdeck platform."
    ]
  },
  {
    name: "duplicate platform in a game",
    mutate: (data) => { data.games[0].platforms.push("pc"); },
    expectedErrors: [
      "base: duplicate platform \"pc\"."
    ]
  },
  {
    name: "game without tags",
    mutate: (data) => { data.games[0].tags = []; },
    expectedErrors: [
      "base: tags must be a non-empty array."
    ]
  },
  {
    name: "unknown tag in a game",
    mutate: (data) => { data.games[0].tags.push("nope"); },
    expectedErrors: [
      "base: unknown tag \"nope\"."
    ]
  },
  {
    name: "duplicate tag in a game",
    mutate: (data) => { data.games[0].tags.push("turn-based"); },
    expectedErrors: [
      "base: duplicate tag \"turn-based\"."
    ]
  },
  {
    name: "empty aka list",
    mutate: (data) => { data.games[0].aka = []; },
    expectedErrors: [
      "base: aka must be a non-empty array."
    ]
  },
  {
    name: "empty aka entry",
    mutate: (data) => { data.games[0].aka = ["ok", ""]; },
    expectedErrors: [
      "base: aka entries must be non-empty strings."
    ]
  },
  {
    name: "duplicate alias in a game",
    mutate: (data) => { data.games[0].aka = ["base", "Base!"]; },
    expectedErrors: [
      "base: duplicate alias \"Base!\"."
    ]
  },
  {
    name: "alias duplicates the title",
    mutate: (data) => { data.games[0].aka = ["Base Game"]; },
    expectedErrors: [
      "base: alias \"Base Game\" duplicates the title."
    ]
  },
  {
    name: "alias duplicates the title after normalisation",
    mutate: (data) => { data.games[0].aka = ["BASE game!"]; },
    expectedErrors: [
      "base: alias \"BASE game!\" duplicates the title."
    ]
  },
  {
    name: "alias duplicates a regional name",
    mutate: (data) => {
      data.games[0].na = "Base (NA)";
      data.games[0].aka = ["Base (NA)"];
    },
    expectedErrors: [
      "base: alias \"Base (NA)\" duplicates a regional name."
    ]
  },
  {
    name: "alias duplicates an eu regional name after normalisation",
    mutate: (data) => {
      data.games[0].eu = "Base (EU)";
      data.games[0].aka = ["base eu!"];
    },
    expectedErrors: [
      "base: alias \"base eu!\" duplicates a regional name."
    ]
  },
  {
    name: "duplicate alias ignores straight apostrophes",
    mutate: (data) => { data.games[0].aka = ["baldur's gate", "baldurs gate"]; },
    expectedErrors: [
      "base: duplicate alias \"baldurs gate\"."
    ]
  },
  {
    name: "duplicate alias ignores curly apostrophes",
    mutate: (data) => { data.games[0].aka = ["lucifer\u2019s call", "lucifers call"]; },
    expectedErrors: [
      "base: duplicate alias \"lucifers call\"."
    ]
  },
  {
    name: "duplicate alias ignores left curly and modifier apostrophes",
    mutate: (data) => {
      data.games[0].aka = ["lucifer\u2018s call", "lucifers call", "lucifer\u02bcs call"];
    },
    expectedErrors: [
      "base: duplicate alias \"lucifers call\".",
      "base: duplicate alias \"lucifer\u02bcs call\"."
    ]
  },
  {
    name: "duplicate alias ignores accents",
    mutate: (data) => { data.games[0].aka = ["pok\u00e9mon quest", "pokemon quest"]; },
    expectedErrors: [
      "base: duplicate alias \"pokemon quest\"."
    ]
  },
  {
    name: "alias without searchable characters",
    mutate: (data) => { data.games[0].aka = ["!!!"]; },
    expectedErrors: [
      "base: alias \"!!!\" has no searchable characters."
    ]
  },
  {
    name: "empty home list",
    mutate: (data) => { data.games[0].home = []; },
    expectedErrors: [
      "base: home must be a non-empty array."
    ]
  },
  {
    name: "unknown home platform",
    mutate: (data) => { data.games[0].home = ["nope"]; },
    expectedErrors: [
      "base: unknown home platform \"nope\"."
    ]
  },
  {
    name: "review is not an object",
    mutate: (data) => { data.games[0].review = "good"; },
    expectedErrors: [
      "base: review must be an object."
    ]
  },
  {
    name: "review score out of range",
    mutate: (data) => { data.games[0].review.score = 101; },
    expectedErrors: [
      "base: review.score must be a number from 0 to 100."
    ]
  },
  {
    name: "review score below range",
    mutate: (data) => { data.games[0].review.score = -1; },
    expectedErrors: [
      "base: review.score must be a number from 0 to 100."
    ]
  },
  {
    name: "review without a source",
    mutate: (data) => { data.games[0].review.source = ""; },
    expectedErrors: [
      "base: review.source must be a non-empty string."
    ]
  },
  {
    name: "of points to itself",
    mutate: (data) => { data.games[0].of = "base"; },
    expectedErrors: [
      "base: of must not point to itself.",
      "base: of chain loops back to \"base\".",
      "remaster: of chain loops back to \"base\"."
    ]
  },
  {
    name: "preferred points to itself",
    mutate: (data) => { data.games[0].preferred = "base"; },
    expectedErrors: [
      "base: preferred must not point to itself.",
      "base: preferred \"base\" must set of \"base\"."
    ]
  },
  {
    name: "of references an unknown game",
    mutate: (data) => { data.games[1].of = "missing"; },
    expectedErrors: [
      "base: preferred \"remaster\" must set of \"base\".",
      "remaster: of references unknown game \"missing\"."
    ]
  },
  {
    name: "preferred references an unknown game",
    mutate: (data) => { data.games[0].preferred = "missing"; },
    expectedErrors: [
      "base: preferred references unknown game \"missing\"."
    ]
  },
  {
    name: "version is not a string",
    mutate: (data) => { data.version = 1; },
    expectedErrors: [
      "data.version must use x.y.z format."
    ]
  },
  {
    name: "empty version",
    mutate: (data) => { data.version = ""; },
    expectedErrors: [
      "data.version must use x.y.z format."
    ]
  },
  {
    name: "platform era is fractional",
    mutate: (data) => { data.platforms[0].era = 1980.5; },
    expectedErrors: [
      "platforms[0].era must be an integer."
    ]
  },
  {
    name: "platforms is not an array",
    mutate: (data) => { data.platforms = "pc"; },
    expectedErrors: [
      "data.platforms must be a non-empty array.",
      "base: unknown platform \"pc\".",
      "base: deck requires the \"steamdeck\" platform to be defined.",
      "base: unknown home platform \"pc\".",
      "remaster: unknown platform \"switch\"."
    ]
  },
  {
    name: "tags is not an object",
    mutate: (data) => { data.tags = "ab"; },
    expectedErrors: [
      "data.tags must be a non-empty object.",
      "base: unknown tag \"turn-based\".",
      "remaster: unknown tag \"turn-based\"."
    ]
  },
  {
    name: "fameLevels is missing",
    mutate: (data) => { data.fameLevels = null; },
    expectedErrors: [
      "fameLevels[1] must be an object.",
      "fameLevels[2] must be an object.",
      "fameLevels[3] must be an object.",
      "fameLevels[4] must be an object."
    ]
  },
  {
    name: "reviewLevels is not an object",
    mutate: (data) => { data.reviewLevels = null; },
    expectedErrors: [
      "reviewLevels must define numeric mixedBelow and floor values."
    ]
  },
  {
    name: "games is not an array",
    mutate: (data) => { data.games = "base"; },
    expectedErrors: [
      "data.games must be a non-empty array."
    ]
  },
  {
    name: "game year is fractional",
    mutate: (data) => { data.games[0].year = 2020.5; },
    expectedErrors: [
      "base: year must be an integer between 1900 and 2100."
    ]
  },
  {
    name: "game year too late",
    mutate: (data) => { data.games[0].year = 2101; },
    expectedErrors: [
      "base: year must be an integer between 1900 and 2100."
    ]
  },
  {
    name: "game fame below range",
    mutate: (data) => { data.games[0].fame = 0; },
    expectedErrors: [
      "base: fame must be an integer from 1 to 4."
    ]
  },
  {
    name: "game fame is fractional",
    mutate: (data) => { data.games[0].fame = 2.5; },
    expectedErrors: [
      "base: fame must be an integer from 1 to 4."
    ]
  },
  {
    name: "game hours is a string",
    mutate: (data) => { data.games[0].hours = "20"; },
    expectedErrors: [
      "base: hours must be a positive number."
    ]
  },
  {
    name: "game hours is NaN",
    mutate: (data) => { data.games[0].hours = NaN; },
    expectedErrors: [
      "base: hours must be a positive number."
    ]
  },
  {
    name: "game hours is Infinity",
    mutate: (data) => { data.games[0].hours = Infinity; },
    expectedErrors: [
      "base: hours must be a positive number."
    ]
  },
  {
    name: "game platforms is not an array",
    mutate: (data) => { data.games[0].platforms = 42; },
    expectedErrors: [
      "base: platforms must be a non-empty array.",
      "base: home platform \"pc\" must also be in platforms.",
      "platform \"pc\" is defined but not used by any game.",
      "platform \"steamdeck\" is defined but not used by any game."
    ]
  },
  {
    name: "game tags is not an array",
    mutate: (data) => { data.games[0].tags = "turn-based"; },
    expectedErrors: [
      "base: tags must be a non-empty array."
    ]
  },
  {
    name: "aka is not an array",
    mutate: (data) => { data.games[0].aka = "base"; },
    expectedErrors: [
      "base: aka must be a non-empty array."
    ]
  },
  {
    name: "home is not an array",
    mutate: (data) => { data.games[0].home = "pc"; },
    expectedErrors: [
      "base: home must be a non-empty array."
    ]
  },
  {
    name: "review score is a string",
    mutate: (data) => { data.games[0].review.score = "80"; },
    expectedErrors: [
      "base: review.score must be a number from 0 to 100."
    ]
  },
  {
    name: "review score is NaN",
    mutate: (data) => { data.games[0].review.score = NaN; },
    expectedErrors: [
      "base: review.score must be a number from 0 to 100."
    ]
  },
  {
    name: "review score is Infinity",
    mutate: (data) => { data.games[0].review.score = Infinity; },
    expectedErrors: [
      "base: review.score must be a number from 0 to 100."
    ]
  },
  {
    name: "valid optional fields and boundary values",
    mutate: (data) => {
      data.tags.plain = { label: "a plain tag" };
      data.platforms.push({
        key: "snes",
        label: "Super Nintendo",
        short: "SNES",
        coverage: "complete",
        era: 1990
      });
      data.games.push({
        id: "boundary-low",
        title: "Boundary Low",
        year: 1900,
        fame: 1,
        origin: "west",
        starter: false,
        fan: false,
        review: { score: 0, source: "Test" },
        note: "A note.",
        na: "North American name",
        eu: "European name",
        deck: 2,
        platforms: ["pc"],
        hours: 1,
        tags: ["plain"],
        aka: ["low alias", "low alias two"],
        pitch: "Boundary low."
      });
      data.games.push({
        id: "boundary-high",
        title: "Boundary High",
        year: 2100,
        fame: 4,
        origin: "other",
        starter: true,
        fan: true,
        review: { score: 100, source: "Test" },
        platforms: ["snes"],
        hours: 999,
        tags: ["plain"],
        pitch: "Boundary high."
      });
    },
    expected: null
  }
];

try {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "which-rpg-validator-"));
  const tempScripts = path.join(tempRoot, "scripts");
  const tempJs = path.join(tempRoot, "js");
  fs.mkdirSync(tempScripts);
  fs.mkdirSync(tempJs);
  const tempValidator = path.join(tempScripts, "validate-catalogue.js");
  const tempGames = path.join(tempJs, "games.js");
  const tempSearch = path.join(tempJs, "search.js");
  fs.writeFileSync(tempValidator, validatorSource);

  for (const testCase of cases) {
    fs.writeFileSync(
      tempSearch,
      testCase.searchSource ? testCase.searchSource() : searchSource
    );
    if (testCase.source) {
      fs.writeFileSync(tempGames, testCase.source());
    } else {
      const data = makeData();
      testCase.mutate(data);
      fs.writeFileSync(
        tempGames,
        `window.RPG_DATA = ${util.inspect(data, { depth: null, breakLength: 120 })};\n`
      );
    }

    const result = spawnSync(process.execPath, [tempValidator], {
      encoding: "utf8",
      timeout: 15000
    });
    if (result.error) {
      failures += 1;
      console.error(`FAIL: ${testCase.name} (${result.error.message})`);
      continue;
    }
    const stdout = result.stdout || "";
    const stderr = result.stderr || "";
    const output = [stdout, stderr].filter(Boolean).join("\n");
    const errorLines = stderr
      .split(/\r?\n/)
      .filter((line) => line.startsWith("  - "))
      .map((line) => line.slice(4));

    if (testCase.expected === null) {
      if (result.status === 0 &&
          stdout.includes("Catalogue validation passed") &&
          errorLines.length === 0) {
        console.log(`PASS: ${testCase.name}`);
      } else {
        failures += 1;
        console.error(`FAIL: ${testCase.name}`);
        console.error(output.trim());
      }
      continue;
    }

    if (testCase.expectedErrors) {
      if (result.status === 0) {
        failures += 1;
        console.error(`FAIL: ${testCase.name} (expected failure, but validation passed)`);
        continue;
      }
      const actual = errorLines.slice().sort();
      const expected = testCase.expectedErrors.slice().sort();
      if (actual.length !== expected.length ||
          actual.some((line, index) => line !== expected[index])) {
        failures += 1;
        console.error(`FAIL: ${testCase.name}`);
        console.error("  expected errors:", expected);
        console.error("  actual errors:  ", actual);
      } else {
        console.log(`PASS: ${testCase.name}`);
      }
      continue;
    }

    if (result.status === 0) {
      failures += 1;
      console.error(`FAIL: ${testCase.name} (expected failure, but validation passed)`);
    } else if (errorLines.length !== 0 || !output.includes(testCase.expected)) {
      failures += 1;
      console.error(`FAIL: ${testCase.name} (expected "${testCase.expected}")`);
      console.error(output.trim());
    } else {
      console.log(`PASS: ${testCase.name}`);
    }
  }
} finally {
  if (tempRoot) fs.rmSync(tempRoot, { recursive: true, force: true });
}

if (failures > 0) {
  console.error(`Validator tests failed: ${failures} of ${cases.length} cases.`);
  process.exit(1);
}
console.log(`Validator tests passed: ${cases.length} cases.`);
