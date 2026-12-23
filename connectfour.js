/* Connect Four rules and scoring for MinnieMax, shared by the page and the tests.
 *
 * A state is { b, w }:
 *   b  the board, 7 columns by 6 rows, row by row from the top: "." empty, "r" red, "y" yellow
 *   w  the winner, "r" or "y", or "" while nobody has won
 * Player 1 plays red and moves first; player 2 plays yellow. A move is a column, 0 to 6:
 * the piece drops to the lowest empty spot in it.
 *
 * A win scores WIN plus the moves left to look ahead, so a sooner win scores higher. A
 * position the search stops short of scores by the fours each player could still make,
 * and by pieces in the middle column, which is part of the most fours.
 */
(function (root) {
  "use strict";

  const Grid = typeof Playset !== "undefined" ? Playset.grid : require("playset/utils").grid;

  const COLS = 7;
  const ROWS = 6;
  const SIZE = COLS * ROWS;
  const WIN = 1000;
  const SYMBOLS = { 1: "r", 2: "y" };
  const NAMES = { r: "Red", y: "Yellow" };
  /** Middle columns first: good moves come up sooner, so the search prunes more. */
  const ORDER = [3, 2, 4, 1, 5, 0, 6];
  /** What a four with 1, 2 or 3 of your pieces (and none of theirs) is worth. */
  const FOUR_WEIGHTS = [0, 1, 5, 25];
  const MIDDLE = 3;

  const LINES = Grid.lines(4, COLS, ROWS); // all 69 fours
  /** For each spot, the fours through it: a new piece can only finish one of these. */
  const LINES_THROUGH = Array.from({ length: SIZE }, (_, i) => LINES.filter((line) => line.includes(i)));

  const symbolOf = (player) => SYMBOLS[player];
  const other = (player) => (player === 1 ? 2 : 1);

  function initialState() {
    return { b: ".".repeat(SIZE), w: "" };
  }

  const isFull = (b) => b.indexOf(".") === -1;
  const isOver = (state) => !!state.w || isFull(state.b);

  /** Where a piece dropped in `col` lands, or -1 when the column is full. */
  function landing(b, col) {
    for (let r = ROWS - 1; r >= 0; r--) if (b[r * COLS + col] === ".") return r * COLS + col;
    return -1;
  }

  function getMoves(state) {
    if (isOver(state)) return [];
    return ORDER.filter((col) => state.b[col] === ".");
  }

  /** Does the piece at spot i finish a four? */
  function makesFour(b, i) {
    const s = b[i];
    return LINES_THROUGH[i].some((line) => b[line[0]] === s && b[line[1]] === s && b[line[2]] === s && b[line[3]] === s);
  }

  function getNextState(state, player, col) {
    if (isOver(state)) return { state, player };
    const i = landing(state.b, col);
    if (i < 0) return { state, player };
    const s = symbolOf(player);
    const b = state.b.slice(0, i) + s + state.b.slice(i + 1);
    return { state: { b, w: makesFour(b, i) ? s : "" }, player: other(player) };
  }

  /** The fours a symbol has made. */
  function foursOf(b, s) {
    return LINES.filter((line) => line.every((i) => b[i] === s));
  }

  /** Whose turn it is on a board, counting pieces (red moves first). */
  function playerToMove(b) {
    let r = 0, y = 0;
    for (const c of b) { if (c === "r") r++; else if (c === "y") y++; }
    return r > y ? 2 : 1;
  }

  /** Let every piece drop to the bottom of its column, keeping their order. */
  function settle(b) {
    const out = Array(SIZE).fill(".");
    for (let c = 0; c < COLS; c++) {
      let r = ROWS - 1;
      for (let from = ROWS - 1; from >= 0; from--) {
        const p = b[from * COLS + c];
        if (p !== ".") out[r-- * COLS + c] = p;
      }
    }
    return out.join("");
  }

  /** A state for a board set by hand: pieces settled, and the winner worked out. */
  function stateFor(b) {
    const board = settle(b);
    const r = foursOf(board, "r").length > 0;
    const y = foursOf(board, "y").length > 0;
    // Both can't happen in play, only on an edited board; call it for red.
    return { b: board, w: r ? "r" : y ? "y" : "" };
  }

  /** A saved state from an older or broken copy: keep what makes sense, or start fresh. */
  function normalize(state) {
    if (!state || typeof state !== "object") return initialState();
    const ok = typeof state.b === "string" && state.b.length === SIZE && /^[.ry]+$/.test(state.b);
    return ok ? stateFor(state.b) : initialState();
  }

  /** How promising the board looks for one symbol: fours they could still make, and the middle. */
  function promise(b, s) {
    let score = 0;
    for (const line of LINES) {
      let mine = 0, theirs = 0;
      for (const i of line) {
        if (b[i] === s) mine++;
        else if (b[i] !== ".") theirs++;
      }
      if (!theirs) score += FOUR_WEIGHTS[mine];
    }
    for (let r = 0; r < ROWS; r++) if (b[r * COLS + MIDDLE] === s) score += 3;
    return score;
  }

  /** MinnieMax's scorer: what the position is worth to `player`. */
  function getStateScore(state, player, movesRemaining) {
    const s = symbolOf(player);
    if (state.w) return state.w === s ? WIN + movesRemaining : 0;
    if (isFull(state.b)) return 0;
    return promise(state.b, s);
  }

  /** What a score from MinnieMax means for the player it was asked for. */
  function outcome(score) {
    if (score >= WIN) return "win";
    if (score <= -WIN) return "lose";
    return "even";
  }

  /**
   * The spot the last piece landed on, to mark it on the board. -1 when there isn't one
   * to show: a new game, or a board that was edited.
   */
  function lastMove(history) {
    const [before, now] = history.length > 1 ? history.slice(-2) : [];
    if (!before) return -1;
    const state = normalize(before.state);
    const col = getMoves(state).find((m) => getNextState(state, before.player, m).state.b === now.state.b);
    return col === undefined ? -1 : landing(state.b, col);
  }

  const api = {
    COLS, ROWS, SIZE, WIN, NAMES, LINES, initialState, isFull, isOver, landing, getMoves, getNextState,
    makesFour, foursOf, playerToMove, settle, stateFor, normalize, promise, getStateScore, outcome,
    symbolOf, other, lastMove,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ConnectFour = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
