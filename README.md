# Connect Four Trainer

1. Go here: https://bracketdash.github.io/connect-four/
2. Play the game as normal: tap a column to drop the next piece into it. Red goes first. Each piece falls down its column, and the last one dropped has a small mark. The arrow at the top right switches between normal and fast animations. (If your device is set to reduce motion, it just appears.)
3. See the best next move as a faint, ringed piece where it would land, with how the game will go: a forced win (and how soon), or which move holds out longest.
4. To match a game already in progress, tap Edit board, tap a column to add a piece and tap a piece to change it (red, yellow, gone), then tap Done. Pieces always rest on the ones below. Switch whose turn it is at any time and undo moves (on a phone, with the arrow beside whose turn it is).
5. Or play against MinnieMax: the control bar has a row for each player: P1 for Red (who moves first) and P2 for Yellow. Choose Low, Mid or High in one row and MinnieMax plays that side by itself, thinking that hard; Manual, the default, is you. The best move always shows on your turns (*Highlight best move*, under the rows, stays on): this is for finding good moves, not a replacement for the real game. Choose an effort in both rows to watch MinnieMax play itself.

## How it works

The suggestions come from [MinnieMax](https://github.com/bracketdash/minnie-max), which assumes both players play their best, so the suggested move is the one that holds up against the strongest reply. It gets about 1 second to think over a suggestion; when it plays a side, Low, Mid or High gives it about half a second, 1 second or 4.6 seconds, and it looks as many moves ahead as it can in that time. Beyond that it judges a board by the fours each player could still make, and by pieces in the middle column, which is part of the most fours.

## Built with

[MinnieMax](https://bracketdash.github.io/minnie-max/) does the thinking and draws the control bar, and [Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the help window and the light / dark / system switch. Playset's utils plugin moves between columns with the arrow keys and finds every four in a row. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `connectfour.js` (the rules) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/connectfour.test.js` checks that the last move is found in random games. It also checks the drops, every way to make four, boards set by hand and old saves, checks the look-ahead against a plain search to the end of the game, and plays random games. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
