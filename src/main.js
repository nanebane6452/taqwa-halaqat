import {
  auth,
  db,
  signInWithGoogle,
  signInWithGoogleRedirect,
  checkRedirectResult,
  signOut,
  onAuthStateChanged,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  query,
  where,
  onSnapshot,
  writeBatch,
  handleFirestoreError,
  OperationType
} from './firebase.js';
import {
  MOSQUE_NAME,
  BOOTSTRAP_MANAGER_EMAIL,
  DEFAULT_TERM_ID,
  DEFAULT_TERM_NAME,
  SHIELD_DEFS,
  CORE_CARDS,
  ALL_POOL_CARDS,
  INVENTORY_CARDS,
  CORE_KEYS,
  POOL_KEYS,
  INV_KEYS,
  KEY_TO_LABEL,
  CARD_LABEL_TO_KEY,
  emptyPool,
  emptyRecord,
  shieldNameByIndex,
  normalizeArabic,
  escapeHtml,
  emailToKey,
  getDateContext,
  addDays,
  toLocalISO,
  shortDM,
  formatArabicDate,
  formatMonthLabel,
  formatSaturdayLabel,
  getCoreTotal,
  hasActivity,
  getExtrasCount,
  buildPerSessionContribMap,
  computeStudentState,
  computeWarehouseStock,
  computeDenseTiedGroups,
  computeWeekStats,
  computeHalaqaHistory,
  buildWeeklyParentsMessage,
  buildMonthlyParentsMessage,
  buildAdminReminderMessage,
  formatRelativeTimeAr,
  formatLedgerDetails,
  buildBulkOverdueReminderMessage
} from './engine.js';

// Register offline Service Worker cleanly using relative path
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

const dateCtx = getDateContext();

// Local UI prefs (only display preferences — never domain data!)
const PREFS_KEY = 'taqwa_ui_prefs_v1';
function loadPrefs() {
  const def = {
    tab: 'weekly',
    weeklyCardMode: 'none',
    showTop3: true,
    showDalil: true,
    showGold: true,
    showRed: true,
    monthlyShowCounts: true,
    monthlyFinalMode: 'auto'
  };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? { ...def, ...JSON.parse(raw) } : def;
  } catch {
    return def;
  }
}
function savePrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(ui.reportPrefs)); } catch {}
}

const HIFZ_PREF_KEY = 'taqwa_hifz_enabled_v1';
function loadHifzEnabled() {
  try { return localStorage.getItem(HIFZ_PREF_KEY) === '1'; } catch { return false; }
}
function saveHifzEnabled(on) {
  try { localStorage.setItem(HIFZ_PREF_KEY, on ? '1' : '0'); } catch {}
}

// App State
const state = {
  user: null,
  emailKey: '',
  member: null,
  meta: null,
  termId: DEFAULT_TERM_ID,
  halaqas: [],
  students: [],
  sessions: [],
  ledger: [],
  warehouse: null,
  members: [],
  unsubs: []
};

const ui = {
  mode: 'teacher',          // 'teacher' | 'halaqa' | 'admin' | 'manager'
  returnMode: null,         // 'manager' when manager inspects a halaqa
  halaqaSection: 'hub',     // 'hub' | 'stats' | 'roster' | 'shields' | 'weeks' | 'hifz'
  adminTab: 'eligible',     // 'eligible' | 'swap' | 'inv'
  adminEligFilterHalaqa: 'all',
  adminEligFilterShield: 'all',
  mgrTab: 'overview',       // 'overview' | 'inv' | 'access' | 'data'
  mgrSelectedMonth: dateCtx.currentMonthKey,
  mgrMemberSearch: '',
  activeHalaqaId: '',       // doc ID (${termId}__${slug})
  activeDate: dateCtx.latestValidSaturdayISO,
  searchOpen: false,
  searchQuery: '',
  rosterFilter: '',
  adminSearch: '',
  adminSelectedStudentId: '',
  adminSwapFrom: 'prayer',
  adminSwapTo: 'quran',
  adminSwapMult: 1,
  rankMode: 'all',
  selectedReportMonth: dateCtx.currentMonthKey,
  reportPrefs: loadPrefs(),
  hifzEnabled: loadHifzEnabled(),
  hifzDate: dateCtx.latestValidSaturdayISO,
  hifzSearch: '',
  hifzFilter: 'all',
  hifzStudentId: null,
  hifzDraftGrade: 'good',
  datePickerTarget: 'scoring',
  sheetStudentId: null,
  sheetDraft: null,
  sheetUndo: [],
  sheetSwapDraft: { from: 'الذهبي', to: 'الصلاة', mult: 1 },
  editingStudentId: null,
  editDesired: null,
  redeemStudentId: null,
  redeemUseGold: 0,
  editingHalaqaId: null,
  editingMemberEmail: null,
  invTarget: null,
  toastTimer: null
};

const $ = (id) => document.getElementById(id);

const UI_SVG = {
  shield: '<svg class="ui-svg-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  check: '<svg class="ui-svg-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
  checkCircle: '<svg class="ui-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  calendar: '<svg class="ui-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  users: '<svg class="ui-svg-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  barChart: '<svg class="ui-svg-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>',
  award: '<svg class="ui-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>',
  crown: '<svg class="ui-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>',
  arrowLeft: '<svg class="ui-svg-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>',
  swap: '<svg class="ui-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
  rotateCcw: '<svg class="ui-svg-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>'
};

const CARD_SVG = {
  prayer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c2 2.2 4 4.2 4 7H8c0-2.8 2-4.8 4-7Z"/><path d="M5 21V11a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10"/><path d="M10 21v-4a2 2 0 0 1 4 0v4"/><line x1="3" y1="21" x2="21" y2="21"/></svg>',
  quran: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
  knowledge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.74V16a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-1.26A7 7 0 0 0 12 2z"/></svg>',
  excellence: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="5.5"/><path d="M8.5 13 7 22l5-3 5 3-1.5-9"/></svg>',
  horsemanship: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="12 8 12 16"/><polyline points="8.5 11.5 12 8 15.5 11.5"/></svg>'
};

const els = {
  loadingScreen: $('loadingScreen'),
  loadingSubText: $('loadingSubText'),
  authScreen: $('authScreen'),
  unauthScreen: $('unauthScreen'),
  mainShell: $('mainShell'),
  googleSignInBtn: $('googleSignInBtn'),
  googleRedirectBtn: $('googleRedirectBtn'),
  authSwitchBtn: $('authSwitchBtn'),
  authErrorText: $('authErrorText'),
  openInChromeLink: $('openInChromeLink'),
  openInBrowserLink: $('openInBrowserLink'),
  unauthEmailPill: $('unauthEmailPill'),
  unauthSwitchBtn: $('unauthSwitchBtn'),
  brandHeader: $('brandHeader'),
  headerTitleText: $('headerTitleText'),
  syncDot: $('syncDot'),
  headerRightBtn: $('headerRightBtn'),
  headerRightIcon: $('headerRightIcon'),
  headerRightLabel: $('headerRightLabel'),
  headerPendingDot: $('headerPendingDot'),
  offlineBanner: $('offlineBanner'),
  stickyControlBar: $('stickyControlBar'),
  openDatePickerBtn: $('openDatePickerBtn'),
  datePickerLabel: $('datePickerLabel'),
  scoringProgressFill: $('scoringProgressFill'),
  searchToggleBtn: $('searchToggleBtn'),
  searchTriggerText: $('searchTriggerText'),
  progressPill: $('progressPill'),
  searchDrawer: $('searchDrawer'),
  searchInput: $('searchInput'),
  searchClearBtn: $('searchClearBtn'),
  teacherScoringView: $('teacherScoringView'),
  reassureBanner: $('reassureBanner'),
  unscoredCount: $('unscoredCount'),
  scoredCount: $('scoredCount'),
  scoredSection: $('scoredSection'),
  unscoredList: $('unscoredList'),
  scoredList: $('scoredList'),
  halaqaView: $('halaqaView'),
  halaqaHubSection: $('halaqaHubSection'),
  hubSnapshot: $('hubSnapshot'),
  hubRoleCard: $('hubRoleCard'),
  hubHalaqaPickerWrap: $('hubHalaqaPickerWrap'),
  hubHalaqaSelect: $('hubHalaqaSelect'),
  hubRoleButtons: $('hubRoleButtons'),
  hubRosterSub: $('hubRosterSub'),
  hubShieldsTile: $('hubShieldsTile'),
  hubShieldsBadge: $('hubShieldsBadge'),
  hubShieldsSub: $('hubShieldsSub'),
  hubWeeksSub: $('hubWeeksSub'),
  hubHifzTile: $('hubHifzTile'),
  hubHifzSub: $('hubHifzSub'),
  hubHifzBadge: $('hubHifzBadge'),
  hubHifzToggle: $('hubHifzToggle'),
  hubOpenParentsReportBtn: $('hubOpenParentsReportBtn'),
  hubOpenBulkAuditBtn: $('hubOpenBulkAuditBtn'),
  hubAccountEmail: $('hubAccountEmail'),
  hubSignOutBtn: $('hubSignOutBtn'),
  halaqaHifzSection: $('halaqaHifzSection'),
  hifzDatePickerBtn: $('hifzDatePickerBtn'),
  hifzDateLabel: $('hifzDateLabel'),
  hifzProgressPill: $('hifzProgressPill'),
  hifzSearchInput: $('hifzSearchInput'),
  hifzFilterAllBtn: $('hifzFilterAllBtn'),
  hifzFilterPendingBtn: $('hifzFilterPendingBtn'),
  hifzFilterRepeatBtn: $('hifzFilterRepeatBtn'),
  hifzStudentsList: $('hifzStudentsList'),
  halaqaStatsSection: $('halaqaStatsSection'),
  avgStatusPill: $('avgStatusPill'),
  avgKpiGrid: $('avgKpiGrid'),
  avgGaugeWrap: $('avgGaugeWrap'),
  weeklyAvgChartWrap: $('weeklyAvgChartWrap'),
  shieldDistList: $('shieldDistList'),
  overallTopBox: $('overallTopBox'),
  currentMonthChampBox: $('currentMonthChampBox'),
  openMonthlyWaFromStatsBtn: $('openMonthlyWaFromStatsBtn'),
  pastMonthsWrap: $('pastMonthsWrap'),
  pastMonthsList: $('pastMonthsList'),
  rankModeAllBtn: $('rankModeAllBtn'),
  rankModeMonthBtn: $('rankModeMonthBtn'),
  rankModeWeekBtn: $('rankModeWeekBtn'),
  rankModeAvgBtn: $('rankModeAvgBtn'),
  leaderboardNote: $('leaderboardNote'),
  leaderboardList: $('leaderboardList'),
  halaqaRosterSection: $('halaqaRosterSection'),
  halaqaStudentsMeta: $('halaqaStudentsMeta'),
  rosterSortAlphaBtn: $('rosterSortAlphaBtn'),
  rosterSortCustomBtn: $('rosterSortCustomBtn'),
  halaqaStudentFilter: $('halaqaStudentFilter'),
  halaqaRosterList: $('halaqaRosterList'),
  archivedStudentsDetails: $('archivedStudentsDetails'),
  archivedCountBadge: $('archivedCountBadge'),
  archivedStudentsList: $('archivedStudentsList'),
  openAddStudentBtn: $('openAddStudentBtn'),
  halaqaShieldsSection: $('halaqaShieldsSection'),
  eligibleShieldsCard: $('eligibleShieldsCard'),
  eligibleShieldsList: $('eligibleShieldsList'),
  shieldProgressList: $('shieldProgressList'),
  halaqaWeeksSection: $('halaqaWeeksSection'),
  pastWeeksList: $('pastWeeksList'),
  adminModeView: $('adminModeView'),
  adminTabEligibleBtn: $('adminTabEligibleBtn'),
  adminTabSwapBtn: $('adminTabSwapBtn'),
  adminTabInvBtn: $('adminTabInvBtn'),
  adminEligNavBadge: $('adminEligNavBadge'),
  adminInvNavBadge: $('adminInvNavBadge'),
  adminEligiblePanel: $('adminEligiblePanel'),
  adminPrepSummary: $('adminPrepSummary'),
  adminPrepChips: $('adminPrepChips'),
  adminEligHalaqaFilter: $('adminEligHalaqaFilter'),
  adminEligibleList: $('adminEligibleList'),
  adminRecentLedger: $('adminRecentLedger'),
  adminSwapPanel: $('adminSwapPanel'),
  adminSearchCard: $('adminSearchCard'),
  adminAddStudentBtn: $('adminAddStudentBtn'),
  adminSearchInput: $('adminSearchInput'),
  adminSearchClearBtn: $('adminSearchClearBtn'),
  adminSearchResults: $('adminSearchResults'),
  adminPickAnotherBar: $('adminPickAnotherBar'),
  adminPickAnotherBtn: $('adminPickAnotherBtn'),
  adminSelectedStudentCard: $('adminSelectedStudentCard'),
  adminInvPanel: $('adminInvPanel'),
  adminInvContainer: $('adminInvContainer'),
  managerModeView: $('managerModeView'),
  mgrTabOverviewBtn: $('mgrTabOverviewBtn'),
  mgrTabInvBtn: $('mgrTabInvBtn'),
  mgrInvNavBadge: $('mgrInvNavBadge'),
  mgrTabAccessBtn: $('mgrTabAccessBtn'),
  mgrTabDataBtn: $('mgrTabDataBtn'),
  mgrOverviewPanel: $('mgrOverviewPanel'),
  mgrKpiStrip: $('mgrKpiStrip'),
  mgrRadarCard: $('mgrRadarCard'),
  mgrCopyAllRemindBtn: $('mgrCopyAllRemindBtn'),
  mgrRadarList: $('mgrRadarList'),
  mgrMonthAvgTitle: $('mgrMonthAvgTitle'),
  mgrMonthSelect: $('mgrMonthSelect'),
  mgrHalaqasList: $('mgrHalaqasList'),
  mgrAccumList: $('mgrAccumList'),
  mgrInvPanel: $('mgrInvPanel'),
  mgrInvContainer: $('mgrInvContainer'),
  mgrAccessPanel: $('mgrAccessPanel'),
  mgrAddHalaqaBtn: $('mgrAddHalaqaBtn'),
  mgrManageHalaqasList: $('mgrManageHalaqasList'),
  mgrAddMemberBtn: $('mgrAddMemberBtn'),
  mgrMemberSearch: $('mgrMemberSearch'),
  mgrMembersList: $('mgrMembersList'),
  mgrDataPanel: $('mgrDataPanel'),
  mgrExportCsvBtn: $('mgrExportCsvBtn'),
  newTermNameInput: $('newTermNameInput'),
  mgrResetInitBtn: $('mgrResetInitBtn'),
  mgrResetConfirmRow: $('mgrResetConfirmRow'),
  mgrResetCancelBtn: $('mgrResetCancelBtn'),
  mgrResetConfirmBtn: $('mgrResetConfirmBtn'),
  mgrAccountEmail: $('mgrAccountEmail'),
  mgrSignOutBtn: $('mgrSignOutBtn'),
  listFooter: $('listFooter'),
  openSubmitBtn: $('openSubmitBtn'),
  sentCalmBar: $('sentCalmBar'),
  openParentsChipBtn: $('openParentsChipBtn'),
  openSummaryChipBtn: $('openSummaryChipBtn'),
  toastEl: $('toastEl'),
  toastText: $('toastText'),
  toastCloseBtn: $('toastCloseBtn')
};

function showToast(msg, isError = false, ms = 3600) {
  clearTimeout(ui.toastTimer);
  els.toastText.textContent = msg;
  els.toastEl.classList.toggle('is-error', isError);
  els.toastEl.classList.remove('hidden');
  ui.toastTimer = setTimeout(() => els.toastEl.classList.add('hidden'), ms);
}
els.toastCloseBtn.addEventListener('click', () => els.toastEl.classList.add('hidden'));

function updateOnlineUI() {
  const online = navigator.onLine;
  els.syncDot.classList.toggle('is-offline', !online);
  els.syncDot.title = online ? 'متصل' : 'أوفلاين — محفوظ محلياً';
  els.offlineBanner.classList.toggle('hidden', online);
}
window.addEventListener('online', updateOnlineUI);
window.addEventListener('offline', updateOnlineUI);
updateOnlineUI();

function copyText(text, hostEl, onDone) {
  const fallback = () => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    (hostEl || document.body).appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
    return ok;
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => onDone(true)).catch(() => onDone(fallback()));
  } else {
    onDone(fallback());
  }
}

// Helpers for reading current state arrays
function getHalaqaById(hid) {
  return state.halaqas.find(h => h.id === hid) || null;
}
function getStudentsForHalaqa(hid, includeArchived = false) {
  return state.students.filter(s => s.halaqaId === hid && (includeArchived || !s.archived));
}
function getOrderedStudentsForHalaqa(hid) {
  const h = getHalaqaById(hid);
  const active = getStudentsForHalaqa(hid, false);
  if (h?.sortMode === 'custom' && Array.isArray(h.studentOrder) && h.studentOrder.length > 0) {
    const pos = new Map(h.studentOrder.map((id, i) => [id, i]));
    return [...active].sort((a, b) => (pos.get(a.id) ?? 9999) - (pos.get(b.id) ?? 9999) || a.name.localeCompare(b.name, 'ar'));
  }
  return [...active].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}
function getSessionsForHalaqa(hid) {
  return state.sessions.filter(s => s.halaqaId === hid);
}
function getSessionDoc(hid, weekIso) {
  return state.sessions.find(s => s.halaqaId === hid && s.weekIso === weekIso) || null;
}
function getStudentState(student) {
  const hSess = getSessionsForHalaqa(student.halaqaId);
  return computeStudentState(student, hSess, state.ledger);
}
function getAccessibleHalaqas() {
  if (!state.member) return [];
  if (state.member.isManager || state.member.isAdmin) return [...state.halaqas].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const allowed = new Set(state.member.halaqaIds || []);
  return state.halaqas.filter(h => allowed.has(h.id)).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

function detachListeners() {
  state.unsubs.forEach(fn => { try { fn(); } catch {} });
  state.unsubs = [];
}

function showGate(which) {
  els.loadingScreen.classList.toggle('hidden', which !== 'loading');
  els.authScreen.classList.toggle('hidden', which !== 'auth');
  els.unauthScreen.classList.toggle('hidden', which !== 'unauth');
  els.mainShell.classList.toggle('hidden', which !== 'app');
}

// Minimal non-PII bootstrap for BOOTSTRAP_MANAGER_EMAIL only (idempotent; meta/config written last)
async function seedInitialDataIfNeeded(user) {
  const SEED_CREATED_AT = '2026-11-21T00:00:00.000Z';
  const tagErr = (err, stage) => {
    if (err && typeof err === 'object') err._stage = stage;
    return err;
  };

  let metaSnap;
  try {
    metaSnap = await getDoc(doc(db, 'meta', 'config'));
  } catch (err) {
    throw tagErr(err, 'get-meta');
  }
  if (metaSnap.exists()) return metaSnap.data();

  if (els.loadingSubText) els.loadingSubText.textContent = 'جارٍ تهيئة منظومة الحلقات...';
  const nowIso = new Date().toISOString();
  const termId = DEFAULT_TERM_ID;

  try {
    const tRef = doc(db, 'terms', termId);
    const tSnap = await getDoc(tRef);
    if (!tSnap.exists()) {
      await setDoc(tRef, { id: termId, name: DEFAULT_TERM_NAME, active: true, createdAt: SEED_CREATED_AT });
    }
  } catch (err) {
    throw tagErr(err, 'seed-term');
  }

  try {
    const coreBatch = writeBatch(db);
    coreBatch.set(doc(db, 'members', BOOTSTRAP_MANAGER_EMAIL), {
      email: BOOTSTRAP_MANAGER_EMAIL,
      displayName: user.displayName || 'مدير الحلقات',
      isManager: true,
      isAdmin: true,
      halaqaIds: [],
      updatedAt: nowIso
    });
    const wRef = doc(db, 'warehouse', termId);
    const wSnap = await getDoc(wRef);
    if (!wSnap.exists()) {
      const zeroCards = { prayer: 0, quran: 0, knowledge: 0, excellence: 0, horsemanship: 0, gold: 0, dalil: 0, red: 0 };
      const zeroShields = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 };
      coreBatch.set(wRef, {
        termId,
        initialCards: { ...zeroCards },
        initialShields: { ...zeroShields },
        cardAdjustments: { ...zeroCards },
        shieldAdjustments: { ...zeroShields },
        batches: [],
        updatedAt: nowIso,
        updatedBy: emailToKey(user.email)
      });
    }
    await coreBatch.commit();
  } catch (err) {
    throw tagErr(err, 'seed-core');
  }

  const metaData = {
    mosqueName: MOSQUE_NAME,
    activeTermId: termId,
    activeTermName: DEFAULT_TERM_NAME,
    seededAt: nowIso,
    updatedAt: nowIso
  };
  try {
    await setDoc(doc(db, 'meta', 'config'), metaData);
  } catch (err) {
    throw tagErr(err, 'seed-meta');
  }

  return metaData;
}

function attachTermListeners() {
  // Keep meta & members listeners; replace term-scoped ones
  state.unsubs.forEach(fn => { try { fn(); } catch {} });
  state.unsubs = [];

  // 1. Meta listener (picks up term resets live!)
  state.unsubs.push(onSnapshot(doc(db, 'meta', 'config'), (snap) => {
    if (!snap.exists()) return;
    const data = snap.data();
    const changed = state.meta && data.activeTermId !== state.termId;
    state.meta = data;
    state.termId = data.activeTermId || DEFAULT_TERM_ID;
    if (changed) {
      ui.activeHalaqaId = '';
      attachTermListeners();
    }
  }, (err) => handleFirestoreError(err, OperationType.GET, 'meta/config')));

  // 2. Members listener (Manager gets all; others only their own doc)
  if (state.member.isManager) {
    state.unsubs.push(onSnapshot(collection(db, 'members'), (snap) => {
      state.members = snap.docs.map(d => ({ ...d.data(), emailKey: d.id }));
      if (ui.mode === 'manager') renderManagerView();
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'members')));
  } else {
    state.unsubs.push(onSnapshot(doc(db, 'members', state.emailKey), (snap) => {
      if (snap.exists()) {
        const nextMem = snap.data();
        const prevSig = JSON.stringify([Boolean(state.member.isManager), Boolean(state.member.isAdmin), [...(state.member.halaqaIds || [])].sort()]);
        const nextSig = JSON.stringify([Boolean(nextMem.isManager), Boolean(nextMem.isAdmin), [...(nextMem.halaqaIds || [])].sort()]);
        state.member = nextMem;
        if (prevSig !== nextSig) {
          attachTermListeners();
        } else {
          renderActiveMode();
        }
      }
    }, (err) => handleFirestoreError(err, OperationType.GET, `members/${state.emailKey}`)));
  }

  const termId = state.termId;
  const fullAccess = Boolean(state.member.isManager || state.member.isAdmin);
  const myHalaqaDocIds = (state.member.halaqaIds || [])
    .filter(id => typeof id === 'string' && id.startsWith(`${termId}__`))
    .slice(0, 30);

  const onDataUpdated = () => {
    // Ensure valid activeHalaqaId
    const accessible = getAccessibleHalaqas();
    if (!ui.activeHalaqaId || !accessible.some(h => h.id === ui.activeHalaqaId)) {
      const preferred = (state.member?.halaqaIds || []).find(id => accessible.some(h => h.id === id));
      ui.activeHalaqaId = preferred || accessible[0]?.id || '';
    }
    if (!ui.activeHalaqaId && ui.mode === 'teacher') {
      if (state.member.isAdmin) ui.mode = 'admin';
      else if (state.member.isManager) ui.mode = 'manager';
    }
    renderActiveMode();
  };

  if (fullAccess) {
    state.unsubs.push(onSnapshot(query(collection(db, 'halaqas'), where('termId', '==', termId)), (snap) => {
      state.halaqas = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      onDataUpdated();
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'halaqas')));

    state.unsubs.push(onSnapshot(query(collection(db, 'students'), where('termId', '==', termId)), (snap) => {
      state.students = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      onDataUpdated();
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'students')));

    state.unsubs.push(onSnapshot(query(collection(db, 'sessions'), where('termId', '==', termId)), (snap) => {
      state.sessions = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      onDataUpdated();
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'sessions')));

    state.unsubs.push(onSnapshot(query(collection(db, 'ledger'), where('termId', '==', termId)), (snap) => {
      state.ledger = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      onDataUpdated();
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'ledger')));

    state.unsubs.push(onSnapshot(doc(db, 'warehouse', termId), (snap) => {
      state.warehouse = snap.exists() ? snap.data() : null;
      if (ui.mode === 'admin' || ui.mode === 'manager') renderActiveMode();
    }, (err) => handleFirestoreError(err, OperationType.GET, `warehouse/${termId}`)));
  } else if (myHalaqaDocIds.length > 0) {
    // Teacher-only: strictly scoped single-field queries (zero composite indexes!)
    state.halaqas = [];
    myHalaqaDocIds.forEach(hId => {
      state.unsubs.push(onSnapshot(doc(db, 'halaqas', hId), (snap) => {
        if (snap.exists()) {
          const item = { ...snap.data(), id: snap.id };
          const idx = state.halaqas.findIndex(x => x.id === snap.id);
          if (idx >= 0) state.halaqas[idx] = item;
          else state.halaqas.push(item);
          onDataUpdated();
        }
      }, (err) => handleFirestoreError(err, OperationType.GET, `halaqas/${hId}`)));
    });

    state.unsubs.push(onSnapshot(query(collection(db, 'students'), where('halaqaId', 'in', myHalaqaDocIds)), (snap) => {
      state.students = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      onDataUpdated();
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'students')));

    state.unsubs.push(onSnapshot(query(collection(db, 'sessions'), where('halaqaId', 'in', myHalaqaDocIds)), (snap) => {
      state.sessions = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      onDataUpdated();
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'sessions')));

    state.unsubs.push(onSnapshot(query(collection(db, 'ledger'), where('halaqaId', 'in', myHalaqaDocIds)), (snap) => {
      state.ledger = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      onDataUpdated();
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'ledger')));
  }
}

// Auth Lifecycle & Mobile Diagnostics
const isAndroid = /Android/i.test(navigator.userAgent);
const isSamsungOrWebView = /SamsungBrowser|; wv\)|FBAN|FBAV|Instagram|Line\//i.test(navigator.userAgent);
if (isAndroid && isSamsungOrWebView && els.openInChromeLink) {
  els.openInChromeLink.href = `intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;package=com.android.chrome;end`;
  els.openInChromeLink.classList.remove('hidden');
}

let bootstrapRunning = false;
let authResetUi = () => {
  const gLbl = els.googleSignInBtn.querySelector('#googleSignInLabel');
  if (gLbl) gLbl.textContent = 'تسجيل الدخول بحساب جوجل';
  else els.googleSignInBtn.textContent = 'تسجيل الدخول بحساب جوجل';
  els.googleSignInBtn.disabled = false;
  els.googleRedirectBtn.textContent = 'دخول مباشر (بديل لجوالات سامسونج وآيفون)';
  els.googleRedirectBtn.disabled = false;
  els.authSwitchBtn.classList.add('hidden');
};

function showAuthError(msg, showChromeHint = false) {
  els.authErrorText.textContent = msg;
  els.authErrorText.classList.remove('hidden');
  if (showChromeHint && isAndroid && els.openInChromeLink) {
    els.openInChromeLink.href = `intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;package=com.android.chrome;end`;
    els.openInChromeLink.classList.remove('hidden');
  }
}

function formatAuthErrMsg(err) {
  const code = err?.code || 'error';
  if (code === 'auth/popup-blocked') return `المتصفح منع نافذة تسجيل الدخول (${code}). اضغط «دخول مباشر» أو افتح في Google Chrome.`;
  if (code === 'auth/popup-closed-by-user') return `أُغلقت نافذة تسجيل الدخول قبل إتمامها (${code}). اضغط «دخول مباشر» إن استمرت المشكلة.`;
  if (code === 'auth/unauthorized-domain') return `النطاق غير مصرح به في Firebase (${code}).`;
  if (code === 'auth/network-request-failed') return `انقطع الاتصال بالشبكة أثناء تسجيل الدخول (${code}). تحقق من الإنترنت أو الـ VPN.`;
  if (code === 'auth/missing-initial-state') return `المتصفح حجب بيانات الجلسة (${code}). افتح الرابط في Google Chrome أو جرّب إيقاف منع التتبع.`;
  return `تعذر إتمام تسجيل الدخول (${code}). جرّب زر «دخول مباشر» أو فتح التطبيق في Google Chrome.`;
}

async function handleSignedInUser(user) {
  if (!user || bootstrapRunning) return;
  bootstrapRunning = true;
  detachListeners();
  state.user = user;
  state.emailKey = emailToKey(user.email);
  if (els.loadingSubText) els.loadingSubText.textContent = 'جارٍ تحميل بيانات المسجد...';
  els.authErrorText.classList.add('hidden');
  showGate('loading');

  try {
    if (state.emailKey === BOOTSTRAP_MANAGER_EMAIL) {
      const meta = await seedInitialDataIfNeeded(user);
      state.meta = meta;
      state.termId = meta.activeTermId || DEFAULT_TERM_ID;
    }

    let memSnap;
    try {
      memSnap = await getDoc(doc(db, 'members', state.emailKey));
    } catch (err) {
      if (err && typeof err === 'object') err._stage = 'get-member';
      throw err;
    }
    if (!memSnap.exists()) {
      els.unauthEmailPill.textContent = user.email || state.emailKey;
      showGate('unauth');
      return;
    }

    state.member = memSnap.data();
    if (!state.meta) {
      let mSnap;
      try {
        mSnap = await getDoc(doc(db, 'meta', 'config'));
      } catch (err) {
        if (err && typeof err === 'object') err._stage = 'get-meta-2';
        throw err;
      }
      state.meta = mSnap.exists() ? mSnap.data() : { mosqueName: MOSQUE_NAME, activeTermId: DEFAULT_TERM_ID, activeTermName: DEFAULT_TERM_NAME };
      state.termId = state.meta.activeTermId || DEFAULT_TERM_ID;
    }

    // Determine initial landing mode
    if ((state.member.halaqaIds || []).length > 0) {
      ui.mode = 'teacher';
    } else if (state.member.isAdmin) {
      ui.mode = 'admin';
    } else if (state.member.isManager) {
      ui.mode = 'manager';
    } else {
      els.unauthEmailPill.textContent = user.email || state.emailKey;
      showGate('unauth');
      return;
    }

    els.hubAccountEmail.textContent = user.email || '';
    els.mgrAccountEmail.textContent = user.email || '';
    authResetUi();
    showGate('app');
    attachTermListeners();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, err?._stage || 'bootstrap');
    const stage = err?._stage || 'bootstrap';
    const code = err?.code || 'unknown';
    const msg = String(err?.message || '').slice(0, 140);
    showAuthError(`تعذر الاتصال ببيانات المسجد. [${stage} | ${code}] ${msg}`, true);
    const gLbl = els.googleSignInBtn.querySelector('#googleSignInLabel');
    const retryTxt = `إعادة المحاولة (${user.email || ''})`;
    if (gLbl) gLbl.textContent = retryTxt;
    else els.googleSignInBtn.textContent = retryTxt;
    els.googleSignInBtn.disabled = false;
    els.googleRedirectBtn.disabled = false;
    els.authSwitchBtn.classList.remove('hidden');
    showGate('auth');
  } finally {
    bootstrapRunning = false;
  }
}

// Check any returning redirect login immediately on boot
checkRedirectResult()
  .then((cred) => {
    if (cred?.user) handleSignedInUser(cred.user);
  })
  .catch((err) => {
    showAuthError(formatAuthErrMsg(err), true);
  });

function clearUserState() {
  state.user = null;
  state.member = null;
  state.emailKey = '';
  state.meta = null;
  state.members = [];
  state.halaqas = [];
  state.students = [];
  state.sessions = [];
  state.ledger = [];
  state.warehouse = null;
  ui.activeHalaqaId = '';
  ui.adminSelectedStudentId = '';
}

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    detachListeners();
    clearUserState();
    authResetUi();
    if (window.self !== window.top) {
      els.openInBrowserLink.href = window.location.href;
      els.openInBrowserLink.classList.remove('hidden');
    }
    showGate('auth');
    return;
  }
  await handleSignedInUser(user);
});

// Sign-in / Sign-out events
els.googleSignInBtn.addEventListener('click', async () => {
  els.authErrorText.classList.add('hidden');
  if (auth.currentUser) {
    await handleSignedInUser(auth.currentUser);
    return;
  }
  els.googleSignInBtn.disabled = true;
  els.googleRedirectBtn.disabled = true;
  const gLbl = els.googleSignInBtn.querySelector('#googleSignInLabel');
  if (gLbl) gLbl.textContent = 'جارٍ فتح حساب جوجل...';
  else els.googleSignInBtn.textContent = 'جارٍ فتح حساب جوجل...';

  let settled = false;
  let watchdogTimer = null;
  const onVisChange = () => {
    if (document.visibilityState === 'visible' && !settled) {
      clearTimeout(watchdogTimer);
      watchdogTimer = setTimeout(() => {
        if (!settled && !auth.currentUser) {
          els.googleSignInBtn.disabled = false;
          els.googleRedirectBtn.disabled = false;
          const _gLbl = els.googleSignInBtn.querySelector('#googleSignInLabel');
if (_gLbl) _gLbl.textContent = 'تسجيل الدخول بحساب جوجل';
else els.googleSignInBtn.textContent = 'تسجيل الدخول بحساب جوجل';
          showAuthError('لم يستجب المتصفح للنافذة المنبثقة. اضغط «دخول مباشر» أو افتح التطبيق في Google Chrome.', true);
        }
      }, 3500);
    }
  };
  document.addEventListener('visibilitychange', onVisChange);

  try {
    const user = await signInWithGoogle();
    settled = true;
    if (user) await handleSignedInUser(user);
  } catch (err) {
    settled = true;
    showAuthError(formatAuthErrMsg(err), true);
    els.openInBrowserLink.href = window.location.href;
    els.openInBrowserLink.classList.remove('hidden');
  } finally {
    settled = true;
    clearTimeout(watchdogTimer);
    document.removeEventListener('visibilitychange', onVisChange);
    if (!auth.currentUser) {
      els.googleSignInBtn.disabled = false;
      els.googleRedirectBtn.disabled = false;
      const _gLbl = els.googleSignInBtn.querySelector('#googleSignInLabel');
if (_gLbl) _gLbl.textContent = 'تسجيل الدخول بحساب جوجل';
else els.googleSignInBtn.textContent = 'تسجيل الدخول بحساب جوجل';
    }
  }
});

els.googleRedirectBtn.addEventListener('click', async () => {
  els.authErrorText.classList.add('hidden');
  els.googleSignInBtn.disabled = true;
  els.googleRedirectBtn.disabled = true;
  els.googleRedirectBtn.textContent = 'جارٍ التحويل لحساب جوجل...';
  try {
    await signInWithGoogleRedirect();
  } catch (err) {
    showAuthError(formatAuthErrMsg(err), true);
    authResetUi();
  }
});

const doSignOut = async () => {
  detachListeners();
  clearUserState();
  els.authErrorText.classList.add('hidden');
  await signOut(auth);
  authResetUi();
};
els.authSwitchBtn.addEventListener('click', doSignOut);
els.unauthSwitchBtn.addEventListener('click', doSignOut);
els.hubSignOutBtn.addEventListener('click', doSignOut);
els.mgrSignOutBtn.addEventListener('click', doSignOut);

// ==================== MODE & HEADER CONTROLLER ====================
function setMode(mode, halaqaSection = 'hub', returnMode = undefined) {
  ui.mode = mode;
  if (mode === 'halaqa') ui.halaqaSection = halaqaSection;
  if (returnMode !== undefined) ui.returnMode = returnMode;
  else if (mode === 'admin' || mode === 'manager') ui.returnMode = null;
  renderActiveMode();
  window.scrollTo({ top: 0 });
}

function renderActiveMode() {
  const isTeacher = ui.mode === 'teacher';
  const isHalaqa = ui.mode === 'halaqa';
  const isAdmin = ui.mode === 'admin';
  const isMgr = ui.mode === 'manager';

  const curH = getHalaqaById(ui.activeHalaqaId);
  const fromMgr = ui.returnMode === 'manager';
  els.brandHeader.classList.toggle('is-sticky', !isTeacher);
  els.brandHeader.classList.toggle('is-admin', isAdmin);
  els.brandHeader.classList.toggle('is-manager', isMgr);

  els.stickyControlBar.classList.toggle('hidden', !isTeacher);
  els.teacherScoringView.classList.toggle('hidden', !isTeacher);
  els.listFooter.classList.toggle('hidden', !isTeacher);
  els.halaqaView.classList.toggle('hidden', !isHalaqa);
  els.adminModeView.classList.toggle('hidden', !isAdmin);
  els.managerModeView.classList.toggle('hidden', !isMgr);

  if (isTeacher) {
    els.headerTitleText.textContent = curH ? `حلقة ${curH.name}` : MOSQUE_NAME;
    els.headerRightLabel.textContent = fromMgr ? '→ لوحة المدير' : 'بيانات الحلقة';
    if (els.headerRightIcon) els.headerRightIcon.classList.toggle('hidden', fromMgr);
    const eligCount = curH ? getStudentsForHalaqa(curH.id, false).filter(s => getStudentState(s).isEligibleForNextShield).length : 0;
    els.headerPendingDot.textContent = String(eligCount);
    els.headerPendingDot.classList.toggle('hidden', fromMgr || eligCount === 0);
    renderTeacherScoring();
  } else if (isHalaqa) {
    if (els.headerRightIcon) els.headerRightIcon.classList.add('hidden');
    const titles = {
      hub: curH ? `بيانات ${curH.name}` : 'بيانات الحلقة',
      stats: 'الإحصائيات والتشارتات',
      roster: curH ? `طلاب ${curH.name}` : 'بيانات وأرصدة الطلاب',
      shields: 'الدروع والتسليم',
      weeks: 'سجل الأسابيع السابقة',
      hifz: 'متابعة الحفظ'
    };
    els.headerTitleText.textContent = titles[ui.halaqaSection] || titles.hub;
    if (fromMgr && (ui.halaqaSection === 'hub' || ui.halaqaSection === 'roster')) {
      els.headerRightLabel.textContent = '→ لوحة المدير';
    } else {
      els.headerRightLabel.textContent = ui.halaqaSection === 'hub' ? '→ رجوع للرصد' : '→ بيانات الحلقة';
    }
    els.headerPendingDot.classList.add('hidden');
    renderHalaqaView();
  } else if (isAdmin) {
    if (els.headerRightIcon) els.headerRightIcon.classList.add('hidden');
    els.headerTitleText.textContent = 'وضع الإداري — الطاولة';
    els.headerRightLabel.textContent = (state.member?.halaqaIds || []).length > 0 ? '→ رجوع لحلقتي' : 'خروج';
    els.headerPendingDot.classList.add('hidden');
    renderAdminView();
  } else if (isMgr) {
    if (els.headerRightIcon) els.headerRightIcon.classList.add('hidden');
    els.headerTitleText.textContent = 'لوحة المدير';
    els.headerRightLabel.textContent = (state.member?.halaqaIds || []).length > 0 ? '→ رجوع لحلقتي' : 'خروج';
    els.headerPendingDot.classList.add('hidden');
    renderManagerView();
  }
}

els.headerRightBtn.addEventListener('click', () => {
  if (ui.returnMode === 'manager' && (ui.mode === 'teacher' || (ui.mode === 'halaqa' && (ui.halaqaSection === 'hub' || ui.halaqaSection === 'roster')))) {
    setMode('manager', 'hub', null);
    return;
  }
  if (ui.mode === 'teacher') setMode('halaqa', 'hub');
  else if (ui.mode === 'halaqa') {
    if (ui.halaqaSection !== 'hub') setMode('halaqa', 'hub');
    else setMode('teacher');
  } else {
    if ((state.member?.halaqaIds || []).length > 0 || ui.activeHalaqaId) setMode('teacher', 'hub', null);
    else doSignOut();
  }
});

// ==================== TEACHER SCORING VIEW (v7 Polished UX) ====================
function renderTeacherScoring() {
  const hid = ui.activeHalaqaId;
  if (!hid) {
    els.unscoredList.innerHTML = `<div class="empty-state">لا توجد حلقة معيّنة لك بعد.</div>`;
    return;
  }
  const ordered = getOrderedStudentsForHalaqa(hid);
  const sess = getSessionDoc(hid, ui.activeDate);
  const totalStudents = ordered.length;
  let doneCount = 0;
  ordered.forEach(s => { if (sess?.records?.[s.id]?.done) doneCount++; });

  if (els.datePickerLabel) els.datePickerLabel.textContent = formatSaturdayLabel(ui.activeDate, dateCtx);
  els.progressPill.textContent = `تم ${doneCount} / ${totalStudents}`;
  if (els.scoringProgressFill) {
    els.scoringProgressFill.style.width = totalStudents ? `${Math.round((doneCount / totalStudents) * 100)}%` : '0%';
  }

  const isSubmitted = sess?.status === 'submitted';
  const showReassure = ui.activeDate === dateCtx.latestValidSaturdayISO && !dateCtx.isTodaySaturday && isSubmitted;
  if (showReassure) {
    els.reassureBanner.innerHTML = `<span class="empty-done-inner">${UI_SVG.calendar}<span>يفتح سبت ${shortDM(dateCtx.nextUpcomingSatISO)} تلقائياً صباح السبت</span></span>`;
    els.reassureBanner.classList.remove('hidden');
  } else {
    els.reassureBanner.classList.add('hidden');
  }

  if (!isSubmitted) {
    els.openSubmitBtn.textContent = 'إرسال الكروت للإدارة';
    els.openSubmitBtn.classList.remove('hidden', 'is-dirty');
    els.sentCalmBar.classList.add('hidden');
  } else {
    els.openSubmitBtn.classList.add('hidden');
    els.sentCalmBar.classList.remove('hidden');
  }

  const q = normalizeArabic(ui.searchQuery);
  const unscored = [];
  const scored = [];
  ordered.forEach(s => {
    const rec = sess?.records?.[s.id] || emptyRecord();
    const st = getStudentState(s);
    if (q && !normalizeArabic(s.name).includes(q) && !normalizeArabic(st.shieldName).includes(q)) return;
    if (rec.done) scored.push({ s, rec, st });
    else unscored.push({ s, rec, st });
  });

  els.unscoredCount.textContent = String(unscored.length);
  els.scoredCount.textContent = String(scored.length);
  els.scoredSection.classList.toggle('hidden', scored.length === 0 && !q);

  const cardHtml = ({ s, rec, st }) => {
    const total = getCoreTotal(rec);
    const badgeCls = rec.present && total >= 8 ? 'score-badge is-high tabular' : (rec.present ? 'score-badge is-present tabular' : 'score-badge tabular');
    const tags = [];
    if (st.shieldName) tags.push(`<span class="shield-tag">${UI_SVG.shield}<span>${escapeHtml(st.shieldName)}</span></span>`);
    if (st.isEligibleForNextShield && st.nextShield) tags.push(`<span class="extra-mini is-eligible">مؤهّل لدرع ${escapeHtml(st.nextShield.name)}</span>`);
    if (st.pendingTeacherSync) tags.push(`<span class="extra-mini is-sync">بانتظار مزامنة</span>`);
    if (rec.done && total > 0) {
      const dots = CORE_CARDS.filter(c => rec[c.key] > 0).map(c => `<span class="mini-dot tabular" style="--dot-color:${c.accent}">${rec[c.key]}</span>`).join('');
      if (dots) tags.push(`<span class="done-mini-summary">${dots}</span>`);
    } else if (rec.done && rec.present && total === 0 && getExtrasCount(rec) === 0) {
      tags.push(`<span class="shield-tag">حاضر (0)</span>`);
    }
    if (rec.dalil > 0) tags.push(`<span class="extra-mini is-dalil tabular">دليل الخير${rec.dalil > 1 ? ` ${rec.dalil}` : ''}</span>`);
    if (rec.gold > 0) tags.push(`<span class="extra-mini is-gold tabular">ذهبي ${rec.gold}</span>`);
    if (rec.red > 0) tags.push(`<span class="extra-mini is-red tabular">أحمر ${rec.red}</span>`);

    return `
      <article class="student-card ${rec.done ? 'is-done' : ''}">
        <button type="button" class="card-open-btn" data-open-sheet="${s.id}">
          <span class="${badgeCls}">${total}</span>
          <span class="student-meta">
            <span class="student-name">${escapeHtml(s.name)}</span>
            <span class="student-sub-line">${tags.join('')}</span>
          </span>
        </button>
        ${rec.done
          ? `<span class="btn-done-badge">${UI_SVG.check}<span>تم</span></span>`
          : `<button type="button" class="btn-zero-present" data-quick-zero="${s.id}">حاضر (0)</button>`}
      </article>
    `;
  };

  els.unscoredList.innerHTML = unscored.length > 0
    ? unscored.map(cardHtml).join('')
    : `<div class="empty-state ${q ? '' : 'all-done'}">${q ? 'لا يوجد طالب مطابق' : `<span class="empty-done-inner">${UI_SVG.checkCircle}<span>أحسنت! تم رصد جميع طلاب الحلقة</span></span>`}</div>`;
  els.scoredList.innerHTML = scored.map(cardHtml).join('');
}

// Partial per-student save (safe for concurrent offline teacher + assistant!)
async function saveStudentRecord(halaqaId, weekIso, studentId, rec) {
  const docId = `${halaqaId}__${weekIso}`;
  const existing = getSessionDoc(halaqaId, weekIso);
  const existingRec = existing?.records?.[studentId];
  const finalRec = ('hifz' in rec)
    ? rec
    : (existingRec?.hifz ? { ...rec, hifz: existingRec.hifz } : rec);
  const nowIso = new Date().toISOString();
  const payload = {
    termId: state.termId,
    halaqaId,
    weekIso,
    status: existing?.status || 'draft',
    updatedAt: nowIso,
    updatedBy: state.member?.displayName || state.user?.email || '',
    updatedByEmail: state.emailKey,
    records: { [studentId]: finalRec }
  };
  if (existing?.submittedAt) payload.submittedAt = existing.submittedAt;
  try {
    await setDoc(doc(db, 'sessions', docId), payload, { merge: true });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sessions/${docId}`);
    showToast('تعذر حفظ السجل — تحقق من الصلاحيات', true);
    return false;
  }
}

async function handleScoringListClick(e) {
  const openBtn = e.target.closest('[data-open-sheet]');
  if (openBtn) { openStudentSheet(openBtn.dataset.openSheet); return; }
  const zeroBtn = e.target.closest('[data-quick-zero]');
  if (zeroBtn) {
    const sid = zeroBtn.dataset.quickZero;
    const rec = { ...emptyRecord(), present: true, done: true };
    await saveStudentRecord(ui.activeHalaqaId, ui.activeDate, sid, rec);
    showToast('تم تحضير الطالب (0 كروت) ✓');
  }
}
els.unscoredList.addEventListener('click', handleScoringListClick);
els.scoredList.addEventListener('click', handleScoringListClick);

// Search toggle
els.searchToggleBtn.addEventListener('click', () => {
  ui.searchOpen = !ui.searchOpen;
  els.searchDrawer.classList.toggle('hidden', !ui.searchOpen);
  els.searchToggleBtn.setAttribute('aria-expanded', String(ui.searchOpen));
  if (ui.searchOpen) els.searchInput.focus();
  else { ui.searchQuery = ''; els.searchInput.value = ''; renderTeacherScoring(); }
});
els.searchInput.addEventListener('input', (e) => { ui.searchQuery = e.target.value; renderTeacherScoring(); });
els.searchClearBtn.addEventListener('click', () => {
  ui.searchQuery = ''; els.searchInput.value = ''; ui.searchOpen = false;
  els.searchDrawer.classList.add('hidden');
  renderTeacherScoring();
});

// Date Picker Dialog (shared by Scoring and optional Hifz tracker)
function getPastWeeksList() {
  const set = new Set();
  for (let i = 0; i < 8; i++) set.add(toLocalISO(addDays(dateCtx.latestValidSatDate, -i * 7)));
  getSessionsForHalaqa(ui.activeHalaqaId).forEach(s => {
    if (s.weekIso <= dateCtx.latestValidSaturdayISO) set.add(s.weekIso);
  });
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

function openDatePicker(target = 'scoring') {
  ui.datePickerTarget = target;
  const dlg = $('datePickerDialog');
  const isHifz = target === 'hifz';
  const currentIso = isHifz ? ui.hifzDate : ui.activeDate;
  $('datePickerSubtitle').textContent = isHifz
    ? 'اختر أسبوع السبت لتسجيل أو تعديل الحفظ'
    : (dateCtx.isTodaySaturday
        ? 'اليوم هو السبت — اختر الأسبوع المطلوب'
        : `يفتح سبت ${shortDM(dateCtx.nextUpcomingSatISO)} تلقائياً صباح السبت`);
  const hStudents = getStudentsForHalaqa(ui.activeHalaqaId, false);
  $('datePickerList').innerHTML = getPastWeeksList().map(iso => {
    const sess = getSessionDoc(ui.activeHalaqaId, iso);
    if (isHifz) {
      const hifzCount = hStudents.filter(s => getValidHifz(sess?.records?.[s.id])).length;
      const chip = hifzCount > 0
        ? `<span class="week-status-chip is-sent tabular">${hifzCount} سجل</span>`
        : '<span class="week-status-chip">فارغ</span>';
      return `
        <button type="button" class="week-log-btn ${iso === currentIso ? 'is-selected' : ''}" data-pick-date="${iso}">
          <span class="week-log-info">
            <span class="week-log-date tabular">${formatSaturdayLabel(iso, dateCtx)}</span>
            <span class="week-log-sub tabular">سُجّل حفظ ${hifzCount} / ${hStudents.length}</span>
          </span>
          ${chip}
        </button>`;
    }
    const ws = computeWeekStats(hStudents, sess, false);
    const chip = sess?.status === 'submitted'
      ? `<span class="week-status-chip is-sent">${UI_SVG.check} أُرسلت</span>`
      : (ws.doneCount > 0 ? '<span class="week-status-chip is-draft">لم تُرسل</span>' : '<span class="week-status-chip">فارغ</span>');
    return `
      <button type="button" class="week-log-btn ${iso === currentIso ? 'is-selected' : ''}" data-pick-date="${iso}">
        <span class="week-log-info">
          <span class="week-log-date tabular">${formatSaturdayLabel(iso, dateCtx)}</span>
          <span class="week-log-sub tabular">تم ${ws.doneCount} / ${hStudents.length} · متوسط ${ws.avgCore.toFixed(1)}</span>
        </span>
        ${chip}
      </button>`;
  }).join('');
  $('olderDateDetails').open = false;
  $('olderDateInput').max = dateCtx.latestValidSaturdayISO;
  $('olderDateError').textContent = '';
  dlg.showModal();
}

function applyPickedDate(iso) {
  if (ui.datePickerTarget === 'hifz') {
    ui.hifzDate = iso;
    $('datePickerDialog').close();
    renderHalaqaHifz();
  } else {
    ui.activeDate = iso;
    $('datePickerDialog').close();
    renderTeacherScoring();
  }
}

els.openDatePickerBtn.addEventListener('click', () => openDatePicker('scoring'));
$('datePickerCloseBtn').addEventListener('click', () => $('datePickerDialog').close());
$('datePickerList').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-pick-date]');
  if (!btn) return;
  applyPickedDate(btn.dataset.pickDate);
});
$('openOlderDateBtn').addEventListener('click', () => {
  const val = $('olderDateInput').value;
  if (!val || val > dateCtx.latestValidSaturdayISO) {
    $('olderDateError').textContent = `اختر تاريخاً لا يتجاوز سبت ${shortDM(dateCtx.latestValidSaturdayISO)}.`;
    return;
  }
  applyPickedDate(val);
});

// ==================== FOCUS CARD SHEET ====================
function openStudentSheet(sid) {
  const student = state.students.find(s => s.id === sid);
  if (!student) return;
  const sess = getSessionDoc(student.halaqaId, ui.activeDate);
  const existing = sess?.records?.[sid];
  ui.sheetStudentId = sid;
  ui.sheetDraft = existing ? JSON.parse(JSON.stringify({ ...emptyRecord(), ...existing })) : emptyRecord();
  ui.sheetUndo = [];
  ui.sheetSwapDraft = { from: 'الذهبي', to: 'الصلاة', mult: 1 };
  $('extrasDetails').open = false;
  $('swapDetails').open = false;
  $('dalilHintMsg').classList.add('hidden');
  $('swapErrorText').textContent = '';
  renderStudentSheet();
  const dlg = $('studentSheet');
  if (!dlg.open) dlg.showModal();
}

function renderStudentSheet() {
  const student = state.students.find(s => s.id === ui.sheetStudentId);
  if (!student || !ui.sheetDraft) return;
  const rec = ui.sheetDraft;
  const st = getStudentState(student);
  const total = getCoreTotal(rec);

  $('studentSheetTitle').textContent = student.name;
  const subParts = [st.shieldName ? `${UI_SVG.shield}<span>${escapeHtml(st.shieldName)}</span>` : '<span>بدون درع</span>'];
  if (st.isEligibleForNextShield && st.nextShield) subParts.push(`<span>مؤهّل لدرع ${escapeHtml(st.nextShield.name)}</span>`);
  else if (st.nextShield) subParts.push(`<span>المطلوب: ${st.missingUnits} لـ ${escapeHtml(st.nextShield.name)}</span>`);
  $('studentSheetShield').innerHTML = `<span class="sheet-shield-meta">${subParts.join('<span aria-hidden="true">·</span>')}</span>`;

  const eligBanner = $('sheetEligibleBanner');
  if (st.isEligibleForNextShield && st.nextShield) {
    eligBanner.textContent = `مؤهّل لدرع ${st.nextShield.name} — لا يتغيّر الدرع إلا عند تأكيد الإداري أو الأستاذ`;
    eligBanner.classList.remove('hidden');
  } else {
    eligBanner.classList.add('hidden');
  }

  $('sheetTotalPill').textContent = `${total} كرت`;
  const attBtn = $('sheetAttendanceBtn');
  attBtn.innerHTML = rec.present
    ? `${UI_SVG.check}<span>حاضر</span>`
    : '<span>غائب — المس للتحضير</span>';
  attBtn.classList.toggle('is-present', !!rec.present);
  $('sheetUndoBtn').classList.toggle('hidden', ui.sheetUndo.length === 0);

  $('sheetCoreCards').innerHTML = CORE_CARDS.map(card => {
    const val = Number(rec[card.key]) || 0;
    let controls = '';
    if (val > card.cap) {
      controls = `
        <button type="button" class="over-zero-btn" data-card-set="${card.key}" data-card-val="0">0</button>
        <button type="button" class="over-step-btn" data-card-step="${card.key}" data-step="-1">−</button>
        <span class="over-stepper-val tabular">${val}</span>
        <button type="button" class="over-step-btn" data-card-step="${card.key}" data-step="1">+</button>`;
    } else {
      let btns = '';
      for (let i = 0; i <= card.cap; i++) {
        const cls = i === val ? (i === 0 ? 'tap-num-btn is-selected-zero' : 'tap-num-btn is-selected') : 'tap-num-btn';
        btns += `<button type="button" class="${cls} tabular" data-card-set="${card.key}" data-card-val="${i}">${i}</button>`;
      }
      controls = `<div class="seg-grid ${card.cap === 3 ? 'cols-4' : 'cols-3'}">${btns}</div>
        <button type="button" class="tap-plus-btn" data-card-step="${card.key}" data-step="1">+</button>`;
    }
    return `<div class="card-row ${val > 0 ? 'is-active' : ''}" style="--card-accent:${card.accent};--card-fill:${card.hex}">
      <div class="card-row-label"><span class="card-icon-badge" aria-hidden="true">${CARD_SVG[card.key] || ''}</span><span>${card.label}</span></div>
      <div class="card-controls-wrap">${controls}</div>
    </div>`;
  }).join('');

  renderSheetExtras();
  const ordered = getOrderedStudentsForHalaqa(ui.activeHalaqaId);
  const sess = getSessionDoc(ui.activeHalaqaId, ui.activeDate);
  const remCount = ordered.filter(s => s.id !== student.id && !sess?.records?.[s.id]?.done).length;
  $('sheetNextBtn').innerHTML = remCount > 0
    ? `<span>التالي (<span class="tabular">${remCount}</span>)</span>${UI_SVG.arrowLeft}`
    : '<span>إنهاء</span>';
}

function renderSheetExtras() {
  const rec = ui.sheetDraft;
  const gVal = Number(rec.gold) || 0;
  $('extraValGold').textContent = gVal > 0 ? String(gVal) : '—';
  $('goldDecBtn').disabled = gVal === 0;

  const dVal = Number(rec.dalil) || 0;
  $('dalilUndoBtn').classList.toggle('hidden', dVal === 0);
  $('extraValDalil').textContent = String(dVal);
  $('extraValDalil').classList.toggle('hidden', dVal === 0);

  const rVal = Number(rec.red) || 0;
  $('extraValRed').textContent = String(rVal);
  $('redManualHint').classList.toggle('hidden', rVal === 0);

  const exCount = getExtrasCount(rec);
  $('extrasSummaryBadge').textContent = String(exCount);
  $('extrasSummaryBadge').classList.toggle('hidden', exCount === 0);
  $('extrasSummaryBadge').classList.toggle('is-red', rVal > 0 && exCount === rVal);

  const swList = rec.swaps || [];
  $('swapSummaryBadge').textContent = String(swList.length);
  $('swapSummaryBadge').classList.toggle('hidden', swList.length === 0);

  const sd = ui.sheetSwapDraft;
  const fromTypes = ['الذهبي', 'الصلاة', 'القرآن', 'المعرفة', 'التفوق', 'الفروسية'];
  const toTypes = ['الصلاة', 'القرآن', 'المعرفة', 'التفوق', 'الفروسية', 'الذهبي'];
  $('swapFromPills').innerHTML = fromTypes.map(t => `<button type="button" class="swap-pill ${sd.from === t ? 'is-from-active' : ''}" data-sf="${t}">${t}</button>`).join('');
  $('swapToPills').innerHTML = toTypes.map(t => `<button type="button" class="swap-pill ${sd.to === t ? 'is-to-active' : ''}" data-st="${t}">${t}</button>`).join('');
  const isGold = sd.from === 'الذهبي';
  $('swapRuleBanner').textContent = isGold ? 'كل 1 ذهبي ⟵ 1 من أي كرت' : 'قاعدة التبديل: كل 3 كروت ⟵ 1 كرت';
  $('swapMultGrid').innerHTML = [1, 2, 3].map(m => `<button type="button" class="swap-mult-btn tabular ${sd.mult === m ? 'is-active' : ''}" data-sm="${m}">${isGold ? m : m * 3} ⟵ ${m}</button>`).join('');
  $('swapsRecordedList').innerHTML = swList.map((sw, i) => `<div class="swap-item"><span class="tabular">${sw.give} ${escapeHtml(sw.from)} ⟵ ${sw.take} ${escapeHtml(sw.to)}</span><button type="button" class="btn-del-swap" data-del-sw="${i}">✕</button></div>`).join('');
}

function mutateDraft(fn, full = true) {
  ui.sheetUndo.push(JSON.parse(JSON.stringify(ui.sheetDraft)));
  if (ui.sheetUndo.length > 15) ui.sheetUndo.shift();
  fn(ui.sheetDraft);
  if (full) renderStudentSheet();
  else renderSheetExtras();
}

function findNextUnscored(currentId) {
  const ordered = getOrderedStudentsForHalaqa(ui.activeHalaqaId);
  const sess = getSessionDoc(ui.activeHalaqaId, ui.activeDate);
  const start = ordered.findIndex(s => s.id === currentId);
  for (let i = 1; i < ordered.length; i++) {
    const cand = ordered[(start + i) % ordered.length];
    if (!sess?.records?.[cand.id]?.done) return cand;
  }
  return null;
}

async function commitSheetDraft() {
  if (!ui.sheetStudentId || !ui.sheetDraft) return;
  const student = state.students.find(s => s.id === ui.sheetStudentId);
  if (!student) return;
  const rec = { ...ui.sheetDraft, done: hasActivity(ui.sheetDraft) };
  delete rec.hifz;
  await saveStudentRecord(student.halaqaId, ui.activeDate, student.id, rec);
}

$('sheetCoreCards').addEventListener('click', (e) => {
  const sBtn = e.target.closest('[data-card-set]');
  if (sBtn) {
    const k = sBtn.dataset.cardSet;
    const v = Number(sBtn.dataset.cardVal);
    mutateDraft(r => { r[k] = v; if (v > 0) r.present = true; });
    return;
  }
  const stBtn = e.target.closest('[data-card-step]');
  if (stBtn) {
    const k = stBtn.dataset.cardStep;
    const stp = Number(stBtn.dataset.step);
    mutateDraft(r => { r[k] = Math.max(0, (r[k] || 0) + stp); if (r[k] > 0) r.present = true; });
  }
});

$('sheetAttendanceBtn').addEventListener('click', () => {
  mutateDraft(r => {
    if (r.present) {
      r.present = false; r.done = false;
      CORE_KEYS.forEach(k => { r[k] = 0; });
      r.gold = 0; r.dalil = 0; r.red = 0;
    } else r.present = true;
  });
});

$('sheetUndoBtn').addEventListener('click', () => {
  if (ui.sheetUndo.length === 0) return;
  ui.sheetDraft = ui.sheetUndo.pop();
  $('dalilHintMsg').classList.add('hidden');
  renderStudentSheet();
});

$('extrasDetails').addEventListener('click', (e) => {
  const dl = e.target.closest('[data-dalil-op]');
  if (dl) {
    mutateDraft(r => {
      if (dl.dataset.dalilOp === 'inc') {
        r.dalil = (r.dalil || 0) + 1; r.present = true;
        $('dalilHintMsg').textContent = 'تم تسجيل دليل الخير (يُحتسب 7 ذهبي في الدروع وفارس الشهر) ✓';
        $('dalilHintMsg').classList.remove('hidden');
      } else {
        r.dalil = Math.max(0, (r.dalil || 0) - 1);
        $('dalilHintMsg').classList.toggle('hidden', r.dalil === 0);
      }
    }, false);
    return;
  }
  const ex = e.target.closest('[data-extra-op]');
  if (ex) {
    const k = ex.dataset.extraKey;
    mutateDraft(r => {
      r[k] = Math.max(0, (r[k] || 0) + (ex.dataset.extraOp === 'inc' ? 1 : -1));
      if (r[k] > 0) r.present = true;
    }, false);
    return;
  }
  const sf = e.target.closest('[data-sf]');
  if (sf) { ui.sheetSwapDraft.from = sf.dataset.sf; renderSheetExtras(); return; }
  const st = e.target.closest('[data-st]');
  if (st) { ui.sheetSwapDraft.to = st.dataset.st; renderSheetExtras(); return; }
  const sm = e.target.closest('[data-sm]');
  if (sm) { ui.sheetSwapDraft.mult = Number(sm.dataset.sm); renderSheetExtras(); return; }
  const ds = e.target.closest('[data-del-sw]');
  if (ds) { mutateDraft(r => { r.swaps.splice(Number(ds.dataset.delSw), 1); }, false); }
});

$('addSwapBtn').addEventListener('click', () => {
  const sd = ui.sheetSwapDraft;
  if (sd.from === sd.to) { $('swapErrorText').textContent = 'اختر نوعين مختلفين.'; return; }
  $('swapErrorText').textContent = '';
  const give = sd.from === 'الذهبي' ? sd.mult : sd.mult * 3;
  mutateDraft(r => {
    if (!Array.isArray(r.swaps)) r.swaps = [];
    r.swaps.push({ id: String(Date.now()), from: sd.from, to: sd.to, mult: sd.mult, give, take: sd.mult });
    r.present = true;
  }, false);
});

$('sheetCloseBtn').addEventListener('click', () => $('studentSheet').close());
$('sheetDoneBtn').addEventListener('click', async () => {
  await commitSheetDraft();
  $('studentSheet').close();
});
$('sheetNextBtn').addEventListener('click', async () => {
  const curId = ui.sheetStudentId;
  await commitSheetDraft();
  const next = findNextUnscored(curId);
  if (next) openStudentSheet(next.id);
  else { $('studentSheet').close(); showToast('تم المرور على جميع الطلاب ✓'); }
});

// ==================== SUBMIT SESSION DIALOG ====================
function openSubmitDialog() {
  const hStudents = getOrderedStudentsForHalaqa(ui.activeHalaqaId);
  const sess = getSessionDoc(ui.activeHalaqaId, ui.activeDate);
  const ws = computeWeekStats(hStudents, sess, false);
  const isSub = sess?.status === 'submitted';

  $('submitDialogTitle').textContent = isSub ? 'ملخص الكروت المُرسَلة' : 'مراجعة وإرسال الكروت للإدارة';
  $('submitDateLabel').textContent = formatArabicDate(ui.activeDate);
  $('confirmSubmitBtn').classList.toggle('hidden', isSub);

  $('reviewStatsGrid').innerHTML = `
    <div class="kpi-box is-emerald"><div class="kpi-label">الحاضرون</div><div class="kpi-value tabular">${ws.presentCount}</div></div>
    <div class="kpi-box ${ws.absentStudents.length ? 'is-amber' : ''}"><div class="kpi-label">الغائبون</div><div class="kpi-value tabular">${ws.absentStudents.length}</div></div>
    <div class="kpi-box"><div class="kpi-label">إجمالي الكروت</div><div class="kpi-value tabular">${ws.coreSum}</div></div>
    <div class="kpi-box ${ws.redSum ? 'is-red' : ''}"><div class="kpi-label">تنبيهات حمراء</div><div class="kpi-value tabular">${ws.redSum}</div></div>`;

  const ex = [];
  if (ws.dalilSum > 0) ex.push(`دليل الخير: ${ws.dalilSum}`);
  if (ws.goldSum > 0) ex.push(`ذهبي: ${ws.goldSum}`);
  $('reviewExtrasLine').textContent = ex.join(' • ');
  $('reviewExtrasLine').classList.toggle('hidden', ex.length === 0);

  $('absentListHeading').textContent = `الطلاب الغائبون (${ws.absentStudents.length})`;
  $('absentListContainer').innerHTML = ws.absentStudents.length === 0
    ? `<div class="empty-state all-done"><span class="empty-done-inner">${UI_SVG.checkCircle}<span>جميع الطلاب حاضرون</span></span></div>`
    : ws.absentStudents.map(s => `<div class="ledger-row"><span class="roster-name">${escapeHtml(s.name)}</span><button type="button" class="btn-zero-present" data-rescue="${s.id}">حاضر (0)</button></div>`).join('');

  $('submitDialog').showModal();
}
els.openSubmitBtn.addEventListener('click', openSubmitDialog);
els.openSummaryChipBtn.addEventListener('click', openSubmitDialog);
$('submitCloseBtn').addEventListener('click', () => $('submitDialog').close());
$('absentListContainer').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-rescue]');
  if (!b) return;
  await saveStudentRecord(ui.activeHalaqaId, ui.activeDate, b.dataset.rescue, { ...emptyRecord(), present: true, done: true });
  openSubmitDialog();
});
$('confirmSubmitBtn').addEventListener('click', async () => {
  const docId = `${ui.activeHalaqaId}__${ui.activeDate}`;
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'sessions', docId), {
      termId: state.termId,
      halaqaId: ui.activeHalaqaId,
      weekIso: ui.activeDate,
      status: 'submitted',
      submittedAt: nowIso,
      updatedAt: nowIso,
      updatedBy: state.member?.displayName || state.user?.email || '',
      updatedByEmail: state.emailKey
    }, { merge: true });
    $('submitDialog').close();
    showToast('تم إرسال الكروت للإدارة ✓');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sessions/${docId}`);
    showToast('تعذر الإرسال', true);
  }
});
$('copySummaryBtn').addEventListener('click', () => {
  const h = getHalaqaById(ui.activeHalaqaId);
  const hStudents = getOrderedStudentsForHalaqa(ui.activeHalaqaId);
  const sess = getSessionDoc(ui.activeHalaqaId, ui.activeDate);
  const ws = computeWeekStats(hStudents, sess, false);
  const lines = [`📋 ملخص الإدارة — حلقة ${h?.name || ''}`, `📅 ${formatArabicDate(ui.activeDate)}`, `الحضور: ${ws.presentCount}/${hStudents.length} | المتوسط: ${ws.avgCore.toFixed(1)} | الكروت: ${ws.coreSum}`];
  if (ws.absentStudents.length > 0) lines.push(`الغائبون: ${ws.absentStudents.map(s => s.name).join('، ')}`);
  copyText(lines.join('\n'), $('submitDialog'), (ok) => showToast(ok ? 'تم نسخ ملخص الإدارة ✓' : 'تعذر النسخ', !ok));
});

// ==================== HALAQA SETTINGS HUB & SUB-SCREENS ====================
function renderHalaqaView() {
  const sec = ui.halaqaSection;
  els.halaqaHubSection.classList.toggle('hidden', sec !== 'hub');
  els.halaqaStatsSection.classList.toggle('hidden', sec !== 'stats');
  els.halaqaRosterSection.classList.toggle('hidden', sec !== 'roster');
  els.halaqaShieldsSection.classList.toggle('hidden', sec !== 'shields');
  els.halaqaWeeksSection.classList.toggle('hidden', sec !== 'weeks');
  els.halaqaHifzSection.classList.toggle('hidden', sec !== 'hifz');

  if (sec === 'hub') renderHalaqaHub();
  else if (sec === 'stats') renderHalaqaStats();
  else if (sec === 'roster') renderHalaqaRoster();
  else if (sec === 'shields') renderHalaqaShields();
  else if (sec === 'weeks') renderHalaqaWeeks();
  else if (sec === 'hifz') renderHalaqaHifz();
}

function renderHalaqaHub() {
  const hid = ui.activeHalaqaId;
  const hStudentsAll = getStudentsForHalaqa(hid, true);
  const hStudents = hStudentsAll.filter(s => !s.archived);
  const hSessions = getSessionsForHalaqa(hid);
  const hist = computeHalaqaHistory(hStudentsAll, hSessions, dateCtx);
  const elig = hStudents.filter(s => getStudentState(s).isEligibleForNextShield).length;

  els.hubSnapshot.innerHTML = `<span class="snap-item tabular">${UI_SVG.users}<span>${hStudents.length} طالباً</span></span><span class="snap-sep" aria-hidden="true">·</span><span class="snap-item tabular">${UI_SVG.barChart}<span>المتوسط: ${hist.overallAvg.toFixed(1)}</span></span><span class="snap-sep" aria-hidden="true">·</span><span class="snap-item tabular ${elig > 0 ? 'is-amber' : 'is-emerald'}">${elig > 0 ? `${UI_SVG.shield}<span>${elig} مؤهّل لدرع</span>` : `${UI_SVG.checkCircle}<span>لا دروع معلّقة</span>`}</span>`;
  els.hubRosterSub.textContent = `${hStudents.length} طالباً · ترتيب، تعديل وإضافة`;
  els.hubWeeksSub.textContent = `${hSessions.length} أسبوع مسجّل`;
  els.hubShieldsBadge.textContent = String(elig);
  els.hubShieldsBadge.classList.toggle('hidden', elig === 0);
  els.hubShieldsTile.classList.toggle('is-alert', elig > 0);
  els.hubShieldsSub.textContent = elig > 0 ? `${elig} بانتظار تأكيد التسليم` : 'متابعة تقدم الدروع';

  if (els.hubHifzToggle) els.hubHifzToggle.checked = !!ui.hifzEnabled;
  if (els.hubHifzTile) {
    els.hubHifzTile.classList.toggle('hidden', !ui.hifzEnabled);
    if (ui.hifzEnabled) {
      const hSess = getSessionDoc(hid, ui.hifzDate);
      const logged = hStudents.filter(s => getValidHifz(hSess?.records?.[s.id])).length;
      els.hubHifzBadge.textContent = `${logged} / ${hStudents.length}`;
      els.hubHifzSub.textContent = `${formatSaturdayLabel(ui.hifzDate, dateCtx)} · تسجيل يدوي`;
    }
  }

  // Role switchers strictly inside Settings!
  const accessible = getAccessibleHalaqas();
  const showRoleCard = state.member?.isAdmin || state.member?.isManager || accessible.length > 1;
  els.hubRoleCard.classList.toggle('hidden', !showRoleCard);
  els.hubHalaqaPickerWrap.classList.toggle('hidden', accessible.length <= 1);
  if (accessible.length > 1) {
    els.hubHalaqaSelect.innerHTML = accessible.map(h => `<option value="${h.id}" ${h.id === hid ? 'selected' : ''}>حلقة ${escapeHtml(h.name)}</option>`).join('');
  }
  const roleBtns = [];
  if (state.member?.isAdmin) roleBtns.push(`<button type="button" class="btn-role-admin" data-go-mode="admin">${UI_SVG.swap}<span>وضع الإداري</span></button>`);
  if (state.member?.isManager) roleBtns.push(`<button type="button" class="btn-role-manager" data-go-mode="manager">${UI_SVG.crown}<span>لوحة المدير</span></button>`);
  els.hubRoleButtons.innerHTML = roleBtns.join('');
}

els.hubHifzToggle.addEventListener('change', (e) => {
  ui.hifzEnabled = !!e.target.checked;
  saveHifzEnabled(ui.hifzEnabled);
  renderHalaqaHub();
  showToast(ui.hifzEnabled ? 'تم تفعيل «متابعة الحفظ» على هذا الجهاز ✓' : 'تم إخفاء «متابعة الحفظ»');
});

els.hubHalaqaSelect.addEventListener('change', (e) => {
  ui.activeHalaqaId = e.target.value;
  renderHalaqaHub();
});
els.hubRoleButtons.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go-mode]');
  if (b) setMode(b.dataset.goMode);
});
els.halaqaHubSection.addEventListener('click', (e) => {
  const tile = e.target.closest('[data-hub-nav]');
  if (tile) setMode('halaqa', tile.dataset.hubNav);
});

function renderHalaqaStats() {
  const hid = ui.activeHalaqaId;
  const hStudentsAll = getStudentsForHalaqa(hid, true);
  const hStudents = hStudentsAll.filter(s => !s.archived);
  const hist = computeHalaqaHistory(hStudentsAll, getSessionsForHalaqa(hid), dateCtx);
  const avg = hist.overallAvg;

  let stText = 'بانتظار البيانات', stCls = 'avg-status-pill is-ideal', verdict = 'سجّل أول جلسة ليبدأ قياس المتوسط (4.5 – 5.8).';
  if (hist.totalAttendances > 0) {
    if (avg < 4.5) { stText = 'تحت الحد'; stCls = 'avg-status-pill is-low'; verdict = `المتوسط التراكمي (${avg.toFixed(1)}) أقل من الحد المطلوب (4.5).`; }
    else if (avg > 5.8) { stText = 'فوق الحد'; stCls = 'avg-status-pill is-high'; verdict = `المتوسط التراكمي (${avg.toFixed(1)}) أعلى من الحد المطلوب (5.8).`; }
    else { stText = 'ضمن الحد المثالي'; stCls = 'avg-status-pill is-ideal'; verdict = `ممتاز! المتوسط التراكمي (${avg.toFixed(1)}) ضمن النطاق المثالي (4.5 – 5.8).`; }
  }
  els.avgStatusPill.textContent = stText;
  els.avgStatusPill.className = stCls;
  els.avgKpiGrid.innerHTML = `
    <div class="kpi-box is-emerald"><div class="kpi-label">المتوسط التراكمي العام</div><div class="kpi-value tabular">${avg.toFixed(1)}</div><div class="panel-meta tabular">${hist.totalAttendances} حضور</div></div>
    <div class="kpi-box"><div class="kpi-label">متوسط ${formatMonthLabel(dateCtx.currentMonthKey)}</div><div class="kpi-value tabular">${hist.currentMonth.attendances ? hist.currentMonth.avgCore.toFixed(1) : '—'}</div><div class="panel-meta tabular">${hist.currentMonth.attendances} حضور</div></div>`;
  const markerPct = Math.max(2, Math.min(98, (avg / 10) * 100));
  els.avgGaugeWrap.innerHTML = `<div class="avg-gauge-track"><div class="avg-zone is-low"></div><div class="avg-zone is-ideal"></div><div class="avg-zone is-high"></div>${hist.totalAttendances ? `<div class="avg-gauge-marker" style="left:${markerPct.toFixed(1)}%"></div>` : ''}</div><div class="avg-gauge-labels tabular" dir="ltr"><span>0</span><span>4.5</span><span>5.8</span><span>10</span></div><p class="panel-meta" style="text-align:center;color:var(--ink);font-weight:700;margin-top:4px">${verdict}</p>`;

  const series = hist.weeklySeries;
  if (series.length === 0) {
    els.weeklyAvgChartWrap.innerHTML = '<div class="empty-state" style="border:0;background:transparent">لا توجد جلسات بعد</div>';
  } else {
    const W = 340, H = 156, padL = 30, padR = 12, padT = 24, padB = 26;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const maxV = Math.max(9, Math.ceil(Math.max(...series.map(d => d.avg), avg, 6) + 1));
    const yOf = v => padT + plotH - (v / maxV) * plotH;
    const stepW = plotW / series.length, barW = Math.min(34, Math.max(18, stepW * 0.56));
    const bars = series.map((d, i) => {
      const bh = Math.max(4, (d.avg / maxV) * plotH), x = padL + i * stepW + (stepW - barW) / 2, y = padT + plotH - bh;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="6" fill="#065F46" opacity="${d.iso === ui.activeDate ? '1' : '0.78'}" /><text x="${(x + barW / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="#111D18">${d.avg.toFixed(1)}</text><text x="${(x + barW / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="12" fill="#52635C">${d.label}</text>`;
    }).join('');
    els.weeklyAvgChartWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block"><rect x="${padL}" y="${yOf(5.8).toFixed(1)}" width="${plotW}" height="${Math.max(2, yOf(4.5) - yOf(5.8)).toFixed(1)}" fill="#065F46" fill-opacity="0.12" /><line x1="${padL}" y1="${yOf(avg).toFixed(1)}" x2="${W - padR}" y2="${yOf(avg).toFixed(1)}" stroke="#A16207" stroke-width="1.5" stroke-dasharray="4 3" /><text x="${padL - 4}" y="${(yOf(avg) + 4).toFixed(1)}" text-anchor="end" font-size="12" font-weight="700" fill="#A16207">${avg.toFixed(1)}</text>${bars}</svg>`;
  }

  // 6-shield distribution
  const buckets = new Map([[0, []], [1, []], [2, []], [3, []], [4, []], [5, []], [6, []]]);
  hStudents.forEach(s => buckets.get(getStudentState(s).shieldIndex).push(s.name));
  const total = hStudents.length;
  els.shieldDistList.innerHTML = [{ idx: 0, name: 'بدون درع', color: '#52635C' }, ...SHIELD_DEFS].map(lv => {
    const names = (buckets.get(lv.idx) || []).sort((a, b) => a.localeCompare(b, 'ar'));
    const cnt = names.length, pct = total ? Math.round((cnt / total) * 100) : 0;
    return `<details class="shield-dist-item"><summary><div class="rank-row-top"><span class="rank-name">${lv.idx ? `${lv.idx}. ` : ''}${lv.name}</span><span class="rank-val tabular" style="color:${lv.color}">${cnt} (${pct}%)</span></div><div class="bar-track"><div class="bar-fill" style="width:${cnt ? Math.max(6, pct) : 0}%;--bar-color:${lv.color}"></div></div></summary><div class="shield-dist-names">${cnt ? escapeHtml(names.join('، ')) : 'لا يوجد طلاب حالياً.'}</div></details>`;
  }).join('');

  // Overall top & فارس الشهر
  const overallTop = computeDenseTiedGroups(hStudents.map(s => ({ name: s.name, score: getStudentState(s).rankTotal })), 1)[0];
  els.overallTopBox.innerHTML = overallTop
    ? `<div class="champion-box-label">الأعلى في المجمل الكلي ${overallTop.isTied ? '(مكرر)' : ''}</div><div class="champion-names is-icon-title"><span class="champ-icon is-emerald">${UI_SVG.award}</span><span>${escapeHtml(overallTop.names.join('، '))}</span></div><div class="champion-meta tabular">${overallTop.score} كرت تراكمي</div>`
    : `<div class="champion-box-label">الأعلى في المجمل الكلي</div><div class="champion-names">—</div>`;

  const cmTop = hist.currentMonth.top5[0];
  els.currentMonthChampBox.innerHTML = cmTop
    ? `<div class="champion-box-label">فارس شهر ${formatMonthLabel(dateCtx.currentMonthKey, true)} ${cmTop.isTied ? '(مكرر)' : ''}</div><div class="champion-names is-icon-title"><span class="champ-icon is-gold">${UI_SVG.crown}</span><span>${escapeHtml(cmTop.names.join('، '))}</span></div><div class="champion-meta tabular">${cmTop.score} كرت (شاملاً دليل الخير ×7)</div>`
    : `<div class="champion-box-label">فارس شهر ${formatMonthLabel(dateCtx.currentMonthKey, true)}</div><div class="champion-names">لم تُسجّل جلسات بعد</div>`;

  els.pastMonthsWrap.classList.toggle('hidden', hist.pastMonthKeys.length === 0);
  els.pastMonthsList.innerHTML = hist.pastMonthKeys.map(ym => {
    const f = hist.monthlyResults[ym]?.top5?.[0];
    return `<div class="past-month-row"><span>${formatMonthLabel(ym, true)}</span><span class="tabular">${f ? escapeHtml(`${f.names.join('، ')} (${f.score})`) : '—'}</span></div>`;
  }).join('');

  renderLeaderboard(hist);
}

function renderLeaderboard(hist) {
  els.rankModeAllBtn.setAttribute('aria-pressed', String(ui.rankMode === 'all'));
  els.rankModeMonthBtn.setAttribute('aria-pressed', String(ui.rankMode === 'month'));
  els.rankModeWeekBtn.setAttribute('aria-pressed', String(ui.rankMode === 'week'));
  els.rankModeAvgBtn.setAttribute('aria-pressed', String(ui.rankMode === 'avg'));

  const hStudents = getStudentsForHalaqa(ui.activeHalaqaId, false);
  const sess = getSessionDoc(ui.activeHalaqaId, ui.activeDate);
  const notes = {
    all: 'الترتيب التراكمي الكلي (الدروع + الرصيد الحالي).',
    month: `سباق فارس شهر ${formatMonthLabel(dateCtx.currentMonthKey)} (شاملاً دليل الخير ×7).`,
    week: `نتائج ${formatSaturdayLabel(ui.activeDate, dateCtx)} (الكروت الأساسية).`,
    avg: 'متوسط الطالب في الجلسات التي حضرها فقط (الأساسية + الذهبي العادي).'
  };
  els.leaderboardNote.textContent = notes[ui.rankMode] || '';

  const rows = hStudents.map(s => {
    const st = getStudentState(s);
    const ag = hist.studentAvgAgg[s.id] || { attended: 0, totalWithGold: 0 };
    const pAvg = ag.attended ? ag.totalWithGold / ag.attended : 0;
    let val = st.rankTotal, label = `${val} كرت`;
    if (ui.rankMode === 'month') { val = hist.currentMonth.scoreItems.find(x => x.id === s.id)?.score || 0; label = `${val} كرت`; }
    else if (ui.rankMode === 'week') { const rec = sess?.records?.[s.id]; val = rec?.present ? getCoreTotal(rec) : 0; label = `${val} كرت`; }
    else if (ui.rankMode === 'avg') { val = pAvg; label = ag.attended ? `${pAvg.toFixed(1)} / جلسة` : '—'; }
    return { name: s.name, shield: st.shieldName, val, label, pAvg, attended: ag.attended };
  }).sort((a, b) => b.val - a.val || a.name.localeCompare(b.name, 'ar'));

  const maxV = Math.max(1, rows[0]?.val || 1);
  els.leaderboardList.innerHTML = rows.map((r, i) => `
    <div class="rank-row">
      <div class="rank-row-top">
        <div class="rank-name-wrap">${i < 3 && r.val > 0 ? `<span class="rank-medal is-${i + 1} tabular">${i + 1}</span>` : `<span class="rank-pos tabular">${i + 1}</span>`}<span class="rank-name">${escapeHtml(r.name)}${r.shield ? ` <span class="shield-tag">${UI_SVG.shield}<span>${escapeHtml(r.shield)}</span></span>` : ''}</span></div>
        <span class="rank-val tabular">${r.label}</span>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${r.val > 0 ? Math.max(6, Math.round((r.val / maxV) * 100)) : 0}%"></div></div>
      <span class="panel-meta tabular">${r.attended ? `متوسطه في جلساته: ${r.pAvg.toFixed(1)} (${r.attended} حضور)` : 'لم يُسجّل له حضور بعد'}</span>
    </div>`).join('');
}

[els.rankModeAllBtn, els.rankModeMonthBtn, els.rankModeWeekBtn, els.rankModeAvgBtn].forEach((b, i) => {
  b.addEventListener('click', () => {
    ui.rankMode = ['all', 'month', 'week', 'avg'][i];
    renderHalaqaStats();
  });
});

function renderHalaqaRoster() {
  const hid = ui.activeHalaqaId;
  const h = getHalaqaById(hid);
  const active = getOrderedStudentsForHalaqa(hid);
  const archived = getStudentsForHalaqa(hid, true).filter(s => s.archived);

  els.rosterSortAlphaBtn.setAttribute('aria-pressed', String(h?.sortMode !== 'custom'));
  els.rosterSortCustomBtn.setAttribute('aria-pressed', String(h?.sortMode === 'custom'));
  els.halaqaStudentsMeta.textContent = `${active.length} طالباً · ${h?.teacherName || ''} — المس أي طالب للتعديل`;

  const q = normalizeArabic(ui.rosterFilter);
  const filtered = active.filter(s => !q || normalizeArabic(s.name).includes(q));
  const showArrows = h?.sortMode === 'custom' && !q;

  els.halaqaRosterList.innerHTML = filtered.length === 0
    ? '<div class="empty-state">لا يوجد طالب مطابق</div>'
    : filtered.map((s, idx) => {
        const st = getStudentState(s);
        const req = st.nextShield ? `المطلوب: ${st.missingUnits}` : 'المطلوب: مكتمل';
        return `<div class="roster-row-wrap">
          ${showArrows ? `<div class="reorder-btns"><button type="button" class="btn-move-order" data-mv-dir="up" data-mv-id="${s.id}" ${idx === 0 ? 'disabled' : ''}>▲</button><button type="button" class="btn-move-order" data-mv-dir="down" data-mv-id="${s.id}" ${idx === filtered.length - 1 ? 'disabled' : ''}>▼</button></div>` : ''}
          <button type="button" class="roster-btn" data-edit-sid="${s.id}">
            <span class="roster-info">
              <span class="roster-name-line"><span class="roster-name">${escapeHtml(s.name)}</span><span class="shield-tag">${st.shieldName ? `${UI_SVG.shield}<span>${escapeHtml(st.shieldName)}</span>` : 'بدون درع'}</span></span>
              <span class="roster-balance-line"><span class="tabular">معه: ${st.pocketCore}</span><span class="tabular" style="color:var(--primary)">· ${req}</span>${st.isEligibleForNextShield ? '<span class="extra-mini is-eligible">مؤهّل لدرع</span>' : ''}${st.pool.gold > 0 ? `<span class="extra-mini is-gold tabular">ذهبي ${st.pool.gold}</span>` : ''}</span>
            </span>
            <span class="edit-chip">تعديل</span>
          </button>
        </div>`;
      }).join('');

  els.archivedStudentsDetails.classList.toggle('hidden', archived.length === 0);
  els.archivedCountBadge.textContent = String(archived.length);
  els.archivedStudentsList.innerHTML = archived.map(s => `<div class="ledger-row"><span class="roster-name">${escapeHtml(s.name)}</span><button type="button" class="btn-zero-present" data-restore-sid="${s.id}">استعادة</button></div>`).join('');
}

els.rosterSortAlphaBtn.addEventListener('click', async () => {
  try {
    await setDoc(doc(db, 'halaqas', ui.activeHalaqaId), { sortMode: 'alpha' }, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `halaqas/${ui.activeHalaqaId}`);
    showToast('تعذر حفظ التعديل', true);
  }
});
els.rosterSortCustomBtn.addEventListener('click', async () => {
  const orderedIds = getOrderedStudentsForHalaqa(ui.activeHalaqaId).map(s => s.id);
  try {
    await setDoc(doc(db, 'halaqas', ui.activeHalaqaId), { sortMode: 'custom', studentOrder: orderedIds }, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `halaqas/${ui.activeHalaqaId}`);
    showToast('تعذر حفظ التعديل', true);
  }
});
els.halaqaStudentFilter.addEventListener('input', (e) => { ui.rosterFilter = e.target.value; renderHalaqaRoster(); });
els.halaqaRosterList.addEventListener('click', async (e) => {
  const mv = e.target.closest('[data-mv-dir]');
  if (mv) {
    const ids = getOrderedStudentsForHalaqa(ui.activeHalaqaId).map(s => s.id);
    const pos = ids.indexOf(mv.dataset.mvId);
    const swapPos = mv.dataset.mvDir === 'up' ? pos - 1 : pos + 1;
    if (pos < 0 || swapPos < 0 || swapPos >= ids.length) return;
    [ids[pos], ids[swapPos]] = [ids[swapPos], ids[pos]];
    try {
      await setDoc(doc(db, 'halaqas', ui.activeHalaqaId), { sortMode: 'custom', studentOrder: ids }, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `halaqas/${ui.activeHalaqaId}`);
      showToast('تعذر حفظ التعديل', true);
    }
    return;
  }
  const ed = e.target.closest('[data-edit-sid]');
  if (ed) openEditStudentDialog(ed.dataset.editSid);
});
els.archivedStudentsList.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-restore-sid]');
  if (!b) return;
  try {
    await setDoc(doc(db, 'students', b.dataset.restoreSid), { archived: false, updatedAt: new Date().toISOString() }, { merge: true });
    showToast('تمت استعادة الطالب للقائمة ✓');
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${b.dataset.restoreSid}`);
    showToast('تعذر حفظ التعديل', true);
  }
});

function renderHalaqaShields() {
  const items = getStudentsForHalaqa(ui.activeHalaqaId, false).map(s => ({ s, st: getStudentState(s) }));
  const eligible = items.filter(x => x.st.isEligibleForNextShield && x.st.nextShield);

  els.eligibleShieldsCard.classList.toggle('hidden', eligible.length === 0);
  els.eligibleShieldsList.innerHTML = eligible.map(({ s, st }) => `
    <div class="ledger-row" style="background:var(--surface);flex-direction:column;align-items:stretch;gap:6px">
      <div class="rank-row-top"><span class="roster-name">${escapeHtml(s.name)}</span><span class="extra-mini is-eligible">مؤهّل لـ ${escapeHtml(st.nextShield.name)}</span></div>
      <button type="button" class="btn-primary-flex" style="min-height:40px;font-size:13px" data-redeem-sid="${s.id}">✓ تم التبديل واستلام الدرع</button>
    </div>`).join('');

  items.sort((a, b) => (b.st.isEligibleForNextShield - a.st.isEligibleForNextShield) || (b.st.progressPct - a.st.progressPct));
  els.shieldProgressList.innerHTML = items.map(({ s, st }) => `
    <div class="shield-prog-item">
      <div class="rank-row-top">
        <span class="rank-name">${escapeHtml(s.name)} <span class="shield-tag">${st.shieldName ? `${UI_SVG.shield}<span>${escapeHtml(st.shieldName)}</span>` : 'بدون درع'}</span></span>
        <span class="rank-val tabular" style="font-size:12px">${!st.nextShield ? `<span class="is-icon-title is-gold-ink">${UI_SVG.crown}<span>القمة</span></span>` : (st.isEligibleForNextShield ? 'مؤهّل الآن' : `المطلوب: ${st.missingUnits} لـ ${st.nextShield.name}`)}</span>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${st.nextShield ? st.progressPct : 100}%;--bar-color:${st.isEligibleForNextShield ? 'var(--c-gold)' : 'var(--primary)'}"></div></div>
      ${st.canUpgradeViaManualSwap ? `<p class="panel-meta is-amber-note">يمكن الترقية لـ ${escapeHtml(st.nextShield.name)} بمقايضة 3 ⟵ 1 يدوياً</p>` : ''}
    </div>`).join('');
}
els.eligibleShieldsList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-redeem-sid]');
  if (b) openRedeemDialog(b.dataset.redeemSid);
});

function renderHalaqaWeeks() {
  const hStudents = getStudentsForHalaqa(ui.activeHalaqaId, false);
  els.pastWeeksList.innerHTML = getPastWeeksList().map(iso => {
    const sess = getSessionDoc(ui.activeHalaqaId, iso);
    const ws = computeWeekStats(hStudents, sess, false);
    const chip = sess?.status === 'submitted' ? `<span class="week-status-chip is-sent">${UI_SVG.check} أُرسلت</span>` : (ws.doneCount ? '<span class="week-status-chip is-draft">لم تُرسل</span>' : '<span class="week-status-chip">فارغ</span>');
    return `<button type="button" class="week-log-btn" data-open-week="${iso}"><span class="week-log-info"><span class="week-log-date tabular">${formatSaturdayLabel(iso, dateCtx)}</span><span class="week-log-sub tabular">تم ${ws.doneCount} / ${hStudents.length} · متوسط ${ws.avgCore.toFixed(1)}</span></span>${chip}</button>`;
  }).join('');
}
els.pastWeeksList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-open-week]');
  if (!b) return;
  ui.activeDate = b.dataset.openWeek;
  setMode('teacher');
});

// ==================== OPTIONAL MANUAL HIFZ TRACKER (Device Opt-in, Isolated from Cards) ====================
function getValidHifz(rec) {
  const h = rec?.hifz;
  if (!h || typeof h.text !== 'string') return null;
  const text = h.text.trim();
  if (!text) return null;
  return {
    text,
    grade: h.grade === 'repeat' ? 'repeat' : 'good',
    updatedAt: h.updatedAt || ''
  };
}

function getStudentHifzHistory(halaqaId, studentId) {
  const out = [];
  getSessionsForHalaqa(halaqaId).forEach(sess => {
    const hifz = getValidHifz(sess?.records?.[studentId]);
    if (hifz) out.push({ weekIso: sess.weekIso, hifz });
  });
  return out.sort((a, b) => b.weekIso.localeCompare(a.weekIso));
}

function getPrevHifzBefore(halaqaId, studentId, weekIso) {
  const hist = getStudentHifzHistory(halaqaId, studentId);
  return hist.find(item => item.weekIso < weekIso) || null;
}

async function saveStudentHifz(halaqaId, weekIso, studentId, hifzVal) {
  const existing = getSessionDoc(halaqaId, weekIso);
  const existingRec = existing?.records?.[studentId];
  const nextRec = {
    ...emptyRecord(),
    ...(existingRec || {}),
    hifz: hifzVal
  };
  return saveStudentRecord(halaqaId, weekIso, studentId, nextRec);
}

function renderHalaqaHifz() {
  const hid = ui.activeHalaqaId;
  if (els.hifzDateLabel) els.hifzDateLabel.textContent = formatSaturdayLabel(ui.hifzDate, dateCtx);
  els.hifzFilterAllBtn.setAttribute('aria-pressed', String(ui.hifzFilter === 'all'));
  els.hifzFilterPendingBtn.setAttribute('aria-pressed', String(ui.hifzFilter === 'pending'));
  els.hifzFilterRepeatBtn.setAttribute('aria-pressed', String(ui.hifzFilter === 'repeat'));

  if (!hid) {
    els.hifzProgressPill.textContent = 'سُجّل 0 / 0';
    els.hifzStudentsList.innerHTML = '<div class="empty-state">لا توجد حلقة معيّنة لك بعد.</div>';
    return;
  }

  const ordered = getOrderedStudentsForHalaqa(hid);
  const sess = getSessionDoc(hid, ui.hifzDate);
  let loggedCount = 0;
  ordered.forEach(s => { if (getValidHifz(sess?.records?.[s.id])) loggedCount++; });
  els.hifzProgressPill.textContent = `سُجّل ${loggedCount} / ${ordered.length}`;

  const q = normalizeArabic(ui.hifzSearch);
  const rows = ordered.map(s => {
    const curHifz = getValidHifz(sess?.records?.[s.id]);
    const prevHifz = getPrevHifzBefore(hid, s.id, ui.hifzDate);
    return { s, curHifz, prevHifz };
  }).filter(({ s, curHifz, prevHifz }) => {
    if (q && !normalizeArabic(s.name).includes(q)) return false;
    if (ui.hifzFilter === 'pending') return !curHifz;
    if (ui.hifzFilter === 'repeat') {
      return curHifz ? curHifz.grade === 'repeat' : prevHifz?.hifz?.grade === 'repeat';
    }
    return true;
  });

  if (rows.length === 0) {
    const emptyMsg = q
      ? 'لا يوجد طالب مطابق للبحث'
      : (ui.hifzFilter === 'pending'
          ? 'تم تسجيل حفظ جميع طلاب الحلقة لهذا الأسبوع'
          : (ui.hifzFilter === 'repeat' ? 'لا يوجد طلاب عليهم إعادة' : 'لا يوجد طلاب في هذه الحلقة بعد'));
    els.hifzStudentsList.innerHTML = `<div class="empty-state ${!q && ui.hifzFilter === 'pending' && ordered.length > 0 ? 'all-done' : ''}">${emptyMsg}</div>`;
    return;
  }

  els.hifzStudentsList.innerHTML = rows.map(({ s, curHifz, prevHifz }) => {
    let badgeHtml = '';
    if (curHifz) {
      badgeHtml = curHifz.grade === 'repeat'
        ? `<span class="hifz-badge is-repeat">${UI_SVG.rotateCcw}<span>إعادة</span></span>`
        : `<span class="hifz-badge is-good">${UI_SVG.check}<span>جيد</span></span>`;
    } else if (prevHifz?.hifz?.grade === 'repeat') {
      badgeHtml = `<span class="hifz-badge is-repeat">${UI_SVG.rotateCcw}<span>إعادة سابقة</span></span>`;
    } else {
      badgeHtml = '<span class="hifz-badge is-pending">تسجيل</span>';
    }

    const cardCls = curHifz
      ? (curHifz.grade === 'repeat' ? 'hifz-card is-repeat-card' : 'hifz-card is-logged')
      : 'hifz-card';

    const curLine = curHifz
      ? `<div class="hifz-cur-text">${escapeHtml(curHifz.text)}</div>`
      : '';
    const prevLine = prevHifz
      ? `<div class="hifz-prev-line">آخر حفظ (${formatSaturdayLabel(prevHifz.weekIso, dateCtx)}): ${escapeHtml(prevHifz.hifz.text)}${prevHifz.hifz.grade === 'repeat' ? ' · إعادة' : ''}</div>`
      : '';
    const emptyLine = !curHifz && !prevHifz
      ? '<div class="hifz-empty-line">لا يوجد حفظ مسجّل بعد — المس للتسجيل</div>'
      : '';

    return `<button type="button" class="${cardCls}" data-open-hifz="${s.id}">
      <div class="hifz-card-top">
        <span class="student-name">${escapeHtml(s.name)}</span>
        ${badgeHtml}
      </div>
      ${curLine}
      ${prevLine}
      ${emptyLine}
    </button>`;
  }).join('');
}

function updateHifzGradeUI() {
  $('hifzGradeGoodBtn').setAttribute('aria-pressed', String(ui.hifzDraftGrade === 'good'));
  $('hifzGradeRepeatBtn').setAttribute('aria-pressed', String(ui.hifzDraftGrade === 'repeat'));
}

function findNextUnloggedHifz(currentId) {
  const ordered = getOrderedStudentsForHalaqa(ui.activeHalaqaId);
  const sess = getSessionDoc(ui.activeHalaqaId, ui.hifzDate);
  const start = ordered.findIndex(s => s.id === currentId);
  for (let i = 1; i < ordered.length; i++) {
    const cand = ordered[(start + i) % ordered.length];
    if (!getValidHifz(sess?.records?.[cand.id])) return cand;
  }
  return null;
}

function openHifzDialog(sid) {
  const student = state.students.find(s => s.id === sid);
  if (!student) return;
  const hid = student.halaqaId;
  const sess = getSessionDoc(hid, ui.hifzDate);
  const curHifz = getValidHifz(sess?.records?.[sid]);
  const prevHifz = getPrevHifzBefore(hid, sid, ui.hifzDate);
  const hist = getStudentHifzHistory(hid, sid);

  ui.hifzStudentId = sid;
  ui.hifzDraftGrade = curHifz?.grade || 'good';

  $('hifzDialogTitle').textContent = student.name;
  $('hifzDialogSub').textContent = formatArabicDate(ui.hifzDate);
  $('hifzErrorText').textContent = '';

  const prevBox = $('hifzPrevBox');
  if (prevHifz) {
    prevBox.innerHTML = `<div class="hifz-prev-box-lbl">آخر حفظ سابق · ${formatSaturdayLabel(prevHifz.weekIso, dateCtx)}${prevHifz.hifz.grade === 'repeat' ? ' (إعادة)' : ''}</div><div class="hifz-prev-box-text">${escapeHtml(prevHifz.hifz.text)}</div>`;
    prevBox.classList.remove('hidden');
  } else {
    prevBox.classList.add('hidden');
  }

  $('hifzTextInput').value = curHifz?.text || '';
  updateHifzGradeUI();
  $('hifzClearBtn').classList.toggle('hidden', !curHifz);

  const histDetails = $('hifzHistoryDetails');
  const histList = $('hifzHistoryList');
  $('hifzHistoryCount').textContent = String(hist.length);
  histDetails.open = false;
  histDetails.classList.toggle('hidden', hist.length === 0);
  histList.innerHTML = hist.map(item => `
    <button type="button" class="hifz-history-row ${item.weekIso === ui.hifzDate ? 'is-current' : ''}" data-hifz-jump-week="${item.weekIso}">
      <div class="hifz-card-top">
        <span class="week-log-date tabular">${formatSaturdayLabel(item.weekIso, dateCtx)}</span>
        <span class="hifz-badge ${item.hifz.grade === 'repeat' ? 'is-repeat' : 'is-good'}">${item.hifz.grade === 'repeat' ? 'إعادة' : 'جيد'}</span>
      </div>
      <div class="hifz-history-text">${escapeHtml(item.hifz.text)}</div>
    </button>`).join('');

  const ordered = getOrderedStudentsForHalaqa(ui.activeHalaqaId);
  const remCount = ordered.filter(s => s.id !== sid && !getValidHifz(sess?.records?.[s.id])).length;
  $('hifzSaveNextBtn').innerHTML = remCount > 0
    ? `<span>التالي (<span class="tabular">${remCount}</span>)</span>${UI_SVG.arrowLeft}`
    : '<span>إنهاء</span>';

  const dlg = $('hifzDialog');
  if (!dlg.open) dlg.showModal();
  setTimeout(() => { try { $('hifzTextInput').focus(); } catch {} }, 60);
}

els.hifzDatePickerBtn.addEventListener('click', () => openDatePicker('hifz'));
els.hifzSearchInput.addEventListener('input', (e) => {
  ui.hifzSearch = e.target.value;
  renderHalaqaHifz();
});
[els.hifzFilterAllBtn, els.hifzFilterPendingBtn, els.hifzFilterRepeatBtn].forEach(btn => {
  btn.addEventListener('click', () => {
    ui.hifzFilter = btn.dataset.hifzFilter || 'all';
    renderHalaqaHifz();
  });
});
els.hifzStudentsList.addEventListener('click', (e) => {
  const card = e.target.closest('[data-open-hifz]');
  if (card) openHifzDialog(card.dataset.openHifz);
});
$('hifzDialogCloseBtn').addEventListener('click', () => $('hifzDialog').close());
$('hifzGradeGoodBtn').addEventListener('click', () => { ui.hifzDraftGrade = 'good'; updateHifzGradeUI(); });
$('hifzGradeRepeatBtn').addEventListener('click', () => { ui.hifzDraftGrade = 'repeat'; updateHifzGradeUI(); });
$('hifzTextInput').addEventListener('input', () => { $('hifzErrorText').textContent = ''; });

$('hifzSaveBtn').addEventListener('click', async () => {
  const sid = ui.hifzStudentId;
  const student = state.students.find(s => s.id === sid);
  if (!student) return;
  const text = $('hifzTextInput').value.trim();
  if (!text) {
    $('hifzErrorText').textContent = 'اكتب مقدار الحفظ أولاً.';
    $('hifzTextInput').focus();
    return;
  }
  const ok = await saveStudentHifz(student.halaqaId, ui.hifzDate, sid, {
    text,
    grade: ui.hifzDraftGrade === 'repeat' ? 'repeat' : 'good',
    updatedAt: new Date().toISOString()
  });
  if (ok) {
    $('hifzDialog').close();
    showToast('تم حفظ سجل الحفظ ✓');
  }
});

$('hifzSaveNextBtn').addEventListener('click', async () => {
  const sid = ui.hifzStudentId;
  const student = state.students.find(s => s.id === sid);
  if (!student) return;
  const text = $('hifzTextInput').value.trim();
  if (text) {
    await saveStudentHifz(student.halaqaId, ui.hifzDate, sid, {
      text,
      grade: ui.hifzDraftGrade === 'repeat' ? 'repeat' : 'good',
      updatedAt: new Date().toISOString()
    });
  }
  const next = findNextUnloggedHifz(sid);
  if (next) openHifzDialog(next.id);
  else {
    $('hifzDialog').close();
    showToast('تم المرور على جميع الطلاب ✓');
  }
});

$('hifzClearBtn').addEventListener('click', async () => {
  const sid = ui.hifzStudentId;
  const student = state.students.find(s => s.id === sid);
  if (!student) return;
  const ok = await saveStudentHifz(student.halaqaId, ui.hifzDate, sid, null);
  if (ok) {
    $('hifzDialog').close();
    showToast('تم مسح سجل الحفظ لهذا الأسبوع');
  }
});

$('hifzHistoryList').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-hifz-jump-week]');
  if (!btn || !ui.hifzStudentId) return;
  ui.hifzDate = btn.dataset.hifzJumpWeek;
  renderHalaqaHifz();
  openHifzDialog(ui.hifzStudentId);
});

// ==================== SHIELD HANDOVER LEDGER (Non-Blocking!) ====================
function openRedeemDialog(sid) {
  const student = state.students.find(s => s.id === sid);
  if (!student) return;
  const st = getStudentState(student);
  if (!st.nextShield) { showToast('الطالب حاصل على أعلى درع بالفعل'); return; }
  ui.redeemStudentId = sid;
  ui.redeemUseGold = st.goldDeficitCover || 0;
  renderRedeemDialog();
  $('redeemDialog').showModal();
}

function renderRedeemDialog() {
  const student = state.students.find(s => s.id === ui.redeemStudentId);
  if (!student) return;
  const st = getStudentState(student);
  const next = st.nextShield;
  const h = getHalaqaById(student.halaqaId);
  $('redeemDialogSub').textContent = `${student.name} — حلقة ${h?.name || ''} ⟵ ${next.name}`;

  const missingDirect = !st.isEligibleForNextShield && !st.canUpgradeViaManualSwap;
  const syncWarn = missingDirect
    ? `<div class="upgrade-banner">تنبيه: الرصيد المسجّل حالياً قد ينقصه بعض الكروت لأن الأستاذ لم يزامن كروت اليوم بعد — يمكنك إتمام التسليم الآن وسيُسوّى الرصيد تلقائياً عند مزامنة الأستاذ!</div>`
    : '';

  $('redeemDialogBody').innerHTML = `
    ${syncWarn}
    <p class="panel-meta">الكروت المطلوبة لدرع <strong>${escapeHtml(next.name)}</strong> (ستُخصم من الطالب وتعود لمخزون المسجد تلقائياً):</p>
    <div class="req-boxes-5 ${next.goldReq > 0 ? 'is-6' : ''}">
      ${CORE_CARDS.map(c => {
        const have = st.pool[c.key] || 0;
        const need = next.req[c.key] || 0;
        return `<div class="req-box ${have >= need ? 'is-met' : 'is-missing'}"><span>${c.icon}</span><span class="tabular">${have}/${need}</span></div>`;
      }).join('')}
      ${next.goldReq > 0 ? `<div class="req-box ${st.pool.gold >= next.goldReq ? 'is-met' : 'is-missing'}"><span>🌟</span><span class="tabular">${st.pool.gold}/${next.goldReq}</span></div>` : ''}
    </div>
    <p class="panel-meta tabular" style="text-align:center">رصيد الطالب من الذهبي حالياً: <strong>${st.pool.gold}</strong></p>
    <div class="extra-row">
      <div class="extra-row-info">
        <div class="extra-row-title">🌟 كرت ذهبي استُخدم للتعويض</div>
        <div class="extra-row-hint">اختياري — لإرجاع كل نوع كرت لمكانه الصحيح في المخزون</div>
      </div>
      <div class="extra-stepper">
        <button type="button" class="stepper-btn" id="rdmGoldDec">−</button>
        <span class="stepper-val tabular">${ui.redeemUseGold}</span>
        <button type="button" class="stepper-btn is-plus-gold" id="rdmGoldInc">+</button>
      </div>
    </div>
  `;
  $('rdmGoldDec').onclick = () => { ui.redeemUseGold = Math.max(0, ui.redeemUseGold - 1); renderRedeemDialog(); };
  $('rdmGoldInc').onclick = () => { ui.redeemUseGold = Math.min(10, ui.redeemUseGold + 1); renderRedeemDialog(); };
}

$('redeemCloseBtn').addEventListener('click', () => $('redeemDialog').close());
$('redeemCancelBtn').addEventListener('click', () => $('redeemDialog').close());
$('redeemConfirmBtn').addEventListener('click', async () => {
  const student = state.students.find(s => s.id === ui.redeemStudentId);
  if (!student) return;
  const st = getStudentState(student);
  const next = st.nextShield;
  if (!next || st.redeemedShieldIndices.has(next.idx)) {
    $('redeemDialog').close();
    showToast('تم تسليم هذا الدرع مسبقاً');
    return;
  }

  // Exact deducted cards returned to Mosque Warehouse
  const deducted = emptyPool();
  let goldLeft = ui.redeemUseGold;
  CORE_KEYS.forEach(k => {
    const need = next.req[k] || 0;
    const have = st.pool[k] || 0;
    if (goldLeft > 0 && have < need) {
      const cover = Math.min(goldLeft, need - have);
      deducted[k] = need - cover;
      goldLeft -= cover;
    } else {
      deducted[k] = need;
    }
  });
  deducted.gold = (next.goldReq || 0) + ui.redeemUseGold;

  const entryId = `ldg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'ledger', entryId), {
      id: entryId,
      termId: state.termId,
      halaqaId: student.halaqaId,
      studentId: student.id,
      studentName: student.name,
      type: 'shield_redeem',
      shieldIndex: next.idx,
      shieldName: next.name,
      deducted,
      added: emptyPool(),
      reversed: false,
      createdAt: new Date().toISOString(),
      createdBy: state.member?.displayName || state.user?.email || '',
      createdByEmail: state.emailKey
    });
    $('redeemDialog').close();
    showToast(`✓ تم تسليم درع «${next.name}» لـ ${student.name} وإعادة الكروت للمخزون`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `ledger/${entryId}`);
    showToast('تعذر حفظ العملية', true);
  }
});

// ==================== ADMIN TABLE MODE (وضع الإداري) ====================
function updateNavBadges() {
  const active = state.students.filter(s => !s.archived);
  const eligCount = active.filter(s => getStudentState(s).isEligibleForNextShield).length;
  if (els.adminEligNavBadge) {
    els.adminEligNavBadge.textContent = String(eligCount);
    els.adminEligNavBadge.classList.toggle('hidden', eligCount === 0);
  }
  const stock = computeWarehouseStock(state.warehouse, state.sessions, state.ledger);
  const lowCount = stock.lowCards.length + stock.lowShields.length;
  [els.adminInvNavBadge, els.mgrInvNavBadge].forEach(el => {
    if (!el) return;
    el.textContent = String(lowCount);
    el.classList.toggle('hidden', lowCount === 0);
  });
}

function renderAdminView() {
  updateNavBadges();
  els.adminTabEligibleBtn.setAttribute('aria-pressed', String(ui.adminTab === 'eligible'));
  els.adminTabSwapBtn.setAttribute('aria-pressed', String(ui.adminTab === 'swap'));
  els.adminTabInvBtn.setAttribute('aria-pressed', String(ui.adminTab === 'inv'));
  els.adminEligiblePanel.classList.toggle('hidden', ui.adminTab !== 'eligible');
  els.adminSwapPanel.classList.toggle('hidden', ui.adminTab !== 'swap');
  els.adminInvPanel.classList.toggle('hidden', ui.adminTab !== 'inv');

  if (ui.adminTab === 'eligible') renderAdminEligible();
  else if (ui.adminTab === 'swap') renderAdminSwap(true);
  else renderWarehousePanel(els.adminInvContainer);
}

[els.adminTabEligibleBtn, els.adminTabSwapBtn, els.adminTabInvBtn].forEach((b, i) => {
  b.addEventListener('click', () => { ui.adminTab = ['eligible', 'swap', 'inv'][i]; renderAdminView(); });
});

function renderAdminEligible() {
  const active = state.students.filter(s => !s.archived);
  const allEligible = active.map(s => ({ s, st: getStudentState(s) })).filter(x => x.st.isEligibleForNextShield && x.st.nextShield);

  const prep = {};
  const byHalaqa = new Map();
  allEligible.forEach(({ s, st }) => {
    prep[st.nextShield.name] = (prep[st.nextShield.name] || 0) + 1;
    byHalaqa.set(s.halaqaId, (byHalaqa.get(s.halaqaId) || 0) + 1);
  });

  if (ui.adminEligFilterHalaqa !== 'all' && !byHalaqa.has(ui.adminEligFilterHalaqa)) {
    ui.adminEligFilterHalaqa = 'all';
  }
  if (ui.adminEligFilterShield !== 'all' && !prep[ui.adminEligFilterShield]) {
    ui.adminEligFilterShield = 'all';
  }

  els.adminPrepSummary.textContent = allEligible.length
    ? `جهّز على طاولتك ${allEligible.length} درعاً جاهزاً للتسليم:`
    : 'لا يوجد طلاب مؤهّلون لدرع الآن.';
  els.adminPrepChips.innerHTML = Object.entries(prep).map(([nm, cnt]) => {
    const activeCls = ui.adminEligFilterShield === nm ? 'is-active' : '';
    return `<button type="button" class="prep-chip tabular ${activeCls}" data-filter-shield="${escapeHtml(nm)}">${cnt} ${escapeHtml(nm)}</button>`;
  }).join('');

  if (byHalaqa.size > 1) {
    const chips = [`<button type="button" class="filter-chip ${ui.adminEligFilterHalaqa === 'all' ? 'is-active' : ''}" data-filter-hq="all">الكل (${allEligible.length})</button>`];
    Array.from(byHalaqa.entries()).forEach(([hid, cnt]) => {
      const h = getHalaqaById(hid);
      chips.push(`<button type="button" class="filter-chip ${ui.adminEligFilterHalaqa === hid ? 'is-active' : ''}" data-filter-hq="${hid}">${escapeHtml(h?.name || '')} (${cnt})</button>`);
    });
    els.adminEligHalaqaFilter.innerHTML = chips.join('');
    els.adminEligHalaqaFilter.classList.remove('hidden');
  } else {
    els.adminEligHalaqaFilter.innerHTML = '';
    els.adminEligHalaqaFilter.classList.add('hidden');
  }

  const eligible = allEligible.filter(({ s, st }) => {
    if (ui.adminEligFilterHalaqa !== 'all' && s.halaqaId !== ui.adminEligFilterHalaqa) return false;
    if (ui.adminEligFilterShield !== 'all' && st.nextShield.name !== ui.adminEligFilterShield) return false;
    return true;
  });

  els.adminEligibleList.innerHTML = eligible.length === 0
    ? '<div class="empty-state">يمكنك استخدام «بحث وتبديل» للبحث عن أي طالب في المسجد وتبديل كروته أو تسليم درعه مباشرةً.</div>'
    : eligible.map(({ s, st }) => {
        const h = getHalaqaById(s.halaqaId);
        return `<div class="ledger-row" style="flex-direction:column;align-items:stretch;gap:8px">
          <div class="rank-row-top">
            <span class="roster-name">${escapeHtml(s.name)} <span class="shield-tag">· ${escapeHtml(h?.name || '')}</span></span>
            <span class="extra-mini is-eligible">⟵ ${escapeHtml(st.nextShield.name)}</span>
          </div>
          <button type="button" class="btn-indigo-full" style="min-height:42px;font-size:13px" data-adm-deliver="${s.id}">✓ تسليم الدرع وإعادة الكروت</button>
        </div>`;
      }).join('');

  const recent = [...state.ledger].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 10);
  els.adminRecentLedger.innerHTML = recent.length === 0
    ? '<div class="empty-state">لا توجد عمليات مسجّلة اليوم</div>'
    : recent.map(e => {
        const desc = escapeHtml(formatLedgerDetails(e));
        const rel = formatRelativeTimeAr(e.createdAt);
        const byMeta = [rel, e.createdBy].filter(Boolean).join(' · ');
        return `<div class="ledger-row ${e.reversed ? 'is-reversed' : ''}">
          <span class="roster-info">
            <span class="roster-name" style="font-size:14px">${escapeHtml(e.studentName || '')}</span>
            <span class="panel-meta" style="color:var(--ink);font-weight:700">${desc}</span>
            <span class="panel-meta">${escapeHtml(byMeta)}</span>
          </span>
          ${e.reversed ? '<span class="shield-tag">تم التراجع</span>' : `<button type="button" class="btn-undo-ledger" data-undo-ldg="${e.id}">↩ تراجع</button>`}
        </div>`;
      }).join('');
}

els.adminPrepChips.addEventListener('click', (e) => {
  const b = e.target.closest('[data-filter-shield]');
  if (!b) return;
  const val = b.dataset.filterShield;
  ui.adminEligFilterShield = ui.adminEligFilterShield === val ? 'all' : val;
  renderAdminEligible();
});
els.adminEligHalaqaFilter.addEventListener('click', (e) => {
  const b = e.target.closest('[data-filter-hq]');
  if (!b) return;
  ui.adminEligFilterHalaqa = b.dataset.filterHq;
  renderAdminEligible();
});
els.adminEligibleList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-adm-deliver]');
  if (b) openRedeemDialog(b.dataset.admDeliver);
});
els.adminRecentLedger.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-undo-ldg]');
  if (!b) return;
  try {
    await setDoc(doc(db, 'ledger', b.dataset.undoLdg), { reversed: true }, { merge: true });
    showToast('تم التراجع عن العملية وإرجاع الأرصدة والمخزون ↩');
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `ledger/${b.dataset.undoLdg}`);
  }
});

function renderAdminSelectedCard() {
  const sel = state.students.find(s => s.id === ui.adminSelectedStudentId);
  if (!sel) {
    els.adminSearchCard.classList.remove('hidden');
    els.adminPickAnotherBar.classList.add('hidden');
    els.adminSelectedStudentCard.classList.add('hidden');
    return;
  }

  // Hide search list while focusing on a student so the card sits right at the top
  els.adminSearchCard.classList.add('hidden');
  els.adminPickAnotherBar.classList.remove('hidden');

  const st = getStudentState(sel);
  const h = getHalaqaById(sel.halaqaId);
  const next = st.nextShield;

  // Prevent selecting the same card type in both rows
  if (ui.adminSwapFrom === ui.adminSwapTo) {
    ui.adminSwapTo = CORE_CARDS.find(c => c.key !== ui.adminSwapFrom)?.key || 'quran';
  }

  const isGold = ui.adminSwapFrom === 'gold';
  const giveAmt = isGold ? ui.adminSwapMult : ui.adminSwapMult * 3;
  const takeAmt = ui.adminSwapMult;
  const fromBal = Number(st.pool[ui.adminSwapFrom]) || 0;
  const toBal = Number(st.pool[ui.adminSwapTo]) || 0;
  const lowFromWarn = fromBal < giveAmt;

  els.adminSelectedStudentCard.classList.remove('hidden');
  els.adminSelectedStudentCard.innerHTML = `
    <div class="panel-title-row">
      <div>
        <h2 class="panel-title">${escapeHtml(sel.name)} — ${escapeHtml(h?.name || '')}</h2>
        <p class="panel-meta">${st.shieldName ? `🛡️ ${escapeHtml(st.shieldName)}` : 'بدون درع'}${next ? ` · المطلوب: ${st.missingUnits} لـ ${escapeHtml(next.name)}` : ' · 👑 القمة'} · <strong style="color:var(--c-gold)">🌟 الذهبي معه: ${st.pool.gold}</strong></p>
      </div>
      <button type="button" class="btn-zero-present" id="admEditSelBtn">تعديل / نقل</button>
    </div>

    ${next ? `
      <div class="req-boxes-5 ${next.goldReq > 0 ? 'is-6' : ''}">
        ${CORE_CARDS.map(c => {
          const have = st.pool[c.key] || 0, need = next.req[c.key] || 0;
          return `<div class="req-box ${have >= need ? 'is-met' : 'is-missing'}"><span>${c.icon}</span><span class="tabular">${have}/${need}</span></div>`;
        }).join('')}
        ${next.goldReq > 0 ? `<div class="req-box ${st.pool.gold >= next.goldReq ? 'is-met' : 'is-missing'}"><span>🌟</span><span class="tabular">${st.pool.gold}/${next.goldReq}</span></div>` : ''}
      </div>
      <button type="button" class="btn-indigo-full" id="admDeliverSelBtn">✓ تسليم درع ${escapeHtml(next.name)}</button>
    ` : ''}

    <div class="swap-section-box">
      <p class="swap-2row-label">الصف العلوي — أخذت من الطالب (نوع واحد فقط):</p>
      <div class="swap-grid-top">
        ${[...CORE_CARDS, { key: 'gold', label: 'الذهبي', icon: '🌟', hex: '#CA8A04' }].map(c => `
          <button type="button" class="swap-tile-btn ${ui.adminSwapFrom === c.key ? 'is-from-sel' : ''}" style="--tile-color:${c.hex}" data-a-from="${c.key}">
            <span>${c.icon} ${c.label}</span>
            <span class="swap-bal tabular">معه: ${st.pool[c.key] || 0}</span>
          </button>`).join('')}
      </div>

      <p class="swap-2row-label" style="margin-top:10px">الصف السفلي — أعطيت الطالب:</p>
      <div class="swap-grid-bot">
        ${CORE_CARDS.map(c => {
          const isDisabled = ui.adminSwapFrom === c.key;
          return `<button type="button" class="swap-tile-btn ${ui.adminSwapTo === c.key ? 'is-to-sel' : ''}" data-a-to="${c.key}" ${isDisabled ? 'disabled' : ''}>
            <span>${c.icon} ${c.label}</span>
            <span class="swap-bal tabular">معه: ${st.pool[c.key] || 0}</span>
          </button>`;
        }).join('')}
      </div>

      <div class="swap-mult-grid" style="margin-top:10px">
        ${[1, 2, 3].map(m => `<button type="button" class="swap-mult-btn tabular ${ui.adminSwapMult === m ? 'is-active' : ''}" data-a-mult="${m}">×${m} (${isGold ? m : m * 3} ⟵ ${m})</button>`).join('')}
      </div>
    </div>

    ${lowFromWarn ? `<div class="upgrade-banner" style="text-align:right">تنبيه غير مانع: الرصيد المسجّل للطالب من «${KEY_TO_LABEL[ui.adminSwapFrom]}» (${fromBal}) أقل من (${giveAmt}). إن كان الأستاذ لم يزامن كروت اليوم يمكنك المتابعة وسيُسوّى الرصيد لاحقاً.</div>` : ''}

    <div class="swap-calc-banner tabular">
      <div>أخذت ${giveAmt} ${KEY_TO_LABEL[ui.adminSwapFrom]} ⟵ أعطيت ${takeAmt} ${KEY_TO_LABEL[ui.adminSwapTo]}</div>
      <div class="swap-preview-after">بعد التبديل: ${KEY_TO_LABEL[ui.adminSwapFrom]} ${fromBal} ⟵ ${Math.max(0, fromBal - giveAmt)} · ${KEY_TO_LABEL[ui.adminSwapTo]} ${toBal} ⟵ ${toBal + takeAmt}</div>
    </div>
    <button type="button" class="btn-primary-flex" id="admConfirmSwapBtn" style="width:100%">✓ تنفيذ التبديل وتحديث المخزون</button>
  `;

  $('admEditSelBtn').onclick = () => openEditStudentDialog(sel.id);
  const delivBtn = $('admDeliverSelBtn');
  if (delivBtn) delivBtn.onclick = () => openRedeemDialog(sel.id);
  $('admConfirmSwapBtn').onclick = async () => {
    if (ui.adminSwapFrom === ui.adminSwapTo) { showToast('اختر نوعين مختلفين للتبديل', true); return; }
    const deducted = emptyPool();
    const added = emptyPool();
    deducted[ui.adminSwapFrom] = giveAmt;
    added[ui.adminSwapTo] = takeAmt;
    const entryId = `ldg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'ledger', entryId), {
        id: entryId,
        termId: state.termId,
        halaqaId: sel.halaqaId,
        studentId: sel.id,
        studentName: sel.name,
        type: 'card_swap',
        shieldIndex: 0,
        shieldName: '',
        deducted,
        added,
        reversed: false,
        createdAt: new Date().toISOString(),
        createdBy: state.member?.displayName || state.user?.email || '',
        createdByEmail: state.emailKey
      });
      showToast(`✓ تم تبديل ${giveAmt} ${KEY_TO_LABEL[ui.adminSwapFrom]} ⟵ ${takeAmt} ${KEY_TO_LABEL[ui.adminSwapTo]} وتحديث المخزون`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `ledger/${entryId}`);
      showToast('تعذر حفظ التبديل', true);
    }
  };
}

function renderAdminSwap(includeList = true) {
  if (includeList) {
    const q = normalizeArabic(ui.adminSearch);
    const allActive = state.students.filter(s => !s.archived).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    const results = q ? allActive.filter(s => normalizeArabic(s.name).includes(q)) : allActive.slice(0, 12);

    els.adminSearchResults.innerHTML = results.length === 0
      ? '<div class="empty-state">لا يوجد طالب مطابق</div>'
      : results.slice(0, 18).map(s => {
          const h = getHalaqaById(s.halaqaId);
          const st = getStudentState(s);
          return `<button type="button" class="roster-btn ${s.id === ui.adminSelectedStudentId ? 'is-selected' : ''}" data-adm-pick="${s.id}">
            <span class="roster-info">
              <span class="roster-name-line"><span class="roster-name">${escapeHtml(s.name)}</span><span class="shield-tag">· ${escapeHtml(h?.name || '')}</span></span>
              <span class="roster-balance-line"><span>${st.shieldName ? `🛡️ ${escapeHtml(st.shieldName)}` : 'بدون درع'}</span><span>· معه: ${st.pocketCore}</span>${st.pool.gold > 0 ? `<span class="extra-mini is-gold tabular">ذهبي ${st.pool.gold}</span>` : ''}${st.isEligibleForNextShield ? '<span class="extra-mini is-eligible">مؤهّل لدرع</span>' : ''}</span>
            </span>
            <span class="edit-chip" style="color:var(--admin-hdr)">اختيار</span>
          </button>`;
        }).join('');
  }
  renderAdminSelectedCard();
}

els.adminSearchInput.addEventListener('input', (e) => { ui.adminSearch = e.target.value; renderAdminSwap(true); });
els.adminSearchClearBtn.addEventListener('click', () => {
  ui.adminSearch = '';
  els.adminSearchInput.value = '';
  els.adminSearchInput.focus();
  renderAdminSwap(true);
});
els.adminPickAnotherBtn.addEventListener('click', () => {
  ui.adminSelectedStudentId = '';
  ui.adminSearch = '';
  els.adminSearchInput.value = '';
  renderAdminSwap(true);
  els.adminSearchInput.focus();
});
els.adminSearchResults.addEventListener('click', (e) => {
  const b = e.target.closest('[data-adm-pick]');
  if (b) {
    ui.adminSelectedStudentId = b.dataset.admPick;
    renderAdminSelectedCard();
    window.scrollTo({ top: 0 });
  }
});
els.adminSelectedStudentCard.addEventListener('click', (e) => {
  const f = e.target.closest('[data-a-from]');
  if (f) { ui.adminSwapFrom = f.dataset.aFrom; renderAdminSelectedCard(); return; }
  const t = e.target.closest('[data-a-to]');
  if (t && !t.disabled) { ui.adminSwapTo = t.dataset.aTo; renderAdminSelectedCard(); return; }
  const m = e.target.closest('[data-a-mult]');
  if (m) { ui.adminSwapMult = Number(m.dataset.aMult); renderAdminSelectedCard(); }
});
els.adminAddStudentBtn.addEventListener('click', () => openAddStudentDialog(true));

// ==================== SHARED WAREHOUSE PANEL (Admin & Manager) ====================
function renderWarehousePanel(container) {
  const stock = computeWarehouseStock(state.warehouse, state.sessions, state.ledger);
  const lowCount = stock.lowCards.length + stock.lowShields.length;
  updateNavBadges();

  const recentBatches = [...(state.warehouse?.batches || [])].slice(-5).reverse();
  const batchesHtml = recentBatches.map(b => {
    const parts = [];
    if (b.cards) Object.entries(b.cards).forEach(([k, v]) => { if (v > 0) parts.push(`+${v} ${KEY_TO_LABEL[k] || k}`); });
    if (b.shields) Object.entries(b.shields).forEach(([k, v]) => { if (v > 0) parts.push(`+${v} ${shieldNameByIndex(Number(k))}`); });
    const meta = [formatRelativeTimeAr(b.at), b.by].filter(Boolean).join(' · ');
    return `<div class="ledger-row"><span class="roster-info"><span class="roster-name" style="font-size:13px">${escapeHtml(parts.join('، ') || 'دفعة مخزون')}</span><span class="panel-meta">${escapeHtml(meta)}</span></span></div>`;
  }).join('');

  container.innerHTML = `
    ${lowCount > 0 ? `<section class="panel-card is-alert"><h2 class="panel-title" style="color:#9F1239">تنبيه نقص في المخزون (${lowCount})</h2><p class="panel-meta">الكروت المنخفضة: ${stock.lowCards.map(k => KEY_TO_LABEL[k]).join('، ') || 'لا يوجد'} · الدروع المنخفضة: ${stock.lowShields.map(i => shieldNameByIndex(i)).join('، ') || 'لا يوجد'}</p></section>` : ''}
    <button type="button" class="btn-outline-full" data-open-bulk-inv="1">جرد سريع للمخزون (تعديل الكل في صفحة واحدة)</button>
    <section class="panel-card">
      <h2 class="panel-title">مخزون الكروت المطبوعة</h2>
      <p class="panel-meta">يُخصم تلقائياً ما يوزّعه الأساتذة، وتعود الكروت تلقائياً عند تبديل الدروع أو المقايضة.</p>
      <div class="inv-grid">
        ${INVENTORY_CARDS.map(c => {
          const val = stock.cards[c.key] ?? 0;
          const isLow = stock.lowCards.includes(c.key);
          return `<div class="inv-tile ${isLow ? 'is-low' : ''}">
            <div class="inv-tile-head"><span>${c.icon} ${c.label}</span>${isLow ? '<span class="extra-mini is-red">قليل</span>' : ''}</div>
            <div class="inv-tile-num tabular">${val}</div>
            <div class="inv-tile-actions">
              <button type="button" class="btn-inv-mini" data-inv-op="batch" data-inv-kind="card" data-inv-key="${c.key}">+ دفعة</button>
              <button type="button" class="btn-inv-mini" data-inv-op="set" data-inv-kind="card" data-inv-key="${c.key}">ضبط الفعلي</button>
            </div>
          </div>`;
        }).join('')}
      </div>
    </section>
    <section class="panel-card">
      <h2 class="panel-title">مخزون الدروع الستة</h2>
      <div class="inv-grid">
        ${SHIELD_DEFS.map(sh => {
          const val = stock.shields[String(sh.idx)] ?? 0;
          const isLow = stock.lowShields.includes(sh.idx);
          return `<div class="inv-tile ${isLow ? 'is-low' : ''}">
            <div class="inv-tile-head"><span>🛡️ ${sh.name}</span>${isLow ? '<span class="extra-mini is-red">قليل</span>' : ''}</div>
            <div class="inv-tile-num tabular">${val}</div>
            <div class="inv-tile-actions">
              <button type="button" class="btn-inv-mini" data-inv-op="batch" data-inv-kind="shield" data-inv-key="${sh.idx}">+ دفعة</button>
              <button type="button" class="btn-inv-mini" data-inv-op="set" data-inv-kind="shield" data-inv-key="${sh.idx}">ضبط الفعلي</button>
            </div>
          </div>`;
        }).join('')}
      </div>
    </section>
    ${recentBatches.length > 0 ? `<details class="accordion-item"><summary><span>آخر 5 دفعات طباعة مضافة</span><span class="summary-badge tabular">${recentBatches.length}</span></summary><div class="details-body">${batchesHtml}</div></details>` : ''}
  `;
}

function openBulkInvDialog() {
  const stock = computeWarehouseStock(state.warehouse, state.sessions, state.ledger);
  $('bulkInvError').textContent = '';
  $('bulkInvList').innerHTML = `
    <div class="bulk-audit-card">
      <p class="form-label">الكروت المطبوعة (العدد الفعلي في الخزانة)</p>
      <div class="bulk-audit-grid">
        ${INVENTORY_CARDS.map(c => `<label class="bulk-num-field"><span>${c.icon} ${c.label}</span><input type="number" min="0" max="100000" inputmode="numeric" class="tabular" data-bi-kind="card" data-bi-key="${c.key}" data-bi-cur="${stock.cards[c.key] ?? 0}" value="${stock.cards[c.key] ?? 0}" /></label>`).join('')}
      </div>
    </div>
    <div class="bulk-audit-card">
      <p class="form-label">الدروع الستة (العدد الفعلي في الخزانة)</p>
      <div class="bulk-audit-grid">
        ${SHIELD_DEFS.map(sh => `<label class="bulk-num-field"><span>${sh.name}</span><input type="number" min="0" max="100000" inputmode="numeric" class="tabular" data-bi-kind="shield" data-bi-key="${sh.idx}" data-bi-cur="${stock.shields[String(sh.idx)] ?? 0}" value="${stock.shields[String(sh.idx)] ?? 0}" /></label>`).join('')}
      </div>
    </div>`;
  $('bulkInvDialog').showModal();
}

$('bulkInvCloseBtn').addEventListener('click', () => $('bulkInvDialog').close());
$('bulkInvSaveBtn').addEventListener('click', async () => {
  const inputs = Array.from($('bulkInvList').querySelectorAll('input[data-bi-kind]'));
  const emptyCards = { prayer: 0, quran: 0, knowledge: 0, excellence: 0, horsemanship: 0, gold: 0, dalil: 0, red: 0 };
  const emptyShields = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 };
  const wh = state.warehouse || {
    termId: state.termId,
    initialCards: { ...emptyCards },
    initialShields: { ...emptyShields },
    cardAdjustments: { ...emptyCards },
    shieldAdjustments: { ...emptyShields },
    batches: []
  };
  const nextCardAdj = { ...emptyCards, ...(wh.cardAdjustments || {}) };
  const nextShieldAdj = { ...emptyShields, ...(wh.shieldAdjustments || {}) };
  for (const inp of inputs) {
    const num = parseInt(inp.value, 10);
    const cur = parseInt(inp.dataset.biCur, 10) || 0;
    if (!Number.isFinite(num) || num < 0 || num > 100000) {
      $('bulkInvError').textContent = 'جميع الأعداد يجب أن تكون بين 0 و 100000.';
      return;
    }
    const delta = num - cur;
    if (delta === 0) continue;
    if (inp.dataset.biKind === 'card') {
      const val = (Number(nextCardAdj[inp.dataset.biKey]) || 0) + delta;
      if (val < -100000 || val > 100000) { $('bulkInvError').textContent = 'قيمة تسوية خارج الحد المسموح.'; return; }
      nextCardAdj[inp.dataset.biKey] = val;
    } else {
      const val = (Number(nextShieldAdj[inp.dataset.biKey]) || 0) + delta;
      if (val < -100000 || val > 100000) { $('bulkInvError').textContent = 'قيمة تسوية خارج الحد المسموح.'; return; }
      nextShieldAdj[inp.dataset.biKey] = val;
    }
  }
  const nowIso = new Date().toISOString();
  const updateFields = { cardAdjustments: nextCardAdj, shieldAdjustments: nextShieldAdj, updatedAt: nowIso, updatedBy: state.emailKey };
  try {
    await setDoc(doc(db, 'warehouse', state.termId), state.warehouse ? updateFields : { ...wh, ...updateFields }, { merge: true });
    $('bulkInvDialog').close();
    showToast('✓ تم حفظ الجرد الفعلي للمخزون');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `warehouse/${state.termId}`);
    showToast('تعذر حفظ جرد المخزون', true);
  }
});

function handleInvClick(e) {
  if (e.target.closest('[data-open-bulk-inv]')) { openBulkInvDialog(); return; }
  const btn = e.target.closest('[data-inv-op]');
  if (!btn) return;
  const { invOp, invKind, invKey } = btn.dataset;
  const stock = computeWarehouseStock(state.warehouse, state.sessions, state.ledger);
  const label = invKind === 'card' ? KEY_TO_LABEL[invKey] : shieldNameByIndex(Number(invKey));
  const curVal = invKind === 'card' ? (stock.cards[invKey] || 0) : (stock.shields[invKey] || 0);
  ui.invTarget = { op: invOp, kind: invKind, key: invKey, curVal };
  $('invDialogTitle').textContent = invOp === 'batch' ? `إضافة دفعة طباعة جديدة` : `ضبط الرصيد الفعلي`;
  $('invDialogSub').textContent = `${label} (الحالي في النظام: ${curVal})`;
  $('invAmountLabel').textContent = invOp === 'batch' ? 'كمية الدفعة الجديدة:' : 'العدد الفعلي الموجود في الخزانة:';
  $('invAmountInput').value = invOp === 'batch' ? '50' : String(curVal);
  $('invDialogError').textContent = '';
  $('invDialog').showModal();
}
els.adminInvContainer.addEventListener('click', handleInvClick);
els.mgrInvContainer.addEventListener('click', handleInvClick);
$('invDialogCloseBtn').addEventListener('click', () => $('invDialog').close());
$('invDialogCancelBtn').addEventListener('click', () => $('invDialog').close());
$('invDialogSaveBtn').addEventListener('click', async () => {
  const t = ui.invTarget;
  const num = parseInt($('invAmountInput').value, 10);
  if (!Number.isFinite(num) || num < 0 || num > 100000) {
    $('invDialogError').textContent = 'أدخل رقماً صحيحاً بين 0 و 100000.';
    return;
  }
  const wRef = doc(db, 'warehouse', state.termId);
  const emptyCards = { prayer: 0, quran: 0, knowledge: 0, excellence: 0, horsemanship: 0, gold: 0, dalil: 0, red: 0 };
  const emptyShields = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 };
  const wh = state.warehouse || {
    termId: state.termId,
    initialCards: { ...emptyCards },
    initialShields: { ...emptyShields },
    cardAdjustments: { ...emptyCards },
    shieldAdjustments: { ...emptyShields },
    batches: []
  };
  const nowIso = new Date().toISOString();
  try {
    if (t.op === 'batch') {
      if ((wh.batches || []).length >= 500) {
        $('invDialogError').textContent = 'تم الوصول للحد الأقصى لسجل الدفعات (500). ابدأ دورة جديدة لتفريغ السجل.';
        return;
      }
      const batchObj = { at: nowIso, by: state.emailKey, cards: t.kind === 'card' ? { [t.key]: num } : {}, shields: t.kind === 'shield' ? { [t.key]: num } : {} };
      const updateFields = { batches: [...(wh.batches || []), batchObj], updatedAt: nowIso, updatedBy: state.emailKey };
      await setDoc(wRef, state.warehouse ? updateFields : { ...wh, ...updateFields }, { merge: true });
    } else {
      const delta = num - t.curVal;
      const curAdj = t.kind === 'card' ? wh.cardAdjustments?.[t.key] : wh.shieldAdjustments?.[t.key];
      const nextAdj = (Number(curAdj) || 0) + delta;
      if (nextAdj < -100000 || nextAdj > 100000) {
        $('invDialogError').textContent = 'قيمة التسوية خارج الحد المسموح (-100000 إلى 100000).';
        return;
      }
      const updateFields = t.kind === 'card'
        ? { cardAdjustments: { ...(wh.cardAdjustments || {}), [t.key]: nextAdj }, updatedAt: nowIso, updatedBy: state.emailKey }
        : { shieldAdjustments: { ...(wh.shieldAdjustments || {}), [t.key]: nextAdj }, updatedAt: nowIso, updatedBy: state.emailKey };
      await setDoc(wRef, state.warehouse ? updateFields : { ...wh, ...updateFields }, { merge: true });
    }
    $('invDialog').close();
    showToast('تم تحديث المخزون ✓');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `warehouse/${state.termId}`);
    showToast('تعذر تحديث المخزون', true);
  }
});

// ==================== MANAGER DASHBOARD (لوحة المدير) ====================
function renderManagerView() {
  updateNavBadges();
  els.mgrTabOverviewBtn.setAttribute('aria-pressed', String(ui.mgrTab === 'overview'));
  els.mgrTabInvBtn.setAttribute('aria-pressed', String(ui.mgrTab === 'inv'));
  els.mgrTabAccessBtn.setAttribute('aria-pressed', String(ui.mgrTab === 'access'));
  els.mgrTabDataBtn.setAttribute('aria-pressed', String(ui.mgrTab === 'data'));
  els.mgrOverviewPanel.classList.toggle('hidden', ui.mgrTab !== 'overview');
  els.mgrInvPanel.classList.toggle('hidden', ui.mgrTab !== 'inv');
  els.mgrAccessPanel.classList.toggle('hidden', ui.mgrTab !== 'access');
  els.mgrDataPanel.classList.toggle('hidden', ui.mgrTab !== 'data');

  if (ui.mgrTab === 'overview') renderManagerOverview();
  else if (ui.mgrTab === 'inv') renderWarehousePanel(els.mgrInvContainer);
  else if (ui.mgrTab === 'access') renderManagerAccess();
}

[els.mgrTabOverviewBtn, els.mgrTabInvBtn, els.mgrTabAccessBtn, els.mgrTabDataBtn].forEach((b, i) => {
  b.addEventListener('click', () => { ui.mgrTab = ['overview', 'inv', 'access', 'data'][i]; renderManagerView(); });
});

function renderManagerOverview() {
  const sortedH = [...state.halaqas].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const activeHalaqas = sortedH.filter(h => getStudentsForHalaqa(h.id, false).length > 0);
  const submittedLatestCount = activeHalaqas.filter(h => {
    const s = getSessionDoc(h.id, dateCtx.latestValidSaturdayISO);
    return s?.status === 'submitted';
  }).length;
  let totalLatestPresent = 0;
  activeHalaqas.forEach(h => {
    const s = getSessionDoc(h.id, dateCtx.latestValidSaturdayISO);
    if (s) totalLatestPresent += computeWeekStats(getStudentsForHalaqa(h.id, false), s, false).presentCount;
  });
  const totalEligible = state.students.filter(s => !s.archived && getStudentState(s).isEligibleForNextShield).length;
  const stock = computeWarehouseStock(state.warehouse, state.sessions, state.ledger);
  const lowInvCount = stock.lowCards.length + stock.lowShields.length;

  els.mgrKpiStrip.innerHTML = `
    <div class="kpi-strip-item is-emerald">
      <div class="kpi-strip-num tabular">${submittedLatestCount}/${activeHalaqas.length}</div>
      <div class="kpi-strip-lbl">حلقات أُرسلت</div>
    </div>
    <div class="kpi-strip-item">
      <div class="kpi-strip-num tabular">${totalLatestPresent}</div>
      <div class="kpi-strip-lbl">حضور الأسبوع</div>
    </div>
    <button type="button" class="kpi-strip-item ${totalEligible > 0 ? 'is-amber' : ''}" id="mgrKpiEligBtn">
      <div class="kpi-strip-num tabular">${totalEligible}</div>
      <div class="kpi-strip-lbl">دروع للتسليم</div>
    </button>
    <button type="button" class="kpi-strip-item ${lowInvCount > 0 ? 'is-red' : ''}" id="mgrKpiInvBtn">
      <div class="kpi-strip-num tabular">${lowInvCount}</div>
      <div class="kpi-strip-lbl">تنبيه مخزون</div>
    </button>`;
  const kpiElig = $('mgrKpiEligBtn');
  if (kpiElig) kpiElig.onclick = () => { if (state.member?.isAdmin) { ui.adminTab = 'eligible'; setMode('admin'); } };
  const kpiInv = $('mgrKpiInvBtn');
  if (kpiInv) kpiInv.onclick = () => { ui.mgrTab = 'inv'; renderManagerView(); };

  // Build available months selector
  const monthSet = new Set([dateCtx.currentMonthKey]);
  state.sessions.forEach(s => { if (s?.weekIso) monthSet.add(s.weekIso.slice(0, 7)); });
  const monthsDesc = Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  if (!monthsDesc.includes(ui.mgrSelectedMonth)) ui.mgrSelectedMonth = monthsDesc[0];
  els.mgrMonthSelect.innerHTML = monthsDesc.map(ym => `<option value="${ym}" ${ym === ui.mgrSelectedMonth ? 'selected' : ''}>${formatMonthLabel(ym, true)}${ym === dateCtx.currentMonthKey ? ' (الحالي)' : ''}</option>`).join('');
  els.mgrMonthAvgTitle.textContent = `المتوسط الشهري — ${formatMonthLabel(ui.mgrSelectedMonth)}`;

  // 1. Overdue Radar
  const radarItems = [];
  sortedH.forEach(h => {
    const hStuds = getStudentsForHalaqa(h.id, false);
    if (hStuds.length === 0) return;
    const lastSub = getSessionsForHalaqa(h.id).filter(s => s.status === 'submitted').sort((a, b) => b.weekIso.localeCompare(a.weekIso))[0];
    if (!lastSub || lastSub.weekIso < dateCtx.latestValidSaturdayISO) {
      const reason = lastSub ? `آخر رصد مُرسَل: ${formatSaturdayLabel(lastSub.weekIso, dateCtx)}` : 'لم يُرسَل أي رصد بعد';
      radarItems.push({ halaqaId: h.id, label: `حلقة ${h.name} (${h.teacherName || ''})`, reason });
    }
  });
  const lastLedger = [...state.ledger].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))[0];
  const daysSinceAdm = lastLedger ? Math.floor((Date.now() - Date.parse(lastLedger.createdAt)) / 86400000) : 99;
  if (daysSinceAdm >= 10) {
    radarItems.push({ halaqaId: '', label: 'طاولة الإداري (تبديل الدروع)', reason: lastLedger ? `آخر عملية منذ ${daysSinceAdm} يوماً` : 'لا توجد عمليات تبديل مسجّلة بعد' });
  }

  els.mgrRadarCard.classList.toggle('hidden', radarItems.length === 0);
  els.mgrCopyAllRemindBtn.classList.toggle('hidden', radarItems.length < 2);
  els.mgrCopyAllRemindBtn.onclick = () => {
    copyText(buildBulkOverdueReminderMessage(radarItems), document.body, (ok) => showToast(ok ? 'تم نسخ رسالة التذكير الجماعي ✓' : 'تعذر النسخ', !ok));
  };
  els.mgrRadarList.innerHTML = radarItems.map((it, i) => `
    <div class="radar-row">
      <span class="roster-info"><span class="roster-name" style="font-size:13px">${escapeHtml(it.label)}</span><span class="panel-meta">${escapeHtml(it.reason)}</span></span>
      <div style="display:flex;gap:5px;flex-shrink:0">
        ${it.halaqaId ? `<button type="button" class="btn-zero-present" style="min-height:34px;padding:0 8px" data-mgr-open-h="${it.halaqaId}">فتح</button>` : ''}
        <button type="button" class="btn-remind" data-remind-idx="${i}">تذكير</button>
      </div>
    </div>`).join('');
  els.mgrRadarList.onclick = (e) => {
    const openH = e.target.closest('[data-mgr-open-h]');
    if (openH) {
      ui.activeHalaqaId = openH.dataset.mgrOpenH;
      setMode('halaqa', 'roster', 'manager');
      return;
    }
    const b = e.target.closest('[data-remind-idx]');
    if (!b) return;
    const it = radarItems[Number(b.dataset.remindIdx)];
    copyText(buildAdminReminderMessage(it.label, it.reason), document.body, (ok) => showToast(ok ? 'تم نسخ رسالة التذكير ✓' : 'تعذر النسخ', !ok));
  };

  // 2. Per-Halaqa Monthly Average & فارس الشهر for selected month
  els.mgrHalaqasList.innerHTML = sortedH.map(h => {
    const hStudsAll = getStudentsForHalaqa(h.id, true);
    const activeCnt = hStudsAll.filter(s => !s.archived).length;
    const hist = computeHalaqaHistory(hStudsAll, getSessionsForHalaqa(h.id), dateCtx);
    const mr = hist.monthlyResults[ui.mgrSelectedMonth];
    const mAvg = mr?.avgCore || 0;
    const hasM = (mr?.attendances || 0) > 0;
    const pillCls = !hasM ? 'avg-status-pill' : (mAvg < 4.5 ? 'avg-status-pill is-low' : (mAvg > 5.8 ? 'avg-status-pill is-high' : 'avg-status-pill is-ideal'));
    const pillTxt = !hasM ? 'بلا جلسات' : `${mAvg.toFixed(1)} كرت`;
    const champ = mr?.top5?.[0];
    return `<button type="button" class="halaqa-summary-card" data-mgr-open-h="${h.id}">
      <div class="rank-row-top">
        <span class="roster-name">حلقة ${escapeHtml(h.name)}</span>
        <span class="${pillCls} tabular">${pillTxt}</span>
      </div>
      <div class="panel-meta">${escapeHtml(h.teacherName || '')} · ${activeCnt} طالباً${champ ? ` · فارس الشهر: ${escapeHtml(champ.names.join('، '))} (${champ.score})` : ''}</div>
    </button>`;
  }).join('');

  // 3. Unredeemed Card Accumulation Detector
  const accumRows = [];
  sortedH.forEach(h => {
    const studs = getStudentsForHalaqa(h.id, false);
    const eligCnt = studs.filter(s => getStudentState(s).isEligibleForNextShield).length;
    const hoardCnt = studs.filter(s => {
      const st = getStudentState(s);
      return !st.isEligibleForNextShield && (st.canUpgradeViaManualSwap || st.pocketCore >= 10);
    }).length;
    if (eligCnt > 0 || hoardCnt > 0) {
      accumRows.push(`<div class="ledger-row" style="background:var(--surface)"><span class="roster-info"><span class="roster-name" style="font-size:14px">حلقة ${escapeHtml(h.name)}</span><span class="panel-meta tabular">${eligCnt} مؤهّل لدرع لم يُستلم · ${hoardCnt} لديه تراكم كروت</span></span><button type="button" class="btn-zero-present" data-mgr-open-h="${h.id}">فتح</button></div>`);
    }
  });
  els.mgrAccumList.innerHTML = accumRows.length ? accumRows.join('') : '<div class="empty-state all-done">لا يوجد تراكم كروت غير مستبدلة حالياً ✓</div>';
}

els.mgrMonthSelect.addEventListener('change', (e) => {
  ui.mgrSelectedMonth = e.target.value;
  renderManagerOverview();
});

const openHalaqaFromMgr = (e) => {
  const b = e.target.closest('[data-mgr-open-h]');
  if (!b) return;
  ui.activeHalaqaId = b.dataset.mgrOpenH;
  setMode('halaqa', 'roster', 'manager');
};
els.mgrHalaqasList.addEventListener('click', openHalaqaFromMgr);
els.mgrAccumList.addEventListener('click', openHalaqaFromMgr);

function renderManagerAccess() {
  const sortedH = [...state.halaqas].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  els.mgrManageHalaqasList.innerHTML = sortedH.map(h => `
    <div class="ledger-row">
      <span class="roster-info"><span class="roster-name" style="font-size:14px">حلقة ${escapeHtml(h.name)}</span><span class="panel-meta">${escapeHtml(h.teacherName || '')}</span></span>
      <button type="button" class="btn-zero-present" data-edit-hid="${h.id}">تعديل</button>
    </div>`).join('');

  const q = normalizeArabic(ui.mgrMemberSearch);
  const sortedM = [...state.members]
    .filter(m => !q || normalizeArabic(m.displayName || '').includes(q) || normalizeArabic(m.email || '').includes(q))
    .sort((a, b) => (a.email || '').localeCompare(b.email || ''));
  els.mgrMembersList.innerHTML = sortedM.length === 0
    ? '<div class="empty-state">لا يوجد حساب مطابق للبحث</div>'
    : sortedM.map(m => {
        const chips = [];
        if (m.isManager) chips.push('<span class="role-chip is-mgr">مدير</span>');
        if (m.isAdmin) chips.push('<span class="role-chip is-adm">إداري</span>');
        (m.halaqaIds || []).forEach(slug => {
          const h = state.halaqas.find(x => x.slug === slug || x.id === slug || x.id === `${state.termId}__${slug}`);
          chips.push(`<span class="role-chip is-tch">${escapeHtml(h ? h.name : slug)}</span>`);
        });
        return `<div class="member-row">
          <div class="rank-row-top">
            <span class="roster-info"><span class="roster-name" style="font-size:14px">${escapeHtml(m.displayName || m.email)}</span><span class="panel-meta" dir="ltr" style="text-align:right">${escapeHtml(m.email)}</span></span>
            <button type="button" class="btn-zero-present" data-edit-mem="${escapeHtml(m.emailKey || m.email)}">صلاحيات</button>
          </div>
          <div class="role-chip-wrap">${chips.join('')}</div>
        </div>`;
      }).join('');
}

els.mgrMemberSearch.addEventListener('input', (e) => {
  ui.mgrMemberSearch = e.target.value;
  renderManagerAccess();
});

// Halaqa Add/Edit Dialog
els.mgrAddHalaqaBtn.addEventListener('click', () => {
  ui.editingHalaqaId = null;
  $('hFormName').value = '';
  $('hFormTeacher').value = '';
  $('hFormError').textContent = '';
  $('halaqaFormDialog').showModal();
});
els.mgrManageHalaqasList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-edit-hid]');
  if (!b) return;
  const h = getHalaqaById(b.dataset.editHid);
  if (!h) return;
  ui.editingHalaqaId = h.id;
  $('hFormName').value = h.name;
  $('hFormTeacher').value = h.teacherName || '';
  $('hFormError').textContent = '';
  $('halaqaFormDialog').showModal();
});
$('halaqaFormCloseBtn').addEventListener('click', () => $('halaqaFormDialog').close());
$('hFormCancelBtn').addEventListener('click', () => $('halaqaFormDialog').close());
$('hFormSaveBtn').addEventListener('click', async () => {
  const name = $('hFormName').value.trim();
  const teacherName = $('hFormTeacher').value.trim();
  if (!name) { $('hFormError').textContent = 'اكتب اسم الحلقة.'; return; }
  try {
    if (ui.editingHalaqaId) {
      await setDoc(doc(db, 'halaqas', ui.editingHalaqaId), { name, teacherName }, { merge: true });
    } else {
      const slug = `h_${Date.now()}`;
      const id = `${state.termId}__${slug}`;
      await setDoc(doc(db, 'halaqas', id), { id, slug, termId: state.termId, name, teacherName, sortMode: 'alpha', studentOrder: [], createdAt: new Date().toISOString() });
    }
    $('halaqaFormDialog').close();
    showToast('تم حفظ الحلقة ✓');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'halaqas');
    showToast('تعذر حفظ الحلقة', true);
  }
});

// Member Allowlist Add/Edit Dialog (with 2-step delete confirmation)
function resetMemberDeleteUI() {
  $('mFormMainFooterRow').classList.remove('hidden');
  $('mFormDeleteConfirmRow').classList.add('hidden');
}
function openMemberDialog(emailKey = null) {
  ui.editingMemberEmail = emailKey;
  const existing = emailKey ? state.members.find(m => (m.emailKey || m.email) === emailKey) : null;
  const isBoot = emailKey === BOOTSTRAP_MANAGER_EMAIL;
  $('mFormEmail').value = existing?.email || '';
  $('mFormEmail').disabled = Boolean(existing);
  $('mFormName').value = existing?.displayName || '';
  $('mFormIsMgr').checked = isBoot ? true : Boolean(existing?.isManager);
  $('mFormIsAdm').checked = isBoot ? true : Boolean(existing?.isAdmin);
  $('mFormIsMgr').disabled = isBoot;
  $('mFormIsAdm').disabled = isBoot;
  $('mFormDeleteBtn').classList.toggle('hidden', !existing || isBoot);
  resetMemberDeleteUI();
  $('mFormError').textContent = '';
  const selected = new Set(existing?.halaqaIds || []);
  $('mFormHalaqasList').innerHTML = [...state.halaqas].sort((a, b) => a.name.localeCompare(b.name, 'ar')).map(h => {
    return `<label class="check-row"><span>حلقة ${escapeHtml(h.name)}</span><input type="checkbox" data-m-hid="${h.id}" ${selected.has(h.id) ? 'checked' : ''} /></label>`;
  }).join('');
  $('memberFormDialog').showModal();
}
els.mgrAddMemberBtn.addEventListener('click', () => openMemberDialog(null));
els.mgrMembersList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-edit-mem]');
  if (b) openMemberDialog(b.dataset.editMem);
});
$('memberFormCloseBtn').addEventListener('click', () => $('memberFormDialog').close());
$('mFormSaveBtn').addEventListener('click', async () => {
  const email = emailToKey($('mFormEmail').value);
  const emailRe = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!email || email.length > 160 || !emailRe.test(email)) {
    $('mFormError').textContent = 'أدخل إيميل جوجل صحيحاً.';
    return;
  }
  const isBoot = email === BOOTSTRAP_MANAGER_EMAIL;
  const halaqaIds = Array.from($('mFormHalaqasList').querySelectorAll('[data-m-hid]:checked')).map(el => el.dataset.mHid);
  try {
    await setDoc(doc(db, 'members', email), {
      email,
      displayName: ($('mFormName').value.trim() || email).slice(0, 120),
      isManager: isBoot ? true : $('mFormIsMgr').checked,
      isAdmin: isBoot ? true : $('mFormIsAdm').checked,
      halaqaIds,
      updatedAt: new Date().toISOString()
    });
    $('memberFormDialog').close();
    showToast('تم حفظ الصلاحيات ✓');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `members/${email}`);
    showToast('تعذر حفظ الصلاحيات', true);
  }
});
$('mFormDeleteBtn').addEventListener('click', () => {
  if (!ui.editingMemberEmail || ui.editingMemberEmail === BOOTSTRAP_MANAGER_EMAIL) return;
  $('mFormMainFooterRow').classList.add('hidden');
  $('mFormDeleteConfirmRow').classList.remove('hidden');
});
$('mFormDeleteCancelBtn').addEventListener('click', resetMemberDeleteUI);
$('mFormDeleteConfirmBtn').addEventListener('click', async () => {
  if (!ui.editingMemberEmail || ui.editingMemberEmail === BOOTSTRAP_MANAGER_EMAIL) return;
  try {
    await deleteDoc(doc(db, 'members', ui.editingMemberEmail));
    $('memberFormDialog').close();
    showToast('تم حذف الحساب من القائمة');
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `members/${ui.editingMemberEmail}`);
    showToast('تعذر حذف الحساب', true);
  }
});

// CSV Backup Export (UTF-8 BOM for Arabic Excel compatibility)
els.mgrExportCsvBtn.addEventListener('click', () => {
  const rows = [['الحلقة', 'الأستاذ', 'الطالب', 'الحالة', 'الدرع الحالي', 'الصلاة', 'القرآن', 'المعرفة', 'التفوق', 'الفروسية', 'الذهبي', 'الأحمر', 'المجموع التراكمي']];
  state.halaqas.forEach(h => {
    getStudentsForHalaqa(h.id, true).forEach(s => {
      const st = getStudentState(s);
      rows.push([
        h.name, h.teacherName || '', s.name, s.archived ? 'مؤرشف' : 'نشط',
        st.shieldName || 'بدون درع',
        st.pool.prayer, st.pool.quran, st.pool.knowledge, st.pool.excellence, st.pool.horsemanship,
        st.pool.gold, st.pool.red, st.rankTotal
      ]);
    });
  });
  const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `taqwa_backup_${toLocalISO(dateCtx.todayDate)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('تم تنزيل النسخة الاحتياطية (CSV) ✓');
});

// Clean Term Reset (copies ONLY active halaqas & student names!)
els.mgrResetInitBtn.addEventListener('click', () => {
  els.mgrResetInitBtn.classList.add('hidden');
  els.mgrResetConfirmRow.classList.remove('hidden');
});
els.mgrResetCancelBtn.addEventListener('click', () => {
  els.mgrResetConfirmRow.classList.add('hidden');
  els.mgrResetInitBtn.classList.remove('hidden');
});
els.mgrResetConfirmBtn.addEventListener('click', async () => {
  const newName = $('newTermNameInput').value.trim() || 'دورة جديدة';
  const oldTermId = state.termId;
  const newTermId = `term-${Date.now()}`;
  const nowIso = new Date().toISOString();

  // Phase 1: create term, empty warehouse, and all new halaqas first
  const baseOps = [
    { ref: doc(db, 'terms', newTermId), data: { id: newTermId, name: newName, active: true, createdAt: nowIso } },
    { ref: doc(db, 'warehouse', newTermId), data: { termId: newTermId, initialCards: { prayer: 0, quran: 0, knowledge: 0, excellence: 0, horsemanship: 0, gold: 0, dalil: 0, red: 0 }, initialShields: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 }, cardAdjustments: { prayer: 0, quran: 0, knowledge: 0, excellence: 0, horsemanship: 0, gold: 0, dalil: 0, red: 0 }, shieldAdjustments: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 }, batches: [], updatedAt: nowIso, updatedBy: state.emailKey } }
  ];
  const halaqaSlugMap = new Map();
  const studentOps = [];
  state.halaqas.forEach(h => {
    const slug = h.slug || h.id.split('__')[1] || h.id;
    const newHId = `${newTermId}__${slug}`;
    halaqaSlugMap.set(h.id, newHId);
    halaqaSlugMap.set(slug, newHId);
    baseOps.push({ ref: doc(db, 'halaqas', newHId), data: { id: newHId, slug, termId: newTermId, name: h.name, teacherName: h.teacherName || '', sortMode: 'alpha', studentOrder: [], createdAt: nowIso } });
    getStudentsForHalaqa(h.id, false).forEach((s, i) => {
      const newSId = `${newTermId}__s_${slug}_${i + 1}`;
      studentOps.push({ halaqaId: newHId, ref: doc(db, 'students', newSId), data: { id: newSId, termId: newTermId, halaqaId: newHId, name: s.name, baseShieldIndex: 0, baseline: emptyPool(), checkpoint: null, archived: false, updatedAt: nowIso } });
    });
  });

  try {
    for (let i = 0; i < baseOps.length; i += 350) {
      const batch = writeBatch(db);
      baseOps.slice(i, i + 350).forEach(op => batch.set(op.ref, op.data));
      await batch.commit();
    }

    // Phase 2: commit student batches grouped to <=15 distinct halaqaIds and <=350 ops (safe under 20-lookup rule cap)
    let curOps = [];
    let curHalaqas = new Set();
    for (const op of studentOps) {
      const wouldExceedH = !curHalaqas.has(op.halaqaId) && curHalaqas.size >= 15;
      if (curOps.length >= 350 || wouldExceedH) {
        const batch = writeBatch(db);
        curOps.forEach(item => batch.set(item.ref, item.data));
        await batch.commit();
        curOps = [];
        curHalaqas = new Set();
      }
      curOps.push(op);
      curHalaqas.add(op.halaqaId);
    }
    if (curOps.length > 0) {
      const batch = writeBatch(db);
      curOps.forEach(item => batch.set(item.ref, item.data));
      await batch.commit();
    }

    // Phase 3: migrate member halaqaIds to new term full doc IDs (chunked <=350 ops)
    const memOps = [];
    state.members.forEach(m => {
      const oldList = m.halaqaIds || [];
      const mapped = [];
      const seen = new Set();
      oldList.forEach(entry => {
        const nextId = halaqaSlugMap.get(entry) || (typeof entry === 'string' && entry.startsWith(`${oldTermId}__`) ? `${newTermId}__${entry.slice(oldTermId.length + 2)}` : entry);
        if (nextId && !seen.has(nextId)) { seen.add(nextId); mapped.push(nextId); }
      });
      if (JSON.stringify(mapped) !== JSON.stringify(oldList)) {
        const emailKey = m.emailKey || emailToKey(m.email);
        memOps.push({ ref: doc(db, 'members', emailKey), data: { halaqaIds: mapped, updatedAt: nowIso } });
      }
    });
    for (let i = 0; i < memOps.length; i += 350) {
      const memberBatch = writeBatch(db);
      memOps.slice(i, i + 350).forEach(op => memberBatch.set(op.ref, op.data, { merge: true }));
      await memberBatch.commit();
    }

    // Phase 4: deactivate previous term and switch global activeTermId last
    if (oldTermId && oldTermId !== newTermId) {
      await setDoc(doc(db, 'terms', oldTermId), { active: false }, { merge: true });
    }
    await setDoc(doc(db, 'meta', 'config'), { activeTermId: newTermId, activeTermName: newName, updatedAt: nowIso }, { merge: true });
    els.mgrResetConfirmRow.classList.add('hidden');
    els.mgrResetInitBtn.classList.remove('hidden');
    showToast(`✓ بدأت «${newName}» نظيفة بنقل الأسماء فقط`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'reset-term');
    showToast('تعذر بدء الدورة الجديدة', true);
  }
});

// ==================== EDIT / TRANSFER / ARCHIVE STUDENT ====================
function openEditStudentDialog(sid) {
  const s = state.students.find(x => x.id === sid);
  if (!s) return;
  const st = getStudentState(s);
  ui.editingStudentId = sid;
  ui.editDesired = { ...st.pool };

  $('editStudentSubtitle').textContent = s.name;
  $('editStudentName').value = s.name;
  $('editStudentShield').value = String(st.shieldIndex);
  $('editStudentError').textContent = '';

  const canTransfer = Boolean(state.member?.isManager || state.member?.isAdmin);
  $('editHalaqaTransferWrap').classList.toggle('hidden', !canTransfer);
  if (canTransfer) {
    $('editStudentHalaqa').innerHTML = [...state.halaqas].sort((a, b) => a.name.localeCompare(b.name, 'ar')).map(h => `<option value="${h.id}" ${h.id === s.halaqaId ? 'selected' : ''}>حلقة ${escapeHtml(h.name)}</option>`).join('');
  }

  $('archiveStudentDetails').open = false;
  $('archiveStudentInitBtn').classList.remove('hidden');
  $('archiveConfirmRow').classList.add('hidden');

  $('editBalancesContainer').innerHTML = ALL_POOL_CARDS.map(c => `
    <div class="balance-edit-row" style="--card-accent:${c.accent}">
      <span style="font-size:14px;font-weight:800">${c.icon} ${c.label}</span>
      <div style="display:flex;align-items:center;gap:4px">
        <button type="button" class="bal-step-btn" data-bo="dec" data-bk="${c.key}">−</button>
        <input type="number" inputmode="numeric" min="0" max="999" class="bal-num-input tabular" data-bi="${c.key}" value="${ui.editDesired[c.key]}" />
        <button type="button" class="bal-step-btn" data-bo="inc" data-bk="${c.key}">+</button>
      </div>
    </div>`).join('');
  $('editStudentDialog').showModal();
}

$('editBalancesContainer').addEventListener('click', (e) => {
  const b = e.target.closest('[data-bo]');
  if (!b) return;
  const k = b.dataset.bk;
  ui.editDesired[k] = Math.max(0, Math.min(999, (ui.editDesired[k] || 0) + (b.dataset.bo === 'inc' ? 1 : -1)));
  $('editBalancesContainer').querySelector(`[data-bi="${k}"]`).value = String(ui.editDesired[k]);
});
$('editBalancesContainer').addEventListener('input', (e) => {
  const inp = e.target.closest('[data-bi]');
  if (!inp) return;
  ui.editDesired[inp.dataset.bi] = Math.max(0, Math.min(999, parseInt(inp.value, 10) || 0));
});
$('editStudentCloseBtn').addEventListener('click', () => $('editStudentDialog').close());
$('editCancelBtn').addEventListener('click', () => $('editStudentDialog').close());
$('editSaveBtn').addEventListener('click', async () => {
  const s = state.students.find(x => x.id === ui.editingStudentId);
  if (!s) return;
  const name = $('editStudentName').value.trim();
  if (!name) { $('editStudentError').textContent = 'اكتب اسم الطالب.'; return; }
  const targetHalaqaId = (state.member?.isManager || state.member?.isAdmin) ? $('editStudentHalaqa').value : s.halaqaId;
  const shieldIndex = Number($('editStudentShield').value) || 0;
  const frozenSessions = buildPerSessionContribMap(s.id, getSessionsForHalaqa(s.halaqaId));
  const cleanPool = emptyPool();
  POOL_KEYS.forEach(k => { cleanPool[k] = Math.max(0, Math.min(999, Number(ui.editDesired[k]) || 0)); });
  const nowIso = new Date().toISOString();

  try {
    await setDoc(doc(db, 'students', s.id), {
      name,
      halaqaId: targetHalaqaId,
      baseShieldIndex: shieldIndex,
      baseline: emptyPool(),
      checkpoint: { shieldIndex, pool: cleanPool, frozenSessions, at: nowIso },
      updatedAt: nowIso
    }, { merge: true });
    $('editStudentDialog').close();
    showToast(`تم حفظ بيانات «${name}» ✓`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `students/${s.id}`);
    showToast('تعذر حفظ البيانات', true);
  }
});

$('archiveStudentInitBtn').addEventListener('click', () => {
  $('archiveStudentInitBtn').classList.add('hidden');
  $('archiveConfirmRow').classList.remove('hidden');
});
$('archiveStudentCancelBtn').addEventListener('click', () => {
  $('archiveConfirmRow').classList.add('hidden');
  $('archiveStudentInitBtn').classList.remove('hidden');
});
$('archiveStudentConfirmBtn').addEventListener('click', async () => {
  const s = state.students.find(x => x.id === ui.editingStudentId);
  if (!s) return;
  try {
    await setDoc(doc(db, 'students', s.id), { archived: true, updatedAt: new Date().toISOString() }, { merge: true });
    $('editStudentDialog').close();
    showToast(`تمت أرشفة «${s.name}» مع حفظ تاريخه`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${s.id}`);
    showToast('تعذر حفظ التعديل', true);
  }
});

// ==================== ADD STUDENT (+3 Invited Gold Optional) ====================
function openAddStudentDialog(pickHalaqa = false) {
  $('newStudentName').value = '';
  $('newStudentShield').value = '0';
  $('newStudentInvitedCheck').checked = false;
  $('addStudentError').textContent = '';
  $('newStudentHalaqaWrap').classList.toggle('hidden', !pickHalaqa);
  if (pickHalaqa) {
    $('newStudentHalaqa').innerHTML = [...state.halaqas].sort((a, b) => a.name.localeCompare(b.name, 'ar')).map(h => `<option value="${h.id}" ${h.id === ui.activeHalaqaId ? 'selected' : ''}>حلقة ${escapeHtml(h.name)}</option>`).join('');
  }
  $('addStudentDialog').showModal();
}
els.openAddStudentBtn.addEventListener('click', () => openAddStudentDialog(false));
$('addStudentCloseBtn').addEventListener('click', () => $('addStudentDialog').close());
$('cancelAddStudentBtn').addEventListener('click', () => $('addStudentDialog').close());
$('addStudentForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('newStudentName').value.trim();
  if (!name) { $('addStudentError').textContent = 'اكتب اسم الطالب أولاً.'; return; }
  const targetH = !$('newStudentHalaqaWrap').classList.contains('hidden') ? $('newStudentHalaqa').value : ui.activeHalaqaId;
  const isInv = $('newStudentInvitedCheck').checked;
  const shIdx = Number($('newStudentShield').value) || 0;
  const sid = `${state.termId}__s_${Date.now()}`;
  const baseline = emptyPool();
  if (isInv) baseline.gold = 3;
  try {
    await setDoc(doc(db, 'students', sid), {
      id: sid, termId: state.termId, halaqaId: targetH, name,
      baseShieldIndex: shIdx, baseline, checkpoint: null, archived: false,
      updatedAt: new Date().toISOString()
    });
    if (isInv && (state.member?.isAdmin || state.member?.isManager) && state.warehouse) {
      const nextGoldAdj = (Number(state.warehouse.cardAdjustments?.gold) || 0) - 3;
      if (nextGoldAdj >= -100000 && nextGoldAdj <= 100000) {
        try {
          await setDoc(doc(db, 'warehouse', state.termId), {
            cardAdjustments: { ...(state.warehouse.cardAdjustments || {}), gold: nextGoldAdj },
            updatedAt: new Date().toISOString(),
            updatedBy: state.emailKey
          }, { merge: true });
        } catch (wErr) {
          handleFirestoreError(wErr, OperationType.UPDATE, `warehouse/${state.termId}`);
        }
      }
    }
    $('addStudentDialog').close();
    showToast(isInv ? `تمت إضافة «${name}» (+3 ذهبي) ✓` : `تمت إضافة «${name}» ✓`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `students/${sid}`);
    showToast('تعذر إضافة الطالب', true);
  }
});

// ==================== EMERGENCY BULK QUICK AUDIT («جرد ومطابقة سريعة») ====================
els.hubOpenBulkAuditBtn.addEventListener('click', () => {
  const ordered = getOrderedStudentsForHalaqa(ui.activeHalaqaId);
  $('bulkAuditList').innerHTML = ordered.map(s => {
    const st = getStudentState(s);
    return `<div class="bulk-audit-card" data-ba-sid="${s.id}">
      <div class="rank-row-top">
        <span class="roster-name">${escapeHtml(s.name)}</span>
        <select class="select-input" style="width:auto;min-height:36px;font-size:13px" data-ba-sh>
          <option value="0" ${st.shieldIndex === 0 ? 'selected' : ''}>بدون درع</option>
          ${SHIELD_DEFS.map(d => `<option value="${d.idx}" ${st.shieldIndex === d.idx ? 'selected' : ''}>${d.name}</option>`).join('')}
        </select>
      </div>
      <div class="bulk-audit-grid">
        ${[...CORE_CARDS, { key: 'gold', label: 'الذهبي', icon: '🌟' }].map(c => `
          <label class="bulk-num-field"><span>${c.icon} ${c.label}</span><input type="number" min="0" max="999" inputmode="numeric" class="tabular" data-ba-k="${c.key}" value="${st.pool[c.key] || 0}" /></label>`).join('')}
      </div>
    </div>`;
  }).join('');
  $('bulkAuditDialog').showModal();
});
$('bulkAuditCloseBtn').addEventListener('click', () => $('bulkAuditDialog').close());
$('bulkAuditSaveBtn').addEventListener('click', async () => {
  const cards = Array.from($('bulkAuditList').querySelectorAll('[data-ba-sid]'));
  const nowIso = new Date().toISOString();
  const hSess = getSessionsForHalaqa(ui.activeHalaqaId);
  try {
    const batch = writeBatch(db);
    cards.forEach(card => {
      const sid = card.dataset.baSid;
      const shIdx = Number(card.querySelector('[data-ba-sh]').value) || 0;
      const cleanPool = emptyPool();
      card.querySelectorAll('[data-ba-k]').forEach(inp => {
        cleanPool[inp.dataset.baK] = Math.max(0, Math.min(999, parseInt(inp.value, 10) || 0));
      });
      const frozenSessions = buildPerSessionContribMap(sid, hSess);
      batch.set(doc(db, 'students', sid), {
        baseShieldIndex: shIdx,
        baseline: emptyPool(),
        checkpoint: { shieldIndex: shIdx, pool: cleanPool, frozenSessions, at: nowIso },
        updatedAt: nowIso
      }, { merge: true });
    });
    await batch.commit();
    $('bulkAuditDialog').close();
    showToast('✓ تم حفظ الجرد والمطابقة لجميع طلاب الحلقة');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'bulk-audit');
    showToast('تعذر حفظ الجرد', true);
  }
});

// ==================== PARENTS WHATSAPP REPORTS (Copy-Only, 2 Tabs) ====================
function getActiveReportText() {
  const h = getHalaqaById(ui.activeHalaqaId);
  const hName = h ? `حلقة ${h.name}` : MOSQUE_NAME;
  const hStudentsAll = getStudentsForHalaqa(ui.activeHalaqaId, true);
  if (ui.reportPrefs.tab === 'monthly') {
    const hist = computeHalaqaHistory(hStudentsAll, getSessionsForHalaqa(ui.activeHalaqaId), dateCtx);
    return buildMonthlyParentsMessage(hName, ui.selectedReportMonth, hist, ui.reportPrefs.monthlyShowCounts, ui.reportPrefs.monthlyFinalMode, dateCtx);
  }
  const sess = getSessionDoc(ui.activeHalaqaId, ui.activeDate);
  return buildWeeklyParentsMessage(hName, ui.activeDate, hStudentsAll.filter(s => !s.archived), sess, ui.reportPrefs, dateCtx);
}

function renderParentsReportDialog() {
  const p = ui.reportPrefs;
  const isM = p.tab === 'monthly';
  $('waTabWeeklyBtn').setAttribute('aria-pressed', String(!isM));
  $('waTabMonthlyBtn').setAttribute('aria-pressed', String(isM));
  $('waWeeklyControls').classList.toggle('hidden', isM);
  $('waMonthlyControls').classList.toggle('hidden', !isM);
  $('parentsReportSub').textContent = isM ? 'المراكز الخمسة الأولى (شاملة دليل الخير ×7)' : 'نسخ مباشر — الحاضرون أبجدياً بدون ذكر الغائبين أو الدروع';

  $('parentsReportDialog').querySelectorAll('[data-rep-detail]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.repDetail === p.weeklyCardMode)));
  $('parentsReportDialog').querySelectorAll('[data-month-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.monthMode === p.monthlyFinalMode)));
  $('repShowTop3').checked = p.showTop3;
  $('repShowDalil').checked = p.showDalil;
  $('repShowGold').checked = p.showGold;
  $('repShowRed').checked = p.showRed;
  $('repMonthlyShowCounts').checked = p.monthlyShowCounts;

  const hist = computeHalaqaHistory(getStudentsForHalaqa(ui.activeHalaqaId, true), getSessionsForHalaqa(ui.activeHalaqaId), dateCtx);
  const keys = Array.from(new Set([dateCtx.currentMonthKey, ...hist.monthKeysDesc])).sort((a, b) => b.localeCompare(a));
  if (!keys.includes(ui.selectedReportMonth)) ui.selectedReportMonth = keys[0];
  $('repMonthSelect').innerHTML = keys.map(ym => `<option value="${ym}" ${ym === ui.selectedReportMonth ? 'selected' : ''}>${formatMonthLabel(ym, true)}${ym === dateCtx.currentMonthKey ? ' (الحالي)' : ''}</option>`).join('');

  $('waPreviewBox').textContent = getActiveReportText();
  $('waCopyBtn').textContent = '📋 نسخ الرسالة';
}

function openParentsReport(tab = null) {
  if (tab) { ui.reportPrefs.tab = tab; savePrefs(); }
  renderParentsReportDialog();
  $('parentsReportDialog').showModal();
}

els.openParentsChipBtn.addEventListener('click', () => openParentsReport('weekly'));
els.hubOpenParentsReportBtn.addEventListener('click', () => openParentsReport());
els.openMonthlyWaFromStatsBtn.addEventListener('click', () => openParentsReport('monthly'));
$('parentsReportCloseBtn').addEventListener('click', () => $('parentsReportDialog').close());
$('waTabWeeklyBtn').addEventListener('click', () => { ui.reportPrefs.tab = 'weekly'; savePrefs(); renderParentsReportDialog(); });
$('waTabMonthlyBtn').addEventListener('click', () => { ui.reportPrefs.tab = 'monthly'; savePrefs(); renderParentsReportDialog(); });
$('parentsReportDialog').addEventListener('click', (e) => {
  const d = e.target.closest('[data-rep-detail]');
  if (d) { ui.reportPrefs.weeklyCardMode = d.dataset.repDetail; savePrefs(); renderParentsReportDialog(); return; }
  const mm = e.target.closest('[data-month-mode]');
  if (mm) { ui.reportPrefs.monthlyFinalMode = mm.dataset.monthMode; savePrefs(); renderParentsReportDialog(); }
});
[['repShowTop3', 'showTop3'], ['repShowDalil', 'showDalil'], ['repShowGold', 'showGold'], ['repShowRed', 'showRed'], ['repMonthlyShowCounts', 'monthlyShowCounts']].forEach(([id, k]) => {
  $(id).addEventListener('change', () => { ui.reportPrefs[k] = $(id).checked; savePrefs(); renderParentsReportDialog(); });
});
$('repMonthSelect').addEventListener('change', (e) => { ui.selectedReportMonth = e.target.value; $('waPreviewBox').textContent = getActiveReportText(); });
$('waCopyBtn').addEventListener('click', () => {
  copyText(getActiveReportText(), $('parentsReportDialog'), (ok) => { $('waCopyBtn').textContent = ok ? 'تم النسخ ✓' : 'تعذر النسخ'; });
});
