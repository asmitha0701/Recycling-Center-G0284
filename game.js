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
    PLAYER_WIDTH: 46,
    PLAYER_HEIGHT: 52,
    PLAYER_SPEED: 260,
    WALL_HEIGHT: 96,
  };

  const PALETTE = {
    outline: "#0f172a",
    shadow: "rgba(15, 23, 42, 0.35)",
    highlight: "rgba(255, 255, 255, 0.28)",
    wallTop: "#1e293b",
    wallBottom: "#293548",
    floorBase: "#334155",
    floorTile: "#3b495e",
    hazardYellow: "#facc15",
    machineBody: "#475569",
    machineDark: "#334155",
    types: {
      plastic: { fill: "#38bdf8", dark: "#0284c7", label: "PLASTIC" },
      paper: { fill: "#facc15", dark: "#ca8a04", label: "PAPER" },
      glass: { fill: "#34d399", dark: "#059669", label: "GLASS" },
      metal: { fill: "#fb923c", dark: "#ea580c", label: "METAL" },
    },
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
   * Create the 4 recycling bins positioned along the bottom sorting zone.
   */
  function createBins() {
    const types = ["plastic", "paper", "glass", "metal"];
    const binWidth = 88;
    const binHeight = 76;
    const gap = 24;
    const totalWidth = types.length * binWidth + (types.length - 1) * gap;
    const startX = (gameState.width - totalWidth) / 2;
    const y = gameState.height - binHeight - 22;

    return types.map((type, index) => ({
      type,
      x: startX + index * (binWidth + gap),
      y,
      width: binWidth,
      height: binHeight,
    }));
  }

  /**
   * Create initial sample waste items for visual layout.
   */
  function createSampleWasteItems() {
    const centerY = CONFIG.WALL_HEIGHT + (gameState.height - CONFIG.WALL_HEIGHT) * 0.38;
    const types = ["plastic", "paper", "glass", "metal"];
    const spacing = 110;
    const startX = gameState.width / 2 - ((types.length - 1) * spacing) / 2;

    return types.map((type, index) => ({
      id: index + 1,
      type,
      x: startX + index * spacing - 16,
      y: centerY,
      width: 32,
      height: 32,
    }));
  }

  /**
   * Reset centralized game state for a fresh run or restart.
   */
  function resetGameState() {
    gameState.level = CONFIG.INITIAL_LEVEL;
    gameState.score = 0;
    gameState.timer = CONFIG.INITIAL_TIMER;
    gameState.isPaused = false;
    gameState.bins = createBins();
    gameState.wasteItems = createSampleWasteItems();

    gameState.player.x = (gameState.width - gameState.player.width) / 2;
    gameState.player.y = CONFIG.WALL_HEIGHT + 44;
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
   * Draw a rounded rectangle path.
   */
  function roundRectPath(x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  /**
   * Draw layered facility walls, signs, and floor.
   */
  function drawEnvironment() {
    const { width, height } = gameState;
    const wallH = CONFIG.WALL_HEIGHT;

    // Floor base
    ctx.fillStyle = PALETTE.floorBase;
    ctx.fillRect(0, wallH, width, height - wallH);

    // Floor tiles
    const tileSize = 48;
    ctx.fillStyle = PALETTE.floorTile;
    for (let y = wallH; y < height; y += tileSize) {
      for (let x = 0; x < width; x += tileSize) {
        if (((Math.floor(x / tileSize) + Math.floor(y / tileSize)) % 2) === 0) {
          ctx.fillRect(x, y, tileSize, tileSize);
        }
      }
    }

    // Back wall gradient
    const wallGrad = ctx.createLinearGradient(0, 0, 0, wallH);
    wallGrad.addColorStop(0, PALETTE.wallTop);
    wallGrad.addColorStop(1, PALETTE.wallBottom);
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, width, wallH);

    // Wall panel seams
    ctx.strokeStyle = "rgba(15, 23, 42, 0.35)";
    ctx.lineWidth = 2;
    for (let x = 80; x < width; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, wallH);
      ctx.stroke();
    }

    // Hazard stripe trim at wall base
    ctx.fillStyle = PALETTE.hazardYellow;
    ctx.fillRect(0, wallH - 8, width, 8);
    ctx.fillStyle = PALETTE.outline;
    for (let x = -16; x < width + 16; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, wallH - 8);
      ctx.lineTo(x + 12, wallH - 8);
      ctx.lineTo(x + 4, wallH);
      ctx.lineTo(x - 8, wallH);
      ctx.closePath();
      ctx.fill();
    }

    // Facility overhead sign
    const signW = 260;
    const signH = 38;
    const signX = (width - signW) / 2;
    const signY = 18;

    ctx.fillStyle = PALETTE.shadow;
    roundRectPath(signX + 3, signY + 4, signW, signH, 6);
    ctx.fill();

    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 2.5;
    roundRectPath(signX, signY, signW, signH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("G0284 RECYCLING CENTER", width / 2, signY + signH / 2 + 1);

    // Sorting zone floor line
    ctx.strokeStyle = "rgba(250, 204, 21, 0.35)";
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(24, height - 114);
    ctx.lineTo(width - 24, height - 114);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /**
   * Draw intake conveyor machine and facility decorations.
   */
  function drawMachinesAndDecor() {
    const { width } = gameState;
    const wallH = CONFIG.WALL_HEIGHT;

    // Left intake conveyor belt
    const convX = 24;
    const convY = wallH + 22;
    const convW = 130;
    const convH = 44;

    ctx.fillStyle = PALETTE.shadow;
    roundRectPath(convX + 4, convY + 5, convW, convH, 8);
    ctx.fill();

    ctx.fillStyle = PALETTE.machineDark;
    ctx.strokeStyle = PALETTE.outline;
    ctx.lineWidth = 2.5;
    roundRectPath(convX, convY, convW, convH, 8);
    ctx.fill();
    ctx.stroke();

    // Conveyor rollers
    ctx.fillStyle = "#64748b";
    for (let rx = convX + 18; rx < convX + convW - 10; rx += 24) {
      ctx.beginPath();
      ctx.arc(rx, convY + convH / 2, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Machine indicator light
    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.arc(convX + 14, convY + 10, 4, 0, Math.PI * 2);
    ctx.fill();

    // Right-side safety cone decoration
    const coneX = width - 48;
    const coneY = wallH + 28;
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(coneX, coneY + 22, 14, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f97316";
    ctx.strokeStyle = PALETTE.outline;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(coneX, coneY - 6);
    ctx.lineTo(coneX + 12, coneY + 20);
    ctx.lineTo(coneX - 12, coneY + 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cone reflective stripe
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.moveTo(coneX - 5, coneY + 6);
    ctx.lineTo(coneX + 5, coneY + 6);
    ctx.lineTo(coneX + 8, coneY + 12);
    ctx.lineTo(coneX - 8, coneY + 12);
    ctx.closePath();
    ctx.fill();
  }

  /**
   * Draw a recycling bin with clear silhouette, highlight, shadow, and label.
   */
  function drawBin(bin) {
    const palette = PALETTE.types[bin.type];
    const { x, y, width, height } = bin;

    // Shadow
    ctx.fillStyle = PALETTE.shadow;
    roundRectPath(x + 4, y + 6, width, height, 10);
    ctx.fill();

    // Bin body
    ctx.fillStyle = palette.fill;
    ctx.strokeStyle = PALETTE.outline;
    ctx.lineWidth = 2.5;
    roundRectPath(x, y, width, height, 10);
    ctx.fill();
    ctx.stroke();

    // Top lid rim
    ctx.fillStyle = palette.dark;
    roundRectPath(x - 3, y, width + 6, 16, 6);
    ctx.fill();
    ctx.stroke();

    // Highlight strip
    ctx.fillStyle = PALETTE.highlight;
    roundRectPath(x + 6, y + 22, 8, height - 30, 4);
    ctx.fill();

    // Label
    ctx.fillStyle = PALETTE.outline;
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(palette.label, x + width / 2, y + height / 2 + 10);
  }

  /**
   * Draw a waste item with a distinct silhouette per material type.
   */
  function drawWasteItem(item) {
    const palette = PALETTE.types[item.type];
    const cx = item.x + item.width / 2;
    const cy = item.y + item.height / 2;

    // Ground shadow
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(cx, item.y + item.height + 2, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.fill;
    ctx.strokeStyle = PALETTE.outline;
    ctx.lineWidth = 2.5;

    if (item.type === "plastic") {
      // Bottle silhouette
      roundRectPath(cx - 8, cy - 8, 16, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = palette.dark;
      roundRectPath(cx - 4, cy - 14, 8, 6, 2);
      ctx.fill();
      ctx.stroke();
    } else if (item.type === "paper") {
      // Folded newspaper stack
      roundRectPath(cx - 13, cy - 10, 26, 20, 3);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = PALETTE.outline;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy - 3);
      ctx.lineTo(cx + 8, cy - 3);
      ctx.moveTo(cx - 8, cy + 3);
      ctx.lineTo(cx + 5, cy + 3);
      ctx.stroke();
    } else if (item.type === "glass") {
      // Glass jar
      roundRectPath(cx - 10, cy - 9, 20, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.highlight;
      ctx.fillRect(cx - 6, cy - 4, 4, 12);
    } else {
      // Metal can
      roundRectPath(cx - 10, cy - 11, 20, 22, 4);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = PALETTE.dark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 9, cy - 3);
      ctx.lineTo(cx + 9, cy - 3);
      ctx.moveTo(cx - 9, cy + 4);
      ctx.lineTo(cx + 9, cy + 4);
      ctx.stroke();
    }
  }

  /**
   * Draw the player character with a clear, friendly worker/bot silhouette.
   */
  function drawPlayer(player) {
    const cx = player.x + player.width / 2;
    const cy = player.y + player.height / 2;

    // Shadow
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(cx, player.y + player.height + 2, 20, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body (high-vis vest)
    ctx.fillStyle = "#22c55e";
    ctx.strokeStyle = PALETTE.outline;
    ctx.lineWidth = 2.5;
    roundRectPath(cx - 15, cy - 4, 30, 26, 8);
    ctx.fill();
    ctx.stroke();

    // Safety vest stripe
    ctx.fillStyle = "#facc15";
    ctx.fillRect(cx - 13, cy + 6, 26, 5);

    // Head
    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(cx, cy - 12, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hard hat
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(cx, cy - 15, 14, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Eyes
    ctx.fillStyle = PALETTE.outline;
    ctx.beginPath();
    ctx.arc(cx - 4, cy - 11, 2, 0, Math.PI * 2);
    ctx.arc(cx + 4, cy - 11, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * Render the current frame to the 2D canvas.
   */
  function render() {
    const { width, height } = gameState;
    ctx.clearRect(0, 0, width, height);

    drawEnvironment();
    drawMachinesAndDecor();

    gameState.bins.forEach(drawBin);
    gameState.wasteItems.forEach(drawWasteItem);
    drawPlayer(gameState.player);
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
      gameState.bins = createBins();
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
