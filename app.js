import {Arena} from "./arena.js";
import {ANSWER_SALT, ITEMS, LEVELS} from "./content.js";

const app = document.querySelector("#app");
const actions = document.querySelector("#top-actions");
const notice = document.querySelector("#notice");
// Deliberately different from the parkour game's key so progress in the two
// games never overwrite each other when played from the same browser/origin.
const STORAGE_KEY = "orb-academy-bossrush-v1";
const NORMAL_POINTS = 1;
const BOSS_POINTS = 2;
// Correct answers needed (lifetime, for this level) to unlock the next level.
// Fixed and the same for every level, independent of how many questions that
// level currently has -- so adding more questions later never changes when
// levels unlock.
const UNLOCK_THRESHOLD = 5;
let arena = null;
let currentLevel = null;
let currentQuestion = null;
let currentPage = "welcome";
let sessionEarned = 0; // points banked so far during the current arena run, for end-of-run display
let runBest = 0; // this level's best-ever points, captured when the run starts, for live comparison
const isTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;

const h = (value) => String(value).replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));

function defaultState() {
  return {
    visited: false,
    displayName: "",
    balance: 0,
    score: 0,
    skin: "teal",
    inventory: ["teal"],
    levels: {},
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return {...defaultState(), ...parsed, levels: parsed.levels || {}};
  } catch {
    return defaultState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

let state = loadState();

async function sha256hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function levelState(id) {
  if (!state.levels[id]) state.levels[id] = {answers: {}, bestNormalKills: 0, bestBossCorrect: 0};
  return state.levels[id];
}

// Total banked points for a level: every correctly-answered boss question
// (worth BOSS_POINTS, permanent once earned -- a question leaves the pool
// for good once answered correctly, so this can only ever grow) plus the
// best normal-kill count reached in any single attempt (worth NORMAL_POINTS
// each). Both only ever go up, so replays can only add points not already
// earned.
function levelPoints(entry) {
  return Object.keys(entry.answers).length * BOSS_POINTS + entry.bestNormalKills * NORMAL_POINTS;
}

// Levels never "complete" -- the question bank can always grow, so this is
// an endless high-score mode. The next level unlocks once this one's
// lifetime correct-answer count reaches UNLOCK_THRESHOLD.
function levelMastered(id) {
  const entry = levelState(id);
  return Object.keys(entry.answers).length >= UNLOCK_THRESHOLD;
}

function levelUnlocked(id) {
  return id === 1 || levelMastered(id - 1);
}

function levelSummaries() {
  return LEVELS.map((level, index) => {
    const id = index + 1;
    const entry = levelState(id);
    return {
      id, title: level.title, unlocked: levelUnlocked(id),
      mastered: levelMastered(id), points: levelPoints(entry),
      bestBossCorrect: entry.bestBossCorrect,
      lifetimeCorrect: Object.keys(entry.answers).length,
      started: Object.keys(entry.answers).length > 0 || entry.bestNormalKills > 0,
    };
  });
}

function levelDetails(id) {
  const level = LEVELS[id - 1];
  const entry = levelState(id);
  return {
    id, title: level.title, notes: level.notes,
    bestBossCorrect: entry.bestBossCorrect,
    mastered: levelMastered(id),
    started: Object.keys(entry.answers).length > 0 || entry.bestNormalKills > 0,
  };
}

function pendingPool(id) {
  const level = LEVELS[id - 1];
  const entry = levelState(id);
  return level.questions.map((_, index) => index).filter((index) => !(index in entry.answers));
}

function toast(message, error = false) {
  notice.innerHTML = `<div class="toast${error ? " error" : ""}">${h(message)}</div>`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { notice.textContent = ""; }, 5000);
}

function stopArena() {
  if (arena) arena.destroy();
  arena = null;
  document.querySelector(".overlay")?.remove();
}

function setPage(page) {
  stopArena();
  currentPage = page;
}

function renderTop() {
  actions.innerHTML = state.visited
    ? `<span class="user-label">${h(state.displayName || "Pilot")}</span>`
    : '<span class="user-label">LEARN · FIGHT · LEVEL UP</span>';
}

function showWelcome() {
  setPage("welcome");
  renderTop();
  app.innerHTML = `<section class="hero">
    <div><div class="eyebrow">A new way to study · C1 Green Electronics</div>
      <h1>Learn more.<br><em>Clear more bosses.</em></h1>
      <p class="lead">Fly your starcraft, blast down waves of meteors and defeat bosses to answer questions and master green electronics. Three lives per run.</p>
      <div class="features"><span class="feature"><b>01</b> READ THE NOTES</span><span class="feature"><b>02</b> DEFEAT BOSSES</span><span class="feature"><b>03</b> ANSWER TO WIN</span></div>
    </div>
    <div class="card auth-card">
      <h2>Ready to start?</h2>
      <p class="muted small">No account needed. Your progress is saved on this device only.</p>
      <form id="welcome-form">
        <label for="display-name">What should we call you? (optional)</label>
        <input id="display-name" name="display_name" maxlength="32" placeholder="Pilot">
        <button class="btn full" type="submit">Start learning →</button>
      </form>
    </div></section>`;
}

async function showHub() {
  setPage("hub");
  renderTop();
  const levels = levelSummaries();
  const mastered = levels.filter((level) => level.mastered).length;
  app.innerHTML = `<section class="page">
    <div class="page-head"><div><div class="eyebrow">Your learning journey</div><h2>Ready, ${h(state.displayName || "Pilot")}?</h2>
      <p class="muted">Study the notes, blast through each level, and defeat bosses to answer what you know. Levels never run out — chase a higher score any time.</p></div>
      <div class="stats"><div class="stat"><strong>${state.balance}</strong><span>Points available</span></div><div class="stat"><strong>${state.score}</strong><span>Points earned</span></div><div class="stat"><strong>${mastered}/${levels.length}</strong><span>Levels mastered</span></div></div></div>
    <div class="section-header"><h2>Learning levels</h2><div class="row"><button class="btn secondary" data-action="settings">Settings</button><button class="btn secondary" data-action="shop">Visit shop ↗</button></div></div>
    <div class="grid">${levels.map((level) => `<article class="level-card${level.unlocked ? "" : " locked"}">
      <div class="card-top"><span class="level-number">LEVEL ${String(level.id).padStart(2, "0")}</span><span class="tag${level.mastered ? " done" : ""}">${level.mastered ? "MASTERED" : level.unlocked ? "UNLOCKED" : "LOCKED"}</span></div>
      <h3>${h(level.title)}</h3><span class="muted small">${level.bestBossCorrect} / ∞ questions answered (best run) · ${level.points} pts banked</span>
      <progress value="${Math.min(level.lifetimeCorrect, UNLOCK_THRESHOLD)}" max="${UNLOCK_THRESHOLD}" aria-label="Progress to unlock next level"></progress>
      <button class="btn ${level.started ? "secondary" : ""}" data-action="level" data-id="${level.id}" ${level.unlocked ? "" : "disabled"}>${level.started ? "Continue level →" : "Read notes →"}</button>
    </article>`).join("")}</div>
  </section>`;
}

function showNotes(id) {
  setPage("notes");
  currentLevel = levelDetails(id);
  app.innerHTML = `<section class="page notes">
    <button class="btn ghost" data-action="hub">← All levels</button>
    <div class="section-header"><span class="eyebrow">Level ${currentLevel.id} · Read before playing</span><span class="tag">${currentLevel.bestBossCorrect} / ∞ ANSWERED (BEST RUN)</span></div>
    <h2>${h(currentLevel.title)}</h2><p class="muted">Learn these ideas before launching into the boss rush.</p>
    <div class="card"><h3>Your field notes</h3><div class="notes-list">${currentLevel.notes.map((note) => `<div class="note"><p>${h(note)}</p></div>`).join("")}</div>
      <p class="controls"><strong>How to play:</strong> Your starcraft auto-fires. ${isTouch
        ? "Hold the ◀ / ▶ buttons to dodge left and right."
        : "Use the ← / → arrow keys (or A / D) to dodge left and right."} Normal meteors die in one hit; dodge anything you don't destroy in time. Every few kills a boss appears — defeat it and a question pops up. Answer correctly to bank it for good; answer wrong and you'll get another shuffled question after your next boss kill. You have 3 lives, lost only when a meteor or boss touches you. This level never runs out — keep playing to beat your best score, and answer ${UNLOCK_THRESHOLD} questions correctly to unlock the next level. ${currentLevel.mastered ? "You've already unlocked the next level here — keep playing for a higher score any time." : ""}</p>
      <div class="row"><button class="btn" data-action="study">${currentLevel.started ? "Resume boss rush →" : "Launch →"}</button><span class="muted small">Your progress is saved as you go.</span></div>
    </div></section>`;
}

function gameShell(title, subtitle) {
  app.innerHTML = `<section class="game-shell"><div class="arena-wrap"><div class="hud"><div class="hud-top">
    <div class="hud-box"><strong>${h(title)}</strong><br><span id="game-status">${h(subtitle)}</span></div>
    <div class="game-buttons"><button class="btn secondary small" data-action="pause">Pause / leave</button></div></div>
    <div class="hud-top"><div class="hud-box">Lives: <span class="lives" id="hud-lives"></span></div>
    <div class="hud-box" id="hud-kills">Meteors: 0 · Bosses: 0</div></div>
    <div class="hud-top"><div class="hud-box" id="hud-points">Points: 0</div></div>
  </div></div></section>`;
}

function renderLives(count) {
  const el = document.querySelector("#hud-lives");
  if (el) el.textContent = "♥".repeat(Math.max(0, count)) + "♡".repeat(Math.max(0, 3 - count));
}

function renderKillHud(normal, boss) {
  const el = document.querySelector("#hud-kills");
  if (el) el.textContent = `Meteors: ${normal} · Bosses: ${boss}`;
}

function renderPointsHud(normalKills, bossKills) {
  const el = document.querySelector("#hud-points");
  if (!el) return;
  const runPoints = normalKills * NORMAL_POINTS + bossKills * BOSS_POINTS;
  const beatingBest = runPoints > runBest;
  el.textContent = `Points: ${runPoints} (best: ${runBest})${beatingBest ? " — new best!" : ""}`;
  el.classList.toggle("new-best", beatingBest);
}

function overlay(title, text, buttons) {
  document.querySelector(".overlay")?.remove();
  const el = document.createElement("section");
  el.className = "overlay";
  el.innerHTML = `<div class="dialog" role="dialog" aria-modal="true"><div class="eyebrow">CW Learn · Boss Rush</div><h2>${h(title)}</h2><p class="muted">${h(text)}</p>${buttons}</div>`;
  document.body.append(el);
  el.querySelector("button")?.focus();
}

function showPause() {
  if (!arena) return;
  arena.pause();
  overlay("Paused", "Every point you've earned so far is already saved, even if you leave now.",
  '<div class="row"><button class="btn" data-action="resume">Resume game</button><button class="btn secondary" data-action="settings">Settings</button><button class="btn secondary" data-action="hub">Leave to hub</button></div>');
}

function closeSettings() {
  if (arena) showPause(); else document.querySelector(".overlay")?.remove();
}

function showSettings() {
  if (arena) arena.pause();
  overlay("Settings", "Manage your saved progress.",
    `<div class="row"><button class="btn" data-action="settings-back">Close</button></div>
     <p class="tiny muted" style="margin-top:18px">Studying on a shared or school computer? <button class="btn ghost" type="button" data-action="reset-progress">Reset my progress</button></p>`);
}

function showResetConfirm() {
  overlay("Reset progress?", "This clears every level's answers, points and shop items saved on this device. This cannot be undone.",
    '<div class="row"><button class="btn secondary" data-action="reset-confirm">Yes, reset everything</button><button class="btn" data-action="settings">Cancel</button></div>');
}

function startArena() {
  setPage("study");
  sessionEarned = 0;
  runBest = levelPoints(levelState(currentLevel.id));
  gameShell(`LEVEL ${currentLevel.id} · ${currentLevel.title}`, "Defeat a boss to answer a question.");
  arena = new Arena(document.querySelector(".arena-wrap"), {
    skinColor: ITEMS[state.skin].color,
    shipSprite: `./assets/ship_${state.skin}.png`,
    touch: isTouch,
    onNormalKill: (count) => { awardNormalKillPoints(count); renderKillHud(count, arena.bossKills); renderPointsHud(count, arena.bossKills); },
    onBossDefeated: () => showBossQuestion(),
    onLifeLost: (lives) => renderLives(lives),
    onGameOver: (stats) => handleGameOver(stats),
  });
  renderLives(3);
  renderKillHud(0, 0);
  renderPointsHud(0, 0);
  overlay("Ready to launch?",
    `Your starcraft auto-fires. ${isTouch ? "Hold ◀ / ▶ to dodge." : "Use ← / → (or A / D) to dodge."} Defeat bosses to answer questions. You have 3 lives.`,
    '<div class="row"><button class="btn" data-action="resume">Start playing</button><button class="btn secondary" data-action="hub">Back to hub</button></div>');
}

function showBossQuestion() {
  const pool = pendingPool(currentLevel.id);
  if (pool.length === 0) {
    // Nothing left to ask -- every question currently in the bank for this
    // level has already been answered correctly at some point. The boss
    // still dies, but it must not count as answering a question.
    arena.dismissBossNoQuestion();
    renderKillHud(arena.normalKills, arena.bossKills);
    renderPointsHud(arena.normalKills, arena.bossKills);
    return;
  }
  const questionIndex = pool[Math.floor(Math.random() * pool.length)];
  const level = LEVELS[currentLevel.id - 1];
  currentQuestion = {id: questionIndex, ...level.questions[questionIndex]};
  overlay("Boss defeated! Answer to confirm the kill", currentQuestion.prompt,
    `<div class="answers">${currentQuestion.choices.map((choice, index) => `<button class="answer" data-action="answer" data-id="${index}">${h(choice)}</button>`).join("")}</div>
     <p class="tiny muted">Wrong answers return to the pool — you'll get another shuffled question after your next boss kill.</p>`);
}

// Banks 1 point for every normal kill beyond the best this level has ever
// reached in a single run, so replays can only add points not yet earned.
function awardNormalKillPoints(sessionKills) {
  const entry = levelState(currentLevel.id);
  if (sessionKills > entry.bestNormalKills) {
    const gain = sessionKills - entry.bestNormalKills;
    entry.bestNormalKills = sessionKills;
    state.balance += gain;
    state.score += gain;
    sessionEarned += gain;
    saveState();
  }
}

async function submitAnswer(choice) {
  const buttons = document.querySelectorAll(".overlay button");
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const hash = await sha256hex(`${currentLevel.id}:${currentQuestion.id}:${choice}:${ANSWER_SALT}`);
    const correct = hash === currentQuestion.hash;
    const entry = levelState(currentLevel.id);
    let justMastered = false;
    if (correct) {
      const wasMastered = levelMastered(currentLevel.id);
      entry.answers[currentQuestion.id] = true;
      state.balance += BOSS_POINTS;
      state.score += BOSS_POINTS;
      sessionEarned += BOSS_POINTS;
      justMastered = !wasMastered && levelMastered(currentLevel.id);
    }
    const bossKillsNow = arena.bossKills + (correct ? 1 : 0);
    entry.bestBossCorrect = Math.max(entry.bestBossCorrect, bossKillsNow);
    saveState();
    renderKillHud(arena.normalKills, bossKillsNow);
    renderPointsHud(arena.normalKills, bossKillsNow);
    arena.resolveBossAnswer(correct);
    if (justMastered) {
      toast(`Level ${currentLevel.id} mastered — Level ${currentLevel.id + 1} unlocked!`);
    }
    overlay(correct ? "Correct!" : "Not quite",
      correct ? "Boss kill banked for good. Keep going!" : "This boss's question goes back into the pool. You'll get another shuffled question after your next boss kill.",
      '<button class="btn" data-action="resume">Continue flying →</button>');
  } catch (error) {
    buttons.forEach((button) => { button.disabled = false; });
    toast(error.message, true);
  }
}

function handleGameOver(stats) {
  const entry = levelState(currentLevel.id);
  entry.bestBossCorrect = Math.max(entry.bestBossCorrect, stats.bossKills);
  saveState();
  const summary = `Meteors destroyed: ${stats.normalKills}. Bosses answered correctly: ${stats.bossKills}. You earned ${sessionEarned} point${sessionEarned === 1 ? "" : "s"} this run. Try again for a higher score.`;
  stopArena();
  overlay("Out of lives", summary,
    '<div class="row"><button class="btn" data-action="study">Try again</button><button class="btn secondary" data-action="hub">Back to hub</button></div>');
}

function showShop() {
  setPage("shop");
  const items = Object.entries(ITEMS).map(([id, item]) => ({id, ...item, owned: state.inventory.includes(id)}));
  app.innerHTML = `<section class="page"><div class="page-head"><div><button class="btn ghost" data-action="hub">← Back to levels</button>
    <div class="eyebrow section-header">Starcraft skins</div><h2>Shop</h2><p class="muted">Your equipped color shows the next time you launch.</p></div>
    <div class="stat"><strong>${state.balance}</strong><span>Points available</span></div></div>
    <div class="grid">${items.map((item) => {
      const equipped = item.id === state.skin;
      return `<article class="item-card"><div class="card-top"><span class="level-number">SKIN</span><span class="tag">${item.price} PTS</span></div>
        <h3>${h(item.name)}</h3><p class="muted small">A color for your starcraft.</p>
        <button class="btn ${state.balance < item.price && !item.owned ? "secondary" : ""}" data-action="${item.owned ? "equip" : "buy"}" data-id="${h(item.id)}" ${equipped || (!item.owned && state.balance < item.price) ? "disabled" : ""}>${equipped ? "Equipped" : item.owned ? "Equip" : `Buy for ${item.price} pts`}</button></article>`;
    }).join("")}</div></section>`;
}

function buyItem(id) {
  const item = ITEMS[id];
  if (!item) throw new Error("Item not found.");
  if (state.inventory.includes(id)) throw new Error("You already own this item.");
  if (state.balance < item.price) throw new Error("Not enough points.");
  state.balance -= item.price;
  state.inventory.push(id);
  saveState();
}

function equipItem(id) {
  if (!state.inventory.includes(id)) throw new Error("You do not own this item.");
  state.skin = id;
  saveState();
}

function showError(error) {
  toast(error.message || "Something went wrong.", true);
}

document.addEventListener("submit", async (event) => {
  if (event.target.id === "welcome-form") {
    event.preventDefault();
    state.displayName = new FormData(event.target).get("display_name").trim();
    state.visited = true;
    saveState();
    await showHub();
  }
});

document.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;
  try {
    switch (button.dataset.action) {
      case "hub": await showHub(); break;
      case "level": showNotes(Number(button.dataset.id)); break;
      case "study": startArena(); break;
      case "pause": showPause(); break;
      case "settings": showSettings(); break;
      case "settings-back": closeSettings(); break;
      case "reset-progress": showResetConfirm(); break;
      case "reset-confirm":
        state = defaultState();
        state.visited = true;
        saveState();
        document.querySelector(".overlay")?.remove();
        toast("Progress reset.");
        await showHub();
        break;
      case "resume": document.querySelector(".overlay")?.remove(); arena?.resume(); break;
      case "answer": await submitAnswer(Number(button.dataset.id)); break;
      case "shop": showShop(); break;
      case "buy": buyItem(button.dataset.id); toast("Purchase complete."); showShop(); break;
      case "equip": equipItem(button.dataset.id); toast("Equipped."); showShop(); break;
    }
  } catch (error) { showError(error); }
});

async function start() {
  if (state.visited) await showHub(); else showWelcome();
}

start().catch(showError);
