#!/usr/bin/env node
/*
 * Loads index.html through the shared DOM stub and runs the real js/app.js
 * wiring in a Node VM, exercising search, state links, resets and the name
 * toggle without a browser.
 *
 * Run with: node scripts/test-app.js
 */
"use strict";

const assert = require("assert");
const { bootPage, inputsWithType } = require("./dom-stub.js");

function boot(options) {
  return bootPage(Object.assign({ html: "index.html" }, options || {}));
}

function singleGameData(overrides) {
  return {
    updated: "December 2026",
    version: "1.0.0",
    platforms: [{ key: "pc", label: "PC", short: "PC", coverage: "living", era: 1980 }],
    tags: {},
    fameLevels: {
      1: { label: "Deep cut", blurb: "a hidden gem" },
      2: { label: "Known to RPG fans", blurb: "a favourite" }
    },
    reviewLevels: { mixedBelow: 75, floor: 50, mixedLabel: "Mixed reception" },
    games: [Object.assign({
      id: "only",
      title: "Only Game",
      year: 2020,
      fame: 2,
      platforms: ["pc"],
      hours: 10,
      tags: [],
      pitch: "Test game."
    }, overrides || {})]
  };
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
  assert.strictEqual(
    document.querySelector("#machines").children.length +
      document.querySelector("#retro-machines").children.length,
    app.window.RPG_DATA.platforms.length
  );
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
    hash: "#p=bg3.l,dos2.l&m=pc,ps5&t=long&v=sci-fi&w=70&f=1&o=1"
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
  assert.strictEqual(document.querySelector("#version-status").textContent, "Original releases");
  assert.strictEqual(document.querySelector("#fan-status").textContent, "Included");
  assert.strictEqual(document.querySelector("#fame-status").textContent, "Leaning towards crowd-pleasers");
  assert.strictEqual(document.querySelector("#mood-status").textContent, "1 selected");
  assert.strictEqual(document.querySelector("#jump-top-pick").textContent, visiblePickTitle(document));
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
  const app = boot({
    storage: { "which-rpg-state": "p=bg3.l&m=pc,snes&o=1&f=1&v=story&w=80" }
  });
  const { document, location, storage } = app;
  assert.strictEqual(document.querySelector("#played-list").children.length, 1);
  assert.strictEqual(location.hash, "#p=bg3.l&m=pc,snes&o=1&f=1&v=story&w=80");
  const machineInputs = inputsWithType(document.querySelector("#machines"), "checkbox");
  assert.deepStrictEqual(
    machineInputs.filter((input) => input.checked).map((input) => input.value),
    ["pc"]
  );
  assert.strictEqual(document.querySelector("#more-machines").open, true);
  assert.strictEqual(document.querySelector("#more-machines-status").textContent, "1 selected");
  assert.strictEqual(document.querySelector("#version-status").textContent, "Original releases");
  assert.strictEqual(document.querySelector("#fan-status").textContent, "Included");
  assert.strictEqual(document.querySelector("#fame-status").textContent, "Leaning towards crowd-pleasers");
  assert.strictEqual(document.querySelector("#mood-status").textContent, "1 selected");

  document.querySelector("#reset").click();
  assert.strictEqual(document.querySelector("#played-list").children.length, 0);
  assert.strictEqual(location.hash, "");
  assert.strictEqual(storage.getItem("which-rpg-state"), null);
  const resetMachineInputs = inputsWithType(document.querySelector("#machines"), "checkbox");
  assert.deepStrictEqual(
    resetMachineInputs.filter((input) => input.checked).map((input) => input.value),
    []
  );
  assert.strictEqual(document.querySelector("#more-machines").open, false);
  assert.strictEqual(document.querySelector("#more-machines-status").textContent, "Optional");
  assert.strictEqual(document.querySelector("#version-status").textContent, "Modern editions");
  assert.strictEqual(document.querySelector("#fan-status").textContent, "Hidden");
  assert.strictEqual(document.querySelector("#fame-status").textContent, "An even mix");
  assert.strictEqual(document.querySelector("#mood-status").textContent, "None selected");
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

function visiblePickTitle(document) {
  const title = document.querySelectorAll(".pick-title")[0];
  return title ? title.childNodes[0].textContent : null;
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

test("optional controls collapse with live summaries and grouped machines", () => {
  const app = boot();
  const { document, window } = app;
  const data = window.RPG_DATA;
  const commonKeys = ["pc", "steamdeck", "ps5", "ps4", "xsx", "xb1", "switch2", "switch", "mobile"];
  const commonInputs = inputsWithType(document.querySelector("#machines"), "checkbox");
  assert.deepStrictEqual(
    Array.from(commonInputs, (input) => input.value).sort(),
    commonKeys.slice().sort()
  );
  const retroInputs = inputsWithType(document.querySelector("#retro-machines"), "checkbox");
  assert.deepStrictEqual(
    Array.from(retroInputs, (input) => input.value).sort(),
    Array.from(data.platforms, (platform) => platform.key)
      .filter((key) => !commonKeys.includes(key))
      .sort()
  );
  ["version-section", "fan-section", "fame-section", "mood-section"].forEach((id) => {
    const details = document.getElementById(id);
    assert.ok(details);
    assert.strictEqual(details.tagName, "DETAILS");
    assert.ok(!details.open);
  });
  assert.strictEqual(document.querySelector("#version-status").textContent, "Modern editions");
  assert.strictEqual(document.querySelector("#fan-status").textContent, "Hidden");
  assert.strictEqual(document.querySelector("#fame-status").textContent, "An even mix");
  assert.strictEqual(document.querySelector("#mood-status").textContent, "None selected");

  const more = document.querySelector("#more-machines");
  const moreStatus = document.querySelector("#more-machines-status");
  assert.strictEqual(more.open, false);
  let snesInput = retroInputs.find((input) => input.value === "snes");
  assert.ok(snesInput && !snesInput.checked);
  snesInput.checked = true;
  snesInput.fire("change");
  assert.strictEqual(more.open, true);
  assert.strictEqual(moreStatus.textContent, "1 selected");
  assert.ok(app.location.hash.includes("m=snes"));

  more.open = false;
  document.querySelectorAll(".name-opt").find((button) => button.dataset.name === "na").click();
  assert.strictEqual(more.open, false);
  assert.strictEqual(moreStatus.textContent, "1 selected");
  snesInput = inputsWithType(document.querySelector("#retro-machines"), "checkbox")
    .find((input) => input.value === "snes");
  assert.ok(snesInput.checked);
  snesInput.checked = false;
  snesInput.fire("change");
  assert.strictEqual(moreStatus.textContent, "Optional");
  assert.ok(!app.location.hash.includes("m=snes"));

  more.open = true;
  document.querySelectorAll(".name-opt").find((button) => button.dataset.name === "eu").click();
  assert.strictEqual(more.open, true);
  assert.strictEqual(moreStatus.textContent, "Optional");

  const retroBoxes = inputsWithType(document.querySelector("#retro-machines"), "checkbox");
  const snesBox = retroBoxes.find((input) => input.value === "snes");
  const gbaBox = retroBoxes.find((input) => input.value === "gba");
  snesBox.checked = true;
  snesBox.fire("change");
  gbaBox.checked = true;
  gbaBox.fire("change");
  assert.strictEqual(moreStatus.textContent, "2 selected");
  snesBox.checked = false;
  snesBox.fire("change");
  assert.strictEqual(moreStatus.textContent, "1 selected");
  gbaBox.checked = false;
  gbaBox.fire("change");
  assert.strictEqual(moreStatus.textContent, "Optional");

  const originalBox = document.querySelector("#prefer-original");
  originalBox.checked = true;
  originalBox.fire("change");
  assert.strictEqual(document.querySelector("#version-status").textContent, "Original releases");
  originalBox.checked = false;
  originalBox.fire("change");
  assert.strictEqual(document.querySelector("#version-status").textContent, "Modern editions");

  const fanBox = document.querySelector("#fan-toggle");
  fanBox.checked = true;
  fanBox.fire("change");
  assert.strictEqual(document.querySelector("#fan-status").textContent, "Included");
  fanBox.checked = false;
  fanBox.fire("change");
  assert.strictEqual(document.querySelector("#fan-status").textContent, "Hidden");

  const fame = document.querySelector("#fame-range");
  fame.value = "80";
  fame.fire("input");
  assert.strictEqual(document.querySelector("#fame-status").textContent, "Leaning towards crowd-pleasers");
  fame.value = "20";
  fame.fire("input");
  assert.strictEqual(document.querySelector("#fame-status").textContent, "Leaning towards hidden gems");
  fame.value = "50";
  fame.fire("input");
  assert.strictEqual(document.querySelector("#fame-status").textContent, "An even mix");

  const storyInput = inputsWithType(document.querySelector("#moods"), "checkbox")
    .find((input) => input.value === "story");
  const sciFiInput = inputsWithType(document.querySelector("#moods"), "checkbox")
    .find((input) => input.value === "sci-fi");
  assert.ok(storyInput && sciFiInput);
  storyInput.checked = true;
  storyInput.fire("change");
  assert.strictEqual(document.querySelector("#mood-status").textContent, "1 selected");
  sciFiInput.checked = true;
  sciFiInput.fire("change");
  assert.strictEqual(document.querySelector("#mood-status").textContent, "2 selected");
  storyInput.checked = false;
  storyInput.fire("change");
  assert.strictEqual(document.querySelector("#mood-status").textContent, "1 selected");
  sciFiInput.checked = false;
  sciFiInput.fire("change");
  assert.strictEqual(document.querySelector("#mood-status").textContent, "None selected");

  const jump = document.querySelector(".jump");
  const topPick = document.querySelector("#jump-top-pick");
  assert.strictEqual(topPick.textContent, visiblePickTitle(document));
  document.querySelector("#quick-add").children[0].click();
  assert.strictEqual(topPick.textContent, visiblePickTitle(document));
  jump.click();
  assert.strictEqual(document.activeElement && document.activeElement.id, "results");

  const linked = boot({ hash: "#m=snes" });
  assert.strictEqual(linked.document.querySelector("#more-machines").open, true);
  assert.strictEqual(linked.document.querySelector("#more-machines-status").textContent, "1 selected");
  const linkedSnes = inputsWithType(linked.document.querySelector("#retro-machines"), "checkbox")
    .find((input) => input.value === "snes");
  assert.ok(linkedSnes.checked);

  const moved = boot({ hash: "#m=snes" });
  const movedMore = moved.document.querySelector("#more-machines");
  assert.strictEqual(movedMore.open, true);
  movedMore.open = false;
  moved.location.hash = "#m=gba";
  moved.fireWindow("hashchange");
  assert.strictEqual(movedMore.open, true);
  assert.strictEqual(moved.document.querySelector("#more-machines-status").textContent, "1 selected");
  const movedGba = inputsWithType(moved.document.querySelector("#retro-machines"), "checkbox")
    .find((input) => input.value === "gba");
  assert.ok(movedGba.checked);
  moved.location.hash = "#";
  moved.fireWindow("hashchange");
  assert.strictEqual(movedMore.open, false);
  assert.strictEqual(moved.document.querySelector("#more-machines-status").textContent, "Optional");

  const renamed = boot({
    data: singleGameData({
      id: "renamed",
      title: "Renamed Game",
      na: "Renamed NA",
      eu: "Renamed EU"
    })
  });
  assert.strictEqual(renamed.document.querySelector("#jump-top-pick").textContent, "Renamed EU");
  assert.strictEqual(visiblePickTitle(renamed.document), "Renamed EU");
  renamed.document.querySelectorAll(".name-opt").find((button) => button.dataset.name === "na").click();
  assert.strictEqual(renamed.document.querySelector("#jump-top-pick").textContent, "Renamed NA");
  assert.strictEqual(visiblePickTitle(renamed.document), "Renamed NA");

  const empty = boot({
    hash: "#p=only.l",
    data: singleGameData({ title: "Solo Quest", fame: 1 })
  });
  assert.strictEqual(empty.document.querySelector("#jump-top-pick").textContent, "No matches");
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
