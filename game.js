(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const startScreen = document.getElementById("start-screen");
  const playButton = document.getElementById("play-button");
  const statusOverlay = document.getElementById("status-overlay");
  const statusBadge = document.getElementById("status-badge");
  const statusTitle = document.getElementById("status-title");
  const statusSubtitle = document.getElementById("status-subtitle");
  const statusStats = document.getElementById("status-stats");
  const statusRecap = document.getElementById("status-recap");
  const primaryActionBtn = document.getElementById("primary-action-button");
  const secondaryActionBtn = document.getElementById("secondary-action-button");
  const muteButton = document.getElementById("mute-button");

  const CONFIG = {
    INITIAL_LEVEL: 1,
    MAX_LEVEL: 3,
    INITIAL_TIMER: 60,
    MAX_DT: 0.1,
    PLAYER_WIDTH: 46,
    PLAYER_HEIGHT: 52,
    PLAYER_SPEED: 260,
    WALL_HEIGHT: 96,
    INTERACT_RADIUS: 58,
  };

  const WASTE_TYPES = {
    plastic: {
      type: "plastic",
      label: "Plastic",
      symbol: "PL",
      fill: "#38bdf8",
      dark: "#0284c7",
      width: 34,
      height: 36,
    },
    paper: {
      type: "paper",
      label: "Paper",
      symbol: "PA",
      fill: "#facc15",
      dark: "#ca8a04",
      width: 36,
      height: 34,
    },
    glass: {
      type: "glass",
      label: "Glass",
      symbol: "GL",
      fill: "#34d399",
      dark: "#059669",
      width: 34,
      height: 36,
    },
    metal: {
      type: "metal",
      label: "Metal",
      symbol: "ME",
      fill: "#fb923c",
      dark: "#ea580c",
      width: 34,
      height: 36,
    },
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
    targetScore: 0,
    timer: CONFIG.INITIAL_TIMER,
    isPaused: false,
    isMuted: false,
    audioCtx: null,
    player: {
      x: 0,
      y: 0,
      width: CONFIG.PLAYER_WIDTH,
      height: CONFIG.PLAYER_HEIGHT,
      speed: CONFIG.PLAYER_SPEED,
      facing: "down", // "up" | "down" | "left" | "right"
      isMoving: false,
      animTime: 0,
      pickupAnim: 0,
      heldItem: null,
    },
    keys: new Set(),
    wasteItems: [],
    bins: [],
    conveyors: [],
    dividers: [],
    feedbacks: [],
    particles: [],
    tutorial: {
      active: false,
      step: 0,
      distanceMoved: 0,
    },
    batchSpawn: {
      timer: 0,
      interval: 14,
      batchesRemaining: 0,
      nextId: 100,
    },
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
   * Create the 4 recycling bins with separate visual and collision dimensions.
   */
  function createBins() {
    const types = ["plastic", "paper", "glass", "metal"];
    const binWidth = 92;
    const binHeight = 78;
    const gap = 28;
    const totalWidth = types.length * binWidth + (types.length - 1) * gap;
    const startX = (gameState.width - totalWidth) / 2;
    const y = gameState.height - binHeight - 20;

    return types.map((type, index) => {
      const x = startX + index * (binWidth + gap);
      return {
        type,
        lidOpen: 0,
        visual: {
          x,
          y,
          width: binWidth,
          height: binHeight,
        },
        hitbox: {
          x: x + 6,
          y: y - 10,
          width: binWidth - 12,
          height: binHeight + 10,
        },
        collider: {
          x: x + 12,
          y: y + 14,
          width: binWidth - 24,
          height: binHeight - 20,
        },
      };
    });
  }

  /**
   * Create a reusable waste item object with reliable material data.
   * @param {"plastic"|"paper"|"glass"|"metal"} type
   * @param {number} x
   * @param {number} y
   * @param {number} id
   */
  function createWasteItem(type, x, y, id) {
    const def = WASTE_TYPES[type];
    return {
      id,
      type: def.type,
      label: def.label,
      symbol: def.symbol,
      x,
      y,
      width: def.width,
      height: def.height,
      scored: false,
    };
  }

  /**
   * Create slow conveyor sections for Level 2+ (empty on Level 1).
   */
  function createConveyors() {
    if (gameState.level < 2) {
      return [];
    }

    const w = gameState.width;
    const topY = CONFIG.WALL_HEIGHT + 70;
    const midY = CONFIG.WALL_HEIGHT + 152;

    if (gameState.level === 2) {
      return [
        {
          x: 70,
          y: topY,
          width: Math.max(200, w * 0.36),
          height: 44,
          speed: 28,
          dir: 1,
        },
        {
          x: w - Math.max(200, w * 0.36) - 70,
          y: midY,
          width: Math.max(200, w * 0.36),
          height: 44,
          speed: 28,
          dir: -1,
        },
      ];
    }

    // Level 3: slightly faster conveyors in a staggered arrangement
    const convW = Math.max(210, w * 0.38);
    return [
      {
        x: w - convW - 60,
        y: topY - 4,
        width: convW,
        height: 44,
        speed: 42,
        dir: -1,
      },
      {
        x: 60,
        y: midY + 14,
        width: convW,
        height: 44,
        speed: 42,
        dir: 1,
      },
    ];
  }

  /**
   * Create a slowly shifting divider for Level 3 that never blocks bins.
   */
  function createDividers() {
    if (gameState.level < 3) {
      return [];
    }

    const w = gameState.width;
    const divW = 130;
    return [
      {
        x: (w - divW) / 2,
        y: CONFIG.WALL_HEIGHT + 122,
        width: divW,
        height: 20,
        minX: 80,
        maxX: w - 80 - divW,
        speed: 45,
        dir: 1,
      },
    ];
  }

  /**
   * Spawn waste items for the current level.
   */
  function spawnLevelWasteItems() {
    const w = gameState.width;
    const h = gameState.height;
    const safeTop = CONFIG.WALL_HEIGHT + 90;
    const safeBottom = h - 155;
    const midY = (safeTop + safeBottom) / 2;

    if (gameState.level === 1) {
      const spawns = [
        { type: "plastic", x: w * 0.22 - 17, y: safeTop + 10 },
        { type: "paper", x: w * 0.78 - 18, y: safeTop + 10 },
        { type: "glass", x: w * 0.30 - 17, y: midY + 12 },
        { type: "metal", x: w * 0.70 - 17, y: midY + 12 },
      ];
      return spawns.map((spawn, index) =>
        createWasteItem(spawn.type, spawn.x, spawn.y, index + 1)
      );
    }

    // Level 2+: more mixed waste, with some items riding slow conveyors
    const convs = gameState.conveyors;
    const spawns = [
      { type: "plastic", x: convs[0].x + 24, y: convs[0].y + 4 },
      { type: "paper", x: convs[0].x + convs[0].width - 64, y: convs[0].y + 4 },
      { type: "glass", x: convs[1].x + 24, y: convs[1].y + 4 },
      { type: "metal", x: convs[1].x + convs[1].width - 64, y: convs[1].y + 4 },
      { type: "plastic", x: w * 0.18, y: midY + 46 },
      { type: "paper", x: w * 0.80, y: safeTop + 10 },
      { type: "glass", x: w * 0.22, y: safeTop + 10 },
      { type: "metal", x: w * 0.76, y: midY + 46 },
    ];

    if (gameState.level >= 3) {
      spawns.push(
        { type: "metal", x: convs[0].x + convs[0].width * 0.5 - 17, y: convs[0].y + 4 },
        { type: "paper", x: convs[1].x + convs[1].width * 0.5 - 18, y: convs[1].y + 4 }
      );
    }

    return spawns.map((spawn, index) =>
      createWasteItem(spawn.type, spawn.x, spawn.y, index + 1)
    );
  }

  /**
   * Return the target score required to pass the given level.
   */
  function getTargetScore(level) {
    if (level === 1) return 0;
    if (level === 2) return 60;
    return 100;
  }

  /**
   * Reset centralized game state for a fresh run or restart.
   */
  function resetGameState() {
    gameState.level = CONFIG.INITIAL_LEVEL;
    gameState.score = 0;
    gameState.targetScore = getTargetScore(CONFIG.INITIAL_LEVEL);
    gameState.timer = CONFIG.INITIAL_TIMER;
    gameState.isPaused = false;
    gameState.bins = createBins();
    gameState.conveyors = [];
    gameState.dividers = [];
    gameState.wasteItems = spawnLevelWasteItems();
    gameState.feedbacks = [];
    gameState.particles = [];
    gameState.tutorial = {
      active: gameState.level === 1,
      step: 0,
      distanceMoved: 0,
    };
    gameState.batchSpawn = {
      timer: 0,
      interval: 14,
      batchesRemaining: 0,
      nextId: 100,
    };

    gameState.player.x = (gameState.width - gameState.player.width) / 2;
    gameState.player.y = CONFIG.WALL_HEIGHT + 24;
    gameState.player.facing = "down";
    gameState.player.isMoving = false;
    gameState.player.animTime = 0;
    gameState.player.heldItem = null;
    gameState.tutorial = {
      active: false,
      step: 0,
      distanceMoved: 0,
    };
    gameState.keys.clear();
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
   * Find the closest waste item within interaction range of the player.
   */
  function findNearestWasteItem() {
    const { player, wasteItems } = gameState;
    const px = player.x + player.width / 2;
    const py = player.y + player.height / 2;

    let nearest = null;
    let bestDist = CONFIG.INTERACT_RADIUS;

    for (const item of wasteItems) {
      const ix = item.x + item.width / 2;
      const iy = item.y + item.height / 2;
      const dist = Math.hypot(px - ix, py - iy);
      if (dist <= bestDist) {
        bestDist = dist;
        nearest = item;
      }
    }

    return nearest;
  }

  /**
   * Find the closest bin whose hit area is within interaction range of the player.
   */
  function findNearestBin() {
    const { player, bins } = gameState;
    const px = player.x + player.width / 2;
    const py = player.y + player.height / 2;

    let nearest = null;
    let bestDist = Infinity;

    for (const bin of bins) {
      const hb = bin.hitbox;
      const isNear =
        px >= hb.x - 16 &&
        px <= hb.x + hb.width + 16 &&
        py >= hb.y - 24 &&
        py <= hb.y + hb.height + 10;

      if (isNear) {
        const bx = hb.x + hb.width / 2;
        const by = hb.y + hb.height / 2;
        const dist = Math.hypot(px - bx, py - by);
        if (dist < bestDist) {
          bestDist = dist;
          nearest = bin;
        }
      }
    }

    return nearest;
  }

  /**
   * Play a lightweight Web Audio API sound effect if not muted.
   * @param {"pickup"|"correct"|"incorrect"|"button"|"levelComplete"} type
   */
  function playSound(type) {
    if (gameState.isMuted) {
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      return;
    }

    if (!gameState.audioCtx) {
      gameState.audioCtx = new AudioCtx();
    }
    if (gameState.audioCtx.state === "suspended") {
      gameState.audioCtx.resume();
    }

    const ctxAudio = gameState.audioCtx;
    const now = ctxAudio.currentTime;

    const playTone = (freq, start, duration, wave = "sine", gainVal = 0.08) => {
      const osc = ctxAudio.createOscillator();
      const gain = ctxAudio.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(gainVal, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctxAudio.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    if (type === "pickup") {
      playTone(440, now, 0.08, "triangle");
      playTone(620, now + 0.05, 0.08, "triangle");
    } else if (type === "correct") {
      playTone(523.25, now, 0.1, "sine");
      playTone(783.99, now + 0.08, 0.16, "sine");
    } else if (type === "incorrect") {
      playTone(220, now, 0.12, "sawtooth", 0.05);
      playTone(165, now + 0.1, 0.15, "sawtooth", 0.05);
    } else if (type === "button") {
      playTone(580, now, 0.05, "sine", 0.06);
    } else if (type === "levelComplete") {
      playTone(523.25, now, 0.1, "triangle");
      playTone(659.25, now + 0.1, 0.1, "triangle");
      playTone(783.99, now + 0.2, 0.22, "triangle");
    }
  }

  /**
   * Toggle sound mute state and update the mute button label.
   */
  function toggleMute() {
    gameState.isMuted = !gameState.isMuted;
    muteButton.textContent = gameState.isMuted ? "Sound: Off" : "Sound: On";
    muteButton.setAttribute("aria-pressed", String(gameState.isMuted));
    if (!gameState.isMuted) {
      playSound("button");
    }
  }

  /**
   * Spawn subtle, short-lived particles at (x, y).
   */
  function spawnParticles(x, y, color, count = 6) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 35 + Math.random() * 45;
      gameState.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 15,
        radius: 2.5 + Math.random() * 2,
        color,
        timer: 0,
        duration: 0.42,
      });
    }
  }

  /**
   * Update active particles.
   * @param {number} dt - Delta time in seconds.
   */
  function updateParticles(dt) {
    for (const p of gameState.particles) {
      p.timer += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    gameState.particles = gameState.particles.filter(
      (p) => p.timer < p.duration
    );
  }

  /**
   * Spawn a brief visual feedback effect at (x, y).
   */
  function addFeedback(x, y, text, color) {
    gameState.feedbacks.push({
      x,
      y,
      text,
      color,
      timer: 0,
      duration: 0.75,
    });
  }

  /**
   * Update active feedback effects.
   * @param {number} dt - Delta time in seconds.
   */
  function updateFeedbacks(dt) {
    for (const fb of gameState.feedbacks) {
      fb.timer += dt;
    }
    gameState.feedbacks = gameState.feedbacks.filter(
      (fb) => fb.timer < fb.duration
    );
  }

  /**
   * Handle E key interaction: pick up one nearby item or drop the carried item.
   */
  function handleInteraction() {
    if (gameState.screen !== "playing" || gameState.isPaused) {
      return;
    }

    const { player } = gameState;

    if (player.heldItem === null) {
      const item = findNearestWasteItem();
      if (item) {
        gameState.wasteItems = gameState.wasteItems.filter((w) => w.id !== item.id);
        player.heldItem = item;
        player.pickupAnim = 1;
        playSound("pickup");
        spawnParticles(
          item.x + item.width / 2,
          item.y + item.height / 2,
          PALETTE.types[item.type].fill,
          5
        );
      }
      return;
    }

    const bin = findNearestBin();
    if (bin) {
      const item = player.heldItem;
      const bx = bin.visual.x + bin.visual.width / 2;
      const by = bin.visual.y;

      if (bin.type === item.type) {
        if (!item.scored) {
          item.scored = true;
          gameState.score += 10;
        }
        addFeedback(bx, by - 10, "+10", "#22c55e");
        spawnParticles(bx, by, "#22c55e", 8);
        playSound("correct");
        player.heldItem = null;
        if (gameState.tutorial.active && gameState.tutorial.step === 4) {
          gameState.tutorial.step = 5;
        }
      } else {
        if (gameState.level > 1) {
          gameState.score = Math.max(0, gameState.score - 5);
          addFeedback(bx, by - 10, "-5 Wrong bin!", "#f87171");
        spawnParticles(bx, by, "#f87171", 6);
        playSound("incorrect");
        } else {
          addFeedback(bx, by - 10, "Wrong bin!", "#f87171");
        }
        item.x = Math.max(
          12,
          Math.min(
            gameState.width - item.width - 12,
            bx - item.width / 2
          )
        );
        item.y = Math.max(
          CONFIG.WALL_HEIGHT + 10,
          by - item.height - 20
        );
        gameState.wasteItems.push(item);
        player.heldItem = null;
      }
      return;
    }

    // Drop on the floor at the player's current position
    const item = player.heldItem;
    item.x = Math.max(
      12,
      Math.min(
        gameState.width - item.width - 12,
        player.x + (player.width - item.width) / 2
      )
    );
    item.y = Math.max(
      CONFIG.WALL_HEIGHT + 10,
      Math.min(
        gameState.height - item.height - 16,
        player.y + player.height - item.height / 2
      )
    );
    gameState.wasteItems.push(item);
    player.heldItem = null;
  }

  /**
   * Show the status overlay for pause, level-complete, game-over, or victory.
   */
  function showStatusScreen(mode) {
    statusOverlay.classList.remove("hidden");
    secondaryActionBtn.classList.remove("hidden");
    statusRecap.classList.add("hidden");
    statusRecap.innerHTML = "";

    if (mode === "paused") {
      statusBadge.textContent = "SHIFT ON HOLD";
      statusTitle.textContent = "Paused";
      statusSubtitle.textContent = "Take a breather. The sorting line is waiting.";
      statusStats.textContent = `Score: ${gameState.score} • Level: ${gameState.level}`;
      primaryActionBtn.textContent = "Resume";
      secondaryActionBtn.textContent = "Restart";
    } else if (mode === "levelComplete") {
      if (gameState.level === 1) {
        statusBadge.textContent = "TUTORIAL COMPLETE";
        statusTitle.textContent = "Great Job!";
        statusSubtitle.textContent =
          "You've mastered the basics of G0284. Here's your sorting recap:";
        statusStats.textContent = `Score: ${gameState.score}`;
        statusRecap.innerHTML = `
          <div class="recap-item"><span class="recap-dot" style="background:#38bdf8"></span>Plastic (PL) &rarr; Blue Bin</div>
          <div class="recap-item"><span class="recap-dot" style="background:#facc15"></span>Paper (PA) &rarr; Yellow Bin</div>
          <div class="recap-item"><span class="recap-dot" style="background:#34d399"></span>Glass (GL) &rarr; Green Bin</div>
          <div class="recap-item"><span class="recap-dot" style="background:#fb923c"></span>Metal (ME) &rarr; Orange Bin</div>
        `;
        statusRecap.classList.remove("hidden");
        primaryActionBtn.textContent = "Continue";
      } else {
        statusBadge.textContent = `LEVEL ${gameState.level} CLEAR`;
        statusTitle.textContent = "Level Complete!";
        statusSubtitle.textContent = "Great sorting! Ready for the next shift?";
        statusStats.textContent = `Score: ${gameState.score} • Time Left: ${Math.ceil(gameState.timer)}s`;
        primaryActionBtn.textContent = "Next Level";
      }
      secondaryActionBtn.textContent = "Restart";
    } else if (mode === "gameover") {
      statusBadge.textContent = "SHIFT ENDED";
      statusTitle.textContent = "Try Again!";
      statusSubtitle.textContent =
        gameState.timer === 0
          ? "The shift ended before all waste was sorted."
          : `You sorted all waste, but needed ${gameState.targetScore} points to pass.`;
      statusStats.textContent = `Score: ${gameState.score} / ${gameState.targetScore} • Level: ${gameState.level}`;
      primaryActionBtn.textContent = "Try Again";
      secondaryActionBtn.classList.add("hidden");
    } else if (mode === "victory") {
      statusBadge.textContent = "ALL SHIFTS COMPLETE";
      statusTitle.textContent = "Facility Mastered!";
      statusSubtitle.textContent = "Every bin is sorted and G0284 is spotless.";
      statusStats.textContent = `Final Score: ${gameState.score}`;
      primaryActionBtn.textContent = "Play Again";
      secondaryActionBtn.classList.add("hidden");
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
    if (gameState.isPaused) {
      gameState.tutorial = {
      active: false,
      step: 0,
      distanceMoved: 0,
    };
    gameState.keys.clear();
      showStatusScreen("paused");
    } else {
      statusOverlay.classList.add("hidden");
      gameState.lastTimestamp = performance.now();
    }
  }

  /**
   * Update player movement, facing direction, and animation timer.
   * @param {number} dt - Delta time in seconds.
   */
  function updatePlayer(dt) {
    const { player, keys, width, height } = gameState;
    let dx = 0;
    let dy = 0;

    if (keys.has("ArrowLeft") || keys.has("KeyA")) dx -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) dx += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) dy -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) dy += 1;

    player.isMoving = dx !== 0 || dy !== 0;

    if (player.isMoving) {
      if (dx !== 0 && dy !== 0) {
        dx *= Math.SQRT1_2;
        dy *= Math.SQRT1_2;
      }

      if (Math.abs(dx) >= Math.abs(dy)) {
        player.facing = dx < 0 ? "left" : "right";
      } else {
        player.facing = dy < 0 ? "up" : "down";
      }

      const prevX = player.x;
      const prevY = player.y;
      player.x += dx * player.speed * dt;
      player.y += dy * player.speed * dt;

      const minX = 12;
      const maxX = width - player.width - 12;
      const minY = CONFIG.WALL_HEIGHT + 6;
      const maxY = height - player.height - 14;

      player.x = Math.max(minX, Math.min(maxX, player.x));
      player.y = Math.max(minY, Math.min(maxY, player.y));

      if (gameState.tutorial.active && gameState.tutorial.step === 0) {
        gameState.tutorial.distanceMoved += Math.hypot(
          player.x - prevX,
          player.y - prevY
        );
      }
    }

    resolveBinCollisions();
    player.animTime += dt * (player.isMoving ? 10 : 3);
    if (player.pickupAnim > 0) {
      player.pickupAnim = Math.max(0, player.pickupAnim - dt * 5);
    }
  }

  /**
   * Push the player out automatically if overlapping any bin or divider collider.
   */
  function resolveBinCollisions() {
    const { player, bins, dividers, width, height } = gameState;
    const colliders = [...bins.map((b) => b.collider), ...dividers];

    for (const c of colliders) {
      if (
        player.x < c.x + c.width &&
        player.x + player.width > c.x &&
        player.y < c.y + c.height &&
        player.y + player.height > c.y
      ) {
        const overlapLeft = player.x + player.width - c.x;
        const overlapRight = c.x + c.width - player.x;
        const overlapTop = player.y + player.height - c.y;
        const overlapBottom = c.y + c.height - player.y;

        const minOverlap = Math.min(
          overlapLeft,
          overlapRight,
          overlapTop,
          overlapBottom
        );

        if (minOverlap === overlapLeft) {
          player.x = c.x - player.width;
        } else if (minOverlap === overlapRight) {
          player.x = c.x + c.width;
        } else if (minOverlap === overlapTop) {
          player.y = c.y - player.height;
        } else {
          player.y = c.y + c.height;
        }

        player.x = Math.max(12, Math.min(width - player.width - 12, player.x));
        player.y = Math.max(
          CONFIG.WALL_HEIGHT + 6,
          Math.min(height - player.height - 14, player.y)
        );
      }
    }
  }

  /**
   * Animate bin lids smoothly when the player is near a bin's hit area.
   * @param {number} dt - Delta time in seconds.
   */
  function updateBins(dt) {
    const { player, bins } = gameState;
    const px = player.x + player.width / 2;
    const py = player.y + player.height / 2;

    for (const bin of bins) {
      const hb = bin.hitbox;
      const isNear =
        px >= hb.x - 16 &&
        px <= hb.x + hb.width + 16 &&
        py >= hb.y - 24 &&
        py <= hb.y + hb.height + 10;

      const target = isNear ? 1 : 0;
      bin.lidOpen += (target - bin.lidOpen) * Math.min(1, dt * 12);
    }
  }

  /**
   * Move waste items resting on conveyors along predictable paths.
   * @param {number} dt - Delta time in seconds.
   */
  function updateConveyors(dt) {
    for (const conv of gameState.conveyors) {
      const minX = conv.x + 8;
      const maxX = conv.x + conv.width - 42;

      for (const item of gameState.wasteItems) {
        const ix = item.x + item.width / 2;
        const iy = item.y + item.height / 2;

        if (
          ix >= conv.x &&
          ix <= conv.x + conv.width &&
          iy >= conv.y &&
          iy <= conv.y + conv.height
        ) {
          item.x += conv.dir * conv.speed * dt;
          if (item.x < minX) {
            item.x = maxX;
          } else if (item.x > maxX) {
            item.x = minX;
          }
        }
      }
    }
  }

  /**
   * Move shifting dividers smoothly along their telegraphed track.
   * @param {number} dt - Delta time in seconds.
   */
  function updateDividers(dt) {
    for (const div of gameState.dividers) {
      div.x += div.dir * div.speed * dt;
      if (div.x <= div.minX) {
        div.x = div.minX;
        div.dir = 1;
      } else if (div.x >= div.maxX) {
        div.x = div.maxX;
        div.dir = -1;
      }
    }
  }

  /**
   * Check that a spawn position is inside the playable area and clear of player and bins.
   */
  function isSafeSpawn(x, y, w, h) {
    if (
      x < 12 ||
      x + w > gameState.width - 12 ||
      y < CONFIG.WALL_HEIGHT + 8 ||
      y + h > gameState.height - 16
    ) {
      return false;
    }

    const p = gameState.player;
    if (
      x < p.x + p.width &&
      x + w > p.x &&
      y < p.y + p.height &&
      y + h > p.y
    ) {
      return false;
    }

    for (const bin of gameState.bins) {
      const b = bin.visual;
      if (
        x < b.x + b.width &&
        x + w > b.x &&
        y < b.y + b.height &&
        y + h > b.y
      ) {
        return false;
      }
    }

    return true;
  }

  /**
   * Spawn occasional waste batches on Level 3 conveyors.
   * @param {number} dt - Delta time in seconds.
   */
  function updateLevel3Batches(dt) {
    const bs = gameState.batchSpawn;
    if (gameState.level < 3 || bs.batchesRemaining <= 0) {
      return;
    }

    bs.timer += dt;
    if (bs.timer < bs.interval) {
      return;
    }

    bs.timer = 0;
    bs.batchesRemaining -= 1;

    const types = ["plastic", "paper", "glass", "metal"];
    const convs = gameState.conveyors;
    for (let i = 0; i < convs.length; i++) {
      const conv = convs[i];
      const type = types[(bs.nextId + i) % types.length];
      const x = conv.dir > 0 ? conv.x + 16 : conv.x + conv.width - 52;
      const y = conv.y + 4;
      if (isSafeSpawn(x, y, 36, 36)) {
        gameState.wasteItems.push(createWasteItem(type, x, y, bs.nextId++));
      }
    }
  }

  /**
   * Advance Level 1 tutorial steps only when the required action succeeds.
   */
  function updateTutorial() {
    const tut = gameState.tutorial;
    if (!tut.active) {
      return;
    }

    const { player } = gameState;

    if (tut.step === 0 && tut.distanceMoved >= 35) {
      tut.step = 1;
    } else if (tut.step === 1 && findNearestWasteItem() !== null) {
      tut.step = 2;
    } else if (tut.step === 2 && player.heldItem !== null) {
      tut.step = 3;
    } else if (tut.step === 3 && player.heldItem !== null) {
      const bin = findNearestBin();
      if (bin && bin.type === player.heldItem.type) {
        tut.step = 4;
      }
    } else if (tut.step >= 3 && tut.step <= 4 && player.heldItem === null) {
      // If item was dropped on the floor, return to pickup step
      tut.step = findNearestWasteItem() !== null ? 2 : 1;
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

    updatePlayer(dt);
    updateBins(dt);
    updateConveyors(dt);
    updateDividers(dt);
    updateLevel3Batches(dt);
    updateFeedbacks(dt);
    updateParticles(dt);
    updateTutorial();

    // Check level completion
    if (gameState.wasteItems.length === 0 && gameState.player.heldItem === null) {
      stopGameLoop();
      if (gameState.score < gameState.targetScore) {
        gameState.screen = "gameover";
        showStatusScreen("gameover");
      } else if (gameState.level >= CONFIG.MAX_LEVEL) {
        gameState.screen = "victory";
        playSound("levelComplete");
        showStatusScreen("victory");
      } else {
        gameState.screen = "levelComplete";
        playSound("levelComplete");
        showStatusScreen("levelComplete");
      }
      return;
    }

    // Level 1 is a safe tutorial room with no countdown timer
    if (gameState.level > 1) {
      gameState.timer = Math.max(0, gameState.timer - dt);
      if (gameState.timer === 0) {
        gameState.screen = "gameover";
        stopGameLoop();
        showStatusScreen("gameover");
      }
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

    // Machine indicator light (blinking)
    const blink = Math.sin(performance.now() * 0.005) > 0;
    ctx.fillStyle = blink ? "#22c55e" : "#15803d";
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
   * Draw a small material icon centered at (cx, cy) for a bin.
   */
  function drawBinIcon(type, cx, cy) {
    ctx.strokeStyle = PALETTE.outline;
    ctx.fillStyle = "#f8fafc";
    ctx.lineWidth = 1.8;

    if (type === "plastic") {
      roundRectPath(cx - 5, cy - 5, 10, 14, 3);
      ctx.fill();
      ctx.stroke();
      roundRectPath(cx - 3, cy - 9, 6, 4, 1);
      ctx.fill();
      ctx.stroke();
    } else if (type === "paper") {
      roundRectPath(cx - 8, cy - 6, 16, 13, 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy - 1);
      ctx.lineTo(cx + 5, cy - 1);
      ctx.moveTo(cx - 5, cy + 3);
      ctx.lineTo(cx + 3, cy + 3);
      ctx.stroke();
    } else if (type === "glass") {
      roundRectPath(cx - 6, cy - 6, 12, 14, 4);
      ctx.fill();
      ctx.stroke();
    } else {
      roundRectPath(cx - 6, cy - 7, 12, 14, 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy - 1);
      ctx.lineTo(cx + 5, cy - 1);
      ctx.moveTo(cx - 5, cy + 3);
      ctx.lineTo(cx + 5, cy + 3);
      ctx.stroke();
    }
  }

  /**
   * Draw shifting dividers with a telegraphed travel track and direction arrow.
   */
  function drawDividers() {
    for (const div of gameState.dividers) {
      // Telegraphed travel track
      ctx.save();
      ctx.strokeStyle = "rgba(250, 204, 21, 0.35)";
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(div.minX, div.y + div.height / 2);
      ctx.lineTo(div.maxX + div.width, div.y + div.height / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Divider body
      ctx.fillStyle = PALETTE.shadow;
      roundRectPath(div.x + 3, div.y + 4, div.width, div.height, 6);
      ctx.fill();

      ctx.fillStyle = "#64748b";
      ctx.strokeStyle = PALETTE.outline;
      ctx.lineWidth = 2.5;
      roundRectPath(div.x, div.y, div.width, div.height, 6);
      ctx.fill();
      ctx.stroke();

      // Direction indicator chevron
      const cx = div.x + div.width / 2;
      const cy = div.y + div.height / 2;
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 4 * div.dir, cy - 5);
      ctx.lineTo(cx + 4 * div.dir, cy);
      ctx.lineTo(cx - 4 * div.dir, cy + 5);
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * Draw slow conveyor belts with directional chevrons.
   */
  function drawConveyors() {
    for (const conv of gameState.conveyors) {
      ctx.fillStyle = PALETTE.shadow;
      roundRectPath(conv.x + 3, conv.y + 4, conv.width, conv.height, 8);
      ctx.fill();

      ctx.fillStyle = PALETTE.machineDark;
      ctx.strokeStyle = PALETTE.outline;
      ctx.lineWidth = 2.5;
      roundRectPath(conv.x, conv.y, conv.width, conv.height, 8);
      ctx.fill();
      ctx.stroke();

      // Directional chevrons
      ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
      ctx.lineWidth = 2;
      const step = 36;
      const offset = ((performance.now() * 0.03 * conv.dir) % step + step) % step;

      for (let x = conv.x + 16 + offset; x < conv.x + conv.width - 16; x += step) {
        const cy = conv.y + conv.height / 2;
        ctx.beginPath();
        ctx.moveTo(x - 5 * conv.dir, cy - 7);
        ctx.lineTo(x + 5 * conv.dir, cy);
        ctx.lineTo(x - 5 * conv.dir, cy + 7);
        ctx.stroke();
      }
    }
  }

  /**
   * Draw a recycling bin with animated lid, icon, and text label.
   */
  function drawBin(bin) {
    const palette = PALETTE.types[bin.type];
    const { x, y, width, height } = bin.visual;
    const lidLift = bin.lidOpen * 10;

    // Shadow
    ctx.fillStyle = PALETTE.shadow;
    roundRectPath(x + 4, y + 6, width, height, 10);
    ctx.fill();

    // Dark interior slot visible when lid opens
    if (bin.lidOpen > 0.05) {
      ctx.fillStyle = PALETTE.outline;
      roundRectPath(x + 6, y + 4, width - 12, 12, 4);
      ctx.fill();
    }

    // Bin body
    ctx.fillStyle = palette.fill;
    ctx.strokeStyle = PALETTE.outline;
    ctx.lineWidth = 2.5;
    roundRectPath(x, y + 8, width, height - 8, 10);
    ctx.fill();
    ctx.stroke();

    // Highlight strip
    ctx.fillStyle = PALETTE.highlight;
    roundRectPath(x + 6, y + 20, 8, height - 28, 4);
    ctx.fill();

    // Animated top lid rim
    ctx.fillStyle = palette.dark;
    ctx.strokeStyle = PALETTE.outline;
    ctx.lineWidth = 2.5;
    roundRectPath(x - 3, y - lidLift, width + 6, 15, 6);
    ctx.fill();
    ctx.stroke();

    // Material icon + text label
    drawBinIcon(bin.type, x + width / 2, y + 36);

    ctx.fillStyle = PALETTE.outline;
    ctx.font = "bold 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(palette.label, x + width / 2, y + height - 14);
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

    // Small readable material badge below the item
    ctx.fillStyle = PALETTE.outline;
    roundRectPath(cx - 12, item.y + item.height - 2, 24, 13, 4);
    ctx.fill();

    ctx.fillStyle = palette.fill;
    ctx.font = "bold 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(item.symbol, cx, item.y + item.height + 5);
  }

  /**
   * Draw the player character with facing direction and idle/walking animation.
   */
  function drawPlayer(player) {
    const cx = player.x + player.width / 2;
    const bob = player.isMoving
      ? Math.abs(Math.sin(player.animTime)) * -3
      : Math.sin(player.animTime) * 1.2;
    const cy = player.y + player.height / 2 + bob;
    const stride = player.isMoving ? Math.sin(player.animTime) * 5 : 0;

    // Shadow
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(cx, player.y + player.height + 2, 20, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Boots / feet with walking stride
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = PALETTE.outline;
    ctx.lineWidth = 2;
    roundRectPath(cx - 11, player.y + player.height - 9 + stride, 8, 9, 3);
    ctx.fill();
    ctx.stroke();
    roundRectPath(cx + 3, player.y + player.height - 9 - stride, 8, 9, 3);
    ctx.fill();
    ctx.stroke();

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

    // Facing direction eyes
    if (player.facing !== "up") {
      const eyeOffsetX =
        player.facing === "left" ? -4 : player.facing === "right" ? 4 : 0;
      const eyeOffsetY = player.facing === "down" ? 1 : -1;

      ctx.fillStyle = PALETTE.outline;
      ctx.beginPath();
      ctx.arc(cx - 4 + eyeOffsetX, cy - 11 + eyeOffsetY, 2, 0, Math.PI * 2);
      ctx.arc(cx + 4 + eyeOffsetX, cy - 11 + eyeOffsetY, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Carried item above player's head with pick-up pop motion
    if (player.heldItem) {
      const item = player.heldItem;
      const pop = Math.sin(player.pickupAnim * Math.PI) * 8;
      item.x = cx - item.width / 2;
      item.y = player.y - item.height - 8 + bob - pop;
      drawWasteItem(item);
    }
  }

  /**
   * Draw a short interaction hint when the player is close to an item or bin.
   */
  function drawInteractionHint() {
    if (gameState.screen !== "playing") {
      return;
    }

    const { player } = gameState;
    let text = null;
    let hx = 0;
    let hy = 0;

    if (player.heldItem === null) {
      const item = findNearestWasteItem();
      if (item) {
        text = "[E] Pick up";
        hx = item.x + item.width / 2;
        hy = item.y - 16;
      }
    } else {
      const bin = findNearestBin();
      if (bin) {
        text = `[E] Drop in ${PALETTE.types[bin.type].label}`;
        hx = bin.visual.x + bin.visual.width / 2;
        hy = bin.visual.y - 22;
      }
    }

    if (!text) {
      return;
    }

    ctx.font = "bold 11px system-ui, sans-serif";
    const padX = 10;
    const textW = ctx.measureText(text).width;
    const boxW = textW + padX * 2;
    const boxH = 22;

    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 1.5;
    roundRectPath(hx - boxW / 2, hy - boxH / 2, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, hx, hy + 1);
  }

  /**
   * Draw subtle, short-lived particles.
   */
  function drawParticles() {
    for (const p of gameState.particles) {
      const alpha = Math.max(0, 1 - p.timer / p.duration);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * Draw active sorting feedback effects.
   */
  function drawFeedbacks() {
    for (const fb of gameState.feedbacks) {
      const progress = fb.timer / fb.duration;
      const alpha = Math.max(0, 1 - progress);
      const yOffset = progress * 24;

      ctx.save();
      ctx.globalAlpha = alpha;

      ctx.strokeStyle = fb.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(fb.x, fb.y + 18, 14 + progress * 18, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = "bold 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = PALETTE.outline;
      ctx.fillText(fb.text, fb.x + 1, fb.y - yOffset + 1);
      ctx.fillStyle = fb.color;
      ctx.fillText(fb.text, fb.x, fb.y - yOffset);

      ctx.restore();
    }
  }

  /**
   * Draw the readable HUD (score, level, remaining waste, timer, and objective).
   */
  function drawHUD() {
    const { width, score, level, timer, wasteItems, player } = gameState;
    const remaining = wasteItems.length + (player.heldItem ? 1 : 0);

    ctx.save();
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.textBaseline = "middle";

    // Left HUD pill: Score (with target on Level 2+), Level, Remaining
    const scorePart =
      gameState.targetScore > 0
        ? `Score: ${score}/${gameState.targetScore}`
        : `Score: ${score}`;
    const leftText = `${scorePart}  •  Lvl: ${level}  •  Left: ${remaining}`;
    const leftW = Math.min(width * 0.42, ctx.measureText(leftText).width + 24);
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.5;
    roundRectPath(14, 14, leftW, 30, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "left";
    ctx.fillText(leftText, 26, 29, leftW - 24);

    // Right HUD pill: Timer (or Tutorial badge on Level 1)
    const isTutorial = level === 1;
    const timeText = isTutorial ? "Tutorial" : `Time: ${Math.ceil(timer)}s`;
    const rightW = Math.max(96, ctx.measureText(timeText).width + 24);
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.strokeStyle = !isTutorial && timer <= 10 ? "#f87171" : "#334155";
    roundRectPath(width - rightW - 14, 14, rightW, 30, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = !isTutorial && timer <= 10 ? "#f87171" : "#22c55e";
    ctx.textAlign = "center";
    ctx.fillText(timeText, width - rightW / 2 - 14, 29);

    // Short objective text below the overhead sign
    const objectiveText =
      level === 1
        ? "Objective: Sort all waste into matching bins"
        : level === 2
        ? `Objective: Reach ${gameState.targetScore} pts before time runs out`
        : `Objective: Reach ${gameState.targetScore} pts & sort all batches`;

    ctx.fillStyle = "rgba(248, 250, 252, 0.85)";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(objectiveText, width / 2, 72, width - 40);

    // Low-time warning banner on timed levels
    if (!isTutorial && timer > 0 && timer <= 15) {
      const pulse = 0.65 + 0.35 * Math.sin(performance.now() * 0.01);
      ctx.fillStyle = `rgba(248, 113, 113, ${pulse})`;
      ctx.font = "bold 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Hurry! Low time!", width / 2, CONFIG.WALL_HEIGHT + 18);
    }

    ctx.restore();
  }

  /**
   * Draw Level 1 guided tutorial highlight and single-step instruction banner.
   */
  function drawTutorial() {
    const tut = gameState.tutorial;
    if (!tut.active || gameState.screen !== "playing") {
      return;
    }

    const pulse = 0.6 + 0.4 * Math.sin(performance.now() * 0.006);

    // Highlight relevant waste item or matching bin
    if ((tut.step === 1 || tut.step === 2) && gameState.wasteItems.length > 0) {
      const target = findNearestWasteItem() || gameState.wasteItems[0];
      const cx = target.x + target.width / 2;
      const cy = target.y + target.height / 2;
      ctx.save();
      ctx.strokeStyle = `rgba(250, 204, 21, ${pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 26 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      // Low-time warning banner on timed levels
    if (!isTutorial && timer > 0 && timer <= 15) {
      const pulse = 0.65 + 0.35 * Math.sin(performance.now() * 0.01);
      ctx.fillStyle = `rgba(248, 113, 113, ${pulse})`;
      ctx.font = "bold 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Hurry! Low time!", width / 2, CONFIG.WALL_HEIGHT + 18);
    }

    ctx.restore();
    } else if (
      (tut.step === 3 || tut.step === 4) &&
      gameState.player.heldItem !== null
    ) {
      const targetBin = gameState.bins.find(
        (b) => b.type === gameState.player.heldItem.type
      );
      if (targetBin) {
        const v = targetBin.visual;
        ctx.save();
        ctx.strokeStyle = `rgba(34, 197, 94, ${pulse})`;
        ctx.lineWidth = 3.5;
        roundRectPath(v.x - 6, v.y - 6, v.width + 12, v.height + 12, 12);
        ctx.stroke();
        // Low-time warning banner on timed levels
    if (!isTutorial && timer > 0 && timer <= 15) {
      const pulse = 0.65 + 0.35 * Math.sin(performance.now() * 0.01);
      ctx.fillStyle = `rgba(248, 113, 113, ${pulse})`;
      ctx.font = "bold 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Hurry! Low time!", width / 2, CONFIG.WALL_HEIGHT + 18);
    }

    ctx.restore();
      }
    }

    const instructions = [
      "Step 1: Use WASD or Arrow Keys to move around.",
      "Step 2: Walk up to a highlighted waste item.",
      "Step 3: Press E to pick up the waste item.",
      "Step 4: Walk to the highlighted matching bin.",
      "Step 5: Press E to drop the item into the bin.",
      "Great! Sort the remaining items to finish Level 1.",
    ];

    const text = instructions[tut.step] || instructions[instructions.length - 1];
    ctx.save();
    ctx.font = "bold 12px system-ui, sans-serif";
    const boxW = Math.min(gameState.width - 32, ctx.measureText(text).width + 28);
    const boxX = (gameState.width - boxW) / 2;
    const boxY = CONFIG.WALL_HEIGHT + 8;

    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 1.5;
    roundRectPath(boxX, boxY, boxW, 28, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fef08a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, gameState.width / 2, boxY + 14, boxW - 16);
    // Low-time warning banner on timed levels
    if (!isTutorial && timer > 0 && timer <= 15) {
      const pulse = 0.65 + 0.35 * Math.sin(performance.now() * 0.01);
      ctx.fillStyle = `rgba(248, 113, 113, ${pulse})`;
      ctx.font = "bold 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Hurry! Low time!", width / 2, CONFIG.WALL_HEIGHT + 18);
    }

    ctx.restore();
  }

  /**
   * Render the current frame to the 2D canvas.
   */
  function render() {
    const { width, height } = gameState;
    ctx.clearRect(0, 0, width, height);

    drawEnvironment();
    drawMachinesAndDecor();
    drawConveyors();
    drawDividers();

    gameState.bins.forEach(drawBin);
    gameState.wasteItems.forEach(drawWasteItem);
    drawPlayer(gameState.player);
    drawInteractionHint();
    drawParticles();
    drawFeedbacks();
    drawTutorial();
    drawHUD();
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

    const dt = Math.max(
      0,
      Math.min((timestamp - gameState.lastTimestamp) / 1000, CONFIG.MAX_DT)
    );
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
    statusOverlay.classList.add("hidden");
    gameState.screen = "playing";
    gameState.lastTimestamp = performance.now();
    gameState.animationFrameId = requestAnimationFrame(gameLoop);
  }

  /**
   * Advance to the next level while preserving score.
   */
  function startNextLevel() {
    stopGameLoop();
    gameState.level += 1;
    gameState.targetScore = getTargetScore(gameState.level);
    gameState.timer =
      gameState.level === 2 ? 75 : gameState.level === 3 ? 65 : CONFIG.INITIAL_TIMER;
    gameState.batchSpawn = {
      timer: 0,
      interval: 14,
      batchesRemaining: gameState.level === 3 ? 2 : 0,
      nextId: 100,
    };
    gameState.isPaused = false;
    gameState.bins = createBins();
    gameState.conveyors = createConveyors();
    gameState.dividers = createDividers();
    gameState.wasteItems = spawnLevelWasteItems();
    gameState.feedbacks = [];
    gameState.particles = [];
    gameState.tutorial = {
      active: gameState.level === 1,
      step: 0,
      distanceMoved: 0,
    };
    gameState.batchSpawn = {
      timer: 0,
      interval: 14,
      batchesRemaining: 0,
      nextId: 100,
    };
    gameState.player.x = (gameState.width - gameState.player.width) / 2;
    gameState.player.y = CONFIG.WALL_HEIGHT + 24;
    gameState.player.heldItem = null;
    gameState.tutorial = {
      active: false,
      step: 0,
      distanceMoved: 0,
    };
    gameState.keys.clear();

    statusOverlay.classList.add("hidden");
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
      gameState.player.x = Math.max(
        12,
        Math.min(gameState.width - gameState.player.width - 12, gameState.player.x)
      );
      gameState.player.y = Math.max(
        CONFIG.WALL_HEIGHT + 6,
        Math.min(gameState.height - gameState.player.height - 14, gameState.player.y)
      );
      render();
    });

    window.addEventListener("keydown", (event) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
        event.preventDefault();
      }
      gameState.keys.add(event.code);

      if (event.code === "KeyE" && !event.repeat) {
        handleInteraction();
      }

      if (event.key === "p" || event.key === "P" || event.key === "Escape") {
        togglePause();
      }

      if (event.key === "m" || event.key === "M") {
        toggleMute();
      }
    });

    window.addEventListener("keyup", (event) => {
      gameState.keys.delete(event.code);
    });

    window.addEventListener("blur", () => {
      gameState.tutorial = {
      active: false,
      step: 0,
      distanceMoved: 0,
    };
    gameState.keys.clear();
    });

    playButton.addEventListener("click", () => {
      playSound("button");
      startGame();
    });

    primaryActionBtn.addEventListener("click", () => {
      playSound("button");
      if (gameState.screen === "playing" && gameState.isPaused) {
        togglePause();
      } else if (gameState.screen === "levelComplete") {
        startNextLevel();
      } else {
        startGame();
      }
    });

    secondaryActionBtn.addEventListener("click", () => {
      playSound("button");
      startGame();
    });

    muteButton.addEventListener("click", toggleMute);
  }

  init();
})();
