// Core Screens (1-to-1 mirror of Android):
// Drawer, HomeScreen, LawDetailScreen, ArticleReaderScreen, CuratedReaderScreen,
// SearchScreen, CourtPrecedentsScreen & CourtPortalScreen

import {
  store,
  normalizeTr,
  tokenizeTr,
  getLawById,
  getHighlight,
  getLawArticles,
  findArticleOrderIndex,
  isBookmarked,
  toggleBookmark,
  recordReading,
  recordPrecedentReading,
  saveSettings,
  saveUserData,
} from './state.js';
import { icon, esc, lawBadge, renderHighlightedReading, renderRichMarkdown } from './icons.js';
import {
  searchAllArticles,
  runArticleQuickAction,
  voicePlayer,
  buildSpeakableArticleText,
  parseCaseNumbers,
  officialPortalUrl,
  decisionWebSearchUrl,
} from './ai_engine.js';

// ============================================================================
// 1. Left Navigation Drawer ("Polis & Amir Merkezi" — Anayasa #1 at top!)
// ============================================================================
export function renderDrawer(app) {
  const drawerEl = document.getElementById('nav-drawer');
  if (!drawerEl || !store.bundle) return;

  const allLaws = store.catalog;
  const totalArticles = allLaws.reduce((s, l) => s + (l.articleCount || 0), 0);
  const precCount = store.precedents.length;
  const q = normalizeTr(store.drawerSearch);

  const filtered = q
    ? allLaws.filter((l) =>
        normalizeTr(l.code).includes(q) ||
        normalizeTr(l.shortTitle).includes(q) ||
        normalizeTr(l.title).includes(q) ||
        normalizeTr(l.lawNumber).includes(q)
      )
    : allLaws;

  const coreSet = new Set(store.bundle.priority.corePoliceIds);
  const archSet = new Set(store.bundle.priority.officialWritingArchiveIds);

  const coreLaws = filtered.filter((l) => coreSet.has(l.id) || l.isPrimary || l.isCustom);
  const fieldLaws = filtered.filter((l) =>
    !l.isPrimary && !l.isCustom && !coreSet.has(l.id) && !archSet.has(l.id) &&
    l.category !== 'Polis Yönetmelikleri' && l.category !== 'Resmî Yazışma & Arşiv'
  );
  const regLaws = filtered.filter((l) =>
    !l.isPrimary && !l.isCustom && !coreSet.has(l.id) && l.category === 'Polis Yönetmelikleri'
  );
  const archLaws = filtered.filter((l) =>
    !l.isPrimary && !l.isCustom && (archSet.has(l.id) || l.category === 'Resmî Yazışma & Arşiv')
  );

  const route = app.currentRoute;
  const activeLawId = route.startsWith('law/') ? route.split('/')[1] : null;

  const toolChip = (r, ico, label, full = false) => `
    <button class="drawer-tool-chip ${route.startsWith(r) ? 'selected' : ''} ${full ? 'full-width' : ''}" data-nav="${r}">
      ${icon(ico, 16, route.startsWith(r) ? 'var(--primary)' : 'var(--on-surface-variant)')}
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(label)}</span>
    </button>`;

  const renderSection = (key, title, sub, list) => {
    if (!list.length) return '';
    const expanded = store.drawerExpand[key] || !!q;
    return `
      <div class="drawer-divider"></div>
      <button class="drawer-section-header" data-toggle-sec="${key}">
        <div>
          <div class="sec-title">${esc(title)} (${list.length})</div>
          <div class="sec-sub">${esc(sub)}</div>
        </div>
        <span style="color:var(--on-surface-variant);font-weight:700">${expanded ? '▾' : '▸'}</span>
      </button>
      ${expanded ? list.map((law) => `
        <button class="drawer-law-row ${activeLawId === law.id ? 'selected' : ''}" data-nav="law/${law.id}">
          ${lawBadge(law.code, law.accentHex || '#0F2557')}
          <div style="min-width:0;flex:1">
            <div class="law-name">${esc(law.shortTitle)}</div>
            <div class="law-meta">No: ${esc(law.lawNumber || '—')} • ${law.articleCount} madde</div>
          </div>
        </button>`).join('') : ''}
    `;
  };

  drawerEl.innerHTML = `
    <div class="drawer-header">
      ${icon('shield', 26, '#E9BF63')}
      <div>
        <div class="title">Polis &amp; Amir Merkezi</div>
        <div class="subtitle">${allLaws.length} Resmi Mevzuat • ${totalArticles} Madde</div>
      </div>
    </div>
    <div class="drawer-search-wrap">
      <div class="search-input-box">
        <span class="search-ico">${icon('search', 16)}</span>
        <input id="drawer-search-input" class="text-input" value="${esc(store.drawerSearch)}" placeholder="Mevzuat ara (Anayasa, ETK, PVSK, 7068...)" />
        ${store.drawerSearch ? `<button class="clear-btn" id="drawer-search-clear">${icon('close', 15)}</button>` : ''}
      </div>
    </div>
    ${!q ? `
      <div class="drawer-tools-wrap">
        <div class="drawer-tools-label">KOMUTA &amp; OPERASYON ARAÇLARI</div>
        <div class="drawer-tools-grid">
          ${toolChip('incident_workflow', 'list', 'Olay Yönetimi')}
          ${toolChip('discipline_report', 'edit', '7068 Rapor')}
          ${toolChip('field_checklists', 'checkCircle', '17 Kontrol')}
          ${toolChip('police_guide', 'shield', 'Polis Rehberi')}
          ${toolChip('supervisor_handbook', 'star', 'Amir El Kitabı')}
          ${toolChip('pdf_update', 'pdfDoc', 'PDF Güncelle')}
          ${toolChip('court_precedents', 'balance', `Yargıtay & Danıştay Kararları (${precCount})`, true)}
        </div>
      </div>
    ` : ''}
    ${renderSection('core', 'ANAYASA & TEMEL POLİS KANUNLARI', 'Anayasa, ETK, PVSK, 7068, Arama/Yakalama, CMK, TCK', coreLaws)}
    ${renderSection('field', 'SAHA & OPERASYON POLİS KANUNLARI', '2918, 6284, 6136, 7245, 5395, 2313, 5651, 3713...', fieldLaws)}
    ${renderSection('regs', 'POLİS & EGM YÖNETMELİKLERİ', 'Trafik Yön., AKY, SEY, BMY, Çevik Kuvvet, Atama...', regLaws)}
    ${renderSection('archive', 'RESMÎ YAZIŞMA, TEBLİGAT & ARŞİV', '7201 Tebligat, 2646 Resmî Yazışma, Gizlilik, Arşiv', archLaws)}
    ${!filtered.length ? `<p class="muted" style="padding:14px 18px">"${esc(store.drawerSearch)}" ile eşleşen mevzuat bulunamadı.</p>` : ''}
    <div style="height:24px"></div>
  `;

  const inp = drawerEl.querySelector('#drawer-search-input');
  if (inp) {
    inp.addEventListener('input', (e) => {
      store.drawerSearch = e.target.value;
      renderDrawer(app);
      const next = document.getElementById('drawer-search-input');
      if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
    });
  }
  drawerEl.querySelector('#drawer-search-clear')?.addEventListener('click', () => {
    store.drawerSearch = '';
    renderDrawer(app);
  });
  drawerEl.querySelectorAll('[data-toggle-sec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.getAttribute('data-toggle-sec');
      store.drawerExpand[k] = !store.drawerExpand[k];
      renderDrawer(app);
    });
  });
  drawerEl.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.closeDrawer();
      app.navigate(btn.getAttribute('data-nav'));
    });
  });
}

// ============================================================================
// 2. HomeScreen (exact mirror of HomeScreen.kt)
// ============================================================================
let homeSelectedCategory = 'Tümü';

export function renderHomeScreen(container, app) {
  const allLaws = store.catalog;
  const primaryLaws = allLaws.filter((l) => l.isPrimary || l.isCustom);
  const secondaryCount = allLaws.length - primaryLaws.length;
  const categories = ['Tümü', ...new Set(primaryLaws.map((l) => l.category))];
  if (!categories.includes(homeSelectedCategory)) homeSelectedCategory = 'Tümü';
  const filteredLaws = homeSelectedCategory === 'Tümü'
    ? primaryLaws
    : primaryLaws.filter((l) => l.category === homeSelectedCategory);
  const totalArticles = allLaws.reduce((s, l) => s + (l.articleCount || 0), 0);
  const shortcuts = store.bundle?.homeQuickShortcuts || [];
  const history = store.userData.readingHistory || [];

  container.innerHTML = `
    <div class="hero-header">
      <div style="max-width:1040px;margin:0 auto">
        <div class="hero-top-row">
          <div class="hero-brand">
            <button class="icon-btn" id="home-open-drawer" style="color:#fff" aria-label="Menüyü Aç">
              ${icon('menu', 24, '#FFFFFF')}
            </button>
            <div>
              <h1 class="hero-title">MevzuatAI</h1>
              <div class="hero-sub">Polis &amp; Amir • ${allLaws.length} Mevzuat • ${totalArticles} Madde</div>
            </div>
          </div>
          <div class="hero-actions">
            <button class="pdf-pill-btn" data-nav="pdf_update">
              ${icon('pdfDoc', 16, '#FFFFFF')} PDF
            </button>
            <button class="gemini-star-btn" data-nav="ai" title="Yapay Zeka Asistanı" aria-label="Yapay Zeka Asistanı">
              ${icon('geminiStar', 20, '#FFFFFF')}
            </button>
          </div>
        </div>
        <button class="hero-search-bar" data-nav="search">
          ${icon('search', 20, 'rgba(255,255,255,0.88)')}
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Madde veya konu ara (ör. PVSK 4/A, 7068 15, CMK 119...)</span>
        </button>
      </div>
    </div>

    <!-- Polis & Amir Hızlı Erişim -->
    <div class="section-header-row">
      <h2 class="section-title">${icon('shield', 18, 'var(--primary)')} Polis &amp; Amir Hızlı Erişim</h2>
      <button class="chip gold" id="open-deadlines-btn">
        ${icon('timer', 14, 'var(--secondary)')} Kritik Süreler
      </button>
    </div>
    <div class="h-scroll">
      ${shortcuts.map((sc) => `
        <button class="shortcut-card" style="border:1px solid ${sc.accentHex}48" data-open-art="${sc.lawId}::${esc(sc.shortNumber)}">
          <div class="row-between">
            ${lawBadge(sc.badge, sc.accentHex)}
            ${icon('arrowRight', 16, sc.accentHex)}
          </div>
          <div class="sc-title">${esc(sc.title)}</div>
          <div class="sc-sub">${esc(sc.subtitle)}</div>
        </button>`).join('')}
    </div>

    <!-- 1-Tap Operational Strip -->
    <div class="h-scroll" style="padding-top:8px">
      <button class="action-strip-chip" style="background:var(--primary-container);color:var(--on-primary-container)" data-nav="incident_workflow">
        ${icon('list', 16, 'var(--primary)')} Olay Yönetimi
      </button>
      <button class="action-strip-chip" style="background:var(--tertiary-container);color:var(--on-tertiary-container)" data-nav="discipline_report">
        ${icon('edit', 16, 'var(--tertiary)')} 7068 Rapor
      </button>
      <button class="action-strip-chip" style="background:var(--secondary-container);color:var(--on-secondary-container)" data-nav="field_checklists">
        ${icon('checkCircle', 16, 'var(--secondary)')} 17 Kontrol &amp; Şablon
      </button>
      <button class="action-strip-chip" style="background:var(--surface-variant);color:var(--on-surface)" data-nav="police_guide">
        ${icon('shield', 16, 'var(--primary)')} Polis &amp; Amir Rehberi
      </button>
      <button class="action-strip-chip" style="background:var(--secondary-container);color:var(--on-secondary-container)" data-nav="court_precedents">
        ${icon('balance', 16, 'var(--secondary)')} Yargıtay &amp; Danıştay (${store.precedents.length})
      </button>
    </div>

    ${history.length ? `
      <div class="section-header-row" style="padding-top:8px">
        <h2 class="section-title">${icon('history', 18, 'var(--primary)')} Kaldığın Yerden Devam Et</h2>
      </div>
      <div class="h-scroll">
        ${history.map((h) => {
          const law = getLawById(h.lawId);
          if (!law) return '';
          return `
            <button class="shortcut-card" style="width:210px;border:1px solid var(--outline)" data-nav="reader/${law.id}/${h.orderIndex}?filter=all">
              <div class="row-between">
                ${lawBadge(law.code, law.accentHex)}
                <span class="muted" style="font-size:12px">${h.orderIndex + 1}/${law.articleCount}</span>
              </div>
              <div class="sc-title">${esc(h.articleNumber)}</div>
              <div class="sc-sub">${esc(law.shortTitle)}</div>
            </button>`;
        }).join('')}
      </div>
    ` : ''}

    <!-- Mevzuat Kütüphanesi (Anayasa #1 En Üstte) -->
    <div class="section-header-row">
      <h2 class="section-title">Mevzuat Kütüphanesi</h2>
      <span class="muted" style="font-size:12px">${filteredLaws.length} kanun/yönetmelik</span>
    </div>
    <div class="h-scroll" style="padding-top:2px;padding-bottom:10px">
      ${categories.map((cat) => `
        <button class="chip ${homeSelectedCategory === cat ? 'selected' : ''}" data-cat="${esc(cat)}">${esc(cat)}</button>
      `).join('')}
    </div>

    <div class="page-pad stack-12" style="padding-top:4px">
      ${filteredLaws.map((law) => {
        const hlCount = store.highlightCountByLaw.get(law.id.toLowerCase()) || 0;
        return `
          <button class="law-card" data-nav="law/${law.id}">
            <div class="law-accent-bar" style="background:${law.accentHex || '#0F2557'}"></div>
            <div style="flex:1;min-width:0">
              <div class="row" style="flex-wrap:wrap">
                ${lawBadge(law.code, law.accentHex)}
                <span class="muted" style="font-size:12px">${law.articleCount} madde</span>
                ${law.isCustom ? '<span style="font-size:12px;color:var(--tertiary);font-weight:700">• Özel</span>' : ''}
              </div>
              <div style="font-size:16px;font-weight:700;margin:6px 0 3px">${esc(law.title)}</div>
              ${law.description ? `<div class="muted" style="font-size:13px">${esc(law.description)}</div>` : ''}
              ${hlCount > 0 ? `<div class="row" style="margin-top:6px;font-size:12px;font-weight:700;color:var(--primary)">${icon('shield', 14, 'var(--primary)')} ${hlCount} Polis &amp; Amir kritik madde</div>` : ''}
            </div>
            ${icon('arrowRight', 20, 'var(--on-surface-variant)')}
          </button>`;
      }).join('')}

      ${secondaryCount > 0 ? `
        <button class="card card-pad row" id="home-cta-drawer" style="background:color-mix(in srgb,var(--primary-container) 55%,transparent);border-color:color-mix(in srgb,var(--primary) 35%,transparent);text-align:left;width:100%">
          ${icon('menu', 24, 'var(--primary)')}
          <div style="flex:1">
            <div style="font-weight:700;color:var(--on-primary-container)">Sol Menü: Tüm ${allLaws.length} Mevzuat (Anayasa En Üstte), Olay &amp; Raporlar</div>
            <div style="font-size:12px;color:var(--on-primary-container);opacity:0.85;margin-top:2px">
              Anayasa, ETK, PVSK, 7068, 2918 Trafik &amp; Yön., 2313, 5651 Siber, 7258 Bahis, 2521, 5275, 2577 İYUK, 6698 KVKK, Çevik Kuvvet, Resmî Yazışma
            </div>
          </div>
          ${icon('arrowRight', 20, 'var(--primary)')}
        </button>
      ` : ''}
    </div>
  `;

  container.querySelector('#home-open-drawer')?.addEventListener('click', () => app.openDrawer());
  container.querySelector('#home-cta-drawer')?.addEventListener('click', () => app.openDrawer());
  container.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => app.navigate(el.getAttribute('data-nav')));
  });
  container.querySelectorAll('[data-cat]').forEach((el) => {
    el.addEventListener('click', () => {
      homeSelectedCategory = el.getAttribute('data-cat');
      renderHomeScreen(container, app);
    });
  });
  container.querySelectorAll('[data-open-art]').forEach((el) => {
    el.addEventListener('click', async () => {
      const [lawId, shortNum] = el.getAttribute('data-open-art').split('::');
      const idx = await findArticleOrderIndex(lawId, shortNum);
      app.navigate(idx != null ? `reader/${lawId}/${idx}?filter=all` : `law/${lawId}`);
    });
  });
  container.querySelector('#open-deadlines-btn')?.addEventListener('click', () => openCriticalDeadlinesModal(app));
}

function openCriticalDeadlinesModal(app) {
  const deadlines = store.bundle?.criticalDeadlines || [];
  app.openModal({
    title: 'Polis & Amir Kritik Yasal Süreler',
    bodyHtml: `
      <p class="muted" style="margin-top:0">İlgili kanun maddesini doğrudan açmak için herhangi bir süre kartına dokunun:</p>
      <div class="stack-12">
        ${deadlines.map((d) => `
          <button class="card card-pad" style="text-align:left;border-color:${d.accentHex}55;width:100%" data-dl="${d.lawId}::${esc(d.shortNumber)}">
            <div class="row-between">
              ${lawBadge(d.duration, d.accentHex)}
              <span style="font-size:12px;font-weight:700;color:${d.accentHex}">${esc(d.lawCode)} →</span>
            </div>
            <div style="font-weight:700;margin:6px 0 3px;font-size:15px">${esc(d.title)}</div>
            <div class="muted" style="font-size:13px">${esc(d.summary)}</div>
          </button>`).join('')}
      </div>
    `,
    onMount: (modalEl) => {
      modalEl.querySelectorAll('[data-dl]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const [lawId, sn] = btn.getAttribute('data-dl').split('::');
          app.closeModal();
          const idx = await findArticleOrderIndex(lawId, sn);
          app.navigate(idx != null ? `reader/${lawId}/${idx}?filter=all` : `law/${lawId}`);
        });
      });
    },
  });
}

// ============================================================================
// 3. LawDetailScreen (exact mirror of LawDetailScreen.kt)
// ============================================================================
const lawDetailUi = { lawId: null, query: '', onlyPolice: false, sectionId: null, chapter: null };

export async function renderLawDetailScreen(container, app, lawId) {
  if (lawDetailUi.lawId !== lawId) {
    lawDetailUi.lawId = lawId;
    lawDetailUi.query = '';
    lawDetailUi.onlyPolice = false;
    lawDetailUi.sectionId = null;
    lawDetailUi.chapter = null;
  }
  const law = getLawById(lawId);
  container.innerHTML = `<div class="loading-center"><div class="spinner"></div><p class="muted">Maddeler yükleniyor...</p></div>`;
  const articles = await getLawArticles(lawId);
  const policeSummary = store.bundle?.lawSummaries?.[lawId] || '';
  const quickSections = store.bundle?.lawQuickSections?.[lawId] || [];
  const distinctChapters = [...new Set(articles.map((a) => a.chapter.split(' • ').slice(0, 2).join(' • ').trim()).filter(Boolean))];
  const policeCount = articles.filter((a) => getHighlight(lawId, a.shortNumber)).length;

  function draw() {
    const selectedSec = quickSections.find((s) => s.id === lawDetailUi.sectionId) || null;
    const secKeys = selectedSec ? new Set(selectedSec.filterShortNumbers.map((x) => x.toUpperCase())) : null;
    const q = normalizeTr(lawDetailUi.query);

    const filtered = articles.filter((a) => {
      const hl = getHighlight(lawId, a.shortNumber);
      if (lawDetailUi.onlyPolice && !hl) return false;
      if (secKeys && !secKeys.has(a.shortNumber.toUpperCase())) return false;
      if (lawDetailUi.chapter && !a.chapter.startsWith(lawDetailUi.chapter)) return false;
      if (!q) return true;
      return normalizeTr(a.shortNumber) === q ||
        normalizeTr(a.articleNumber).includes(q) ||
        normalizeTr(a.title).includes(q) ||
        (hl && (normalizeTr(hl.shortTag).includes(q) || normalizeTr(hl.guidanceNote).includes(q))) ||
        a.normalizedText.includes(q);
    });

    const activeFilter = lawDetailUi.sectionId
      ? `section:${lawDetailUi.sectionId}`
      : (lawDetailUi.onlyPolice ? 'police' : 'all');

    container.innerHTML = `
      <header class="topbar">
        <div class="topbar-row">
          <button class="icon-btn" id="ld-back">${icon('arrowBack', 22)}</button>
          <div class="topbar-title-wrap">
            <h1 class="topbar-title">${esc(law?.shortTitle || 'Mevzuat')}</h1>
            <div class="topbar-subtitle">No: ${esc(law?.lawNumber || '—')} • ${articles.length} Madde${policeCount ? ` • ${policeCount} Polis Kritik` : ''}</div>
          </div>
          <button class="icon-btn" id="ld-pdf" title="PDF ile Güncelle">${icon('pdfDoc', 20)}</button>
          ${filtered.length ? `<button class="btn btn-primary btn-sm" id="ld-start-read">${icon('book', 15, '#fff')} Oku</button>` : ''}
        </div>
      </header>

      <div class="page-pad stack-12">
        <div class="search-input-box">
          <span class="search-ico">${icon('search', 18)}</span>
          <input id="ld-search" class="text-input" value="${esc(lawDetailUi.query)}" placeholder="Bu mevzuatta madde no, başlık veya kelime ara..." />
          ${lawDetailUi.query ? `<button class="clear-btn" id="ld-clear">${icon('close', 16)}</button>` : ''}
        </div>

        ${(policeCount || quickSections.length || distinctChapters.length > 1) ? `
          <div class="chip-row" style="padding:2px 0">
            <button class="chip ${!lawDetailUi.onlyPolice && !lawDetailUi.sectionId && !lawDetailUi.chapter ? 'selected' : ''}" id="ld-f-all">Tümü (${articles.length})</button>
            ${policeCount ? `<button class="chip ${lawDetailUi.onlyPolice && !lawDetailUi.sectionId ? 'selected' : ''}" id="ld-f-police">${icon('shield', 14)} Polis &amp; Amir (${policeCount})</button>` : ''}
            ${quickSections.map((sec) => `
              <button class="chip ${lawDetailUi.sectionId === sec.id ? 'selected' : ''}" data-sec="${sec.id}">${esc(sec.title)} (${esc(sec.subtitle)})</button>
            `).join('')}
            ${!quickSections.length && distinctChapters.length > 1 ? distinctChapters.slice(0, 12).map((ch) => `
              <button class="chip ${lawDetailUi.chapter === ch ? 'selected' : ''}" data-ch="${esc(ch)}">${esc(ch)}</button>
            `).join('') : ''}
          </div>
        ` : ''}

        ${policeSummary && !lawDetailUi.query && !lawDetailUi.sectionId ? `
          <div class="card card-pad" id="ld-summary-banner" style="background:color-mix(in srgb,var(--primary-container) 55%,transparent);border-color:color-mix(in srgb,var(--primary) 30%,transparent);cursor:pointer">
            <div class="row" style="color:var(--primary);font-weight:700;font-size:12px;margin-bottom:4px">
              ${icon('shield', 16, 'var(--primary)')} Bu Kanunda Polisi &amp; Amirleri İlgilendiren Kısımlar
            </div>
            <div style="font-size:13px;color:var(--on-primary-container)">${esc(policeSummary)}</div>
          </div>
        ` : ''}

        ${!filtered.length ? `<p class="muted" style="text-align:center;padding:40px">Eşleşen madde bulunamadı.</p>` : `
          <div class="stack-12">
            ${filtered.slice(0, 400).map((a) => {
              const hl = getHighlight(lawId, a.shortNumber);
              const bm = isBookmarked(a.id);
              return `
                <div class="card" style="${hl ? `border:1.3px solid ${hl.badgeHex}77` : ''};display:flex;cursor:pointer" data-open-idx="${a.orderIndex}">
                  ${hl ? `<div style="width:5px;background:${hl.badgeHex};flex-shrink:0"></div>` : ''}
                  <div style="flex:1;padding:13px 14px;min-width:0">
                    ${a.chapter ? `<div class="muted" style="font-size:11px;margin-bottom:3px">${esc(a.chapter)}</div>` : ''}
                    <div class="row-between">
                      <div class="row" style="flex-wrap:wrap">
                        ${lawBadge(a.articleNumber, hl ? hl.badgeHex : (law?.accentHex || '#0F2557'))}
                        ${hl ? lawBadge(`${hl.categoryLabel} • ${hl.shortTag}`, hl.badgeHex) : ''}
                        ${bm ? icon('bookmarkFilled', 15, 'var(--secondary)') : ''}
                      </div>
                      <button class="icon-btn" style="width:30px;height:30px" data-copy-art="${a.orderIndex}" title="Kopyala">${icon('copy', 16)}</button>
                    </div>
                    ${a.title ? `<div style="font-weight:700;margin-top:6px">${esc(a.title)}</div>` : ''}
                    ${hl ? `<div style="font-size:12px;color:${hl.badgeHex};font-weight:600;margin-top:4px">★ ${esc(hl.guidanceNote)}</div>` : ''}
                    <div class="muted" style="font-size:13px;margin-top:4px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${esc(a.content)}</div>
                  </div>
                </div>`;
            }).join('')}
          </div>
        `}
      </div>
    `;

    container.querySelector('#ld-back')?.addEventListener('click', () => app.back());
    container.querySelector('#ld-pdf')?.addEventListener('click', () => app.navigate(`pdf_update?lawId=${lawId}`));
    container.querySelector('#ld-start-read')?.addEventListener('click', () => {
      app.navigate(`reader/${lawId}/${filtered[0].orderIndex}?filter=${encodeURIComponent(activeFilter)}`);
    });
    const searchEl = container.querySelector('#ld-search');
    searchEl?.addEventListener('input', (e) => {
      lawDetailUi.query = e.target.value;
      draw();
      const next = container.querySelector('#ld-search');
      if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
    });
    container.querySelector('#ld-clear')?.addEventListener('click', () => { lawDetailUi.query = ''; draw(); });
    container.querySelector('#ld-f-all')?.addEventListener('click', () => {
      lawDetailUi.onlyPolice = false; lawDetailUi.sectionId = null; lawDetailUi.chapter = null; draw();
    });
    container.querySelector('#ld-f-police')?.addEventListener('click', () => {
      lawDetailUi.onlyPolice = !lawDetailUi.onlyPolice; lawDetailUi.sectionId = null; lawDetailUi.chapter = null; draw();
    });
    container.querySelector('#ld-summary-banner')?.addEventListener('click', () => {
      if (policeCount) { lawDetailUi.onlyPolice = !lawDetailUi.onlyPolice; draw(); }
    });
    container.querySelectorAll('[data-sec]').forEach((b) => {
      b.addEventListener('click', () => {
        const sid = b.getAttribute('data-sec');
        lawDetailUi.sectionId = lawDetailUi.sectionId === sid ? null : sid;
        lawDetailUi.onlyPolice = false; lawDetailUi.chapter = null; draw();
      });
    });
    container.querySelectorAll('[data-ch]').forEach((b) => {
      b.addEventListener('click', () => {
        const ch = b.getAttribute('data-ch');
        lawDetailUi.chapter = lawDetailUi.chapter === ch ? null : ch;
        lawDetailUi.onlyPolice = false; lawDetailUi.sectionId = null; draw();
      });
    });
    container.querySelectorAll('[data-copy-art]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = Number(b.getAttribute('data-copy-art'));
        const art = articles.find((x) => x.orderIndex === idx);
        if (art) app.copyText(`${law?.code || ''} ${art.articleNumber}\n${art.title}\n\n${art.content}`.trim(), `${art.articleNumber} kopyalandı ✓`);
      });
    });
    container.querySelectorAll('[data-open-idx]').forEach((card) => {
      card.addEventListener('click', () => {
        const idx = card.getAttribute('data-open-idx');
        app.navigate(`reader/${lawId}/${idx}?filter=${encodeURIComponent(activeFilter)}`);
      });
    });
  }

  draw();
}

// ============================================================================
// 4. ArticleReaderScreen & CuratedReaderScreen (Swipe/Arrow + AI Voice + Notes + AI Sheet)
// ============================================================================
export async function renderArticleReaderScreen(container, app, lawId, initialIndex, filterMode = 'all') {
  container.innerHTML = `<div class="loading-center"><div class="spinner"></div><p class="muted">Madde yükleniyor...</p></div>`;
  const law = getLawById(lawId);
  const allArticles = await getLawArticles(lawId);
  if (!allArticles.length) {
    container.innerHTML = `<p class="muted" style="padding:40px;text-align:center">Madde bulunamadı.</p>`;
    return;
  }

  let activeFilter = filterMode || 'all';
  let showFontBar = false;

  const getFilteredList = () => {
    if (activeFilter === 'police') {
      const f = allArticles.filter((a) => getHighlight(lawId, a.shortNumber));
      return f.length ? f : allArticles;
    }
    if (activeFilter.startsWith('section:')) {
      const sid = activeFilter.slice(8);
      const sec = (store.bundle?.lawQuickSections?.[lawId] || []).find((s) => s.id === sid);
      if (sec) {
        const keys = new Set(sec.filterShortNumbers.map((x) => x.toUpperCase()));
        const f = allArticles.filter((a) => keys.has(a.shortNumber.toUpperCase()));
        return f.length ? f : allArticles;
      }
    }
    return allArticles;
  };

  let list = getFilteredList();
  let pageIdx = Math.max(0, list.findIndex((a) => a.orderIndex === Number(initialIndex)));
  if (pageIdx < 0) pageIdx = 0;

  const renderPage = () => {
    list = getFilteredList();
    pageIdx = Math.max(0, Math.min(pageIdx, list.length - 1));
    const art = list[pageIdx];
    recordReading(lawId, art);
    const hl = getHighlight(lawId, art.shortNumber);
    const bm = isBookmarked(art.id);
    const notesForArt = store.userData.articleNotes.filter((n) => n.articleId === art.id);
    const vs = voicePlayer;
    const isSpeakingThis = vs.articleKey === art.id && vs.status !== 'IDLE';

    const pct = Math.round(((pageIdx + 1) / Math.max(1, list.length)) * 100);
    const filterLabel = activeFilter === 'police'
      ? 'Polis & Amir Akışı'
      : activeFilter.startsWith('section:')
        ? ((store.bundle?.lawQuickSections?.[lawId] || []).find((s) => s.id === activeFilter.slice(8))?.title || 'Bölüm Akışı')
        : null;

    container.innerHTML = `
      <header class="topbar">
        <div class="topbar-row">
          <button class="icon-btn" id="rd-back">${icon('arrowBack', 22)}</button>
          <div class="topbar-title-wrap" id="rd-jump-title" style="cursor:pointer">
            <h1 class="topbar-title">${esc(law?.code || '')} • ${esc(art.articleNumber)}</h1>
            <div class="topbar-subtitle">${pageIdx + 1} / ${list.length} • Madde seçmek için dokun</div>
          </div>
          <button class="icon-btn" id="rd-jump" title="Maddeye Git">${icon('list', 20)}</button>
          <button class="icon-btn" id="rd-font" title="Yazı Boyutu">${icon('textSize', 20)}</button>
          <button class="icon-btn" id="rd-bm" title="Favori">${icon(bm ? 'bookmarkFilled' : 'bookmarkOutline', 20, bm ? 'var(--secondary)' : 'currentColor')}</button>
          <button class="icon-btn" id="rd-copy" title="Kopyala / Paylaş">${icon('copy', 20)}</button>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${law?.accentHex || 'var(--primary)'}"></div></div>
        ${isSpeakingThis ? `
          <div class="voice-bar">
            <div class="row">
              ${icon('volumeUp', 18, 'var(--primary)')}
              <span style="font-size:12px;font-weight:700">${esc(vs.engineLabel || 'Sesli Okuma')} • ${vs.status === 'LOADING' ? 'Hazırlanıyor...' : vs.status === 'PAUSED' ? 'Duraklatıldı' : 'Okunuyor'}</span>
            </div>
            <div class="row">
              <button class="btn btn-outlined btn-sm" id="vb-toggle">${vs.status === 'PAUSED' ? 'Devam' : 'Duraklat'}</button>
              <button class="btn btn-outlined btn-sm" id="vb-speed">${vs.speed}x</button>
              <button class="btn btn-danger btn-sm" id="vb-stop">Durdur</button>
            </div>
          </div>
        ` : ''}
        ${filterLabel ? `
          <div style="background:var(--primary-container);padding:6px 14px" class="row-between">
            <span style="font-size:12px;font-weight:700;color:var(--on-primary-container)">${icon('shield', 14, 'var(--primary)')} ${esc(filterLabel)} (${pageIdx + 1}/${list.length})</span>
            <button style="font-size:12px;font-weight:700;color:var(--primary)" id="rd-show-all">Tüm Maddelere Geç</button>
          </div>
        ` : ''}
        ${showFontBar ? `
          <div style="background:var(--surface-variant);padding:8px 16px" class="row-between">
            <span style="font-size:12px;font-weight:700">Yazı Boyutu: ${store.settings.readerFontSize} pt</span>
            <div class="row">
              <button class="btn btn-outlined btn-sm" id="font-dec">A-</button>
              <button class="btn btn-outlined btn-sm" id="font-inc">A+</button>
            </div>
          </div>
        ` : ''}
      </header>

      <div class="page-pad stack-12" style="flex:1;padding-bottom:24px" id="reader-swipe-area">
        ${art.chapter ? `<div class="muted" style="font-size:12px;font-weight:600">${esc(art.chapter)}</div>` : ''}
        <div class="row-between" style="flex-wrap:wrap">
          <div class="row" style="flex-wrap:wrap">
            ${lawBadge(art.articleNumber, hl ? hl.badgeHex : (law?.accentHex || '#0F2557'))}
            ${hl ? lawBadge(`${hl.categoryLabel} • ${hl.shortTag}`, hl.badgeHex) : ''}
          </div>
          <button class="btn btn-tonal btn-sm" id="rd-speak">
            ${icon(isSpeakingThis ? 'pause' : 'volumeUp', 16, 'var(--primary)')} ${isSpeakingThis ? (vs.status === 'PAUSED' ? 'Devam Et' : 'Duraklat') : 'Sesli Oku'}
          </button>
        </div>

        ${art.title ? `<h2 style="margin:0;font-size:19px">${esc(art.title)}</h2>` : ''}

        ${hl ? `
          <div class="card card-pad" style="border:1.5px solid ${hl.badgeHex}66;background:${hl.badgeHex}10">
            <div style="font-size:12px;font-weight:800;color:${hl.badgeHex};margin-bottom:4px">★ POLİS &amp; AMİR UYGULAMA NOTU — ${esc(hl.shortTag)}</div>
            <div style="font-size:13.5px;line-height:1.5">${esc(hl.guidanceNote)}</div>
          </div>
        ` : ''}

        <div class="card card-pad">
          <div class="reader-article-body">${esc(art.content)}</div>
        </div>

        <!-- Madde Özelinde Kişisel Notlar -->
        <div class="card card-pad stack-12">
          <div class="row-between">
            <span class="fw-bold">${icon('note', 16, 'var(--primary)')} Bu Maddeye Özel Notlarım (${notesForArt.length})</span>
            <button class="btn btn-tonal btn-sm" id="rd-add-note">+ Not Ekle</button>
          </div>
          ${notesForArt.map((n) => `
            <div style="background:var(--surface-variant);padding:10px 12px;border-radius:10px">
              <div class="row-between">
                <span class="chip" style="padding:2px 8px;font-size:11px">${esc(n.tag || 'Genel')}</span>
                <div class="row">
                  <button class="icon-btn" style="width:28px;height:28px" data-copy-note="${n.id}">${icon('copy', 14)}</button>
                  <button class="icon-btn" style="width:28px;height:28px" data-del-note="${n.id}">${icon('delete', 14, 'var(--error)')}</button>
                </div>
              </div>
              <div style="margin-top:6px;white-space:pre-wrap">${esc(n.content)}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="reader-bottom-bar">
        <button class="btn btn-tonal" id="rd-prev" ${pageIdx <= 0 ? 'disabled' : ''}>${icon('arrowLeft', 18)} Önceki</button>
        <button class="btn btn-primary" id="rd-ai-sheet">${icon('sparkle', 16, '#fff')} AI Analiz</button>
        <button class="btn btn-tonal" id="rd-next" ${pageIdx >= list.length - 1 ? 'disabled' : ''}>Sonraki ${icon('arrowRight', 18)}</button>
      </div>
    `;

    voicePlayer.onChange = () => renderPage();

    container.querySelector('#rd-back')?.addEventListener('click', () => { voicePlayer.stop(); app.back(); });
    container.querySelector('#rd-prev')?.addEventListener('click', () => { if (pageIdx > 0) { voicePlayer.stop(); pageIdx--; renderPage(); window.scrollTo(0, 0); } });
    container.querySelector('#rd-next')?.addEventListener('click', () => { if (pageIdx < list.length - 1) { voicePlayer.stop(); pageIdx++; renderPage(); window.scrollTo(0, 0); } });
    container.querySelector('#rd-font')?.addEventListener('click', () => { showFontBar = !showFontBar; renderPage(); });
    container.querySelector('#font-dec')?.addEventListener('click', () => { store.settings.readerFontSize = Math.max(13, store.settings.readerFontSize - 1); saveSettings(); renderPage(); });
    container.querySelector('#font-inc')?.addEventListener('click', () => { store.settings.readerFontSize = Math.min(26, store.settings.readerFontSize + 1); saveSettings(); renderPage(); });
    container.querySelector('#rd-show-all')?.addEventListener('click', () => { activeFilter = 'all'; pageIdx = allArticles.findIndex((a) => a.id === art.id); renderPage(); });
    container.querySelector('#rd-bm')?.addEventListener('click', () => {
      const added = toggleBookmark(art, law);
      app.toast(added ? 'Favorilere eklendi ✓' : 'Favorilerden çıkarıldı');
      renderPage();
    });
    container.querySelector('#rd-copy')?.addEventListener('click', () => {
      app.copyText(`${law?.title || ''} (${law?.code || ''})\n${art.articleNumber}${art.title ? ' - ' + art.title : ''}\n\n${art.content}`, 'Madde metni kopyalandı ✓');
    });
    container.querySelector('#rd-speak')?.addEventListener('click', () => {
      voicePlayer.speak(art.id, buildSpeakableArticleText(art.articleNumber, art.title, art.content));
    });
    container.querySelector('#vb-toggle')?.addEventListener('click', () => voicePlayer.togglePauseResume());
    container.querySelector('#vb-speed')?.addEventListener('click', () => voicePlayer.cycleSpeed());
    container.querySelector('#vb-stop')?.addEventListener('click', () => voicePlayer.stop());

    const openJump = () => {
      app.openModal({
        title: `${law?.code || ''} — Madde Seç (${list.length})`,
        bodyHtml: `
          <input id="jump-filter" class="text-input" placeholder="Madde no veya başlık ara..." style="margin-bottom:10px" />
          <div id="jump-list" class="col">
            ${list.map((a, idx) => `
              <button class="chip ${idx === pageIdx ? 'selected' : ''}" style="justify-content:flex-start;width:100%" data-jidx="${idx}">
                <strong>${esc(a.articleNumber)}</strong> ${a.title ? `— ${esc(a.title.slice(0, 60))}` : ''}
              </button>`).join('')}
          </div>
        `,
        onMount: (mEl) => {
          const jInp = mEl.querySelector('#jump-filter');
          jInp?.addEventListener('input', () => {
            const q = normalizeTr(jInp.value);
            mEl.querySelectorAll('[data-jidx]').forEach((b) => {
              b.style.display = !q || normalizeTr(b.textContent).includes(q) ? '' : 'none';
            });
          });
          mEl.querySelectorAll('[data-jidx]').forEach((b) => {
            b.addEventListener('click', () => {
              pageIdx = Number(b.getAttribute('data-jidx'));
              app.closeModal();
              renderPage();
            });
          });
        },
      });
    };
    container.querySelector('#rd-jump')?.addEventListener('click', openJump);
    container.querySelector('#rd-jump-title')?.addEventListener('click', openJump);

    container.querySelector('#rd-add-note')?.addEventListener('click', () => {
      app.openModal({
        title: `${law?.code || ''} ${art.articleNumber} — Not Ekle`,
        bodyHtml: `
          <div class="stack-12">
            <select id="an-tag" class="select-input">
              <option value="Saha Uygulaması">Saha Uygulaması</option>
              <option value="Sınav Notu">Sınav Notu</option>
              <option value="Önemli">Önemli</option>
              <option value="Genel">Genel</option>
            </select>
            <textarea id="an-body" class="text-area" placeholder="Bu maddeyle ilgili kendi notunuzu yazın..."></textarea>
          </div>
        `,
        footerHtml: `<button class="btn btn-primary" id="an-save">Notu Kaydet</button>`,
        onMount: (mEl) => {
          mEl.querySelector('#an-save')?.addEventListener('click', () => {
            const content = mEl.querySelector('#an-body').value.trim();
            if (!content) return;
            store.userData.articleNotes.unshift({
              id: `an_${Date.now()}`,
              articleId: art.id,
              lawId,
              orderIndex: art.orderIndex,
              articleNumber: art.articleNumber,
              content,
              tag: mEl.querySelector('#an-tag').value,
              updatedAt: Date.now(),
            });
            saveUserData();
            app.closeModal();
            app.toast('Madde notu kaydedildi ✓');
            renderPage();
          });
        },
      });
    });

    container.querySelectorAll('[data-copy-note]').forEach((b) => {
      b.addEventListener('click', () => {
        const n = store.userData.articleNotes.find((x) => x.id === b.getAttribute('data-copy-note'));
        if (n) app.copyText(n.content, 'Not kopyalandı ✓');
      });
    });
    container.querySelectorAll('[data-del-note]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-del-note');
        store.userData.articleNotes = store.userData.articleNotes.filter((x) => x.id !== id);
        saveUserData();
        renderPage();
      });
    });

    container.querySelector('#rd-ai-sheet')?.addEventListener('click', () => {
      app.openModal({
        title: `AI Madde Analizi — ${law?.code || ''} ${art.articleNumber}`,
        bodyHtml: `
          <div class="chip-wrap" style="margin-bottom:12px">
            <button class="btn btn-tonal btn-sm" data-qa="SIMPLIFY">Sadeleştir &amp; Özetle</button>
            <button class="btn btn-tonal btn-sm" data-qa="POLICE_PRACTICE">Polis &amp; Amir Uygulaması</button>
            <button class="btn btn-tonal btn-sm" data-qa="EXAM_QUIZ">PAEM / Sınav Sorusu Üret</button>
            <button class="btn btn-tonal btn-sm" data-qa="CASE_EXAMPLE">Örnek Olay Senaryosu</button>
          </div>
          <div id="qa-result" class="card card-pad" style="min-height:110px">
            <span class="muted">Yukarıdan bir analiz türü seçin...</span>
          </div>
        `,
        onMount: (mEl) => {
          mEl.querySelectorAll('[data-qa]').forEach((b) => {
            b.addEventListener('click', async () => {
              const box = mEl.querySelector('#qa-result');
              box.innerHTML = `<div class="row"><div class="spinner" style="width:20px;height:20px"></div><span>Analiz hazırlanıyor...</span></div>`;
              const md = await runArticleQuickAction(law, art, b.getAttribute('data-qa'));
              box.innerHTML = renderRichMarkdown(md);
            });
          });
        },
      });
    });

    // Touch swipe support (left/right)
    const swipeEl = container.querySelector('#reader-swipe-area');
    let touchX = null;
    swipeEl?.addEventListener('touchstart', (e) => { touchX = e.changedTouches[0].clientX; }, { passive: true });
    swipeEl?.addEventListener('touchend', (e) => {
      if (touchX == null) return;
      const dx = e.changedTouches[0].clientX - touchX;
      if (dx < -70 && pageIdx < list.length - 1) { voicePlayer.stop(); pageIdx++; renderPage(); window.scrollTo(0, 0); }
      else if (dx > 70 && pageIdx > 0) { voicePlayer.stop(); pageIdx--; renderPage(); window.scrollTo(0, 0); }
      touchX = null;
    }, { passive: true });
  };

  renderPage();
}

export async function renderCuratedReaderScreen(container, app, collectionId, initialIndex = 0) {
  container.innerHTML = `<div class="loading-center"><div class="spinner"></div><p class="muted">Rehber akışı hazırlanıyor...</p></div>`;
  const topics = store.bundle?.guideTopics || [];
  let refs = [];
  let headerTitle = 'Polis & Amir Rehber Akışı';

  if (collectionId.startsWith('topic:')) {
    const tid = collectionId.slice(6);
    const topic = topics.find((t) => t.id === tid);
    if (topic) { refs = topic.refs; headerTitle = topic.title; }
  } else if (collectionId.startsWith('role:')) {
    const role = collectionId.slice(5);
    headerTitle = role === 'SUPERVISOR' ? 'Tüm Polis Amiri Maddeleri' : 'Tüm Polis Memuru Maddeleri';
    const seen = new Set();
    for (const t of topics.filter((x) => x.role === role)) {
      for (const r of t.refs) {
        const k = `${r.lawId}::${r.shortNumber}`;
        if (!seen.has(k)) { seen.add(k); refs.push(r); }
      }
    }
  }

  // Load all referenced articles
  const resolved = [];
  for (const r of refs) {
    const arts = await getLawArticles(r.lawId);
    const found = arts.find((a) => normalizeTr(a.shortNumber) === normalizeTr(r.shortNumber));
    if (found) resolved.push({ ref: r, law: getLawById(r.lawId), article: found });
  }
  if (!resolved.length) {
    container.innerHTML = `<p class="muted" style="padding:40px;text-align:center">Rehber maddeleri bulunamadı.</p>`;
    return;
  }

  let idx = Math.max(0, Math.min(Number(initialIndex) || 0, resolved.length - 1));
  const draw = () => {
    const cur = resolved[idx];
    const hl = getHighlight(cur.law.id, cur.article.shortNumber);
    container.innerHTML = `
      <header class="topbar">
        <div class="topbar-row">
          <button class="icon-btn" id="cr-back">${icon('arrowBack', 22)}</button>
          <div class="topbar-title-wrap">
            <h1 class="topbar-title">${esc(headerTitle)}</h1>
            <div class="topbar-subtitle">${idx + 1} / ${resolved.length} • ${esc(cur.ref.lawCode)} m.${esc(cur.ref.shortNumber)}</div>
          </div>
          <button class="btn btn-tonal btn-sm" id="cr-full">Tam Kanunda Aç</button>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.round(((idx + 1) / resolved.length) * 100)}%"></div></div>
      </header>
      <div class="page-pad stack-12" style="flex:1">
        <div class="row-between">
          ${lawBadge(`${cur.ref.lawCode} • ${cur.article.articleNumber}`, cur.law.accentHex)}
          <div class="row">
            <button class="btn btn-tonal btn-sm" id="cr-speak">${icon('volumeUp', 15)} Sesli Oku</button>
            <button class="icon-btn" id="cr-copy">${icon('copy', 18)}</button>
          </div>
        </div>
        <h2 style="margin:0">${esc(cur.article.title || cur.ref.label)}</h2>
        ${hl ? `<div class="puf-nokta-box"><div class="puf-nokta-label">★ ${esc(hl.shortTag)}</div><div>${esc(hl.guidanceNote)}</div></div>` : ''}
        <div class="card card-pad"><div class="reader-article-body">${esc(cur.article.content)}</div></div>
      </div>
      <div class="reader-bottom-bar">
        <button class="btn btn-tonal" id="cr-prev" ${idx <= 0 ? 'disabled' : ''}>${icon('arrowLeft', 18)} Önceki</button>
        <span class="muted fw-bold">${idx + 1} / ${resolved.length}</span>
        <button class="btn btn-tonal" id="cr-next" ${idx >= resolved.length - 1 ? 'disabled' : ''}>Sonraki ${icon('arrowRight', 18)}</button>
      </div>
    `;
    container.querySelector('#cr-back')?.addEventListener('click', () => { voicePlayer.stop(); app.back(); });
    container.querySelector('#cr-full')?.addEventListener('click', () => { voicePlayer.stop(); app.navigate(`reader/${cur.law.id}/${cur.article.orderIndex}?filter=all`); });
    container.querySelector('#cr-prev')?.addEventListener('click', () => { if (idx > 0) { voicePlayer.stop(); idx--; draw(); } });
    container.querySelector('#cr-next')?.addEventListener('click', () => { if (idx < resolved.length - 1) { voicePlayer.stop(); idx++; draw(); } });
    container.querySelector('#cr-speak')?.addEventListener('click', () => voicePlayer.speak(cur.article.id, buildSpeakableArticleText(cur.article.articleNumber, cur.article.title, cur.article.content)));
    container.querySelector('#cr-copy')?.addEventListener('click', () => app.copyText(`${cur.law.code} ${cur.article.articleNumber}\n${cur.article.title}\n\n${cur.article.content}`, 'Madde kopyalandı ✓'));
  };
  draw();
}

// ============================================================================
// 5. SearchScreen (exact mirror of SearchScreen.kt)
// ============================================================================
const searchUi = { query: '', lawId: null, onlyPolice: false, results: [] };

export function renderSearchScreen(container, app) {
  const quickSuggestions = [
    'PVSK 4/A', 'PVSK 16', '7068 8', '7068 15', 'CMK 119', 'Anayasa 137',
    'TCK 256', 'TCK 265', '2911 24', 'kanunsuz emir', 'disiplin zamanaşımı',
    'gözaltı süresi', 'önleme araması',
  ];

  let debounceTimer = null;

  const highlightTermsHtml = (text, terms) => {
    let safe = esc(text);
    for (const t of terms) {
      if (t.length < 2) continue;
      const re = new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
      safe = safe.replace(re, '<mark class="search-hl">$1</mark>');
    }
    return safe;
  };

  const drawResults = () => {
    const host = container.querySelector('#sr-results');
    if (!host) return;
    if (!searchUi.query.trim()) {
      host.innerHTML = `
        <div class="stack-12">
          <div style="font-size:16px;font-weight:700">Hızlı Aramalar ve Doğrudan Madde Erişimi</div>
          <div class="muted">Doğrudan 'PVSK 4/A', '7068 8', 'CMK 90' gibi kısaltmalar veya Türkçe anahtar kelimeler yazabilirsiniz.</div>
          <div class="chip-wrap">
            ${quickSuggestions.map((s) => `<button class="chip" data-qs="${esc(s)}">${esc(s)}</button>`).join('')}
          </div>
        </div>`;
      host.querySelectorAll('[data-qs]').forEach((b) => {
        b.addEventListener('click', () => {
          searchUi.query = b.getAttribute('data-qs');
          const inp = container.querySelector('#sr-input');
          if (inp) inp.value = searchUi.query;
          runSearch();
        });
      });
      return;
    }

    const visible = searchUi.onlyPolice
      ? searchUi.results.filter((r) => getHighlight(r.law.id, r.article.shortNumber))
      : searchUi.results;

    if (!visible.length) {
      host.innerHTML = `
        <div class="loading-center">
          <div class="fw-bold">"${esc(searchUi.query)}" için doğrudan madde eşleşmesi bulunamadı.</div>
          <button class="btn btn-primary" id="sr-ask-ai">${icon('sparkle', 16, '#fff')} Yapay Zekaya Sor</button>
        </div>`;
      host.querySelector('#sr-ask-ai')?.addEventListener('click', () => {
        store.pendingAiPrompt = searchUi.query;
        app.navigate('ai');
      });
      return;
    }

    const terms = tokenizeTr(searchUi.query, true);
    host.innerHTML = `
      <div class="row-between" style="margin-bottom:8px">
        <span class="muted" style="font-size:12px">${visible.length} sonuç bulundu</span>
        <button class="chip tonal" id="sr-ask-ai-top">${icon('sparkle', 14)} Yapay Zekaya Sor</button>
      </div>
      <div class="stack-12">
        ${visible.map((r) => {
          const hl = getHighlight(r.law.id, r.article.shortNumber);
          return `
            <div class="card card-pad" style="cursor:pointer;${hl ? `border-color:${hl.badgeHex}66` : ''}" data-open-sr="${r.law.id}::${r.article.orderIndex}">
              <div class="row-between">
                <div class="row" style="flex-wrap:wrap">
                  ${lawBadge(`${r.law.code} ${r.article.articleNumber}`, r.law.accentHex)}
                  ${hl ? lawBadge(hl.shortTag, hl.badgeHex) : ''}
                </div>
                <button class="icon-btn" style="width:30px;height:30px" data-copy-sr="${r.law.id}::${r.article.orderIndex}">${icon('copy', 15)}</button>
              </div>
              ${r.article.title ? `<div class="fw-bold" style="margin-top:6px">${highlightTermsHtml(r.article.title, terms)}</div>` : ''}
              <div class="muted" style="font-size:13px;margin-top:4px">${highlightTermsHtml(r.article.content.slice(0, 260), terms)}...</div>
            </div>`;
        }).join('')}
      </div>
    `;
    host.querySelector('#sr-ask-ai-top')?.addEventListener('click', () => {
      store.pendingAiPrompt = searchUi.query;
      app.navigate('ai');
    });
    host.querySelectorAll('[data-open-sr]').forEach((card) => {
      card.addEventListener('click', () => {
        const [lid, oidx] = card.getAttribute('data-open-sr').split('::');
        app.navigate(`reader/${lid}/${oidx}?filter=all`);
      });
    });
    host.querySelectorAll('[data-copy-sr]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const [lid, oidx] = btn.getAttribute('data-copy-sr').split('::');
        const hit = visible.find((x) => x.law.id === lid && String(x.article.orderIndex) === oidx);
        if (hit) app.copyText(`${hit.law.code} ${hit.article.articleNumber}\n${hit.article.title}\n\n${hit.article.content}`, 'Madde kopyalandı ✓');
      });
    });
  };

  const runSearch = async () => {
    const q = searchUi.query.trim();
    if (!q) { searchUi.results = []; drawResults(); return; }
    const host = container.querySelector('#sr-results');
    if (host) host.innerHTML = `<div class="loading-center"><div class="spinner"></div></div>`;
    searchUi.results = await searchAllArticles(q, searchUi.lawId, 60);
    drawResults();
  };

  container.innerHTML = `
    <header class="topbar">
      <div class="topbar-row">
        <button class="icon-btn" id="sr-drawer">${icon('menu', 22)}</button>
        <div class="topbar-title-wrap"><h1 class="topbar-title">Kapsamlı Mevzuat Arama</h1></div>
      </div>
    </header>
    <div class="page-pad stack-12">
      <div class="search-input-box">
        <span class="search-ico">${icon('search', 18)}</span>
        <input id="sr-input" class="text-input" value="${esc(searchUi.query)}" placeholder="Madde no veya konu (ör. PVSK 4/A, arama, 7068 8)..." />
        <button class="clear-btn" id="sr-clear">${icon('close', 16)}</button>
      </div>
      <div class="chip-row" style="padding:2px 0">
        <button class="chip ${searchUi.onlyPolice ? 'selected' : ''}" id="sr-police">${icon('shield', 14)} Polis &amp; Amir Kritik</button>
        <button class="chip ${searchUi.lawId === null ? 'selected' : ''}" data-slaw="">Tümü</button>
        ${store.catalog.map((l) => `<button class="chip ${searchUi.lawId === l.id ? 'selected' : ''}" data-slaw="${l.id}">${esc(l.code)}</button>`).join('')}
      </div>
      <div id="sr-results"></div>
    </div>
  `;

  container.querySelector('#sr-drawer')?.addEventListener('click', () => app.openDrawer());
  container.querySelector('#sr-input')?.addEventListener('input', (e) => {
    searchUi.query = e.target.value;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(runSearch, 200);
  });
  container.querySelector('#sr-clear')?.addEventListener('click', () => {
    searchUi.query = ''; searchUi.results = [];
    container.querySelector('#sr-input').value = '';
    drawResults();
  });
  container.querySelector('#sr-police')?.addEventListener('click', () => {
    searchUi.onlyPolice = !searchUi.onlyPolice;
    renderSearchScreen(container, app);
  });
  container.querySelectorAll('[data-slaw]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.getAttribute('data-slaw') || null;
      searchUi.lawId = searchUi.lawId === id ? null : id;
      renderSearchScreen(container, app);
    });
  });

  if (searchUi.query.trim()) runSearch();
  else drawResults();
}

// ============================================================================
// 6. CourtPrecedentsScreen & CourtPortalScreen (Verified Yargıtay & Danıştay)
// ============================================================================
const precUi = { tab: 'YARGITAY', query: '', topic: 'Tümü' };

function getPrecedentReading(p) {
  return p?.readingGuide || p?.readingText || '';
}

function getPrecedentCore(p) {
  return p?.decisionCore || p?.principle || '';
}

function getPrecedentRefs(p) {
  return p?.statuteRefs || p?.relatedLaws || [];
}

export function renderCourtPrecedentsScreen(container, app, preselectedId = null) {
  const all = store.precedents || [];
  const yCount = all.filter((p) => p.courtType === 'YARGITAY').length;
  const dCount = all.filter((p) => p.courtType === 'DANISTAY').length;

  if (preselectedId) {
    const found = all.find((p) => p.id === preselectedId);
    if (found) {
      precUi.tab = found.courtType;
      const listForCourt = all.filter((p) => p.courtType === found.courtType);
      setTimeout(() => openPrecedentDetailModal(found, app, listForCourt, () => draw()), 60);
    }
  }

  const draw = () => {
    const byCourt = all.filter((p) => p.courtType === precUi.tab);
    const topics = ['Tümü', ...new Set(byCourt.map((p) => p.topic))];
    if (!topics.includes(precUi.topic)) precUi.topic = 'Tümü';
    const q = normalizeTr(precUi.query);
    const filtered = byCourt.filter((p) => {
      if (precUi.topic !== 'Tümü' && p.topic !== precUi.topic) return false;
      if (!q) return true;
      const refsText = getPrecedentRefs(p).map((r) => r.label).join(' ');
      const kwText = (p.keywords || []).join(' ');
      return normalizeTr(`${p.title} ${p.chamber} ${p.caseCitation} ${p.topic} ${p.pufNokta} ${getPrecedentReading(p)} ${getPrecedentCore(p)} ${refsText} ${kwText}`).includes(q);
    });

    const savedId = store.userData?.lastPrecedentByCourt?.[precUi.tab] || '';
    const resumeItem = byCourt.find((p) => p.id === savedId) || null;
    const resumePos = resumeItem ? byCourt.indexOf(resumeItem) + 1 : 0;
    const readSet = new Set(store.userData?.readPrecedentIds || []);
    const readCountInCourt = byCourt.filter((p) => readSet.has(p.id)).length;

    container.innerHTML = `
      <header class="topbar">
        <div class="topbar-row">
          <button class="icon-btn" id="cp-back">${icon('arrowBack', 22)}</button>
          <div class="topbar-title-wrap">
            <h1 class="topbar-title">Yargıtay &amp; Danıştay Kararları</h1>
            <div class="topbar-subtitle">${all.length} Doğrulanmış Emsal Karar • Püf Noktalarıyla${readCountInCourt ? ` • ${readCountInCourt} Okundu` : ''}</div>
          </div>
        </div>
        <div class="tabs-bar">
          <button class="tab-btn ${precUi.tab === 'YARGITAY' ? 'active' : ''}" data-ptab="YARGITAY">Yargıtay Kararları (${yCount})</button>
          <button class="tab-btn ${precUi.tab === 'DANISTAY' ? 'active' : ''}" data-ptab="DANISTAY">Danıştay Kararları (${dCount})</button>
        </div>
      </header>

      <div class="page-pad stack-12">
        <div class="search-input-box">
          <span class="search-ico">${icon('search', 18)}</span>
          <input id="cp-search" class="text-input" value="${esc(precUi.query)}" placeholder="Karar no, daire, konu veya püf nokta ara (ör. 2013/9-610, 7068, arama)..." />
          ${precUi.query ? `<button class="clear-btn" id="cp-clear">${icon('close', 16)}</button>` : ''}
        </div>

        <div class="chip-row" style="padding:2px 0">
          ${topics.map((t) => {
            const cnt = t === 'Tümü' ? byCourt.length : byCourt.filter((x) => x.topic === t).length;
            return `<button class="chip ${precUi.topic === t ? 'selected' : ''}" data-ptopic="${esc(t)}">${esc(t)} (${cnt})</button>`;
          }).join('')}
        </div>

        ${resumeItem && !precUi.query ? `
          <button class="card card-pad row" id="cp-resume-card" style="background:color-mix(in srgb,var(--primary-container) 65%,transparent);border-color:color-mix(in srgb,var(--primary) 40%,transparent);text-align:left;width:100%">
            ${icon('history', 22, 'var(--primary)')}
            <div style="flex:1;min-width:0">
              <div style="font-size:12px;font-weight:800;color:var(--primary)">Kaldığın Yerden Devam Et (${resumePos} / ${byCourt.length})</div>
              <div style="font-size:12px;color:var(--on-primary-container);opacity:0.85">${esc(resumeItem.chamber)} • ${esc(resumeItem.caseCitation)}</div>
              <div style="font-size:14px;font-weight:700;color:var(--on-primary-container);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(resumeItem.title)}</div>
            </div>
            ${icon('arrowRight', 20, 'var(--primary)')}
          </button>
        ` : ''}

        <div class="muted" style="font-size:12px">${filtered.length} doğrulanmış karar gösteriliyor • Karar numarasına tıklayarak resmî portalda açabilirsiniz</div>

        <div class="stack-12">
          ${filtered.map((p) => {
            const accent = p.topicAccentHex || (p.courtType === 'YARGITAY' ? '#1D4ED8' : '#7C3AED');
            const isRead = readSet.has(p.id);
            const refs = getPrecedentRefs(p);
            return `
            <div class="card card-pad stack-12" style="cursor:pointer;${isRead ? 'border-color:color-mix(in srgb,var(--primary) 40%,var(--outline))' : ''}" data-pid="${esc(p.id)}">
              <div class="row-between" style="flex-wrap:wrap">
                <div class="row" style="flex-wrap:wrap">
                  ${lawBadge(p.chamber, accent)}
                  <button class="citation-pill" data-portal-id="${esc(p.id)}" title="Resmî Portalda Aç">${esc(p.caseCitation)} ↗</button>
                </div>
                ${isRead ? `<span class="chip tonal" style="padding:2px 8px;font-size:11px">✓ Okundu</span>` : ''}
              </div>
              <div>
                <div style="font-size:11px;font-weight:700;color:${accent}">${esc(p.topic)}</div>
                <div style="font-size:15.5px;font-weight:700;margin-top:2px">${esc(p.title)}</div>
              </div>
              <div class="puf-nokta-box">
                <div class="puf-nokta-label">★ PÜF NOKTA</div>
                <div style="font-size:13px;font-weight:600">${esc(p.pufNokta)}</div>
              </div>
              <div>
                <div style="font-size:11px;font-weight:800;color:var(--primary);margin-bottom:3px">KARARIN OKUNUŞU &amp; UYGULAMA:</div>
                <div style="font-size:13px;line-height:1.55">${renderHighlightedReading(getPrecedentReading(p))}</div>
              </div>
              ${refs.length ? `
                <div class="chip-wrap">
                  ${refs.slice(0, 4).map((r) => `<button class="chip" style="padding:3px 8px;font-size:11px" data-card-statute="${r.lawId}::${esc(r.shortNumber || '')}">${icon('book', 12)} ${esc(r.label)}</button>`).join('')}
                </div>
              ` : ''}
            </div>`;
          }).join('')}
        </div>
      </div>
    `;

    container.querySelector('#cp-back')?.addEventListener('click', () => app.back());
    container.querySelector('#cp-resume-card')?.addEventListener('click', () => {
      if (resumeItem) openPrecedentDetailModal(resumeItem, app, byCourt, () => draw());
    });
    container.querySelectorAll('[data-ptab]').forEach((b) => {
      b.addEventListener('click', () => { precUi.tab = b.getAttribute('data-ptab'); precUi.topic = 'Tümü'; draw(); });
    });
    const inp = container.querySelector('#cp-search');
    inp?.addEventListener('input', (e) => {
      precUi.query = e.target.value; draw();
      const next = container.querySelector('#cp-search');
      if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
    });
    container.querySelector('#cp-clear')?.addEventListener('click', () => { precUi.query = ''; draw(); });
    container.querySelectorAll('[data-ptopic]').forEach((b) => {
      b.addEventListener('click', () => { precUi.topic = b.getAttribute('data-ptopic'); draw(); });
    });
    container.querySelectorAll('[data-portal-id]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = all.find((x) => x.id === b.getAttribute('data-portal-id'));
        if (item) {
          recordPrecedentReading(item);
          openCourtPortalRoute(app, item.courtType, item.chamber, item.caseCitation, item.title);
        }
      });
    });
    container.querySelectorAll('[data-card-statute]').forEach((b) => {
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        const [lid, sn] = b.getAttribute('data-card-statute').split('::');
        if (sn) {
          const idx = await findArticleOrderIndex(lid, sn);
          app.navigate(idx != null ? `reader/${lid}/${idx}?filter=all` : `law/${lid}`);
        } else {
          app.navigate(`law/${lid}`);
        }
      });
    });
    container.querySelectorAll('[data-pid]').forEach((c) => {
      c.addEventListener('click', () => {
        const item = all.find((x) => x.id === c.getAttribute('data-pid'));
        if (item) openPrecedentDetailModal(item, app, filtered.length ? filtered : byCourt, () => draw());
      });
    });
  };
  draw();
}

export function openPrecedentDetailModal(p, app, navList = null, onStateUpdated = null) {
  recordPrecedentReading(p);
  if (typeof onStateUpdated === 'function') onStateUpdated();

  const shortCourt = p.courtType === 'DANISTAY' ? 'Danıştay' : 'Yargıtay';
  const accent = p.topicAccentHex || (p.courtType === 'YARGITAY' ? '#1D4ED8' : '#7C3AED');
  const reading = getPrecedentReading(p);
  const core = getPrecedentCore(p);
  const refs = getPrecedentRefs(p);
  const list = Array.isArray(navList) && navList.length ? navList : (store.precedents || []).filter((x) => x.courtType === p.courtType);
  const curIdx = list.findIndex((x) => x.id === p.id);
  const prevItem = curIdx > 0 ? list[curIdx - 1] : null;
  const nextItem = curIdx >= 0 && curIdx < list.length - 1 ? list[curIdx + 1] : null;

  app.openModal({
    title: `${p.chamber} • ${p.caseCitation}`,
    bodyHtml: `
      <div class="stack-12">
        <div class="row-between" style="flex-wrap:wrap">
          ${lawBadge(p.topic, accent)}
          ${curIdx >= 0 ? `<span class="muted fw-bold" style="font-size:12px">Karar ${curIdx + 1} / ${list.length}</span>` : ''}
        </div>
        <h3 style="margin:0;font-size:17px">${esc(p.title)}</h3>
        <div class="puf-nokta-box">
          <div class="puf-nokta-label">★ PÜF NOKTA (SAHA &amp; SAVUNMA ALTIN KURALI)</div>
          <div style="font-weight:700">${esc(p.pufNokta)}</div>
        </div>
        <div class="card card-pad">
          <div class="fw-bold" style="color:var(--primary);margin-bottom:6px;font-size:13px">KARARIN OKUNUŞU (SAHA &amp; UYGULAMA ANLAMI)</div>
          <div style="line-height:1.65">${renderHighlightedReading(reading)}</div>
        </div>
        <div class="card card-pad" style="background:var(--surface-variant)">
          <div class="fw-bold" style="color:${accent};margin-bottom:6px;font-size:13px">KARARDAN ÖNEMLİ İLKE &amp; HUKUKÎ GEREKÇE</div>
          <div style="line-height:1.65">${renderHighlightedReading(core)}</div>
        </div>
        ${refs.length ? `
          <div>
            <div class="field-label" style="margin-bottom:6px">İLGİLİ MEVZUAT MADDELERİ (DOĞRUDAN AÇ)</div>
            <div class="chip-wrap">
              ${refs.map((r) => `<button class="chip tonal" data-rlaw="${r.lawId}::${esc(r.shortNumber || '')}">${icon('book', 13)} ${esc(r.label)} →</button>`).join('')}
            </div>
          </div>
        ` : ''}
        <div class="row-between" style="padding-top:6px;border-top:1px solid var(--outline)">
          <button class="btn btn-outlined btn-sm" id="pd-prev" ${!prevItem ? 'disabled' : ''}>${icon('arrowLeft', 15)} Önceki Karar</button>
          <span class="muted" style="font-size:12px">${curIdx >= 0 ? `${curIdx + 1} / ${list.length}` : ''}</span>
          <button class="btn btn-primary btn-sm" id="pd-next" ${!nextItem ? 'disabled' : ''}>Sonraki Karar ${icon('arrowRight', 15, '#fff')}</button>
        </div>
      </div>
    `,
    footerHtml: `
      <button class="btn btn-outlined btn-sm" id="pd-copy">${icon('copy', 15)} Kararı Kopyala</button>
      <button class="btn btn-outlined btn-sm" id="pd-web">Web'de Ara ↗</button>
      <button class="btn btn-primary btn-sm" id="pd-portal">Resmî ${shortCourt} Portalında Aç ↗</button>
    `,
    onMount: (mEl) => {
      mEl.querySelector('#pd-prev')?.addEventListener('click', () => {
        if (prevItem) openPrecedentDetailModal(prevItem, app, list, onStateUpdated);
      });
      mEl.querySelector('#pd-next')?.addEventListener('click', () => {
        if (nextItem) openPrecedentDetailModal(nextItem, app, list, onStateUpdated);
      });
      mEl.querySelector('#pd-copy')?.addEventListener('click', () => {
        app.copyText(
          `${p.chamber} (${p.caseCitation})\nKonu: ${p.topic}\nBaşlık: ${p.title}\n\nPÜF NOKTA: ${p.pufNokta}\n\nKARARIN OKUNUŞU:\n${reading.replace(/==/g, '')}\n\nKARARDAN ÖNEMLİ İLKE:\n${core.replace(/==/g, '')}`,
          'Karar özeti kopyalandı ✓'
        );
      });
      mEl.querySelector('#pd-web')?.addEventListener('click', () => {
        window.open(decisionWebSearchUrl(p.chamber, p.caseCitation), '_blank', 'noopener');
      });
      mEl.querySelector('#pd-portal')?.addEventListener('click', () => {
        app.closeModal();
        openCourtPortalRoute(app, p.courtType, p.chamber, p.caseCitation, p.title);
      });
      mEl.querySelectorAll('[data-rlaw]').forEach((b) => {
        b.addEventListener('click', async () => {
          const [lid, sn] = b.getAttribute('data-rlaw').split('::');
          app.closeModal();
          if (sn) {
            const idx = await findArticleOrderIndex(lid, sn);
            app.navigate(idx != null ? `reader/${lid}/${idx}?filter=all` : `law/${lid}`);
          } else {
            app.navigate(`law/${lid}`);
          }
        });
      });
    },
  });
}

export function openCourtPortalRoute(app, courtType, chamber, citation, title = '') {
  const q = new URLSearchParams({ court: courtType, chamber, citation, title });
  app.navigate(`court_portal?${q.toString()}`);
}

export function renderCourtPortalScreen(container, app, params) {
  const courtType = params.get('court') === 'DANISTAY' ? 'DANISTAY' : 'YARGITAY';
  const shortCourt = courtType === 'DANISTAY' ? 'Danıştay' : 'Yargıtay';
  const chamber = params.get('chamber') || shortCourt;
  const citation = params.get('citation') || '';
  const title = params.get('title') || '';
  const parsed = parseCaseNumbers(citation);
  const portalUrl = officialPortalUrl(courtType);

  container.innerHTML = `
    <header class="topbar">
      <div class="topbar-row">
        <button class="icon-btn" id="portal-back">${icon('arrowBack', 22)}</button>
        <div class="topbar-title-wrap">
          <h1 class="topbar-title">Resmî ${shortCourt} Karar Portalı</h1>
          <div class="topbar-subtitle">${esc(chamber)} • ${esc(citation)}</div>
        </div>
      </div>
    </header>
    <div class="page-pad stack-12">
      <div class="card card-pad stack-12" style="background:color-mix(in srgb,var(--primary-container) 50%,transparent);border-color:color-mix(in srgb,var(--primary) 35%,transparent)">
        ${title ? `<div class="fw-bold" style="font-size:15px">${esc(title)}</div>` : ''}
        <div style="font-size:13.5px">
          Resmî <strong>${shortCourt}</strong> karar arama portalı (<code>${esc(portalUrl)}</code>) güvenlik (X-Frame / CSP) politikaları nedeniyle tarayıcıda doğrudan yeni sekmede açılır. Aşağıdaki tek dokunuş butonlarıyla Esas ve Karar numaralarını kopyalayıp resmî portalda anında sorgulayabilirsiniz.
        </div>
        <div class="chip-wrap">
          ${parsed.esasYil && parsed.esasNo ? `<button class="chip tonal" id="cp-esas">${icon('copy', 14)} Esas: ${parsed.esasYil}/${parsed.esasNo}</button>` : ''}
          ${parsed.kararYil && parsed.kararNo ? `<button class="chip tonal" id="cp-karar">${icon('copy', 14)} Karar: ${parsed.kararYil}/${parsed.kararNo}</button>` : ''}
          <button class="chip" id="cp-full-cit">${icon('copy', 14)} Tam Künye Kopyala</button>
        </div>
        <div class="row" style="flex-wrap:wrap">
          <a class="btn btn-primary" href="${portalUrl}" target="_blank" rel="noopener noreferrer">Resmî ${shortCourt} Portalını Aç ↗</a>
          <a class="btn btn-outlined" href="${decisionWebSearchUrl(chamber, citation)}" target="_blank" rel="noopener noreferrer">Web'de Karar Metnini Ara ↗</a>
        </div>
      </div>
      <div class="card card-pad">
        <div class="fw-bold" style="margin-bottom:6px">Resmî Portalda Hızlı Bulma Adımları:</div>
        <ol style="margin:0;padding-left:18px;line-height:1.7">
          <li><strong>Resmî ${shortCourt} Portalını Aç ↗</strong> düğmesine tıklayın.</li>
          <li>Açılan sayfada <strong>Detaylı Arama</strong> sekmesine geçin.</li>
          <li>Esas Numarası alanına <strong>${esc(parsed.esasYil || '—')} / ${esc(parsed.esasNo || '—')}</strong>, Karar Numarası alanına <strong>${esc(parsed.kararYil || '—')} / ${esc(parsed.kararNo || '—')}</strong> yazıp <strong>Sorgula</strong>'ya basın.</li>
        </ol>
      </div>
    </div>
  `;

  container.querySelector('#portal-back')?.addEventListener('click', () => app.back());
  container.querySelector('#cp-esas')?.addEventListener('click', () => app.copyText(`${parsed.esasYil}/${parsed.esasNo}`, `Esas No kopyalandı: ${parsed.esasYil}/${parsed.esasNo}`));
  container.querySelector('#cp-karar')?.addEventListener('click', () => app.copyText(`${parsed.kararYil}/${parsed.kararNo}`, `Karar No kopyalandı: ${parsed.kararYil}/${parsed.kararNo}`));
  container.querySelector('#cp-full-cit')?.addEventListener('click', () => app.copyText(`${chamber} ${citation}`, 'Karar künyesi kopyalandı ✓'));
}
