/*
 * Shared-link state codec. No DOM in here, so it can be tested with Node.
 *
 * The hash format is deliberately readable, with commas and full stops left
 * alone so links stay understandable:
 *   #p=bg3.l,dos2.l&m=pc,ps5&t=long&v=sci-fi
 */
(function (root) {
  "use strict";

  var FEEL_CODES = { loved: "l", fine: "f", bad: "b", disliked: "d" };
  var FEEL_BY_CODE = { l: "loved", f: "fine", b: "bad", d: "disliked" };

  function create() {
    return {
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
  }

  function reset(state) {
    Object.keys(state).forEach(function (key) { delete state[key]; });
    var fresh = create();
    Object.keys(fresh).forEach(function (key) { state[key] = fresh[key]; });
  }

  function apply(state, encoded, context) {
    var params = new URLSearchParams(encoded || "");
    var byId = context.byId || {};
    var machines = context.machines || [];
    var moods = context.moods || [];
    var lengths = context.lengths || [];

    var p = params.get("p");
    if (p) {
      p.split(",").forEach(function (pair) {
        var parts = pair.split(".");
        var id = parts[0];
        if (Object.prototype.hasOwnProperty.call(byId, id) &&
            !state.played.some(function (x) { return x.id === id; })) {
          var feel = Object.prototype.hasOwnProperty.call(FEEL_BY_CODE, parts[1])
            ? FEEL_BY_CODE[parts[1]]
            : "loved";
          state.played.push({ id: id, feel: feel });
        }
      });
    }

    var s = params.get("s");
    if (s) {
      s.split(",").forEach(function (id) {
        if (Object.prototype.hasOwnProperty.call(byId, id) &&
            state.skipped.indexOf(id) === -1 &&
            !state.played.some(function (x) { return x.id === id; })) {
          state.skipped.push(id);
        }
      });
    }

    var m = params.get("m");
    if (m) {
      var requested = m.split(",");
      state.machines = machines.filter(function (key) {
        return requested.indexOf(key) !== -1;
      });
    }

    if (params.get("n") === "1") state.native = true;
    if (params.get("h") === "1") state.home = true;
    if (params.get("d") === "1") state.different = true;
    if (params.get("o") === "1") state.preferOriginal = true;
    if (params.get("f") === "1") state.fan = true;

    var t = params.get("t");
    if (t && lengths.indexOf(t) !== -1) state.length = t;

    var v = params.get("v");
    if (v) {
      var seenMoods = new Set();
      state.moods = v.split(",").filter(function (key) {
        if (moods.indexOf(key) === -1 || seenMoods.has(key)) return false;
        seenMoods.add(key);
        return true;
      });
    }

    var w = params.get("w");
    if (w) {
      var n = Number(w);
      if (Number.isFinite(n) && n >= 0 && n <= 100) state.fame = n;
    }
  }

  function hasState(state) {
    return !!(state.played.length || state.skipped.length || state.machines.length ||
      state.native || state.home || state.different || state.preferOriginal ||
      state.fan || state.moods.length || state.length !== "any" || state.fame !== 50);
  }

  function encode(state) {
    var parts = [];
    if (state.played.length) {
      parts.push("p=" + state.played.map(function (x) {
        return x.id + "." + FEEL_CODES[x.feel];
      }).join(","));
    }
    if (state.skipped.length) parts.push("s=" + state.skipped.join(","));
    if (state.machines.length) parts.push("m=" + state.machines.join(","));
    if (state.native) parts.push("n=1");
    if (state.home) parts.push("h=1");
    if (state.different) parts.push("d=1");
    if (state.preferOriginal) parts.push("o=1");
    if (state.fan) parts.push("f=1");
    if (state.length !== "any") parts.push("t=" + state.length);
    if (state.moods.length) parts.push("v=" + state.moods.join(","));
    if (state.fame !== 50) parts.push("w=" + state.fame);
    return parts.join("&");
  }

  var api = {
    create: create,
    reset: reset,
    apply: apply,
    hasState: hasState,
    encode: encode
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RPGState = api;
})(this);
