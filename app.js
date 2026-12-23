const C = window.ConnectFour;
const STORAGE_KEY = "connectfourhelper";
const NEXT_PIECE = { ".": "r", r: "y", y: "." };
const COLOR_CLASS = { r: "ps-dot--red", y: "ps-dot--yellow" };

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");
const undoEl = document.getElementById("undo");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const clearEl = document.getElementById("clear");

let scores = null;   // every move with its score, best first, for the position shown
let cells = [];

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state: C.normalize(state), player: player === 2 ? 2 : 1 };
};

/** What the board shows: the game, or the board being edited. */
const shown = (minnie) => (minnie.editing ? { state: C.stateFor(minnie.editing.state.b), player: minnie.editing.player } : current(minnie));

/* ---------- the keyboard ---------- */

const keys = Playset.grid.keys(boardEl, {
  cells: () => cells,
  cols: C.COLS,
  // While playing, only the spots a piece would land in count, so left and right go from column to column.
  to: (i, e) => {
    if (minnie.editing) return;
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return -1;
    for (let c = (i % C.COLS) + step; c >= 0 && c < C.COLS; c += step) {
      const spot = C.landing(current(minnie).state.b, c);
      if (spot >= 0) return spot;
    }
    return i;
  },
});

/* ---------- drawing ---------- */

function buildBoard() {
  cells = Array.from({ length: C.SIZE }, (_, i) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "ps-plain spot";
    el.dataset.i = i;
    el.innerHTML = '<span class="ps-dot"></span>';
    boardEl.appendChild(el);
    return el;
  });
}

function render(minnie) {
  const { state, player } = shown(minnie);
  const symbol = C.symbolOf(player);
  const over = C.isOver(state);
  const won = new Set(state.w ? [].concat(...C.foursOf(state.b, state.w)) : []);
  const aiTurn = minnie.isAiTurn(); // MinnieMax is choosing its own move
  const live = !minnie.editing && !over && scores;
  const bestCol = live ? scores[0].move : -1;
  const landings = new Set();
  if (!minnie.editing && !over && !aiTurn) for (let c = 0; c < C.COLS; c++) { const i = C.landing(state.b, c); if (i >= 0) landings.add(i); }

  const last = minnie.editing ? -1 : C.lastMove(minnie.history);

  cells.forEach((el, i) => {
    const piece = state.b[i];
    const col = i % C.COLS;
    const row = Math.floor(i / C.COLS);
    const lands = landings.has(i);
    const best = lands && col === bestCol;
    const dot = el.firstChild;
    dot.className = "ps-dot" + (piece !== "." ? " " + COLOR_CLASS[piece] : best ? " ps-dot--ghost " + COLOR_CLASS[symbol] + " is-suggested" : "");
    dot.classList.toggle("is-won", won.has(i));
    el.classList.toggle("empty", piece === ".");
    el.classList.toggle("last", i === last);
    el.classList.toggle("best-column", col === bestCol);
    el.classList.toggle("dim", over && !!state.w && !won.has(i));
    // Taps anywhere in a column drop a piece there; the keyboard stops at the spot it lands.
    el.disabled = (over || aiTurn) && !minnie.editing;
    el.tabIndex = minnie.editing || lands ? 0 : -1;
    el.setAttribute("aria-disabled", String(!minnie.editing && !lands));
    let label = `Column ${col + 1}, row ${row + 1}: ` + (piece === "." ? "empty" : C.NAMES[piece]);
    if (minnie.editing) label += ", tap to change";
    else if (lands) label = `Column ${col + 1}: drop ${C.NAMES[symbol].toLowerCase()} here` + (best ? ", best move" : "");
    else if (i === last) label += ", last move";
    el.setAttribute("aria-label", label);
  });

  boardEl.classList.toggle("over", over);
  boardEl.classList.toggle("editing", !!minnie.editing);

  statusEl.classList.toggle("is-over", over);
  if (state.w) statusEl.textContent = `${C.NAMES[state.w]} wins!`;
  else if (over) statusEl.textContent = "It's a draw.";
  else statusEl.innerHTML = `<span class="ps-dot ${COLOR_CLASS[symbol]}"></span>${C.NAMES[symbol]} to move`;

  hintEl.textContent = hintText(minnie, player, over, !minnie.shouldShowBestMove(), aiTurn);
  undoEl.disabled = !minnie.canUndo();
  turnEl.textContent = C.NAMES[C.symbolOf(C.other(player))] + "'s turn instead";
  turnEl.disabled = aiTurn;
  editEl.textContent = minnie.editing ? "Done" : "Edit board";
  editEl.disabled = aiTurn;
  editEl.classList.toggle("ps-btn--primary", !!minnie.editing);
  clearEl.hidden = !minnie.editing;
  keys.keep();
}

function hintText(minnie, player, over, playing, aiTurn) {
  if (minnie.editing) return "Tap a column to add a piece, and tap a piece to change it: red, yellow, gone. Tap Done when the board matches yours.";
  if (over) return "Undo a move, edit the board or start a new game.";
  if (aiTurn) return `MinnieMax is choosing ${C.NAMES[C.symbolOf(player)]}'s move…`;
  if (playing) return "Your move: tap a column to drop a piece in it.";
  if (!scores) return "Thinking…";
  const me = C.NAMES[C.symbolOf(player)];
  const them = C.NAMES[C.symbolOf(C.other(player))];
  const { outcome, moves } = MinnieMax.readScore(scores[0], C.WIN);
  const mine = Math.ceil(moves / 2);
  if (outcome === "win") return mine === 1 ? `${me} wins by dropping a piece in the ringed spot.` : `Best move: the ringed spot. ${me} can force a win in ${mine} moves.`;
  if (outcome === "lose") return `${them} can force a win from here. The ringed spot holds out longest.`;
  return `Best move, looking ${scores[0].depth === 1 ? "1 move" : `${scores[0].depth} moves`} ahead: the ringed spot.`;
}

/* ---------- showing a move happen ---------- */

/** How many times normal speed to play: the switch in the header (speed.js, shared by all the apps). */
const rate = () => window.AnimationSpeed?.rate() ?? 1;
let seen = null;   // the last step drawn, so only a new move is animated
let falling = null; // the drop running now

/** Stop a piece on its way down: the board is up to date already, so it's just drawn where it lands. */
function stopMoving() {
  if (falling) falling.cancel();
}

/** Drop the last piece in from the top of its column. Only for a new move, not for Undo, editing or a reload. */
function animate(minnie) {
  const { history } = minnie;
  const now = history[history.length - 1], before = history[history.length - 2];
  minnie.minMoveTime = 700 / rate(); // MinnieMax's next move waits for this one to play out
  if (now === seen) return; // only a setting changed
  const isNew = !!before && before === seen;
  seen = now;
  stopMoving();
  if (!isNew || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const at = C.lastMove(history);
  if (at < 0) return; // the board was edited, or the turn handed over
  const spot = cells[at];
  const up = -(Math.floor(at / C.COLS) + 1) * spot.offsetHeight; // just above the board
  const y = (px, easing) => ({ transform: `translateY(${px}px)`, easing });
  // It speeds up as it falls, so a drop twice as deep doesn't take twice as long, and bounces a little.
  const drop = (falling = spot.firstChild.animate([
    y(up, "cubic-bezier(0.4, 0, 0.8, 0.5)"),
    { ...y(0, "ease-out"), offset: 0.72 },
    { ...y(up * 0.05, "ease-in"), offset: 0.86 },
    y(0),
  ], { duration: 230 * Math.sqrt(-up / spot.offsetHeight) }));
  drop.playbackRate = rate();
  spot.classList.add("landing"); // shows the empty hole until the piece gets there
  drop.onfinish = drop.oncancel = () => {
    if (falling === drop) falling = null;
    if (!falling || falling.effect.target !== spot.firstChild) spot.classList.remove("landing");
  };
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  render(minnie);
  minnie.getSuggestions().then((moves) => {
    if (!moves) return; // nothing to show, or the board has changed since
    scores = moves;
    render(minnie);
  });
}

/* ---------- moves and tools ---------- */

function play(minnie, col) {
  if (minnie.editing || minnie.isAiTurn()) return;
  const { state, player } = current(minnie);
  if (C.isOver(state) || C.landing(state.b, col) < 0) return;
  const next = C.getNextState(state, player, col);
  minnie.pushState(next.state, next.player); // onChange thinks about the new board
}

function editSpot(minnie, i) {
  const b = minnie.editing.state.b;
  const col = i % C.COLS;
  // A tap above a column's pieces adds one on top; a tap on a piece changes it.
  const at = b[i] === "." ? C.landing(b, col) : i;
  if (at < 0) return;
  minnie.editing.state.b = C.settle(b.slice(0, at) + NEXT_PIECE[b[at]] + b.slice(at + 1));
  render(minnie);
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  minnie.stopEditing(C.stateFor(minnie.editing.state.b));
}

buildBoard();

const minnie = new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  forceHighlight: "This helper is for finding good moves. It isn't a replacement for Connect 4, so the best move always shows. To play without it, get the real game.",
  initialState: C.initialState(),
  getMoves: ({ state }) => C.getMoves(state),
  getNextState: ({ state, player, move }) => C.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => C.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => C.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
  isValidState: ({ state }) => C.normalize(state).b === (state && state.b),
  onChange: ({ minnie }) => {
    think(minnie);
    animate(minnie);
  },
  onReady: ({ minnie }) => {
    boardEl.addEventListener("click", (e) => {
      const spot = e.target.closest(".spot");
      if (!spot) return;
      const i = Number(spot.dataset.i);
      if (minnie.editing) editSpot(minnie, i);
      else play(minnie, i % C.COLS);
    });
    undoEl.addEventListener("click", () => minnie.undo());
    turnEl.addEventListener("click", () => minnie.switchTurn());
    editEl.addEventListener("click", stopMoving);
    editEl.addEventListener("click", () => (minnie.editing ? stopEditing(minnie) : minnie.startEditing()));
    clearEl.addEventListener("click", () => {
      if (!minnie.editing) return;
      minnie.editing.state.b = ".".repeat(C.SIZE);
      render(minnie);
    });
    window.ConnectFourApp = {
      minnie, play,
      get scores() { return scores; },
      get editing() { return !!minnie.editing; },
    };
  },
});
