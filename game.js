/* Connect 4 game controller. Depends on window.Connect4AI from ai.js */
(function () {
  "use strict";

  var ROWS = 6, COLS = 7;

  var state = {
    board: emptyBoard(),
    current: 1,
    mode: "2p",
    difficulty: "medium",
    human: 1,
    bot: 2,
    gameOver: false,
    winner: 0,
    winningCells: [],
    history: [],
    scores: { 1: 0, 2: 0, draws: 0 },
    thinking: false,
    started: false
  };

  var els = {};
  ["board", "columnBar", "status", "turnDot", "startBtn", "undoBtn", "hintBtn",
   "restartBtn", "resetScoresBtn", "botOptions", "twoPOptions",
   "botStarterRow", "difficulty", "humanColor", "starter2p",
   "starterBot", "scoreRed", "scoreYellow", "scoreDraws", "scoreBoxRed",
   "scoreBoxYellow", "scoreBoxDraws", "impossibleNote"
  ].forEach(function (id) { els[id] = document.getElementById(id); });

  var lastHoverCol = null;
  var prevScores = { 1: 0, 2: 0, draws: 0 };

  var BUDGETS = { easy: 0, medium: 300, hard: 800, impossible: 5000 };
  var LEVEL_NOTES = {
    easy: "Easy plays loose and never blocks. You should win nearly every game.",
    medium: "Medium is an even match. Expect to win about half your games.",
    hard: "Hard looks several moves ahead and never blunders tactics. Most humans win about a third of games.",
    impossible: "Impossible runs a proof search on the solved line (center opening is a forced first-player win). It does not make mistakes."
  };

  document.querySelectorAll('input[name="mode"]').forEach(function (r) {
    r.addEventListener("change", syncOptions);
  });
  els.difficulty.addEventListener("change", updateLevelNote);

  els.startBtn.addEventListener("click", startGame);
  els.restartBtn.addEventListener("click", restartRound);
  els.undoBtn.addEventListener("click", undo);
  els.hintBtn.addEventListener("click", hint);
  els.resetScoresBtn.addEventListener("click", function () {
    state.scores = { 1: 0, 2: 0, draws: 0 };
    renderScores();
  });

  buildBoard();
  buildColumnBar();
  syncOptions();
  updateLevelNote();
  renderAll();

  function updateLevelNote() {
    els.impossibleNote.textContent = LEVEL_NOTES[els.difficulty.value] || "";
  }

  function emptyBoard() {
    var b = [];
    for (var r = 0; r < ROWS; r++) { b.push([0, 0, 0, 0, 0, 0, 0]); }
    return b;
  }

  function syncOptions() {
    var mode = document.querySelector('input[name="mode"]:checked').value;
    state.mode = mode === "bot" ? "bot" : "2p";
    var isBot = state.mode === "bot";
    els.botOptions.classList.toggle("hidden", !isBot);
    els.botStarterRow.classList.toggle("hidden", !isBot);
    els.twoPOptions.classList.toggle("hidden", isBot);
  }

  function buildBoard() {
    els.board.innerHTML = "";
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var cell = document.createElement("div");
        cell.className = "cell";
        cell.id = "cell-" + r + "-" + c;
        cell.style.setProperty("--i", r * COLS + c);
        var disc = document.createElement("div");
        disc.className = "disc";
        cell.appendChild(disc);
        els.board.appendChild(cell);
      }
    }
  }

  function buildColumnBar() {
    els.columnBar.innerHTML = "";
    for (var c = 0; c < COLS; c++) {
      (function (col) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "col-btn";
        b.textContent = (col + 1) + "";
        b.setAttribute("aria-label", "Drop in column " + (col + 1));
        b.addEventListener("click", function () { playColumn(col); });
        b.addEventListener("mouseenter", function () { lastHoverCol = col; ghostCol(col, true); });
        b.addEventListener("mouseleave", function () { lastHoverCol = null; clearGhost(); });
        b.addEventListener("focus", function () { lastHoverCol = col; ghostCol(col, true); });
        b.addEventListener("blur", function () { lastHoverCol = null; clearGhost(); });
        els.columnBar.appendChild(b);
      })(c);
    }
  }

  function ghostCol(col, on) {
    clearGhost();
    if (!on || col === null || col === undefined) return;
    if (!state.started || state.gameOver || state.thinking) return;
    if (state.mode === "bot" && state.current !== state.human) return;
    for (var r = ROWS - 1; r >= 0; r--) {
      if (state.board[r][col] === 0) {
        var cell = document.getElementById("cell-" + r + "-" + col);
        if (cell) cell.classList.add("ghost", state.current === 1 ? "ghost-red" : "ghost-yellow");
        break;
      }
    }
  }

  function clearGhost() {
    var cells = els.board.querySelectorAll(".cell.ghost");
    for (var i = 0; i < cells.length; i++) {
      cells[i].classList.remove("ghost", "ghost-red", "ghost-yellow");
    }
  }

  function startGame() {
    syncOptions();
    state.board = emptyBoard();
    state.history = [];
    state.gameOver = false;
    state.winner = 0;
    state.winningCells = [];
    state.thinking = false;
    state.started = true;

    if (state.mode === "bot") {
      state.difficulty = els.difficulty.value;
      state.human = parseInt(els.humanColor.value, 10);
      state.bot = state.human === 1 ? 2 : 1;
      state.current = els.starterBot.value === "bot" ? state.bot : state.human;
    } else {
      state.current = parseInt(els.starter2p.value, 10);
    }
    clearHint();
    renderAll();
    maybeBotMove();
  }

  function restartRound() {
    if (!state.started) { startGame(); return; }
    var keepStarter = state.current;
    state.board = emptyBoard();
    state.history = [];
    state.gameOver = false;
    state.winner = 0;
    state.winningCells = [];
    state.thinking = false;
    // Alternate starter each round for 2p feels fair, keep it simple: Red starts.
    state.current = state.mode === "2p" ? 1 : (els.starterBot && state.mode === "bot" ? (document.getElementById("starterBot").value === "bot" ? state.bot : state.human) : 1);
    if (state.mode === "2p") state.current = 1;
    clearHint();
    renderAll();
    maybeBotMove();
  }

  function playColumn(col) {
    if (!state.started || state.gameOver || state.thinking) return;
    if (state.mode === "bot" && state.current !== state.human) return;
    doMove(col);
  }

  function doMove(col) {
    var row = -1;
    for (var r = ROWS - 1; r >= 0; r--) {
      if (state.board[r][col] === 0) { row = r; break; }
    }
    if (row < 0) {
      els.board.classList.remove("shake");
      void els.board.offsetWidth;
      els.board.classList.add("shake");
      return false;
    }
    var player = state.current;
    state.board[row][col] = player;
    state.history.push({ row: row, col: col, player: player });
    clearHint();

    var wins = findWin(state.board, row, col, player);
    if (wins) {
      state.gameOver = true;
      state.winner = player;
      state.winningCells = wins;
      state.scores[player]++;
      renderAll();
      celebrate();
      return true;
    }
    if (isFull(state.board)) {
      state.gameOver = true;
      state.winner = 0;
      state.scores.draws++;
      renderAll();
      return true;
    }
    state.current = player === 1 ? 2 : 1;
    renderAll();
    maybeBotMove();
    return true;
  }

  function maybeBotMove() {
    if (state.mode !== "bot" || state.gameOver) return;
    if (state.current !== state.bot) return;
    state.thinking = true;
    renderStatus();
    setButtonsDisabled(true);
    setTimeout(function () {
      var col;
      try {
        col = window.Connect4AI.chooseMove(state.board, state.bot, state.difficulty, { timeLimitMs: BUDGETS[state.difficulty] || 800 });
      } catch (e) {
        var legal = window.Connect4AI.legalMoves(state.board);
        col = legal[0];
      }
      state.thinking = false;
      setButtonsDisabled(false);
      // Bot could not move if board full, guard anyway.
      if (col === undefined) { renderAll(); return; }
      state.current = state.bot;
      doMove(col);
    }, 60);
  }

  function undo() {
    if (state.thinking || state.history.length === 0) return;
    clearHint();
    state.gameOver = false;
    state.winner = 0;
    state.winningCells = [];
    if (state.mode === "bot") {
      // Undo a full round: bot move plus human move.
      var last = state.history[state.history.length - 1];
      var steps = 1;
      // If it is human turn, last move was bot, so pop 2 when possible.
      if (state.current === state.human && state.history.length >= 2) steps = 2;
      // If game ended on bot move and human wants to retry, pop 2 when possible.
      if (state.history.length >= 2 && last.player === state.bot) steps = 2;
      for (var i = 0; i < steps && state.history.length > 0; i++) {
        var m = state.history.pop();
        state.board[m.row][m.col] = 0;
      }
      state.current = state.human;
    } else {
      var m2 = state.history.pop();
      state.board[m2.row][m2.col] = 0;
      state.current = m2.player;
    }
    renderAll();
  }

  function hint() {
    if (!state.started || state.gameOver || state.thinking) return;
    clearHint();
    var player = state.current;
    if (state.mode === "bot" && player !== state.human) return;
    var col;
    try {
      col = window.Connect4AI.hardMove(state.board, player, 350);
    } catch (e) {
      var legal = window.Connect4AI.legalMoves(state.board);
      col = legal[0];
    }
    var btn = els.columnBar.children[col];
    if (btn) {
      btn.classList.add("hint-glow");
      setStatus(nameOf(player) + ": try column " + (col + 1) + ".");
    }
  }

  function clearHint() {
    Array.prototype.forEach.call(els.columnBar.children, function (b) {
      b.classList.remove("hint-glow");
    });
  }

  function findWin(board, row, col, player) {
    var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (var d = 0; d < dirs.length; d++) {
      var cells = [{ r: row, c: col }];
      var dr = dirs[d][0], dc = dirs[d][1];
      var r = row + dr, c = col + dc;
      while (inBounds(r, c) && board[r][c] === player) { cells.push({ r: r, c: c }); r += dr; c += dc; }
      r = row - dr; c = col - dc;
      while (inBounds(r, c) && board[r][c] === player) { cells.push({ r: r, c: c }); r -= dr; c -= dc; }
      if (cells.length >= 4) return cells;
    }
    return null;
  }

  function inBounds(r, c) { return r >= 0 && r < ROWS && c >= 0 && c < COLS; }

  function isFull(board) {
    for (var c = 0; c < COLS; c++) if (board[0][c] === 0) return false;
    return true;
  }

  function nameOf(player) {
    if (state.mode === "bot") {
      if (player === state.human) return "You (" + colorName(player) + ")";
      return "Computer (" + colorName(player) + ")";
    }
    return colorName(player);
  }

  function colorName(p) { return p === 1 ? "Red" : "Yellow"; }

  function renderAll() {
    renderBoardCells();
    renderStatus();
    renderScores();
    setButtonsDisabled(state.thinking);
    ghostCol(lastHoverCol, true);
  }

  function renderBoardCells() {
    var winSet = {};
    state.winningCells.forEach(function (cell) { winSet[cell.r + "-" + cell.c] = true; });
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var cell = document.getElementById("cell-" + r + "-" + c);
        var v = state.board[r][c];
        cell.classList.toggle("filled", v !== 0);
        cell.classList.toggle("win", !!winSet[r + "-" + c]);
        var disc = cell.firstChild;
        disc.className = "disc" + (v === 1 ? " red" : v === 2 ? " yellow" : "");
      }
    }
  }

  function renderStatus() {
    els.status.classList.toggle("thinking", state.thinking);
    if (!state.started) { setStatus("Press Start game to play."); setTurnDot(0); return; }
    if (state.thinking) {
      if (state.mode === "bot" && state.difficulty === "impossible") {
        setStatus("Computer is running the perfect search (a few seconds).");
      } else {
        setStatus("Computer is thinking.");
      }
      setTurnDot(state.bot);
      return;
    }
    if (state.gameOver) {
      if (state.winner === 0) setStatus("Draw. Board is full.");
      else if (state.mode === "bot") {
        setStatus(state.winner === state.human ? "You win. Nice run." : "Computer wins this one.");
      } else {
        setStatus(colorName(state.winner) + " wins.");
      }
      setTurnDot(state.winner);
      return;
    }
    if (state.mode === "bot") {
      setStatus(state.current === state.human ? "Your move (" + colorName(state.human) + ")." : "Computer to move.");
    } else {
      setStatus(colorName(state.current) + " to move.");
    }
    setTurnDot(state.current);
  }

  function setTurnDot(player) {
    els.turnDot.classList.toggle("red", player === 1);
    els.turnDot.classList.toggle("yellow", player === 2);
  }

  function setStatus(t) { els.status.textContent = t; }

  function renderScores() {
    els.scoreRed.textContent = state.scores[1];
    els.scoreYellow.textContent = state.scores[2];
    els.scoreDraws.textContent = state.scores.draws;
    bumpScore(els.scoreBoxRed, state.scores[1], prevScores[1]);
    bumpScore(els.scoreBoxYellow, state.scores[2], prevScores[2]);
    bumpScore(els.scoreBoxDraws, state.scores.draws, prevScores.draws);
    prevScores = { 1: state.scores[1], 2: state.scores[2], draws: state.scores.draws };
  }

  function bumpScore(box, value, prev) {
    if (!box || value === prev) return;
    box.classList.remove("bump");
    void box.offsetWidth;
    box.classList.add("bump");
  }

  function setButtonsDisabled(disabled) {
    Array.prototype.forEach.call(els.columnBar.children, function (b) { b.disabled = disabled || !state.started || state.gameOver; });
    els.undoBtn.disabled = disabled || state.history.length === 0;
    els.hintBtn.disabled = disabled || !state.started || state.gameOver;
  }

  /* Confetti burst for wins (rare event, earns the delight). Skipped entirely
   * under reduced motion. The layer removes itself after falling. */
  function celebrate() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var colors = ["#e23a3a", "#f5b301", "#2450c8", "#241b10", "#faf5e9"];
    var layer = document.createElement("div");
    layer.className = "confetti-layer";
    layer.setAttribute("aria-hidden", "true");
    for (var i = 0; i < 70; i++) {
      var p = document.createElement("i");
      p.style.left = (Math.random() * 100) + "%";
      p.style.background = colors[i % colors.length];
      p.style.animationDelay = (Math.random() * 0.35) + "s";
      p.style.animationDuration = (1.2 + Math.random() * 1.1) + "s";
      if (Math.random() < 0.4) p.className = "round";
      layer.appendChild(p);
    }
    document.body.appendChild(layer);
    setTimeout(function () {
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    }, 3200);
  }
})();
