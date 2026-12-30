(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const startScreen = document.getElementById("start-screen");
  const playButton = document.getElementById("play-button");

  const state = {
    isRunning: false,
    width: 0,
    height: 0,
    lastTimestamp: 0,
  };

  /**
   * Resize the canvas to match its container and device pixel ratio.
   */
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    state.width = rect.width;
    state.height = rect.height;

    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /**
   * Update game state for the current frame.
   * @param {number} dt - Delta time in seconds.
   */
  function update(dt) {
    // Phase 01: Core loop ready for gameplay entities.
    void dt;
  }

  /**
   * Render the current frame to the 2D canvas.
   */
  function render() {
    const { width, height } = state;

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
    if (!state.isRunning) {
      return;
    }

    const dt = Math.min((timestamp - state.lastTimestamp) / 1000, 0.1);
    state.lastTimestamp = timestamp;

    update(dt);
    render();

    requestAnimationFrame(gameLoop);
  }

  /**
   * Start the game and hide the start screen overlay.
   */
  function startGame() {
    if (state.isRunning) {
      return;
    }

    startScreen.classList.add("hidden");
    state.isRunning = true;
    state.lastTimestamp = performance.now();
    requestAnimationFrame(gameLoop);
  }

  /**
   * Initialize canvas sizing and event listeners.
   */
  function init() {
    resizeCanvas();
    render();

    window.addEventListener("resize", () => {
      resizeCanvas();
      render();
    });

    playButton.addEventListener("click", startGame);
  }

  init();
})();
