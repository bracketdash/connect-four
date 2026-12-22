const C = window.ConnectFour;
const STORAGE_KEY = "connectfourhelper";
const NEXT_PIECE = { ".": "r", r: "y", y: "." };
const COLOR_CLASS = { r: "ps-dot--red", y: "ps-dot--yellow" };

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const clearEl = document.getElementById("clear");

let scores = null;   // every move with its score, best first, for the position shown
let editing = null;  // { b, player, top, length } while the board is being edited
let cells = [];

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state: C.normalize(state), player: player === 2 ? 2 : 1 };
};

/** What the board shows: the game, or the board being edited. */
const shown = (minnie) => (editing ? { state: C.stateFor(editing.b), player: editing.player } : current(minnie));

/* ---------- the keyboard's place ---------- */

// A spot can't hold the keyboard's focus while it's disabled (once played, or on MinnieMax's
// turn), so the last one used with the keyboard is remembered, and gets the focus back.
let keyboardAt = null;
boardEl.addEventListener("keydown", (e) => { keyboardAt = e.target; });
document.addEventListener("focusin", (e) => { if (keyboardAt) keyboardAt = boardEl.contains(e.target) ? e.target : null; });
document.addEventListener("pointerdown", () => { keyboardAt = null; });

/** If the focus was lost from the board, give it to the nearest spot that can take it. */
function keepKeyboardPlace(els, cols) {
  const at = els.indexOf(keyboardAt);
  const now = document.activeElement;
  if (at < 0 || (now && now !== document.body && !now.disabled)) return;
  const far = (i) => Math.hypot(Math.floor(i / cols) - Math.floor(at / cols), (i % cols) - (at % cols));
  let to = -1;
  els.forEach((el, i) => { if (!el.disabled && el.tabIndex >= 0 && (to < 0 || far(i) < far(to))) to = i; });
  if (to >= 0) els[to].focus({ preventScroll: true });
}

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

/** What the best move's score means for the player making it, and how soon. */
function verdict(entry) {
  const kind = C.outcome(entry.score);
  // A win scores WIN plus the moves left unused, so the moves it took are what's left of the depth.
  const plies = kind === "even" ? 0 : entry.depth - (Math.abs(entry.score) - C.WIN);
  return { kind, plies };
}

function render(minnie) {
  const { state, player } = shown(minnie);
  const symbol = C.symbolOf(player);
  const over = C.isOver(state);
  const won = new Set(state.w ? [].concat(...C.foursOf(state.b, state.w)) : []);
  const aiTurn = !editing && minnie.isAiTurn(); // MinnieMax is choosing its own move
  const live = !editing && !over && scores && scores.length;
  const bestCol = live ? scores[0].move : -1;
  const landings = new Set();
  if (!editing && !over && !aiTurn) for (let c = 0; c < C.COLS; c++) { const i = C.landing(state.b, c); if (i >= 0) landings.add(i); }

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
    el.classList.toggle("best-column", col === bestCol);
    el.classList.toggle("dim", over && !!state.w && !won.has(i));
    // Taps anywhere in a column drop a piece there; the keyboard stops at the spot it lands.
    el.disabled = (over || aiTurn) && !editing;
    el.tabIndex = editing || lands ? 0 : -1;
    el.setAttribute("aria-disabled", String(!editing && !lands));
    let label = `Column ${col + 1}, row ${row + 1}: ` + (piece === "." ? "empty" : C.NAMES[piece]);
    if (editing) label += ", tap to change";
    else if (lands) label = `Column ${col + 1}: drop ${C.NAMES[symbol].toLowerCase()} here` + (best ? ", best move" : "");
    el.setAttribute("aria-label", label);
  });

  boardEl.classList.toggle("over", over);
  boardEl.classList.toggle("editing", !!editing);

  statusEl.classList.toggle("is-over", over);
  if (state.w) statusEl.textContent = `${C.NAMES[state.w]} wins!`;
  else if (over) statusEl.textContent = "It's a draw.";
  else statusEl.innerHTML = `<span class="ps-dot ${COLOR_CLASS[symbol]}"></span>${C.NAMES[symbol]} to move`;

  hintEl.textContent = hintText(player, over, !minnie.shouldShowBestMove(), aiTurn);
  turnEl.textContent = C.NAMES[C.symbolOf(C.other(player))] + "'s turn instead";
  turnEl.disabled = aiTurn;
  editEl.textContent = editing ? "Done" : "Edit board";
  editEl.disabled = aiTurn;
  editEl.classList.toggle("ps-btn--primary", !!editing);
  clearEl.hidden = !editing;
  keepKeyboardPlace(cells, C.COLS);
}

function hintText(player, over, playing, aiTurn) {
  if (editing) return "Tap a column to add a piece, and tap a piece to change it: red, yellow, gone. Tap Done when the board matches yours.";
  if (over) return "Undo a move, edit the board or start a new game.";
  if (aiTurn) return `MinnieMax is choosing ${C.NAMES[C.symbolOf(player)]}'s move…`;
  if (playing) return "Your move: tap a column to drop a piece in it.";
  if (!scores) return "Thinking…";
  if (!scores.length) return "";
  const me = C.NAMES[C.symbolOf(player)];
  const them = C.NAMES[C.symbolOf(C.other(player))];
  const { kind, plies } = verdict(scores[0]);
  const mine = Math.ceil(plies / 2);
  if (kind === "win") return mine === 1 ? `${me} wins by dropping a piece in the ringed spot.` : `Best move: the ringed spot. ${me} can force a win in ${mine} moves.`;
  if (kind === "lose") return `${them} can force a win from here. The ringed spot holds out longest.`;
  return `Best move, looking ${scores[0].depth === 1 ? "1 move" : `${scores[0].depth} moves`} ahead: the ringed spot.`;
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  render(minnie);
  if (editing || !minnie.shouldShowBestMove()) return; // "Highlight best move" is off, or MinnieMax is to move
  const { state, player } = current(minnie);
  if (C.isOver(state)) return;
  minnie.getScoredMoves(state, player).then((scored) => {
    if (!scored || editing || !minnie.shouldShowBestMove()) return; // the board changed while it was waiting to think
    scores = scored;
    render(minnie);
  });
}

/* ---------- moves and tools ---------- */

function play(minnie, col) {
  if (editing || minnie.isAiTurn()) return;
  const { state, player } = current(minnie);
  if (C.isOver(state) || C.landing(state.b, col) < 0) return;
  const next = C.getNextState(state, player, col);
  minnie.pushState(next.state, next.player); // onChange thinks about the new board
}

/** Hand the turn to the other player without moving anything. */
function switchTurn(minnie) {
  if (editing) {
    editing.player = C.other(editing.player);
    return render(minnie);
  }
  const { state, player } = current(minnie);
  minnie.replaceState(state, C.other(player));
}

function startEditing(minnie) {
  const { state, player } = current(minnie);
  editing = { b: state.b, player, top: minnie.getState(), length: minnie.history.length };
  think(minnie);
}

/** Change one spot while editing; pieces always rest on the ones below. */
function editSpot(minnie, i) {
  const b = editing.b;
  const col = i % C.COLS;
  // A tap above a column's pieces adds one on top; a tap on a piece changes it.
  const at = b[i] === "." ? C.landing(b, col) : i;
  if (at < 0) return;
  editing.b = C.settle(b.slice(0, at) + NEXT_PIECE[b[at]] + b.slice(at + 1));
  render(minnie);
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  const { b, player } = editing;
  const { state } = current(minnie);
  editing = null;
  const next = C.stateFor(b);
  if (next.b !== state.b) minnie.pushState(next, player);
  else minnie.replaceState(state, player); // maybe a new turn; either way the game carries on
}

/** Arrow keys: across the columns while playing, around the board while editing. */
function moveFocus(minnie, e) {
  const i = cells.indexOf(e.target);
  if (i < 0) return;
  let to;
  if (editing) {
    to = Playset.grid.arrow(i, e.key, C.COLS, C.ROWS);
  } else {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const { state } = current(minnie);
    const step = e.key === "ArrowLeft" ? -1 : 1;
    to = i;
    for (let c = (i % C.COLS) + step; c >= 0 && c < C.COLS; c += step) {
      const spot = C.landing(state.b, c);
      if (spot >= 0) { to = spot; break; }
    }
  }
  if (to < 0) return;
  e.preventDefault();
  if (to !== i) cells[to].focus();
}

buildBoard();

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  initialState: C.initialState(),
  getMoves: ({ state }) => C.getMoves(state),
  getNextState: ({ state, player, move }) => C.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => C.getStateScore(state, player, movesRemaining),
  // While the board is being edited the game waits, so MinnieMax doesn't move and drop the edit.
  isGameOver: ({ state }) => !!editing || C.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
  isValidState: ({ state }) => C.normalize(state).b === (state && state.b),
  onChange: ({ minnie }) => {
    // Undo and New Game drop an unfinished edit; changing how far to think keeps it.
    if (editing && (minnie.history.length !== editing.length || minnie.getState() !== editing.top)) editing = null;
    think(minnie);
  },
  onReady: ({ minnie }) => {
    boardEl.addEventListener("click", (e) => {
      const spot = e.target.closest(".spot");
      if (!spot) return;
      const i = Number(spot.dataset.i);
      if (editing) editSpot(minnie, i);
      else play(minnie, i % C.COLS);
    });
    boardEl.addEventListener("keydown", (e) => moveFocus(minnie, e));
    turnEl.addEventListener("click", () => switchTurn(minnie));
    editEl.addEventListener("click", () => (editing ? stopEditing(minnie) : startEditing(minnie)));
    clearEl.addEventListener("click", () => {
      if (!editing) return;
      editing.b = ".".repeat(C.SIZE);
      render(minnie);
    });
    window.ConnectFourApp = {
      minnie, play, switchTurn,
      get scores() { return scores; },
      get editing() { return !!editing; },
    };
  },
});
