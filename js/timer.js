// Moteur Pomodoro fiable via horodatage Date.now()
const STATE_KEY = 'pomodoro_timer_state_v1';

export class PomodoroTimer {
  constructor({ getSettings, onTick, onPhaseChange, onFocusComplete, onBreakComplete }) {
    this.getSettings = getSettings;
    this.onTick = onTick;
    this.onPhaseChange = onPhaseChange;
    this.onFocusComplete = onFocusComplete;
    this.onBreakComplete = onBreakComplete;

    this.phase = 'focus'; // 'focus' | 'short' | 'long'
    this.status = 'idle'; // 'idle' | 'running' | 'paused'
    this.cycleCount = 0;  // nombre de focus terminés dans le cycle courant
    this.endTime = null;
    this.remainingMs = this.getPhaseDurationMs('focus');
    this.intervalId = null;

    this.restore();
  }

  getPhaseDurationMs(phase) {
    const s = this.getSettings();
    if (phase === 'short') return s.shortBreakMinutes * 60 * 1000;
    if (phase === 'long') return s.longBreakMinutes * 60 * 1000;
    return s.focusMinutes * 60 * 1000;
  }

  persist() {
    localStorage.setItem(STATE_KEY, JSON.stringify({
      phase: this.phase,
      status: this.status,
      cycleCount: this.cycleCount,
      endTime: this.endTime,
      remainingMs: this.remainingMs
    }));
  }

  restore() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      this.phase = saved.phase || 'focus';
      this.cycleCount = saved.cycleCount || 0;
      if (saved.status === 'running' && saved.endTime) {
        const diff = saved.endTime - Date.now();
        if (diff > 0) {
          this.status = 'running';
          this.endTime = saved.endTime;
          this.remainingMs = diff;
          this.startInterval();
        } else {
          this.handleComplete();
        }
      } else {
        this.status = saved.status === 'paused' ? 'paused' : 'idle';
        this.remainingMs = saved.remainingMs || this.getPhaseDurationMs(this.phase);
      }
    } catch {}
  }

  start() {
    if (this.status === 'running') return;
    this.status = 'running';
    this.endTime = Date.now() + this.remainingMs;
    this.persist();
    this.startInterval();
    this.emitTick();
  }

  pause() {
    if (this.status !== 'running') return;
    this.remainingMs = Math.max(0, this.endTime - Date.now());
    this.status = 'paused';
    this.endTime = null;
    this.stopInterval();
    this.persist();
    this.emitTick();
  }

  stop() {
    this.stopInterval();
    this.status = 'idle';
    this.endTime = null;
    this.remainingMs = this.getPhaseDurationMs(this.phase);
    this.persist();
    this.emitTick();
  }

  setPhase(phase, resetIfIdle = true) {
    this.stopInterval();
    this.phase = phase;
    this.status = 'idle';
    this.endTime = null;
    if (resetIfIdle) {
      this.remainingMs = this.getPhaseDurationMs(phase);
    }
    this.persist();
    this.onPhaseChange(this.phase);
    this.emitTick();
  }

  skip() {
    this.stopInterval();
    if (this.phase === 'focus') {
      this.setPhase('short');
    } else {
      this.setPhase('focus');
    }
  }

  refreshDurationIfIdle() {
    if (this.status === 'idle') {
      this.remainingMs = this.getPhaseDurationMs(this.phase);
      this.emitTick();
    }
  }

  startInterval() {
    this.stopInterval();
    this.intervalId = setInterval(() => this.tick(), 250);
  }

  stopInterval() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  tick() {
    if (this.status !== 'running' || !this.endTime) return;
    this.remainingMs = Math.max(0, this.endTime - Date.now());
    this.emitTick();
    if (this.remainingMs <= 0) {
      this.handleComplete();
    }
  }

  handleComplete() {
    this.stopInterval();
    const s = this.getSettings();
    const finishedPhase = this.phase;
    this.status = 'idle';
    this.endTime = null;

    if (finishedPhase === 'focus') {
      this.cycleCount += 1;
      const isLongBreak = this.cycleCount >= s.cyclesBeforeLong;
      if (isLongBreak) this.cycleCount = 0;

      this.onFocusComplete(s.focusMinutes);
      this.setPhase(isLongBreak ? 'long' : 'short');
      if (s.autoStartBreak) this.start();
    } else {
      this.onBreakComplete();
      this.setPhase('focus');
    }
  }

  emitTick() {
    const totalMs = this.getPhaseDurationMs(this.phase);
    this.onTick({
      phase: this.phase,
      status: this.status,
      remainingMs: this.remainingMs,
      totalMs,
      cycleCount: this.cycleCount
    });
  }
}
