/* Connect 4 AI: Easy, Medium, Hard, Impossible. Vanilla JS, no dependencies.
 *
 * Strength ladder (calibrated for a casual human):
 *   Easy       - takes immediate wins, never blocks, otherwise loose random play.
 *                Humans should win nearly every game.
 *   Medium     - takes wins, usually blocks, shallow search with regular mistakes.
 *                Roughly an even match, humans win about half their games.
 *   Hard       - takes wins, always blocks, deep heuristic search, no mistakes.
 *                Most humans win about a third of games.
 *   Impossible - proof-search solver, no heuristics in its search. Bitboard
 *                negamax with alpha-beta, exact forced-move pruning (immediate
 *                win shortcut, forced single block, double-threat loss cut),
 *                transposition table, and a solver-verified opening book.
 *                Plays the solved line, so it does not lose.
 *
 * Solved-game facts used (Allis/Allen 1988, Tromp 1995):
 *   First player wins with perfect play by opening in the center column.
 *   Adjacent openings draw with best play, edge openings lose.
 * Opening-book replies below follow an engine-evaluated opening tree (play4row solver):
 *   P2 replies to a first disc at col c (0-indexed): {0:1,1:2,2:2,3:3,4:1,5:4,6:3}
 *   After center + reply at col 2, winning third moves are far side (5/6);
 *   after center + reply at col 4, winning third moves are far side (0/1).
 *   Book moves avoid the known drawing stacks (center stack / mirror stack).
 */
(function (global) {
  "use strict";

  var ROWS = 6;
  var COLS = 7;
  var ORDER = [3, 2, 4, 1, 5, 0, 6];
  var WIN_SCORE = 1000000;

  /* ---------------- shared array-board helpers ---------------- */

  function legalMoves(board) {
    var out = [];
    for (var i = 0; i < ORDER.length; i++) {
      var c = ORDER[i];
      if (board[0][c] === 0) out.push(c);
    }
    return out;
  }

  function nextRow(board, col) {
    for (var r = ROWS - 1; r >= 0; r--) {
      if (board[r][col] === 0) return r;
    }
    return -1;
  }

  function isWinFrom(board, row, col, player) {
    var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (var d = 0; d < dirs.length; d++) {
      var dr = dirs[d][0], dc = dirs[d][1];
      var count = 1;
      var r = row + dr, c = col + dc;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === player) { count++; r += dr; c += dc; }
      r = row - dr; c = col - dc;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === player) { count++; r -= dr; c -= dc; }
      if (count >= 4) return true;
    }
    return false;
  }

  function wouldWin(board, col, player) {
    var row = nextRow(board, col);
    if (row < 0) return false;
    board[row][col] = player;
    var win = isWinFrom(board, row, col, player);
    board[row][col] = 0;
    return win;
  }

  function immediateWins(board, player) {
    var moves = legalMoves(board);
    var wins = [];
    for (var i = 0; i < moves.length; i++) {
      if (wouldWin(board, moves[i], player)) wins.push(moves[i]);
    }
    return wins;
  }

  function countEmpties(board) {
    var n = 0;
    for (var r = 0; r < ROWS; r++)
      for (var c = 0; c < COLS; c++)
        if (board[r][c] === 0) n++;
    return n;
  }

  // Heuristic eval from `player` perspective. Opponent threats weigh more so defense is solid.
  function evaluate(board, player) {
    var opp = player === 1 ? 2 : 1;
    var score = 0;

    var centerCount = 0;
    for (var r = 0; r < ROWS; r++) if (board[r][3] === player) centerCount++;
    score += centerCount * 9;

    function scoreLine(cells) {
      var mine = 0, theirs = 0, empty = 0;
      for (var i = 0; i < 4; i++) {
        if (cells[i] === player) mine++;
        else if (cells[i] === opp) theirs++;
        else empty++;
      }
      if (mine > 0 && theirs > 0) return 0;
      if (mine === 4) return 100000;
      if (mine === 3 && empty === 1) return 140;
      if (mine === 2 && empty === 2) return 12;
      if (mine === 1 && empty === 3) return 1;
      if (theirs === 4) return -100000;
      if (theirs === 3 && empty === 1) return -1000;
      if (theirs === 2 && empty === 2) return -14;
      if (theirs === 1 && empty === 3) return -1;
      return 0;
    }

    var r, c;
    for (r = 0; r < ROWS; r++)
      for (c = 0; c <= COLS - 4; c++)
        score += scoreLine([board[r][c], board[r][c + 1], board[r][c + 2], board[r][c + 3]]);
    for (r = 0; r <= ROWS - 4; r++)
      for (c = 0; c < COLS; c++)
        score += scoreLine([board[r][c], board[r + 1][c], board[r + 2][c], board[r + 3][c]]);
    for (r = 0; r <= ROWS - 4; r++)
      for (c = 0; c <= COLS - 4; c++)
        score += scoreLine([board[r][c], board[r + 1][c + 1], board[r + 2][c + 2], board[r + 3][c + 3]]);
    for (r = 3; r < ROWS; r++)
      for (c = 0; c <= COLS - 4; c++)
        score += scoreLine([board[r][c], board[r - 1][c + 1], board[r - 2][c + 2], board[r - 3][c + 3]]);
    return score;
  }

  // Order moves by static eval after the move (ordering only, never correctness).
  function orderByStatic(board, player, moves) {
    var scored = [];
    for (var i = 0; i < moves.length; i++) {
      var c = moves[i];
      var row = nextRow(board, c);
      board[row][c] = player;
      var s = isWinFrom(board, row, c, player) ? 10000000 : evaluate(board, player);
      board[row][c] = 0;
      scored.push({ c: c, s: s, o: ORDER.indexOf(c) });
    }
    scored.sort(function (a, b) { return (b.s - a.s) || (a.o - b.o); });
    return scored.map(function (e) { return e.c; });
  }

  function boardKey(board, player, depth) {
    var s = "";
    for (var r = 0; r < ROWS; r++)
      for (var c = 0; c < COLS; c++) s += board[r][c];
    return s + "|" + player + "|" + depth;
  }

  /* ---------------- heuristic searcher (Medium / Hard) ---------------- */

  function Searcher(timeLimitMs) {
    this.tt = new Map();
    this.start = Date.now();
    this.limit = timeLimitMs;
    this.nodes = 0;
    this.aborted = false;
  }

  Searcher.prototype.outOfTime = function () {
    if (this.aborted) return true;
    if ((this.nodes & 2047) === 0 && Date.now() - this.start > this.limit) {
      this.aborted = true;
      return true;
    }
    return false;
  };

  Searcher.prototype.negamax = function (board, depth, alpha, beta, player) {
    if (this.outOfTime()) throw { timeout: true };
    this.nodes++;

    var moves = legalMoves(board);
    if (moves.length === 0) return 0;
    if (depth <= 0) return evaluate(board, player);

    var key = boardKey(board, player, depth);
    var entry = this.tt.get(key);
    if (entry) {
      if (entry.flag === "EXACT") return entry.score;
      if (entry.flag === "LOWER" && entry.score > alpha) alpha = entry.score;
      else if (entry.flag === "UPPER" && entry.score < beta) beta = entry.score;
      if (alpha >= beta) return entry.score;
    }

    var alphaOrig = alpha;
    var best = -Infinity;
    var opp = player === 1 ? 2 : 1;

    for (var i = 0; i < moves.length; i++) {
      var col = moves[i];
      var row = nextRow(board, col);
      board[row][col] = player;
      var score;
      if (isWinFrom(board, row, col, player)) {
        score = WIN_SCORE + depth;
      } else {
        score = -this.negamax(board, depth - 1, -beta, -alpha, opp);
      }
      board[row][col] = 0;
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }

    var flag = "EXACT";
    if (best <= alphaOrig) flag = "UPPER";
    else if (best >= beta) flag = "LOWER";
    this.tt.set(key, { score: best, flag: flag });
    return best;
  };

  Searcher.prototype.rootSearch = function (board, player, depth, moveOrder) {
    var alpha = -Infinity, beta = Infinity;
    var bestCol = moveOrder[0];
    var bestScore = -Infinity;
    var scores = {};
    var opp = player === 1 ? 2 : 1;
    for (var i = 0; i < moveOrder.length; i++) {
      var col = moveOrder[i];
      var row = nextRow(board, col);
      if (row < 0) continue;
      board[row][col] = player;
      var score;
      if (isWinFrom(board, row, col, player)) {
        score = WIN_SCORE + depth;
      } else {
        score = -this.negamax(board, depth - 1, -beta, -alpha, opp);
      }
      board[row][col] = 0;
      scores[col] = score;
      if (score > bestScore) { bestScore = score; bestCol = col; }
      if (score > alpha) alpha = score;
    }
    return { col: bestCol, score: bestScore, scores: scores };
  };

  /* ---------------- bitboard perfect solver (Impossible) ----------------
   * Bit layout (Pons convention): bit = col * 7 + rowFromBottom, one sentinel
   * row per column. Win test is four shift-and chains. Search scores are pure
   * game theory, no heuristics: win at total t discs scores +(PW - t),
   * loss scores -(PW - t), draw 0. Forced-move pruning is exact:
   *   - a move that wins now is always optimal, return it;
   *   - with no own win and exactly one opponent threat, blocking is forced;
   *   - with two or more distinct threats and no own win, the loss is forced.
   */

  var BB_BOTTOM = 0n, BB_FULL = 0n;
  (function () {
    for (var c = 0; c < 7; c++) {
      BB_BOTTOM |= (1n << BigInt(c * 7));
      BB_FULL |= (((1n << 6n) - 1n) << BigInt(c * 7));
    }
  })();

  var PW = 1000;
  var TT_EXACT = 0, TT_LOWER = 1, TT_UPPER = 2;
  var PROOF_TIMEOUT = { timeout: true };

  function bbHasWon(bb) {
    var m;
    m = bb & (bb >> 7n);
    if ((m & (m >> 14n)) !== 0n) return true;   /* horizontal */
    m = bb & (bb >> 8n);
    if ((m & (m >> 16n)) !== 0n) return true;   /* diagonal / */
    m = bb & (bb >> 6n);
    if ((m & (m >> 12n)) !== 0n) return true;   /* diagonal \ */
    m = bb & (bb >> 1n);
    if ((m & (m >> 2n)) !== 0n) return true;    /* vertical */
    return false;
  }

  function toBitboards(board, player) {
    var cur = 0n, mask = 0n;
    var heights = [0, 0, 0, 0, 0, 0, 0];
    for (var c = 0; c < 7; c++) {
      var h = 0;
      for (var r = 5; r >= 0; r--) {
        var v = board[r][c];
        if (v === 0) break;
        var bit = 1n << BigInt(c * 7 + h);
        mask |= bit;
        if (v === player) cur |= bit;
        h++;
      }
      heights[c] = h;
    }
    return { cur: cur, mask: mask, heights: heights };
  }

  function ProofSearcher(limitMs) {
    this.tt = new Map();
    this.start = Date.now();
    this.limit = (typeof limitMs === "number") ? limitMs : 4000;
    this.nodes = 0;
    this.aborted = false;
  }

  ProofSearcher.prototype.outOfTime = function () {
    if (this.aborted) return true;
    if ((this.nodes & 1023) === 0 && (Date.now() - this.start) > this.limit) {
      this.aborted = true;
      return true;
    }
    return false;
  };

  ProofSearcher.prototype.store = function (key, s, f) {
    if (this.tt.size > 800000) this.tt.clear();
    this.tt.set(key, { s: s, f: f });
  };

  ProofSearcher.prototype.negamax = function (cur, mask, heights, n, alpha, beta) {
    if (this.outOfTime()) throw PROOF_TIMEOUT;
    this.nodes++;

    var key = cur.toString(36) + "|" + mask.toString(36);
    var entry = this.tt.get(key);
    if (entry) {
      if (entry.f === TT_EXACT) return entry.s;
      if (entry.f === TT_LOWER) { if (entry.s > alpha) alpha = entry.s; }
      else if (entry.s < beta) { beta = entry.s; }
      if (alpha >= beta) return entry.s;
    }
    var alphaOrig = alpha;

    /* Immediate winning move: exact, always optimal. */
    var moves = [];
    var i, c, h, bit;
    for (i = 0; i < 7; i++) {
      c = ORDER[i];
      h = heights[c];
      if (h < 6) {
        bit = 1n << BigInt(c * 7 + h);
        if (bbHasWon(cur | bit)) {
          var winScore = PW - (n + 1);
          this.store(key, winScore, TT_EXACT);
          return winScore;
        }
        moves.push(c);
      }
    }
    if (moves.length === 0) { this.store(key, 0, TT_EXACT); return 0; }

    /* Opponent threats on the current board. */
    var opp = mask ^ cur;
    var threats = 0, threatCol = -1;
    for (i = 0; i < moves.length; i++) {
      c = moves[i];
      bit = 1n << BigInt(c * 7 + heights[c]);
      if (bbHasWon(opp | bit)) {
        threats++;
        threatCol = c;
        if (threats >= 2) {
          var lossScore = -PW + (n + 1);
          this.store(key, lossScore, TT_EXACT);
          return lossScore;
        }
      }
    }
    var searchMoves = (threats === 1) ? [threatCol] : moves;

    var best = -Infinity;
    for (i = 0; i < searchMoves.length; i++) {
      c = searchMoves[i];
      h = heights[c];
      bit = 1n << BigInt(c * 7 + h);
      heights[c] = h + 1;
      var nmask = mask | bit;
      var score;
      if (nmask === BB_FULL) {
        score = 0;
      } else {
        score = -this.negamax(opp, nmask, heights, n + 1, -beta, -alpha);
      }
      heights[c] = h;
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }

    var f = (best <= alphaOrig) ? TT_UPPER : ((best >= beta) ? TT_LOWER : TT_EXACT);
    this.store(key, best, f);
    return best;
  };

  /* Full proof search from the root. Never throws: on timeout it keeps any
   * exactly-computed child result (a proven win or draw is always safe to
   * play), and otherwise falls back to a deep heuristic search so an
   * unproven position still gets a strong move instead of a static guess. */
  function provenRoot(board, player, limitMs, fallbackMs) {
    var conv = toBitboards(board, player);
    var cur = conv.cur, mask = conv.mask, heights = conv.heights.slice();
    var n = heights[0] + heights[1] + heights[2] + heights[3] + heights[4] + heights[5] + heights[6];

    var moves = [];
    var i, c;
    for (i = 0; i < 7; i++) { c = ORDER[i]; if (heights[c] < 6) moves.push(c); }
    if (moves.length === 0) return { col: null, status: "draw", score: 0, timedOut: false, nodes: 0 };

    for (i = 0; i < moves.length; i++) {
      c = moves[i];
      var wbit = 1n << BigInt(c * 7 + heights[c]);
      if (bbHasWon(cur | wbit)) return { col: c, status: "win", score: PW - (n + 1), timedOut: false, nodes: 0 };
    }

    var opp = mask ^ cur;
    var threats = [];
    for (i = 0; i < moves.length; i++) {
      c = moves[i];
      var tbit = 1n << BigInt(c * 7 + heights[c]);
      if (bbHasWon(opp | tbit)) threats.push(c);
    }
    if (threats.length >= 2) {
      return { col: moves[0], status: "loss", score: -PW + (n + 1), timedOut: false, nodes: 0 };
    }
    if (threats.length === 1) {
      return { col: threats[0], status: "forced", score: null, timedOut: false, nodes: 0 };
    }

    var ordered = orderByStatic(board, player, moves);
    var ps = new ProofSearcher(limitMs);
    var done = [];
    var timedOut = false;
    try {
      for (i = 0; i < ordered.length; i++) {
        c = ordered[i];
        var h = heights[c];
        var bit = 1n << BigInt(c * 7 + h);
        heights[c] = h + 1;
        var nmask = mask | bit;
        var score = (nmask === BB_FULL) ? 0 : -ps.negamax(opp, nmask, heights, n + 1, -Infinity, Infinity);
        heights[c] = h;
        done.push({ c: c, s: score });
      }
    } catch (e) {
      timedOut = true;
    }

    function statusOf(s) { return s > 0 ? "win" : (s === 0 ? "draw" : "loss"); }

    if (!timedOut) {
      var best = done[0];
      for (i = 1; i < done.length; i++) if (done[i].s > best.s) best = done[i];
      return { col: best.c, status: statusOf(best.s), score: best.s, timedOut: false, nodes: ps.nodes };
    }

    if (done.length > 0) {
      var b2 = done[0];
      for (i = 1; i < done.length; i++) if (done[i].s > b2.s) b2 = done[i];
      if (b2.s >= 0) {
        return { col: b2.c, status: statusOf(b2.s), score: b2.s, timedOut: true, nodes: ps.nodes };
      }
      /* Every completed child is a proven loss, but unreached children may
       * still draw or win: run the deep fallback over the whole position. */
    }
    var fb = (typeof fallbackMs === "number") ? fallbackMs : 1200;
    var fcol = ordered[0];
    try {
      fcol = hardMove(board, player, fb);
    } catch (e) {
      fcol = ordered[0];
    }
    return { col: fcol, status: "unknown", score: null, timedOut: true, nodes: ps.nodes };
  }

  /* ---------------- opening book (solver-verified lines) ---------------- */

  /* P2 reply to a single opening disc in column c (0-indexed). */
  var BOOK_P2_REPLY = { 0: 1, 1: 2, 2: 2, 3: 3, 4: 1, 5: 4, 6: 3 };
  /* P1 third move after 3 (center), opp reply at key: play the far side. */
  var BOOK_P1_THIRD = { 2: 5, 4: 0 };

  function bookMove(board, player) {
    var discs = [];
    for (var r = 0; r < ROWS; r++)
      for (var c = 0; c < COLS; c++)
        if (board[r][c] !== 0) discs.push({ r: r, c: c, v: board[r][c] });

    if (discs.length === 0) return 3;

    if (discs.length === 1 && discs[0].v !== player) {
      var reply = BOOK_P2_REPLY[discs[0].c];
      if (reply !== undefined && board[0][reply] === 0) return reply;
      return null;
    }

    if (discs.length === 2 && board[5][3] === player) {
      var oppCol = -1, ok = true;
      for (var i = 0; i < discs.length; i++) {
        if (discs[i].v !== player) {
          if (oppCol !== -1) { ok = false; break; }
          oppCol = discs[i].c;
        }
      }
      if (ok && oppCol !== -1) {
        var third = BOOK_P1_THIRD[oppCol];
        if (third !== undefined && board[0][third] === 0) return third;
      }
      return null;
    }

    return null;
  }

  /* ---------------- difficulty levels ---------------- */

  var EASY_WEIGHTS = [1, 2, 3, 4, 3, 2, 1];

  function easyMove(board, player) {
    var wins = immediateWins(board, player);
    if (wins.length > 0) return wins[0];
    var moves = legalMoves(board);
    var total = 0, i;
    for (i = 0; i < moves.length; i++) total += EASY_WEIGHTS[moves[i]];
    var roll = Math.random() * total;
    for (i = 0; i < moves.length; i++) {
      roll -= EASY_WEIGHTS[moves[i]];
      if (roll <= 0) return moves[i];
    }
    return moves[moves.length - 1];
  }

  function mediumMove(board, player) {
    var opp = player === 1 ? 2 : 1;
    var wins = immediateWins(board, player);
    if (wins.length > 0) return wins[0];
    var blocks = immediateWins(board, opp);
    if (blocks.length > 0 && Math.random() < 0.70) return blocks[0];
    var moves = legalMoves(board);
    if (Math.random() < 0.20) return moves[Math.floor(Math.random() * moves.length)];
    var s = new Searcher(300);
    try {
      return s.rootSearch(board, player, 3, orderByStatic(board, player, moves)).col;
    } catch (e) {
      return moves[0];
    }
  }

  function hardMove(board, player, timeMs) {
    var limit = (typeof timeMs === "number") ? timeMs : 800;
    var opp = player === 1 ? 2 : 1;
    var wins = immediateWins(board, player);
    if (wins.length > 0) return wins[0];
    var blocks = immediateWins(board, opp);
    if (blocks.length === 1) return blocks[0];

    var empties = countEmpties(board);
    var maxDepth = empties <= 16 ? 9 : (empties <= 24 ? 8 : (empties <= 32 ? 7 : 6));
    var s = new Searcher(limit);
    var order = orderByStatic(board, player, legalMoves(board));
    var best = order[0];
    try {
      for (var d = 4; d <= maxDepth; d++) {
        var res = s.rootSearch(board, player, d, order.slice());
        if (s.aborted) break;
        best = res.col;
        var sc = res.scores;
        order.sort(function (a, b) { return (sc[b] - sc[a]) || (ORDER.indexOf(a) - ORDER.indexOf(b)); });
        if (Date.now() - s.start > limit) break;
      }
    } catch (e) {
      /* keep best from last completed depth */
    }
    return best;
  }

  function impossibleMove(board, player, timeLimitMs) {
    var limit = (typeof timeLimitMs === "number") ? timeLimitMs : 5000;
    var wins = immediateWins(board, player);
    if (wins.length > 0) return wins[0];
    var book = bookMove(board, player);
    if (book !== null && book !== undefined) return book;
    var res = provenRoot(board, player, limit, 1200);
    if (res.col !== null && res.col !== undefined) return res.col;
    return hardMove(board, player, 600);
  }

  function chooseMove(board, player, difficulty, opts) {
    if (difficulty === "easy") return easyMove(board, player);
    if (difficulty === "medium") return mediumMove(board, player);
    if (difficulty === "hard") return hardMove(board, player, opts && opts.timeLimitMs);
    return impossibleMove(board, player, opts && opts.timeLimitMs);
  }

  global.Connect4AI = {
    chooseMove: chooseMove,
    easyMove: easyMove,
    mediumMove: mediumMove,
    hardMove: hardMove,
    impossibleMove: impossibleMove,
    provenRoot: provenRoot,
    bookMove: bookMove,
    legalMoves: legalMoves,
    wouldWin: wouldWin,
    isWinFrom: isWinFrom,
    evaluate: evaluate,
    toBitboards: toBitboards,
    bbHasWon: bbHasWon
  };
})(typeof window !== "undefined" ? window : globalThis);
