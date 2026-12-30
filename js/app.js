// MevzuatAI Web Application Entrypoint, Router, Snackbar, Modal & FieldHelpGuide Host

import { bootstrapData, store } from './state.js';
import { icon, esc } from './icons.js';
import {
  renderDrawer,
  renderHomeScreen,
  renderLawDetailScreen,
  renderArticleReaderScreen,
  renderCuratedReaderScreen,
  renderSearchScreen,
  renderCourtPrecedentsScreen,
  renderCourtPortalScreen,
} from './screens_core.js';
import {
  renderAiAssistantScreen,
  renderPoliceGuideScreen,
  renderSupervisorHandbookScreen,
  renderFieldChecklistsScreen,
  renderDisciplineReportScreen,
  renderIncidentWorkflowScreen,
  renderBookmarksScreen,
  renderPdfUpdateScreen,
  renderSettingsScreen,
} from './screens_tools.js';

const TOP_TABS = [
  { route: 'home', label: 'Mevzuatlar', icon: 'book' },
  { route: 'search', label: 'Arama', icon: 'search' },
  { route: 'ai', label: 'Yapay Zeka', icon: 'sparkle' },
  { route: 'bookmarks', label: 'Notlar', icon: 'note' },
  { route: 'settings', label: 'Ayarlar', icon: 'settings' },
];

export const app = {
  currentRoute: 'home',
  historyStack: [],
  toastTimer: null,

  init() {
    this.bindGlobalEvents();
    bootstrapData()
      .then(() => {
        const hash = window.location.hash.replace(/^#\/?/, '').trim();
        this.navigate(hash || 'home', { push: false });
      })
      .catch((err) => {
        const el = document.getElementById('screen-container');
        if (el) {
          el.innerHTML = `<div class="loading-center">
            <p class="fw-bold" style="color:var(--error)">Veri yükleme hatası</p>
            <p class="muted">${esc(err?.message || err)}</p>
            <p class="muted" style="font-size:12px">Not: Web uygulamasını yerel olarak çalıştırmak için <code>python3 web/baslat_web.py</code> komutunu kullanın.</p>
          </div>`;
        }
      });
  },

  bindGlobalEvents() {
    document.getElementById('drawer-backdrop')?.addEventListener('click', () => this.closeDrawer());
    window.addEventListener('hashchange', () => {
      const h = window.location.hash.replace(/^#\/?/, '').trim() || 'home';
      if (h !== this.currentRoute) this.navigate(h, { push: false });
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeModal();
        this.closeDrawer();
      }
    });
  },

  openDrawer() {
    document.getElementById('nav-drawer')?.classList.add('open');
    document.getElementById('drawer-backdrop')?.classList.remove('hidden');
  },

  closeDrawer() {
    document.getElementById('nav-drawer')?.classList.remove('open');
    document.getElementById('drawer-backdrop')?.classList.add('hidden');
  },

  toast(message) {
    const sb = document.getElementById('snackbar');
    if (!sb) return;
    sb.textContent = message;
    sb.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => sb.classList.add('hidden'), 2600);
  },

  async copyText(text, successMsg = 'Kopyalandı ✓') {
    try {
      await navigator.clipboard.writeText(text);
      this.toast(successMsg);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      this.toast(successMsg);
    }
  },

  openModal({ title, bodyHtml, footerHtml = '', onMount = null }) {
    const root = document.getElementById('modal-root');
    if (!root) return;
    root.innerHTML = `
      <div class="modal-sheet">
        <div class="modal-header">
          <div class="fw-bold" style="font-size:16px">${esc(title)}</div>
          <button class="icon-btn" id="modal-close-btn">${icon('close', 20)}</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
      </div>
    `;
    root.classList.remove('hidden');
    root.onclick = (e) => { if (e.target === root) this.closeModal(); };
    root.querySelector('#modal-close-btn')?.addEventListener('click', () => this.closeModal());
    if (typeof onMount === 'function') onMount(root);
  },

  closeModal() {
    const root = document.getElementById('modal-root');
    if (root) {
      root.classList.add('hidden');
      root.innerHTML = '';
    }
  },

  openFieldHelp(guide) {
    this.openModal({
      title: `Alan Rehberi (?) — ${guide.title}`,
      bodyHtml: `
        <div class="stack-12">
          <div><div class="field-label">NE GİRİLMELİ?</div><div>${esc(guide.what)}</div></div>
          <div><div class="field-label">NASIL YAZILMALI?</div><div>${esc(guide.how)}</div></div>
          <div class="card card-pad" style="background:var(--surface-variant)">
            <div class="field-label">ÖRNEK YAZIM</div>
            <div style="margin-top:4px;font-weight:600">${esc(guide.example)}</div>
          </div>
          <div class="puf-nokta-box">
            <div class="puf-nokta-label">HUKUKÎ / RESMÎ YAZIŞMA UYARISI</div>
            <div>${esc(guide.legalNote)}</div>
          </div>
        </div>
      `,
      footerHtml: `<button class="btn btn-primary btn-sm" id="fh-ok">Anladım</button>`,
      onMount: (mEl) => mEl.querySelector('#fh-ok')?.addEventListener('click', () => this.closeModal()),
    });
  },

  back() {
    if (this.historyStack.length > 0) {
      const prev = this.historyStack.pop();
      this.navigate(prev, { push: false });
    } else {
      this.navigate('home', { push: false });
    }
  },

  navigate(route, { push = true } = {}) {
    if (push && this.currentRoute && this.currentRoute !== route) {
      this.historyStack.push(this.currentRoute);
      if (this.historyStack.length > 40) this.historyStack.shift();
    }
    this.currentRoute = route;
    if (window.location.hash !== `#${route}`) {
      window.history.replaceState(null, '', `#${route}`);
    }
    this.render();
    window.scrollTo(0, 0);
  },

  renderBottomNav() {
    const navEl = document.getElementById('bottom-nav');
    const screenEl = document.getElementById('screen-container');
    const baseRoute = this.currentRoute.split('?')[0];
    const show = TOP_TABS.some((t) => t.route === baseRoute);
    if (!navEl || !screenEl) return;
    if (!show) {
      navEl.classList.add('hidden');
      screenEl.classList.add('no-bottom-nav');
      return;
    }
    navEl.classList.remove('hidden');
    screenEl.classList.remove('no-bottom-nav');
    navEl.innerHTML = TOP_TABS.map((t) => `
      <button class="bottom-nav-btn ${baseRoute === t.route ? 'active' : ''}" data-btab="${t.route}">
        <span class="nav-pill">${icon(t.icon, 20)}</span>
        <span>${t.label}</span>
      </button>
    `).join('');
    navEl.querySelectorAll('[data-btab]').forEach((b) => {
      b.addEventListener('click', () => this.navigate(b.getAttribute('data-btab')));
    });
  },

  render() {
    renderDrawer(this);
    this.renderBottomNav();

    const container = document.getElementById('screen-container');
    const [path, queryString = ''] = this.currentRoute.split('?');
    const params = new URLSearchParams(queryString);
    const parts = path.split('/');

    if (path === 'home' || !path) {
      renderHomeScreen(container, this);
    } else if (parts[0] === 'law' && parts[1]) {
      renderLawDetailScreen(container, this, parts[1]);
    } else if (parts[0] === 'reader' && parts[1]) {
      renderArticleReaderScreen(container, this, parts[1], Number(parts[2] || 0), params.get('filter') || 'all');
    } else if (parts[0] === 'curated_reader' && parts[1]) {
      renderCuratedReaderScreen(container, this, decodeURIComponent(parts[1]), Number(parts[2] || 0));
    } else if (path === 'search') {
      renderSearchScreen(container, this);
    } else if (path === 'ai') {
      renderAiAssistantScreen(container, this);
    } else if (path === 'court_precedents') {
      renderCourtPrecedentsScreen(container, this, params.get('precedentId'));
    } else if (path === 'court_portal') {
      renderCourtPortalScreen(container, this, params);
    } else if (path === 'police_guide') {
      renderPoliceGuideScreen(container, this);
    } else if (path === 'supervisor_handbook') {
      renderSupervisorHandbookScreen(container, this);
    } else if (path === 'field_checklists') {
      renderFieldChecklistsScreen(container, this);
    } else if (path === 'discipline_report') {
      renderDisciplineReportScreen(container, this);
    } else if (path === 'incident_workflow') {
      renderIncidentWorkflowScreen(container, this);
    } else if (path === 'bookmarks') {
      renderBookmarksScreen(container, this);
    } else if (path === 'pdf_update') {
      renderPdfUpdateScreen(container, this, params.get('lawId'));
    } else if (path === 'settings') {
      renderSettingsScreen(container, this);
    } else {
      renderHomeScreen(container, this);
    }
  },
};

app.init();
