/*
 * The played-game search box. No DOM in here, so it can be tested with Node.
 *
 * Each game is indexed by its title, its regional display name (na/eu) and its
 * search aliases (aka). Matching ranks exact title and regional-name hits above
 * alias hits, then prefix, word-start, substring and finally all-words matches.
 */
(function (root) {
  "use strict";

  function normalise(s) {
    return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/['\u2018\u2019\u02bc]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }

  function buildIndex(games) {
    return games.map(function (game) {
      var names = [{ text: game.title, alias: false }];
      if (game.na) names.push({ text: game.na, alias: false });
      if (game.eu) names.push({ text: game.eu, alias: false });
      if (game.aka) {
        game.aka.forEach(function (aka) { names.push({ text: aka, alias: true }); });
      }
      var seen = new Set();
      var hay = [];
      names.forEach(function (entry) {
        var n = normalise(entry.text);
        if (!n || seen.has(n)) return;
        seen.add(n);
        hay.push({ text: n, alias: entry.alias });
      });
      return { game: game, hay: hay };
    });
  }

  function findGames(index, query, taken) {
    var q = normalise(query);
    if (!q) return [];
    var words = q.split(" ");
    var found = [];
    index.forEach(function (entry) {
      var game = entry.game;
      if (taken && (typeof taken.has === "function"
        ? taken.has(game.id)
        : taken.indexOf(game.id) !== -1)) return;
      var best = Infinity;
      entry.hay.forEach(function (name) {
        var h = name.text;
        var rank;
        if (h === q) rank = 0;
        else if (h.startsWith(q)) rank = 1;
        else if ((" " + h).includes(" " + q)) rank = 2;
        else if (h.includes(q)) rank = 3;
        else if (words.length > 1 && words.every(function (w) { return h.includes(w); })) rank = 4;
        else return;
        if (name.alias) rank += 0.5; // aliases rank just below title and regional-name matches
        best = Math.min(best, rank);
      });
      if (best < Infinity) found.push({ game: game, rank: best });
    });
    found.sort(function (a, b) { return a.rank - b.rank || a.game.title.localeCompare(b.game.title); });
    return found.slice(0, 10).map(function (f) { return f.game; });
  }

  var api = {
    normalise: normalise,
    buildIndex: buildIndex,
    findGames: findGames
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RPGSearch = api;
})(this);
