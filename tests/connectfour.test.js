// Run with: npm test, or node tests/connectfour.test.js   (FUZZ=n for more random games)
"use strict";
const C = require("../connectfour.js");
const { seeded } = require("playset/utils").random;

const { check, eq, done } = require("./check.js").suite();

/** A board from its rows, top first, like "...r...". Pieces settle as they would in play. */
const B = (...rows) => C.stateFor(".".repeat(7 * (6 - rows.length)) + rows.join(""));
/** Play columns from the start. */
function playCols(cols, state = C.initialState(), player = 1) {
  for (const c of cols) ({ state, player } = C.getNextState(state, player, c));
  return { state, player };
}

/* ---------- MinnieMax on its own: the app's search, with no page ---------- */
const MinnieMax = require("minnie-max");
// Before each search MinnieMax waits one timer tick, so a page can show its thinking orb.
// Here a zero-delay timer runs right away instead, as this file runs hundreds of searches.
const timer = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => (ms ? timer(fn, ms, ...args) : setImmediate(fn, ...args));
const rules = {
  getMoves: ({ state }) => C.getMoves(state),
  getNextState: ({ state, player, move }) => C.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => C.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => C.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
};
function search(state, player, movesAhead, extra = {}) {
  // Exactly movesAhead moves ahead, with no time limit, unless extra gives the effort a time.
  return new MinnieMax({ ...rules, maxMovesAhead: movesAhead, efforts: { medium: Infinity }, ...extra }).getScoredMoves(state, player);
}
const empties = (b) => b.split(".").length - 1;

/** Plain minimax with no pruning: the slow, obviously right answer. +1 win, 0 draw, -1 loss. */
function truth(state, player, memo) {
  const key = state.b + player;
  if (memo.has(key)) return memo.get(key);
  let v;
  if (state.w) v = state.w === C.symbolOf(player) ? 1 : -1;
  else if (C.isFull(state.b)) v = 0;
  else {
    v = -Infinity;
    for (let col = 0; col < 7; col++) {
      if (C.landing(state.b, col) < 0) continue;
      const n = C.getNextState(state, player, col);
      v = Math.max(v, -truth(n.state, n.player, memo));
    }
  }
  memo.set(key, v);
  return v;
}
const NAME = { 1: "win", 0: "draw", "-1": "lose" };
/** A score's meaning once the search has seen to the end: a win, a loss, or (anything else) a draw. */
const exact = (score) => (score >= C.WIN ? "win" : score <= -C.WIN ? "lose" : "draw");

(async () => {
  /* ---------- the board ---------- */
  eq("7 columns by 6 rows", [C.COLS, C.ROWS, C.initialState().b.length], [7, 6, 42]);
  eq("69 ways to make four", C.LINES.length, 69);
  eq("a piece drops to the bottom", C.landing(C.initialState().b, 3), 38);
  eq("and stacks", playCols([3, 3]).state.b.slice(28, 42), "...y......r...");
  eq("middle columns first", C.getMoves(C.initialState()), [3, 2, 4, 1, 5, 0, 6]);
  const full = playCols([0, 0, 0, 0, 0, 0]);
  eq("a full column can't take more", [C.landing(full.state.b, 0), C.getMoves(full.state).includes(0)], [-1, false]);
  eq("and dropping there changes nothing", C.getNextState(full.state, 1, 0).state, full.state);
  eq("turns alternate, red first", [playCols([]).player, playCols([3]).player, C.playerToMove(playCols([3]).state.b)], [1, 2, 2]);

  /* ---------- making four ---------- */
  eq("four across", playCols([0, 0, 1, 1, 2, 2, 3]).state.w, "r");
  eq("four up", playCols([0, 1, 0, 1, 0, 1, 0]).state.w, "r");
  eq("four on a rising diagonal", playCols([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]).state.w, "r");
  eq("four on a falling diagonal", playCols([6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]).state.w, "r");
  eq("yellow can win too", playCols([0, 1, 0, 1, 0, 1, 6, 1]).state.w, "y");
  eq("three isn't enough", playCols([0, 0, 1, 1, 2, 2]).state.w, "");
  check("a broken line isn't four", !playCols([0, 6, 1, 6, 3, 6, 4]).state.w);
  const won = playCols([0, 0, 1, 1, 2, 2, 3]);
  eq("no moves once someone has won", C.getMoves(won.state), []);
  eq("the four is found", C.foursOf(won.state.b, "r"), [[35, 36, 37, 38]]);
  // A full board with no four: columns filled in pairs so no line ever forms.
  let draw = { state: C.initialState(), player: 1 };
  for (const col of [0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 2, 3, 2, 3, 2, 3, 3, 2, 3, 2, 3, 2, 4, 5, 4, 5, 4, 5, 5, 4, 5, 4, 5, 4, 6, 6, 6, 6, 6, 6]) {
    draw = C.getNextState(draw.state, draw.player, col);
  }
  eq("a full board with no four is a draw", [C.isFull(draw.state.b), draw.state.w, C.isOver(draw.state)], [true, "", true]);
  eq("and scores nothing", C.getStateScore(draw.state, 1, 3), 0);

  /* ---------- boards set by hand, and saves ---------- */
  eq("pieces settle", C.settle("r" + ".".repeat(41)), ".".repeat(35) + "r......");
  eq("keeping their order in a column", C.settle("r......y" + ".".repeat(34)), ".".repeat(28) + "r......y......");
  eq("an edited four wins", B("rrrr...").w, "r");
  eq("both fours: called for red", B("rrrryyy", "yyyyrrr").w, "r");
  eq("garbage becomes a new board", C.normalize({ b: "nope" }), C.initialState());
  eq("null", C.normalize(null), C.initialState());
  eq("floating pieces settle", C.normalize({ b: "r" + ".".repeat(41) }).b, ".".repeat(35) + "r......");
  eq("the winner is worked out again", C.normalize({ b: ".".repeat(35) + "rrrr...", w: "y" }).w, "r");

  /* ---------- the scorer ---------- */
  check("the middle is worth more than the edge", C.promise(playCols([3]).state.b, "r") > C.promise(playCols([0]).state.b, "r"));
  check("three that could be four is worth more than two", C.promise(B("rrr...."). b, "r") > C.promise(B("rr.....").b, "r"));
  check("a blocked four is worth nothing", C.promise(B("rrry...").b, "r") < C.promise(B("rrr....").b, "r"));
  eq("a win scores WIN plus the moves left", C.getStateScore(won.state, 1, 3), C.WIN + 3);

  /* ---------- tactics ---------- */
  eq("takes a win in one", (await search(B("rrr.yy."), 1, 4))[0].move, 3);
  eq("blocks a win in one", (await search(B("rrr.yy."), 2, 4))[0].move, 3);
  eq("takes a win up the middle", (await search(B("...ry..", "...ry..", "...ry.."), 1, 4))[0].move, 3);
  // Red with two open ends on the bottom row: either side wins next turn, so yellow can't stop it.
  const open = await search(B("..rr.y."), 1, 5);
  eq("makes an open three (two threats at once)", [open[0].move === 1 || open[0].move === 4, C.outcome(open[0].score)], [true, "win"]);
  eq("and sees the loss coming for the other side", C.outcome((await search(B(".rrr.y."), 2, 4))[0].score), "lose");
  // Any win now must outscore every slower forced win.
  const both = await search(B("....y..", "y...y..", "rrr.y.."), 1, 5);
  const now = both.filter((m) => C.getNextState(B("....y..", "y...y..", "rrr.y.."), 1, m.move).state.w === "r");
  const later = both.filter((m) => !now.includes(m) && C.outcome(m.score) === "win");
  check("prefers the quicker win", now.length > 0 && later.every((m) => m.score < now[0].score), both);

  /* ---------- MinnieMax against the slow answer, from random positions near the end ---------- */
  const rand = seeded(11);
  const near = [];
  while (near.length < 40) {
    let { state, player } = { state: C.initialState(), player: 1 };
    while (!C.isOver(state) && empties(state.b) > 9) {
      const moves = C.getMoves(state);
      ({ state, player } = C.getNextState(state, player, moves[Math.floor(rand() * moves.length)]));
    }
    if (!C.isOver(state)) near.push({ state, player });
  }
  let wrong = 0, firstWrong = null;
  const memo = new Map();
  for (const { state, player } of near) {
    const scored = await search(state, player, empties(state.b));
    const ok = scored.every(({ move, score }) => {
      const n = C.getNextState(state, player, move);
      return exact(score) === NAME[-truth(n.state, n.player, memo)];
    });
    if (!ok) { wrong++; firstWrong = firstWrong || { b: state.b, player, scored }; }
  }
  eq("every move of " + near.length + " end-of-game positions scored right", wrong, 0);
  if (firstWrong) console.log(firstWrong);

  /* ---------- the app's settings ---------- */
  const started = Date.now();
  const opening = await search(C.initialState(), 1, 8, { efforts: { medium: 3000 } });
  check("8 moves ahead from the start is quick", opening.length === 7 && opening[0].depth === 8 && Date.now() - started < 3000, Date.now() - started);
  check("and opens near the middle, not on an edge", [2, 3, 4].includes(opening[0].move), opening[0].move);

  /* ---------- games ---------- */
  const games = Number(process.env.FUZZ) || 30;
  let lost = 0;
  for (let g = 0; g < games; g++) {
    const solverPlays = (g % 2) + 1;
    let state = C.initialState(), player = 1;
    while (!C.isOver(state)) {
      const moves = C.getMoves(state);
      const move = player === solverPlays
        ? (await search(state, player, 4))[0].move
        : moves[Math.floor(rand() * moves.length)];
      ({ state, player } = C.getNextState(state, player, move));
    }
    if (state.w !== C.symbolOf(solverPlays)) lost++;
  }
  eq("4 moves ahead, MinnieMax beats random play every time (" + games + " games)", lost, 0);

  {
    /* ---------- the last move, marked on the board ---------- */
    const G = require("../connectfour.js");
    let wrong = 0, found = 0, all = 0;
    for (let g = 0; g < 30; g++) {
      const history = [{ state: G.initialState(), player: 1 }];
      for (let k = 0; k < 60; k++) {
        const { state, player } = history[history.length - 1], moves = G.isOver(state) ? [] : G.getMoves(state, player);
        if (!moves.length) break;
        const m = moves[Math.floor(Math.random() * moves.length)], next = G.getNextState(state, player, m);
        history.push(next);
        const last = G.lastMove(history);
        all++;
        if (last === null || !(last === G.landing(state.b, m))) wrong++;
        else found++;
      }
    }
    eq("the last move is found in random games", wrong, 0);
    check("every time", found === all, { found, all });
    const start = { state: G.initialState(), player: 1 };
    eq("no last move in a new game", G.lastMove([start]), -1);
    eq("or when nothing changed", G.lastMove([start, start]), -1);
  }

  done();
})();
