(() => {
  'use strict';

  // Thai month names mapping
  const THAI_MONTHS = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
  ];

  function formatThaiMonth(yearMonthStr) {
    if (!yearMonthStr || !yearMonthStr.includes('-')) return '';
    const [y, m] = yearMonthStr.split('-');
    const monthIndex = parseInt(m, 10) - 1;
    if (monthIndex >= 0 && monthIndex < 12) {
      return `${THAI_MONTHS[monthIndex]} ${y}`;
    }
    return yearMonthStr;
  }

  const CURRENT_YEAR = new Date().getFullYear();
  const REFS_CACHE_KEY = 'pm_refs_cache_v1';
  const REFS_CACHE_TTL_MS = 5 * 60 * 1000;

  function readCachedRefs() {
    try {
      const raw = sessionStorage.getItem(REFS_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.departments) || !Array.isArray(parsed.lines)) return null;
      if (typeof parsed.ts !== 'number' || (Date.now() - parsed.ts) > REFS_CACHE_TTL_MS) return null;
      return { departments: parsed.departments, lines: parsed.lines };
    } catch {
      return null;
    }
  }

  function writeCachedRefs(departments, lines) {
    try {
      sessionStorage.setItem(REFS_CACHE_KEY, JSON.stringify({
        departments: departments || [],
        lines: lines || [],
        ts: Date.now()
      }));
    } catch {
      // Ignore storage quota or restricted sessionStorage errors
    }
  }

  // Application State
  const state = {
    departments: [],
    lines: [],
    selectedDept: '',
    selectedLine: '',
    selectedYear: CURRENT_YEAR,
    selectedRound: 1, // 1 to 5
    cycleData: null,
    searchQuery: '',
    currentTab: 'matrix', // 'form' or 'matrix'
    isSaving: false,
    isExporting: false,
    isDirty: false,
    isEditMode: false
  };

  const ICON_COPY_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
  const ICON_CHECK_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';

  function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        resolve();
      } catch (err) {
        reject(err);
      }
    });
  }

  function handleCopySingleOrderNo(orderNo, btn) {
    const clean = String(orderNo || '').trim();
    if (!clean) {
      showToast('ยังไม่มีเลข Order No. ให้คัดลอก', true);
      return;
    }
    copyTextToClipboard(clean).then(() => {
      showToast(`คัดลอก Order No. "${clean}" แล้ว`);
      if (btn) {
        btn.classList.add('is-copied');
        btn.innerHTML = ICON_CHECK_SVG;
        clearTimeout(btn._copyTimer);
        btn._copyTimer = setTimeout(() => {
          btn.classList.remove('is-copied');
          btn.innerHTML = ICON_COPY_SVG;
        }, 1500);
      }
    }).catch(() => {
      showToast('ไม่สามารถคัดลอกข้อความได้ กรุณาลองใหม่', true);
    });
  }

  function updateMobileFilterSummary() {
    const el = document.getElementById('mobile-filter-summary-text');
    if (!el) return;
    if (state.currentTab === 'form') {
      const lineObj = state.lines.find(l => l.lineId === state.selectedLine);
      const lineLabel = lineObj ? lineObj.lineName : (state.selectedLine || 'เลือกไลน์');
      el.textContent = `${lineLabel} · รอบ ${state.selectedRound}/5 · ${state.selectedYear}`;
    } else {
      const deptObj = state.departments.find(d => d.deptId === state.selectedDept);
      const deptLabel = deptObj ? deptObj.deptName : 'ทุกแผนก';
      el.textContent = `${deptLabel} · ปี ${state.selectedYear}`;
    }
  }

  function syncEditModeUI() {
    const editing = Boolean(state.isEditMode && state.cycleData);
    const viewForm = document.getElementById('view-form-container');
    const btnEdit = document.getElementById('btn-toggle-edit');
    const bulkGroup = document.getElementById('bulk-fill-group');
    const footer = document.getElementById('form-card-footer');
    const inputMonth = document.getElementById('input-target-month');
    const inputPlanDate = document.getElementById('input-plan-date');
    const inputNotes = document.getElementById('input-cycle-notes');

    if (viewForm) viewForm.classList.toggle('is-edit-mode', editing);
    if (btnEdit) {
      btnEdit.style.display = editing ? 'none' : 'inline-flex';
      btnEdit.disabled = !state.cycleData;
    }
    const btnExport = document.getElementById('btn-export-excel');
    if (btnExport && !state.isExporting) {
      btnExport.disabled = !state.cycleData;
    }
    if (bulkGroup) bulkGroup.style.display = editing ? 'flex' : 'none';
    if (footer) footer.style.display = editing ? 'flex' : 'none';

    if (inputMonth) inputMonth.disabled = !editing;
    if (inputPlanDate) inputPlanDate.disabled = !editing;
    if (inputNotes) inputNotes.disabled = !editing;
  }

  // Toast Helper
  let toastTimer = null;
  function showToast(message, isError = false) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    if (toastTimer) clearTimeout(toastTimer);
    toast.textContent = message;
    toast.style.background = isError ? '#b3261e' : '#14566f';
    toast.style.display = 'block';
    toastTimer = setTimeout(() => {
      toast.style.display = 'none';
      toastTimer = null;
    }, 3500);
  }

  // RPC Caller
  async function rpcPM(method, ...args) {
    const res = await fetch('/api/v1/pm/rpc', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, args })
    });
    const result = await res.json();
    if (!result.ok) {
      throw new Error(result.error?.message || 'การดำเนินการไม่สำเร็จ');
    }
    return result.data;
  }

  function checkUrlTab() {
    const urlParams = new URLSearchParams(window.location.search);
    const tab = urlParams.get('tab');
    if (tab === 'form' || tab === 'orders') return 'form';
    if (tab === 'matrix' || tab === 'overview') return 'matrix';
    return null;
  }

  function populateYearDropdown(selectedYear) {
    const yearSelect = document.getElementById('select-year');
    if (!yearSelect) return;
    const target = Number(selectedYear) || CURRENT_YEAR;
    const maxYear = Math.max(CURRENT_YEAR + 1, target);
    const minYear = Math.min(2024, CURRENT_YEAR - 2, target);
    const options = [];
    for (let y = maxYear; y >= minYear; y--) {
      options.push(`<option value="${y}">${y}</option>`);
    }
    yearSelect.innerHTML = options.join('');
    yearSelect.value = String(target);
  }

  // Initialize Page
  async function init() {
    const urlParams = new URLSearchParams(window.location.search);
    const targetTab = checkUrlTab();
    state.currentTab = targetTab || 'matrix';

    const yearParam = urlParams.get('year');
    if (yearParam) {
      state.selectedYear = Number(yearParam) || CURRENT_YEAR;
    }
    const roundParam = urlParams.get('round');
    if (roundParam) {
      state.selectedRound = Math.min(5, Math.max(1, Number(roundParam) || 1));
    }
    const deptParam = urlParams.get('dept') || '';
    const lineParam = urlParams.get('line') || '';
    if (deptParam) {
      state.selectedDept = deptParam;
    }

    populateYearDropdown(state.selectedYear);
    setupEventHandlers();
    applyTabUI(state.currentTab);

    // Immediately hydrate department & line dropdowns from sessionStorage cache if valid
    const cachedRefs = readCachedRefs();
    if (cachedRefs) {
      applyReferences(cachedRefs.departments, cachedRefs.lines, { deptParam, lineParam });
    }

    try {
      if (state.currentTab === 'matrix') {
        const yearText = document.getElementById('matrix-year-text');
        if (yearText) yearText.textContent = String(state.selectedYear);
        const tbody = document.getElementById('matrix-tbody');
        if (tbody) {
          tbody.innerHTML = '<tr><td colspan="8" class="text-center py-8 text-muted">กำลังโหลดภาพรวมทั้งปี...</td></tr>';
        }

        const bootstrapRes = await rpcPM('bootstrap', {
          year: state.selectedYear,
          deptId: state.selectedDept
        });
        const freshDepts = bootstrapRes.departments || [];
        const freshLines = bootstrapRes.lines || [];
        writeCachedRefs(freshDepts, freshLines);
        applyReferences(freshDepts, freshLines, { deptParam, lineParam });
        renderMatrixOverview(bootstrapRes.overview || []);
      } else if (lineParam) {
        // Form tab with explicit line param: fetch refs & cycle data in parallel (1 round-trip)
        state.selectedLine = lineParam;
        const saveBtn = document.getElementById('btn-save-all');
        if (saveBtn) saveBtn.disabled = true;
        const tbody = document.getElementById('machines-tbody');
        if (tbody) {
          tbody.innerHTML = '<tr><td colspan="7" class="text-center py-8 text-muted">กำลังโหลดข้อมูลรอบ PM...</td></tr>';
        }
        const reqSeq = ++cycleLoadSeq;

        const [refsRes, cycleRes] = await Promise.all([
          rpcPM('getReferences', { includeMachines: false }),
          rpcPM('getCycleData', {
            lineId: lineParam,
            year: state.selectedYear,
            roundNo: state.selectedRound
          })
        ]);

        const freshDepts = refsRes.departments || [];
        const freshLines = refsRes.lines || [];
        writeCachedRefs(freshDepts, freshLines);
        applyReferences(freshDepts, freshLines, { deptParam, lineParam });

        if (reqSeq === cycleLoadSeq) {
          if (state.selectedLine === lineParam) {
            renderCycleData(cycleRes);
          } else if (state.selectedLine) {
            await loadCycleData();
          }
        }
      } else {
        // Form tab without line param: fetch refs without unused machines, then load cycle data
        const refsRes = await rpcPM('getReferences', { includeMachines: false });
        const freshDepts = refsRes.departments || [];
        const freshLines = refsRes.lines || [];
        writeCachedRefs(freshDepts, freshLines);
        applyReferences(freshDepts, freshLines, { deptParam, lineParam });
        await loadCycleData();
      }
    } catch (err) {
      showToast(err.message, true);
      if (state.currentTab === 'matrix') {
        const tbody = document.getElementById('matrix-tbody');
        if (tbody) {
          tbody.innerHTML = `<tr><td colspan="8" class="text-center py-8 text-danger">${escapeHtml(err.message)}</td></tr>`;
        }
      } else {
        const tbody = document.getElementById('machines-tbody');
        if (tbody) {
          tbody.innerHTML = `<tr><td colspan="7" class="text-center py-8" style="color:#dc2626">${escapeHtml(err.message)}</td></tr>`;
        }
      }
    }
  }

  // Setup Event Listeners
  function setupEventHandlers() {
    // Tab toggles
    document.getElementById('tab-btn-form')?.addEventListener('click', () => switchTab('form'));
    document.getElementById('tab-btn-matrix')?.addEventListener('click', () => switchTab('matrix'));
    document.getElementById('btn-back-overview')?.addEventListener('click', () => {
      switchTab('matrix');
      const url = new URL(window.location);
      url.searchParams.set('tab', 'overview');
      window.history.pushState({}, '', url);
    });

    window.addEventListener('popstate', () => {
      const t = checkUrlTab();
      switchTab(t || 'matrix');
    });

    document.querySelectorAll('a[href*="/pm/?tab="], a[href*="/pm?tab="]').forEach(a => {
      a.addEventListener('click', (e) => {
        const u = new URL(a.href, window.location.origin);
        const t = u.searchParams.get('tab');
        if (t === 'form' || t === 'orders') {
          e.preventDefault();
          history.pushState(null, '', a.href);
          switchTab('form');
        } else if (t === 'matrix' || t === 'overview') {
          e.preventDefault();
          history.pushState(null, '', a.href);
          switchTab('matrix');
        }
      });
    });

    // Toggle Mobile Filter Panel
    const filterPanel = document.getElementById('pm-filter-panel');
    const btnMobileFilter = document.getElementById('btn-toggle-mobile-filter');
    const mobileFilterSummary = document.getElementById('mobile-filter-summary');
    const toggleMobileFilter = () => {
      if (!filterPanel) return;
      const open = filterPanel.classList.toggle('is-mobile-open');
      btnMobileFilter?.setAttribute('aria-expanded', String(open));
      mobileFilterSummary?.setAttribute('aria-expanded', String(open));
    };
    btnMobileFilter?.addEventListener('click', toggleMobileFilter);
    mobileFilterSummary?.addEventListener('click', toggleMobileFilter);

    // Filter selectors
    document.getElementById('select-dept')?.addEventListener('change', (e) => {
      state.selectedDept = e.target.value;
      updateLineDropdown();
      updateMobileFilterSummary();
      if (state.currentTab === 'matrix') {
        loadMatrixData();
      }
    });

    document.getElementById('select-line')?.addEventListener('change', (e) => {
      state.selectedLine = e.target.value;
      updateMobileFilterSummary();
      loadCycleData();
    });

    document.getElementById('select-year')?.addEventListener('change', (e) => {
      state.selectedYear = Number(e.target.value) || CURRENT_YEAR;
      updateMobileFilterSummary();
      if (state.currentTab === 'matrix') {
        loadMatrixData();
      } else {
        loadCycleData();
      }
    });

    document.getElementById('btn-refresh')?.addEventListener('click', () => {
      if (state.currentTab === 'matrix') loadMatrixData();
      else loadCycleData();
    });

    // Month, Plan Date, Notes change -> mark dirty
    document.getElementById('input-target-month')?.addEventListener('input', (e) => {
      const label = document.getElementById('text-thai-month');
      if (label) label.textContent = formatThaiMonth(e.target.value);
      state.isDirty = true;
    });
    document.getElementById('input-plan-date')?.addEventListener('change', () => {
      state.isDirty = true;
    });
    document.getElementById('input-cycle-notes')?.addEventListener('input', () => {
      state.isDirty = true;
    });

    // Warn before leaving page with unsaved inline edits
    window.addEventListener('beforeunload', (e) => {
      if (state.isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    // Search filter (debounced 200ms)
    const searchInput = document.getElementById('input-machine-search');
    const clearSearchBtn = document.getElementById('btn-clear-search');
    let searchDebounceTimer = null;
    searchInput?.addEventListener('input', (e) => {
      const rawVal = e.target.value;
      if (clearSearchBtn) clearSearchBtn.style.display = rawVal.trim() ? 'block' : 'none';
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        state.searchQuery = rawVal.trim().toLowerCase();
        renderMachinesTable();
      }, 200);
    });
    clearSearchBtn?.addEventListener('click', () => {
      clearTimeout(searchDebounceTimer);
      if (searchInput) searchInput.value = '';
      state.searchQuery = '';
      if (clearSearchBtn) clearSearchBtn.style.display = 'none';
      renderMachinesTable();
    });

    // Bulk Order Apply
    document.getElementById('btn-apply-bulk')?.addEventListener('click', applyBulkOrderNo);

    // Copy Summary
    document.getElementById('btn-copy-summary')?.addEventListener('click', copySummaryToClipboard);

    // Export Excel
    document.getElementById('btn-export-excel')?.addEventListener('click', exportCycleToExcel);

    // Toggle Edit Mode
    document.getElementById('btn-toggle-edit')?.addEventListener('click', () => {
      if (!state.cycleData) return;
      state.isEditMode = true;
      syncEditModeUI();
      renderMachinesTable();
      const firstInput = document.querySelector('#machines-tbody .input-order-no');
      if (firstInput) firstInput.focus();
    });

    // Form Save & Cancel
    document.getElementById('btn-save-all')?.addEventListener('click', handleSaveAll);
    document.getElementById('btn-cancel')?.addEventListener('click', () => {
      state.isEditMode = false;
      state.isDirty = false;
      loadCycleData();
      showToast('ยกเลิกการแก้ไขและคืนค่าข้อมูลเดิมเรียบร้อย');
    });
  }

  function applyTabUI(tab) {
    state.currentTab = tab;
    const btnForm = document.getElementById('tab-btn-form');
    const btnMatrix = document.getElementById('tab-btn-matrix');
    const viewForm = document.getElementById('view-form-container');
    const viewMatrix = document.getElementById('view-matrix-container');
    const roundsBar = document.getElementById('pm-rounds-bar');
    const lineField = document.getElementById('filter-field-line');

    if (tab === 'form') {
      btnForm?.classList.add('active');
      btnMatrix?.classList.remove('active');
      btnForm?.setAttribute('aria-selected', 'true');
      btnMatrix?.setAttribute('aria-selected', 'false');
      if (viewForm) viewForm.style.display = 'block';
      if (viewMatrix) viewMatrix.style.display = 'none';
      if (roundsBar) roundsBar.style.display = 'flex';
      if (lineField) lineField.style.display = 'flex';
    } else {
      btnForm?.classList.remove('active');
      btnMatrix?.classList.add('active');
      btnForm?.setAttribute('aria-selected', 'false');
      btnMatrix?.setAttribute('aria-selected', 'true');
      if (viewForm) viewForm.style.display = 'none';
      if (viewMatrix) viewMatrix.style.display = 'block';
      if (roundsBar) roundsBar.style.display = 'none';
      if (lineField) lineField.style.display = 'none';
    }
    updateMobileFilterSummary();
  }

  function switchTab(tab, options = {}) {
    applyTabUI(tab);
    if (options.skipLoad) return;
    if (tab === 'form') {
      loadCycleData();
    } else {
      loadMatrixData();
    }
  }

  // Apply Department and Line References to state & dropdowns
  function applyReferences(departments, lines, { deptParam = '', lineParam = '' } = {}) {
    state.departments = departments || [];
    state.lines = lines || [];

    // Populate department select
    const deptSelect = document.getElementById('select-dept');
    if (deptSelect) {
      deptSelect.innerHTML = '<option value="">ทุกแผนก</option>' +
        state.departments.map(d => `<option value="${d.deptId}">${d.deptName} (${d.deptId})</option>`).join('');
    }

    if (deptParam && state.departments.some(d => d.deptId === deptParam)) {
      state.selectedDept = deptParam;
    } else {
      state.selectedDept = ''; // ทุกแผนก (Default)
    }
    if (deptSelect) deptSelect.value = state.selectedDept;

    if (lineParam && state.lines.some(l => l.lineId === lineParam)) {
      updateLineDropdown(lineParam, true);
    } else {
      updateLineDropdown(state.lines.find(l => l.lineId === 'L00')?.lineId || state.lines[0]?.lineId || '', true);
    }
    updateMobileFilterSummary();
  }

  function updateLineDropdown(preferredLineId = null, skipLoad = false) {
    const lineSelect = document.getElementById('select-line');
    if (!lineSelect) return;

    const filteredLines = state.selectedDept 
      ? state.lines.filter(l => l.deptId === state.selectedDept)
      : state.lines;

    if (filteredLines.length === 0) {
      lineSelect.innerHTML = '<option value="">ไม่พบสายการผลิต</option>';
      state.selectedLine = '';
      state.cycleData = null;
      const tbody = document.getElementById('machines-tbody');
      if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="text-center py-8 text-muted">ไม่พบสายการผลิตในแผนกที่เลือก</td></tr>';
      const pills = document.getElementById('rounds-pills-container');
      if (pills) pills.innerHTML = '';
      const saveBtn = document.getElementById('btn-save-all');
      if (saveBtn) saveBtn.disabled = true;
      return;
    }

    if (!state.selectedDept) {
      let html = '';
      state.departments.forEach(d => {
        const dLines = state.lines.filter(l => l.deptId === d.deptId);
        if (dLines.length > 0) {
          html += `<optgroup label="${d.deptName} (${d.deptId})">`;
          dLines.forEach(l => {
            html += `<option value="${l.lineId}">${l.lineName} (${l.lineId})</option>`;
          });
          html += `</optgroup>`;
        }
      });
      lineSelect.innerHTML = html;
    } else {
      lineSelect.innerHTML = filteredLines.map(l => 
        `<option value="${l.lineId}">${l.lineName} (${l.lineId})</option>`
      ).join('');
    }

    if (preferredLineId && filteredLines.some(l => l.lineId === preferredLineId)) {
      state.selectedLine = preferredLineId;
    } else if (state.selectedLine && filteredLines.some(l => l.lineId === state.selectedLine)) {
      // Keep current line
    } else {
      state.selectedLine = filteredLines[0].lineId;
    }
    lineSelect.value = state.selectedLine;

    if (!skipLoad && state.currentTab === 'form') {
      loadCycleData();
    }
  }

  function renderCycleData(data) {
    const saveBtn = document.getElementById('btn-save-all');
    state.cycleData = data;
    state.isDirty = false;
    if (saveBtn) saveBtn.disabled = false;
    syncEditModeUI();
    renderRoundsNavigation();
    renderFormHeader();
    renderMachinesTable();
  }

  // Load PM Cycle data for current line, year, round
  let cycleLoadSeq = 0;
  async function loadCycleData() {
    if (!state.selectedLine) return;
    const reqSeq = ++cycleLoadSeq;
    state.cycleData = null;
    state.isEditMode = false;
    state.isDirty = false;
    syncEditModeUI();
    const saveBtn = document.getElementById('btn-save-all');
    if (saveBtn) saveBtn.disabled = true;

    const tbody = document.getElementById('machines-tbody');
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center py-8 text-muted">กำลังโหลดข้อมูลรอบ PM...</td></tr>';
    }

    try {
      const data = await rpcPM('getCycleData', {
        lineId: state.selectedLine,
        year: state.selectedYear,
        roundNo: state.selectedRound
      });
      if (reqSeq !== cycleLoadSeq) return;
      renderCycleData(data);
    } catch (err) {
      if (reqSeq !== cycleLoadSeq) return;
      showToast(err.message, true);
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center py-8" style="color:#dc2626">${escapeHtml(err.message)}</td></tr>`;
      }
    }
  }

  // Render 5 PM Rounds Pills
  function renderRoundsNavigation() {
    const container = document.getElementById('rounds-pills-container');
    if (!container || !state.cycleData) return;

    const yearRounds = state.cycleData.yearRounds || [];
    container.innerHTML = [1, 2, 3, 4, 5].map(roundNum => {
      const roundInfo = yearRounds.find(r => r.roundNo === roundNum);
      const isActive = roundNum === state.selectedRound;
      const hasData = roundInfo && roundInfo.filledCount > 0;
      const monthText = roundInfo?.targetMonth ? ` (${formatThaiMonth(roundInfo.targetMonth).split(' ')[0]})` : '';

      return `
        <button type="button" class="round-pill ${isActive ? 'active' : ''} ${hasData ? 'has-data' : ''}" data-round="${roundNum}">
          <span class="pill-dot"></span>
          <span>PM รอบที่ ${roundNum}${monthText}</span>
          ${roundInfo && roundInfo.filledCount > 0 ? `<span class="pill-meta">${roundInfo.filledCount}/${roundInfo.totalMachines}</span>` : ''}
        </button>
      `;
    }).join('');

    container.querySelectorAll('.round-pill').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const roundNum = Number(e.currentTarget.getAttribute('data-round'));
        if (roundNum !== state.selectedRound) {
          state.selectedRound = roundNum;
          loadCycleData();
        }
      });
    });
  }

  // Render Form Header & Meta Info
  function renderFormHeader() {
    const data = state.cycleData;
    if (!data) return;

    const lineBadge = document.getElementById('badge-line-name');
    if (lineBadge) lineBadge.textContent = `ไลน์: ${data.lineName || data.lineId}`;

    const formHeading = document.getElementById('form-heading-title');
    if (formHeading) formHeading.textContent = `จัดการ Order No. รายเครื่อง (ไลน์: ${data.lineId})`;

    const roundBadge = document.getElementById('badge-round-info');
    if (roundBadge) roundBadge.textContent = `รอบที่ ${data.roundNo}/5 (ปี ${data.year})`;

    // Target month
    const inputMonth = document.getElementById('input-target-month');
    const thaiMonthDisplay = document.getElementById('text-thai-month');
    const defaultMonth = data.targetMonth || `${data.year}-${String(Math.min(12, data.roundNo * 2)).padStart(2, '0')}`;
    if (inputMonth) inputMonth.value = defaultMonth;
    if (thaiMonthDisplay) thaiMonthDisplay.textContent = formatThaiMonth(defaultMonth);

    // Plan date & notes
    const inputPlanDate = document.getElementById('input-plan-date');
    if (inputPlanDate) inputPlanDate.value = data.planDate || '';

    const inputNotes = document.getElementById('input-cycle-notes');
    if (inputNotes) inputNotes.value = data.notes || '';

    // Compact mobile read-only summary line
    const mobileMeta = document.getElementById('mobile-meta-summary');
    if (mobileMeta) {
      const parts = [];
      if (defaultMonth) parts.push(formatThaiMonth(defaultMonth));
      if (data.planDate) parts.push(`เริ่ม ${data.planDate}`);
      if (data.notes && data.notes.trim()) parts.push(data.notes.trim());
      mobileMeta.textContent = parts.join(' · ');
    }
    updateMobileFilterSummary();
  }

  function formatMoney(amount) {
    if (amount === undefined || amount === null || isNaN(amount)) return '0.00';
    return Number(amount).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // Render Machines Table
  function renderMachinesTable() {
    const tbody = document.getElementById('machines-tbody');
    if (!tbody || !state.cycleData) return;

    const machines = state.cycleData.machines || [];
    const filtered = machines.filter(m => {
      if (!state.searchQuery) return true;
      return (
        m.machineCode.toLowerCase().includes(state.searchQuery) ||
        m.machineName.toLowerCase().includes(state.searchQuery) ||
        m.orderNo.toLowerCase().includes(state.searchQuery)
      );
    });

    const countLabel = document.getElementById('text-machine-count');
    if (countLabel) countLabel.textContent = `แสดง ${filtered.length} จากทั้งหมด ${machines.length} เครื่อง`;

    // Update progress chip and summary row
    updateProgressCounter();
    updateSummaryRow();

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center py-8 text-muted">ไม่พบเครื่องจักรที่ตรงกับคำค้นหา</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map((m, idx) => {
      const isFilled = m.orderNo && m.orderNo.trim().length > 0;
      const budget = Number(m.budgetAmount) || 0;
      const used = Number(m.usedAmount) || 0;
      const isOver = budget > 0 && used > budget;

      let statusBadge = '';
      if (isFilled) {
        if (isOver) {
          statusBadge = '<span class="status-badge badge-over" title="ค่าใช้จ่ายเกินงบประมาณ">⚠️ เกินงบ</span>';
        } else if (used > 0) {
          statusBadge = '<span class="status-badge badge-active" title="มี Order และมี คชจ. ในระบบ">✓ มีค่าใช้จ่าย</span>';
        } else {
          statusBadge = '<span class="status-badge badge-ready" title="ระบุ Order No. แล้ว">✓ ระบุ Order</span>';
        }
      } else {
        if (used > 0) {
          statusBadge = '<span class="status-badge badge-warn" title="มีค่าใช้จ่ายในระบบ แต่ยังไม่ได้ระบุ Order">⚠️ รอกรอก Order</span>';
        } else {
          statusBadge = '<span class="status-badge badge-pending" title="ยังไม่ระบุ Order No.">○ รอดำเนินการ</span>';
        }
      }

      // Link to expenses search if there is expense or order
      const orderNoTrimmed = (m.orderNo || '').trim();
      const expenseSearchTerm = orderNoTrimmed || (m.machineCode || '').trim();
      const isClickable = used > 0 || Boolean(orderNoTrimmed);

      let expenseDisplay = `<span class="expense-val-zero text-muted">฿0.00</span>`;
      if (isClickable && expenseSearchTerm) {
        const linkClass = used > 0
          ? (isOver ? 'text-danger' : 'text-success')
          : 'text-muted';
        const linkTitle = orderNoTrimmed
          ? `คลิกเพื่อดูรายการค่าใช้จ่ายของ Order No. ${orderNoTrimmed}`
          : `คลิกเพื่อค้นหารายการค่าใช้จ่ายของเครื่อง ${m.machineCode}`;

        expenseDisplay = `<a href="/pm-expenses/?tab=table&search=${encodeURIComponent(expenseSearchTerm)}" target="_blank" class="expense-val-link ${linkClass}" title="${escapeHtml(linkTitle)}">฿${formatMoney(used)}</a>`;
      }

      const orderCellHtml = state.isEditMode
        ? `<div class="order-no-cell">
             <input 
               type="text" 
               class="input-order-no ${isFilled ? 'filled' : ''}" 
               placeholder="เช่น 13110000" 
               value="${escapeHtml(m.orderNo || '')}" 
               data-machine-id="${m.machineId}"
               autocomplete="off"
             />
             <button
               type="button"
               class="btn-copy-order"
               data-order-no="${escapeHtml(orderNoTrimmed)}"
               title="${orderNoTrimmed ? `คัดลอก Order No. ${escapeHtml(orderNoTrimmed)}` : 'ยังไม่มี Order No.'}"
               aria-label="${orderNoTrimmed ? `คัดลอก Order No. ${escapeHtml(orderNoTrimmed)}` : 'ยังไม่มี Order No.'}"
               ${orderNoTrimmed ? '' : 'disabled'}
             >${ICON_COPY_SVG}</button>
           </div>`
        : `<div class="order-no-cell order-no-readonly">
             ${isFilled
               ? `<span class="order-no-text">${escapeHtml(orderNoTrimmed)}</span>
                  <button
                    type="button"
                    class="btn-copy-order"
                    data-order-no="${escapeHtml(orderNoTrimmed)}"
                    title="คัดลอก Order No. ${escapeHtml(orderNoTrimmed)}"
                    aria-label="คัดลอก Order No. ${escapeHtml(orderNoTrimmed)}"
                  >${ICON_COPY_SVG}</button>`
               : `<span class="order-no-empty text-muted">-</span>`
             }
           </div>`;

      const budgetCellHtml = state.isEditMode
        ? `<div class="budget-input-wrapper">
             <span class="currency-prefix">฿</span>
             <input 
               type="number" 
               step="any" 
               min="0"
               class="input-machine-budget" 
               placeholder="0.00" 
               value="${budget > 0 ? budget : ''}" 
               data-machine-id="${m.machineId}"
               autocomplete="off"
             />
           </div>`
        : `<span class="budget-readonly-text ${budget > 0 ? '' : 'text-muted'}">${budget > 0 ? `฿${formatMoney(budget)}` : '-'}</span>`;

      return `
        <tr data-machine-id="${m.machineId}">
          <td class="col-num" data-label="#">${idx + 1}</td>
          <td class="col-code" data-label="รหัสเครื่องจักร">
            <strong>${escapeHtml(m.machineCode)}</strong>
          </td>
          <td class="col-name" data-label="ชื่อเต็ม">${escapeHtml(m.machineName)}</td>
          <td class="col-order" data-label="Order No.">
            ${orderCellHtml}
          </td>
          <td class="col-budget" data-label="งบประมาณ">
            ${budgetCellHtml}
          </td>
          <td class="col-used" data-label="ยอดที่ใช้ (คชจ. PM)">
            ${expenseDisplay}
          </td>
          <td class="col-status" data-label="สถานะ">
            ${statusBadge}
          </td>
        </tr>
      `;
    }).join('');

    // Attach copy icon button listeners
    tbody.querySelectorAll('.btn-copy-order').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const orderNo = e.currentTarget.getAttribute('data-order-no') || '';
        handleCopySingleOrderNo(orderNo, e.currentTarget);
      });
    });

    // Attach listeners on inputs
    tbody.querySelectorAll('.input-order-no').forEach(input => {
      input.addEventListener('input', (e) => {
        const val = e.target.value.trim();
        const machineId = e.target.getAttribute('data-machine-id');
        const machine = machines.find(item => item.machineId === machineId);
        if (machine) {
          machine.orderNo = val;
          machine.isFilled = Boolean(val);
        }
        if (val) e.target.classList.add('filled');
        else e.target.classList.remove('filled');

        const copyBtn = e.target.closest('.order-no-cell')?.querySelector('.btn-copy-order');
        if (copyBtn) {
          copyBtn.setAttribute('data-order-no', val);
          copyBtn.disabled = !val;
          copyBtn.title = val ? `คัดลอก Order No. ${val}` : 'ยังไม่มี Order No.';
          copyBtn.setAttribute('aria-label', val ? `คัดลอก Order No. ${val}` : 'ยังไม่มี Order No.');
        }

        state.isDirty = true;
        updateProgressCounter();
        refreshRowStatus(e.target.closest('tr'), machine);
      });
    });

    tbody.querySelectorAll('.input-machine-budget').forEach(input => {
      input.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value) || 0;
        const machineId = e.target.getAttribute('data-machine-id');
        const machine = machines.find(item => item.machineId === machineId);
        if (machine) {
          machine.budgetAmount = val;
        }
        state.isDirty = true;
        updateSummaryRow();
        refreshRowStatus(e.target.closest('tr'), machine);
      });
    });
  }

  function refreshRowStatus(row, m) {
    if (!row || !m) return;
    const isFilled = m.orderNo && m.orderNo.trim().length > 0;
    const budget = Number(m.budgetAmount) || 0;
    const used = Number(m.usedAmount) || 0;
    const isOver = budget > 0 && used > budget;

    const statusCol = row.querySelector('.col-status');
    if (statusCol) {
      if (isFilled) {
        if (isOver) {
          statusCol.innerHTML = '<span class="status-badge badge-over" title="ค่าใช้จ่ายเกินงบประมาณ">⚠️ เกินงบ</span>';
        } else if (used > 0) {
          statusCol.innerHTML = '<span class="status-badge badge-active" title="มี Order และมี คชจ. ในระบบ">✓ มีค่าใช้จ่าย</span>';
        } else {
          statusCol.innerHTML = '<span class="status-badge badge-ready" title="ระบุ Order No. แล้ว">✓ ระบุ Order</span>';
        }
      } else {
        if (used > 0) {
          statusCol.innerHTML = '<span class="status-badge badge-warn" title="มีค่าใช้จ่ายในระบบ แต่ยังไม่ได้ระบุ Order">⚠️ รอกรอก Order</span>';
        } else {
          statusCol.innerHTML = '<span class="status-badge badge-pending" title="ยังไม่ระบุ Order No.">○ รอดำเนินการ</span>';
        }
      }
    }
  }

  function updateSummaryRow() {
    if (!state.cycleData) return;
    const machines = state.cycleData.machines || [];
    const totalBudget = machines.reduce((sum, m) => sum + (Number(m.budgetAmount) || 0), 0);
    const totalUsed = machines.reduce((sum, m) => sum + (Number(m.usedAmount) || 0), 0);

    const budgetEl = document.getElementById('summary-total-budget');
    const usedEl = document.getElementById('summary-total-used');
    const diffEl = document.getElementById('summary-budget-diff');

    if (budgetEl) budgetEl.textContent = '฿' + formatMoney(totalBudget);
    if (usedEl) usedEl.textContent = '฿' + formatMoney(totalUsed);

    if (diffEl) {
      if (totalBudget > 0) {
        const diff = totalBudget - totalUsed;
        if (diff >= 0) {
          diffEl.className = 'summary-diff-badge within-budget';
          diffEl.textContent = `คงเหลือ ฿${formatMoney(diff)}`;
        } else {
          diffEl.className = 'summary-diff-badge over-budget';
          diffEl.textContent = `เกินงบ ฿${formatMoney(Math.abs(diff))}`;
        }
      } else {
        diffEl.className = 'summary-diff-badge neutral';
        diffEl.textContent = totalUsed > 0 ? `ใช้ไป ฿${formatMoney(totalUsed)}` : '-';
      }
    }
  }

  function updateProgressCounter() {
    if (!state.cycleData) return;
    const machines = state.cycleData.machines || [];
    const filledCount = machines.filter(m => m.orderNo && m.orderNo.trim().length > 0).length;
    const total = machines.length;

    const chip = document.getElementById('chip-progress-status');
    const chipText = document.getElementById('chip-progress-text');
    if (chipText) {
      chipText.innerHTML = `<span class="desktop-only-text">กรอกแล้ว </span>${filledCount}/${total}<span class="desktop-only-text"> เครื่อง</span>`;
    }
    if (chip) {
      if (total > 0 && filledCount === total) {
        chip.classList.add('complete');
      } else {
        chip.classList.remove('complete');
      }
    }
  }

  // Apply Bulk Order No
  function applyBulkOrderNo() {
    const bulkInput = document.getElementById('input-bulk-order');
    const val = bulkInput?.value.trim();
    if (!val) {
      showToast('กรุณาระบุเลข Order No. ที่ต้องการใส่', true);
      return;
    }

    if (!state.cycleData || !state.cycleData.machines.length) return;

    state.cycleData.machines.forEach(m => {
      m.orderNo = val;
      m.isFilled = true;
    });
    state.isDirty = true;

    renderMachinesTable();
    showToast(`อัปเดต Order No. "${val}" ให้ทุกเครื่องเรียบร้อย`);
  }

  // Copy Summary to Clipboard
  function copySummaryToClipboard() {
    if (!state.cycleData || !state.cycleData.machines.length) return;
    const { lineId, year, roundNo, machines } = state.cycleData;
    const targetMonth = document.getElementById('input-target-month')?.value || state.cycleData.targetMonth;

    let text = `[รายการ Order No. และงบประมาณสำหรับ PM]\n`;
    text += `ไลน์: ${lineId} | ปี: ${year} | รอบที่: ${roundNo}/5 | ประจำเดือน: ${formatThaiMonth(targetMonth)}\n`;
    text += `------------------------------------------------------------------------------------\n`;
    text += `รหัสเครื่องจักร\tชื่อเต็ม\tOrder No.\tงบประมาณ\tยอดที่ใช้ (ค่าใช้จ่าย PM)\n`;

    machines.forEach(m => {
      text += `${m.machineCode}\t${m.machineName}\t${m.orderNo || '-'}\t${m.budgetAmount || 0}\t${m.usedAmount || 0}\n`;
    });

    navigator.clipboard.writeText(text).then(() => {
      showToast('คัดลอกรายการไปยังคลิปบอร์ดแล้ว');
    }).catch(() => {
      showToast('ไม่สามารถคัดลอกข้อความได้ กรุณาลองใหม่', true);
    });
  }

  function applyNumberFormat(ws, colIndices, startRow, endRow, format = '#,##0.00') {
    if (!ws || !XLSX?.utils?.encode_cell) return;
    for (let r = startRow; r <= endRow; r++) {
      for (const c of colIndices) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = ws[addr];
        if (cell && typeof cell.v === 'number') {
          cell.t = 'n';
          cell.z = format;
        }
      }
    }
  }

  function sanitizeFilenamePart(value) {
    return String(value || '')
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'PM';
  }

  // Export PM Cycle to 2-sheet Excel (.xlsx)
  async function exportCycleToExcel() {
    if (state.isExporting) return;
    if (typeof XLSX === 'undefined') {
      showToast('ไม่สามารถโหลดไลบรารีส่งออก Excel (SheetJS) ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่', true);
      return;
    }
    if (!state.selectedLine) {
      showToast('กรุณาเลือกสายการผลิตก่อนส่งออก Excel', true);
      return;
    }

    const btn = document.getElementById('btn-export-excel');
    state.isExporting = true;
    if (btn) btn.disabled = true;

    try {
      const exportData = await rpcPM('getCycleExportData', {
        lineId: state.selectedLine,
        year: state.selectedYear,
        roundNo: state.selectedRound
      });

      const roundNo = Number(exportData?.roundNo || state.selectedRound) || 1;
      const year = Number(exportData?.year || state.selectedYear) || CURRENT_YEAR;
      const targetMonth = exportData?.targetMonth || document.getElementById('input-target-month')?.value || '';
      const thaiMonth = formatThaiMonth(targetMonth);
      const defaultRoundLabel = `รอบที่ ${roundNo}/5 (${thaiMonth || year})`;

      const summaryRows = Array.isArray(exportData?.summary) ? exportData.summary : [];
      const expenseItems = Array.isArray(exportData?.expenseItems) ? exportData.expenseItems : [];

      const wb = XLSX.utils.book_new();

      // Sheet 1: สรุปรอบ PM
      const sheet1Headers = ['รอบที่ PM', 'รหัสเครื่อง', 'ชื่อเครื่อง', 'ออเดอร์', 'งบประมาณ', 'ยอดที่ใช้'];
      const sheet1Data = [sheet1Headers];
      let totalBudget = 0;
      let totalUsed = 0;

      summaryRows.forEach(item => {
        const budget = Number(item.budgetAmount) || 0;
        const used = Number(item.usedAmount) || 0;
        totalBudget += budget;
        totalUsed += used;
        sheet1Data.push([
          item.roundLabel || defaultRoundLabel,
          item.machineCode || '',
          item.machineName || '',
          item.orderNo || '',
          budget,
          used
        ]);
      });

      sheet1Data.push(['รวมทั้งสิ้น', '', '', '', totalBudget, totalUsed]);

      const wsSummary = XLSX.utils.aoa_to_sheet(sheet1Data);
      wsSummary['!cols'] = [
        { wch: 24 }, // รอบที่ PM
        { wch: 15 }, // รหัสเครื่อง
        { wch: 32 }, // ชื่อเครื่อง
        { wch: 16 }, // ออเดอร์
        { wch: 15 }, // งบประมาณ
        { wch: 15 }  // ยอดที่ใช้
      ];
      applyNumberFormat(wsSummary, [4, 5], 1, sheet1Data.length - 1, '#,##0.00');
      XLSX.utils.book_append_sheet(wb, wsSummary, 'สรุปรอบ PM');

      // Sheet 2: รายการแยกตามเครื่อง
      const sheet2Headers = [
        'รอบที่ PM',
        'รหัสเครื่อง',
        'ชื่อเครื่อง',
        'ออเดอร์',
        'วันที่เอกสาร',
        'เลขที่เอกสาร',
        'รหัสพัสดุ',
        'รายการ',
        'จำนวน',
        'หน่วย',
        'ราคาต่อหน่วย',
        'ยอดที่ใช้',
        'เลข PO'
      ];
      const sheet2Data = [sheet2Headers];

      if (expenseItems.length === 0) {
        sheet2Data.push(['ยังไม่มีรายการค่าใช้จ่ายในรอบนี้']);
      } else {
        let totalExpenseAmount = 0;
        expenseItems.forEach(item => {
          const qtyRaw = item.quantity;
          const qty = (qtyRaw !== undefined && qtyRaw !== null && qtyRaw !== '' && !isNaN(Number(qtyRaw)))
            ? Number(qtyRaw)
            : '';
          const unitPrice = Number(item.unitPrice) || 0;
          const amount = Number(item.amount) || 0;
          totalExpenseAmount += amount;

          sheet2Data.push([
            item.roundLabel || defaultRoundLabel,
            item.machineCode || '',
            item.machineName || '',
            item.orderNo || '',
            item.docDate || '',
            item.docNo || '',
            item.materialNo || '',
            item.description || '',
            qty,
            item.uom || '',
            unitPrice,
            amount,
            item.poNo || ''
          ]);
        });

        sheet2Data.push([
          'รวมทั้งสิ้น',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          totalExpenseAmount,
          ''
        ]);
      }

      const wsItems = XLSX.utils.aoa_to_sheet(sheet2Data);
      wsItems['!cols'] = [
        { wch: 24 }, // รอบที่ PM
        { wch: 15 }, // รหัสเครื่อง
        { wch: 30 }, // ชื่อเครื่อง
        { wch: 15 }, // ออเดอร์
        { wch: 13 }, // วันที่เอกสาร
        { wch: 15 }, // เลขที่เอกสาร
        { wch: 15 }, // รหัสพัสดุ
        { wch: 36 }, // รายการ
        { wch: 10 }, // จำนวน
        { wch: 10 }, // หน่วย
        { wch: 14 }, // ราคาต่อหน่วย
        { wch: 15 }, // ยอดที่ใช้
        { wch: 16 }  // เลข PO
      ];
      if (expenseItems.length > 0) {
        applyNumberFormat(wsItems, [10, 11], 1, sheet2Data.length - 1, '#,##0.00');
      }
      XLSX.utils.book_append_sheet(wb, wsItems, 'รายการแยกตามเครื่อง');

      const safeLineName = sanitizeFilenamePart(exportData?.lineName || state.selectedLine);
      const filename = `PM_${safeLineName}_R${roundNo}_${year}.xlsx`;
      XLSX.writeFile(wb, filename);
      showToast(`ส่งออกไฟล์ ${filename} สำเร็จ`);
    } catch (err) {
      showToast(err.message || 'ส่งออกไฟล์ Excel ไม่สำเร็จ', true);
    } finally {
      state.isExporting = false;
      if (btn) btn.disabled = !state.cycleData;
    }
  }

  // Handle Save All
  async function handleSaveAll() {
    if (state.isSaving || !state.cycleData) return;
    if (state.cycleData.lineId !== state.selectedLine || Number(state.cycleData.year) !== Number(state.selectedYear) || Number(state.cycleData.roundNo) !== Number(state.selectedRound)) {
      showToast('ข้อมูลรอบ PM กำลังโหลดหรือเปลี่ยนรอบอยู่ กรุณารอสักครู่แล้วลองใหม่', true);
      return;
    }
    state.isSaving = true;

    const saveBtn = document.getElementById('btn-save-all');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.querySelector('span').textContent = 'กำลังบันทึก...';
    }

    try {
      const inputMonth = document.getElementById('input-target-month');
      const inputPlanDate = document.getElementById('input-plan-date');
      const inputNotes = document.getElementById('input-cycle-notes');

      const payload = {
        lineId: state.selectedLine,
        departmentId: state.selectedDept || state.cycleData.departmentId,
        year: state.selectedYear,
        roundNo: state.selectedRound,
        targetMonth: inputMonth?.value || '',
        planDate: inputPlanDate?.value || '',
        notes: inputNotes?.value || '',
        orders: state.cycleData.machines.map(m => ({
          machineId: m.machineId,
          orderNo: m.orderNo,
          budgetAmount: m.budgetAmount || 0,
          prNo: m.prNo,
          notes: m.notes
        }))
      };

      const result = await rpcPM('saveOrders', payload);
      state.isDirty = false;
      state.isEditMode = false;
      showToast(`บันทึก Order No. และงบประมาณสำเร็จ (${result.savedCount} เครื่อง)`);
      await loadCycleData();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      state.isSaving = false;
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.querySelector('span').textContent = 'บันทึกทั้งหมด';
      }
    }
  }

  // Render 5-Round Matrix Overview Table
  function renderMatrixOverview(list) {
    const tbody = document.getElementById('matrix-tbody');
    if (!tbody) return;

    if (!list || list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center py-8 text-muted">ไม่พบข้อมูลสายการผลิต</td></tr>';
      return;
    }

    tbody.innerHTML = list.map(item => {
      return `
        <tr>
          <td class="col-line" data-label="สายการผลิต"><strong>${escapeHtml(item.lineName)}</strong> <span class="text-muted">(${escapeHtml(item.lineId)})</span></td>
          <td class="col-dept" data-label="แผนก">${escapeHtml(item.deptName)}</td>
          <td class="col-machines-count text-center" data-label="จำนวนเครื่อง">${item.totalMachines}</td>
          ${item.rounds.map(r => {
            const isComplete = r.isComplete;
            const isPartial = !isComplete && r.filledCount > 0;
            const monthDisplay = r.targetMonth ? formatThaiMonth(r.targetMonth).split(' ')[0] : '-';
            return `
              <td class="matrix-round-cell" data-label="รอบที่ ${r.roundNo}">
                <button 
                  type="button" 
                  class="matrix-badge ${isComplete ? 'complete' : isPartial ? 'partial' : ''}" 
                  data-line="${item.lineId}" 
                  data-dept="${item.deptId}"
                  data-round="${r.roundNo}"
                  title="กดเพื่อเปิดจัดการ Order No."
                >
                  <span class="matrix-badge-month">${monthDisplay}</span>
                  <span class="matrix-badge-count">${r.filledCount}/${r.totalMachines} เครื่อง</span>
                </button>
              </td>
            `;
          }).join('')}
        </tr>
      `;
    }).join('');

    // Attach click handlers on matrix badges
    tbody.querySelectorAll('.matrix-badge').forEach(badge => {
      badge.addEventListener('click', (e) => {
        const lineId = e.currentTarget.getAttribute('data-line');
        const deptId = e.currentTarget.getAttribute('data-dept');
        const roundNo = Number(e.currentTarget.getAttribute('data-round'));

        if (state.selectedDept && state.selectedDept !== deptId) {
          state.selectedDept = deptId;
          const deptSelect = document.getElementById('select-dept');
          if (deptSelect) deptSelect.value = deptId;
        }

        updateLineDropdown(lineId, true);
        state.selectedRound = roundNo;

        switchTab('form');
      });
    });
  }

  // Load and Render 5-Round Matrix Overview
  async function loadMatrixData() {
    const tbody = document.getElementById('matrix-tbody');
    const yearText = document.getElementById('matrix-year-text');
    if (yearText) yearText.textContent = String(state.selectedYear);

    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center py-8 text-muted">กำลังโหลดภาพรวมทั้งปี...</td></tr>';
    }

    try {
      const data = await rpcPM('listOverview', {
        year: state.selectedYear,
        deptId: state.selectedDept
      });

      renderMatrixOverview(data.overview || []);
    } catch (err) {
      showToast(err.message, true);
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center py-8 text-danger">${escapeHtml(err.message)}</td></tr>`;
      }
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Run on page load
  window.addEventListener('DOMContentLoaded', init);
})();
