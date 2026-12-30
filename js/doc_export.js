// 1-to-1 Port of OfficialDocumentRules.kt & DocumentExportUtil.kt
// Includes 7068 Clause Parser, Multi-Penalty Evaluator, A4 Preview (CK: 2646),
// Print-to-PDF and Zero-Dependency Native Word (.docx) OOXML Generator.

import { normalizeTr, normalizeSicilsInText, store } from './state.js';
import { esc } from './icons.js';

// ============================================================================
// 1. 7068 Real Clause Parser & Multi-Penalty Evaluator (OfficialDocumentRules.kt)
// ============================================================================
export function parse7068ClausesFromLawText(art8Content, art9Content) {
  const tiers = store.bundle?.disciplinePenaltyTiers || [];
  const tierById = Object.fromEntries(tiers.map((t) => [t.id, t]));
  const out = [];
  let currentTier = tierById.UYARMA;
  let currentSection = '8/1';

  for (const rawLine of String(art8Content || '').split('\n')) {
    const line = rawLine.trim().replace(/\u0430/g, 'a').replace(/\u0410/g, 'A');
    if (!line) continue;
    const normLine = normalizeTr(line);
    if (normLine.startsWith('1') && line.startsWith('(1)') && normLine.includes('uyarma')) {
      currentTier = tierById.UYARMA; currentSection = '8/1'; continue;
    }
    if (line.startsWith('(2)') && normLine.includes('kinama')) {
      currentTier = tierById.KINAMA; currentSection = '8/2'; continue;
    }
    if (line.startsWith('(3)') && normLine.includes('ayliktan kesme')) {
      currentTier = tierById.AYLIKTAN_KESME_1_3; currentSection = '8/3-a'; continue;
    }
    if (line.startsWith('a)') && normLine.includes('uc gun') && currentSection.startsWith('8/3')) {
      currentTier = tierById.AYLIKTAN_KESME_1_3; currentSection = '8/3-a'; continue;
    }
    if (line.startsWith('b)') && normLine.includes('dort') && normLine.includes('on') && currentSection.startsWith('8/3')) {
      currentTier = tierById.AYLIKTAN_KESME_4_10; currentSection = '8/3-b'; continue;
    }
    if (line.startsWith('c)') && normLine.includes('onbir') && currentSection.startsWith('8/3')) {
      currentTier = tierById.AYLIKTAN_KESME_11_15; currentSection = '8/3-c'; continue;
    }
    if (line.startsWith('(4)') && normLine.includes('kisa sureli')) {
      currentTier = tierById.KISA_SURELI_DURDURMA; currentSection = '8/4-a'; continue;
    }
    if (line.startsWith('a)') && normLine.includes('dort ay') && currentSection.startsWith('8/4')) {
      currentTier = tierById.KISA_SURELI_DURDURMA; currentSection = '8/4-a'; continue;
    }
    if (line.startsWith('b)') && normLine.includes('alti ay') && currentSection.startsWith('8/4')) {
      currentTier = tierById.KISA_SURELI_DURDURMA; currentSection = '8/4-b'; continue;
    }
    if (line.startsWith('c)') && normLine.includes('on ay') && currentSection.startsWith('8/4')) {
      currentTier = tierById.KISA_SURELI_DURDURMA; currentSection = '8/4-c'; continue;
    }
    if (line.startsWith('(5)') && normLine.includes('uzun sureli')) {
      currentTier = tierById.UZUN_SURELI_DURDURMA; currentSection = '8/5-a'; continue;
    }
    if (line.startsWith('a)') && normLine.includes('oniki ay') && currentSection.startsWith('8/5')) {
      currentTier = tierById.UZUN_SURELI_DURDURMA; currentSection = '8/5-a'; continue;
    }
    if (line.startsWith('b)') && normLine.includes('onalti ay') && currentSection.startsWith('8/5')) {
      currentTier = tierById.UZUN_SURELI_DURDURMA; currentSection = '8/5-b'; continue;
    }
    if (line.startsWith('c)') && normLine.includes('yirmi ay') && currentSection.startsWith('8/5')) {
      currentTier = tierById.UZUN_SURELI_DURDURMA; currentSection = '8/5-c'; continue;
    }
    if ((line.startsWith('c)') || line.startsWith('ç)')) && normLine.includes('yirmidort ay') && currentSection.startsWith('8/5')) {
      currentTier = tierById.UZUN_SURELI_DURDURMA; currentSection = '8/5-ç'; continue;
    }
    if (line.startsWith('(6)') && normLine.includes('meslekten cikarma')) {
      currentTier = tierById.MESLEKTEN_CIKARMA; currentSection = '8/6'; continue;
    }
    if (line.startsWith('(7)')) break;

    const m = line.match(/^([a-zçğıöşü]{1,2}|\d{1,2})\)\s+(.+)$/);
    if (!m) continue;
    const bentKey = m[1];
    const bentText = m[2].trim();
    if (/^\(Mülga/i.test(bentText) || bentText.length < 15) continue;
    out.push({
      id: `db_${currentSection}_${bentKey}`,
      articleRef: `7068 sayılı Kanun m.${currentSection}-${bentKey}`,
      penaltyTier: currentTier,
      summary: bentText,
      reasoning: '',
    });
  }

  for (const rawLine of String(art9Content || '').split('\n')) {
    const line = rawLine.trim();
    const m = line.match(/^([a-zçğıöşü])\)\s+(.+)$/);
    if (!m) continue;
    if (m[2].trim().length < 12) continue;
    out.push({
      id: `db_9_1_${m[1]}`,
      articleRef: `7068 sayılı Kanun m.9/1-${m[1]}`,
      penaltyTier: tierById.MEMURLUKTAN_CIKARMA,
      summary: m[2].trim(),
      reasoning: '',
    });
  }
  return out;
}

function oneDegreeLighter(tierId, tierById) {
  const map = {
    NO_PENALTY: 'NO_PENALTY',
    UYARMA: 'UYARMA',
    KINAMA: 'UYARMA',
    AYLIKTAN_KESME_1_3: 'KINAMA',
    AYLIKTAN_KESME_4_10: 'KINAMA',
    AYLIKTAN_KESME_11_15: 'KINAMA',
    KISA_SURELI_DURDURMA: 'AYLIKTAN_KESME_11_15',
    UZUN_SURELI_DURDURMA: 'KISA_SURELI_DURDURMA',
    MESLEKTEN_CIKARMA: 'UZUN_SURELI_DURDURMA',
    MEMURLUKTAN_CIKARMA: 'MESLEKTEN_CIKARMA',
  };
  return tierById[map[tierId] || tierId];
}

function oneDegreeHeavier(tierId, tierById) {
  const map = {
    NO_PENALTY: 'NO_PENALTY',
    UYARMA: 'KINAMA',
    KINAMA: 'AYLIKTAN_KESME_1_3',
    AYLIKTAN_KESME_1_3: 'KISA_SURELI_DURDURMA',
    AYLIKTAN_KESME_4_10: 'KISA_SURELI_DURDURMA',
    AYLIKTAN_KESME_11_15: 'KISA_SURELI_DURDURMA',
    KISA_SURELI_DURDURMA: 'UZUN_SURELI_DURDURMA',
    UZUN_SURELI_DURDURMA: 'MESLEKTEN_CIKARMA',
    MESLEKTEN_CIKARMA: 'MEMURLUKTAN_CIKARMA',
    MEMURLUKTAN_CIKARMA: 'MEMURLUKTAN_CIKARMA',
  };
  return tierById[map[tierId] || tierId];
}

export function evaluate7068DisciplineMulti({
  selectedTiers = [],
  selectedSuggestedItems = [],
  allAiSuggestedItems = [],
  previousStatus,
  previousDetail = '',
  applyLighterIfClean = false,
  hasAggravatingHarmM10 = false,
  isMuhakkik = false,
}) {
  const tiers = store.bundle?.disciplinePenaltyTiers || [];
  const tierById = Object.fromEntries(tiers.map((t) => [t.id, t]));
  const combined = [...selectedTiers];
  for (const it of selectedSuggestedItems) {
    if (it.penaltyTier && !combined.some((t) => t.id === it.penaltyTier.id)) {
      combined.push(it.penaltyTier);
    }
  }

  if (!isMuhakkik && combined.length === 0) {
    const infoNote = 'Disiplin Amiri tarafından doğrudan bir disiplin cezası talep edilmemiş olup somut olay ve tespitler değerlendirilmek üzere yetkili makama bildirilmektedir.';
    const lines = [
      '2. DURUM BİLDİRİMİ VE ÖNCEKİ DİSİPLİN DURUMU',
      '• Bildirim Niteliği: Durum Bildirimi / Tespit Raporu',
      `• Önceki Disiplin Durumu: ${previousStatus.shortLabel} (${previousStatus.legalBasis})`,
    ];
    if (previousDetail.trim()) lines.push(`• Geçmiş Disiplin Kaydı: ${previousDetail.trim()}`);
    if (allAiSuggestedItems.length) {
      lines.push('', '• Değerlendirilebilecek İlgili 7068 Maddeleri (Bilgi Amaçlı):');
      for (const item of allAiSuggestedItems) {
        lines.push(`  - ${item.articleRef} (${item.penaltyTier.shortTitle}): "${item.summary}"`);
      }
    }
    const outcomes = [
      '3. HUKUKÎ DAYANAK VE ARZ',
      '• Dayanak: 7068 sayılı Kanun m.6, m.14, m.29 ve m.31 hükümleri çerçevesinde konunun yetkili makamca değerlendirilmesi hususudur.',
    ].join('\n');
    return {
      baseTier: null,
      recommendedTier: null,
      isStatusReportOnly: true,
      appliedAdjustmentNote: infoNote,
      fullStatutoryBlock: lines.join('\n'),
      possibleOutcomesBlock: outcomes,
    };
  }

  const nonEmpty = combined.length ? combined : [tierById.UYARMA];
  const baseTier = nonEmpty.reduce((a, b) => (b.rank > a.rank ? b : a), nonEmpty[0]);
  let finalTier = baseTier;
  const notes = [];

  if (baseTier.id !== 'NO_PENALTY') {
    if (previousStatus.id === 'POINTS_HABITUAL') {
      if (finalTier.rank < tierById.MESLEKTEN_CIKARMA.rank) finalTier = tierById.MESLEKTEN_CIKARMA;
      notes.push(`7068 sayılı Kanun m.12/1 uyarınca disiplinsizliği alışkanlık hâline getirme şartları oluştuğundan ${finalTier.shortTitle} teklif edilmiştir.`);
    } else if (previousStatus.id === 'SAME_ACT_RECIDIVISM') {
      finalTier = oneDegreeHeavier(baseTier.id, tierById);
      notes.push(`7068 m.34/1 yollamasıyla 657 DMK m.125/2 (tekerrür) uyarınca temel ceza (${baseTier.shortTitle}) bir derece ağırlaştırılarak ${finalTier.shortTitle} olarak belirlenmiştir.`);
    } else if (previousStatus.id === 'DIFFERENT_ACTS_THIRD') {
      finalTier = oneDegreeHeavier(baseTier.id, tierById);
      notes.push(`7068 m.34/1 yollamasıyla 657 DMK m.125/2 (aynı derecede farklı fiillerin üçüncü uygulaması) uyarınca temel ceza (${baseTier.shortTitle}) bir derece ağırlaştırılarak ${finalTier.shortTitle} olarak belirlenmiştir.`);
    } else if (previousStatus.id === 'CLEAN_GOOD') {
      if (applyLighterIfClean && baseTier.id !== 'UYARMA') {
        finalTier = oneDegreeLighter(baseTier.id, tierById);
        notes.push(`7068 m.7/2 uyarınca geçmiş hizmetlerinin olumlu ve değerlendirme puanının iyi/çok iyi olması sebebiyle bir derece hafif olan ${finalTier.shortTitle} teklif edilmiştir.`);
      } else {
        notes.push(`Personelin geçmiş disiplin kaydı temizdir (7068 m.6/3-e); fiilin karşılığı olan ${baseTier.shortTitle} esas alınmıştır.`);
      }
    } else if (previousStatus.id === 'EXPIRED_ERASED') {
      notes.push(`Geçmiş disiplin cezası 7068 m.7/5 kapsamında silinmiş/süresi dolmuş olduğundan tekerrür uygulanmamış, temel fiil cezası olan ${baseTier.shortTitle} esas alınmıştır.`);
    } else {
      notes.push('Personel Şube Müdürlüğünden temin edilecek disiplin dökümüne göre tekerrür/ceza puanı durumu ayrıca teyit edilecektir.');
    }

    if (hasAggravatingHarmM10 && finalTier.rank < tierById.MESLEKTEN_CIKARMA.rank) {
      finalTier = tierById.MESLEKTEN_CIKARMA;
      notes.push('7068 m.10 (sayılan fiillerde kamu/kişi zararı veya hizmetin aksaması/durması hâlinde durumun ağırlığına göre uygulanabilecek ağırlaştırıcı hüküm) gereğince Meslekten Çıkarma cezası teklif edilmiştir.');
    }
  } else {
    notes.push('7068 m.27/1 gereğince isnat edilen fiilin sübut bulmaması sebebiyle disiplin cezası verilmesine yer olmadığı kanaatine varılmıştır.');
  }

  const adjSummary = notes.join(' ');
  const sLines = [
    '2. ÖNCEKİ DİSİPLİN DURUMU VE TALEP EDİLEN CEZANIN DAYANAK MADDE İÇERİĞİ',
    `• Önceki Disiplin Durumu: ${previousStatus.shortLabel} (${previousStatus.legalBasis})`,
  ];
  if (previousDetail.trim()) sLines.push(`• Geçmiş Ceza / Özlük Kaydı: ${previousDetail.trim()}`);
  sLines.push(
    '',
    `• Talep Edilen / Teklif Edilen Ceza: ${finalTier.shortTitle} (${finalTier.statutoryRef})`,
    `• Ceza Tanımı (Madde İçeriği): ${finalTier.statutoryDefinition}`
  );
  if (selectedSuggestedItems.length) {
    sLines.push('', '• İsnat Edilen Somut 7068 Madde / Bent ve Tam Metni:');
    selectedSuggestedItems.forEach((item, i) => {
      sLines.push(`  ${i + 1}) ${item.articleRef} (${item.penaltyTier.shortTitle}):`);
      sLines.push(`     Madde İçeriği: "${item.summary}"`);
      if (item.reasoning) sLines.push(`     Gerekçe: ${item.reasoning}`);
    });
  } else if (nonEmpty.length > 1) {
    sLines.push('', '• Seçilen 7068 Ceza Maddeleri ve İçerikleri:');
    nonEmpty.forEach((t, i) => {
      sLines.push(`  ${i + 1}) ${t.statutoryRef} — ${t.shortTitle}: ${t.statutoryDefinition}`);
    });
  }
  if (nonEmpty.length > 1) {
    sLines.push(`• İçtima Hükmü (7068 m.4/2-3): Aynı fiil nedeniyle birden fazla ceza verilemez; bir fiil birden fazla disiplinsizlik teşkil ediyorsa ağır olan ceza (${baseTier.shortTitle}) uygulanır; ayrı fiillerde her fiil için ayrı ceza teklif edilir.`);
  }
  sLines.push(
    '',
    '• Uygulanan İndirim / Tekerrür / Ağırlaştırma Hükmü:',
    `  - ${adjSummary}`,
    `  - Dayanak Madde İçeriği: ${previousStatus.statutoryClauseText}`
  );
  if (hasAggravatingHarmM10) {
    sLines.push('  - 7068 m.10 İçeriği: Amirin emrinin yapılmaması, görev yerinden ayrılma veya belge/kayıt yasağı sonucu Devlet ya da kişiler zarara uğratılmış yahut hizmetin gecikmesine/durmasına neden olunmuşsa durumun ağırlığına göre meslekten çıkarma cezası uygulanabilir.');
  }

  const outcomes = [
    '3. YETKİLİ MERCİ VE USUL BİLGİSİ',
    `• Yetkili Merci: ${finalTier.competentAuthority}`,
    '• Dayanak Usul Maddeleri: 7068 sayılı Kanun m.4, m.5, m.6, m.7, m.14, m.27, m.29, m.30, m.31 ve m.32.',
  ].join('\n');

  return {
    baseTier,
    recommendedTier: finalTier,
    isStatusReportOnly: false,
    appliedAdjustmentNote: adjSummary,
    fullStatutoryBlock: sLines.join('\n'),
    possibleOutcomesBlock: outcomes,
  };
}

export function buildOfflineOfficialDocument({
  docTypeLabel,
  unitHeader = '',
  dateTime = '',
  subject = '',
  rawNarrative = '',
  extraFieldsSummary = '',
  legalBasisHint = '',
  signatureBlock = '',
  singleSignatureOnly = true,
}) {
  const upper = String(docTypeLabel || 'RAPOR').toUpperCase();
  const isUstYazi = upper.includes('ÜST YAZI') || upper.includes('UST YAZI');
  const isRapor = upper.includes('RAPOR');
  const cleanSubject = String(subject || docTypeLabel).trim().replace(/[.?!:;]+$/, '');
  const lines = [];

  if (isUstYazi) {
    lines.push('T.C.');
    lines.push((unitHeader || 'EMNİYET MÜDÜRLÜĞÜ').toLocaleUpperCase('tr-TR'));
    lines.push('');
    lines.push(`Tarih : ${dateTime || '..../..../20..'}`);
    lines.push(`Konu  : ${cleanSubject}`);
    lines.push('');
  } else {
    lines.push(upper);
    lines.push('');
    if (unitHeader.trim()) lines.push(`Birim        : ${unitHeader.trim()}`);
    if (dateTime.trim()) lines.push(`Tarih / Saat : ${dateTime.trim()}`);
    if (cleanSubject) lines.push(`Konu         : ${cleanSubject}`);
    lines.push('');
  }

  lines.push('1. OLAY VE TESPİTLER');
  lines.push((rawNarrative || '').trim() || 'Olay ve tespit bilgileri yukarıda belirtilen tarih ve saat itibarıyla kayıt altına alınmıştır.');
  if (extraFieldsSummary.trim()) {
    lines.push('');
    lines.push(extraFieldsSummary.trim());
  }
  if (legalBasisHint.trim() && !extraFieldsSummary.includes(legalBasisHint.trim())) {
    lines.push('');
    lines.push(`Hukukî Dayanak: ${legalBasisHint.trim()}`);
  }
  lines.push('');
  if (isRapor || isUstYazi) {
    lines.push('Bilgilerinize arz ederim.');
  } else {
    lines.push('İşbu tutanak mahallinde tanzim edilerek okunmuş ve doğruluğu anlaşılarak imza altına alınmıştır.');
  }
  lines.push('');
  if (signatureBlock.trim()) {
    lines.push(signatureBlock.trim());
  }
  if (!singleSignatureOnly && !isRapor && !isUstYazi) {
    lines.push('');
    lines.push('Görevli Personel          Hazır Bulunan / İlgili          Tanık');
  }
  return normalizeSicilsInText(lines.join('\n'));
}

// ============================================================================
// 2. A4 Preview Renderer & Print-to-PDF (CK: 2646 — Times New Roman 12pt)
// ============================================================================
export function renderA4Html(bodyText) {
  const clean = normalizeSicilsInText(bodyText || '');
  const lines = clean.split('\n');
  let html = '';
  let inHeader = true;

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) {
      html += '<div style="height:8px"></div>';
      continue;
    }
    const isCenteredTitle =
      (i < 5 && (t === 'T.C.' || t === t.toLocaleUpperCase('tr-TR'))) &&
      !t.includes(':') &&
      t.length <= 90;
    if (isCenteredTitle) {
      html += `<div class="a4-center-title">${esc(t)}</div>`;
      continue;
    }
    inHeader = false;
    const isMetaOrBullet = /^([A-Za-zÇĞİÖŞÜçğıöşü\s/]+\s*:|[•\-*]\s|\d+[.)]\s)/.test(t);
    if (isMetaOrBullet || t.length < 55) {
      html += `<div class="a4-raw-line">${esc(t)}</div>`;
    } else {
      html += `<p class="a4-para">${esc(t)}</p>`;
    }
  }
  return html;
}

export function printOfficialA4Pdf(title, bodyText) {
  const container = document.getElementById('print-a4-container');
  if (!container) return;
  container.innerHTML = renderA4Html(bodyText);
  const oldTitle = document.title;
  document.title = title || 'MevzuatAI Resmî Belge';
  window.print();
  setTimeout(() => { document.title = oldTitle; }, 400);
}

// ============================================================================
// 3. Pure-JS Genuine Word (.docx) OOXML Generator (Zero Dependencies!)
//    A4 (11906 x 16838 twips), Margins 1.5cm (850 twips), Times New Roman 12pt,
//    Paragraph indent 1.25cm (709 twips), Justified text, Page numbers footer.
// ============================================================================
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoreZip(entries) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content } of entries) {
    const nameBytes = enc.encode(name);
    const data = typeof content === 'string' ? enc.encode(content) : content;
    const crc = crc32(data);

    const lh = new ArrayBuffer(30);
    const lv = new DataView(lh);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true);      // Store
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);

    localParts.push(new Uint8Array(lh), nameBytes, data);

    const ch = new ArrayBuffer(46);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralParts.push(new Uint8Array(ch), nameBytes);

    offset += 30 + nameBytes.length + data.length;
  }

  const centralSize = centralParts.reduce((s, a) => s + a.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

function xmlEsc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function downloadOfficialDocx(fileTitle, bodyText) {
  const clean = normalizeSicilsInText(bodyText || '');
  const lines = clean.split('\n');
  const paragraphsXml = lines.map((raw, i) => {
    const t = raw.trim();
    if (!t) return '<w:p/>';
    const isCenter = i < 5 && (t === 'T.C.' || t === t.toLocaleUpperCase('tr-TR')) && !t.includes(':') && t.length <= 90;
    const isMeta = /^([A-Za-zÇĞİÖŞÜçğıöşü\s/]+\s*:|[•\-*]\s|\d+[.)]\s)/.test(t);
    const pPr = isCenter
      ? '<w:pPr><w:jc w:val="center"/><w:spacing w:after="120"/></w:pPr>'
      : (!isMeta && t.length >= 55)
        ? '<w:pPr><w:jc w:val="both"/><w:ind w:firstLine="709"/><w:spacing w:after="100"/></w:pPr>'
        : '<w:pPr><w:spacing w:after="80"/></w:pPr>';
    const rPr = `<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${isCenter ? '<w:b/>' : ''}<w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>`;
    return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${xmlEsc(t)}</w:t></w:r></w:p>`;
  }).join('');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${paragraphsXml}
    <w:sectPr>
      <w:footerReference w:type="default" r:id="rId1"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="450" w:footer="450"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr><w:jc w:val="center"/></w:pPr>
    <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="20"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:instrText> PAGE </w:instrText></w:r>
    <w:r><w:fldChar w:fldCharType="separate"/></w:r>
    <w:r><w:t>1</w:t></w:r>
    <w:r><w:fldChar w:fldCharType="end"/></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="20"/></w:rPr><w:t>/</w:t></w:r>
    <w:r><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:instrText> NUMPAGES </w:instrText></w:r>
    <w:r><w:fldChar w:fldCharType="separate"/></w:r>
    <w:r><w:t>1</w:t></w:r>
    <w:r><w:fldChar w:fldCharType="end"/></w:r>
  </w:p>
</w:ftr>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`;

  const blob = buildStoreZip([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'word/_rels/document.xml.rels', content: docRelsXml },
    { name: 'word/document.xml', content: documentXml },
    { name: 'word/footer1.xml', content: footerXml },
  ]);

  const safeName = String(fileTitle || 'MevzuatAI_Belge')
    .replace(/[^a-zA-Z0-9ÇĞİÖŞÜçğıöşü_\-\s]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 48) || 'MevzuatAI_Belge';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
