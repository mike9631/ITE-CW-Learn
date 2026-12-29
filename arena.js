// Boss Rush arena: a small 2D canvas shoot-'em-up.
// The player auto-fires upward and moves left/right to dodge falling
// enemies. Normal enemies die in one hit; a boss appears periodically and
// needs several hits. Defeating a boss pauses the game and asks the host
// page (via onBossDefeated) to show a quiz question.
const WIDTH = 480;
const HEIGHT = 640;
const PLAYER_Y = HEIGHT - 56;
const PLAYER_HALF_W = 22;
const PLAYER_SPEED = 300; // px/sec
const BULLET_SPEED = 460;
const FIRE_INTERVAL = 260; // ms
const NORMAL_SPAWN_INTERVAL = 950; // ms
const NORMAL_SPEED_MIN = 70;
const NORMAL_SPEED_MAX = 120;
const NORMAL_RADIUS = 16;
const BOSS_EVERY_KILLS = 6;
const BOSS_HP = 5;
const BOSS_SPEED = 70;
const BOSS_RADIUS = 36;

const ENEMY_SPRITE_PATHS = ["./assets/enemy1.png", "./assets/enemy2.png", "./assets/enemy3.png", "./assets/enemy4.png", "./assets/enemy5.png"];
const BOSS_SPRITE_PATHS = ["./assets/boss1.png", "./assets/boss2.png", "./assets/boss3.png", "./assets/boss4.png", "./assets/boss5.png"];

function rand(min, max) {
  return min + Math.random() * (max - min);
}

// Loads a sprite image and strips its flat backdrop color (generated art
// sometimes comes back on black, sometimes on white) so it composites
// cleanly over the arena's dark sky gradient. Resolves to null on failure
// so callers can fall back to a plain drawn shape.
function loadSprite(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const off = document.createElement("canvas");
      off.width = img.naturalWidth;
      off.height = img.naturalHeight;
      const octx = off.getContext("2d");
      octx.drawImage(img, 0, 0);
      const imageData = octx.getImageData(0, 0, off.width, off.height);
      const pixels = imageData.data;
      const corners = [
        0,
        (off.width - 1) * 4,
        (off.height - 1) * off.width * 4,
        ((off.height - 1) * off.width + off.width - 1) * 4,
      ];
      let br = 0, bg = 0, bb = 0;
      corners.forEach((i) => { br += pixels[i]; bg += pixels[i + 1]; bb += pixels[i + 2]; });
      br /= corners.length; bg /= corners.length; bb /= corners.length;
      const threshold = 44;
      for (let i = 0; i < pixels.length; i += 4) {
        const dr = pixels[i] - br, dg = pixels[i + 1] - bg, db = pixels[i + 2] - bb;
        if (Math.sqrt(dr * dr + dg * dg + db * db) < threshold) pixels[i + 3] = 0;
      }
      octx.putImageData(imageData, 0, 0);
      resolve(off);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export class Arena {
  constructor(container, opts) {
    this.opts = opts;
    this.container = container;
    this.canvas = document.createElement("canvas");
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.canvas.className = "arena-canvas";
    container.append(this.canvas);
    this.ctx = this.canvas.getContext("2d");

    this.lives = 3;
    this.normalKills = 0;
    this.bossKills = 0;
    this.running = true;
    this.paused = false;
    this.awaitingAnswer = false;

    this.player = {x: WIDTH / 2};
    this.moveDir = 0; // -1, 0, 1
    this.bullets = [];
    this.enemies = [];
    this.boss = null;
    this.killsSinceBoss = 0;
    this.lastFire = 0;
    this.spawnAccumulator = 0;

    this.keydownHandler = (event) => this.onKey(event, true);
    this.keyupHandler = (event) => this.onKey(event, false);
    window.addEventListener("keydown", this.keydownHandler);
    window.addEventListener("keyup", this.keyupHandler);

    if (opts.touch) this.buildTouchControls();

    this.sprites = {
      ship: null,
      enemies: ENEMY_SPRITE_PATHS.map(() => null),
      bosses: BOSS_SPRITE_PATHS.map(() => null),
    };
    loadSprite(opts.shipSprite || "./assets/ship_teal.png").then((sprite) => { this.sprites.ship = sprite; });
    ENEMY_SPRITE_PATHS.forEach((path, i) => { loadSprite(path).then((sprite) => { this.sprites.enemies[i] = sprite; }); });
    BOSS_SPRITE_PATHS.forEach((path, i) => { loadSprite(path).then((sprite) => { this.sprites.bosses[i] = sprite; }); });

    this.lastTime = performance.now();
    this.loopHandle = requestAnimationFrame((t) => this.loop(t));
  }

  onKey(event, down) {
    if (["ArrowLeft", "KeyA"].includes(event.code)) { this.left = down; this.updateMoveDir(); }
    else if (["ArrowRight", "KeyD"].includes(event.code)) { this.right = down; this.updateMoveDir(); }
    else return;
    event.preventDefault();
  }

  updateMoveDir() {
    this.moveDir = (this.left ? -1 : 0) + (this.right ? 1 : 0);
  }

  buildTouchControls() {
    const wrap = document.createElement("div");
    wrap.className = "arena-touch";
    wrap.innerHTML = `
      <button type="button" class="arena-touch-btn" data-dir="-1" aria-label="Move left">◀</button>
      <button type="button" class="arena-touch-btn" data-dir="1" aria-label="Move right">▶</button>`;
    const setDir = (dir) => { this.moveDir = dir; };
    wrap.querySelectorAll(".arena-touch-btn").forEach((button) => {
      const dir = Number(button.dataset.dir);
      const start = (event) => { event.preventDefault(); setDir(dir); };
      const end = (event) => { event.preventDefault(); if (this.moveDir === dir) setDir(0); };
      button.addEventListener("pointerdown", start);
      button.addEventListener("pointerup", end);
      button.addEventListener("pointerleave", end);
      button.addEventListener("pointercancel", end);
    });
    this.touchWrap = wrap;
    this.container.append(wrap);
  }

  pause() { this.paused = true; }

  resume() {
    if (!this.running) return;
    this.paused = false;
    this.lastTime = performance.now();
  }

  // Called by the host page after the quiz modal for a defeated boss has
  // been answered. `correct` tells us whether to credit the boss kill.
  resolveBossAnswer(correct) {
    if (correct) this.bossKills++;
    this.awaitingAnswer = false;
    this.paused = false;
    this.lastTime = performance.now();
  }

  // Called instead of resolveBossAnswer when there was no question to ask
  // (the level's current question bank is fully answered already) -- the
  // boss still dies, but it must not count as a correctly-answered question.
  dismissBossNoQuestion() {
    this.awaitingAnswer = false;
    this.paused = false;
    this.lastTime = performance.now();
  }

  destroy() {
    this.running = false;
    if (this.loopHandle) cancelAnimationFrame(this.loopHandle);
    window.removeEventListener("keydown", this.keydownHandler);
    window.removeEventListener("keyup", this.keyupHandler);
    this.canvas.remove();
    this.touchWrap?.remove();
  }

  spawnNormal() {
    this.enemies.push({
      x: rand(NORMAL_RADIUS, WIDTH - NORMAL_RADIUS),
      y: -NORMAL_RADIUS,
      r: NORMAL_RADIUS,
      speed: rand(NORMAL_SPEED_MIN, NORMAL_SPEED_MAX),
      spriteIndex: Math.floor(Math.random() * ENEMY_SPRITE_PATHS.length),
    });
  }

  spawnBoss() {
    this.boss = {
      x: WIDTH / 2,
      y: -BOSS_RADIUS - 10,
      r: BOSS_RADIUS,
      hp: BOSS_HP,
      maxHp: BOSS_HP,
      dir: 1,
      settled: false,
      spriteIndex: Math.floor(Math.random() * BOSS_SPRITE_PATHS.length),
    };
  }

  loop(now) {
    if (!this.running) return;
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (!this.paused) this.update(dt, now);
    this.draw();
    this.loopHandle = requestAnimationFrame((t) => this.loop(t));
  }

  update(dt, now) {
    this.player.x = Math.max(PLAYER_HALF_W, Math.min(WIDTH - PLAYER_HALF_W, this.player.x + this.moveDir * PLAYER_SPEED * dt));

    if (now - this.lastFire >= FIRE_INTERVAL) {
      this.lastFire = now;
      this.bullets.push({x: this.player.x, y: PLAYER_Y - 18});
    }
    this.bullets.forEach((bullet) => { bullet.y -= BULLET_SPEED * dt; });
    this.bullets = this.bullets.filter((bullet) => bullet.y > -10);

    if (!this.boss) {
      this.spawnAccumulator += dt * 1000;
      if (this.spawnAccumulator >= NORMAL_SPAWN_INTERVAL) {
        this.spawnAccumulator = 0;
        this.spawnNormal();
      }
    }

    this.enemies.forEach((enemy) => { enemy.y += enemy.speed * dt; });

    if (this.boss) {
      const boss = this.boss;
      if (boss.y < 110) {
        boss.y += 60 * dt;
      } else {
        boss.settled = true;
        boss.x += boss.dir * BOSS_SPEED * dt;
        if (boss.x < boss.r + 10 || boss.x > WIDTH - boss.r - 10) boss.dir *= -1;
      }
    }

    this.resolveCollisions();
  }

  resolveCollisions() {
    // Bullets vs normal enemies.
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      for (const bullet of this.bullets) {
        if (bullet.dead) continue;
        const dx = bullet.x - enemy.x;
        const dy = bullet.y - enemy.y;
        if (dx * dx + dy * dy <= enemy.r * enemy.r) {
          bullet.dead = true;
          enemy.dead = true;
          this.normalKills++;
          this.opts.onNormalKill?.(this.normalKills);
          this.killsSinceBoss++;
          break;
        }
      }
    }

    // Bullets vs boss.
    if (this.boss && this.boss.settled) {
      const boss = this.boss;
      for (const bullet of this.bullets) {
        if (bullet.dead) continue;
        const dx = bullet.x - boss.x;
        const dy = bullet.y - boss.y;
        if (dx * dx + dy * dy <= boss.r * boss.r) {
          bullet.dead = true;
          boss.hp--;
          if (boss.hp <= 0) {
            this.boss = null;
            this.killsSinceBoss = 0;
            this.awaitingAnswer = true;
            this.paused = true;
            this.opts.onBossDefeated?.();
          }
          break;
        }
      }
    }

    this.bullets = this.bullets.filter((bullet) => !bullet.dead);

    // Enemies crossing the player's row only hurt if they actually overlap
    // the player; otherwise they were successfully dodged and keep flying
    // past until they fully exit the bottom of the screen.
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      if (!enemy.passedPlayer && enemy.y + enemy.r >= PLAYER_Y - 14) {
        enemy.passedPlayer = true;
        if (Math.abs(enemy.x - this.player.x) < enemy.r + PLAYER_HALF_W) {
          enemy.dead = true;
          this.loseLife();
        }
      }
      if (enemy.y - enemy.r > HEIGHT) enemy.dead = true;
    }
    this.enemies = this.enemies.filter((enemy) => !enemy.dead);

    // Boss colliding with the player directly.
    if (this.boss && this.boss.settled) {
      const boss = this.boss;
      if (boss.y + boss.r >= PLAYER_Y - 14 && Math.abs(boss.x - this.player.x) < boss.r + PLAYER_HALF_W) {
        this.loseLife();
        boss.y = PLAYER_Y - 14 - boss.r - 4;
      }
    }

    // Spawn a boss once enough normal kills have accumulated.
    if (!this.boss && !this.awaitingAnswer && this.killsSinceBoss >= BOSS_EVERY_KILLS) {
      this.killsSinceBoss = 0;
      this.spawnBoss();
    }
  }

  loseLife() {
    if (this.lives <= 0) return;
    this.lives--;
    this.opts.onLifeLost?.(this.lives);
    if (this.lives <= 0) {
      this.running = false;
      this.paused = true;
      this.opts.onGameOver?.({normalKills: this.normalKills, bossKills: this.bossKills});
    }
  }

  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, "#0a1024");
    sky.addColorStop(1, "#141f3a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (this.sprites.ship) {
      const w = PLAYER_HALF_W * 3.2;
      ctx.drawImage(this.sprites.ship, this.player.x - w / 2, PLAYER_Y - w * 0.62, w, w);
    } else {
      ctx.fillStyle = this.opts.skinColor || "#53e9c2";
      ctx.beginPath();
      ctx.moveTo(this.player.x, PLAYER_Y - 20);
      ctx.lineTo(this.player.x - PLAYER_HALF_W, PLAYER_Y + 16);
      ctx.lineTo(this.player.x + PLAYER_HALF_W, PLAYER_Y + 16);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = "#fff0b3";
    this.bullets.forEach((bullet) => {
      ctx.fillRect(bullet.x - 2, bullet.y - 7, 4, 14);
    });

    this.enemies.forEach((enemy) => {
      const sprite = this.sprites.enemies[enemy.spriteIndex];
      if (sprite) {
        const w = enemy.r * 2.6;
        ctx.drawImage(sprite, enemy.x - w / 2, enemy.y - w / 2, w, w);
      } else {
        ctx.fillStyle = "#ff6b6b";
        ctx.beginPath();
        ctx.arc(enemy.x, enemy.y, enemy.r, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    if (this.boss) {
      const boss = this.boss;
      const sprite = this.sprites.bosses[boss.spriteIndex];
      if (sprite) {
        const w = boss.r * 2.5;
        ctx.drawImage(sprite, boss.x - w / 2, boss.y - w / 2, w, w);
      } else {
        ctx.fillStyle = "#b453ff";
        ctx.beginPath();
        ctx.arc(boss.x, boss.y, boss.r, 0, Math.PI * 2);
        ctx.fill();
      }
      const barWidth = 120;
      const barX = boss.x - barWidth / 2;
      const barY = boss.y - boss.r - 18;
      ctx.fillStyle = "#1b2940";
      ctx.fillRect(barX, barY, barWidth, 8);
      ctx.fillStyle = "#ff6b6b";
      ctx.fillRect(barX, barY, barWidth * (boss.hp / boss.maxHp), 8);
    }
  }
}
