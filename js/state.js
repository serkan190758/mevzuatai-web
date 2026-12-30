// MevzuatAI Web State, TurkishTextUtil, OfficerProfile, DataStore (localStorage) & Data Loader

const SETTINGS_KEY = 'mevzuatai_settings_v1';
const USERDATA_KEY = 'mevzuatai_userdata_v1';

// ============================================================================
// 1. TurkishTextUtil (1-to-1 port of Android TurkishTextUtil.kt)
// ============================================================================
const STOP_WORDS = new Set([
  've', 'veya', 'ile', 'icin', 'gibi', 'bir', 'bu', 'su', 'o', 'de', 'da',
  'mi', 'mu', 'mı', 'ne', 'nedir', 'nelerdir', 'nasil', 'hangi', 'kac',
  'gore', 'kadar', 'olan', 'olarak', 'uzere', 'hakkinda', 'ilgili', 'madde'
]);

export function normalizeTr(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .replace(/â/gi, 'a')
    .replace(/î/gi, 'i')
    .replace(/û/gi, 'u')
    .toLowerCase()
    .replace(/[^a-z0-9/\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeTr(raw, removeStopWords = true) {
  const norm = normalizeTr(raw);
  if (!norm) return [];
  return norm.split(' ').filter((w) => w.length >= 2 && (!removeStopWords || !STOP_WORDS.has(w)));
}

// ============================================================================
// 2. OfficerProfile (1-to-1 port of AppPreferences.kt OfficerProfile)
// ============================================================================
export function normalizeSicil(raw) {
  return String(raw || '').trim().replace(/\s+/g, '');
}

export function formatNameWithSicil(fullName, sicil) {
  const words = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  let cleanName = '';
  if (words.length === 1) {
    cleanName = words[0].charAt(0).toLocaleUpperCase('tr-TR') + words[0].slice(1).toLocaleLowerCase('tr-TR');
  } else if (words.length > 1) {
    const given = words.slice(0, -1).map((w) =>
      w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1).toLocaleLowerCase('tr-TR')
    ).join(' ');
    const surname = words[words.length - 1].toLocaleUpperCase('tr-TR');
    cleanName = `${given} ${surname}`;
  }
  const cleanSicil = normalizeSicil(sicil);
  if (cleanName && cleanSicil) return `${cleanName} (${cleanSicil})`;
  if (cleanName) return cleanName;
  if (cleanSicil) return `(${cleanSicil})`;
  return '';
}

export function normalizeSicilsInText(text) {
  return String(text || '').replace(/\(\s*(\d[\d\s]{2,12}\d)\s*\)/g, (_, digits) => `(${digits.replace(/\s+/g, '')})`);
}

export function formatSingleSignatureBlock(profile, includeContact = false) {
  const lines = [];
  const nameWithSicil = formatNameWithSicil(profile?.fullName, profile?.badgeNumber);
  lines.push(nameWithSicil || '[Adı Soyadı] ([SicilNo])');
  lines.push((profile?.rank || '').trim() || '[Rütbe / Unvan]');
  if ((profile?.dutyUnit || '').trim()) lines.push(profile.dutyUnit.trim());
  if (includeContact) {
    if ((profile?.phone || '').trim()) lines.push(`Tel: ${profile.phone.trim()}`);
    if ((profile?.address || '').trim()) lines.push(`Adres: ${profile.address.trim()}`);
  }
  return lines.join('\n');
}

export function formatTodayTr() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${d.getFullYear()}`;
}

export function formatNowTimeTr() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// ============================================================================
// 3. Global Reactive App Store
// ============================================================================
export const store = {
  // Loaded static datasets (single source of truth from Android assets + Kotlin)
  catalog: [],           // 60 official laws + any custom PDF laws
  bundle: null,          // police_bundle.json
  precedents: [],        // 444 Yargıtay & Danıştay verified decisions
  aiIndex: null,         // BM25 ai_knowledge_index.json
  lawCache: new Map(),   // lawId -> articles[]
  highlightMap: new Map(),
  highlightCountByLaw: new Map(),
  priorityRankMap: new Map(),

  // User persisted state
  settings: null,
  userData: null,

  // Transient UI state
  pendingAiPrompt: '',
  drawerSearch: '',
  drawerExpand: { core: true, field: true, regs: false, archive: false },
  listeners: new Set(),
};

function defaultSettings() {
  return {
    activeProvider: 'GEMINI',
    credentials: {}, // providerId -> { apiKey, model, baseUrl }
    themeMode: 'system',
    readerFontSize: 16,
    geminiTtsVoice: 'Kore',
    disabledSkillIds: [],
    customSkills: [],
    officerProfile: {
      fullName: '',
      badgeNumber: '',
      rank: '',
      dutyUnit: '',
      phone: '',
      address: '',
    },
  };
}

function defaultUserData() {
  return {
    bookmarks: [],       // [{ articleId, lawId, articleNumber, title, createdAt }]
    articleNotes: [],    // [{ id, articleId, lawId, articleNumber, content, tag, updatedAt }]
    generalNotes: [],    // [{ id, title, content, category, colorHex, isPinned, updatedAt }]
    readingHistory: [],  // [{ lawId, orderIndex, articleNumber, updatedAt }]
    lastPrecedentByCourt: { YARGITAY: '', DANISTAY: '' },
    readPrecedentIds: [],
    chatSessions: [],    // [{ id, title, mode, lawIdFilter, updatedAt, messages: [] }]
    incidentRecords: [], // saved IncidentWorkflow + DisciplineReport records
    checkedSteps: {},    // checklistId/stepId -> bool
    customLaws: [],      // user imported/PDF laws with embedded articles
    lawOverrides: {},    // lawId -> overridden articles array from PDF update
  };
}

export function loadPersistedState() {
  try {
    const rawS = localStorage.getItem(SETTINGS_KEY);
    store.settings = Object.assign(defaultSettings(), rawS ? JSON.parse(rawS) : {});
    if (!store.settings.officerProfile) store.settings.officerProfile = defaultSettings().officerProfile;
    if (!store.settings.credentials) store.settings.credentials = {};
  } catch {
    store.settings = defaultSettings();
  }
  try {
    const rawU = localStorage.getItem(USERDATA_KEY);
    store.userData = Object.assign(defaultUserData(), rawU ? JSON.parse(rawU) : {});
  } catch {
    store.userData = defaultUserData();
  }
}

export function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(store.settings));
  } catch (e) {
    console.warn('Settings save error', e);
  }
  applyThemeAndFont();
}

export function saveUserData() {
  try {
    localStorage.setItem(USERDATA_KEY, JSON.stringify(store.userData));
  } catch (e) {
    console.warn('UserData save error', e);
  }
}

export function applyThemeAndFont() {
  const mode = store.settings?.themeMode || 'system';
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved = mode === 'dark' || (mode === 'system' && prefersDark) ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', resolved);
  const fs = Math.max(13, Math.min(26, Number(store.settings?.readerFontSize || 16)));
  document.documentElement.style.setProperty('--reader-font-size', `${fs}px`);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0B1220' : '#0F2557');
}

export function getProviderMeta(providerId) {
  return (store.bundle?.aiProviders || []).find((p) => p.id === providerId) || (store.bundle?.aiProviders || [])[0];
}

export function getCredential(providerId) {
  const meta = getProviderMeta(providerId);
  const saved = store.settings?.credentials?.[providerId] || {};
  return {
    apiKey: saved.apiKey || '',
    model: saved.model || meta?.suggestedModels?.[0] || '',
    baseUrl: saved.baseUrl || meta?.defaultBaseUrl || '',
  };
}

export function getConfiguredProviders() {
  return (store.bundle?.aiProviders || []).filter((p) => getCredential(p.id).apiKey.trim().length > 0);
}

/**
 * Android-compatible Settings & API Backup JSON format (works seamlessly between Android <-> Web!).
 */
export function exportSettingsBackupJson() {
  const s = store.settings;
  const providersObj = {};
  for (const p of store.bundle?.aiProviders || []) {
    const c = getCredential(p.id);
    if (c.apiKey || c.model !== p.suggestedModels[0] || c.baseUrl !== p.defaultBaseUrl) {
      providersObj[p.id] = c;
    }
  }
  return JSON.stringify({
    app: 'MevzuatAI',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    activeProvider: s.activeProvider,
    themeMode: s.themeMode,
    readerFontSize: s.readerFontSize,
    geminiTtsVoice: s.geminiTtsVoice,
    officerProfile: s.officerProfile,
    providers: providersObj,
  }, null, 2);
}

export function importSettingsBackupJson(rawText) {
  const obj = JSON.parse(rawText);
  if (obj.activeProvider) store.settings.activeProvider = obj.activeProvider;
  if (obj.themeMode) store.settings.themeMode = obj.themeMode;
  if (obj.readerFontSize) store.settings.readerFontSize = Number(obj.readerFontSize);
  if (obj.geminiTtsVoice) store.settings.geminiTtsVoice = obj.geminiTtsVoice;
  if (obj.officerProfile) {
    store.settings.officerProfile = Object.assign(defaultSettings().officerProfile, obj.officerProfile);
  }
  let importedCount = 0;
  const provs = obj.providers || obj.credentials || {};
  for (const [k, v] of Object.entries(provs)) {
    if (v && typeof v === 'object') {
      store.settings.credentials[k] = {
        apiKey: String(v.apiKey || ''),
        model: String(v.model || ''),
        baseUrl: String(v.baseUrl || ''),
      };
      if (v.apiKey) importedCount++;
    }
  }
  saveSettings();
  return importedCount;
}

// ============================================================================
// 4. Data Bootstrap & Law Article Loading
// ============================================================================
export async function bootstrapData() {
  loadPersistedState();
  applyThemeAndFont();

  const [catRes, bundleRes, precRes] = await Promise.all([
    fetch('./data/catalog.json').then((r) => r.json()),
    fetch('./data/police_bundle.json').then((r) => r.json()),
    fetch('./data/court_precedents.json').then((r) => r.json()),
  ]);

  store.bundle = bundleRes;
  store.precedents = Array.isArray(precRes) ? precRes : [];

  // Build priority rank map (Anayasa #1 at very top!)
  const p = bundleRes.priority;
  const fullOrder = [
    ...p.corePoliceIds,
    ...p.fieldPoliceLawIds,
    ...p.policeRegulationIds,
    ...p.officialWritingArchiveIds,
  ];
  store.priorityRankMap = new Map();
  fullOrder.forEach((id, idx) => store.priorityRankMap.set(id, idx));

  // Build highlight lookup maps
  store.highlightMap = new Map();
  store.highlightCountByLaw = new Map();
  for (const h of bundleRes.highlights || []) {
    const k = `${h.lawId.toLowerCase()}::${h.shortNumber.trim().toUpperCase()}`;
    store.highlightMap.set(k, h);
    const lk = h.lawId.toLowerCase();
    store.highlightCountByLaw.set(lk, (store.highlightCountByLaw.get(lk) || 0) + 1);
  }

  const baseLaws = Array.isArray(catRes) ? catRes : (catRes.laws || []);
  rebuildCatalog(baseLaws);

  // Lazily load BM25 AI index in background (non-blocking)
  fetch('./data/ai_knowledge_index.json')
    .then((r) => r.json())
    .then((idx) => { store.aiIndex = idx; })
    .catch(() => {});
}

export function rebuildCatalog(baseLaws) {
  if (baseLaws) store._baseLaws = baseLaws;
  const combined = [...(store._baseLaws || [])].map((l) => {
    const override = store.userData.lawOverrides?.[l.id];
    return override ? { ...l, articleCount: override.length } : { ...l };
  });
  for (const custom of store.userData.customLaws || []) {
    combined.push({
      id: custom.id,
      code: custom.code,
      lawNumber: custom.lawNumber || '',
      title: custom.title,
      shortTitle: custom.shortTitle || custom.title,
      category: custom.category || 'Kolluk Mevzuatı',
      description: custom.description || '',
      accentHex: custom.accentHex || '#0F766E',
      articleCount: (custom.articles || []).length,
      isPrimary: true,
      isCustom: true,
    });
  }
  combined.sort((a, b) => {
    const ra = store.priorityRankMap.has(a.id) ? store.priorityRankMap.get(a.id) : 10000;
    const rb = store.priorityRankMap.has(b.id) ? store.priorityRankMap.get(b.id) : 10000;
    if (ra !== rb) return ra - rb;
    return (a.shortTitle || '').localeCompare(b.shortTitle || '', 'tr');
  });
  store.catalog = combined;
}

export function getLawById(lawId) {
  return store.catalog.find((l) => l.id === lawId) || null;
}

export function getHighlight(lawId, shortNumber) {
  if (!lawId || !shortNumber) return null;
  return store.highlightMap.get(`${lawId.toLowerCase()}::${String(shortNumber).trim().toUpperCase()}`) || null;
}

export async function getLawArticles(lawId) {
  if (store.userData.lawOverrides?.[lawId]) {
    return store.userData.lawOverrides[lawId];
  }
  const custom = (store.userData.customLaws || []).find((c) => c.id === lawId);
  if (custom) return custom.articles || [];

  if (store.lawCache.has(lawId)) return store.lawCache.get(lawId);
  const law = getLawById(lawId);
  if (!law || !law.assetFile) return [];
  const data = await fetch(`./data/${law.assetFile}`).then((r) => r.json());
  const rawList = Array.isArray(data) ? data : (data.articles || []);
  const articles = rawList.map((a, idx) => ({
    id: a.id || `${lawId}_${idx}`,
    lawId,
    orderIndex: a.orderIndex ?? idx,
    articleNumber: a.articleNumber || `Madde ${a.shortNumber || idx + 1}`,
    shortNumber: String(a.shortNumber || idx + 1),
    title: a.title || '',
    chapter: a.chapter || '',
    content: a.content || '',
    normalizedText: normalizeTr(`${a.articleNumber || ''} ${a.title || ''} ${a.content || ''}`),
  }));
  store.lawCache.set(lawId, articles);
  return articles;
}

export async function findArticleOrderIndex(lawId, shortNumber) {
  const arts = await getLawArticles(lawId);
  const target = normalizeTr(shortNumber);
  let found = arts.find((a) => normalizeTr(a.shortNumber) === target);
  if (!found) {
    found = arts.find((a) => normalizeTr(a.articleNumber).includes(target));
  }
  return found ? found.orderIndex : null;
}

export function isBookmarked(articleId) {
  return store.userData.bookmarks.some((b) => b.articleId === articleId);
}

export function toggleBookmark(article, law) {
  const idx = store.userData.bookmarks.findIndex((b) => b.articleId === article.id);
  if (idx >= 0) {
    store.userData.bookmarks.splice(idx, 1);
    saveUserData();
    return false;
  }
  store.userData.bookmarks.unshift({
    articleId: article.id,
    lawId: law.id,
    lawCode: law.code,
    orderIndex: article.orderIndex,
    articleNumber: article.articleNumber,
    title: article.title,
    snippet: article.content.slice(0, 180),
    createdAt: Date.now(),
  });
  saveUserData();
  return true;
}

export function recordReading(lawId, article) {
  const list = store.userData.readingHistory.filter((h) => h.lawId !== lawId);
  list.unshift({
    lawId,
    orderIndex: article.orderIndex,
    articleNumber: article.articleNumber,
    updatedAt: Date.now(),
  });
  store.userData.readingHistory = list.slice(0, 20);
  saveUserData();
}

export function recordPrecedentReading(precedent) {
  if (!precedent || !precedent.id) return;
  if (!store.userData.lastPrecedentByCourt) {
    store.userData.lastPrecedentByCourt = { YARGITAY: '', DANISTAY: '' };
  }
  const court = precedent.courtType === 'DANISTAY' ? 'DANISTAY' : 'YARGITAY';
  store.userData.lastPrecedentByCourt[court] = precedent.id;
  if (!Array.isArray(store.userData.readPrecedentIds)) store.userData.readPrecedentIds = [];
  if (!store.userData.readPrecedentIds.includes(precedent.id)) {
    store.userData.readPrecedentIds.push(precedent.id);
  }
  saveUserData();
}

export function exportAllNotesMarkdown() {
  const lines = ['# MevzuatAI Çalışma Notlarım', `Tarih: ${formatTodayTr()}`, ''];
  if (store.userData.generalNotes.length) {
    lines.push('## Genel Notlar', '');
    for (const n of store.userData.generalNotes) {
      lines.push(`### ${n.title || 'Başlıksız Not'} (${n.category})`);
      lines.push(n.content || '');
      lines.push('');
    }
  }
  if (store.userData.articleNotes.length) {
    lines.push('## Madde Notları', '');
    for (const n of store.userData.articleNotes) {
      const law = getLawById(n.lawId);
      lines.push(`### ${law?.code || n.lawId} ${n.articleNumber} [${n.tag || 'Genel'}]`);
      lines.push(n.content || '');
      lines.push('');
    }
  }
  return lines.join('\n');
}

export function getAllSkills() {
  return [...(store.bundle?.skills || []), ...(store.settings?.customSkills || [])];
}
