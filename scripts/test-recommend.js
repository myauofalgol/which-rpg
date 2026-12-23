#!/usr/bin/env node
/*
 * Exercises the ranking engine in js/recommend.js with small synthetic
 * catalogues plus a few smoke tests against the real catalogue.
 *
 * Run with: node scripts/test-recommend.js
 */
"use strict";

const assert = require("assert");
const path = require("path");

const engine = require(path.join(__dirname, "..", "js", "recommend.js"));

global.window = {};
require(path.join(__dirname, "..", "js", "games.js"));
const CATALOGUE = global.window.RPG_DATA;

const PLATFORMS = [
  { key: "pc", label: "PC", short: "PC", coverage: "living", era: 1980 },
  { key: "steamdeck", label: "Steam Deck", short: "Steam Deck", coverage: "partial", era: 2022 },
  { key: "ps5", label: "PlayStation 5", short: "PS5", coverage: "living", era: 2020 },
  { key: "ps4", label: "PlayStation 4", short: "PS4", coverage: "living", era: 2013 },
  { key: "ps3", label: "PlayStation 3", short: "PS3", coverage: "partial", era: 2006 },
  { key: "ps2", label: "PlayStation 2", short: "PS2", coverage: "partial", era: 2000 },
  { key: "ps1", label: "PlayStation 1", short: "PS1", coverage: "complete", era: 1994 },
  { key: "xsx", label: "Xbox Series X|S", short: "Xbox Series", coverage: "living", era: 2020 },
  { key: "xb1", label: "Xbox One", short: "Xbox One", coverage: "living", era: 2013 },
  { key: "switch2", label: "Nintendo Switch 2", short: "Switch 2", coverage: "living", era: 2025 },
  { key: "switch", label: "Nintendo Switch", short: "Switch", coverage: "living", era: 2017 },
  { key: "snes", label: "Super Nintendo", short: "SNES", coverage: "complete", era: 1990 },
  { key: "nes", label: "Nintendo Entertainment System", short: "NES", coverage: "complete", era: 1983 },
  { key: "gamecube", label: "Nintendo GameCube", short: "GameCube", coverage: "complete", era: 2001 },
  { key: "wii", label: "Nintendo Wii", short: "Wii", coverage: "partial", era: 2006 },
  { key: "wiiu", label: "Nintendo Wii U", short: "Wii U", coverage: "partial", era: 2012 },
  { key: "gb", label: "Game Boy", short: "GB", coverage: "complete", era: 1989 },
  { key: "gbc", label: "Game Boy Color", short: "GBC", coverage: "complete", era: 1998 },
  { key: "gba", label: "Game Boy Advance", short: "GBA", coverage: "complete", era: 2001 },
  { key: "ds", label: "Nintendo DS", short: "DS", coverage: "partial", era: 2004 },
  { key: "3ds", label: "Nintendo 3DS", short: "3DS", coverage: "partial", era: 2011 },
  { key: "psp", label: "PlayStation Portable", short: "PSP", coverage: "partial", era: 2004 },
  { key: "psvita", label: "PlayStation Vita", short: "PS Vita", coverage: "partial", era: 2011 }
];

const TAGS = {
  "turn-based": { label: "turn-based battles", mood: "Turn-based battles", group: "play" },
  action: { label: "real-time action combat", mood: "Real-time action", group: "play" },
  story: { label: "a strong story", mood: "A strong story", group: "feel" },
  cozy: { label: "a cosy feel", mood: "Something cosy", group: "feel" },
  jrpg: { label: "a JRPG style", mood: "JRPG style", group: "feel" },
  roguelite: { label: "roguelite runs", mood: "Roguelite runs", group: "play" },
  japanese: { label: "a Japanese studio behind it", mood: "From Japan", group: "origin" },
  western: { label: "a Western studio behind it", mood: "From the West", group: "origin" }
};

const FAME_LEVELS = {
  1: { label: "Deep cut", blurb: "a hidden gem most people have not heard of" },
  2: { label: "Known to RPG fans", blurb: "a favourite among RPG players" },
  3: { label: "Well-known", blurb: "recognised by most gamers" },
  4: { label: "Household name", blurb: "famous well beyond RPG fans" }
};

const EXPECTED_BACKWARD = {
  ps5: ["ps4"],
  xsx: ["xb1"],
  switch2: ["switch"],
  "3ds": ["ds"],
  wiiu: ["wii"],
  wii: ["gamecube"],
  ds: ["gba"],
  gba: ["gb", "gbc"],
  ps2: ["ps1"],
  ps3: ["ps1"],
  psvita: ["psp"]
};

function game(id, overrides) {
  return Object.assign({
    id,
    title: id,
    year: 2020,
    fame: 2,
    platforms: ["pc"],
    hours: 20,
    tags: ["turn-based"],
    pitch: "A synthetic game for tests."
  }, overrides);
}

function makeIndex(games, overrides) {
  return engine.buildIndex(Object.assign({
    updated: "December 2026",
    version: "1.0.0",
    platforms: PLATFORMS.map((platform) => Object.assign({}, platform)),
    tags: TAGS,
    fameLevels: FAME_LEVELS,
    reviewLevels: { mixedBelow: 75, floor: 50, mixedLabel: "Mixed reception" },
    games
  }, overrides || {}));
}

function pickIds(result) {
  return result.picks.map((pick) => pick.game.id);
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test("playableOn supports every documented backward-compatible machine and nativeOnly", () => {
  assert.deepStrictEqual(engine.BACKWARD, EXPECTED_BACKWARD);
  Object.keys(EXPECTED_BACKWARD).forEach((machine) => {
    EXPECTED_BACKWARD[machine].forEach((older) => {
      const legacy = game("legacy-" + machine + "-" + older, { platforms: [older] });
      assert.deepStrictEqual(
        engine.playableOn(legacy, [machine], false),
        [{ machine: machine, via: older }]
      );
      assert.deepStrictEqual(engine.playableOn(legacy, [machine], true), []);
    });
  });

  assert.deepStrictEqual(
    engine.playableOn(game("ps3-only", { platforms: ["ps3"] }), ["ps5"], false),
    []
  );
  assert.deepStrictEqual(
    engine.playableOn(game("native", { platforms: ["switch"] }), ["switch"], true),
    [{ machine: "switch", via: null }]
  );
  assert.deepStrictEqual(
    engine.playableOn(game("multi", { platforms: ["snes", "gba"] }), [], false),
    [{ machine: "snes", via: null }, { machine: "gba", via: null }]
  );
});

test("playableOn restricts Steam Deck to deck-rated games", () => {
  assert.deepStrictEqual(
    engine.playableOn(game("verified", { platforms: ["pc"], deck: 3 }), ["steamdeck"], true),
    [{ machine: "steamdeck", via: null, deck: 3 }]
  );
  assert.deepStrictEqual(
    engine.playableOn(game("playable", { platforms: ["pc"], deck: 2 }), ["steamdeck"], false),
    [{ machine: "steamdeck", via: null, deck: 2 }]
  );
  assert.deepStrictEqual(
    engine.playableOn(game("unrated", { platforms: ["pc"] }), ["steamdeck"], false),
    []
  );
});

test("lengthFit matches the length ranges and slides to zero at half or double", () => {
  assert.strictEqual(engine.lengthFit(10, "any"), 1);
  assert.strictEqual(engine.lengthFit(10, "short"), 1);
  assert.strictEqual(engine.lengthFit(20, "short"), 1);
  assert.strictEqual(engine.lengthFit(40, "short"), 0);
  assert.ok(engine.lengthFit(30, "short") > 0 && engine.lengthFit(30, "short") < 1);
  assert.strictEqual(engine.lengthFit(30, "medium"), 1);
  assert.strictEqual(engine.lengthFit(10, "medium"), 0);
  assert.strictEqual(engine.lengthFit(100, "medium"), 0);
  assert.strictEqual(engine.lengthFit(45, "long"), 1);
  assert.strictEqual(engine.lengthFit(80, "long"), 1);
  assert.ok(engine.lengthFit(30, "long") > 0 && engine.lengthFit(30, "long") < 1);
  assert.strictEqual(engine.lengthFit(160, "long"), 0);
  assert.strictEqual(engine.lengthFit(20, "long"), 0);
  assert.strictEqual(engine.lengthFit(80, "epic"), 1);
  assert.ok(engine.lengthFit(60, "epic") > 0 && engine.lengthFit(60, "epic") < 1);
  assert.strictEqual(engine.lengthFit(40, "epic"), 0);
});

test("receptionPenalty penalizes only below the mixed threshold", () => {
  assert.strictEqual(engine.receptionPenalty(75), 0);
  assert.strictEqual(engine.receptionPenalty(90), 0);
  assert.strictEqual(engine.receptionPenalty(50), -0.4);
  assert.strictEqual(engine.receptionPenalty(40), -0.4);
  assert.ok(Math.abs(engine.receptionPenalty(62.5) - -0.2) < 1e-9);
  assert.strictEqual(engine.receptionPenalty(null), 0);
  assert.strictEqual(engine.receptionPenalty(undefined), 0);
  assert.strictEqual(engine.receptionPenalty(NaN), 0);
});

test("recommend reports length verdicts and defers games far outside the range", () => {
  const index = makeIndex([
    game("fits", { hours: 30 }),
    game("shorter", { hours: 10 }),
    game("longer", { hours: 100 })
  ]);

  let result = engine.recommend(index, { length: "medium" }, { limit: 3 });
  const byId = Object.fromEntries(result.picks.map((pick) => [pick.game.id, pick]));
  assert.strictEqual(byId.fits.length, "fits");
  assert.strictEqual(byId.shorter.length, "shorter");
  assert.strictEqual(byId.longer.length, "longer");
  assert.strictEqual(result.picks[0].game.id, "fits");

  const comfortable = engine.recommend(index, {}, { limit: 1 });
  assert.strictEqual(comfortable.picks[0].length, "any");

  const farIndex = makeIndex([
    game("seed", { tags: ["story"] }),
    game("far", { tags: ["story"], hours: 100 }),
    game("fits", { tags: ["action"], hours: 30 })
  ]);
  result = engine.recommend(
    farIndex,
    { played: [{ id: "seed", feel: "loved" }], length: "medium" },
    { limit: 2 }
  );
  const far = result.picks.find((pick) => pick.game.id === "far");
  const fits = result.picks.find((pick) => pick.game.id === "fits");
  assert.ok(far.score > fits.score);
  assert.deepStrictEqual(pickIds(result), ["fits", "far"]);
  assert.strictEqual(far.length, "longer");
  assert.strictEqual(fits.length, "fits");

  const weightIndex = makeIndex([
    game("full", { title: "A Full", hours: 20 }),
    game("partial", { title: "B Partial", hours: 30 })
  ]);
  result = engine.recommend(weightIndex, { length: "short" }, { limit: 2 });
  const full = result.picks.find((pick) => pick.game.id === "full");
  const partial = result.picks.find((pick) => pick.game.id === "partial");
  // Pinned to the current lengthFit weight so unintentional tuning shows up here.
  const expectedGap = 0.4 * (1 - engine.lengthFit(30, "short"));
  assert.ok(Math.abs(full.score - partial.score - expectedGap) < 1e-9);
});

test("recommend applies review scores from the catalogue to ranking", () => {
  const index = makeIndex([
    game("poor", { title: "Alpha Poor", review: { score: 40, source: "Test" } }),
    game("unrated", { title: "Zeta Unrated" }),
    game("good", { title: "Beta Good", review: { score: 80, source: "Test" } }),
    game("out-of-range", { title: "Gamma Out", review: { score: 101, source: "Test" } }),
    game("bad-type", { title: "Delta Type", review: { score: "high", source: "Test" } }),
    game("nan-score", { title: "Epsilon NaN", review: { score: NaN, source: "Test" } }),
    game("min-score", { title: "Zeta Min", review: { score: 0, source: "Test" } }),
    game("max-score", { title: "Zeta Max", review: { score: 100, source: "Test" } }),
    game("negative", { title: "Zeta Negative", review: { score: -1, source: "Test" } })
  ]);

  assert.strictEqual(index.review.poor, 40);
  assert.strictEqual(index.review.good, 80);
  assert.strictEqual(index.review["min-score"], 0);
  assert.strictEqual(index.review["max-score"], 100);
  ["out-of-range", "bad-type", "nan-score", "negative"].forEach((id) => {
    assert.strictEqual(index.review[id], null);
  });

  const result = engine.recommend(index, {}, { limit: 9 });
  const byId = Object.fromEntries(result.picks.map((pick) => [pick.game.id, pick]));
  assert.strictEqual(result.picks.length, 9);
  assert.ok(byId.poor.score < byId.unrated.score);
  assert.ok(Math.abs(byId.unrated.score - byId.poor.score - 0.4) < 1e-9);
  assert.ok(Math.abs(byId.good.score - byId.unrated.score) < 1e-9);
  assert.ok(Math.abs(byId["max-score"].score - byId.unrated.score) < 1e-9);
  assert.ok(Math.abs(byId["out-of-range"].score - byId.unrated.score) < 1e-9);
  assert.ok(Math.abs(byId["bad-type"].score - byId.unrated.score) < 1e-9);
  assert.ok(Math.abs(byId["nan-score"].score - byId.unrated.score) < 1e-9);
  assert.ok(Math.abs(byId.negative.score - byId.unrated.score) < 1e-9);
  assert.ok(Math.abs(byId.unrated.score - byId["min-score"].score - 0.4) < 1e-9);
});

test("custom reviewLevels control the reception threshold and floor", () => {
  const levels = { mixedBelow: 80, floor: 60, mixedLabel: "Mixed" };
  assert.ok(Math.abs(engine.receptionPenalty(78, levels) - -0.04) < 1e-9);
  assert.strictEqual(engine.receptionPenalty(80, levels), 0);
  assert.strictEqual(engine.receptionPenalty(60, levels), -0.4);
  assert.strictEqual(engine.receptionPenalty(40, { mixedBelow: 50, floor: 50 }), 0);

  const index = makeIndex([
    game("low", { title: "Alpha Low", review: { score: 78, source: "Test" } }),
    game("neutral", { title: "Zeta Neutral", review: { score: 80, source: "Test" } })
  ], { reviewLevels: levels });

  assert.strictEqual(index.reviewLevels.mixedBelow, 80);
  const result = engine.recommend(index, {}, { limit: 2 });
  const byId = Object.fromEntries(result.picks.map((pick) => [pick.game.id, pick]));
  assert.ok(byId.low.score < byId.neutral.score);
  assert.ok(Math.abs(byId.neutral.score - byId.low.score - 0.04) < 1e-9);

  const fallback = makeIndex([game("fallback")], { reviewLevels: undefined });
  assert.deepStrictEqual(fallback.reviewLevels, { mixedBelow: 75, floor: 50 });
});

test("recommend ranks games sharing tags with a loved game highest", () => {
  const index = makeIndex([
    game("seed", { tags: ["story", "jrpg"] }),
    game("similar", { tags: ["story", "jrpg"] }),
    game("different", { tags: ["action", "roguelite"] })
  ]);
  const result = engine.recommend(index, { played: [{ id: "seed", feel: "loved" }] }, { limit: 1 });
  assert.deepStrictEqual(pickIds(result), ["similar"]);
  assert.strictEqual(result.warm, true);
});

test("recommend excludes a played game or skipped game's whole edition lineage", () => {
  const makeGames = () => [
    game("orig", { series: "test", preferred: "remaster", platforms: ["ps2"] }),
    game("remaster", { series: "test", of: "orig", platforms: ["switch"] }),
    game("other", {})
  ];

  let result = engine.recommend(
    makeIndex(makeGames()),
    { played: [{ id: "orig", feel: "loved" }] },
    { limit: 5 }
  );
  assert.deepStrictEqual(pickIds(result), ["other"]);

  result = engine.recommend(
    makeIndex(makeGames()),
    { played: [{ id: "remaster", feel: "loved" }] },
    { limit: 5 }
  );
  assert.deepStrictEqual(pickIds(result), ["other"]);

  result = engine.recommend(makeIndex(makeGames()), { skipped: ["remaster"] }, { limit: 5 });
  assert.deepStrictEqual(pickIds(result), ["other"]);
});

test("recommend shows the preferred edition, the original when asked, or the playable one", () => {
  const makeGames = () => [
    game("orig", {
      preferred: "remaster",
      platforms: ["ps2"],
      review: { score: 40, source: "Test" }
    }),
    game("remaster", {
      of: "orig",
      platforms: ["switch"],
      review: { score: 90, source: "Test" }
    }),
    game("other", {})
  ];

  let index = makeIndex(makeGames());
  assert.strictEqual(index.review.orig, 40);
  assert.strictEqual(index.review.remaster, 90);

  let result = engine.recommend(index, {}, { limit: 5 });
  assert.deepStrictEqual(pickIds(result).sort(), ["other", "remaster"]);
  assert.strictEqual(result.eligible, 2);
  const preferredPick = result.picks.find((pick) => pick.game.id === "remaster");

  result = engine.recommend(index, { preferOriginal: true }, { limit: 5 });
  assert.deepStrictEqual(pickIds(result).sort(), ["orig", "other"]);
  const originalPick = result.picks.find((pick) => pick.game.id === "orig");
  assert.ok(Math.abs(preferredPick.score - originalPick.score - 0.4) < 1e-9);

  result = engine.recommend(index, { machines: ["ps2"] }, { limit: 5 });
  assert.deepStrictEqual(pickIds(result), ["orig"]);
  assert.strictEqual(result.eligible, 1);

  result = engine.recommend(index, { machines: ["switch"] }, { limit: 5 });
  assert.deepStrictEqual(pickIds(result), ["remaster"]);

  result = engine.recommend(
    index,
    { machines: ["switch"], preferOriginal: true },
    { limit: 5 }
  );
  assert.deepStrictEqual(pickIds(result), ["remaster"]);
});

test("recommend restricts Steam Deck to deck-rated games", () => {
  const index = makeIndex([
    game("verified", { platforms: ["pc"], deck: 3 }),
    game("playable", { platforms: ["pc"], deck: 2 }),
    game("unrated", { platforms: ["pc"] }),
    game("console", { platforms: ["switch"] })
  ]);
  const result = engine.recommend(index, { machines: ["steamdeck"] }, { limit: 9 });

  assert.deepStrictEqual(pickIds(result).sort(), ["playable", "verified"]);
  assert.strictEqual(result.eligible, 2);
  result.picks.forEach((pick) => {
    assert.ok(pick.game.deck === 2 || pick.game.deck === 3);
    assert.deepStrictEqual(pick.on, [
      { machine: "steamdeck", via: null, deck: pick.game.deck }
    ]);
  });
});

test("recommend hides ports from other machines when homeOnly is on", () => {
  const index = makeIndex([
    game("snes-ported", { platforms: ["snes", "gba"] }),
    game("gba-native", { platforms: ["gba"] }),
    game("mixed-living", { platforms: ["pc", "snes"] }),
    game("override-home", { platforms: ["pc", "snes"], home: ["pc"] }),
    game("deck-home-snes", { platforms: ["pc", "snes"], home: ["snes"], deck: 3 }),
    game("deck-home-pc", { platforms: ["pc"], home: ["pc"], deck: 3 })
  ]);

  assert.deepStrictEqual(index.home["snes-ported"], ["snes"]);
  assert.deepStrictEqual(index.home["mixed-living"], ["snes"]);
  assert.deepStrictEqual(index.home["override-home"], ["pc"]);

  let result = engine.recommend(
    index,
    { machines: ["gba"], home: true },
    { limit: 9 }
  );
  assert.deepStrictEqual(pickIds(result), ["gba-native"]);

  result = engine.recommend(
    index,
    { machines: ["gba"], home: false },
    { limit: 9 }
  );
  assert.deepStrictEqual(pickIds(result).sort(), ["gba-native", "snes-ported"]);

  result = engine.recommend(
    index,
    { machines: ["snes"], home: true },
    { limit: 9 }
  );
  assert.deepStrictEqual(
    pickIds(result).sort(),
    ["deck-home-snes", "mixed-living", "snes-ported"]
  );

  result = engine.recommend(
    index,
    { machines: ["pc"], home: true },
    { limit: 9 }
  );
  assert.deepStrictEqual(pickIds(result).sort(), ["deck-home-pc", "override-home"]);

  result = engine.recommend(
    index,
    { machines: ["steamdeck"], home: true },
    { limit: 9 }
  );
  assert.deepStrictEqual(pickIds(result), ["deck-home-pc"]);

  result = engine.recommend(index, { machines: [], home: true }, { limit: 9 });
  assert.deepStrictEqual(
    pickIds(result).sort(),
    [
      "deck-home-pc",
      "deck-home-snes",
      "gba-native",
      "mixed-living",
      "override-home",
      "snes-ported"
    ]
  );

  const livingOnly = makeIndex([game("living-only", { platforms: ["pc", "switch"] })]);
  assert.deepStrictEqual(livingOnly.home["living-only"], ["pc", "switch"]);
});

test("recommend's nativeOnly excludes backward-compatible games", () => {
  const index = makeIndex([game("ps4-game", { platforms: ["ps4"] })]);

  let result = engine.recommend(index, { machines: ["ps5"] }, { limit: 5 });
  assert.deepStrictEqual(pickIds(result), ["ps4-game"]);
  assert.deepStrictEqual(result.picks[0].on, [{ machine: "ps5", via: "ps4" }]);

  result = engine.recommend(index, { machines: ["ps5"], native: true }, { limit: 5 });
  assert.deepStrictEqual(pickIds(result), []);
  assert.strictEqual(result.eligible, 0);

  result = engine.recommend(index, { machines: [], native: true }, { limit: 5 });
  assert.deepStrictEqual(pickIds(result), ["ps4-game"]);
  assert.deepStrictEqual(result.picks[0].on, [{ machine: "ps4", via: null }]);
});

test("fan translations are hidden by default and carry a small penalty when shown", () => {
  const index = makeIndex([
    game("retail", { tags: ["story"] }),
    game("patched", { tags: ["story"], fan: true })
  ]);

  let result = engine.recommend(index, {}, { limit: 5 });
  assert.deepStrictEqual(pickIds(result), ["retail"]);

  result = engine.recommend(index, { fan: true }, { limit: 5 });
  assert.deepStrictEqual(pickIds(result).sort(), ["patched", "retail"]);
  const retail = result.picks.find((pick) => pick.game.id === "retail");
  const patched = result.picks.find((pick) => pick.game.id === "patched");
  // Pinned to the current fan weight so unintentional tuning shows up here.
  assert.ok(Math.abs(retail.score - patched.score - 0.08) < 1e-9);
});

test("a mood puts matching games first even when another fits history better", () => {
  const index = makeIndex([
    game("seed", { tags: ["story", "jrpg"] }),
    game("matched", {
      tags: [
        "cozy", "filler-1", "filler-2", "filler-3", "filler-4",
        "filler-5", "filler-6", "filler-7"
      ]
    }),
    game("familiar", { tags: ["story", "jrpg"] })
  ]);
  const result = engine.recommend(
    index,
    { played: [{ id: "seed", feel: "loved" }], moods: ["cozy"] },
    { limit: 2 }
  );

  assert.deepStrictEqual(pickIds(result), ["matched", "familiar"]);
  assert.strictEqual(result.picks[0].moodMatch, true);
  assert.strictEqual(result.picks[1].moodMatch, false);
  assert.ok(result.picks[0].score < result.picks[1].score);
  assert.deepStrictEqual(result.picks[0].why.moods, ["cozy"]);
});

test("a mood pulls harder than played history in the blended profile", () => {
  const index = makeIndex([
    game("seed", { tags: ["story"] }),
    game("story-cozy", { title: "Alpha Story Cozy", tags: ["story", "cozy", "filler"] }),
    game("cozy-only", { title: "Zeta Cozy", tags: ["cozy"], origin: "other" })
  ]);
  const result = engine.recommend(
    index,
    { played: [{ id: "seed", feel: "loved" }], moods: ["cozy"] },
    { limit: 2 }
  );
  assert.deepStrictEqual(pickIds(result), ["cozy-only", "story-cozy"]);
  assert.ok(result.picks[0].moodMatch && result.picks[1].moodMatch);
  assert.ok(result.picks[0].score > result.picks[1].score);
});

test("origin moods match Japanese games by default, Western games by origin, and neither for other", () => {
  const makeGames = () => [
    game("zeta-jp", { title: "Zeta JP" }),
    game("alpha-west", { title: "Alpha West", origin: "west" }),
    game("beta-other", { title: "Beta Other", origin: "other" })
  ];
  const index = makeIndex(makeGames());

  let result = engine.recommend(index, { moods: ["japanese"] }, { limit: 3 });
  assert.strictEqual(result.picks[0].game.id, "zeta-jp");
  assert.strictEqual(result.picks[0].moodMatch, true);
  const jpFlags = Object.fromEntries(
    result.picks.map((pick) => [pick.game.id, pick.moodMatch])
  );
  assert.strictEqual(jpFlags["zeta-jp"], true);
  assert.strictEqual(jpFlags["alpha-west"], false);
  assert.strictEqual(jpFlags["beta-other"], false);

  result = engine.recommend(index, { moods: ["western"] }, { limit: 3 });
  assert.strictEqual(result.picks[0].game.id, "alpha-west");
  assert.strictEqual(result.picks[0].moodMatch, true);
  const westFlags = Object.fromEntries(
    result.picks.map((pick) => [pick.game.id, pick.moodMatch])
  );
  assert.strictEqual(westFlags["alpha-west"], true);
  assert.strictEqual(westFlags["zeta-jp"], false);
  assert.strictEqual(westFlags["beta-other"], false);
});

test("something different favours games least like the played history and ignores moods", () => {
  const makeGames = () => [
    game("seed", { tags: ["story", "jrpg"] }),
    game("familiar", { tags: ["story", "jrpg"] }),
    game("novel", { tags: ["action", "roguelite"] })
  ];

  let result = engine.recommend(
    makeIndex(makeGames()),
    { played: [{ id: "seed", feel: "loved" }] },
    { limit: 1 }
  );
  assert.deepStrictEqual(pickIds(result), ["familiar"]);

  result = engine.recommend(
    makeIndex(makeGames()),
    { played: [{ id: "seed", feel: "loved" }], different: true },
    { limit: 1 }
  );
  assert.deepStrictEqual(pickIds(result), ["novel"]);
  assert.strictEqual(result.different, true);
  assert.strictEqual(result.picks[0].why.different, true);
  assert.deepStrictEqual(result.picks[0].why.because, []);

  const moodIndex = makeIndex([
    game("seed", { tags: ["story"] }),
    game("cozy", { tags: ["cozy"] }),
    game("other", { tags: ["action"] })
  ]);
  result = engine.recommend(
    moodIndex,
    { played: [{ id: "seed", feel: "loved" }], moods: ["cozy"], different: true },
    { limit: 3 }
  );
  result.picks.forEach((pick) => {
    assert.strictEqual(pick.moodMatch, false);
  });
});

test("a fine verdict shifts the profile less than a loved one and explains itself", () => {
  const makeGames = () => [
    game("a", { title: "Loved Choice", tags: ["story"] }),
    game("b", { title: "Fine Choice", tags: ["action"] }),
    game("a-like", { tags: ["story"] }),
    game("b-like", { tags: ["action"] }),
    game("mixed", { tags: ["story", "action"] })
  ];
  const index = makeIndex(makeGames());

  let result = engine.recommend(
    index,
    { played: [{ id: "a", feel: "loved" }, { id: "b", feel: "fine" }] },
    { limit: 1 }
  );
  assert.deepStrictEqual(pickIds(result), ["a-like"]);

  result = engine.recommend(
    index,
    { played: [{ id: "a", feel: "fine" }, { id: "b", feel: "loved" }] },
    { limit: 1 }
  );
  assert.deepStrictEqual(pickIds(result), ["b-like"]);

  const onlyLoved = engine.recommend(
    index,
    { played: [{ id: "a", feel: "loved" }] },
    { limit: 5 }
  );
  const withFine = engine.recommend(
    index,
    { played: [{ id: "a", feel: "loved" }, { id: "b", feel: "fine" }] },
    { limit: 5 }
  );
  const bLikeOnly = onlyLoved.picks.find((pick) => pick.game.id === "b-like");
  const bLikeFine = withFine.picks.find((pick) => pick.game.id === "b-like");
  assert.ok(bLikeOnly && bLikeFine);
  assert.ok(bLikeFine.score > bLikeOnly.score);

  const mixed = withFine.picks.find((pick) => pick.game.id === "mixed");
  assert.ok(mixed);
  assert.deepStrictEqual(mixed.why.because, [
    { title: "Loved Choice", feel: "loved" },
    { title: "Fine Choice", feel: "fine" }
  ]);
  assert.strictEqual(mixed.why.cold, false);
});

test("a bad verdict counts as played without shifting the taste profile", () => {
  const makeGames = () => [
    game("seed", { tags: ["story"] }),
    game("similar", { tags: ["story"] }),
    game("other", { tags: ["action"] })
  ];
  const index = makeIndex(makeGames());
  const bad = engine.recommend(index, { played: [{ id: "seed", feel: "bad" }] }, { limit: 5 });
  const skipped = engine.recommend(index, { skipped: ["seed"] }, { limit: 5 });

  assert.deepStrictEqual(
    bad.picks.map((pick) => [pick.game.id, pick.score]),
    skipped.picks.map((pick) => [pick.game.id, pick.score])
  );
  assert.strictEqual(bad.warm, false);
});

test("a disliked verdict pushes similar games away", () => {
  const index = makeIndex([
    game("seed", { tags: ["story", "jrpg"] }),
    game("similar", { title: "Alpha Similar", tags: ["story", "jrpg"] }),
    game("different", { title: "Zeta Different", tags: ["action", "roguelite"] })
  ]);
  const result = engine.recommend(
    index,
    { played: [{ id: "seed", feel: "disliked" }] },
    { limit: 2 }
  );

  assert.deepStrictEqual(pickIds(result), ["different", "similar"]);
  assert.ok(result.picks[1].score < result.picks[0].score);
  assert.strictEqual(result.warm, false);
});

test("the popularity slider leans towards famous or obscure games", () => {
  const index = makeIndex([
    game("obscure", { title: "Zeta Obscure", fame: 1 }),
    game("famous", { title: "Alpha Famous", fame: 4 })
  ]);

  let result = engine.recommend(index, { fame: 50 }, { limit: 2 });
  let byId = Object.fromEntries(result.picks.map((pick) => [pick.game.id, pick]));
  assert.deepStrictEqual(pickIds(result), ["famous", "obscure"]);
  assert.ok(Math.abs(byId.famous.score - byId.obscure.score) < 1e-12);

  result = engine.recommend(index, { fame: 100 }, { limit: 2 });
  byId = Object.fromEntries(result.picks.map((pick) => [pick.game.id, pick]));
  assert.deepStrictEqual(pickIds(result), ["famous", "obscure"]);
  assert.ok(Math.abs(byId.famous.score - byId.obscure.score - 0.4) < 1e-9);

  result = engine.recommend(index, { fame: 0 }, { limit: 2 });
  byId = Object.fromEntries(result.picks.map((pick) => [pick.game.id, pick]));
  assert.deepStrictEqual(pickIds(result), ["obscure", "famous"]);
  assert.ok(Math.abs(byId.obscure.score - byId.famous.score - 0.4) < 1e-9);
});

test("starter games get a nudge, stronger when there is no history", () => {
  const makeGames = () => [
    game("seed", { tags: ["cozy"] }),
    game("plain", {}),
    game("starter", { starter: true })
  ];

  let result = engine.recommend(makeIndex(makeGames()), {}, { limit: 2 });
  assert.deepStrictEqual(pickIds(result), ["starter", "plain"]);
  const coldGap =
    result.picks.find((pick) => pick.game.id === "starter").score -
    result.picks.find((pick) => pick.game.id === "plain").score;
  assert.ok(Math.abs(coldGap - 0.12) < 1e-9);

  result = engine.recommend(
    makeIndex(makeGames()),
    { played: [{ id: "seed", feel: "loved" }] },
    { limit: 2 }
  );
  assert.deepStrictEqual(pickIds(result), ["starter", "plain"]);
  const warmGap =
    result.picks.find((pick) => pick.game.id === "starter").score -
    result.picks.find((pick) => pick.game.id === "plain").score;
  assert.ok(Math.abs(warmGap - 0.02) < 1e-9);

  result = engine.recommend(makeIndex(makeGames()), { moods: ["cozy"] }, { limit: 3 });
  const moodGap =
    result.picks.find((pick) => pick.game.id === "starter").score -
    result.picks.find((pick) => pick.game.id === "plain").score;
  assert.ok(Math.abs(moodGap - 0.02) < 1e-9);
});

test("series are kept varied in the top three and across the list", () => {
  const games = [game("seed", { series: "seed", tags: ["story", "jrpg"] })];
  ["a1", "a2", "a3", "a4", "a5"].forEach((id) => {
    games.push(game(id, { series: "series-a", tags: ["story", "jrpg"] }));
  });
  ["b1", "c1", "d1", "e1"].forEach((id) => {
    games.push(game(id, { series: id[0], tags: ["action", "roguelite"] }));
  });
  const result = engine.recommend(
    makeIndex(games),
    { played: [{ id: "seed", feel: "loved" }] },
    { limit: 5 }
  );

  const seriesOf = (pick) => pick.game.series || pick.game.id;
  assert.strictEqual(result.picks.length, 5);
  assert.strictEqual(new Set(result.picks.slice(0, 3).map(seriesOf)).size, 3);
  const counts = {};
  result.picks.forEach((pick) => {
    const series = seriesOf(pick);
    counts[series] = (counts[series] || 0) + 1;
  });
  assert.ok((counts["series-a"] || 0) <= 2);
});

test("series variety never shortens the list", () => {
  const games = ["a1", "a2", "a3"].map((id) => game(id, { series: "only" }));
  const result = engine.recommend(makeIndex(games), {}, { limit: 3 });
  assert.deepStrictEqual(pickIds(result).sort(), ["a1", "a2", "a3"]);
});

test("a high-scoring series runner-up displaces a lower filler pick", () => {
  const games = [
    game("seed", { tags: ["story", "jrpg"] }),
    game("a1", { series: "A", tags: ["story", "jrpg"] }),
    game("a2", { series: "A", tags: ["story", "jrpg"] }),
    game("a3", { series: "A", tags: ["story", "jrpg"] }),
    game("b1", { series: "B", tags: ["action", "roguelite"] }),
    game("c1", { series: "C", tags: ["action", "roguelite"] }),
    game("d1", { series: "D", tags: ["action", "roguelite"] })
  ];
  const result = engine.recommend(
    makeIndex(games),
    { played: [{ id: "seed", feel: "loved" }] },
    { limit: 4 }
  );
  assert.deepStrictEqual(pickIds(result), ["a1", "b1", "c1", "a2"]);
});

test("moods still spread the top three across series when at least three match", () => {
  const games = [game("seed", { series: "A", tags: ["cozy", "story"] })];
  ["a1", "a2", "a3", "a4", "a5"].forEach((id) => {
    games.push(game(id, { series: "A", tags: ["cozy", "story"] }));
  });
  ["b1", "c1"].forEach((id) => {
    games.push(game(id, { series: id[0].toUpperCase(), tags: ["cozy", "action"] }));
  });
  const result = engine.recommend(
    makeIndex(games),
    { played: [{ id: "seed", feel: "loved" }], moods: ["cozy"] },
    { limit: 5 }
  );
  const seriesOf = (pick) => pick.game.series || pick.game.id;
  assert.strictEqual(result.picks.length, 5);
  assert.strictEqual(new Set(result.picks.slice(0, 3).map(seriesOf)).size, 3);
  result.picks.forEach((pick) => {
    assert.strictEqual(pick.moodMatch, true);
  });
});

test("series nudges favour loved series and penalise disliked or bad ones, except in different mode", () => {
  const makeGames = () => [
    game("seed", { series: "S", tags: ["story"] }),
    game("same", { title: "Zeta Same", series: "S", tags: ["action"] }),
    game("rival", { title: "Alpha Rival", series: "R", tags: ["action"] })
  ];

  let result = engine.recommend(
    makeIndex(makeGames()),
    { played: [{ id: "seed", feel: "loved" }] },
    { limit: 2 }
  );
  let byId = Object.fromEntries(result.picks.map((pick) => [pick.game.id, pick]));
  assert.strictEqual(result.picks[0].game.id, "same");
  assert.ok(Math.abs(byId.same.score - byId.rival.score - 0.08) < 1e-9);

  result = engine.recommend(
    makeIndex(makeGames()),
    { played: [{ id: "seed", feel: "disliked" }] },
    { limit: 2 }
  );
  byId = Object.fromEntries(result.picks.map((pick) => [pick.game.id, pick]));
  assert.strictEqual(result.picks[0].game.id, "rival");
  assert.ok(Math.abs(byId.rival.score - byId.same.score - 0.15) < 1e-9);

  result = engine.recommend(
    makeIndex(makeGames()),
    { played: [{ id: "seed", feel: "bad" }] },
    { limit: 2 }
  );
  byId = Object.fromEntries(result.picks.map((pick) => [pick.game.id, pick]));
  assert.strictEqual(result.picks[0].game.id, "rival");
  assert.ok(Math.abs(byId.rival.score - byId.same.score - 0.08) < 1e-9);

  result = engine.recommend(
    makeIndex(makeGames()),
    { played: [{ id: "seed", feel: "loved" }], different: true },
    { limit: 2 }
  );
  byId = Object.fromEntries(result.picks.map((pick) => [pick.game.id, pick]));
  assert.ok(Math.abs(byId.same.score - byId.rival.score) < 1e-12);
  assert.strictEqual(result.picks[0].game.id, "rival");
});

test("explain names the loved game and shared non-origin traits", () => {
  const index = makeIndex([
    game("loved", { title: "Loved RPG", tags: ["story", "jrpg"] }),
    game("pick", { title: "Pick RPG", tags: ["story", "jrpg"] })
  ]);
  const result = engine.recommend(index, { played: [{ id: "loved", feel: "loved" }] }, { limit: 1 });
  const why = result.picks[0].why;

  assert.deepStrictEqual(why.because, [{ title: "Loved RPG", feel: "loved" }]);
  assert.deepStrictEqual(why.like, ["Loved RPG"]);
  assert.ok(why.shared.includes("story"));
  assert.ok(why.shared.includes("jrpg"));
  assert.ok(!why.shared.includes("japanese"));
  assert.strictEqual(why.cold, false);
});

test("explain reports cold when nothing has been played or chosen", () => {
  const index = makeIndex([
    game("one", { tags: ["story"] }),
    game("two", { tags: ["action"] })
  ]);
  const result = engine.recommend(index, {}, { limit: 1 });
  const why = result.picks[0].why;

  assert.strictEqual(why.cold, true);
  assert.deepStrictEqual(why.because, []);
  assert.deepStrictEqual(why.like, []);
  assert.deepStrictEqual(why.moods, []);
});

test("real catalogue: default picks fill the list and exclude played lineages", () => {
  const index = engine.buildIndex(CATALOGUE);
  assert.ok(index.byId.ff6);
  assert.ok(index.byId["ff6-pixel-remaster"]);
  assert.strictEqual(index.baseOf["ff6-pixel-remaster"], "ff6");

  let result = engine.recommend(index, {}, { limit: 9 });
  assert.strictEqual(result.picks.length, 9);
  assert.strictEqual(new Set(pickIds(result)).size, 9);
  assert.strictEqual(
    new Set(result.picks.map((pick) => index.baseOf[pick.game.id])).size,
    9
  );

  result = engine.recommend(
    index,
    {
      played: [{ id: "ff6", feel: "loved" }],
      machines: ["pc"],
      length: "long"
    },
    { limit: 9 }
  );
  assert.strictEqual(result.picks.length, 9);
  result.picks.forEach((pick) => {
    assert.notStrictEqual(pick.game.id, "ff6");
    assert.notStrictEqual(pick.game.id, "ff6-pixel-remaster");
    assert.ok(pick.on.every((entry) => entry.machine === "pc"));
  });
});

test("real catalogue: Steam Deck only returns Valve-rated games", () => {
  const index = engine.buildIndex(CATALOGUE);
  const result = engine.recommend(index, { machines: ["steamdeck"] }, { limit: 12 });
  assert.strictEqual(result.picks.length, 12);
  result.picks.forEach((pick) => {
    assert.ok(pick.game.deck === 2 || pick.game.deck === 3);
    assert.deepStrictEqual(pick.on, [
      { machine: "steamdeck", via: null, deck: pick.game.deck }
    ]);
  });
});

test("real catalogue: PS5 picks are PS5 or backward-compatible PS4 games", () => {
  const index = engine.buildIndex(CATALOGUE);
  const result = engine.recommend(index, { machines: ["ps5"] }, { limit: 12 });
  assert.strictEqual(result.picks.length, 12);
  result.picks.forEach((pick) => {
    assert.ok(pick.on.every((entry) => entry.machine === "ps5"));
    assert.ok(
      pick.game.platforms.includes("ps5") || pick.game.platforms.includes("ps4")
    );
  });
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
  console.error(`Recommendation tests failed: ${failures} of ${tests.length} cases.`);
  process.exit(1);
}
console.log(`Recommendation tests passed: ${tests.length} cases.`);
