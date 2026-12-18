import {
  loadSettings,
  saveSettings,
  loadNotes,
  saveNotes,
  addSession,
  getAllSessions,
  exportAllData,
  importAllData
} from './db.js';
import { PomodoroTimer } from './timer.js';
import { computeStats } from './gamification.js';
import { playChime } from './audio.js';
import { requestWakeLock, releaseWakeLock } from './wakelock.js';
import { downloadICS } from './calendar.js';

let settings = loadSettings();
const RING_CIRCUMFERENCE = 2 * Math.PI * 116;

// Éléments DOM
const themeToggleBtn = document.getElementById('theme-toggle');
const phaseLabel = document.getElementById('phase-label');
const timerDigits = document.getElementById('timer-digits');
const ringProgress = document.getElementById('ring-progress');
const cycleDots = document.getElementById('cycle-dots');
const startPauseBtn = document.getElementById('btn-start-pause');
const stopBtn = document.getElementById('btn-stop');
const skipBtn = document.getElementById('btn-skip');
const tagSelect = document.getElementById('session-tag');
const notesInput = document.getElementById('notes-input');
const toastEl = document.getElementById('toast');

ringProgress.style.strokeDasharray = RING_CIRCUMFERENCE;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  setTimeout(() => toastEl.classList.remove('show'), 2600);
}

// Gestion des thèmes (clair / sombre / auto)
function resolveTheme(mode) {
  if (mode === 'auto') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return mode;
}

function applyTheme(mode) {
  const effective = resolveTheme(mode);
  document.documentElement.setAttribute('data-theme', effective);
  themeToggleBtn.textContent = effective === 'dark' ? '☀️' : '🌙';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', effective === 'dark' ? '#111216' : '#f6f5f2');
}

applyTheme(settings.theme);

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (settings.theme === 'auto') applyTheme('auto');
});

themeToggleBtn.addEventListener('click', () => {
  const current = resolveTheme(settings.theme);
  settings.theme = current === 'dark' ? 'light' : 'dark';
  saveSettings(settings);
  document.getElementById('set-theme').value = settings.theme;
  applyTheme(settings.theme);
});

// Format MM:SS
function formatTime(ms) {
  const totalSec = Math.ceil(ms / 1000);
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function renderCycleDots(count) {
  cycleDots.innerHTML = '';
  for (let i = 0; i < settings.cyclesBeforeLong; i++) {
    const dot = document.createElement('span');
    dot.className = 'cycle-dot' + (i < count ? ' done' : '');
    cycleDots.appendChild(dot);
  }
}

const PHASE_NAMES = {
  focus: 'Concentration',
  short: 'Pause courte',
  long: 'Pause longue'
};

// Initialisation du moteur Pomodoro
const timer = new PomodoroTimer({
  getSettings: () => settings,
  onPhaseChange: (phase) => {
    document.body.dataset.phase = phase;
    document.querySelectorAll('.phase-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.phase === phase);
    });
  },
  onTick: ({ phase, status, remainingMs, totalMs, cycleCount }) => {
    document.body.dataset.phase = phase;
    phaseLabel.textContent = PHASE_NAMES[phase];
    timerDigits.textContent = formatTime(remainingMs);
    document.title = status === 'running' ? `${formatTime(remainingMs)} · Pomodoro` : 'Focus Pomodoro';

    const progress = totalMs > 0 ? 1 - remainingMs / totalMs : 0;
    ringProgress.style.strokeDashoffset = RING_CIRCUMFERENCE * (1 - progress);

    startPauseBtn.textContent = status === 'running' ? 'Pause' : (status === 'paused' ? 'Reprendre' : 'Démarrer');
    renderCycleDots(cycleCount);

    document.querySelectorAll('.phase-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.phase === phase);
    });

    if (status === 'running' && settings.wakeLock) {
      requestWakeLock();
    } else {
      releaseWakeLock();
    }
  },
  onFocusComplete: async (durationMinutes) => {
    if (settings.soundEnabled) playChime('focus');
    await addSession({
      date: new Date().toISOString(),
      duration: durationMinutes,
      tag: tagSelect.value
    });
    showToast(`Pomodoro validé ! +${durationMinutes} XP`);
    renderStats();
  },
  onBreakComplete: () => {
    if (settings.soundEnabled) playChime('break');
    showToast('Pause terminée, prêt pour un nouveau cycle !');
  }
});

// Contrôles du minuteur
startPauseBtn.addEventListener('click', () => {
  if (timer.status === 'running') timer.pause();
  else timer.start();
});

stopBtn.addEventListener('click', () => timer.stop());
skipBtn.addEventListener('click', () => timer.skip());

document.querySelectorAll('.phase-pill').forEach((btn) => {
  btn.addEventListener('click', () => timer.setPhase(btn.dataset.phase));
});

// Notes parasites
notesInput.value = loadNotes();
notesInput.addEventListener('input', () => saveNotes(notesInput.value));

// Navigation entre les 4 onglets
function switchView(viewId) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${viewId}`));
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === viewId));
  if (viewId === 'stats') renderStats();
}

document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});

// Rendu de la vue Progression (Gamification)
async function renderStats() {
  const sessions = await getAllSessions();
  const data = computeStats(sessions, settings.cyclesBeforeLong);

  document.getElementById('stat-level').textContent = `Niveau ${data.levelInfo.level}`;
  document.getElementById('stat-title').textContent = data.levelInfo.title;
  document.getElementById('stat-xp-text').textContent = `${data.levelInfo.xpInLevel} / ${data.levelInfo.xpNeeded} XP`;
  document.getElementById('stat-xp-total').textContent = `Total : ${data.levelInfo.totalXP} XP`;
  const pct = Math.min(100, Math.round((data.levelInfo.xpInLevel / data.levelInfo.xpNeeded) * 100));
  document.getElementById('stat-xp-fill').style.width = `${pct}%`;

  document.getElementById('stat-streak').textContent = `${data.currentStreak} j`;
  document.getElementById('stat-best-streak').textContent = `${data.bestStreak} j`;
  const hours = (data.totalMinutes / 60).toFixed(1).replace('.0', '');
  document.getElementById('stat-hours').textContent = `${hours} h`;

  // Heatmap 12 colonnes x 7 jours
  const heatmapEl = document.getElementById('heatmap');
  heatmapEl.innerHTML = '';
  for (let col = 0; col < 12; col++) {
    const colDiv = document.createElement('div');
    colDiv.className = 'heat-col';
    for (let row = 0; row < 7; row++) {
      const cell = data.heatmap[col * 7 + row];
      const div = document.createElement('div');
      div.className = 'heat-cell';
      div.dataset.level = cell.level;
      div.title = `${cell.key} : ${cell.count} session(s)`;
      colDiv.appendChild(div);
    }
    heatmapEl.appendChild(colDiv);
  }

  // Badges
  const badgesEl = document.getElementById('badges-grid');
  badgesEl.innerHTML = '';
  for (const b of data.badges) {
    const card = document.createElement('div');
    card.className = 'badge-item' + (b.unlocked ? ' unlocked' : '');
    card.innerHTML = `
      <div class="badge-icon">${b.icon}</div>
      <div class="badge-name">${b.name}</div>
      <div class="badge-desc">${b.desc}</div>
    `;
    badgesEl.appendChild(card);
  }
}

// Vue Planifier (.ics)
const planDate = document.getElementById('plan-date');
const planTime = document.getElementById('plan-time');
const now = new Date();
planDate.value = now.toISOString().split('T')[0];
const nextHour = new Date(now.getTime() + 3600000);
planTime.value = `${String(nextHour.getHours()).padStart(2, '0')}:00`;

document.getElementById('plan-form').addEventListener('submit', (e) => {
  e.preventDefault();
  downloadICS({
    title: document.getElementById('plan-title').value.trim(),
    tag: document.getElementById('plan-tag').value,
    dateStr: planDate.value,
    timeStr: planTime.value,
    count: Math.max(1, Number(document.getElementById('plan-count').value) || 1),
    settings
  });
  showToast('Fichier .ics prêt pour Calendrier iOS');
});

// Vue Paramètres
const setFocus = document.getElementById('set-focus');
const setShort = document.getElementById('set-short');
const setLong = document.getElementById('set-long');
const setCycles = document.getElementById('set-cycles');
const setAutoBreak = document.getElementById('set-autobreak');
const setWakeLock = document.getElementById('set-wakelock');
const setSound = document.getElementById('set-sound');
const setTheme = document.getElementById('set-theme');

function populateSettingsUI() {
  setFocus.value = settings.focusMinutes;
  setShort.value = settings.shortBreakMinutes;
  setLong.value = settings.longBreakMinutes;
  setCycles.value = settings.cyclesBeforeLong;
  setAutoBreak.checked = settings.autoStartBreak;
  setWakeLock.checked = settings.wakeLock;
  setSound.checked = settings.soundEnabled;
  setTheme.value = settings.theme;
}

function updateSettingsFromUI() {
  settings.focusMinutes = Math.max(1, Number(setFocus.value) || 25);
  settings.shortBreakMinutes = Math.max(1, Number(setShort.value) || 5);
  settings.longBreakMinutes = Math.max(1, Number(setLong.value) || 15);
  settings.cyclesBeforeLong = Math.max(1, Number(setCycles.value) || 4);
  settings.autoStartBreak = setAutoBreak.checked;
  settings.wakeLock = setWakeLock.checked;
  settings.soundEnabled = setSound.checked;
  settings.theme = setTheme.value;

  saveSettings(settings);
  applyTheme(settings.theme);
  timer.refreshDurationIfIdle();
  renderCycleDots(timer.cycleCount);
}

populateSettingsUI();
[setFocus, setShort, setLong, setCycles, setAutoBreak, setWakeLock, setSound, setTheme].forEach((el) => {
  el.addEventListener('change', updateSettingsFromUI);
});

document.getElementById('btn-test-sound').addEventListener('click', () => playChime('focus'));

// Export / Import JSON
document.getElementById('btn-export').addEventListener('click', async () => {
  const data = await exportAllData();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pomodoro-backup-${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Sauvegarde exportée');
});

document.getElementById('btn-import').addEventListener('click', () => {
  document.getElementById('import-file').click();
});

document.getElementById('import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const json = JSON.parse(text);
    await importAllData(json);
    settings = loadSettings();
    populateSettingsUI();
    applyTheme(settings.theme);
    notesInput.value = loadNotes();
    timer.refreshDurationIfIdle();
    renderStats();
    showToast('Données importées avec succès');
  } catch {
    showToast('Fichier JSON invalide');
  }
  e.target.value = '';
});

// Auto-affichage du timer + détection ?autostart=1 (Raccourci iOS / Calendrier)
timer.emitTick();
renderStats();

const params = new URLSearchParams(window.location.search);
if (params.get('autostart') === '1') {
  timer.setPhase('focus');
  timer.start();
  showToast('Session lancée automatiquement');
}

// Reprise quand l'utilisateur revient sur l'onglet Safari
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && timer.status === 'running') {
    timer.tick();
    if (settings.wakeLock) requestWakeLock();
  }
});

// Enregistrement du Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
