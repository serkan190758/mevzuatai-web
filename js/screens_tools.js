// Tool, AI, Official Writing & Settings Screens (1-to-1 mirror of Android):
// AiAssistantScreen, PoliceGuideScreen, SupervisorHandbookScreen, FieldChecklistsScreen,
// DisciplineReportScreen, IncidentWorkflowScreen, BookmarksScreen, PdfUpdateScreen, SettingsScreen

import {
  store,
  normalizeTr,
  getLawById,
  getLawArticles,
  findArticleOrderIndex,
  getCredential,
  getConfiguredProviders,
  getAllSkills,
  formatNameWithSicil,
  formatSingleSignatureBlock,
  normalizeSicilsInText,
  formatTodayTr,
  formatNowTimeTr,
  saveSettings,
  saveUserData,
  exportSettingsBackupJson,
  importSettingsBackupJson,
  exportAllNotesMarkdown,
  rebuildCatalog,
} from './state.js';
import { icon, esc, lawBadge, renderRichMarkdown } from './icons.js';
import {
  askLegalAssistant,
  suggest7068Clauses,
  formatOfficialDocumentWithAi,
  fetchLiveGeminiModels,
  testProviderConnection,
  detectCaseCitationsInText,
} from './ai_engine.js';
import {
  parse7068ClausesFromLawText,
  evaluate7068DisciplineMulti,
  buildOfflineOfficialDocument,
  renderA4Html,
  printOfficialA4Pdf,
  downloadOfficialDocx,
} from './doc_export.js';
import { openCourtPortalRoute } from './screens_core.js';

// Shared A4 Official Document Preview Modal
function openA4PreviewModal(app, title, bodyText) {
  app.openModal({
    title: `A4 Resmî Belge Önizleme (2020 CK: 2646 — Times New Roman 12pt)`,
    bodyHtml: `<div class="a4-paper">${renderA4Html(bodyText)}</div>`,
    footerHtml: `
      <button class="btn btn-outlined btn-sm" id="a4-copy">${icon('copy', 15)} Kopyala</button>
      <button class="btn btn-outlined btn-sm" id="a4-pdf">${icon('pdfDoc', 15)} PDF Yazdır / Kaydet</button>
      <button class="btn btn-primary btn-sm" id="a4-docx">${icon('download', 15, '#fff')} Word (.docx) İndir</button>
    `,
    onMount: (mEl) => {
      mEl.querySelector('#a4-copy')?.addEventListener('click', () => app.copyText(bodyText, 'Belge metni kopyalandı ✓'));
      mEl.querySelector('#a4-pdf')?.addEventListener('click', () => printOfficialA4Pdf(title, bodyText));
      mEl.querySelector('#a4-docx')?.addEventListener('click', () => {
        downloadOfficialDocx(title, bodyText);
        app.toast('Word (.docx) dosyası indirildi ✓');
      });
    },
  });
}

// Helper for `?` Field Help Guide input row (mirrors HelpOutlinedTextField.kt)
const HELP_GUIDES = {
  unit: { title: 'Birim / Makam Başlığı', what: 'Rapor veya tutanağın düzenlendiği emniyet birimi.', how: 'İl/İlçe Emniyet Müdürlüğü ve Şube/Polis Merkezi Amirliği adını yazın.', example: 'Ankara İl Emniyet Müdürlüğü Çankaya Polis Merkezi Amirliği', legalNote: 'RAPOR ve TUTANAK çıktılarında üstte T.C. anteti basılmaz; yalnızca ÜST YAZI çıktısında T.C. anteti kullanılır (CK: 2646).' },
  date: { title: 'Tarih', what: 'Olayın veya belgenin düzenlenme tarihi.', how: 'GG.AA.YYYY biçiminde noktalı yazın; tek dokunuş "Bugün" butonunu kullanabilirsiniz.', example: '30.12.2026', legalNote: '2020 Resmî Yazışma Yönetmeliği m.12 gereğince tarih gg.aa.yyyy formatında noktalı yazılır.' },
  time: { title: 'Başlama / Bitiş Saati', what: 'İşlemin başlama ve bitiş saati.', how: '24 saat esasına göre HH:mm biçiminde yazın.', example: '21:15 – 21:45', legalNote: 'Arama, yakalama ve elkoyma tutanaklarında başlama ve bitiş saati zorunludur (AÖAY m.10, CMK m.91).' },
  subject: { title: 'Konu', what: 'Belgenin kısa, net ve öz konusu.', how: 'Kelimelerin baş harfleri büyük yazılır; sonuna nokta veya noktalama işareti konulmaz.', example: 'Görev Yerinden İzinsiz Ayrılma Hakkında Durum Bildirim Raporu', legalNote: '2020 Resmî Yazışma Yönetmeliği m.13 gereğince konu satırının sonuna noktalama işareti konulmaz.' },
  personnel: { title: 'İlgili Personel (Ad Soyad & Sicil)', what: 'Hakkında rapor düzenlenen personelin adı, soyadı ve sicil numarası.', how: 'Sicil numarası boşluksuz yazılır; sistem otomatik olarak "Ad SOYAD (123456)" formatına çevirir.', example: 'Ahmet YILMAZ (345678)', legalNote: 'CK: 2646 m.17/2 gereğince ad ilk harf büyük, SOYADI TAMAMI BÜYÜK ve EGM kuralınca sicil parantez içinde bitişik yazılır.' },
  narrative: { title: 'Somut Olay ve Tespitler', what: 'Olayın yer, tarih, saat, şahıslar ve maddi bulgularla objektif anlatımı.', how: 'Kişisel yorum yerine görülen, tespit edilen ve tutanağa geçen somut vakaları geçmiş zamanla yazın.', example: '30.12.2026 günü saat 21:15 sıralarında yapılan denetimde...', legalNote: 'Tutanak ve raporlarda öğretici ders notu cümleleri yer almaz; yalnızca somut vakalar ve yasal dayanaklar yazılır.' },
  parties: { title: 'Taraflar / Hazır Bulunanlar / Tanıklar', what: 'Şüpheli, müşteki, zilyet ve arama tanıklarının kimlik bilgileri.', how: 'Ad Soyad, T.C. No ve sıfatını satır satır yazın.', example: 'Şüpheli: Ali DEMİR (T.C: ...) | Tanık 1: ...', legalNote: 'Konut/işyeri aramasında C. Savcısı yoksa ihtiyar heyetinden veya komşulardan 2 kişi bulundurulması zorunludur (CMK m.119/4).' },
  evidence: { title: 'Elkonulan Eşya / Deliller', what: 'Suç eşyası veya maddi delillerin ayırt edici özellikleri.', how: 'Cinsi, adedi, seri/IMEI no, daralı ağırlık ve mühür numarasını eksiksiz yazın.', example: '1 adet 9mm tabanca (Seri: ...), 12 adet fişek, Mühür No: 44102', legalNote: 'Suç Eşyası Yönetmeliği m.4–9 ve CMK m.123, 127 uyarınca ayırt edici özellik ve mühür no zorunludur.' },
};

function helpFieldHtml({ id, label, value = '', placeholder = '', helpKey = 'narrative', multiline = false, quickBtn = '' }) {
  return `
    <div class="field-wrap">
      <div class="field-label-row">
        <label class="field-label" for="${id}">${esc(label)}</label>
        ${quickBtn}
      </div>
      <div class="input-row">
        <button type="button" class="help-q-btn" data-help="${helpKey}" title="Alan Rehberi">?</button>
        ${multiline
          ? `<textarea id="${id}" class="text-area" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
          : `<input id="${id}" class="text-input" value="${esc(value)}" placeholder="${esc(placeholder)}" />`}
      </div>
    </div>
  `;
}

// ============================================================================
// 1. AiAssistantScreen (Two-Mode Legal Assistant: CHAT + CASE_ANALYSIS)
// ============================================================================
const aiUi = {
  activeSessionId: null,
  mode: 'CHAT',
  caseFocus: 'FULL',
  lawIdFilter: null,
  compareMulti: false,
  showSearch: false,
  searchQuery: '',
  isThinking: false,
};

function ensureChatSession() {
  if (!store.userData.chatSessions.length) {
    const s = { id: `chat_${Date.now()}`, title: 'Yeni Sohbet', mode: 'CHAT', lawIdFilter: null, updatedAt: Date.now(), messages: [] };
    store.userData.chatSessions.unshift(s);
    saveUserData();
  }
  if (!aiUi.activeSessionId || !store.userData.chatSessions.some((s) => s.id === aiUi.activeSessionId)) {
    const first = store.userData.chatSessions[0];
    aiUi.activeSessionId = first.id;
    aiUi.mode = first.mode || 'CHAT';
    aiUi.lawIdFilter = first.lawIdFilter || null;
  }
  return store.userData.chatSessions.find((s) => s.id === aiUi.activeSessionId);
}

export function renderAiAssistantScreen(container, app) {
  let session = ensureChatSession();
  const configured = getConfiguredProviders();
  const activeProv = store.settings.activeProvider;
  const activeCred = getCredential(activeProv);

  if (store.pendingAiPrompt) {
    const p = store.pendingAiPrompt;
    store.pendingAiPrompt = '';
    const ns = { id: `chat_${Date.now()}`, title: p.slice(0, 36), mode: 'CHAT', lawIdFilter: null, updatedAt: Date.now(), messages: [] };
    store.userData.chatSessions.unshift(ns);
    aiUi.activeSessionId = ns.id;
    aiUi.mode = 'CHAT';
    aiUi.lawIdFilter = null;
    session = ns;
    saveUserData();
    setTimeout(() => sendPrompt(p), 50);
  }

  const starterPrompts = aiUi.mode === 'CHAT'
    ? [
        'Anayasa m.19 (kişi hürriyeti ve güvenliği) ile m.36 (hak arama ve savunma hakkı) kapsamı nedir?',
        'PVSK Madde 4/A kapsamında durdurma, kimlik sorma ve kaba üst araması şartları nelerdir?',
        '7068 sayılı Kanuna göre disiplin cezaları, tekerrür ve zamanaşımı süreleri nelerdir?',
        'Konut, işyeri ve araç aramasında kolluk amirinin yazılı emir yetki sınırı nedir (CMK 119)?',
      ]
    : [
        'Görev sırasında şahıs kimlik vermeyip hakaret etti ve elini cebine attı. Hangi mevzuatlar uygulanır, olası yaptırımlar nelerdir ve nasıl savunma/tutanak hazırlamalıyım?',
        'Hakkımda 7068 kapsamında görev yerinden izinsiz ayrılma iddiasıyla disiplin soruşturması açıldı, geçmiş sicilim temiz. Olası ceza, zamanaşımı ve yazılı savunma taslağı hazırlar mısın?',
        'Gece vakti konut aramasında savcıya ulaşılamadığı için kolluk amiri yazılı emriyle girilmiş. Bu işlem hukuka uygun mu, hangi yaptırımlar doğar, nasıl savunma yapılabilir?',
      ];

  const caseFollowUps = [
    { label: 'Yazılı Savunma Taslağı Yaz', focus: 'DEFENSE', prompt: 'Bu olay örgüsüne göre doğrudan sunulabilecek resmi yazılı savunma dilekçesi taslağı hazırla.' },
    { label: 'Olası Ceza & Yaptırımları Listele', focus: 'SANCTIONS', prompt: 'Bu olaydaki olası TCK, 7068 disiplin ve idarî yaptırımları alt-üst sınırlarıyla ve zamanaşımıyla çıkar.' },
    { label: 'Adım Adım Ne Yapmalıyım?', focus: 'ACTION_PLAN', prompt: 'Şu andan itibaren dakika dakika / gün gün hangi işlemleri yapmalı ve hangi sürelere dikkat etmeliyim?' },
  ];

  async function sendPrompt(rawText, focusOverride = null) {
    const clean = String(rawText || '').trim();
    if (!clean || aiUi.isThinking) return;
    if (focusOverride) aiUi.caseFocus = focusOverride;
    aiUi.isThinking = true;
    session = ensureChatSession();
    session.mode = aiUi.mode;
    session.lawIdFilter = aiUi.lawIdFilter;
    if (session.title === 'Yeni Sohbet') session.title = clean.slice(0, 40);
    const history = [...session.messages];
    session.messages.push({ id: `m_${Date.now()}`, role: 'user', text: clean, createdAt: Date.now() });
    session.updatedAt = Date.now();
    saveUserData();
    draw();

    const res = await askLegalAssistant({
      query: clean,
      mode: aiUi.mode,
      lawIdFilter: aiUi.lawIdFilter,
      history,
      compareAllConfigured: aiUi.compareMulti && configured.length >= 2,
      caseFocus: aiUi.caseFocus,
    });
    session.messages.push({
      id: `m_${Date.now() + 1}`,
      role: 'assistant',
      text: res.answer,
      citations: res.citations,
      createdAt: Date.now(),
    });
    session.updatedAt = Date.now();
    aiUi.isThinking = false;
    saveUserData();
    draw();
  }

  function draw() {
    session = ensureChatSession();
    const visibleMsgs = (!aiUi.showSearch || !aiUi.searchQuery.trim())
      ? session.messages
      : session.messages.filter((m) => normalizeTr(m.text).includes(normalizeTr(aiUi.searchQuery)));

    container.innerHTML = `
      <header class="topbar">
        <div class="topbar-row">
          <button class="icon-btn" id="ai-drawer">${icon('menu', 22)}</button>
          <div class="topbar-title-wrap">
            <h1 class="topbar-title">Hukuk Asistanı</h1>
            <div class="topbar-subtitle">${configured.length ? `${esc(activeProv)} • ${esc(activeCred.model)}` : 'Çevrimdışı Mevzuat Belleği (API eklemek için Ayarlar)'}</div>
          </div>
          <button class="icon-btn" id="ai-search-toggle" title="Sohbette Ara">${icon('search', 19)}</button>
          <button class="icon-btn" id="ai-sessions-btn" title="Sohbetler">${icon('history', 19)}</button>
          <button class="icon-btn" id="ai-new-chat" title="Yeni Sohbet">${icon('add', 20)}</button>
        </div>

        <!-- 2 Modes Tabs: Mod 1 Mevzuat Talebi | Mod 2 Olay Örgüsü & Savunma -->
        <div class="tabs-bar">
          <button class="tab-btn ${aiUi.mode === 'CHAT' ? 'active' : ''}" data-aimode="CHAT">Mod 1: Mevzuat Talebi</button>
          <button class="tab-btn ${aiUi.mode === 'CASE_ANALYSIS' ? 'active' : ''}" data-aimode="CASE_ANALYSIS">Mod 2: Olay Örgüsü &amp; Savunma</button>
        </div>

        ${aiUi.showSearch ? `
          <div style="padding:8px 14px;background:var(--surface-variant)">
            <input id="ai-inchat-q" class="text-input" value="${esc(aiUi.searchQuery)}" placeholder="Bu sohbette ara..." />
          </div>
        ` : ''}

        ${aiUi.mode === 'CASE_ANALYSIS' ? `
          <div class="chip-row" style="background:color-mix(in srgb,var(--secondary-container) 45%,transparent)">
            ${[
              ['FULL', 'Tam Analiz'],
              ['DEFENSE', 'Savunma Hazırla'],
              ['SANCTIONS', 'Yaptırım & Mevzuat'],
              ['ACTION_PLAN', 'Ne Yapılmalı?'],
            ].map(([k, lbl]) => `<button class="chip ${aiUi.caseFocus === k ? 'selected' : ''}" data-cfocus="${k}">${lbl}</button>`).join('')}
          </div>
        ` : ''}

        <div class="chip-row" style="padding:5px 12px">
          <button class="chip ${aiUi.lawIdFilter === null ? 'selected' : ''}" data-ailaw="">Tüm 60 Mevzuat</button>
          ${store.catalog.slice(0, 14).map((l) => `<button class="chip ${aiUi.lawIdFilter === l.id ? 'selected' : ''}" data-ailaw="${l.id}">${esc(l.code)}</button>`).join('')}
          ${configured.length >= 2 ? `<button class="chip ${aiUi.compareMulti ? 'gold' : ''}" id="ai-compare-toggle">${aiUi.compareMulti ? '✓ Çoklu Model Karşılaştır' : 'Çoklu Model Karşılaştır'}</button>` : ''}
        </div>
      </header>

      <div class="chat-messages" id="ai-msg-list">
        ${!visibleMsgs.length ? `
          <div class="card card-pad stack-12" style="max-width:780px;margin:8px auto;width:100%">
            <div class="row">
              ${icon('sparkle', 22, 'var(--primary)')}
              <div>
                <div class="fw-bold" style="font-size:15px">${aiUi.mode === 'CASE_ANALYSIS' ? 'Mod 2: Olay Örgüsü Anlat — Yaptırım, Mevzuat ve Savunma Al' : 'Mod 1: 60 Resmî Mevzuat İçinden Doğrudan Talep Et'}</div>
                <div class="muted" style="font-size:12.5px">${aiUi.mode === 'CASE_ANALYSIS'
                  ? 'Yaşadığınız veya incelediğiniz olayı ayrıntılı anlatın; mevzuat karşılıklarını, olası ceza/disiplin/idarî yaptırımları, yapılması gerekenleri ve yazılı savunma taslağını çıkarayım.'
                  : 'Madde, yetki sınırı, yasal süre, karşılaştırma veya PAEM sınav sorusu sorabilirsiniz.'}</div>
              </div>
            </div>
            <div class="col">
              ${starterPrompts.map((sp) => `<button class="card card-pad" style="text-align:left;background:var(--surface-variant);font-size:13px" data-starter="${esc(sp)}">${esc(sp)}</button>`).join('')}
            </div>
          </div>
        ` : visibleMsgs.map((m) => {
          const detectedCases = m.role === 'assistant' ? detectCaseCitationsInText(m.text) : [];
          return `
            <div class="chat-bubble ${m.role}">
              ${m.role === 'user'
                ? `<div style="white-space:pre-wrap">${esc(m.text)}</div>`
                : `
                  <div class="row-between" style="margin-bottom:6px">
                    <span class="muted" style="font-size:11px;font-weight:700">${icon('sparkle', 13, 'var(--primary)')} MevzuatAI</span>
                    <button class="icon-btn" style="width:28px;height:28px" data-copy-msg="${m.id}" title="Yanıtı Kopyala">${icon('copy', 15)}</button>
                  </div>
                  ${renderRichMarkdown(m.text)}
                  ${(m.citations || []).length ? `
                    <div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--outline)">
                      <div class="field-label" style="margin-bottom:5px">DAYANAK MADDELER (DOĞRUDAN AÇ)</div>
                      <div class="chip-wrap">
                        ${m.citations.slice(0, 6).map((c) => `<button class="chip tonal" data-open-cit="${c.lawId}::${c.orderIndex}">${esc(c.lawCode)} ${esc(c.articleNumber)}</button>`).join('')}
                      </div>
                    </div>
                  ` : ''}
                  ${detectedCases.length ? `
                    <div style="margin-top:8px">
                      <div class="field-label" style="margin-bottom:5px">TESPİT EDİLEN YARGITAY / DANIŞTAY KARARLARI</div>
                      <div class="chip-wrap">
                        ${detectedCases.map((dc) => `<button class="citation-pill" data-case-match="${esc(dc.matchedPrecedentId || '')}" data-case-court="${dc.courtType}" data-case-chamber="${esc(dc.chamber)}" data-case-cit="${esc(dc.citation)}">${esc(dc.chamber)} ${esc(dc.citation)} ↗</button>`).join('')}
                      </div>
                    </div>
                  ` : ''}
                `}
            </div>
          `;
        }).join('')}

        ${aiUi.mode === 'CASE_ANALYSIS' && session.messages.length && !aiUi.isThinking ? `
          <div class="chip-wrap" style="max-width:860px">
            ${caseFollowUps.map((f) => `<button class="chip gold" data-fu-focus="${f.focus}" data-fu-prompt="${esc(f.prompt)}">⚡ ${esc(f.label)}</button>`).join('')}
          </div>
        ` : ''}

        ${aiUi.isThinking ? `<div class="chat-bubble assistant row"><div class="spinner" style="width:20px;height:20px"></div><span>Mevzuat taranıyor ve analiz hazırlanıyor...</span></div>` : ''}
      </div>

      <div class="chat-composer">
        <textarea id="ai-input" class="text-area" style="min-height:46px;max-height:130px" placeholder="${aiUi.mode === 'CASE_ANALYSIS' ? 'Olay örgüsünü ayrıntılı anlatın (tarih, fiil, işlem, istediğiniz savunma)...' : 'Mevzuat sorunuzu yazın (ör. PVSK 4/A, 7068 zamanaşımı)...'}"></textarea>
        <button class="btn btn-primary" id="ai-send" style="height:46px" ${aiUi.isThinking ? 'disabled' : ''}>${icon('send', 18, '#fff')}</button>
      </div>
    `;

    const msgList = container.querySelector('#ai-msg-list');
    if (msgList) msgList.scrollTop = msgList.scrollHeight;

    container.querySelector('#ai-drawer')?.addEventListener('click', () => app.openDrawer());
    container.querySelector('#ai-search-toggle')?.addEventListener('click', () => { aiUi.showSearch = !aiUi.showSearch; draw(); });
    container.querySelector('#ai-inchat-q')?.addEventListener('input', (e) => { aiUi.searchQuery = e.target.value; draw(); });
    container.querySelector('#ai-new-chat')?.addEventListener('click', () => {
      const ns = { id: `chat_${Date.now()}`, title: 'Yeni Sohbet', mode: aiUi.mode, lawIdFilter: aiUi.lawIdFilter, updatedAt: Date.now(), messages: [] };
      store.userData.chatSessions.unshift(ns);
      aiUi.activeSessionId = ns.id;
      saveUserData();
      draw();
    });
    container.querySelector('#ai-sessions-btn')?.addEventListener('click', () => {
      app.openModal({
        title: `Sohbet Sekmeleri (${store.userData.chatSessions.length})`,
        bodyHtml: `<div class="stack-12">${store.userData.chatSessions.map((s) => `
          <div class="card card-pad row-between" style="cursor:pointer;${s.id === aiUi.activeSessionId ? 'border-color:var(--primary)' : ''}" data-sel-sess="${s.id}">
            <div style="min-width:0;flex:1">
              <div class="fw-bold">${esc(s.title)}</div>
              <div class="muted" style="font-size:12px">${s.mode === 'CASE_ANALYSIS' ? 'Mod 2: Olay Örgüsü' : 'Mod 1: Mevzuat'} • ${s.messages.length} mesaj</div>
            </div>
            <button class="icon-btn" data-del-sess="${s.id}">${icon('delete', 16, 'var(--error)')}</button>
          </div>`).join('')}</div>`,
        onMount: (mEl) => {
          mEl.querySelectorAll('[data-sel-sess]').forEach((el) => {
            el.addEventListener('click', () => {
              aiUi.activeSessionId = el.getAttribute('data-sel-sess');
              const picked = ensureChatSession();
              aiUi.mode = picked.mode || 'CHAT';
              aiUi.lawIdFilter = picked.lawIdFilter || null;
              app.closeModal();
              draw();
            });
          });
          mEl.querySelectorAll('[data-del-sess]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              const id = btn.getAttribute('data-del-sess');
              store.userData.chatSessions = store.userData.chatSessions.filter((x) => x.id !== id);
              saveUserData();
              app.closeModal();
              draw();
            });
          });
        },
      });
    });

    container.querySelectorAll('[data-aimode]').forEach((b) => {
      b.addEventListener('click', () => { aiUi.mode = b.getAttribute('data-aimode'); draw(); });
    });
    container.querySelectorAll('[data-cfocus]').forEach((b) => {
      b.addEventListener('click', () => { aiUi.caseFocus = b.getAttribute('data-cfocus'); draw(); });
    });
    container.querySelectorAll('[data-ailaw]').forEach((b) => {
      b.addEventListener('click', () => { aiUi.lawIdFilter = b.getAttribute('data-ailaw') || null; draw(); });
    });
    container.querySelector('#ai-compare-toggle')?.addEventListener('click', () => { aiUi.compareMulti = !aiUi.compareMulti; draw(); });
    container.querySelectorAll('[data-starter]').forEach((b) => b.addEventListener('click', () => sendPrompt(b.getAttribute('data-starter'))));
    container.querySelectorAll('[data-fu-prompt]').forEach((b) => b.addEventListener('click', () => sendPrompt(b.getAttribute('data-fu-prompt'), b.getAttribute('data-fu-focus'))));
    container.querySelectorAll('[data-copy-msg]').forEach((b) => {
      b.addEventListener('click', () => {
        const msg = session.messages.find((x) => x.id === b.getAttribute('data-copy-msg'));
        if (msg) app.copyText(msg.text, 'AI yanıtı kopyalandı ✓');
      });
    });
    container.querySelectorAll('[data-open-cit]').forEach((b) => {
      b.addEventListener('click', () => {
        const [lid, oidx] = b.getAttribute('data-open-cit').split('::');
        app.navigate(`reader/${lid}/${oidx}?filter=all`);
      });
    });
    container.querySelectorAll('[data-case-cit]').forEach((b) => {
      b.addEventListener('click', () => {
        const pid = b.getAttribute('data-case-match');
        if (pid) app.navigate(`court_precedents?precedentId=${encodeURIComponent(pid)}`);
        else openCourtPortalRoute(app, b.getAttribute('data-case-court'), b.getAttribute('data-case-chamber'), b.getAttribute('data-case-cit'), '');
      });
    });

    const inp = container.querySelector('#ai-input');
    const doSend = () => { if (inp && inp.value.trim()) sendPrompt(inp.value); };
    container.querySelector('#ai-send')?.addEventListener('click', doSend);
    inp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); }
    });
  }

  draw();
}

// ============================================================================
// 2. PoliceGuideScreen (Polis Memuru / Polis Amiri Cross-Law Topics)
// ============================================================================
let guideRoleTab = 'OFFICER';

export function renderPoliceGuideScreen(container, app) {
  const topics = (store.bundle?.guideTopics || []).filter((t) => t.role === guideRoleTab);
  const roleAccent = guideRoleTab === 'SUPERVISOR' ? '#B45309' : '#1D4ED8';
  const totalRefs = new Set(topics.flatMap((t) => t.refs.map((r) => `${r.lawId}::${r.shortNumber}`))).size;

  container.innerHTML = `
    <header class="topbar">
      <div class="topbar-row">
        <button class="icon-btn" id="pg-back">${icon('arrowBack', 22)}</button>
        <div class="topbar-title-wrap">
          <h1 class="topbar-title">Polis &amp; Amir Mevzuat Rehberi</h1>
          <div class="topbar-subtitle">Net Başlıklar • Maddeler Arası Doğrudan Kaydırma</div>
        </div>
      </div>
      <div class="tabs-bar">
        <button class="tab-btn ${guideRoleTab === 'OFFICER' ? 'active' : ''}" data-gr="OFFICER">Polis Memuru (Saha)</button>
        <button class="tab-btn ${guideRoleTab === 'SUPERVISOR' ? 'active' : ''}" data-gr="SUPERVISOR">Polis Amiri (Komuta)</button>
      </div>
    </header>
    <div class="page-pad stack-12">
      <div class="card card-pad stack-12" style="background:${roleAccent}16;border-color:${roleAccent}55">
        <div class="row" style="color:${roleAccent};font-weight:700;font-size:15px">
          ${icon('shield', 20, roleAccent)} ${guideRoleTab === 'SUPERVISOR' ? 'Polis Amiri (Komuta & Yetki)' : 'Polis Memuru (Saha & Görev)'}
        </div>
        <div style="font-size:13px">${guideRoleTab === 'SUPERVISOR'
          ? 'Yazılı emir, 7068 disiplin amirliği, nezarethane, 6284/2911 komuta ve hiyerarşi'
          : 'Devriye, asayiş, arama, yakalama, zor/silah, trafik ve adli işlemler'}</div>
        <button class="btn btn-primary" id="pg-read-all">${icon('book', 16, '#fff')} Tüm ${guideRoleTab === 'SUPERVISOR' ? 'Amir' : 'Polis'} Maddelerini Akışta Oku (${totalRefs} Madde)</button>
      </div>

      ${topics.map((t) => `
        <div class="card card-pad stack-12" style="border-color:${t.accentHex}55">
          <div class="row-between">
            ${lawBadge(`${t.refs.length} Kritik Madde`, t.accentHex)}
            <button class="btn btn-outlined btn-sm" data-open-topic="${t.id}::0">Akışta Oku</button>
          </div>
          <div>
            <div style="font-size:15.5px;font-weight:700">${esc(t.title)}</div>
            <div class="muted" style="font-size:13px;margin-top:2px">${esc(t.subtitle)}</div>
          </div>
          <div class="col">
            ${t.refs.map((r, idx) => `
              <button class="row" style="background:var(--surface-variant);padding:9px 11px;border-radius:10px;text-align:left;width:100%" data-open-topic="${t.id}::${idx}">
                <span style="width:4px;height:20px;border-radius:2px;background:${t.accentHex}"></span>
                <strong style="color:${t.accentHex};font-size:12px;white-space:nowrap">${esc(r.lawCode)} m.${esc(r.shortNumber)}</strong>
                <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.label)}</span>
                ${icon('arrowRight', 15, 'var(--on-surface-variant)')}
              </button>`).join('')}
          </div>
        </div>
      `).join('')}
    </div>
  `;

  container.querySelector('#pg-back')?.addEventListener('click', () => app.back());
  container.querySelector('#pg-read-all')?.addEventListener('click', () => app.navigate(`curated_reader/${encodeURIComponent(`role:${guideRoleTab}`)}/0`));
  container.querySelectorAll('[data-gr]').forEach((b) => b.addEventListener('click', () => { guideRoleTab = b.getAttribute('data-gr'); renderPoliceGuideScreen(container, app); }));
  container.querySelectorAll('[data-open-topic]').forEach((b) => b.addEventListener('click', () => {
    const [tid, idx] = b.getAttribute('data-open-topic').split('::');
    app.navigate(`curated_reader/${encodeURIComponent(`topic:${tid}`)}/${idx}`);
  }));
}

// ============================================================================
// 3. SupervisorHandbookScreen (Amir El Kitabı — 4 Tabs)
// ============================================================================
let hbTab = 'traits';

export function renderSupervisorHandbookScreen(container, app) {
  const hb = store.bundle?.supervisorHandbook || { traits: [], mustDo: [], mustNotDo: [], crisisRules: [] };
  const tabs = [
    ['traits', `İyi Amir Nitelikleri (${hb.traits.length})`],
    ['mustDo', `Yapılması Gerekenler (${hb.mustDo.length})`],
    ['mustNotDo', `Asla Yapılmayacaklar (${hb.mustNotDo.length})`],
    ['crisisRules', `Kriz Altın Kuralları (${hb.crisisRules.length})`],
  ];
  const items = hb[hbTab] || [];

  container.innerHTML = `
    <header class="topbar">
      <div class="topbar-row">
        <button class="icon-btn" id="hb-back">${icon('arrowBack', 22)}</button>
        <div class="topbar-title-wrap">
          <h1 class="topbar-title">Amir El Kitabı</h1>
          <div class="topbar-subtitle">Liderlik, Hukuki Sınırlar ve Kriz Yönetimi</div>
        </div>
      </div>
      <div class="tabs-bar">
        ${tabs.map(([k, lbl]) => `<button class="tab-btn ${hbTab === k ? 'active' : ''}" data-hbt="${k}">${lbl}</button>`).join('')}
      </div>
    </header>
    <div class="page-pad stack-12">
      ${items.map((it, i) => `
        <div class="card card-pad stack-12" style="border-color:${it.accentHex}55">
          <div class="row-between">
            ${lawBadge(it.badge, it.accentHex)}
            <button class="icon-btn" style="width:30px;height:30px" data-hb-copy="${i}">${icon('copy', 15)}</button>
          </div>
          <div>
            <div style="font-size:15.5px;font-weight:700">${esc(it.title)}</div>
            <div class="muted" style="margin-top:3px">${esc(it.summary)}</div>
          </div>
          <ul style="margin:0;padding-left:18px;line-height:1.6">
            ${it.details.map((d) => `<li>${esc(d)}</li>`).join('')}
          </ul>
          <div class="chip-wrap">
            ${it.links.map((lk) => `<button class="chip tonal" data-hblk="${lk.lawId}::${esc(lk.shortNumber)}">${esc(lk.label)}</button>`).join('')}
          </div>
        </div>
      `).join('')}
    </div>
  `;

  container.querySelector('#hb-back')?.addEventListener('click', () => app.back());
  container.querySelectorAll('[data-hbt]').forEach((b) => b.addEventListener('click', () => { hbTab = b.getAttribute('data-hbt'); renderSupervisorHandbookScreen(container, app); }));
  container.querySelectorAll('[data-hb-copy]').forEach((b) => b.addEventListener('click', () => {
    const it = items[Number(b.getAttribute('data-hb-copy'))];
    app.copyText(`${it.title}\n${it.summary}\n\n${it.details.map((d) => '• ' + d).join('\n')}`, 'Kopyalandı ✓');
  }));
  container.querySelectorAll('[data-hblk]').forEach((b) => b.addEventListener('click', async () => {
    const [lid, sn] = b.getAttribute('data-hblk').split('::');
    const idx = await findArticleOrderIndex(lid, sn);
    app.navigate(idx != null ? `reader/${lid}/${idx}?filter=all` : `law/${lid}`);
  }));
}

// ============================================================================
// 4. FieldChecklistsScreen (17 Checklists + 10 Official Templates with PDF/Word)
// ============================================================================
let fcTab = 0;

function applyProfileToTemplate(rawBody) {
  const p = store.settings.officerProfile || {};
  let out = rawBody.replace(/\.\.\.\/\.\.\.\/20\.\.\./g, formatTodayTr()).replace(/\.\.\.:\.\.\./g, formatNowTimeTr());
  const ns = formatNameWithSicil(p.fullName, p.badgeNumber);
  if (ns) out = out.replace(/\[Adı SOYADI \(SicilNo\)\]/g, ns).replace(/Adı SOYADI \(SicilNo\)/g, ns);
  if ((p.rank || '').trim()) out = out.replace(/\[Rütbesi \/ Unvanı\]/g, p.rank.trim());
  if ((p.dutyUnit || '').trim()) {
    out = out
      .replace(/\.\.\. Polis Merkezi Amirliği/g, p.dutyUnit.trim())
      .replace(/\.\.\. Şube \/ Polis Merkezi Amirliği/g, p.dutyUnit.trim())
      .replace(/\.\.\. Amirliği/g, p.dutyUnit.trim());
  }
  return normalizeSicilsInText(out);
}

export function renderFieldChecklistsScreen(container, app) {
  const checklists = store.bundle?.fieldChecklists || [];
  const templates = store.bundle?.fieldTemplates || [];
  const checked = store.userData.checkedSteps || {};

  container.innerHTML = `
    <header class="topbar">
      <div class="topbar-row">
        <button class="icon-btn" id="fc-back">${icon('arrowBack', 22)}</button>
        <div class="topbar-title-wrap">
          <h1 class="topbar-title">Saha Kontrol &amp; Tutanaklar</h1>
          <div class="topbar-subtitle">Adım Adım Usul Kontrolü ve Hazır Emir Şablonları</div>
        </div>
      </div>
      <div class="tabs-bar">
        <button class="tab-btn ${fcTab === 0 ? 'active' : ''}" data-fct="0">Kontrol Listeleri (${checklists.length})</button>
        <button class="tab-btn ${fcTab === 1 ? 'active' : ''}" data-fct="1">Tutanak Şablonları (${templates.length})</button>
      </div>
    </header>
    <div class="page-pad stack-12">
      ${fcTab === 0 ? checklists.map((cl) => {
        const done = cl.steps.filter((s) => checked[`${cl.id}_${s.id}`]).length;
        const pct = Math.round((done / Math.max(1, cl.steps.length)) * 100);
        return `
          <div class="card card-pad stack-12" style="border-color:${cl.accentHex}55">
            <div class="row-between">
              ${lawBadge(cl.badge, cl.accentHex)}
              <div class="row">
                <strong style="color:${cl.accentHex};font-size:12px">${done} / ${cl.steps.length}</strong>
                <button class="icon-btn" style="width:30px;height:30px" data-copy-cl="${cl.id}">${icon('copy', 15)}</button>
              </div>
            </div>
            <div style="font-size:15.5px;font-weight:700">${esc(cl.title)}</div>
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${cl.accentHex}"></div></div>
            <div class="col">
              ${cl.steps.map((st) => {
                const k = `${cl.id}_${st.id}`;
                const isDone = !!checked[k];
                return `
                  <div class="row" style="align-items:flex-start;padding:6px 0;border-bottom:1px solid var(--outline)">
                    <input type="checkbox" ${isDone ? 'checked' : ''} data-chk="${k}" style="margin-top:3px;width:18px;height:18px;accent-color:${cl.accentHex}" />
                    <div style="flex:1">
                      <div style="${isDone ? 'text-decoration:line-through;opacity:0.65' : ''}">${esc(st.text)}</div>
                      <button class="chip tonal" style="margin-top:4px;padding:2px 8px;font-size:11px" data-st-law="${st.lawId}::${esc(st.shortNumber)}">${esc(st.lawLabel)} →</button>
                    </div>
                  </div>`;
              }).join('')}
            </div>
          </div>`;
      }).join('') : templates.map((tpl) => {
        const filled = applyProfileToTemplate(tpl.body);
        return `
          <div class="card card-pad stack-12" style="border-color:${tpl.accentHex}55">
            <div class="row-between">
              ${lawBadge(tpl.badge, tpl.accentHex)}
              <div class="row" style="flex-wrap:wrap">
                <button class="btn btn-outlined btn-sm" data-tpl-a4="${tpl.id}">A4 Önizle</button>
                <button class="btn btn-outlined btn-sm" data-tpl-copy="${tpl.id}">${icon('copy', 14)} Kopyala</button>
                <button class="btn btn-tonal btn-sm" data-tpl-pdf="${tpl.id}">PDF</button>
                <button class="btn btn-primary btn-sm" data-tpl-docx="${tpl.id}">Word</button>
              </div>
            </div>
            <div style="font-size:15.5px;font-weight:700">${esc(tpl.title)}</div>
            <pre style="margin:0;white-space:pre-wrap;font-family:inherit;font-size:12.5px;background:var(--surface-variant);padding:12px;border-radius:10px;max-height:240px;overflow:auto">${esc(filled)}</pre>
          </div>`;
      }).join('')}
    </div>
  `;

  container.querySelector('#fc-back')?.addEventListener('click', () => app.back());
  container.querySelectorAll('[data-fct]').forEach((b) => b.addEventListener('click', () => { fcTab = Number(b.getAttribute('data-fct')); renderFieldChecklistsScreen(container, app); }));
  container.querySelectorAll('[data-chk]').forEach((cb) => cb.addEventListener('change', () => {
    store.userData.checkedSteps[cb.getAttribute('data-chk')] = cb.checked;
    saveUserData();
    renderFieldChecklistsScreen(container, app);
  }));
  container.querySelectorAll('[data-st-law]').forEach((b) => b.addEventListener('click', async () => {
    const [lid, sn] = b.getAttribute('data-st-law').split('::');
    const idx = await findArticleOrderIndex(lid, sn);
    app.navigate(idx != null ? `reader/${lid}/${idx}?filter=all` : `law/${lid}`);
  }));
  container.querySelectorAll('[data-copy-cl]').forEach((b) => b.addEventListener('click', () => {
    const cl = checklists.find((x) => x.id === b.getAttribute('data-copy-cl'));
    if (cl) app.copyText(`${cl.title} (${cl.badge})\n` + cl.steps.map((s, i) => `${i + 1}. ${s.text} (${s.lawLabel})`).join('\n'), 'Kontrol listesi kopyalandı ✓');
  }));
  const getTpl = (id) => templates.find((x) => x.id === id);
  container.querySelectorAll('[data-tpl-copy]').forEach((b) => b.addEventListener('click', () => { const t = getTpl(b.getAttribute('data-tpl-copy')); if (t) app.copyText(applyProfileToTemplate(t.body), 'Şablon kopyalandı ✓'); }));
  container.querySelectorAll('[data-tpl-a4]').forEach((b) => b.addEventListener('click', () => { const t = getTpl(b.getAttribute('data-tpl-a4')); if (t) openA4PreviewModal(app, t.title, applyProfileToTemplate(t.body)); }));
  container.querySelectorAll('[data-tpl-pdf]').forEach((b) => b.addEventListener('click', () => { const t = getTpl(b.getAttribute('data-tpl-pdf')); if (t) printOfficialA4Pdf(t.title, applyProfileToTemplate(t.body)); }));
  container.querySelectorAll('[data-tpl-docx]').forEach((b) => b.addEventListener('click', () => { const t = getTpl(b.getAttribute('data-tpl-docx')); if (t) { downloadOfficialDocx(t.title, applyProfileToTemplate(t.body)); app.toast('Word (.docx) indirildi ✓'); } }));
}

// ============================================================================
// 5. DisciplineReportScreen (7068 Disiplin Amiri vs Muhakkik + Real m.8/9 Selector)
// ============================================================================
const drState = {
  tab: 0,
  isMuhakkik: false,
  reportType: 'Disiplin Olay / Durum Bildirim Raporu',
  unitHeader: '',
  reportDate: formatTodayTr(),
  reportTime: formatNowTimeTr(),
  discoveryDate: formatTodayTr(),
  subject: '',
  personnelName: '',
  personnelSicil: '',
  personnelRankUnit: '',
  selectedTierIds: [],
  selectedClauseIds: [],
  aiSuggestions: [],
  allDbClauses: [],
  clauseQuery: '',
  prevStatusId: 'CLEAN_GOOD',
  prevDetail: '',
  applyLighter: false,
  hasM10: false,
  approvalInfo: '',
  defenseSummary: '',
  attachments: '',
  rawNarrative: '',
  generatedReport: '',
  busy: false,
};

export async function renderDisciplineReportScreen(container, app) {
  if (!drState.unitHeader && store.settings.officerProfile?.dutyUnit) {
    drState.unitHeader = store.settings.officerProfile.dutyUnit;
  }
  if (!drState.allDbClauses.length) {
    const arts = await getLawArticles('disiplin_7068');
    const a8 = arts.find((a) => a.shortNumber === '8')?.content || '';
    const a9 = arts.find((a) => a.shortNumber === '9')?.content || '';
    drState.allDbClauses = parse7068ClausesFromLawText(a8, a9);
  }

  const tiers = store.bundle?.disciplinePenaltyTiers || [];
  const prevStatuses = store.bundle?.disciplinePreviousStatuses || [];
  const savedReports = (store.userData.incidentRecords || []).filter((r) => r.category === 'DISIPLIN_RAPORU');

  const draw = () => {
    const selTiers = tiers.filter((t) => drState.selectedTierIds.includes(t.id));
    const allClauses = [...drState.aiSuggestions, ...drState.allDbClauses];
    const selClauses = allClauses.filter((c) => drState.selectedClauseIds.includes(c.id));
    const prevObj = prevStatuses.find((p) => p.id === drState.prevStatusId) || prevStatuses[0];
    const evalRes = evaluate7068DisciplineMulti({
      selectedTiers: selTiers,
      selectedSuggestedItems: selClauses,
      allAiSuggestedItems: drState.aiSuggestions,
      previousStatus: prevObj,
      previousDetail: drState.prevDetail,
      applyLighterIfClean: drState.applyLighter,
      hasAggravatingHarmM10: drState.hasM10,
      isMuhakkik: drState.isMuhakkik,
    });
    const missingPenalty = drState.isMuhakkik && !selTiers.length && !selClauses.length;
    const filteredClauses = drState.clauseQuery.trim()
      ? drState.allDbClauses.filter((c) => normalizeTr(`${c.articleRef} ${c.summary} ${c.penaltyTier.shortTitle}`).includes(normalizeTr(drState.clauseQuery))).slice(0, 20)
      : drState.allDbClauses.slice(0, 12);

    container.innerHTML = `
      <header class="topbar">
        <div class="topbar-row">
          <button class="icon-btn" id="dr-back">${icon('arrowBack', 22)}</button>
          <div class="topbar-title-wrap">
            <h1 class="topbar-title">7068 Disiplin &amp; Muhakkik Raporu</h1>
            <div class="topbar-subtitle">2020 Resmî Yazışma Standartları • Otomatik 7068 Hesaplama</div>
          </div>
        </div>
        <div class="tabs-bar">
          <button class="tab-btn ${drState.tab === 0 ? 'active' : ''}" data-drt="0">Yeni Rapor</button>
          <button class="tab-btn ${drState.tab === 1 ? 'active' : ''}" data-drt="1">Kayıtlı Raporlar (${savedReports.length})</button>
        </div>
      </header>
      <div class="page-pad stack-12">
        ${drState.tab === 1 ? `
          ${!savedReports.length ? `<p class="muted" style="text-align:center;padding:40px">Henüz kayıtlı disiplin raporu yok.</p>` : savedReports.map((r) => `
            <div class="card card-pad stack-12">
              <div class="row-between">
                ${lawBadge(r.role, '#B45309')}
                <div class="row">
                  <button class="btn btn-outlined btn-sm" data-dr-a4="${r.id}">A4 Önizle</button>
                  <button class="btn btn-outlined btn-sm" data-dr-copy="${r.id}">${icon('copy', 14)}</button>
                  <button class="icon-btn" data-dr-del="${r.id}">${icon('delete', 16, 'var(--error)')}</button>
                </div>
              </div>
              <div class="fw-bold">${esc(r.title)}</div>
              <div class="muted" style="font-size:12px">${esc(r.incidentDateTime)} • ${esc(r.authorityInfo)}</div>
            </div>`).join('')}
        ` : `
          <!-- Role Switcher -->
          <div class="card card-pad stack-12">
            <div class="field-label">GÖREV / ROL SEÇİMİ</div>
            <div class="chip-wrap">
              <button class="chip ${!drState.isMuhakkik ? 'selected' : ''}" id="dr-role-amir">Disiplin Amiri (İsteğe Bağlı Ceza / Durum Bildirimi)</button>
              <button class="chip ${drState.isMuhakkik ? 'selected' : ''}" id="dr-role-muh">Muhakkik / Soruşturmacı (En Az 1 Ceza Zorunlu)</button>
            </div>
            <div class="grid-2">
              ${helpFieldHtml({ id: 'dr-unit', label: 'Birim / Amirlik', value: drState.unitHeader, placeholder: 'Örn. ... Polis Merkezi Amirliği', helpKey: 'unit' })}
              ${helpFieldHtml({ id: 'dr-subject', label: 'Rapor Konusu', value: drState.subject, placeholder: 'Konunun sonuna nokta koymayın', helpKey: 'subject' })}
              ${helpFieldHtml({ id: 'dr-date', label: 'Tarih', value: drState.reportDate, helpKey: 'date', quickBtn: `<button class="chip" style="padding:2px 8px;font-size:11px" id="dr-today">Bugün</button>` })}
              ${helpFieldHtml({ id: 'dr-time', label: 'Saat', value: drState.reportTime, helpKey: 'time', quickBtn: `<button class="chip" style="padding:2px 8px;font-size:11px" id="dr-now">Şimdi</button>` })}
              ${helpFieldHtml({ id: 'dr-pname', label: 'İlgili Personel Ad Soyad', value: drState.personnelName, placeholder: 'Örn. Ahmet Yılmaz', helpKey: 'personnel' })}
              ${helpFieldHtml({ id: 'dr-psicil', label: 'Personel Sicil No', value: drState.personnelSicil, placeholder: 'Örn. 345678 (boşluksuz)', helpKey: 'personnel' })}
              ${helpFieldHtml({ id: 'dr-prank', label: 'Rütbe / Birim', value: drState.personnelRankUnit, placeholder: 'Örn. Polis Memuru', helpKey: 'personnel' })}
              ${helpFieldHtml({ id: 'dr-disc', label: 'Fiilin Öğrenilme Tarihi (7068 m.29)', value: drState.discoveryDate, helpKey: 'date' })}
            </div>
            ${drState.isMuhakkik ? `
              <div class="grid-2">
                ${helpFieldHtml({ id: 'dr-appr', label: 'Soruşturma Onay Tarih/Sayı (m.14)', value: drState.approvalInfo, placeholder: 'Örn. Valilik 12.02.2026 / 452 sayılı onay', helpKey: 'unit' })}
                ${helpFieldHtml({ id: 'dr-att', label: 'Ekler Dizini', value: drState.attachments, placeholder: 'İfade tutanakları, kamera CD, özlük dökümü', helpKey: 'evidence' })}
              </div>
              ${helpFieldHtml({ id: 'dr-def', label: 'İfade ve Yazılı Savunma Özeti (7068 m.31 — en az 7 gün)', value: drState.defenseSummary, multiline: true, helpKey: 'narrative' })}
            ` : ''}
            ${helpFieldHtml({ id: 'dr-narr', label: 'Somut Olay ve Tespitler', value: drState.rawNarrative, multiline: true, placeholder: 'Olayı yer, tarih, saat ve somut tespitlerle yazın...', helpKey: 'narrative' })}
          </div>

          <!-- 7068 Penalty & Verbatim Clause Selector -->
          <div class="card card-pad stack-12">
            <div class="row-between" style="flex-wrap:wrap">
              <div class="fw-bold">7068 Ceza Derecesi &amp; Gerçek Madde/Bent Seçimi (${drState.isMuhakkik ? 'Zorunlu' : 'İsteğe Bağlı'})</div>
              <button class="btn btn-tonal btn-sm" id="dr-suggest-7068">${icon('sparkle', 14)} Olaydan 7068 Bent Öner</button>
            </div>
            <div class="chip-wrap">
              ${tiers.map((t) => `<button class="chip ${drState.selectedTierIds.includes(t.id) ? 'selected' : ''}" data-dtier="${t.id}">${esc(t.shortTitle)}</button>`).join('')}
            </div>

            ${drState.aiSuggestions.length ? `
              <div class="puf-nokta-box stack-12">
                <div class="puf-nokta-label">★ OLAYLA EŞLEŞEN 7068 MADDELERİ (İŞARETLEYİN)</div>
                ${drState.aiSuggestions.map((c) => `
                  <label class="row" style="align-items:flex-start;cursor:pointer">
                    <input type="checkbox" data-dclause="${c.id}" ${drState.selectedClauseIds.includes(c.id) ? 'checked' : ''} style="margin-top:3px" />
                    <span style="font-size:12.5px"><strong>${esc(c.articleRef)} (${esc(c.penaltyTier.shortTitle)}):</strong> "${esc(c.summary)}"</span>
                  </label>`).join('')}
              </div>
            ` : ''}

            <input id="dr-clause-q" class="text-input" value="${esc(drState.clauseQuery)}" placeholder="7068 m.8 / m.9 tüm bentlerinde ara (ör. izinsiz, amir, gizli, silah)..." />
            <div class="col" style="max-height:220px;overflow-y:auto">
              ${filteredClauses.map((c) => `
                <label class="row" style="align-items:flex-start;padding:6px;background:var(--surface-variant);border-radius:8px;cursor:pointer">
                  <input type="checkbox" data-dclause="${c.id}" ${drState.selectedClauseIds.includes(c.id) ? 'checked' : ''} style="margin-top:3px" />
                  <span style="font-size:12px"><strong>${esc(c.articleRef)}</strong> (${esc(c.penaltyTier.shortTitle)}) — ${esc(c.summary)}</span>
                </label>`).join('')}
            </div>
          </div>

          <!-- Previous Discipline Status & Automatic 7068 Calculator -->
          <div class="card card-pad stack-12">
            <div class="fw-bold">Önceki Disiplin Durumu (7068 m.6/3-e, m.7/2, m.10, m.12, Tekerrür)</div>
            <div class="chip-wrap">
              ${prevStatuses.map((ps) => `<button class="chip ${drState.prevStatusId === ps.id ? 'selected' : ''}" data-dprev="${ps.id}">${esc(ps.shortLabel)}</button>`).join('')}
            </div>
            <div class="row" style="flex-wrap:wrap;gap:14px">
              ${drState.prevStatusId === 'CLEAN_GOOD' ? `<label class="row" style="cursor:pointer"><input type="checkbox" id="dr-lighter" ${drState.applyLighter ? 'checked' : ''}/> <span>7068 m.7/2 Bir Derece Hafif Ceza Uygula</span></label>` : ''}
              <label class="row" style="cursor:pointer"><input type="checkbox" id="dr-m10" ${drState.hasM10 ? 'checked' : ''}/> <span>7068 m.10 Ağırlaştırıcı Neden (Zarar / Hizmet Aksaması)</span></label>
            </div>
            <div class="puf-nokta-box">
              <div class="puf-nokta-label">OTOMATİK 7068 DEĞERLENDİRME SONUCU</div>
              <div style="font-size:13px;font-weight:700">${evalRes.isStatusReportOnly ? 'Durum Bildirim Raporu (Ceza Talepsiz)' : `Önerilen Sonuç Ceza: ${esc(evalRes.recommendedTier.shortTitle)} (${esc(evalRes.recommendedTier.statutoryRef)})`}</div>
              <div style="font-size:12px;margin-top:4px">${esc(evalRes.appliedAdjustmentNote)}</div>
            </div>
            ${missingPenalty ? `<div style="color:var(--error);font-weight:700;font-size:12.5px">⚠ Muhakkik modunda en az 1 ceza veya 7068 maddesi seçmeniz zorunludur.</div>` : ''}
            <div class="row" style="flex-wrap:wrap">
              <button class="btn btn-primary" id="dr-gen-off" ${missingPenalty ? 'disabled' : ''}>Rapor Oluştur (Standart)</button>
              <button class="btn btn-tonal" id="dr-gen-ai" ${missingPenalty || drState.busy ? 'disabled' : ''}>${icon('sparkle', 15)} ${drState.busy ? 'Düzenleniyor...' : 'AI ile Resmî Düzenle'}</button>
            </div>
          </div>

          ${drState.generatedReport ? `
            <div class="card card-pad stack-12">
              <div class="row-between" style="flex-wrap:wrap">
                <div class="fw-bold">Hazırlanan Resmî Rapor</div>
                <div class="row" style="flex-wrap:wrap">
                  <button class="btn btn-outlined btn-sm" id="dr-a4">A4 Önizle</button>
                  <button class="btn btn-outlined btn-sm" id="dr-copy">${icon('copy', 14)} Kopyala</button>
                  <button class="btn btn-tonal btn-sm" id="dr-save">Kaydet</button>
                  <button class="btn btn-tonal btn-sm" id="dr-pdf">PDF</button>
                  <button class="btn btn-primary btn-sm" id="dr-docx">Word (.docx)</button>
                </div>
              </div>
              <textarea id="dr-out-edit" class="text-area" style="min-height:280px;font-family:monospace;font-size:12.5px">${esc(drState.generatedReport)}</textarea>
            </div>
          ` : ''}
        `}
      </div>
    `;

    const bindInput = (id, key) => container.querySelector(`#${id}`)?.addEventListener('input', (e) => { drState[key] = e.target.value; });
    bindInput('dr-unit', 'unitHeader'); bindInput('dr-subject', 'subject');
    bindInput('dr-date', 'reportDate'); bindInput('dr-time', 'reportTime');
    bindInput('dr-pname', 'personnelName'); bindInput('dr-psicil', 'personnelSicil');
    bindInput('dr-prank', 'personnelRankUnit'); bindInput('dr-disc', 'discoveryDate');
    bindInput('dr-appr', 'approvalInfo'); bindInput('dr-att', 'attachments');
    bindInput('dr-def', 'defenseSummary'); bindInput('dr-narr', 'rawNarrative');
    bindInput('dr-out-edit', 'generatedReport');

    container.querySelector('#dr-back')?.addEventListener('click', () => app.back());
    container.querySelectorAll('[data-drt]').forEach((b) => b.addEventListener('click', () => { drState.tab = Number(b.getAttribute('data-drt')); draw(); }));
    container.querySelector('#dr-role-amir')?.addEventListener('click', () => { drState.isMuhakkik = false; draw(); });
    container.querySelector('#dr-role-muh')?.addEventListener('click', () => { drState.isMuhakkik = true; draw(); });
    container.querySelector('#dr-today')?.addEventListener('click', () => { drState.reportDate = formatTodayTr(); draw(); });
    container.querySelector('#dr-now')?.addEventListener('click', () => { drState.reportTime = formatNowTimeTr(); draw(); });
    container.querySelectorAll('[data-help]').forEach((b) => b.addEventListener('click', () => app.openFieldHelp(HELP_GUIDES[b.getAttribute('data-help')] || HELP_GUIDES.narrative)));
    container.querySelectorAll('[data-dtier]').forEach((b) => b.addEventListener('click', () => {
      const tid = b.getAttribute('data-dtier');
      drState.selectedTierIds = drState.selectedTierIds.includes(tid) ? drState.selectedTierIds.filter((x) => x !== tid) : [...drState.selectedTierIds, tid];
      draw();
    }));
    container.querySelectorAll('[data-dclause]').forEach((cb) => cb.addEventListener('change', () => {
      const cid = cb.getAttribute('data-dclause');
      drState.selectedClauseIds = cb.checked ? [...new Set([...drState.selectedClauseIds, cid])] : drState.selectedClauseIds.filter((x) => x !== cid);
      draw();
    }));
    const cq = container.querySelector('#dr-clause-q');
    cq?.addEventListener('input', (e) => { drState.clauseQuery = e.target.value; draw(); const n = container.querySelector('#dr-clause-q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } });
    container.querySelectorAll('[data-dprev]').forEach((b) => b.addEventListener('click', () => { drState.prevStatusId = b.getAttribute('data-dprev'); draw(); }));
    container.querySelector('#dr-lighter')?.addEventListener('change', (e) => { drState.applyLighter = e.target.checked; draw(); });
    container.querySelector('#dr-m10')?.addEventListener('change', (e) => { drState.hasM10 = e.target.checked; draw(); });
    container.querySelector('#dr-suggest-7068')?.addEventListener('click', async () => {
      if (!drState.rawNarrative.trim()) { app.toast('Önce olay ve tespit metnini yazın.'); return; }
      drState.aiSuggestions = await suggest7068Clauses(drState.rawNarrative);
      app.toast(`${drState.aiSuggestions.length} olası 7068 bendi bulundu ✓`);
      draw();
    });

    const buildDocParams = () => {
      const pLine = [formatNameWithSicil(drState.personnelName, drState.personnelSicil), drState.personnelRankUnit.trim()].filter(Boolean).join(' — ');
      const extra = [
        `RAPOR NİTELİĞİ : ${drState.isMuhakkik ? 'Muhakkik Soruşturma Raporu' : 'Disiplin Olay / Durum Bildirim Raporu'}`,
        pLine ? `İLGİLİ PERSONEL: ${pLine}` : '',
        drState.discoveryDate ? `ÖĞRENİLME TARİHİ: ${drState.discoveryDate} (7068 m.29)` : '',
        drState.isMuhakkik && drState.approvalInfo ? `SORUŞTURMA ONAYI: ${drState.approvalInfo} (7068 m.14)` : '',
        drState.isMuhakkik && drState.defenseSummary ? `\nİFADE VE SAVUNMA ÖZETİ (7068 m.31):\n${drState.defenseSummary}` : '',
        drState.isMuhakkik && drState.attachments ? `EKLER DİZİNİ   : ${drState.attachments}` : '',
        '',
        evalRes.fullStatutoryBlock,
        '',
        evalRes.possibleOutcomesBlock,
      ].filter((x) => x !== '').join('\n');
      return {
        docTypeLabel: drState.isMuhakkik ? 'MUHAKKİK SORUŞTURMA RAPORU' : 'RAPOR',
        unitHeader: drState.unitHeader,
        dateTime: `${drState.reportDate} • Saat: ${drState.reportTime}`,
        subject: drState.subject || (drState.isMuhakkik ? 'Muhakkik Soruşturma Raporu' : 'Disiplin Durum Bildirim Raporu'),
        rawNarrative: drState.rawNarrative,
        extraFieldsSummary: extra,
        legalBasisHint: '7068 sayılı Kanun m.6, m.7, m.8, m.14, m.29 ve m.31',
        signatureBlock: formatSingleSignatureBlock(store.settings.officerProfile, false),
        singleSignatureOnly: true,
      };
    };

    container.querySelector('#dr-gen-off')?.addEventListener('click', () => {
      drState.generatedReport = buildOfflineOfficialDocument(buildDocParams());
      app.toast('Resmî rapor oluşturuldu ✓');
      draw();
    });
    container.querySelector('#dr-gen-ai')?.addEventListener('click', async () => {
      drState.busy = true; draw();
      drState.generatedReport = await formatOfficialDocumentWithAi(buildDocParams());
      drState.busy = false;
      app.toast('AI ile resmî rapor düzenlendi ✓');
      draw();
    });
    container.querySelector('#dr-a4')?.addEventListener('click', () => openA4PreviewModal(app, drState.subject || 'RAPOR', drState.generatedReport));
    container.querySelector('#dr-copy')?.addEventListener('click', () => app.copyText(drState.generatedReport, 'Rapor kopyalandı ✓'));
    container.querySelector('#dr-pdf')?.addEventListener('click', () => printOfficialA4Pdf(drState.subject || 'RAPOR', drState.generatedReport));
    container.querySelector('#dr-docx')?.addEventListener('click', () => { downloadOfficialDocx(drState.subject || 'RAPOR', drState.generatedReport); app.toast('Word (.docx) indirildi ✓'); });
    container.querySelector('#dr-save')?.addEventListener('click', () => {
      store.userData.incidentRecords.unshift({
        id: `dr_${Date.now()}`,
        category: 'DISIPLIN_RAPORU',
        role: drState.isMuhakkik ? 'MUHAKKIK' : 'AMIR',
        title: drState.subject || (drState.isMuhakkik ? 'Muhakkik Soruşturma Raporu' : 'Disiplin Raporu'),
        incidentDateTime: `${drState.reportDate} ${drState.reportTime}`,
        authorityInfo: evalRes.isStatusReportOnly ? 'Durum Bildirimi' : evalRes.recommendedTier.shortTitle,
        generatedDocument: drState.generatedReport,
      });
      saveUserData();
      app.toast('Disiplin raporu kaydedildi ✓');
      draw();
    });

    container.querySelectorAll('[data-dr-a4]').forEach((b) => b.addEventListener('click', () => { const r = savedReports.find((x) => x.id === b.getAttribute('data-dr-a4')); if (r) openA4PreviewModal(app, r.title, r.generatedDocument); }));
    container.querySelectorAll('[data-dr-copy]').forEach((b) => b.addEventListener('click', () => { const r = savedReports.find((x) => x.id === b.getAttribute('data-dr-copy')); if (r) app.copyText(r.generatedDocument, 'Kopyalandı ✓'); }));
    container.querySelectorAll('[data-dr-del]').forEach((b) => b.addEventListener('click', () => {
      const id = b.getAttribute('data-dr-del');
      store.userData.incidentRecords = store.userData.incidentRecords.filter((x) => x.id !== id);
      saveUserData();
      draw();
    }));
  };
  draw();
}

// ============================================================================
// 6. IncidentWorkflowScreen (29 Subtypes across Adlî / İdarî / Disiplin)
// ============================================================================
const iwState = {
  tab: 0,
  category: 'ADLI',
  subType: 'Adlî Arama & Elkoyma',
  role: 'MEMUR',
  outputFormat: 'TUTANAK',
  unitHeader: '',
  date: formatTodayTr(),
  startTime: formatNowTimeTr(),
  endTime: formatNowTimeTr(),
  location: '',
  parties: '',
  evidence: '',
  narrative: '',
  generatedDoc: '',
  busy: false,
};

export function renderIncidentWorkflowScreen(container, app) {
  if (!iwState.unitHeader && store.settings.officerProfile?.dutyUnit) iwState.unitHeader = store.settings.officerProfile.dutyUnit;
  const subTypesMap = store.bundle?.incidentSubTypes || { ADLI: [], IDARI: [], DISIPLIN: [] };
  const profiles = store.bundle?.incidentProfiles || {};

  const draw = () => {
    const subs = subTypesMap[iwState.category] || [];
    if (subs.length && !subs.includes(iwState.subType)) iwState.subType = subs[0];
    const profile = profiles[iwState.subType] || {
      defaultDocTitle: iwState.category === 'DISIPLIN' ? 'RAPOR' : 'OLAY TESPİT TUTANAĞI',
      tutanakLegalBasis: '2559 sayılı PVSK; 5271 sayılı CMK; 7068 sayılı Kanun.',
      tutanakOfficialAction: 'Gerekli işlemler yasal usulüne uygun şekilde tamamlanarak tutanağa bağlanmıştır.',
      criticalTimeAndFormRules: [],
    };
    const saved = (store.userData.incidentRecords || []).filter((r) => r.category !== 'DISIPLIN_RAPORU');

    container.innerHTML = `
      <header class="topbar">
        <div class="topbar-row">
          <button class="icon-btn" id="iw-back">${icon('arrowBack', 22)}</button>
          <div class="topbar-title-wrap">
            <h1 class="topbar-title">Adım Adım Olay Yönetimi</h1>
            <div class="topbar-subtitle">29 Adlî / İdarî / Disiplin Olay Türü • Temiz Resmî Tutanak</div>
          </div>
        </div>
        <div class="tabs-bar">
          <button class="tab-btn ${iwState.tab === 0 ? 'active' : ''}" data-iwt="0">Yeni Olay Akışı</button>
          <button class="tab-btn ${iwState.tab === 1 ? 'active' : ''}" data-iwt="1">Kayıtlı Olaylar (${saved.length})</button>
        </div>
      </header>
      <div class="page-pad stack-12">
        ${iwState.tab === 1 ? `
          ${!saved.length ? `<p class="muted" style="text-align:center;padding:40px">Henüz kayıtlı olay tutanağı yok.</p>` : saved.map((r) => `
            <div class="card card-pad stack-12">
              <div class="row-between">
                ${lawBadge(`${r.category} • ${r.subType}`, '#1D4ED8')}
                <div class="row">
                  <button class="btn btn-outlined btn-sm" data-iw-a4="${r.id}">A4 Önizle</button>
                  <button class="btn btn-outlined btn-sm" data-iw-copy="${r.id}">${icon('copy', 14)}</button>
                  <button class="icon-btn" data-iw-del="${r.id}">${icon('delete', 16, 'var(--error)')}</button>
                </div>
              </div>
              <div class="fw-bold">${esc(r.title)}</div>
              <div class="muted" style="font-size:12px">${esc(r.incidentDateTime)}</div>
            </div>`).join('')}
        ` : `
          <div class="card card-pad stack-12">
            <div class="field-label">1. OLAY KATEGORİSİ &amp; ROL</div>
            <div class="chip-wrap">
              ${[['ADLI', 'Adlî Olay (13)'], ['IDARI', 'İdarî Olay (12)'], ['DISIPLIN', 'Disiplin (4)']].map(([k, lbl]) => `
                <button class="chip ${iwState.category === k ? 'selected' : ''}" data-iwcat="${k}">${lbl}</button>
              `).join('')}
            </div>
            <div class="chip-wrap">
              ${[['MEMUR', 'Polis Memuru'], ['AMIR', 'Polis Amiri'], ['MUHAKKIK', 'Muhakkik']].map(([k, lbl]) => `
                <button class="chip ${iwState.role === k ? 'tonal' : ''}" data-iwrole="${k}">${lbl}</button>
              `).join('')}
            </div>
            <div class="field-label">OLAY ALT TÜRÜ</div>
            <div class="chip-wrap">
              ${subs.map((st) => `<button class="chip ${iwState.subType === st ? 'selected' : ''}" data-iwsub="${esc(st)}">${esc(st)}</button>`).join('')}
            </div>
            ${profile.criticalTimeAndFormRules?.length ? `
              <div class="puf-nokta-box">
                <div class="puf-nokta-label">★ GÖREVLİ EKRAN REHBERİ (TUTANAĞA YAZILMAZ)</div>
                <ul style="margin:4px 0 0;padding-left:18px;font-size:12.5px">
                  ${profile.criticalTimeAndFormRules.map((r) => `<li>${esc(r)}</li>`).join('')}
                </ul>
              </div>
            ` : ''}
          </div>

          <div class="card card-pad stack-12">
            <div class="field-label">2. OLAY BİLGİLERİ (? REHBERLİ)</div>
            <div class="grid-2">
              ${helpFieldHtml({ id: 'iw-unit', label: 'Birim', value: iwState.unitHeader, helpKey: 'unit' })}
              ${helpFieldHtml({ id: 'iw-loc', label: 'Olay Yeri / Adres', value: iwState.location, placeholder: 'Mahalle, Cadde, No / Mevki', helpKey: 'unit' })}
              ${helpFieldHtml({ id: 'iw-date', label: 'Tarih', value: iwState.date, helpKey: 'date', quickBtn: `<button class="chip" style="padding:2px 8px;font-size:11px" id="iw-today">Bugün</button>` })}
              ${helpFieldHtml({ id: 'iw-start', label: 'Başlama Saati (HH:mm)', value: iwState.startTime, helpKey: 'time', quickBtn: `<button class="chip" style="padding:2px 8px;font-size:11px" id="iw-now">Şimdi</button>` })}
              ${helpFieldHtml({ id: 'iw-end', label: 'Bitiş Saati (HH:mm)', value: iwState.endTime, helpKey: 'time' })}
            </div>
            ${helpFieldHtml({ id: 'iw-parties', label: 'Taraflar / Hazır Bulunanlar / Tanıklar', value: iwState.parties, multiline: true, helpKey: 'parties' })}
            ${helpFieldHtml({ id: 'iw-evid', label: 'Elkonulan Eşya / Delil / Mühür No', value: iwState.evidence, multiline: true, helpKey: 'evidence' })}
            ${helpFieldHtml({ id: 'iw-narr', label: 'Olayın Özeti ve Yapılan Somut İşlemler', value: iwState.narrative, multiline: true, helpKey: 'narrative' })}
            <div class="field-label">3. ÇIKTI FORMATI</div>
            <div class="chip-wrap">
              ${[['TUTANAK', 'Tutanak'], ['RAPOR', 'Rapor'], ['UST_YAZI', 'Üst Yazı (T.C. Antetli)']].map(([k, lbl]) => `
                <button class="chip ${iwState.outputFormat === k ? 'selected' : ''}" data-iwfmt="${k}">${lbl}</button>
              `).join('')}
            </div>
            <div class="row" style="flex-wrap:wrap">
              <button class="btn btn-primary" id="iw-gen-off">Belge Oluştur (Standart)</button>
              <button class="btn btn-tonal" id="iw-gen-ai" ${iwState.busy ? 'disabled' : ''}>${icon('sparkle', 15)} ${iwState.busy ? 'Düzenleniyor...' : 'AI ile Düzenle'}</button>
            </div>
          </div>

          ${iwState.generatedDoc ? `
            <div class="card card-pad stack-12">
              <div class="row-between" style="flex-wrap:wrap">
                <div class="fw-bold">Hazırlanan Belge</div>
                <div class="row" style="flex-wrap:wrap">
                  <button class="btn btn-outlined btn-sm" id="iw-a4">A4 Önizle</button>
                  <button class="btn btn-outlined btn-sm" id="iw-copy">${icon('copy', 14)} Kopyala</button>
                  <button class="btn btn-tonal btn-sm" id="iw-save">Kaydet</button>
                  <button class="btn btn-tonal btn-sm" id="iw-pdf">PDF</button>
                  <button class="btn btn-primary btn-sm" id="iw-docx">Word (.docx)</button>
                </div>
              </div>
              <textarea id="iw-out" class="text-area" style="min-height:260px;font-family:monospace;font-size:12.5px">${esc(iwState.generatedDoc)}</textarea>
            </div>
          ` : ''}
        `}
      </div>
    `;

    const bind = (id, key) => container.querySelector(`#${id}`)?.addEventListener('input', (e) => { iwState[key] = e.target.value; });
    bind('iw-unit', 'unitHeader'); bind('iw-loc', 'location'); bind('iw-date', 'date');
    bind('iw-start', 'startTime'); bind('iw-end', 'endTime'); bind('iw-parties', 'parties');
    bind('iw-evid', 'evidence'); bind('iw-narr', 'narrative'); bind('iw-out', 'generatedDoc');

    container.querySelector('#iw-back')?.addEventListener('click', () => app.back());
    container.querySelectorAll('[data-iwt]').forEach((b) => b.addEventListener('click', () => { iwState.tab = Number(b.getAttribute('data-iwt')); draw(); }));
    container.querySelectorAll('[data-iwcat]').forEach((b) => b.addEventListener('click', () => { iwState.category = b.getAttribute('data-iwcat'); draw(); }));
    container.querySelectorAll('[data-iwrole]').forEach((b) => b.addEventListener('click', () => { iwState.role = b.getAttribute('data-iwrole'); draw(); }));
    container.querySelectorAll('[data-iwsub]').forEach((b) => b.addEventListener('click', () => { iwState.subType = b.getAttribute('data-iwsub'); draw(); }));
    container.querySelectorAll('[data-iwfmt]').forEach((b) => b.addEventListener('click', () => { iwState.outputFormat = b.getAttribute('data-iwfmt'); draw(); }));
    container.querySelector('#iw-today')?.addEventListener('click', () => { iwState.date = formatTodayTr(); draw(); });
    container.querySelector('#iw-now')?.addEventListener('click', () => { iwState.startTime = formatNowTimeTr(); iwState.endTime = formatNowTimeTr(); draw(); });
    container.querySelectorAll('[data-help]').forEach((b) => b.addEventListener('click', () => app.openFieldHelp(HELP_GUIDES[b.getAttribute('data-help')] || HELP_GUIDES.narrative)));

    const buildParams = () => {
      const docLabel = iwState.outputFormat === 'UST_YAZI' ? 'ÜST YAZI' : iwState.outputFormat === 'RAPOR' ? 'RAPOR' : profile.defaultDocTitle;
      const extra = [
        iwState.location ? `OLAY YERİ          : ${iwState.location}` : '',
        `BAŞLAMA / BİTİŞ    : ${iwState.startTime} – ${iwState.endTime}`,
        iwState.parties ? `TARAFLAR / TANIKLAR:\n${iwState.parties}` : '',
        iwState.evidence ? `DELİLLER / EŞYALAR :\n${iwState.evidence}` : '',
        `YAPILAN İŞLEM      : ${profile.tutanakOfficialAction}`,
      ].filter(Boolean).join('\n');
      return {
        docTypeLabel: docLabel,
        unitHeader: iwState.unitHeader,
        dateTime: `${iwState.date} (${iwState.startTime} – ${iwState.endTime})`,
        subject: iwState.subType,
        rawNarrative: iwState.narrative,
        extraFieldsSummary: extra,
        legalBasisHint: profile.tutanakLegalBasis,
        signatureBlock: formatSingleSignatureBlock(store.settings.officerProfile, false),
        singleSignatureOnly: iwState.outputFormat !== 'TUTANAK',
      };
    };

    container.querySelector('#iw-gen-off')?.addEventListener('click', () => { iwState.generatedDoc = buildOfflineOfficialDocument(buildParams()); app.toast('Belge oluşturuldu ✓'); draw(); });
    container.querySelector('#iw-gen-ai')?.addEventListener('click', async () => { iwState.busy = true; draw(); iwState.generatedDoc = await formatOfficialDocumentWithAi(buildParams()); iwState.busy = false; app.toast('AI ile düzenlendi ✓'); draw(); });
    container.querySelector('#iw-a4')?.addEventListener('click', () => openA4PreviewModal(app, profile.defaultDocTitle, iwState.generatedDoc));
    container.querySelector('#iw-copy')?.addEventListener('click', () => app.copyText(iwState.generatedDoc, 'Belge kopyalandı ✓'));
    container.querySelector('#iw-pdf')?.addEventListener('click', () => printOfficialA4Pdf(profile.defaultDocTitle, iwState.generatedDoc));
    container.querySelector('#iw-docx')?.addEventListener('click', () => { downloadOfficialDocx(profile.defaultDocTitle, iwState.generatedDoc); app.toast('Word (.docx) indirildi ✓'); });
    container.querySelector('#iw-save')?.addEventListener('click', () => {
      store.userData.incidentRecords.unshift({
        id: `iw_${Date.now()}`,
        category: iwState.category,
        subType: iwState.subType,
        role: iwState.role,
        title: profile.defaultDocTitle,
        incidentDateTime: `${iwState.date} ${iwState.startTime}`,
        generatedDocument: iwState.generatedDoc,
      });
      saveUserData();
      app.toast('Olay kaydı saklandı ✓');
      draw();
    });

    container.querySelectorAll('[data-iw-a4]').forEach((b) => b.addEventListener('click', () => { const r = saved.find((x) => x.id === b.getAttribute('data-iw-a4')); if (r) openA4PreviewModal(app, r.title, r.generatedDocument); }));
    container.querySelectorAll('[data-iw-copy]').forEach((b) => b.addEventListener('click', () => { const r = saved.find((x) => x.id === b.getAttribute('data-iw-copy')); if (r) app.copyText(r.generatedDocument, 'Kopyalandı ✓'); }));
    container.querySelectorAll('[data-iw-del]').forEach((b) => b.addEventListener('click', () => { store.userData.incidentRecords = store.userData.incidentRecords.filter((x) => x.id !== b.getAttribute('data-iw-del')); saveUserData(); draw(); }));
  };
  draw();
}

// ============================================================================
// 7. BookmarksScreen (4 Tabs: Genel Notlar, Madde Notları, Favoriler, Geçmiş)
// ============================================================================
const bmUi = { tab: 0, query: '', cat: 'Tümü' };
const NOTE_CATS = ['Genel', 'Sınav Notu', 'Saha Uygulaması', 'Karşılaştırma', 'Önemli'];
const NOTE_COLORS = ['#1D4ED8', '#0F766E', '#B45309', '#B91C1C', '#6D28D9'];

export function renderBookmarksScreen(container, app) {
  const gn = store.userData.generalNotes || [];
  const an = store.userData.articleNotes || [];
  const bms = store.userData.bookmarks || [];
  const hist = store.userData.readingHistory || [];

  const openGeneralNoteEditor = (existing = null) => {
    let color = existing?.colorHex || NOTE_COLORS[0];
    app.openModal({
      title: existing ? 'Genel Notu Düzenle' : 'Yeni Genel Not Ekle',
      bodyHtml: `
        <div class="stack-12">
          <input id="gn-title" class="text-input" value="${esc(existing?.title || '')}" placeholder="Not başlığı..." />
          <select id="gn-cat" class="select-input">
            ${NOTE_CATS.map((c) => `<option value="${c}" ${existing?.category === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
          <div class="row">
            ${NOTE_COLORS.map((hex) => `<button type="button" data-gcol="${hex}" style="width:28px;height:28px;border-radius:50%;background:${hex};border:3px solid ${color === hex ? '#111827' : 'transparent'}"></button>`).join('')}
            <label class="row" style="margin-left:auto"><input type="checkbox" id="gn-pin" ${existing?.isPinned ? 'checked' : ''} /> Sabitle</label>
          </div>
          <textarea id="gn-body" class="text-area" style="min-height:140px" placeholder="Çalışma, sınav veya saha notunuzu yazın...">${esc(existing?.content || '')}</textarea>
        </div>
      `,
      footerHtml: `<button class="btn btn-primary" id="gn-save">Kaydet</button>`,
      onMount: (mEl) => {
        mEl.querySelectorAll('[data-gcol]').forEach((b) => b.addEventListener('click', () => {
          color = b.getAttribute('data-gcol');
          mEl.querySelectorAll('[data-gcol]').forEach((x) => { x.style.borderColor = x === b ? '#111827' : 'transparent'; });
        }));
        mEl.querySelector('#gn-save')?.addEventListener('click', () => {
          const content = mEl.querySelector('#gn-body').value.trim();
          const title = mEl.querySelector('#gn-title').value.trim() || 'Başlıksız Not';
          const category = mEl.querySelector('#gn-cat').value;
          const isPinned = mEl.querySelector('#gn-pin').checked;
          if (!content) return;
          if (existing) {
            Object.assign(existing, { title, content, category, colorHex: color, isPinned, updatedAt: Date.now() });
          } else {
            store.userData.generalNotes.unshift({ id: `gn_${Date.now()}`, title, content, category, colorHex: color, isPinned, updatedAt: Date.now() });
          }
          store.userData.generalNotes.sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0) || b.updatedAt - a.updatedAt);
          saveUserData();
          app.closeModal();
          app.toast('Not kaydedildi ✓');
          renderBookmarksScreen(container, app);
        });
      },
    });
  };

  const filteredGn = gn.filter((n) => {
    if (bmUi.cat !== 'Tümü' && n.category !== bmUi.cat) return false;
    if (!bmUi.query.trim()) return true;
    return normalizeTr(`${n.title} ${n.content} ${n.category}`).includes(normalizeTr(bmUi.query));
  });

  container.innerHTML = `
    <header class="topbar">
      <div class="topbar-row">
        <button class="icon-btn" id="bm-drawer">${icon('menu', 22)}</button>
        <div class="topbar-title-wrap"><h1 class="topbar-title">Not Defteri &amp; Favoriler</h1></div>
        ${(gn.length || an.length) ? `<button class="btn btn-tonal btn-sm" id="bm-export-md">${icon('download', 14)} .md Dışa Aktar</button>` : ''}
      </div>
      <div class="tabs-bar">
        <button class="tab-btn ${bmUi.tab === 0 ? 'active' : ''}" data-bmt="0">Genel Notlar (${gn.length})</button>
        <button class="tab-btn ${bmUi.tab === 1 ? 'active' : ''}" data-bmt="1">Madde Notları (${an.length})</button>
        <button class="tab-btn ${bmUi.tab === 2 ? 'active' : ''}" data-bmt="2">Favoriler (${bms.length})</button>
        <button class="tab-btn ${bmUi.tab === 3 ? 'active' : ''}" data-bmt="3">Geçmiş (${hist.length})</button>
      </div>
    </header>
    <div class="page-pad stack-12">
      ${bmUi.tab === 0 ? `
        <div class="row-between" style="flex-wrap:wrap">
          <div class="search-input-box" style="flex:1;min-width:200px">
            <span class="search-ico">${icon('search', 16)}</span>
            <input id="gn-search" class="text-input" value="${esc(bmUi.query)}" placeholder="Genel notlarda ara..." />
          </div>
          <button class="btn btn-primary" id="gn-add-btn">${icon('add', 16, '#fff')} Genel Not Ekle</button>
        </div>
        <div class="chip-row" style="padding:2px 0">
          ${['Tümü', ...NOTE_CATS].map((c) => `<button class="chip ${bmUi.cat === c ? 'selected' : ''}" data-gcat="${c}">${c}</button>`).join('')}
        </div>
        ${!filteredGn.length ? `<p class="muted" style="text-align:center;padding:40px">Henüz genel not yok. "+ Genel Not Ekle" ile sınav veya saha notları tutabilirsiniz.</p>` : filteredGn.map((n) => `
          <div class="card" style="display:flex">
            <div style="width:5px;background:${n.colorHex || '#1D4ED8'}"></div>
            <div class="card-pad" style="flex:1">
              <div class="row-between">
                <div class="row">${lawBadge(n.category, n.colorHex || '#1D4ED8')} ${n.isPinned ? icon('pin', 14, 'var(--secondary)') : ''}</div>
                <div class="row">
                  <button class="icon-btn" style="width:30px;height:30px" data-gn-copy="${n.id}">${icon('copy', 15)}</button>
                  <button class="icon-btn" style="width:30px;height:30px" data-gn-edit="${n.id}">${icon('edit', 15)}</button>
                  <button class="icon-btn" style="width:30px;height:30px" data-gn-del="${n.id}">${icon('delete', 15, 'var(--error)')}</button>
                </div>
              </div>
              <div class="fw-bold" style="margin-top:6px">${esc(n.title)}</div>
              <div style="margin-top:4px;white-space:pre-wrap;font-size:13.5px">${esc(n.content)}</div>
            </div>
          </div>`).join('')}
      ` : bmUi.tab === 1 ? `
        ${!an.length ? `<p class="muted" style="text-align:center;padding:40px">Madde okuyucu içinden herhangi bir maddeye özel not ekleyebilirsiniz.</p>` : an.map((n) => {
          const law = getLawById(n.lawId);
          return `
            <div class="card card-pad stack-12">
              <div class="row-between">
                <button class="chip tonal" data-open-art="${n.lawId}::${n.orderIndex}">${esc(law?.code || n.lawId)} ${esc(n.articleNumber)} →</button>
                <div class="row">
                  <button class="icon-btn" data-an-copy="${n.id}">${icon('copy', 15)}</button>
                  <button class="icon-btn" data-an-del="${n.id}">${icon('delete', 15, 'var(--error)')}</button>
                </div>
              </div>
              <div style="white-space:pre-wrap">${esc(n.content)}</div>
            </div>`;
        }).join('')}
      ` : bmUi.tab === 2 ? `
        ${!bms.length ? `<p class="muted" style="text-align:center;padding:40px">Henüz favori madde eklemediniz.</p>` : bms.map((b) => `
          <div class="card card-pad row-between" style="cursor:pointer" data-open-art="${b.lawId}::${b.orderIndex}">
            <div style="flex:1;min-width:0">
              ${lawBadge(`${b.lawCode} ${b.articleNumber}`, '#B48323')}
              <div class="fw-bold" style="margin-top:4px">${esc(b.title || b.articleNumber)}</div>
              <div class="muted" style="font-size:12.5px">${esc(b.snippet || '')}...</div>
            </div>
            <button class="icon-btn" data-bm-rm="${b.articleId}">${icon('delete', 16, 'var(--error)')}</button>
          </div>`).join('')}
      ` : `
        ${!hist.length ? `<p class="muted" style="text-align:center;padding:40px">Henüz okuma geçmişiniz yok.</p>` : hist.map((h) => {
          const law = getLawById(h.lawId);
          return `
            <button class="card card-pad row-between" style="text-align:left;width:100%" data-open-art="${h.lawId}::${h.orderIndex}">
              <div>
                ${lawBadge(law?.code || h.lawId, law?.accentHex || '#0F2557')}
                <div class="fw-bold" style="margin-top:4px">${esc(h.articleNumber)} — ${esc(law?.shortTitle || '')}</div>
              </div>
              ${icon('arrowRight', 18)}
            </button>`;
        }).join('')}
      `}
    </div>
  `;

  container.querySelector('#bm-drawer')?.addEventListener('click', () => app.openDrawer());
  container.querySelectorAll('[data-bmt]').forEach((b) => b.addEventListener('click', () => { bmUi.tab = Number(b.getAttribute('data-bmt')); renderBookmarksScreen(container, app); }));
  container.querySelector('#gn-add-btn')?.addEventListener('click', () => openGeneralNoteEditor(null));
  container.querySelector('#gn-search')?.addEventListener('input', (e) => { bmUi.query = e.target.value; renderBookmarksScreen(container, app); });
  container.querySelectorAll('[data-gcat]').forEach((b) => b.addEventListener('click', () => { bmUi.cat = b.getAttribute('data-gcat'); renderBookmarksScreen(container, app); }));
  container.querySelectorAll('[data-gn-copy]').forEach((b) => b.addEventListener('click', () => { const n = gn.find((x) => x.id === b.getAttribute('data-gn-copy')); if (n) app.copyText(`${n.title}\n\n${n.content}`, 'Not kopyalandı ✓'); }));
  container.querySelectorAll('[data-gn-edit]').forEach((b) => b.addEventListener('click', () => { const n = gn.find((x) => x.id === b.getAttribute('data-gn-edit')); if (n) openGeneralNoteEditor(n); }));
  container.querySelectorAll('[data-gn-del]').forEach((b) => b.addEventListener('click', () => { store.userData.generalNotes = gn.filter((x) => x.id !== b.getAttribute('data-gn-del')); saveUserData(); renderBookmarksScreen(container, app); }));
  container.querySelectorAll('[data-an-copy]').forEach((b) => b.addEventListener('click', () => { const n = an.find((x) => x.id === b.getAttribute('data-an-copy')); if (n) app.copyText(n.content, 'Not kopyalandı ✓'); }));
  container.querySelectorAll('[data-an-del]').forEach((b) => b.addEventListener('click', () => { store.userData.articleNotes = an.filter((x) => x.id !== b.getAttribute('data-an-del')); saveUserData(); renderBookmarksScreen(container, app); }));
  container.querySelectorAll('[data-bm-rm]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); store.userData.bookmarks = bms.filter((x) => x.articleId !== b.getAttribute('data-bm-rm')); saveUserData(); renderBookmarksScreen(container, app); }));
  container.querySelectorAll('[data-open-art]').forEach((el) => el.addEventListener('click', () => { const [lid, oidx] = el.getAttribute('data-open-art').split('::'); app.navigate(`reader/${lid}/${oidx}?filter=all`); }));
  container.querySelector('#bm-export-md')?.addEventListener('click', () => {
    const md = exportAllNotesMarkdown();
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'MevzuatAI-Calisma-Notlarim.md'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    app.toast('Tüm notlar Markdown (.md) olarak indirildi ✓');
  });
}

// ============================================================================
// 8. PdfUpdateScreen (Update Existing Law or Add Custom Law from Text/JSON)
// ============================================================================
function parseArticlesFromRawText(rawText, lawId) {
  const regex = /^(?:Ek\s+Geçici\s+|Geçici\s+|Ek\s+|Mükerrer\s+)?Madde\s+(\d+(?:\/[A-Za-z])?)\s*[-–:.]?\s*(.*)$/i;
  const lines = String(rawText || '').split(/\r?\n/);
  const articles = [];
  let cur = null;

  for (const line of lines) {
    const t = line.trim();
    const m = t.match(regex);
    if (m) {
      if (cur) articles.push(cur);
      const isEk = /^Ek\s+Madde/i.test(t);
      const isGec = /^Geçici/i.test(t);
      const sn = isEk ? `Ek ${m[1]}` : isGec ? `Geçici ${m[1]}` : m[1];
      cur = {
        id: `${lawId}_${articles.length}`,
        lawId,
        orderIndex: articles.length,
        articleNumber: isEk ? `Ek Madde ${m[1]}` : isGec ? `Geçici Madde ${m[1]}` : `Madde ${m[1]}`,
        shortNumber: sn,
        title: '',
        chapter: '',
        content: m[2] ? m[2].trim() : '',
      };
    } else if (cur && t) {
      cur.content = cur.content ? `${cur.content}\n${t}` : t;
    }
  }
  if (cur) articles.push(cur);
  return articles.map((a) => ({ ...a, normalizedText: normalizeTr(`${a.articleNumber} ${a.title} ${a.content}`) }));
}

export function renderPdfUpdateScreen(container, app, preselectedLawId = null) {
  let targetLawId = preselectedLawId || store.catalog[0]?.id || 'anayasa_2709';
  let tab = 0;

  const draw = () => {
    container.innerHTML = `
      <header class="topbar">
        <div class="topbar-row">
          <button class="icon-btn" id="pu-back">${icon('arrowBack', 22)}</button>
          <div class="topbar-title-wrap"><h1 class="topbar-title">PDF / Metin ile Mevzuat Güncelle</h1></div>
        </div>
        <div class="tabs-bar">
          <button class="tab-btn ${tab === 0 ? 'active' : ''}" data-put="0">Mevcut Kanunu Güncelle</button>
          <button class="tab-btn ${tab === 1 ? 'active' : ''}" data-put="1">Yeni Mevzuat Ekle</button>
        </div>
      </header>
      <div class="page-pad stack-12">
        <div class="card card-pad" style="background:color-mix(in srgb,var(--primary-container) 45%,transparent)">
          Resmî Gazete veya mevzuat.gov.tr metnini (veya .txt/.json dosyasını) yükleyip yapıştırın. Uygulama maddeleri <code>shortNumber</code> üzerinden karşılaştırır; mevcut favori ve madde notlarınızı koruyarak günceller.
        </div>

        ${tab === 0 ? `
          <div class="card card-pad stack-12">
            <label class="field-label">1. Güncellenecek Mevzuatı Seçin</label>
            <select id="pu-law-sel" class="select-input">
              ${store.catalog.map((l) => `<option value="${l.id}" ${l.id === targetLawId ? 'selected' : ''}>${esc(l.code)} — ${esc(l.shortTitle)} (${l.articleCount} madde)</option>`).join('')}
            </select>
            <label class="field-label">2. Güncel Mevzuat Metnini Yapıştırın veya Dosya Seçin</label>
            <input type="file" id="pu-file" accept=".txt,.json" class="text-input" />
            <textarea id="pu-text" class="text-area" style="min-height:170px" placeholder="Madde 1 - ...&#10;Madde 2 - ..."></textarea>
            <button class="btn btn-primary" id="pu-apply-update">Maddeleri Karşılaştır ve Güncelle</button>
          </div>
        ` : `
          <div class="card card-pad stack-12">
            <div class="grid-2">
              <input id="pn-code" class="text-input" placeholder="Kısa Kod (ör. YÖN-2026)" />
              <input id="pn-num" class="text-input" placeholder="Kanun/Yönetmelik No" />
            </div>
            <input id="pn-title" class="text-input" placeholder="Tam Başlık" />
            <textarea id="pn-text" class="text-area" style="min-height:170px" placeholder="Madde 1 - ...&#10;Madde 2 - ..."></textarea>
            <button class="btn btn-primary" id="pu-create-new">Kütüphaneye Yeni Mevzuat Ekle</button>
          </div>
        `}
      </div>
    `;

    container.querySelector('#pu-back')?.addEventListener('click', () => app.back());
    container.querySelectorAll('[data-put]').forEach((b) => b.addEventListener('click', () => { tab = Number(b.getAttribute('data-put')); draw(); }));
    container.querySelector('#pu-law-sel')?.addEventListener('change', (e) => { targetLawId = e.target.value; });
    container.querySelector('#pu-file')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (f) container.querySelector('#pu-text').value = await f.text();
    });
    container.querySelector('#pu-apply-update')?.addEventListener('click', async () => {
      const raw = container.querySelector('#pu-text').value.trim();
      const parsed = parseArticlesFromRawText(raw, targetLawId);
      if (!parsed.length) { app.toast('Metinde "Madde X" formatında madde bulunamadı.'); return; }
      const existing = await getLawArticles(targetLawId);
      const mapBySn = new Map(existing.map((a) => [normalizeTr(a.shortNumber), a]));
      let updated = 0;
      let added = 0;
      const merged = [...existing];
      for (const p of parsed) {
        const key = normalizeTr(p.shortNumber);
        if (mapBySn.has(key)) {
          const old = mapBySn.get(key);
          const idx = merged.findIndex((x) => x.id === old.id);
          if (idx >= 0 && old.normalizedText !== p.normalizedText) {
            merged[idx] = { ...old, content: p.content, normalizedText: p.normalizedText };
            updated++;
          }
        } else {
          merged.push({ ...p, orderIndex: merged.length });
          added++;
        }
      }
      store.userData.lawOverrides[targetLawId] = merged;
      store.lawCache.delete(targetLawId);
      rebuildCatalog();
      saveUserData();
      app.toast(`Güncellendi: ${updated} değişen, ${added} yeni madde ✓`);
      app.navigate(`law/${targetLawId}`);
    });
    container.querySelector('#pu-create-new')?.addEventListener('click', () => {
      const code = container.querySelector('#pn-code').value.trim().toUpperCase() || 'ÖZEL';
      const title = container.querySelector('#pn-title').value.trim();
      const raw = container.querySelector('#pn-text').value.trim();
      const id = `custom_${Date.now()}`;
      const arts = parseArticlesFromRawText(raw, id);
      if (!title || !arts.length) { app.toast('Başlık ve en az 1 madde ("Madde 1 - ...") girin.'); return; }
      store.userData.customLaws.push({
        id, code, lawNumber: container.querySelector('#pn-num').value.trim(),
        title, shortTitle: title, category: 'Kolluk Mevzuatı', accentHex: '#0F766E', articles: arts,
      });
      rebuildCatalog();
      saveUserData();
      app.toast(`${title} (${arts.length} madde) eklendi ✓`);
      app.navigate(`law/${id}`);
    });
  };
  draw();
}

// ============================================================================
// 9. SettingsScreen (10 AI Providers, 12 Gemini Models, TTS, Theme, OfficerProfile, Backup, Skills)
// ============================================================================
let selectedSettingsProvider = null;

export function renderSettingsScreen(container, app) {
  const providers = store.bundle?.aiProviders || [];
  if (!selectedSettingsProvider) selectedSettingsProvider = store.settings.activeProvider || 'GEMINI';
  let liveGeminiModels = [];
  let remoteManifest = null;
  let manifestStatus = 'GitHub OTA manifest durumu kontrol ediliyor...';

  const fetchUpdateManifest = async (showToast = false) => {
    try {
      const resp = await fetch(`./updates/manifest.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      remoteManifest = await resp.json();
      const localCode = Number(store.bundle?.version?.code || 0);
      const remoteCode = Number(remoteManifest.appVersionCode || 0);
      const apkMb = remoteManifest.apkSizeBytes ? `${(remoteManifest.apkSizeBytes / 1048576).toFixed(1)} MB` : '';
      manifestStatus = remoteCode > localCode
        ? `Yeni sürüm mevcut: v${remoteManifest.appVersionName} (Sürüm #${remoteCode}) — Sayfayı yenileyerek veya güncel APK'yı indirerek alabilirsiniz.`
        : `Güncel sürüm: v${remoteManifest.appVersionName} (Sürüm #${remoteCode}) • ${remoteManifest.files?.length || 0} delta veri dosyası doğrulandı${apkMb ? ` • APK ${apkMb}` : ''}.`;
      if (showToast) app.toast(remoteCode > localCode ? `Yeni sürüm bulundu: #${remoteCode}` : 'Tüm veriler ve sürüm güncel ✓');
    } catch (err) {
      manifestStatus = `Yüklü Sürüm: v${store.bundle?.version?.name || '1.2.0'} (Sürüm #${store.bundle?.version?.code || 14}) • GitHub Releases ile otomatik senkronize.`;
      if (showToast) app.toast('Manifest kontrol edilemedi (çevrimdışı veya yerel önizleme).');
    }
    draw();
  };

  const draw = () => {
    const provMeta = providers.find((p) => p.id === selectedSettingsProvider) || providers[0];
    const cred = getCredential(provMeta.id);
    const activeCred = getCredential(store.settings.activeProvider);
    const configuredCount = getConfiguredProviders().length;
    const prof = store.settings.officerProfile || {};
    const skills = getAllSkills();
    const disabledSkills = new Set(store.settings.disabledSkillIds || []);
    const totalArticles = store.catalog.reduce((s, l) => s + (l.articleCount || 0), 0);

    container.innerHTML = `
      <header class="topbar">
        <div class="topbar-row">
          <button class="icon-btn" id="st-drawer">${icon('menu', 22)}</button>
          <div class="topbar-title-wrap"><h1 class="topbar-title">Ayarlar, Yapay Zeka &amp; Skill</h1></div>
        </div>
      </header>
      <div class="page-pad stack-12">
        <!-- 0. GitHub OTA & Delta Veri Güncelleme Merkezi -->
        <div class="card card-pad stack-12" style="border-color:color-mix(in srgb,var(--primary) 35%,var(--outline))">
          <div class="row">
            ${icon('sync', 22, 'var(--primary)')}
            <div>
              <div class="fw-bold" style="font-size:15.5px">Uygulama &amp; Veri Güncelleme Merkezi (GitHub OTA)</div>
              <div style="font-size:12px;color:var(--primary);font-weight:700">Yüklü: v${esc(store.bundle?.version?.name || '1.2.0')} (Sürüm #${esc(store.bundle?.version?.code || 14)}) • Delta SHA-256 Kanalı</div>
            </div>
          </div>
          <div class="muted" style="font-size:13px">${esc(manifestStatus)}</div>
          ${remoteManifest?.releaseNotes ? `<div style="font-size:12.5px;color:var(--on-surface)"><strong>Son Sürüm Notu (${esc(remoteManifest.releaseTag)}):</strong> ${esc(remoteManifest.releaseNotes)}</div>` : ''}
          <div class="row" style="flex-wrap:wrap">
            <button class="btn btn-outlined btn-sm" id="st-check-ota">${icon('sync', 15)} Güncellemeleri Denetle</button>
            <button class="btn btn-tonal btn-sm" id="st-reload-web">Web Verilerini Yenile</button>
            ${remoteManifest?.apkUrl ? `<a class="btn btn-primary btn-sm" href="${esc(remoteManifest.apkUrl)}" target="_blank" rel="noopener">${icon('download', 15, '#fff')} Güncel Android APK İndir (v${esc(remoteManifest.appVersionName)} #${esc(remoteManifest.appVersionCode)})</a>` : ''}
          </div>
          <div class="muted" style="font-size:11.5px">Android uygulamasında yalnızca değişen kanun/karar dosyaları (KB düzeyinde) otomatik indirilir; yeni APK sürümleri mevcut imzayla verileriniz, API anahtarlarınız ve notlarınız silinmeden kurulur.</div>
        </div>

        <!-- 1. 10 AI Providers Hub -->
        <div class="card card-pad stack-12">
          <div class="row">
            ${icon('sparkle', 22, 'var(--primary)')}
            <div>
              <div class="fw-bold" style="font-size:15.5px">10 Yapay Zeka Sağlayıcısı &amp; Modelleri</div>
              <div style="font-size:12px;color:var(--primary);font-weight:700">Aktif: ${esc(store.settings.activeProvider)} • ${esc(activeCred.model)} (${configuredCount} kayıtlı)</div>
            </div>
          </div>
          <div class="chip-wrap">
            ${providers.map((p) => {
              const hasKey = getCredential(p.id).apiKey.trim().length > 0;
              const isAct = store.settings.activeProvider === p.id;
              return `<button class="chip ${selectedSettingsProvider === p.id ? 'selected' : ''}" data-sp="${p.id}">${esc(p.displayName)}${isAct && hasKey ? ' ✓' : hasKey ? ' •' : ''}</button>`;
            }).join('')}
          </div>
          <input id="st-apikey" type="password" class="text-input" value="${esc(cred.apiKey)}" placeholder="${esc(provMeta.keyHint)}" />
          ${['CUSTOM', 'OPENROUTER', 'TOGETHER'].includes(provMeta.id) ? `<input id="st-baseurl" class="text-input" value="${esc(cred.baseUrl)}" placeholder="API Base URL" />` : ''}
          <input id="st-model" class="text-input" value="${esc(cred.model)}" placeholder="Model adı" />
          <div class="chip-wrap">
            ${(liveGeminiModels.length && provMeta.id === 'GEMINI' ? liveGeminiModels : provMeta.suggestedModels).map((m) => `
              <button class="chip ${cred.model === m ? 'tonal' : ''}" data-smod="${esc(m)}">${esc(m)}</button>
            `).join('')}
          </div>
          <div class="row" style="flex-wrap:wrap">
            <button class="btn btn-primary btn-sm" id="st-save-ai">Kaydet &amp; Aktif Yap</button>
            <button class="btn btn-outlined btn-sm" id="st-test-ai">Bağlantıyı Test Et</button>
            ${provMeta.id === 'GEMINI' ? `<button class="btn btn-tonal btn-sm" id="st-live-gem">Canlı Gemini Modellerini Kontrol Et</button>` : ''}
          </div>
        </div>

        <!-- 2. Tema, Yazı Boyutu & Gemini TTS Ses -->
        <div class="card card-pad stack-12">
          <div class="fw-bold" style="font-size:15.5px">Görünüm, Tema &amp; Sesli Okuma</div>
          <div class="chip-wrap">
            ${[['system', 'Sistem'], ['light', 'Açık Tema'], ['dark', 'Koyu Tema']].map(([k, lbl]) => `
              <button class="chip ${store.settings.themeMode === k ? 'selected' : ''}" data-theme-m="${k}">${lbl}</button>
            `).join('')}
          </div>
          <div class="row-between">
            <span class="field-label">Okuyucu Yazı Boyutu: ${store.settings.readerFontSize} pt</span>
            <input type="range" id="st-fontsize" min="13" max="26" value="${store.settings.readerFontSize}" />
          </div>
          <div class="field-label">Gemini Native AI Ses Seçimi</div>
          <div class="chip-wrap">
            ${(store.bundle?.geminiTtsVoices || []).map((v) => `
              <button class="chip ${store.settings.geminiTtsVoice === v.id ? 'selected' : ''}" data-ttsv="${v.id}">${esc(v.label)}</button>
            `).join('')}
          </div>
        </div>

        <!-- 3. OfficerProfile (İmza Profili) -->
        <div class="card card-pad stack-12">
          <div class="fw-bold" style="font-size:15.5px">Personel &amp; İmza Profili (Opsiyonel — Ad SOYAD (SicilNo))</div>
          <div class="grid-2">
            <input id="op-name" class="text-input" value="${esc(prof.fullName || '')}" placeholder="Ad Soyad" />
            <input id="op-badge" class="text-input" value="${esc(prof.badgeNumber || '')}" placeholder="Sicil No (otomatik birleştirilir)" />
            <input id="op-rank" class="text-input" value="${esc(prof.rank || '')}" placeholder="Rütbe / Unvan" />
            <input id="op-unit" class="text-input" value="${esc(prof.dutyUnit || '')}" placeholder="Görev / Birim" />
            <input id="op-phone" class="text-input" value="${esc(prof.phone || '')}" placeholder="Telefon (Opsiyonel)" />
            <input id="op-addr" class="text-input" value="${esc(prof.address || '')}" placeholder="Adres (Opsiyonel)" />
          </div>
          <div class="row-between">
            <span class="muted" style="font-size:12px">Önizleme: <strong>${esc(formatNameWithSicil(prof.fullName, prof.badgeNumber) || '—')}</strong></span>
            <button class="btn btn-primary btn-sm" id="op-save">Profili Kaydet</button>
          </div>
        </div>

        <!-- 4. Android <-> Web Çapraz Uyumlu API & Profil JSON Yedekleme -->
        <div class="card card-pad stack-12">
          <div class="fw-bold" style="font-size:15.5px">API Anahtarları &amp; Profil JSON Yedekleme (Android ↔ Web Uyumlu)</div>
          <div class="muted" style="font-size:13px">Android uygulamasından aldığınız <code>MevzuatAI-API-Profil-Yedek.json</code> dosyasını doğrudan Web'e, Web'deki yedeği doğrudan Android'e aktarabilirsiniz.</div>
          <div class="row" style="flex-wrap:wrap">
            <button class="btn btn-tonal btn-sm" id="st-exp-json">${icon('download', 15)} JSON Yedekle</button>
            <label class="btn btn-outlined btn-sm" style="cursor:pointer">${icon('upload', 15)} JSON Geri Yükle<input type="file" id="st-imp-json" accept=".json" style="display:none" /></label>
          </div>
        </div>

        <!-- 5. AI SKILL.md Yönetimi & İstatistikler -->
        <div class="card card-pad stack-12">
          <div class="row-between">
            <div class="fw-bold" style="font-size:15.5px">AI SKILL.md Kuralları (${skills.length})</div>
            <button class="btn btn-outlined btn-sm" id="st-open-pdf">PDF ile Mevzuat Güncelle</button>
          </div>
          ${skills.map((sk) => `
            <div class="row-between" style="padding:8px 10px;background:var(--surface-variant);border-radius:10px">
              <div>
                <div class="fw-bold" style="font-size:13px">${esc(sk.title)}</div>
                <div class="muted" style="font-size:11.5px">${esc(sk.fileName || sk.id)}</div>
              </div>
              <input type="checkbox" data-sk-toggle="${sk.id}" ${!disabledSkills.has(sk.id) ? 'checked' : ''} style="width:18px;height:18px" />
            </div>
          `).join('')}
          <div class="muted" style="font-size:12px;padding-top:6px">
            Kütüphane: <strong>${store.catalog.length} Mevzuat</strong> • <strong>${totalArticles} Madde</strong> • <strong>${store.precedents.length} Doğrulanmış Yargıtay &amp; Danıştay Kararı</strong> • Sürüm v${esc(store.bundle?.version?.name || '1.2.0')} (code ${esc(store.bundle?.version?.code || 13)})
          </div>
        </div>
      </div>
    `;

    container.querySelector('#st-drawer')?.addEventListener('click', () => app.openDrawer());
    container.querySelector('#st-check-ota')?.addEventListener('click', () => fetchUpdateManifest(true));
    container.querySelector('#st-reload-web')?.addEventListener('click', () => window.location.reload());
    container.querySelectorAll('[data-sp]').forEach((b) => b.addEventListener('click', () => { selectedSettingsProvider = b.getAttribute('data-sp'); draw(); }));
    container.querySelectorAll('[data-smod]').forEach((b) => b.addEventListener('click', () => { container.querySelector('#st-model').value = b.getAttribute('data-smod'); }));
    container.querySelector('#st-save-ai')?.addEventListener('click', () => {
      store.settings.credentials[provMeta.id] = {
        apiKey: container.querySelector('#st-apikey').value.trim(),
        model: container.querySelector('#st-model').value.trim() || provMeta.suggestedModels[0],
        baseUrl: container.querySelector('#st-baseurl')?.value.trim() || provMeta.defaultBaseUrl,
      };
      store.settings.activeProvider = provMeta.id;
      saveSettings();
      app.toast(`${provMeta.displayName} kaydedildi ve aktif yapıldı ✓`);
      draw();
    });
    container.querySelector('#st-test-ai')?.addEventListener('click', async () => {
      store.settings.credentials[provMeta.id] = {
        apiKey: container.querySelector('#st-apikey').value.trim(),
        model: container.querySelector('#st-model').value.trim() || provMeta.suggestedModels[0],
        baseUrl: container.querySelector('#st-baseurl')?.value.trim() || provMeta.defaultBaseUrl,
      };
      saveSettings();
      app.toast('Bağlantı test ediliyor...');
      try {
        const msg = await testProviderConnection(provMeta.id);
        app.toast(`✓ ${msg}`);
      } catch (e) {
        app.toast(`Hata: ${e.message}`);
      }
    });
    container.querySelector('#st-live-gem')?.addEventListener('click', async () => {
      store.settings.credentials.GEMINI = {
        apiKey: container.querySelector('#st-apikey').value.trim(),
        model: container.querySelector('#st-model').value.trim(),
        baseUrl: provMeta.defaultBaseUrl,
      };
      saveSettings();
      try {
        liveGeminiModels = await fetchLiveGeminiModels();
        app.toast(`${liveGeminiModels.length} canlı Gemini modeli bulundu ✓`);
        draw();
      } catch (e) {
        app.toast(`Model kontrol hatası: ${e.message}`);
      }
    });
    container.querySelectorAll('[data-theme-m]').forEach((b) => b.addEventListener('click', () => {
      store.settings.themeMode = b.getAttribute('data-theme-m');
      saveSettings();
      draw();
    }));
    container.querySelector('#st-fontsize')?.addEventListener('input', (e) => {
      store.settings.readerFontSize = Number(e.target.value);
      saveSettings();
      draw();
    });
    container.querySelectorAll('[data-ttsv]').forEach((b) => b.addEventListener('click', () => {
      store.settings.geminiTtsVoice = b.getAttribute('data-ttsv');
      saveSettings();
      draw();
    }));
    container.querySelector('#op-save')?.addEventListener('click', () => {
      store.settings.officerProfile = {
        fullName: container.querySelector('#op-name').value.trim(),
        badgeNumber: container.querySelector('#op-badge').value.trim(),
        rank: container.querySelector('#op-rank').value.trim(),
        dutyUnit: container.querySelector('#op-unit').value.trim(),
        phone: container.querySelector('#op-phone').value.trim(),
        address: container.querySelector('#op-addr').value.trim(),
      };
      saveSettings();
      app.toast('Personel/İmza profili kaydedildi ✓');
      draw();
    });
    container.querySelector('#st-exp-json')?.addEventListener('click', () => {
      const blob = new Blob([exportSettingsBackupJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'MevzuatAI-API-Profil-Yedek.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      app.toast('JSON yedeği indirildi ✓');
    });
    container.querySelector('#st-imp-json')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const count = importSettingsBackupJson(await f.text());
        app.toast(`Geri yüklendi: ${count} API anahtarı ve profil aktarıldı ✓`);
        draw();
      } catch (err) {
        app.toast(`Yedek okuma hatası: ${err.message}`);
      }
    });
    container.querySelectorAll('[data-sk-toggle]').forEach((cb) => cb.addEventListener('change', () => {
      const id = cb.getAttribute('data-sk-toggle');
      const set = new Set(store.settings.disabledSkillIds || []);
      if (cb.checked) set.delete(id); else set.add(id);
      store.settings.disabledSkillIds = [...set];
      saveSettings();
    }));
    container.querySelector('#st-open-pdf')?.addEventListener('click', () => app.navigate('pdf_update'));
  };

  draw();
  fetchUpdateManifest(false);
}
