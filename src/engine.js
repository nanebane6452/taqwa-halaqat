// Pure deterministic domain engine for جامع التقوى — منظومة الحلقات
// Shared across Teacher, Admin Table, and Manager views (100% offline capable).

export const MOSQUE_NAME = 'جامع التقوى';
export const BOOTSTRAP_MANAGER_EMAIL = 'target6452@gmail.com';
export const DEFAULT_TERM_ID = 'winter-2026';
export const DEFAULT_TERM_NAME = 'الدورة الشتوية 2026';

export const SHIELD_DEFS = [
  { idx: 1, name: 'شباب الأرقم', req: { prayer: 2, quran: 1, knowledge: 1, excellence: 1, horsemanship: 1 }, goldReq: 0, cost: 6, color: '#0f766e' },
  { idx: 2, name: 'رجال الشام', req: { prayer: 3, quran: 2, knowledge: 2, excellence: 2, horsemanship: 3 }, goldReq: 0, cost: 12, color: '#065F46' },
  { idx: 3, name: 'شباب الكهف', req: { prayer: 6, quran: 4, knowledge: 4, excellence: 4, horsemanship: 4 }, goldReq: 0, cost: 22, color: '#1D4ED8' },
  { idx: 4, name: 'فرسان اليرموك', req: { prayer: 8, quran: 5, knowledge: 5, excellence: 5, horsemanship: 5 }, goldReq: 0, cost: 28, color: '#6D28D9' },
  { idx: 5, name: 'قادة الفتح', req: { prayer: 8, quran: 5, knowledge: 5, excellence: 5, horsemanship: 5 }, goldReq: 0, cost: 28, color: '#9F1239' },
  { idx: 6, name: 'درع تاج الوقار', req: { prayer: 8, quran: 5, knowledge: 5, excellence: 6, horsemanship: 5 }, goldReq: 1, cost: 30, color: '#CA8A04' }
];

export const CORE_CARDS = [
  { key: 'prayer', label: 'الصلاة', icon: '🕌', cap: 3, accent: 'var(--c-prayer)', hex: '#9F1239' },
  { key: 'quran', label: 'القرآن', icon: '📖', cap: 2, accent: 'var(--c-quran)', hex: '#065F46' },
  { key: 'knowledge', label: 'المعرفة', icon: '💡', cap: 2, accent: 'var(--c-knowledge)', hex: '#EA580C' },
  { key: 'excellence', label: 'التفوق', icon: '🏅', cap: 2, accent: 'var(--c-excellence)', hex: '#1D4ED8' },
  { key: 'horsemanship', label: 'الفروسية', icon: '⚔️', cap: 2, accent: 'var(--c-horsemanship)', hex: '#6D28D9' }
];

export const ALL_POOL_CARDS = [
  ...CORE_CARDS,
  { key: 'gold', label: 'الذهبي', icon: '🌟', accent: 'var(--c-gold)', hex: '#CA8A04' },
  { key: 'red', label: 'الأحمر (تنبيه)', icon: '🟥', accent: 'var(--c-red)', hex: '#DC2626' }
];

export const INVENTORY_CARDS = [
  ...CORE_CARDS,
  { key: 'gold', label: 'الذهبي', icon: '🌟', hex: '#CA8A04' },
  { key: 'dalil', label: 'دليل الخير', icon: '🤝', hex: '#0F766E' },
  { key: 'red', label: 'الأحمر', icon: '🟥', hex: '#DC2626' }
];

export const CORE_KEYS = CORE_CARDS.map(c => c.key);
export const POOL_KEYS = ALL_POOL_CARDS.map(c => c.key);
export const INV_KEYS = INVENTORY_CARDS.map(c => c.key);

export const CARD_LABEL_TO_KEY = {
  'الصلاة': 'prayer',
  'القرآن': 'quran',
  'المعرفة': 'knowledge',
  'التفوق': 'excellence',
  'الفروسية': 'horsemanship',
  'الذهبي': 'gold'
};

export const KEY_TO_LABEL = {
  prayer: 'الصلاة',
  quran: 'القرآن',
  knowledge: 'المعرفة',
  excellence: 'التفوق',
  horsemanship: 'الفروسية',
  gold: 'الذهبي',
  dalil: 'دليل الخير',
  red: 'الأحمر'
};

export const MONTH_NAMES_AR = [
  'كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران',
  'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'
];

export function emptyPool() {
  return { prayer: 0, quran: 0, knowledge: 0, excellence: 0, horsemanship: 0, gold: 0, red: 0 };
}

export function emptyRecord() {
  return {
    present: false,
    done: false,
    prayer: 0,
    quran: 0,
    knowledge: 0,
    excellence: 0,
    horsemanship: 0,
    gold: 0,
    dalil: 0,
    red: 0,
    swaps: []
  };
}

export function shieldNameByIndex(idx) {
  if (!idx || idx <= 0) return '';
  return SHIELD_DEFS[idx - 1]?.name || '';
}

export function cumulativeShieldCost(shieldIdx) {
  let sum = 0;
  for (let i = 0; i < Math.min(shieldIdx || 0, SHIELD_DEFS.length); i++) {
    sum += SHIELD_DEFS[i].cost;
  }
  return sum;
}

export function normalizeArabic(str) {
  return String(str || '')
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

export function emailToKey(email) {
  return String(email || '').trim().toLowerCase();
}

// Local Date helpers (zero UTC drift)
export function toLocalISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseLocalISO(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

export function addDays(dateObj, days) {
  return new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate() + days);
}

export function getDateContext() {
  const now = new Date();
  const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const isTodaySaturday = todayDate.getDay() === 6;
  const daysSinceSat = (todayDate.getDay() + 1) % 7;
  const latestValidSatDate = addDays(todayDate, -daysSinceSat);
  const latestValidSaturdayISO = toLocalISO(latestValidSatDate);
  const nextUpcomingSatISO = toLocalISO(addDays(latestValidSatDate, 7));
  const currentMonthKey = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}`;
  return { todayDate, isTodaySaturday, latestValidSatDate, latestValidSaturdayISO, nextUpcomingSatISO, currentMonthKey };
}

export function shortDM(iso) {
  const parts = String(iso || '').split('-');
  return `${Number(parts[2])}/${Number(parts[1])}`;
}

export function formatArabicDate(iso) {
  const d = parseLocalISO(iso);
  const days = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  return `${days[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

export function getMonthKey(iso) {
  return String(iso || '').slice(0, 7);
}

export function formatMonthLabel(ym, withYear = false) {
  const parts = String(ym || '').split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const mName = MONTH_NAMES_AR[(m || 1) - 1] || '';
  return withYear && y ? `${mName} ${y}` : mName;
}

export function getLastSaturdayOfMonth(ym) {
  const [y, m] = String(ym || '').split('-').map(Number);
  if (!y || !m) return '';
  // Last calendar day of month
  let d = new Date(y, m, 0);
  while (d.getDay() !== 6) {
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
  }
  return toLocalISO(d);
}

export function formatSaturdayLabel(iso, ctx) {
  const dm = shortDM(iso);
  if (ctx && iso === ctx.latestValidSaturdayISO && ctx.isTodaySaturday) {
    return `سبت اليوم ${dm}`;
  }
  return `سبت ${dm}`;
}

export function getCoreTotal(rec) {
  if (!rec) return 0;
  return (Number(rec.prayer) || 0) + (Number(rec.quran) || 0) + (Number(rec.knowledge) || 0) +
    (Number(rec.excellence) || 0) + (Number(rec.horsemanship) || 0);
}

export function hasActivity(rec) {
  if (!rec) return false;
  return Boolean(
    rec.present ||
    getCoreTotal(rec) > 0 ||
    (Number(rec.gold) || 0) > 0 ||
    (Number(rec.dalil) || 0) > 0 ||
    (Number(rec.red) || 0) > 0 ||
    (Array.isArray(rec.swaps) && rec.swaps.length > 0)
  );
}

export function getExtrasCount(rec) {
  if (!rec) return 0;
  return (Number(rec.gold) || 0) + (Number(rec.dalil) || 0) + (Number(rec.red) || 0) +
    ((Array.isArray(rec.swaps) && rec.swaps.length) || 0);
}

// Single-session contribution to shield pool (dalil = 7 gold for shield eligibility)
export function getSessionContribution(rec) {
  const contrib = emptyPool();
  if (!rec) return contrib;
  CORE_KEYS.forEach(k => { contrib[k] = Number(rec[k]) || 0; });
  contrib.gold = (Number(rec.gold) || 0) + (Number(rec.dalil) || 0) * 7;
  contrib.red = Number(rec.red) || 0;
  if (Array.isArray(rec.swaps)) {
    rec.swaps.forEach(sw => {
      const fromKey = CARD_LABEL_TO_KEY[sw.from];
      const toKey = CARD_LABEL_TO_KEY[sw.to];
      if (fromKey) contrib[fromKey] -= Number(sw.give) || 0;
      if (toKey) contrib[toKey] += Number(sw.take) || 0;
    });
  }
  return contrib;
}

export function buildPerSessionContribMap(studentId, sessionsArr) {
  const map = {};
  (sessionsArr || []).forEach(sess => {
    const rec = sess?.records?.[studentId];
    if (!rec) return;
    const c = getSessionContribution(rec);
    if (POOL_KEYS.some(k => c[k] !== 0)) {
      map[sess.weekIso] = c;
    }
  });
  return map;
}

/**
 * Pure Ledger + Checkpoint State Engine:
 * - Shield rank NEVER auto-upgrades! Only explicit shield_redeem ledger entries or checkpoint raise it.
 * - Direct matching + Joker Gold (1 <- 1) determines `isEligibleForNextShield`.
 * - Surplus 3 <- 1 determines `canUpgradeViaManualSwap` hint only.
 * - If Admin delivered a shield before an offline teacher synced, rawPocket can go < 0 on a key;
 *   `pendingTeacherSync` is set true and displayed pocket clamps cleanly at >= 0.
 */
export function computeStudentState(student, sessionsArr, ledgerArr) {
  const perSessionContrib = buildPerSessionContribMap(student.id, sessionsArr);
  const rawPocket = emptyPool();
  let shieldIndex = Math.max(0, Math.min(6, Math.trunc(Number(student.baseShieldIndex) || 0)));
  const cpAt = student.checkpoint?.at || '';

  if (student.checkpoint) {
    shieldIndex = Math.max(0, Math.min(6, Math.trunc(Number(student.checkpoint.shieldIndex) || 0)));
    const frozen = student.checkpoint.frozenSessions || {};
    const allIsos = new Set([...Object.keys(perSessionContrib), ...Object.keys(frozen)]);
    POOL_KEYS.forEach(k => {
      let val = Number(student.checkpoint.pool?.[k]) || 0;
      allIsos.forEach(iso => {
        val += (Number(perSessionContrib[iso]?.[k]) || 0) - (Number(frozen[iso]?.[k]) || 0);
      });
      rawPocket[k] = val;
    });
  } else {
    POOL_KEYS.forEach(k => {
      let val = Math.max(0, Number(student.baseline?.[k]) || 0);
      Object.values(perSessionContrib).forEach(c => {
        val += Number(c[k]) || 0;
      });
      rawPocket[k] = val;
    });
  }

  // Apply non-reversed Ledger entries for this student (after checkpoint timestamp if checkpoint exists)
  const studentLedger = (ledgerArr || []).filter(e =>
    e && !e.reversed && e.studentId === student.id && (!cpAt || (e.createdAt || '') > cpAt)
  );

  const redeemedShieldIndices = new Set();
  for (let i = 1; i <= shieldIndex; i++) redeemedShieldIndices.add(i);

  studentLedger.forEach(e => {
    if (e.type === 'shield_redeem') {
      const idx = Math.trunc(Number(e.shieldIndex) || 0);
      if (idx > shieldIndex) shieldIndex = Math.min(6, idx);
      if (idx >= 1 && idx <= 6) redeemedShieldIndices.add(idx);
    }
    if (e.deducted && typeof e.deducted === 'object') {
      POOL_KEYS.forEach(k => {
        rawPocket[k] -= Number(e.deducted[k]) || 0;
      });
    }
    if (e.added && typeof e.added === 'object') {
      POOL_KEYS.forEach(k => {
        rawPocket[k] += Number(e.added[k]) || 0;
      });
    }
  });

  const pendingTeacherSync = POOL_KEYS.some(k => k !== 'red' && rawPocket[k] < 0);
  const pool = emptyPool();
  POOL_KEYS.forEach(k => { pool[k] = Math.max(0, rawPocket[k]); });

  // Evaluate next shield eligibility (NO auto-upgrade!)
  let nextShield = null;
  let isEligibleForNextShield = false;
  let canUpgradeViaManualSwap = false;
  let manualSwapNeeded = 0;
  let progressPct = 100;
  let missingUnits = 0;
  let effectiveUnits = 0;
  let deficits = {};
  let goldDeficitCover = 0;

  if (shieldIndex < SHIELD_DEFS.length) {
    nextShield = SHIELD_DEFS[shieldIndex];
    const goldReqMet = Math.min(pool.gold, nextShield.goldReq);
    const availGold = Math.max(0, pool.gold - nextShield.goldReq);
    let directSum = 0;
    let totalDeficit = 0;
    let totalSurplus = 0;

    CORE_KEYS.forEach(k => {
      const need = nextShield.req[k];
      const have = pool[k];
      const d = Math.min(have, need);
      const def = need - d;
      deficits[k] = def;
      directSum += d;
      totalDeficit += def;
      totalSurplus += (have - d);
    });

    goldDeficitCover = Math.min(availGold, totalDeficit);
    const remDef = totalDeficit - goldDeficitCover;
    effectiveUnits = directSum + goldDeficitCover + goldReqMet;
    progressPct = Math.min(100, Math.round((effectiveUnits / nextShield.cost) * 100));
    missingUnits = Math.max(0, nextShield.cost - effectiveUnits);

    if (pool.gold >= nextShield.goldReq && remDef === 0) {
      isEligibleForNextShield = true;
      missingUnits = 0;
      progressPct = 100;
    } else if (pool.gold >= nextShield.goldReq && remDef > 0 && Math.floor(totalSurplus / 3) >= remDef) {
      canUpgradeViaManualSwap = true;
      manualSwapNeeded = remDef;
    }
  }

  const pocketCore = CORE_KEYS.reduce((acc, k) => acc + pool[k], 0);
  const rankTotal = cumulativeShieldCost(shieldIndex) + pocketCore + pool.gold;

  return {
    pool,
    rawPocket,
    pocketCore,
    shieldIndex,
    shieldName: shieldNameByIndex(shieldIndex),
    redeemedShieldIndices,
    nextShield,
    isEligibleForNextShield,
    canUpgradeViaManualSwap,
    manualSwapNeeded,
    deficits,
    goldDeficitCover,
    progressPct,
    missingUnits,
    effectiveUnits,
    pendingTeacherSync,
    rankTotal
  };
}

/**
 * Mosque-wide central warehouse balance calculator.
 * Cards distributed by teachers subtract; cards returned in shield_redeem / card_swap ADD back!
 * Cards given out in card_swap subtract!
 */
export function computeWarehouseStock(warehouseDoc, sessionsArr, ledgerArr) {
  const cards = {};
  const shields = {};
  INV_KEYS.forEach(k => {
    cards[k] = (Number(warehouseDoc?.initialCards?.[k]) || 0) + (Number(warehouseDoc?.cardAdjustments?.[k]) || 0);
  });
  for (let i = 1; i <= 6; i++) {
    const sk = String(i);
    shields[sk] = (Number(warehouseDoc?.initialShields?.[sk]) || 0) + (Number(warehouseDoc?.shieldAdjustments?.[sk]) || 0);
  }

  // Add printed batches
  (warehouseDoc?.batches || []).forEach(b => {
    if (!b || typeof b !== 'object') return;
    if (b.cards && typeof b.cards === 'object') {
      INV_KEYS.forEach(k => { cards[k] += Number(b.cards[k]) || 0; });
    }
    if (b.shields && typeof b.shields === 'object') {
      for (let i = 1; i <= 6; i++) {
        const sk = String(i);
        shields[sk] += Number(b.shields[sk]) || 0;
      }
    }
  });

  // Subtract teacher distributions across sessions
  (sessionsArr || []).forEach(sess => {
    if (!sess?.records) return;
    Object.values(sess.records).forEach(rec => {
      if (!rec) return;
      CORE_KEYS.forEach(k => { cards[k] -= Number(rec[k]) || 0; });
      cards.gold -= Number(rec.gold) || 0;
      cards.dalil -= Number(rec.dalil) || 0;
      cards.red -= Number(rec.red) || 0;
      if (Array.isArray(rec.swaps)) {
        rec.swaps.forEach(sw => {
          const fromKey = CARD_LABEL_TO_KEY[sw.from];
          const toKey = CARD_LABEL_TO_KEY[sw.to];
          if (fromKey && Object.prototype.hasOwnProperty.call(cards, fromKey)) cards[fromKey] += Number(sw.give) || 0;
          if (toKey && Object.prototype.hasOwnProperty.call(cards, toKey)) cards[toKey] -= Number(sw.take) || 0;
        });
      }
    });
  });

  // Apply non-reversed ledger movements (returned cards come BACK into stock!)
  (ledgerArr || []).forEach(e => {
    if (!e || e.reversed) return;
    if (e.deducted && typeof e.deducted === 'object') {
      INV_KEYS.forEach(k => { cards[k] += Number(e.deducted[k]) || 0; });
    }
    if (e.added && typeof e.added === 'object') {
      INV_KEYS.forEach(k => { cards[k] -= Number(e.added[k]) || 0; });
    }
    if (e.type === 'shield_redeem' && e.shieldIndex >= 1 && e.shieldIndex <= 6) {
      shields[String(e.shieldIndex)] -= 1;
    }
  });

  const lowCards = INV_KEYS.filter(k => cards[k] < (k === 'dalil' || k === 'red' ? 15 : 30));
  const lowShields = [1, 2, 3, 4, 5, 6].filter(i => shields[String(i)] < 5);

  return { cards, shields, lowCards, lowShields };
}

export function computeDenseTiedGroups(items, maxRank = 5) {
  const positive = items.filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'ar'));
  const rankWords = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس'];
  const groups = [];
  let i = 0;
  let rank = 1;
  while (i < positive.length && rank <= maxRank) {
    const sc = positive[i].score;
    const tied = [];
    while (i < positive.length && positive[i].score === sc) {
      tied.push(positive[i]);
      i++;
    }
    tied.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    const baseWord = rankWords[rank - 1] || String(rank);
    const isTied = tied.length > 1;
    groups.push({
      rank,
      label: isTied ? `${baseWord} مكرر` : baseWord,
      score: sc,
      names: tied.map(t => t.name),
      isTied
    });
    rank++;
  }
  return groups;
}

export function computeWeekStats(halaqaStudents, sessionDoc, includeArchived = false) {
  const list = includeArchived ? halaqaStudents : halaqaStudents.filter(s => !s.archived);
  let presentCount = 0;
  let doneCount = 0;
  let coreSum = 0;
  let goldSum = 0;
  let dalilSum = 0;
  let redSum = 0;
  let swapCount = 0;
  const absentStudents = [];
  const presentStudents = [];

  list.forEach(s => {
    const rec = sessionDoc?.records?.[s.id];
    if (rec?.done && !s.archived) doneCount++;
    if (rec && rec.present) {
      presentCount++;
      const coreTotal = getCoreTotal(rec);
      presentStudents.push({ student: s, rec, coreTotal });
      coreSum += coreTotal;
      goldSum += Number(rec.gold) || 0;
      dalilSum += Number(rec.dalil) || 0;
      redSum += Number(rec.red) || 0;
      swapCount += (Array.isArray(rec.swaps) && rec.swaps.length) || 0;
    } else if (!s.archived) {
      absentStudents.push(s);
    }
  });

  const avgCore = presentCount > 0 ? coreSum / presentCount : 0;
  return { presentCount, doneCount, coreSum, avgCore, goldSum, dalilSum, redSum, swapCount, absentStudents, presentStudents };
}

export function computeHalaqaHistory(halaqaStudents, halaqaSessions, ctx) {
  let totalCore = 0;
  let totalAttendances = 0;
  const weeklySeries = [];
  const monthAgg = {};
  const studentAvgAgg = {};
  const studentMap = new Map(halaqaStudents.map(s => [s.id, s]));

  const sortedSessions = [...halaqaSessions]
    .filter(s => s && s.weekIso <= ctx.latestValidSaturdayISO)
    .sort((a, b) => a.weekIso.localeCompare(b.weekIso));

  sortedSessions.forEach(sess => {
    const ws = computeWeekStats(halaqaStudents, sess, true);
    if (ws.presentCount === 0) return;

    const ym = getMonthKey(sess.weekIso);
    if (!monthAgg[ym]) {
      monthAgg[ym] = { ym, coreSum: 0, attendances: 0, scores: new Map(), submittedWeeks: new Set() };
    }
    const ma = monthAgg[ym];
    if (sess.status === 'submitted') ma.submittedWeeks.add(sess.weekIso);

    ws.presentStudents.forEach(({ student, rec, coreTotal }) => {
      const sid = student.id;
      const g = Number(rec.gold) || 0;
      const dl = Number(rec.dalil) || 0;
      totalCore += coreTotal;
      totalAttendances += 1;
      ma.coreSum += coreTotal;
      ma.attendances += 1;
      ma.scores.set(sid, (ma.scores.get(sid) || 0) + coreTotal + g + dl * 7);

      if (!studentAvgAgg[sid]) studentAvgAgg[sid] = { attended: 0, totalWithGold: 0 };
      studentAvgAgg[sid].attended += 1;
      studentAvgAgg[sid].totalWithGold += (coreTotal + g);
    });

    weeklySeries.push({ iso: sess.weekIso, label: shortDM(sess.weekIso), avg: ws.avgCore, present: ws.presentCount });
  });

  const monthlyResults = {};
  Object.entries(monthAgg).forEach(([ym, ma]) => {
    const scoreItems = [];
    ma.scores.forEach((score, sid) => {
      const st = studentMap.get(sid);
      if (!st) return;
      scoreItems.push({ id: sid, name: st.name, archived: st.archived, score });
    });
    const lastSat = getLastSaturdayOfMonth(ym);
    monthlyResults[ym] = {
      ym,
      avgCore: ma.attendances > 0 ? ma.coreSum / ma.attendances : 0,
      attendances: ma.attendances,
      scoreItems,
      top5: computeDenseTiedGroups(scoreItems, 5),
      lastSatSubmitted: Boolean(lastSat && ma.submittedWeeks.has(lastSat))
    };
  });

  const monthKeysDesc = Object.keys(monthlyResults).sort((a, b) => b.localeCompare(a));
  const pastMonthKeys = monthKeysDesc.filter(ym => ym < ctx.currentMonthKey);
  const currentMonth = monthlyResults[ctx.currentMonthKey] || {
    ym: ctx.currentMonthKey,
    avgCore: 0,
    attendances: 0,
    scoreItems: [],
    top5: [],
    lastSatSubmitted: false
  };

  return {
    overallAvg: totalAttendances > 0 ? totalCore / totalAttendances : 0,
    totalAttendances,
    weeklySeries: weeklySeries.slice(-8),
    monthlyResults,
    monthKeysDesc,
    pastMonthKeys,
    currentMonth,
    studentAvgAgg
  };
}

export function formatGoldLabel(name, count) {
  if (count === 2) return `${name} (كرتان)`;
  if (count > 2) return `${name} (${count} كروت)`;
  return name;
}

export function buildWeeklyParentsMessage(halaqaName, iso, halaqaStudents, sessionDoc, prefs, ctx) {
  const ws = computeWeekStats(halaqaStudents, sessionDoc, false);
  const lines = [`*تقرير ${halaqaName}*`, formatSaturdayLabel(iso, ctx)];
  if (ws.presentCount === 0) {
    lines.push('', 'لم يُرصد حضور لهذا الأسبوع بعد.');
    return lines.join('\n');
  }

  if (prefs.showTop3) {
    const groups = computeDenseTiedGroups(
      ws.presentStudents.map(x => ({ name: x.student.name, score: x.coreTotal })),
      3
    );
    if (groups.length > 0) {
      const medals = ['🥇', '🥈', '🥉'];
      lines.push('', '*أوائل هذا الأسبوع:*');
      groups.forEach((g, idx) => {
        const countStr = prefs.weeklyCardMode === 'total' ? ` (${g.score})` : '';
        lines.push(`${medals[idx]} ${g.label}: ${g.names.join('، ')}${countStr}`);
      });
    }
  }

  if (prefs.showDalil) {
    const dalilList = ws.presentStudents
      .filter(x => (Number(x.rec.dalil) || 0) > 0)
      .sort((a, b) => a.student.name.localeCompare(b.student.name, 'ar'))
      .map(x => x.rec.dalil > 1 ? `${x.student.name} (${x.rec.dalil})` : x.student.name);
    if (dalilList.length > 0) lines.push('', '*دليل الخير:*', dalilList.join('، '));
  }

  if (prefs.showGold) {
    const goldList = ws.presentStudents
      .filter(x => (Number(x.rec.gold) || 0) > 0)
      .sort((a, b) => a.student.name.localeCompare(b.student.name, 'ar'))
      .map(x => formatGoldLabel(x.student.name, x.rec.gold));
    if (goldList.length > 0) lines.push('', '*الكرت الذهبي:*', goldList.join('، '));
  }

  const sortedPresent = [...ws.presentStudents].sort((a, b) => a.student.name.localeCompare(b.student.name, 'ar'));
  lines.push('', '*الحاضرون:*');
  if (prefs.weeklyCardMode === 'total') {
    sortedPresent.forEach(x => { lines.push(`• ${x.student.name} — ${x.coreTotal}`); });
  } else {
    lines.push(`${sortedPresent.map(x => x.student.name).join('، ')}.`);
  }

  if (prefs.showRed) {
    const redList = ws.presentStudents
      .filter(x => (Number(x.rec.red) || 0) > 0)
      .sort((a, b) => a.student.name.localeCompare(b.student.name, 'ar'))
      .map(x => x.rec.red > 1 ? `${x.student.name} (${x.rec.red})` : x.student.name);
    if (redList.length > 0) lines.push('', '*الكرت الأحمر:*', redList.join('، '));
  }

  lines.push('', 'جزاكم الله خيراً على متابعتكم.');
  return lines.join('\n');
}

export function buildMonthlyParentsMessage(halaqaName, ym, hist, showCounts, forceFinalMode, ctx) {
  const mName = formatMonthLabel(ym);
  const mr = hist.monthlyResults[ym];
  const autoFinal = ym < ctx.currentMonthKey || Boolean(mr?.lastSatSubmitted);
  const isFinished = forceFinalMode === 'final' ? true : (forceFinalMode === 'race' ? false : autoFinal);
  const header = isFinished
    ? `*فارس شهر ${mName} — ${halaqaName}*`
    : `*سباق فارس شهر ${mName} — ${halaqaName}*`;

  if (!mr || mr.top5.length === 0) {
    return `${header}\n\nلم تُسجّل كروت لهذا الشهر بعد.`;
  }

  const lines = [header, ''];
  const medals = ['🥇', '🥈', '🥉'];
  mr.top5.forEach((g, idx) => {
    const prefix = idx < 3 ? medals[idx] : `${idx + 1}.`;
    const countStr = showCounts ? ` (${g.score})` : '';
    lines.push(`${prefix} ${g.label}: ${g.names.join('، ')}${countStr}`);
  });

  lines.push('');
  if (isFinished) {
    const winners = mr.top5[0].names.join('، ');
    const lead = mr.top5[0].isTied ? `مبارك للطلاب *${winners}*` : `مبارك للطالب *${winners}*`;
    lines.push(`${lead} نيل لقب *فارس الشهر*، وجزاكم الله خيراً على متابعتكم.`);
  } else {
    lines.push('المنافسة مستمرة حتى نهاية الشهر، بالتوفيق لجميع الطلاب.');
  }
  return lines.join('\n');
}

export function buildAdminReminderMessage(label, reasonText) {
  return `السلام عليكم ورحمة الله وبركاته،\nتذكير لطيف: ${label} (${reasonText}).\nيرجى التحديث في تطبيق جامع التقوى عند توفر الوقت، جزاكم الله خيراً.`;
}

export function formatRelativeTimeAr(isoStr) {
  if (!isoStr) return '';
  const ts = Date.parse(isoStr);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return diffMin === 1 ? 'منذ دقيقة' : `منذ ${diffMin} د`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return diffHr === 1 ? 'منذ ساعة' : `منذ ${diffHr} س`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return diffDay === 1 ? 'أمس' : `منذ ${diffDay} أيام`;
  return shortDM(String(isoStr).slice(0, 10));
}

export function formatLedgerDetails(entry) {
  if (!entry) return '';
  if (entry.type === 'shield_redeem') {
    return `تسليم درع «${entry.shieldName || ''}»`;
  }
  const giveParts = [];
  const takeParts = [];
  if (entry.deducted && typeof entry.deducted === 'object') {
    INV_KEYS.forEach(k => {
      const v = Number(entry.deducted[k]) || 0;
      if (v > 0) giveParts.push(`${v} ${KEY_TO_LABEL[k]}`);
    });
  }
  if (entry.added && typeof entry.added === 'object') {
    INV_KEYS.forEach(k => {
      const v = Number(entry.added[k]) || 0;
      if (v > 0) takeParts.push(`${v} ${KEY_TO_LABEL[k]}`);
    });
  }
  if (giveParts.length > 0 && takeParts.length > 0) {
    return `تبديل ${giveParts.join(' + ')} ⟵ ${takeParts.join(' + ')}`;
  }
  return 'تبديل كروت';
}

export function buildBulkOverdueReminderMessage(items) {
  const lines = [
    'السلام عليكم ورحمة الله وبركاته،',
    'تذكير لطيف لتحديث الرصد والعمليات في تطبيق جامع التقوى:',
    ''
  ];
  (items || []).forEach(it => {
    lines.push(`• ${it.label} — ${it.reason}`);
  });
  lines.push('', 'جزاكم الله خيراً على جهودكم ومتابعتكم.');
  return lines.join('\n');
}

