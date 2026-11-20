# Connect 4

A dependency-free Connect 4 game: same-screen two-player, or four bot levels
ranging from deliberately beatable to a proof-search solver that cannot lose.

## Play

Open `index.html` in any modern browser. No build step, no server, no install.

## Bots

| Level | Behavior |
| --- | --- |
| Easy | Takes immediate wins, never blocks, otherwise loose random play. |
| Medium | Takes wins, usually blocks, shallow search with regular mistakes. |
| Hard | Takes wins, always blocks, deeper heuristic search, no mistakes. |
| Impossible | Bitboard negamax with alpha-beta, transposition table, forced-move pruning, and a solver-verified opening book. Does not lose. |

The Impossible bot uses solved-game theory (Allis/Allen 1988, Tromp 1995):
the first player wins with perfect play by opening in the center column.
The opening book avoids the known drawing stacks.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Markup, board, controls, inline SVG favicon |
| `style.css` | "The Archive" paper/tabletop theme |
| `game.js` | Game controller: state, rendering, scoring, undo/hints |
| `ai.js` | Bot engine: heuristic searcher + proof-search solver |
| `docs/ui-overhaul-spec.md` | Design spec that drove the current UI |

## License

MIT.
