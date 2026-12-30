(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const startScreen = document.getElementById("start-screen");
  const playButton = document.getElementById("play-button");

  const CONFIG = {
    INITIAL_LEVEL: 1,
    INITIAL_TIMER: 60,
    MAX_DT: 0.1,
    PLAYER_WIDTH: 48,
    PLAYER_HEIGHT: 48,
    PLAYER_SPEED: 260,
  };

  const gameState = {
    screen: "start", // "start" | "playing" | "paused" | "gameover"
    level: CONFIG.INITIAL_LEVEL,
    score: 0,
    timer: CONFIG.INITIAL_TIMER,
    isPaused: false,
    player: {
      x: 0,
      y: 0,
      width: CONFIG.PLAYER_WIDTH,
      height: CONFIG.PLAYER_HEIGHT,
      speed: CONFIG.PLAYER_SPEED,
      heldItem: null,
    },
    wasteItems: [],
    bins: [],
    width: 0,
    height: 0,
    lastTimestamp: 0,
    animationFrameId: null,
  };

  /**
   * Resize the canvas to match its container and device pixel ratio.
   */
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    gameState.width = rect.width;
    gameState.height = rect.height;

    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /**
   * Reset centralized game state for a fresh run or restart.
   */
  function resetGameState() {
    gameState.level = CONFIG.INITIAL_LEVEL;
    gameState.score = 0;
    gameState.timer = CONFIG.INITIAL_TIMER;
    gameState.isPaused = false;
    gameState.wasteItems = [];
    gameState.bins = [];

    gameState.player.x = (gameState.width - gameState.player.width) / 2;
    gameState.player.y = (gameState.height - gameState.player.height) / 2;
    gameState.player.heldItem = null;
  }

  /**
   * Stop any active requestAnimationFrame loop to prevent duplicate loops.
   */
  function stopGameLoop() {
    if (gameState.animationFrameId !== null) {
      cancelAnimationFrame(gameState.animationFrameId);
      gameState.animationFrameId = null;
    }
  }

  /**
   * Toggle pause status during active gameplay.
   */
  function togglePause() {
    if (gameState.screen !== "playing") {
      return;
    }

    gameState.isPaused = !gameState.isPaused;
    if (!gameState.isPaused) {
      gameState.lastTimestamp = performance.now();
    }
  }

  /**
   * Update game state for the current frame using delta time.
   * @param {number} dt - Delta time in seconds.
   */
  function update(dt) {
    if (gameState.screen !== "playing" || gameState.isPaused) {
      return;
    }

    gameState.timer = Math.max(0, gameState.timer - dt);
    if (gameState.timer === 0) {
      gameState.screen = "gameover";
      stopGameLoop();
    }
  }

  /**
   * Render the current frame to the 2D canvas.
   */
  function render() {
    const { width, height } = gameState;

    ctx.clearRect(0, 0, width, height);

    // Facility floor background
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, width, height);

    // Subtle grid lines for spatial reference
    ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
    ctx.lineWidth = 1;
    const gridSize = 40;

    ctx.beginPath();
    for (let x = 0; x <= width; x += gridSize) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = 0; y <= height; y += gridSize) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  }

  /**
   * Main requestAnimationFrame loop.
   * @param {number} timestamp
   */
  function gameLoop(timestamp) {
    if (gameState.screen !== "playing") {
      gameState.animationFrameId = null;
      return;
    }

    const dt = Math.min((timestamp - gameState.lastTimestamp) / 1000, CONFIG.MAX_DT);
    gameState.lastTimestamp = timestamp;

    update(dt);
    render();

    if (gameState.screen === "playing") {
      gameState.animationFrameId = requestAnimationFrame(gameLoop);
    } else {
      gameState.animationFrameId = null;
    }
  }

  /**
   * Start or restart the game safely without creating duplicate loops.
   */
  function startGame() {
    stopGameLoop();
    resetGameState();

    startScreen.classList.add("hidden");
    gameState.screen = "playing";
    gameState.lastTimestamp = performance.now();
    gameState.animationFrameId = requestAnimationFrame(gameLoop);
  }

  /**
   * Initialize canvas sizing and event listeners.
   */
  function init() {
    resizeCanvas();
    resetGameState();
    render();

    window.addEventListener("resize", () => {
      resizeCanvas();
      render();
    });

    window.addEventListener("keydown", (event) => {
      if (event.key === "p" || event.key === "P" || event.key === "Escape") {
        togglePause();
      }
    });

    playButton.addEventListener("click", startGame);
  }

  init();
})();
