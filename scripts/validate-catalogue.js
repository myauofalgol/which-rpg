#!/usr/bin/env node
/*
 * Validates the hand-curated catalogue in js/games.js.
 *
 * Run with: node scripts/validate-catalogue.js
 */
"use strict";

const path = require("path");

let search;
try {
  search = require(path.join(__dirname, "..", "js", "search.js"));
  if (!search || typeof search.normalise !== "function") {
    throw new Error("missing normalise export");
  }
} catch (error) {
  console.error(`Could not load js/search.js: ${error.message}`);
  process.exit(1);
}

const errors = [];

function fail(message) {
  errors.push(message);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isInteger(value) {
  return typeof value === "number" && Number.isInteger(value);
}

global.window = {};
try {
  require(path.join(__dirname, "..", "js", "games.js"));
} catch (error) {
  console.error(`Could not load js/games.js: ${error.message}`);
  process.exit(1);
}

const data = global.window.RPG_DATA;
if (!isPlainObject(data)) {
  console.error("js/games.js did not define window.RPG_DATA.");
  process.exit(1);
}

if (!isNonEmptyString(data.updated)) {
  fail("data.updated must be a non-empty string.");
} else if (!/^(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/.test(data.updated)) {
  fail('data.updated must use "Month YYYY" format.');
}
if (!isNonEmptyString(data.version) || !/^\d+\.\d+\.\d+$/.test(data.version)) {
  fail("data.version must use x.y.z format.");
}

const platformKeys = new Set();
if (!Array.isArray(data.platforms) || data.platforms.length === 0) {
  fail("data.platforms must be a non-empty array.");
} else {
  data.platforms.forEach((platform, index) => {
    const where = `platforms[${index}]`;
    if (!isPlainObject(platform)) {
      fail(`${where} must be an object.`);
      return;
    }
    if (!isNonEmptyString(platform.key)) {
      fail(`${where}.key must be a non-empty string.`);
    } else if (platformKeys.has(platform.key)) {
      fail(`Duplicate platform key "${platform.key}".`);
    } else {
      platformKeys.add(platform.key);
    }
    if (!isNonEmptyString(platform.label)) fail(`${where}.label must be a non-empty string.`);
    if (!isNonEmptyString(platform.short)) fail(`${where}.short must be a non-empty string.`);
    if (!["complete", "partial", "living"].includes(platform.coverage)) {
      fail(`${where}.coverage must be complete, partial or living.`);
    }
    if (!isInteger(platform.era)) fail(`${where}.era must be an integer.`);
  });
}

const tagKeys = new Set();
if (!isPlainObject(data.tags) || Object.keys(data.tags).length === 0) {
  fail("data.tags must be a non-empty object.");
} else {
  Object.keys(data.tags).forEach((key) => {
    const tag = data.tags[key];
    tagKeys.add(key);
    if (!isPlainObject(tag)) {
      fail(`tags["${key}"] must be an object.`);
      return;
    }
    if (!isNonEmptyString(tag.label)) fail(`tags["${key}"].label must be a non-empty string.`);
    if (tag.mood !== undefined && !isNonEmptyString(tag.mood)) fail(`tags["${key}"].mood must be a non-empty string.`);
    if (tag.group !== undefined && !isNonEmptyString(tag.group)) fail(`tags["${key}"].group must be a non-empty string.`);
  });
}

for (const level of [1, 2, 3, 4]) {
  if (!data.fameLevels || !isPlainObject(data.fameLevels[level])) {
    fail(`fameLevels[${level}] must be an object.`);
  } else {
    if (!isNonEmptyString(data.fameLevels[level].label)) {
      fail(`fameLevels[${level}].label must be a non-empty string.`);
    }
    if (!isNonEmptyString(data.fameLevels[level].blurb)) {
      fail(`fameLevels[${level}].blurb must be a non-empty string.`);
    }
  }
}

if (!isPlainObject(data.reviewLevels) ||
    typeof data.reviewLevels.mixedBelow !== "number" ||
    typeof data.reviewLevels.floor !== "number" ||
    !Number.isFinite(data.reviewLevels.mixedBelow) ||
    !Number.isFinite(data.reviewLevels.floor)) {
  fail("reviewLevels must define numeric mixedBelow and floor values.");
} else {
  if (data.reviewLevels.mixedBelow < 0 || data.reviewLevels.mixedBelow > 100) {
    fail("reviewLevels.mixedBelow must be from 0 to 100.");
  }
  if (data.reviewLevels.floor < 0 || data.reviewLevels.floor > 100) {
    fail("reviewLevels.floor must be from 0 to 100.");
  }
  if (data.reviewLevels.mixedBelow <= data.reviewLevels.floor) {
    fail("reviewLevels.mixedBelow must be greater than reviewLevels.floor.");
  }
  if (!isNonEmptyString(data.reviewLevels.mixedLabel)) {
    fail("reviewLevels.mixedLabel must be a non-empty string.");
  }
}

const usedPlatforms = new Set();
const usedTags = new Set();

if (!Array.isArray(data.games) || data.games.length === 0) {
  fail("data.games must be a non-empty array.");
} else {
  const ids = new Map();
  const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  data.games.forEach((game, index) => {
    const where = isPlainObject(game) && isNonEmptyString(game.id) ? game.id : `games[${index}]`;
    if (!isPlainObject(game)) {
      fail(`${where} must be an object.`);
      return;
    }

    if (!isNonEmptyString(game.id)) {
      fail(`${where}.id must be a non-empty string.`);
    } else if (!idPattern.test(game.id)) {
      fail(`${game.id}: id must be lowercase letters, numbers and hyphens only.`);
    } else if (ids.has(game.id)) {
      fail(`Duplicate game id "${game.id}".`);
    } else {
      ids.set(game.id, game);
    }

    if (!isNonEmptyString(game.title)) fail(`${where}: title must be a non-empty string.`);
    if (!isInteger(game.year) || game.year < 1900 || game.year > 2100) {
      fail(`${where}: year must be an integer between 1900 and 2100.`);
    }
    if (!isInteger(game.fame) || game.fame < 1 || game.fame > 4) {
      fail(`${where}: fame must be an integer from 1 to 4.`);
    }
    if (typeof game.hours !== "number" || !Number.isFinite(game.hours) || game.hours <= 0) {
      fail(`${where}: hours must be a positive number.`);
    }
    if (!isNonEmptyString(game.pitch)) fail(`${where}: pitch must be a non-empty string.`);

    if (game.origin !== undefined && !["west", "other"].includes(game.origin)) {
      fail(`${where}: origin must be "west" or "other".`);
    }
    if (game.deck !== undefined && game.deck !== 2 && game.deck !== 3) {
      fail(`${where}: deck must be 2 (Playable) or 3 (Verified).`);
    }
    if (game.starter !== undefined && typeof game.starter !== "boolean") {
      fail(`${where}: starter must be a boolean.`);
    }
    if (game.fan !== undefined && typeof game.fan !== "boolean") {
      fail(`${where}: fan must be a boolean.`);
    }
    if (game.series !== undefined && !isNonEmptyString(game.series)) {
      fail(`${where}: series must be a non-empty string.`);
    }
    if (game.note !== undefined && !isNonEmptyString(game.note)) {
      fail(`${where}: note must be a non-empty string.`);
    }
    if (game.na !== undefined) {
      if (!isNonEmptyString(game.na)) {
        fail(`${where}: na must be a non-empty string.`);
      } else if (!search.normalise(game.na)) {
        fail(`${where}: na "${game.na}" has no searchable characters.`);
      }
    }
    if (game.eu !== undefined) {
      if (!isNonEmptyString(game.eu)) {
        fail(`${where}: eu must be a non-empty string.`);
      } else if (!search.normalise(game.eu)) {
        fail(`${where}: eu "${game.eu}" has no searchable characters.`);
      }
    }
    if (game.of !== undefined && !isNonEmptyString(game.of)) {
      fail(`${where}: of must be a non-empty string.`);
    }
    if (game.preferred !== undefined && !isNonEmptyString(game.preferred)) {
      fail(`${where}: preferred must be a non-empty string.`);
    }

    if (!Array.isArray(game.platforms) || game.platforms.length === 0) {
      fail(`${where}: platforms must be a non-empty array.`);
    } else {
      const seen = new Set();
      game.platforms.forEach((key) => {
        if (!platformKeys.has(key)) fail(`${where}: unknown platform "${key}".`);
        if (key === "steamdeck") fail(`${where}: use the deck field instead of a steamdeck platform.`);
        if (seen.has(key)) fail(`${where}: duplicate platform "${key}".`);
        usedPlatforms.add(key);
        seen.add(key);
      });
      if (game.deck !== undefined) {
        if (!platformKeys.has("steamdeck")) {
          fail(`${where}: deck requires the "steamdeck" platform to be defined.`);
        }
        if (!game.platforms.includes("pc")) {
          fail(`${where}: deck must only be set on games with the "pc" platform.`);
        } else {
          usedPlatforms.add("steamdeck");
        }
      }
    }

    if (!Array.isArray(game.tags) || game.tags.length === 0) {
      fail(`${where}: tags must be a non-empty array.`);
    } else {
      const seen = new Set();
      game.tags.forEach((key) => {
        if (!tagKeys.has(key)) fail(`${where}: unknown tag "${key}".`);
        if (seen.has(key)) fail(`${where}: duplicate tag "${key}".`);
        usedTags.add(key);
        seen.add(key);
      });
    }

    if (game.aka !== undefined) {
      if (!Array.isArray(game.aka) || game.aka.length === 0) {
        fail(`${where}: aka must be a non-empty array.`);
      } else {
        const seen = new Set();
        const titleKey = isNonEmptyString(game.title) ? search.normalise(game.title) : "";
        const regionKeys = [];
        if (isNonEmptyString(game.na)) regionKeys.push(search.normalise(game.na));
        if (isNonEmptyString(game.eu)) regionKeys.push(search.normalise(game.eu));
        game.aka.forEach((alias) => {
          if (!isNonEmptyString(alias)) {
            fail(`${where}: aka entries must be non-empty strings.`);
            return;
          }
          const key = search.normalise(alias);
          if (!key) {
            fail(`${where}: alias "${alias}" has no searchable characters.`);
            return;
          }
          if (titleKey && key === titleKey) {
            fail(`${where}: alias "${alias}" duplicates the title.`);
          } else if (regionKeys.indexOf(key) !== -1) {
            fail(`${where}: alias "${alias}" duplicates a regional name.`);
          }
          if (seen.has(key)) {
            fail(`${where}: duplicate alias "${alias}".`);
          }
          seen.add(key);
        });
      }
    }

    if (game.home !== undefined) {
      if (!Array.isArray(game.home) || game.home.length === 0) {
        fail(`${where}: home must be a non-empty array.`);
      } else {
        const seen = new Set();
        game.home.forEach((key) => {
          if (!platformKeys.has(key)) {
            fail(`${where}: unknown home platform "${key}".`);
          } else if (!Array.isArray(game.platforms) || !game.platforms.includes(key)) {
            fail(`${where}: home platform "${key}" must also be in platforms.`);
          }
          if (seen.has(key)) fail(`${where}: duplicate home platform "${key}".`);
          seen.add(key);
        });
      }
    }

    if (game.review !== undefined) {
      if (!isPlainObject(game.review)) {
        fail(`${where}: review must be an object.`);
      } else {
        if (typeof game.review.score !== "number" ||
            !Number.isFinite(game.review.score) ||
            game.review.score < 0 ||
            game.review.score > 100) {
          fail(`${where}: review.score must be a number from 0 to 100.`);
        }
        if (!isNonEmptyString(game.review.source)) {
          fail(`${where}: review.source must be a non-empty string.`);
        }
      }
    }
  });

  data.games.forEach((game) => {
    if (!isPlainObject(game) || !isNonEmptyString(game.id)) return;
    for (const key of ["of", "preferred"]) {
      if (game[key] === undefined) continue;
      if (game[key] === game.id) {
        fail(`${game.id}: ${key} must not point to itself.`);
      } else if (!ids.has(game[key])) {
        fail(`${game.id}: ${key} references unknown game "${game[key]}".`);
      }
    }
    if (game.preferred !== undefined && ids.has(game.preferred)) {
      const preferred = ids.get(game.preferred);
      if (preferred.of !== game.id) {
        fail(`${game.id}: preferred "${game.preferred}" must set of "${game.id}".`);
      }
    }
    if (game.of !== undefined && ids.has(game.of)) {
      const base = ids.get(game.of);
      if ((base.series || "") !== (game.series || "")) {
        fail(`${game.id}: series must match its base game "${game.of}".`);
      }
      const seen = new Set([game.id]);
      let current = base;
      while (current && isNonEmptyString(current.of)) {
        if (seen.has(current.id)) {
          fail(`${game.id}: of chain loops back to "${current.id}".`);
          break;
        }
        seen.add(current.id);
        current = ids.get(current.of);
      }
    }
  });

  platformKeys.forEach((key) => {
    if (!usedPlatforms.has(key)) {
      fail(`platform "${key}" is defined but not used by any game.`);
    }
  });
  tagKeys.forEach((key) => {
    if (isPlainObject(data.tags[key]) && data.tags[key].group === "origin") return;
    if (!usedTags.has(key)) {
      fail(`tag "${key}" is defined but not used by any game.`);
    }
  });
}

if (errors.length > 0) {
  console.error(`Catalogue validation failed with ${errors.length} problem${errors.length === 1 ? "" : "s"}:`);
  errors.forEach((error) => console.error(`  - ${error}`));
  process.exit(1);
}

console.log(
  `Catalogue validation passed: ${data.games.length} games, ` +
  `${data.platforms.length} platforms, ${Object.keys(data.tags).length} tags.`
);
