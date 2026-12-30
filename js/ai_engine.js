// 1-to-1 Port of AiKnowledgeMemory.kt, LegalAiService.kt, ArticleVoicePlayer.kt & PrecedentLinkHelper

import {
  store,
  normalizeTr,
  tokenizeTr,
  getLawById,
  getLawArticles,
  getCredential,
  getConfiguredProviders,
  getAllSkills,
  normalizeSicilsInText,
} from './state.js';
import { buildOfflineOfficialDocument, parse7068ClausesFromLawText } from './doc_export.js';

// ============================================================================
// 1. PrecedentLinkHelper (1-to-1 port of CourtPrecedentsData.kt)
// ============================================================================
export function parseCaseNumbers(citation) {
  const text = String(citation || '');
  const eMatch = text.match(/E\.\s*(\d{4})\s*\/\s*(?:\d+\s*-\s*)?(\d+)/i);
  const kMatch = text.match(/K\.\s*(\d{4})\s*\/\s*(\d+)/i);
  return {
    esasYil: eMatch ? eMatch[1] : '',
    esasNo: eMatch ? eMatch[2] : '',
    kararYil: kMatch ? kMatch[1] : '',
    kararNo: kMatch ? kMatch[2] : '',
  };
}

export function officialPortalUrl(courtType) {
  return courtType === 'DANISTAY'
    ? 'https://karararama.danistay.gov.tr/'
    : 'https://karararama.yargitay.gov.tr/';
}

export function decisionWebSearchUrl(chamber, citation) {
  const q = encodeURIComponent(`"${chamber}" "${citation}" karar`);
  return `https://www.google.com/search?q=${q}`;
}

export function detectCaseCitationsInText(text) {
  if (!text) return [];
  const regex = /(Yargıtay\s+[^,\n;|]{2,45}|Danıştay\s+[^,\n;|]{2,45})[,;\s]+(E\.\s*\d{4}\/[\d-]+\s*,\s*K\.\s*\d{4}\/\d+)/gi;
  const seen = new Set();
  const out = [];
  let m;
  while ((m = regex.exec(text)) !== null) {
    const chamber = m[1].trim();
    const citation = m[2].replace(/\s+/g, ' ').trim();
    const key = `${chamber}::${citation}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const courtType = /danıştay/i.test(chamber) ? 'DANISTAY' : 'YARGITAY';
    const matched = store.precedents.find((p) =>
      normalizeTr(p.caseCitation).includes(normalizeTr(citation).replace(/\s+/g, '')) ||
      (normalizeTr(p.caseCitation) === normalizeTr(citation))
    );
    out.push({
      courtType,
      chamber,
      citation,
      matchedPrecedentId: matched?.id || null,
    });
  }
  return out;
}

// ============================================================================
// 2. Comprehensive Search & BM25 AI Knowledge Memory
// ============================================================================
const LAW_ALIAS_MAP = {
  anayasa: 'anayasa_2709', any: 'anayasa_2709', '2709': 'anayasa_2709',
  pvsk: 'pvsk_2559', '2559': 'pvsk_2559',
  etk: 'etk_3201', '3201': 'etk_3201',
  '7068': 'disiplin_7068', disiplin: 'disiplin_7068',
  aoay: 'adli_onleme_arama', 'aöay': 'adli_onleme_arama',
  ygiay: 'yakalama_ifade_yon', 'ygİay': 'yakalama_ifade_yon',
  cmk: 'cmk_5271', '5271': 'cmk_5271',
  tck: 'tck_5237', '5237': 'tck_5237',
  dmk: 'dmk_657', '657': 'dmk_657',
  '5326': 'kabahatler_5326', kabahatler: 'kabahatler_5326',
  '2911': 'toplanti_2911',
  '2918': 'trafik_2918',
  '6284': 'aile_6284',
  '6136': 'silah_6136',
  '5395': 'cocuk_5395',
  '4483': 'yargilama_4483',
  '5188': 'ozel_guvenlik_5188',
  '5607': 'kacakcilik_5607',
  '5442': 'il_idaresi_5442',
  '6222': 'spor_6222',
  '1774': 'kimlik_1774',
  '6458': 'yabancilar_6458',
  '7245': 'bekciler_7245',
  '2313': 'uyusturucu_2313',
  '5651': 'internet_5651',
  '3713': 'tmk_3713', tmk: 'tmk_3713',
  '2577': 'iyuk_2577', iyuk: 'iyuk_2577',
  '6698': 'kvkk_6698', kvkk: 'kvkk_6698',
  '7201': 'tebligat_7201',
  aky: 'adli_kolluk_yon',
  sey: 'suc_esyasi_yon',
  bmy: 'beden_muayene_yon',
};

export function parseDirectArticleQuery(rawQuery) {
  const norm = normalizeTr(rawQuery);
  const m = norm.match(/^([a-z0-9]+)\s+(?:m\s*|madde\s*)?(ek\s*\d+|gecici\s*\d+|\d+(?:\/[a-z])?)$/i);
  if (!m) return null;
  const lawId = LAW_ALIAS_MAP[m[1]];
  if (!lawId) return null;
  return { lawId, shortNumber: m[2].replace(/\s+/g, ' ').trim() };
}

export async function searchAllArticles(query, lawIdFilter = null, maxResults = 60) {
  const trimmed = String(query || '').trim();
  if (!trimmed) return [];

  const results = [];
  const seen = new Set();

  // 1) Direct citation match (e.g., "PVSK 4/A", "7068 8", "CMK 119")
  const direct = parseDirectArticleQuery(trimmed);
  if (direct && (!lawIdFilter || lawIdFilter === direct.lawId)) {
    const law = getLawById(direct.lawId);
    const arts = await getLawArticles(direct.lawId);
    const target = normalizeTr(direct.shortNumber);
    for (const art of arts) {
      if (normalizeTr(art.shortNumber) === target) {
        seen.add(art.id);
        results.push({ law, article: art, score: 1000 });
      }
    }
  }

  // 2) BM25 Knowledge Index fast search across all 60 laws (4,219 articles)
  const idx = store.aiIndex;
  const terms = tokenizeTr(trimmed, true);
  const allTerms = terms.length ? terms : tokenizeTr(trimmed, false);

  if (idx && idx.postings && allTerms.length && !lawIdFilter) {
    const scores = new Map();
    const k1 = 1.2;
    const b = 0.75;
    const avgLen = idx.avgDocLen || 120;

    for (const term of allTerms) {
      const post = idx.postings[term];
      const idf = idx.idf?.[term] || 1.0;
      if (post) {
        for (let i = 0; i < post.length; i += 2) {
          const docIdx = post[i];
          const tf = post[i + 1];
          const dl = idx.docLens?.[docIdx] || avgLen;
          const sc = idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * dl) / avgLen)));
          scores.set(docIdx, (scores.get(docIdx) || 0) + sc);
        }
      }
    }

    const ranked = [...scores.entries()]
      .sort((a, b2) => b2[1] - a[1])
      .slice(0, maxResults + 10);

    // Batch load needed laws
    const lawIdsToLoad = new Set();
    for (const [docIdx] of ranked) {
      const lId = idx.lawIds[idx.docLawIdx[docIdx]];
      if (lId) lawIdsToLoad.add(lId);
    }
    await Promise.all([...lawIdsToLoad].map((id) => getLawArticles(id)));

    for (const [docIdx, score] of ranked) {
      const lawId = idx.lawIds[idx.docLawIdx[docIdx]];
      const orderIdx = idx.docOrderIdx[docIdx];
      const law = getLawById(lawId);
      const arts = store.lawCache.get(lawId) || [];
      const art = arts.find((a) => a.orderIndex === orderIdx) || arts[orderIdx];
      if (law && art && !seen.has(art.id)) {
        seen.add(art.id);
        results.push({ law, article: art, score });
      }
      if (results.length >= maxResults) break;
    }
  } else if (lawIdFilter) {
    // Filtered single law exact scan
    const law = getLawById(lawIdFilter);
    const arts = await getLawArticles(lawIdFilter);
    const qNorm = normalizeTr(trimmed);
    for (const art of arts) {
      if (seen.has(art.id)) continue;
      let sc = 0;
      if (normalizeTr(art.shortNumber) === qNorm) sc += 500;
      if (normalizeTr(art.title).includes(qNorm)) sc += 60;
      if (art.normalizedText.includes(qNorm)) sc += 30;
      for (const t of allTerms) {
        if (art.normalizedText.includes(t)) sc += 10;
      }
      if (sc > 0) {
        seen.add(art.id);
        results.push({ law, article: art, score: sc });
      }
    }
    results.sort((a, b) => b.score - a.score);
  }

  return results.slice(0, maxResults);
}

// ============================================================================
// 3. Multi-Provider AI Client (10 Providers + 12 Gemini Auto-Fallback)
// ============================================================================
export function buildGeminiFallbackChain(preferredModel) {
  const base = (store.bundle?.aiProviders || []).find((p) => p.id === 'GEMINI')?.suggestedModels || [
    'gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-3.6-flash',
    'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-pro',
    'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash',
    'gemini-2.0-flash-lite', 'gemini-flash-latest', 'gemini-pro-latest',
  ];
  const out = [];
  if (preferredModel && preferredModel.trim()) out.push(preferredModel.trim());
  for (const m of base) {
    if (!out.some((x) => x.toLowerCase() === m.toLowerCase())) out.push(m);
  }
  return out;
}

async function callSingleProvider(providerId, systemPrompt, userPrompt, historyMessages = []) {
  const cred = getCredential(providerId);
  if (!cred.apiKey.trim()) throw new Error(`${providerId} API anahtarı tanımlı değil.`);

  if (providerId === 'GEMINI') {
    const chain = buildGeminiFallbackChain(cred.model);
    let lastErr = 'Gemini yanıt vermedi.';
    for (const model of chain) {
      const url = `${cred.baseUrl.replace(/\/$/, '')}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cred.apiKey.trim())}`;
      const contents = [];
      for (const h of historyMessages.slice(-6)) {
        contents.push({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.text }] });
      }
      contents.push({ role: 'user', parts: [{ text: userPrompt }] });

      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: { temperature: 0.25, maxOutputTokens: 3200 },
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        if (text.trim()) return { text: text.trim(), usedModel: `Gemini (${model})` };
      } else {
        const errBody = await resp.text().catch(() => '');
        lastErr = `HTTP ${resp.status} (${model}): ${errBody.slice(0, 160)}`;
        if (resp.status === 400 && /API_KEY_INVALID|invalid api key/i.test(errBody)) {
          throw new Error('Geçersiz Gemini API anahtarı.');
        }
        if (resp.status === 401 || resp.status === 403) {
          throw new Error(`Gemini yetkilendirme hatası (${resp.status}).`);
        }
      }
    }
    throw new Error(lastErr);
  }

  if (providerId === 'ANTHROPIC') {
    const url = `${cred.baseUrl.replace(/\/$/, '')}/messages`;
    const messages = [
      ...historyMessages.slice(-6).map((h) => ({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.text })),
      { role: 'user', content: userPrompt },
    ];
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cred.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: cred.model || 'claude-3-7-sonnet-latest',
        max_tokens: 2800,
        system: systemPrompt,
        messages,
      }),
    });
    if (!resp.ok) throw new Error(`Claude HTTP ${resp.status}`);
    const data = await resp.json();
    const text = (data.content || []).map((c) => c.text || '').join('\n').trim();
    return { text, usedModel: `Claude (${cred.model})` };
  }

  // OpenAI-compatible providers (OpenRouter, OpenAI, DeepSeek, Groq, Mistral, xAI, Together, Custom)
  const url = `${cred.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const messages = [
    { role: 'system', content: systemPrompt },
    ...historyMessages.slice(-6).map((h) => ({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.text })),
    { role: 'user', content: userPrompt },
  ];
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cred.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: cred.model,
      temperature: 0.25,
      messages,
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`${providerId} HTTP ${resp.status}: ${errText.slice(0, 150)}`);
  }
  const data = await resp.json();
  const text = data?.choices?.[0]?.message?.content?.trim() || '';
  return { text, usedModel: `${providerId} (${cred.model})` };
}

export async function fetchLiveGeminiModels() {
  const cred = getCredential('GEMINI');
  if (!cred.apiKey.trim()) throw new Error('Önce Gemini API anahtarını girin.');
  const url = `${cred.baseUrl.replace(/\/$/, '')}/models?key=${encodeURIComponent(cred.apiKey.trim())}`;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`API HTTP ${resp.status}`);
  const data = await resp.json();
  return (data.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, ''))
    .filter((name) => name.startsWith('gemini-'));
}

export async function testProviderConnection(providerId) {
  const res = await callSingleProvider(
    providerId,
    'Türk hukuku asistanısın. Kısa yanıt ver.',
    'Sadece "Bağlantı başarılı." yaz.'
  );
  return `${res.usedModel}: ${res.text.slice(0, 60)}`;
}

// ============================================================================
// 4. Two-Mode Legal Assistant (`CHAT` + `CASE_ANALYSIS` with 4 Focuses)
// ============================================================================
function buildActiveSkillsPrompt(mode) {
  const disabled = new Set(store.settings?.disabledSkillIds || []);
  const active = getAllSkills().filter((s) => !disabled.has(s.id));
  return active
    .filter((s) => !s.modes || s.modes.includes('ALL') || s.modes.includes(mode))
    .map((s) => `[SKILL: ${s.title}]\n${s.content.slice(0, 1800)}`)
    .join('\n\n');
}

function buildOfflineRagAnswer(query, mode, hits, caseFocus) {
  const refsList = hits.length
    ? hits.map((h, i) => `${i + 1}. **${h.law.code} ${h.article.articleNumber}** ${h.article.title ? `(${h.article.title})` : ''}\n   ${h.article.content.slice(0, 260).replace(/\n+/g, ' ')}...`).join('\n\n')
    : 'Doğrudan madde eşleşmesi bulunamadı; Ayarlar ekranından bir yapay zeka API anahtarı ekleyerek derin analiz alabilirsiniz.';

  if (mode === 'CASE_ANALYSIS') {
    const focusLabel = {
      FULL: 'Tam Hukukî Analiz & Savunma Çerçevesi',
      DEFENSE: 'Savunma Stratejisi & Dilekçe Taslağı',
      SANCTIONS: 'Olası Yaptırımlar & Mevzuat Karşılıkları',
      ACTION_PLAN: 'Adım Adım Yapılması Gerekenler & Kritik Süreler',
    }[caseFocus] || 'Tam Analiz';

    return [
      `### Çevrimdışı Olay Örgüsü Analizi — ${focusLabel}`,
      '> *(Çevrimiçi AI anahtarı girilmediği için yerel 60 mevzuat belleği üzerinden yapısal çerçeve üretildi. Daha derin kişiselleştirilmiş savunma metni için Ayarlar → API Anahtarı ekleyebilirsiniz.)*',
      '',
      '### 1. Olayla Eşleşen Resmî Mevzuat Maddeleri',
      refsList,
      '',
      '### 2. Olası Yaptırım & Sorumluluk Alanları (Kontrol Listesi)',
      '- **Disiplin Boyutu (7068 sayılı Kanun):** Fiilin m.8/1–6 (Uyarma → Meslekten Çıkarma) ve m.9 karşılığı, tekerrür (m.34/1 + 657 m.125/2) ve ağırlaştırıcı hâl (m.10) yönünden incelenmelidir.',
      '- **Adlî / Ceza Boyutu (TCK / CMK / 4483):** Görevle bağlantılı fiillerde 4483 sayılı Kanun kapsamında ön inceleme ve soruşturma izni (Vali/Kaymakam) şartı, genel suçlarda TCK/CMK koruma tedbirleri gözetilir.',
      '- **İdarî Yargı / Süreler:** 7068 m.29 (1 ay / 6 ay soruşturma başlama, 2 yıl ceza zamanaşımı), m.31 (**en az 7 gün savunma süresi**), m.30 (**10 gün üst disiplin amirine itiraz**), m.32 (**60 gün idare mahkemesi iptal davası**).',
      '',
      '### 3. Savunma Stratejisi ve Uyarlanabilir Savunma Taslağı',
      '- **Usul Yönünden:** Zamanaşımı (7068 m.29), yetkili disiplin amiri/kurulu (m.13–17), muhakkik tarafsızlığı, savunma için en az 7 gün süre verilip verilmediği (m.31) ve delillerin hukuka uygun elde edilip edilmediği (Anayasa m.38, CMK m.148, 206/2-a) mutlaka denetlenmelidir.',
      '- **Esas & İndirim Yönünden:** Tipiklik (fiilin isnat edilen bende birebir uymaması), kasıt/ihmal yokluğu, hukuka uygunluk nedenleri (TCK m.24–25, PVSK m.16) ve **7068 m.7/2** gereğince geçmiş hizmetlerin olumlu olması hâlinde **bir derece hafif ceza** uygulanması açıkça talep edilmelidir.',
      '',
      '```',
      'KONU: Yazılı Savunma Sunulması (7068 Sayılı Kanun m.31)',
      '1. İsnat edilen olayın kronolojik ve objektif açıklaması...',
      '2. Usule ilişkin itirazlar (zamanaşımı, yetki, delil değerlendirmesi)...',
      '3. Esasa ilişkin savunma ve tanık/kamera/belge delilleri...',
      '4. Sonuç ve Talep: Öncelikle ceza verilmesine yer olmadığına (7068 m.27/1), aksi kanaatte 7068 m.7/2 uyarınca bir derece hafif ceza takdirine karar verilmesini arz ederim.',
      '```',
    ].join('\n');
  }

  return [
    '### Çevrimdışı Mevzuat Bellek Yanıtı',
    '> *(Ayarlar ekranından Gemini veya diğer 9 sağlayıcıdan birinin API anahtarını eklediğinizde yapay zeka destekli derin yorumlama aktif olur.)*',
    '',
    refsList,
  ].join('\n');
}

export async function askLegalAssistant({
  query,
  mode = 'CHAT',
  lawIdFilter = null,
  history = [],
  compareAllConfigured = false,
  caseFocus = 'FULL',
}) {
  let retrievalQuery = query;
  if (mode === 'CASE_ANALYSIS' && history.length && query.length < 180) {
    const prevUser = history.filter((m) => m.role === 'user').slice(-2).map((m) => m.text.slice(0, 320)).join(' ');
    retrievalQuery = `${query} ${prevUser}`.trim();
  }
  const topK = mode === 'CASE_ANALYSIS' ? 10 : 7;
  const hits = await searchAllArticles(retrievalQuery, lawIdFilter, topK);

  const citations = hits.map((h) => ({
    articleId: h.article.id,
    lawId: h.law.id,
    lawCode: h.law.code,
    articleNumber: h.article.articleNumber,
    orderIndex: h.article.orderIndex,
    title: h.article.title,
  }));

  const configured = getConfiguredProviders();
  if (!configured.length) {
    return {
      answer: buildOfflineRagAnswer(query, mode, hits, caseFocus),
      citations,
      usedOnlineAi: false,
    };
  }

  const ragBlock = hits.map((h) =>
    `[${h.law.code} (${h.law.lawNumber}) - ${h.article.articleNumber}${h.article.title ? ' / ' + h.article.title : ''}]\n${h.article.content.slice(0, 1200)}`
  ).join('\n\n---\n\n');

  const skillsBlock = buildActiveSkillsPrompt(mode);
  const focusInstruction = mode === 'CASE_ANALYSIS'
    ? ({
        FULL: 'ODAK: TAM ANALİZ — (1) Olayın Hukukî Özeti ve Mevzuata Uyarlanması, (2) İlgili Mevzuat Maddeleri, (3) Olabilecek Ceza/Disiplin/İdarî Yaptırımlar ve Süreler, (4) Yapılması Gereken İşlemler, (5) Usul & Esas Savunma Stratejisi + Uyarlanabilir Yazılı Savunma Taslağı.',
        DEFENSE: 'ODAK: SAVUNMA HAZIRLA — Tüm usul itirazları (zamanaşımı, yetki, şekil, yasak delil), esasa dair savunma argümanları, 7068 m.7/2 bir alt ceza / lehe hükümler ve doğrudan kullanılabilir resmi yazılı savunma taslağı yaz.',
        SANCTIONS: 'ODAK: YAPTIRIM & MEVZUAT — Olaydaki her fiilin TCK, 7068, 5326, 657, 4483 karşılıklarını, alt/üst ceza sınırlarını, tekerrür ve içtima etkilerini madde numaralarıyla tablo/madde halinde çıkar.',
        ACTION_PLAN: 'ODAK: NE YAPILMALI? — İlk 1 saat, 24 saat, 7 gün, 10 gün ve 60 gün içinde yapılması gereken somut adımları, tutulacak tutanakları ve başvuru mercilerini sırayla yaz.',
      }[caseFocus] || '')
    : 'ODAK: MEVZUAT TALEBİ — Kullanıcının sorusunu aşağıdaki resmî Türk ve Polis mevzuatı maddelerine dayandırarak açık, net, madde numaralarıyla ve saha/amir pratiğine uygun yanıtla.';

  const systemPrompt = [
    'Sen MevzuatAI — Türk Hukuku ve Emniyet Teşkilatı (Polis & Amir) Mevzuat Uzmanı Yapay Zeka Asistanısın.',
    'Sadece gerçek, güncel Türk mevzuatına ve doğrulanmış yüksek yargı ilkelerine dayan; uydurma madde veya karar numarası ASLA üretme.',
    focusInstruction,
    skillsBlock ? `\nAKTİF SKILL KURALLARI:\n${skillsBlock}` : '',
    `\nİLGİLİ RESMÎ MEVZUAT MADDELERİ (RAG):\n${ragBlock}`,
  ].join('\n\n');

  if (compareAllConfigured && configured.length >= 2) {
    const settled = await Promise.allSettled(
      configured.slice(0, 3).map((p) => callSingleProvider(p.id, systemPrompt, query, history))
    );
    const merged = settled.map((r, idx) => {
      const name = configured[idx].displayName;
      return r.status === 'fulfilled'
        ? `### ${r.value.usedModel}\n\n${r.value.text}`
        : `### ${name}\n\n*Hata: ${r.reason?.message || r.reason}*`;
    }).join('\n\n---\n\n');
    return { answer: merged, citations, usedOnlineAi: true };
  }

  const primaryId = getCredential(store.settings.activeProvider).apiKey.trim()
    ? store.settings.activeProvider
    : configured[0].id;
  try {
    const res = await callSingleProvider(primaryId, systemPrompt, query, history);
    return {
      answer: `${res.text}\n\n*— Model: ${res.usedModel}*`,
      citations,
      usedOnlineAi: true,
    };
  } catch (err) {
    return {
      answer: `**Çevrimiçi AI bağlantı hatası:** ${err.message}\n\n---\n\n${buildOfflineRagAnswer(query, mode, hits, caseFocus)}`,
      citations,
      usedOnlineAi: false,
    };
  }
}

export async function runArticleQuickAction(law, article, actionType) {
  const prompts = {
    SIMPLIFY: 'Bu maddeyi herkesin anlayacağı sade Türkçe ile madde madde özetle.',
    POLICE_PRACTICE: 'Bu maddenin polis memurları ve polis amirleri için sahadaki/karakoldaki pratik uygulamasını, dikkat edilmesi gereken sınırları ve sık yapılan hataları açıkla.',
    EXAM_QUIZ: 'Bu maddeden PAEM / Komiser Yardımcılığı / KPSS sınavı tarzında 2 adet çoktan seçmeli soru ve açıklamalı cevap anahtarı hazırla.',
    CASE_EXAMPLE: 'Bu maddeye ilişkin gerçekçi bir kolluk saha olay senaryosu ve hukuka uygun çözüm adımlarını anlat.',
  };
  const configured = getConfiguredProviders();
  if (!configured.length) {
    return `### ${law.code} ${article.articleNumber} — Hızlı Özet (Çevrimdışı)\n\n**Madde Başlığı:** ${article.title || '—'}\n\n${article.content.slice(0, 700)}\n\n> *Yapay zeka destekli sadeleştirme, sınav sorusu ve örnek olay analizi için Ayarlar'dan bir API anahtarı ekleyebilirsiniz.*`;
  }
  const primaryId = getCredential(store.settings.activeProvider).apiKey.trim()
    ? store.settings.activeProvider
    : configured[0].id;
  const res = await callSingleProvider(
    primaryId,
    'Türk hukuku ve polis mevzuatı uzmanısın. Net, doğru ve yapısal Türkçe yanıt ver.',
    `${law.title} (${law.code}) ${article.articleNumber} ${article.title}\n\n${article.content}\n\nGÖREV: ${prompts[actionType] || prompts.SIMPLIFY}`
  );
  return `${res.text}\n\n*— Model: ${res.usedModel}*`;
}

export async function suggest7068Clauses(narrative) {
  const arts = await getLawArticles('disiplin_7068');
  const a8 = arts.find((a) => a.shortNumber === '8')?.content || '';
  const a9 = arts.find((a) => a.shortNumber === '9')?.content || '';
  const allClauses = parse7068ClausesFromLawText(a8, a9);
  const qTerms = tokenizeTr(narrative, true);

  const scored = allClauses.map((c) => {
    const norm = normalizeTr(c.summary);
    let sc = 0;
    for (const t of qTerms) {
      if (norm.includes(t)) sc += t.length >= 5 ? 3 : 1;
    }
    return { item: c, sc };
  }).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, 6);

  return scored.map((x) => ({
    ...x.item,
    id: `ai_${x.item.id}`,
    reasoning: 'Olay metnindeki anahtar ifadelerle doğrudan eşleşen 7068 sayılı Kanun bendi.',
  }));
}

export async function formatOfficialDocumentWithAi(params) {
  const offline = buildOfflineOfficialDocument(params);
  const configured = getConfiguredProviders();
  if (!configured.length) return offline;
  const primaryId = getCredential(store.settings.activeProvider).apiKey.trim()
    ? store.settings.activeProvider
    : configured[0].id;
  const systemPrompt = [
    'Sen 2020 Resmî Yazışma Yönetmeliği (CK: 2646) ve EGM yazışma standartları uzmanısın.',
    'RAPOR ve MUHAKKİK SORUŞTURMA RAPORU ile TUTANAK belgelerinde en üstte ASLA "T.C.", "İÇİŞLERİ BAKANLIĞI", "VALİLİĞİ" anteti KULLANMA. Yalnızca ÜST YAZI ise T.C. anteti kullan.',
    'İsim ve sicil yazımında daima "Ad SOYAD (123456)" (sicil boşluksuz) kuralına uy.',
    'Tutanaklarda öğretici/ders notu cümleleri yazma; sade, resmi, geçmiş zamanlı tutanak dili kullan.',
    'Sadece hazır belge metnini döndür; markdown kod bloğu veya ön açıklama ekleme.',
  ].join('\n');
  try {
    const res = await callSingleProvider(primaryId, systemPrompt, `Aşağıdaki taslağı resmî yazışma diline ve kurallarına göre kusursuzlaştır:\n\n${offline}`);
    return normalizeSicilsInText(res.text.replace(/^```[\w]*\n?/, '').replace(/\n?```$/, '').trim());
  } catch {
    return offline;
  }
}

// ============================================================================
// 5. ArticleVoicePlayer (Gemini Native TTS PCM->WAV + Web Speech tr-TR Fallback)
// ============================================================================
export function cleanArticleTitleForSpeech(rawTitle) {
  let cleaned = String(rawTitle || '').trim();
  const prefixRe = /^(?:[IVXLCDM]{1,6}|[A-ZÇĞİÖŞÜ]|\d{1,3})\s*[.)\-–:]\s+/;
  for (let i = 0; i < 3; i++) {
    const next = cleaned.replace(prefixRe, '').trim();
    if (next === cleaned) break;
    cleaned = next;
  }
  return cleaned.replace(/\.+$/, '');
}

export function buildSpeakableArticleText(articleNumber, articleTitle, content) {
  const parts = [];
  const num = String(articleNumber || '').trim().replace(/\.+$/, '');
  if (num) parts.push(`${num}.`);
  const title = cleanArticleTitleForSpeech(articleTitle);
  if (title) parts.push(`${title}.`);
  const head = parts.join(' ');
  const body = String(content || '').trim();
  return head ? `${head}\n${body}` : body;
}

export const voicePlayer = {
  status: 'IDLE', // IDLE | LOADING | PLAYING | PAUSED
  articleKey: null,
  engineLabel: '',
  speed: 1.0,
  audioEl: null,
  audioUrl: null,
  utterance: null,
  onChange: null,

  notify() {
    if (typeof this.onChange === 'function') this.onChange({ ...this });
  },

  stop() {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl = null;
    }
    if (this.audioUrl) {
      URL.revokeObjectURL(this.audioUrl);
      this.audioUrl = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.utterance = null;
    this.status = 'IDLE';
    this.articleKey = null;
    this.engineLabel = '';
    this.notify();
  },

  togglePauseResume() {
    if (this.audioEl) {
      if (this.status === 'PLAYING') {
        this.audioEl.pause();
        this.status = 'PAUSED';
      } else if (this.status === 'PAUSED') {
        this.audioEl.play();
        this.status = 'PLAYING';
      }
      this.notify();
      return;
    }
    if ('speechSynthesis' in window) {
      if (this.status === 'PLAYING') {
        window.speechSynthesis.pause();
        this.status = 'PAUSED';
      } else if (this.status === 'PAUSED') {
        window.speechSynthesis.resume();
        this.status = 'PLAYING';
      }
      this.notify();
    }
  },

  cycleSpeed() {
    const speeds = [0.85, 1.0, 1.25, 1.5, 1.75];
    const next = speeds[(speeds.indexOf(this.speed) + 1) % speeds.length];
    this.speed = next;
    if (this.audioEl) this.audioEl.playbackRate = next;
    this.notify();
  },

  async speak(articleKey, textToRead) {
    if (this.articleKey === articleKey && (this.status === 'PLAYING' || this.status === 'PAUSED')) {
      this.togglePauseResume();
      return;
    }
    this.stop();
    this.articleKey = articleKey;
    this.status = 'LOADING';
    this.engineLabel = 'Hazırlanıyor...';
    this.notify();

    const cleanText = String(textToRead || '').replace(/\s+/g, ' ').trim().slice(0, 3500);

    // 1) Try Gemini Native TTS if Gemini API key exists
    const geminiCred = getCredential('GEMINI');
    if (geminiCred.apiKey.trim()) {
      const ttsModels = store.bundle?.geminiTtsModels || ['gemini-2.5-flash-preview-tts'];
      const voiceName = store.settings?.geminiTtsVoice || 'Kore';
      for (const model of ttsModels) {
        try {
          const url = `${geminiCred.baseUrl.replace(/\/$/, '')}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiCred.apiKey.trim())}`;
          const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: `Aşağıdaki Türkçe kanun maddesini anlaşılır, resmi ve doğal diksiyonla oku:\n\n${cleanText}` }] }],
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
              },
            }),
          });
          if (!resp.ok) continue;
          const data = await resp.json();
          const inline = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
          if (inline?.data) {
            const raw = Uint8Array.from(atob(inline.data), (c) => c.charCodeAt(0));
            const wavBlob = inline.mimeType?.includes('wav') ? new Blob([raw], { type: 'audio/wav' }) : pcm16ToWavBlob(raw, 24000);
            this.audioUrl = URL.createObjectURL(wavBlob);
            const audio = new Audio(this.audioUrl);
            audio.playbackRate = this.speed;
            audio.onended = () => this.stop();
            this.audioEl = audio;
            this.status = 'PLAYING';
            this.engineLabel = `Gemini AI Ses (${voiceName})`;
            this.notify();
            await audio.play();
            return;
          }
        } catch {
          // Try next TTS model or fall back to browser TTS
        }
      }
    }

    // 2) Fallback: Browser Native Turkish SpeechSynthesis
    if ('speechSynthesis' in window) {
      const utt = new SpeechSynthesisUtterance(cleanText);
      utt.lang = 'tr-TR';
      utt.rate = this.speed;
      const voices = window.speechSynthesis.getVoices();
      const trVoice = voices.find((v) => v.lang.toLowerCase().startsWith('tr'));
      if (trVoice) utt.voice = trVoice;
      utt.onend = () => this.stop();
      utt.onerror = () => this.stop();
      this.utterance = utt;
      this.status = 'PLAYING';
      this.engineLabel = 'Tarayıcı Türkçe TTS';
      this.notify();
      window.speechSynthesis.speak(utt);
    } else {
      this.stop();
    }
  },
};

function pcm16ToWavBlob(pcmBytes, sampleRate = 24000) {
  const buf = new ArrayBuffer(44 + pcmBytes.length);
  const v = new DataView(buf);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  v.setUint32(4, 36 + pcmBytes.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  writeStr(36, 'data');
  v.setUint32(40, pcmBytes.length, true);
  new Uint8Array(buf, 44).set(pcmBytes);
  return new Blob([buf], { type: 'audio/wav' });
}
