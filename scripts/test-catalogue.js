#!/usr/bin/env node
/*
 * Loads catalogue.html through the shared DOM stub and runs the real
 * js/catalogue.js audit-page wiring in a Node VM.
 *
 * Run with: node scripts/test-catalogue.js
 */
"use strict";

const assert = require("assert");
const { bootPage, descendants } = require("./dom-stub.js");

function boot(options) {
  return bootPage(Object.assign({ html: "catalogue.html" }, options || {}));
}

function displayName(game) {
  if (!game.na && !game.eu) return game.title;
  return game.eu || game.title;
}

function isXboxBackCompat(game) {
  return !!game.note && game.note.toLowerCase().indexOf("xbox via backward compatibility") === 0;
}

function expectedEntries(data, platformKey) {
  return data.games.filter((game) => {
    if (platformKey === "steamdeck") return game.deck === 2 || game.deck === 3;
    return game.platforms.indexOf(platformKey) !== -1 &&
      !(platformKey === "xb1" && isXboxBackCompat(game));
  }).sort((a, b) => a.title.localeCompare(b.title));
}

function audioList(section) {
  return descendants(section, (node) => node.classList && node.classList.contains("audit-list"))[0] || null;
}

function visibleAuditTitle(item) {
  return item.children[0].childNodes[0].textContent;
}

function findItemByVisibleTitle(section, title) {
  const list = audioList(section);
  return list.children.find((item) => visibleAuditTitle(item) === title) || null;
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test("initial load renders summary, fame key, nav chips and collapsed sections", () => {
  const app = boot();
  const { document, window } = app;
  const data = window.RPG_DATA;

  assert.deepStrictEqual(app.scriptSources, ["js/games.js", "js/catalogue.js"]);
  assert.strictEqual(document.querySelector("#updated").textContent, data.updated);
  assert.strictEqual(document.querySelector("#version").textContent, data.version);
  assert.ok(document.querySelector("#audit-summary").textContent.startsWith(
    data.games.length + " games across " + data.platforms.length + " machines."
  ));
  const fameKey = document.querySelector("#fame-key");
  assert.strictEqual(fameKey.children.length, 4);
  [1, 2, 3, 4].forEach((level, index) => {
    assert.strictEqual(fameKey.children[index].children[0].textContent, data.fameLevels[level].label);
    assert.strictEqual(fameKey.children[index].children[1].textContent, data.fameLevels[level].blurb);
  });

  const nav = document.querySelector("#audit-nav");
  assert.strictEqual(nav.children.length, data.platforms.length);
  const main = document.querySelector("#audit");
  assert.strictEqual(main.children.length, data.platforms.length);
  data.platforms.forEach((platform, index) => {
    assert.strictEqual(nav.children[index].attributes.href, "#mach-" + platform.key);
    assert.strictEqual(nav.children[index].textContent, platform.short);
    assert.strictEqual(main.children[index].id, "mach-" + platform.key);
  });

  const firstKey = data.platforms[0].key;
  const firstSection = main.children[0];
  assert.strictEqual(firstSection.id, "mach-" + firstKey);
  const firstToggle = descendants(firstSection, (node) => node.classList && node.classList.contains("audit-toggle"))[0];
  assert.ok(firstToggle);
  assert.strictEqual(firstToggle.getAttribute("aria-expanded"), "false");
  const firstBody = document.getElementById("mach-" + firstKey + "-body");
  assert.ok(firstBody);
  assert.strictEqual(firstBody.hidden, true);
});

test("every machine lists exactly its expected games in title order and EU names", () => {
  const app = boot();
  const { document, window } = app;
  const data = window.RPG_DATA;
  let totalEntries = 0;
  let expectedFame = 0;
  let expectedReview = 0;
  let expectedDeck = 0;
  let expectedFan = 0;
  let expectedNotes = 0;
  let expectedRegions = 0;
  const mixedBelow = data.reviewLevels.mixedBelow;

  data.platforms.forEach((platform) => {
    const section = document.getElementById("mach-" + platform.key);
    assert.ok(section, "missing section for " + platform.key);
    const expected = expectedEntries(data, platform.key);
    totalEntries += expected.length;
    const list = audioList(section);
    if (!expected.length) {
      assert.strictEqual(list, null);
      assert.ok(descendants(section, (node) => node.classList && node.classList.contains("hint")).length > 0);
      return;
    }
    assert.ok(list, "missing list for " + platform.key);
    assert.strictEqual(list.children.length, expected.length);
    list.children.forEach((item, index) => {
      const game = expected[index];
      assert.strictEqual(visibleAuditTitle(item), displayName(game));
      if (data.fameLevels[game.fame]) expectedFame += 1;
      if (game.review && typeof game.review.score === "number" &&
          isFinite(game.review.score) && game.review.score >= 0 &&
          game.review.score <= 100 && game.review.score < mixedBelow) expectedReview += 1;
      if (game.deck === 2 || game.deck === 3) expectedDeck += 1;
      if (game.fan) expectedFan += 1;
      if (game.note) expectedNotes += 1;
      if (game.na || game.eu) expectedRegions += 1;
    });
  });

  assert.ok(totalEntries > 1000);
  const main = document.querySelector("#audit");
  const countClass = (name) => descendants(main, (node) =>
    node.classList && node.classList.contains(name)
  ).length;
  assert.strictEqual(countClass("fame-chip"), expectedFame);
  assert.strictEqual(countClass("review-chip"), expectedReview);
  assert.strictEqual(countClass("deck-chip"), expectedDeck);
  assert.strictEqual(countClass("fan-chip"), expectedFan);
  assert.strictEqual(countClass("audit-note"), expectedNotes);
  assert.strictEqual(countClass("region-mark"), expectedRegions);
  assert.strictEqual(
    countClass("audit-complete"),
    data.platforms.filter((platform) => platform.coverage === "complete").length
  );

  const xb1Excluded = data.games.filter((game) =>
    game.platforms.includes("xb1") && isXboxBackCompat(game)
  );
  assert.ok(xb1Excluded.length > 0);
  const xb1Titles = new Set(
    audioList(document.getElementById("mach-xb1")).children.map(visibleAuditTitle)
  );
  xb1Excluded.forEach((game) => {
    assert.ok(!xb1Titles.has(displayName(game)), "Xbox One list included " + game.id);
  });

  const deckSection = document.getElementById("mach-steamdeck");
  assert.ok(deckSection.textContent.includes("Only PC games Valve currently rates Steam Deck Verified or Playable"));
});

test("expand all, collapse all and individual toggles work", () => {
  const app = boot();
  const { document, window } = app;
  const data = window.RPG_DATA;
  const expandAll = document.querySelector("#expand-all");
  const collapseAll = document.querySelector("#collapse-all");

  expandAll.click();
  const toggles = document.querySelectorAll(".audit-toggle");
  assert.strictEqual(toggles.length, data.platforms.length);
  toggles.forEach((toggle) => {
    assert.strictEqual(toggle.getAttribute("aria-expanded"), "true");
    const body = document.getElementById(toggle.getAttribute("aria-controls"));
    assert.ok(body);
    assert.strictEqual(body.hidden, false);
  });

  collapseAll.click();
  toggles.forEach((toggle) => {
    assert.strictEqual(toggle.getAttribute("aria-expanded"), "false");
    const body = document.getElementById(toggle.getAttribute("aria-controls"));
    assert.strictEqual(body.hidden, true);
  });

  const firstToggle = toggles[0];
  const firstBody = document.getElementById(firstToggle.getAttribute("aria-controls"));
  firstToggle.click();
  assert.strictEqual(firstToggle.getAttribute("aria-expanded"), "true");
  assert.strictEqual(firstBody.hidden, false);
  firstToggle.click();
  assert.strictEqual(firstToggle.getAttribute("aria-expanded"), "false");
  assert.strictEqual(firstBody.hidden, true);
});

test("nav chips open a machine and a hash link opens it on load", () => {
  const app = boot();
  const { document } = app;
  const nav = document.querySelector("#audit-nav");
  const link = nav.children.find((node) => node.attributes.href === "#mach-snes");
  assert.ok(link);
  nav.fire("click", { target: link });
  const snesToggle = document
    .getElementById("mach-snes")
    .querySelector(".audit-toggle");
  assert.strictEqual(snesToggle.getAttribute("aria-expanded"), "true");
  assert.strictEqual(document.getElementById("mach-snes-body").hidden, false);

  const deep = boot({ hash: "#mach-psp" });
  assert.strictEqual(
    deep.document.getElementById("mach-psp").querySelector(".audit-toggle").getAttribute("aria-expanded"),
    "true"
  );
  assert.strictEqual(deep.document.getElementById("mach-psp-body").hidden, false);
  assert.strictEqual(
    deep.document.getElementById("mach-pc").querySelector(".audit-toggle").getAttribute("aria-expanded"),
    "false"
  );
});

test("the regional name toggle repaints, remembers and restores the choice", () => {
  const app = boot({ hash: "#mach-snes" });
  const { document, storage } = app;
  const snes = document.getElementById("mach-snes");
  assert.ok(findItemByVisibleTitle(snes, "Mystic Quest Legend"));

  const nameButtons = document.querySelectorAll(".name-opt");
  const naButton = nameButtons.find((button) => button.dataset.name === "na");
  const euButton = nameButtons.find((button) => button.dataset.name === "eu");
  assert.strictEqual(euButton.attributes["aria-pressed"], "true");
  assert.strictEqual(naButton.attributes["aria-pressed"], "false");
  naButton.click();
  assert.strictEqual(storage.getItem("which-rpg-names"), "na");
  assert.strictEqual(naButton.attributes["aria-pressed"], "true");
  assert.strictEqual(euButton.attributes["aria-pressed"], "false");
  const redrawn = document.getElementById("mach-snes");
  const item = findItemByVisibleTitle(redrawn, "Final Fantasy Mystic Quest");
  assert.ok(item);
  const mark = item.children[0].children.find((node) => node.classList.contains("region-mark"));
  assert.ok(mark);
  assert.strictEqual(mark.attributes.title, "Also known as Mystic Quest Legend in Europe");
  assert.strictEqual(mark.children.length, 2);
  assert.strictEqual(mark.children[0].attributes["aria-hidden"], "true");
  assert.strictEqual(mark.children[1].classList.contains("sr-only"), true);
  assert.ok(mark.children[1].textContent.includes("Also known as Mystic Quest Legend in Europe"));
  assert.strictEqual(document.getElementById("mach-snes-body").hidden, false);

  euButton.click();
  assert.strictEqual(storage.getItem("which-rpg-names"), "eu");
  assert.strictEqual(euButton.attributes["aria-pressed"], "true");
  assert.strictEqual(naButton.attributes["aria-pressed"], "false");
  const euAgain = document.getElementById("mach-snes");
  assert.ok(findItemByVisibleTitle(euAgain, "Mystic Quest Legend"));
  const itemAgain = findItemByVisibleTitle(euAgain, "Mystic Quest Legend");
  const markAgain = itemAgain.children[0].children.find((node) => node.classList.contains("region-mark"));
  assert.strictEqual(markAgain.attributes.title, "Also known as Final Fantasy Mystic Quest in North America");
  assert.strictEqual(document.getElementById("mach-snes-body").hidden, false);

  const restored = boot({
    hash: "#mach-snes",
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
  assert.ok(findItemByVisibleTitle(
    restored.document.getElementById("mach-snes"),
    "Final Fantasy Mystic Quest"
  ));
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
  console.error(`Catalogue page tests failed: ${failures} of ${tests.length} cases.`);
  process.exit(1);
}
console.log(`Catalogue page tests passed: ${tests.length} cases.`);
