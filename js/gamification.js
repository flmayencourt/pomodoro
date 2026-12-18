// Moteur de gamification : XP, niveaux, séries, grille d'activité et 12 badges

const LEVEL_TITLES = [
  { min: 1, title: 'Apprenti Focus' },
  { min: 3, title: 'Initié' },
  { min: 5, title: 'Pratiquant' },
  { min: 10, title: 'Maître du Temps' },
  { min: 20, title: 'Stratège' },
  { min: 30, title: 'Grand Architecte' }
];

function getLevelTitle(level) {
  let current = LEVEL_TITLES[0].title;
  for (const item of LEVEL_TITLES) {
    if (level >= item.min) current = item.title;
  }
  return current;
}

// Formule : XP totale pour atteindre le niveau N = 50 * N * (N - 1)
function getLevelInfo(totalXP) {
  let level = 1;
  while (50 * (level + 1) * level <= totalXP) {
    level++;
  }
  const currentLevelXP = 50 * level * (level - 1);
  const nextLevelXP = 50 * (level + 1) * level;
  return {
    level,
    title: getLevelTitle(level),
    totalXP,
    xpInLevel: totalXP - currentLevelXP,
    xpNeeded: nextLevelXP - currentLevelXP
  };
}

function toDayKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeStats(sessions, cyclesBeforeLong = 4) {
  const valid = sessions.filter((s) => s.completed !== false);
  const dayCounts = {};
  const tagSet = new Set();
  let totalMinutes = 0;
  let hasEarly = false;
  let hasNight = false;

  for (const s of valid) {
    const dt = new Date(s.date);
    const key = toDayKey(dt);
    dayCounts[key] = (dayCounts[key] || 0) + 1;
    totalMinutes += Number(s.duration) || 0;
    if (s.tag) tagSet.add(s.tag);
    const h = dt.getHours();
    if (h < 8) hasEarly = true;
    if (h >= 21) hasNight = true;
  }

  // Tri des jours uniques
  const sortedDays = Object.keys(dayCounts).sort();

  // Meilleure série et série active
  let bestStreak = 0;
  let tempStreak = 0;
  let prevDate = null;
  const streakBonusByDay = {};

  for (const dayKey of sortedDays) {
    const dt = new Date(dayKey + 'T12:00:00');
    if (prevDate) {
      const diffDays = Math.round((dt - prevDate) / 86400000);
      tempStreak = diffDays === 1 ? tempStreak + 1 : 1;
    } else {
      tempStreak = 1;
    }
    prevDate = dt;
    if (tempStreak > bestStreak) bestStreak = tempStreak;
    streakBonusByDay[dayKey] = tempStreak >= 2 ? Math.min(35, tempStreak * 5) : 0;
  }

  const todayKey = toDayKey(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toDayKey(yesterday);

  let currentStreak = 0;
  let cursor = dayCounts[todayKey] ? new Date() : (dayCounts[yesterdayKey] ? yesterday : null);
  while (cursor) {
    const k = toDayKey(cursor);
    if (dayCounts[k]) {
      currentStreak++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }

  // Calcul XP
  let totalXP = 0;
  totalXP += totalMinutes; // +1 XP / min
  for (const dayKey of sortedDays) {
    const count = dayCounts[dayKey];
    totalXP += 15; // 1re session du jour
    totalXP += streakBonusByDay[dayKey] || 0; // bonus de série plafonné à +35
    totalXP += Math.floor(count / cyclesBeforeLong) * 25; // bonus cycle complet
  }

  const levelInfo = getLevelInfo(totalXP);
  const maxSessionsInDay = Math.max(0, ...Object.values(dayCounts));

  // 12 Badges calculés dynamiquement
  const badges = [
    { icon: '🌱', name: 'Premier pas', desc: '1 session', unlocked: valid.length >= 1 },
    { icon: '⚡', name: 'En rythme', desc: '10 sessions', unlocked: valid.length >= 10 },
    { icon: '🏛️', name: 'Centurion', desc: '100 sessions', unlocked: valid.length >= 100 },
    { icon: '🏃', name: 'Marathonien', desc: '50 h cumulées', unlocked: totalMinutes >= 3000 },
    { icon: '🔥', name: 'Flamme allumée', desc: '3 jours d’affilée', unlocked: bestStreak >= 3 },
    { icon: '🛡️', name: 'Semaine de fer', desc: '7 jours d’affilée', unlocked: bestStreak >= 7 },
    { icon: '💎', name: 'Habitude ancrée', desc: '30 jours d’affilée', unlocked: bestStreak >= 30 },
    { icon: '🎯', name: 'Cycle parfait', desc: `${cyclesBeforeLong} en 1 jour`, unlocked: maxSessionsInDay >= cyclesBeforeLong },
    { icon: '🚀', name: 'Journée dense', desc: '8 en 1 jour', unlocked: maxSessionsInDay >= 8 },
    { icon: '🌅', name: 'Lève-tôt', desc: 'Avant 8h00', unlocked: hasEarly },
    { icon: '🌙', name: 'Noctambule', desc: 'Après 21h00', unlocked: hasNight },
    { icon: '🧭', name: 'Polyvalent', desc: '3 catégories', unlocked: tagSet.size >= 3 }
  ];

  // Grille 12 semaines (84 jours)
  const heatmap = [];
  const start = new Date();
  start.setDate(start.getDate() - 83);
  for (let i = 0; i < 84; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = toDayKey(d);
    const count = dayCounts[key] || 0;
    const level = count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 5 ? 3 : 4;
    heatmap.push({ key, count, level });
  }

  return {
    totalSessions: valid.length,
    totalMinutes,
    currentStreak,
    bestStreak,
    levelInfo,
    badges,
    heatmap
  };
}
