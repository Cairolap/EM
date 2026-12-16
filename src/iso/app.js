(function () {
  const CATEGORIES = [
    'All',
    'PM-CAL',
    'PM-ENV',
    'PM-FSS',
    'PM-GMP',
    'PM-OHS',
    'PM-SLR',
    'PM-SOD',
    'PM-VPP',
    'WI-CAL',
    'WI-SEM',
  ];

  const SEARCH_DEBOUNCE_MS = 200;
  let docs = [];

  let activeCategory = 'All';
  let searchQuery = '';
  let searchTimer = null;
  let lastFocusedEl = null;

  const totalCountPill = document.getElementById('total-count-pill');
  const searchInput = document.getElementById('search-input');
  const clearSearchBtn = document.getElementById('clear-search');
  const categoryFiltersEl = document.getElementById('category-filters');
  const resultsSummaryEl = document.getElementById('results-summary');
  const cardsGridEl = document.getElementById('cards-grid');
  const emptyStateEl = document.getElementById('empty-state');
  const resetFiltersBtn = document.getElementById('reset-filters-btn');

  // Modal elements
  const modalEl = document.getElementById('detail-modal');
  const modalBadgesEl = document.getElementById('modal-badges');
  const modalTitleEl = document.getElementById('modal-title');
  const modalMetaEl = document.getElementById('modal-meta');
  const modalObjectiveWrap = document.getElementById('modal-objective-wrap');
  const modalObjectiveEl = document.getElementById('modal-objective');
  const modalScopeWrap = document.getElementById('modal-scope-wrap');
  const modalScopeEl = document.getElementById('modal-scope');
  const modalGuidelinesEl = document.getElementById('modal-guidelines');
  const modalFormsWrap = document.getElementById('modal-forms-wrap');
  const modalFormsEl = document.getElementById('modal-forms');
  const modalSourceLink = document.getElementById('modal-source-link');
  const modalCloseBtn = document.getElementById('modal-close');
  const modalCloseFooterBtn = document.getElementById('modal-close-btn');

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getDocCategory(doc) {
    return doc.category || (doc.code ? doc.code.split('-').slice(0, 2).join('-') : '');
  }

  function getCategoryCounts() {
    const counts = { All: docs.length };
    CATEGORIES.forEach((cat) => {
      if (cat !== 'All') counts[cat] = 0;
    });
    docs.forEach((doc) => {
      const cat = getDocCategory(doc);
      if (counts[cat] !== undefined) {
        counts[cat] += 1;
      }
    });
    return counts;
  }

  function renderCategoryPills() {
    const counts = getCategoryCounts();
    categoryFiltersEl.innerHTML = CATEGORIES.map((cat) => {
      const label = cat === 'All' ? 'ทั้งหมด (All)' : cat;
      const isActive = activeCategory === cat;
      return `
        <button
          type="button"
          class="iso-pill-btn ${isActive ? 'active' : ''}"
          data-category="${escapeHtml(cat)}"
          role="tab"
          aria-selected="${isActive}"
        >
          <span>${escapeHtml(label)}</span>
          <span class="iso-pill-count">${counts[cat] ?? 0}</span>
        </button>
      `;
    }).join('');
  }

  function matchesSearch(doc, q) {
    if (!q) return true;
    const needle = q.toLowerCase();
    const haystack = [
      doc.code,
      doc.title,
      doc.category,
      doc.objective,
      doc.scope,
      ...(Array.isArray(doc.guidelines) ? doc.guidelines : []),
      ...(Array.isArray(doc.forms) ? doc.forms : []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle);
  }

  function getFilteredDocs() {
    return docs.filter((doc) => {
      const docCat = getDocCategory(doc);
      const catMatch = activeCategory === 'All' || docCat === activeCategory;
      return catMatch && matchesSearch(doc, searchQuery);
    });
  }

  function renderCards() {
    const filtered = getFilteredDocs();
    resultsSummaryEl.textContent = `แสดง ${filtered.length} จาก ${docs.length} เอกสาร`;

    if (filtered.length === 0) {
      cardsGridEl.innerHTML = '';
      emptyStateEl.hidden = false;
      return;
    }

    emptyStateEl.hidden = true;
    cardsGridEl.innerHTML = filtered
      .map((doc) => {
        const guidelines = Array.isArray(doc.guidelines) ? doc.guidelines : [];
        const previewItems = guidelines.slice(0, 3);
        const forms = Array.isArray(doc.forms) ? doc.forms : [];

        return `
          <article class="iso-doc-card">
            <div class="iso-card-top">
              <div class="iso-badge-group">
                <span class="iso-code-badge">${escapeHtml(doc.code)}</span>
                <span class="iso-cat-badge">${escapeHtml(doc.category || '')}</span>
              </div>
              <span class="iso-version-date">${escapeHtml(doc.version || '')} | ${escapeHtml(doc.date || '')}</span>
            </div>

            <h2 class="iso-card-title">${escapeHtml(doc.title)}</h2>

            ${
              doc.objective
                ? `<div class="iso-card-section"><strong>วัตถุประสงค์:</strong> ${escapeHtml(doc.objective)}</div>`
                : ''
            }
            ${
              doc.scope
                ? `<div class="iso-card-section"><strong>ขอบเขต:</strong> ${escapeHtml(doc.scope)}</div>`
                : ''
            }

            <div class="iso-guidelines-preview">
              <div class="iso-preview-label">
                <span>แนวทางการปฏิบัติ</span>
                <span>${guidelines.length} ข้อ</span>
              </div>
              ${
                previewItems.length > 0
                  ? `<ul>${previewItems.map((g) => `<li>${escapeHtml(g)}</li>`).join('')}</ul>`
                  : '<p class="iso-preview-empty">ไม่มีข้อมูลสรุป</p>'
              }
            </div>

            ${
              forms.length > 0
                ? `<div class="iso-forms-chips">${forms
                    .slice(0, 4)
                    .map((f) => `<span class="iso-form-chip">${escapeHtml(f)}</span>`)
                    .join('')}${
                    forms.length > 4 ? `<span class="iso-form-chip">+${forms.length - 4}</span>` : ''
                  }</div>`
                : ''
            }

            <div class="iso-card-actions">
              <button type="button" class="iso-btn iso-btn-primary open-detail-btn" data-code="${escapeHtml(doc.code)}">
                อ่านรายละเอียด
              </button>
              <a href="${escapeHtml(doc.url)}" target="_blank" rel="noopener noreferrer" class="iso-btn iso-btn-link">
                ต้นฉบับ &nearr;
              </a>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function openModal(code) {
    const doc = docs.find((d) => d.code === code);
    if (!doc) return;

    lastFocusedEl = document.activeElement;

    modalBadgesEl.innerHTML = `
      <span class="iso-code-badge">${escapeHtml(doc.code)}</span>
      <span class="iso-cat-badge">${escapeHtml(doc.category || '')}</span>
      <span class="iso-cat-badge">${escapeHtml(doc.version || '')}</span>
    `;
    modalTitleEl.textContent = doc.title || '';
    modalMetaEl.textContent = `วันที่บังคับใช้: ${doc.date || '-'} | หมวดหมู่: ${doc.category || '-'}`;

    if (doc.objective) {
      modalObjectiveWrap.hidden = false;
      modalObjectiveEl.textContent = doc.objective;
    } else {
      modalObjectiveWrap.hidden = true;
    }

    if (doc.scope) {
      modalScopeWrap.hidden = false;
      modalScopeEl.textContent = doc.scope;
    } else {
      modalScopeWrap.hidden = true;
    }

    const guidelines = Array.isArray(doc.guidelines) ? doc.guidelines : [];
    modalGuidelinesEl.innerHTML =
      guidelines.length > 0
        ? guidelines.map((g) => `<li>${escapeHtml(g)}</li>`).join('')
        : '<li>ไม่มีข้อมูลแนวทางการปฏิบัติ</li>';

    const forms = Array.isArray(doc.forms) ? doc.forms : [];
    if (forms.length > 0) {
      modalFormsWrap.hidden = false;
      modalFormsEl.innerHTML = forms.map((f) => `<span class="iso-form-chip">${escapeHtml(f)}</span>`).join('');
    } else {
      modalFormsWrap.hidden = true;
    }

    modalSourceLink.href = doc.url || '#';
    modalEl.hidden = false;
    document.body.style.overflow = 'hidden';
    modalCloseBtn.focus();
  }

  function closeModal() {
    if (modalEl.hidden) return;
    modalEl.hidden = true;
    document.body.style.overflow = '';
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
    }
    lastFocusedEl = null;
  }

  // Event listeners
  categoryFiltersEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.iso-pill-btn');
    if (!btn) return;
    activeCategory = btn.dataset.category || 'All';
    renderCategoryPills();
    renderCards();
  });

  searchInput.addEventListener('input', (e) => {
    const value = e.target.value.trim();
    clearSearchBtn.hidden = value.length === 0;
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = value;
      renderCards();
    }, SEARCH_DEBOUNCE_MS);
  });

  clearSearchBtn.addEventListener('click', () => {
    if (searchTimer) clearTimeout(searchTimer);
    searchInput.value = '';
    searchQuery = '';
    clearSearchBtn.hidden = true;
    renderCards();
    searchInput.focus();
  });

  resetFiltersBtn.addEventListener('click', () => {
    if (searchTimer) clearTimeout(searchTimer);
    activeCategory = 'All';
    searchInput.value = '';
    searchQuery = '';
    clearSearchBtn.hidden = true;
    renderCategoryPills();
    renderCards();
  });

  cardsGridEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.open-detail-btn');
    if (!btn) return;
    openModal(btn.dataset.code);
  });

  modalCloseBtn.addEventListener('click', closeModal);
  modalCloseFooterBtn.addEventListener('click', closeModal);
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modalEl.hidden) closeModal();
  });

  function loadIsoDocsScript() {
    if (Array.isArray(window.ISO_DOCS)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/iso/data/docs.js';
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('ไม่สามารถโหลดข้อมูลเอกสาร ISO ได้'));
      document.body.appendChild(s);
    });
  }

  async function ensureAuthenticated() {
    const res = await fetch('/api/v1/auth/me', { credentials: 'same-origin' });
    if (res.ok) return true;
    if (typeof window.promptLogin === 'function') {
      await window.promptLogin();
      return true;
    }
    return false;
  }

  // Init (requires login before loading ISO documents)
  async function init() {
    totalCountPill.textContent = 'กำลังตรวจสอบสิทธิ์...';
    resultsSummaryEl.textContent = 'กรุณาเข้าสู่ระบบเพื่อดูเอกสาร ISO';
    try {
      const ok = await ensureAuthenticated();
      if (!ok) return;
      totalCountPill.textContent = 'กำลังโหลดเอกสาร...';
      await loadIsoDocsScript();
      docs = Array.isArray(window.ISO_DOCS) ? window.ISO_DOCS : [];
      totalCountPill.textContent = `ทั้งหมด ${docs.length} เอกสาร`;
      renderCategoryPills();
      renderCards();
    } catch (err) {
      totalCountPill.textContent = 'โหลดไม่สำเร็จ';
      resultsSummaryEl.textContent = err?.message || 'ไม่สามารถโหลดข้อมูลเอกสาร ISO ได้';
    }
  }

  init();
})();
