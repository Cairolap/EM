(() => {
 'use strict';
 const scope = location.pathname.startsWith('/parts') ? 'parts'
  : location.pathname.startsWith('/bom') ? 'bom'
  : location.pathname.startsWith('/announcements') ? 'announcements'
  : (location.pathname === '/en' || location.pathname.startsWith('/en/')) ? 'en'
  : location.pathname.startsWith('/users') ? 'users'
  : location.pathname.startsWith('/pm-expenses') ? 'pm-expenses'
  : location.pathname.startsWith('/pm-aircooling') ? 'pm-aircooling'
  : location.pathname.startsWith('/pm') ? 'pm'
  : location.pathname.startsWith('/pr-tracker') ? 'pr-tracker'
  : location.pathname.startsWith('/electrical-diagram') ? 'electrical'
  : location.pathname.startsWith('/department-pay') ? 'department-pay'
  : (location.pathname === '/iso' || location.pathname.startsWith('/iso/')) ? 'iso'
  : 'machines';
 const inFlight = new Map();

 let loginPromise = null;
 let currentUser = null;
 let closeNavDrawer = null;

 const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

 function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(el => {
   if (el.hidden || el.closest('[hidden], [inert]')) return false;
   const style = window.getComputedStyle(el);
   return style.display !== 'none' && style.visibility !== 'hidden';
  });
 }

 function installFocusTrap(container, isActive, onEscape) {
  if (!container || container._emFocusTrapInstalled) return;
  container._emFocusTrapInstalled = true;
  document.addEventListener('keydown', (e) => {
   if (!isActive()) return;
   if (e.key === 'Escape' && typeof onEscape === 'function') {
    e.preventDefault();
    onEscape();
    return;
   }
   if (e.key !== 'Tab') return;
   const focusables = getFocusableElements(container);
   if (focusables.length === 0) {
    e.preventDefault();
    return;
   }
   const first = focusables[0];
   const last = focusables[focusables.length - 1];
   if (e.shiftKey) {
    if (document.activeElement === first || !container.contains(document.activeElement)) {
     e.preventDefault();
     last.focus();
    }
   } else {
    if (document.activeElement === last || !container.contains(document.activeElement)) {
     e.preventDefault();
     first.focus();
    }
   }
  });
 }

 function ensureLoginModal() {
  let modal = document.getElementById('em-auth-overlay');
  if (modal) return modal;

  const style = document.createElement('style');
  style.textContent = `
   #em-auth-overlay {
    position: fixed; inset: 0; background: rgba(15, 23, 42, 0.75); backdrop-filter: blur(4px);
    display: flex; align-items: center; justify-content: center; z-index: var(--z-auth, 1600);
   }
   .em-auth-card {
    background: #ffffff; color: #1e293b; border-radius: 12px; width: 100%; max-width: 380px;
    padding: 28px; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.3), 0 8px 10px -6px rgba(0, 0, 0, 0.2);
    font-family: inherit;
   }
   .em-auth-title { font-size: 18px; font-weight: 700; color: #0d1e38; margin-bottom: 6px; }
   .em-auth-sub { font-size: 13px; color: #64748b; margin-bottom: 20px; line-height: 1.4; }
   .em-auth-field { margin-bottom: 14px; text-align: left; }
   .em-auth-label { display: block; font-size: 13px; font-weight: 600; color: #334155; margin-bottom: 6px; }
   .em-auth-input {
    width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 14px;
    box-sizing: border-box; transition: border-color 0.2s;
   }
   .em-auth-input:focus { outline: none; border-color: #0284c7; box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.15); }
   .em-auth-btn {
    width: 100%; padding: 10px; background: #0284c7; color: #ffffff; border: none; border-radius: 6px;
    font-size: 15px; font-weight: 600; cursor: pointer; transition: background 0.2s; margin-top: 8px;
   }
   .em-auth-btn:hover { background: #0369a1; }
   .em-auth-btn:disabled { opacity: 0.6; cursor: not-allowed; }
   .em-auth-err { font-size: 13px; color: #dc2626; margin-top: 10px; min-height: 18px; text-align: center; }
  `;
  document.head.appendChild(style);

  modal = document.createElement('div');
  modal.id = 'em-auth-overlay';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'em-auth-title');
  modal.style.display = 'none';
  modal.innerHTML = `
   <div class="em-auth-card">
    <div class="em-auth-title" id="em-auth-title">เข้าสู่ระบบ Electrical Maintenance</div>
    <div class="em-auth-sub">กรุณาเข้าสู่ระบบเพื่อใช้งานระบบทะเบียนและอุปกรณ์<br><small style="color:#94a3b8">(บัญชีเริ่มต้น: admin / admin1234)</small></div>
    <form id="em-auth-form">
     <div class="em-auth-field">
      <label class="em-auth-label" for="em-auth-user">ชื่อผู้ใช้ (Username)</label>
      <input class="em-auth-input" id="em-auth-user" type="text" autocomplete="username" required placeholder="admin">
     </div>
     <div class="em-auth-field">
      <label class="em-auth-label" for="em-auth-pass">รหัสผ่าน (Password)</label>
      <input class="em-auth-input" id="em-auth-pass" type="password" autocomplete="current-password" required placeholder="••••••••">
     </div>
     <button class="em-auth-btn" id="em-auth-submit" type="submit">เข้าสู่ระบบ</button>
     <div class="em-auth-err" id="em-auth-error" role="alert"></div>
    </form>
   </div>
  `;
  document.body.appendChild(modal);
  installFocusTrap(modal, () => modal.style.display !== 'none');

  const form = modal.querySelector('#em-auth-form');
  const errEl = modal.querySelector('#em-auth-error');
  const btn = modal.querySelector('#em-auth-submit');

  form.onsubmit = async (e) => {
   e.preventDefault();
   errEl.textContent = '';
   btn.disabled = true;
   btn.textContent = 'กำลังเข้าสู่ระบบ...';

   const username = modal.querySelector('#em-auth-user').value.trim();
   const password = modal.querySelector('#em-auth-pass').value;

   try {
    const res = await fetch('/api/v1/auth/login', {
     method: 'POST',
     credentials: 'same-origin',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify({ username, password })
    });
    const result = await res.json();
    if (!result.ok) throw new Error(result.error?.message || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    currentUser = result.data;
    window.currentUser = currentUser;
    window.EM_CURRENT_USER = currentUser;
    try { localStorage.setItem('em_last_activity_at', String(Date.now())); } catch (_) {}
    updateBadge();
    modal.style.display = 'none';

    if (result.data.mustChangePassword) {
     await promptForceChangePassword();
    }

    if (loginPromise) {
     const resolve = loginPromise.resolve;
     loginPromise = null;
     resolve(currentUser);
    }
   } catch (err) {
    errEl.textContent = err.message || 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่';
   } finally {
    btn.disabled = false;
    btn.textContent = 'เข้าสู่ระบบ';
   }
  };

  return modal;
 }

 function promptForceChangePassword() {
  return new Promise((resolve) => {
   let modal = document.getElementById('em-force-pass-overlay');
   if (!modal) {
    modal = document.createElement('div');
    modal.id = 'em-force-pass-overlay';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'em-force-title');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.8);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;z-index:var(--z-auth, 1600);';
    modal.innerHTML = `
     <div class="em-auth-card">
      <div class="em-auth-title" id="em-force-title" style="color:#dc2626">⚠️ บังคับตั้งรหัสผ่านใหม่</div>
      <div class="em-auth-sub">รหัสผ่านปัจจุบันต่ำกว่า 5 ตัวอักษร หรือได้รับการรีเซ็ต เพื่อความปลอดภัยกรุณาตั้งรหัสผ่านใหม่ (อย่างน้อย 5 ตัวอักษร)</div>
      <form id="em-force-pass-form">
       <div class="em-auth-field">
        <label class="em-auth-label" for="em-new-pass">รหัสผ่านใหม่</label>
        <input class="em-auth-input" id="em-new-pass" type="password" required minlength="5" placeholder="อย่างน้อย 5 ตัวอักษร">
       </div>
       <div class="em-auth-field">
        <label class="em-auth-label" for="em-conf-pass">ยืนยันรหัสผ่านใหม่</label>
        <input class="em-auth-input" id="em-conf-pass" type="password" required minlength="5" placeholder="พิมพ์ซ้ำอีกครั้ง">
       </div>
       <button class="em-auth-btn" id="em-force-submit" type="submit">บันทึกรหัสผ่านใหม่</button>
       <div class="em-auth-err" id="em-force-err" role="alert"></div>
      </form>
     </div>
    `;
    document.body.appendChild(modal);
    installFocusTrap(modal, () => modal.style.display !== 'none');
   }

   modal.style.display = 'flex';
   const form = modal.querySelector('#em-force-pass-form');
   const errEl = modal.querySelector('#em-force-err');
   const btn = modal.querySelector('#em-force-submit');
   const newPassInput = modal.querySelector('#em-new-pass');
   if (newPassInput) newPassInput.focus();
   errEl.textContent = '';

   form.onsubmit = async (e) => {
    e.preventDefault();
    errEl.textContent = '';
    const p1 = modal.querySelector('#em-new-pass').value;
    const p2 = modal.querySelector('#em-conf-pass').value;
    if (p1 !== p2) {
     errEl.textContent = 'รหัสผ่านทั้งสองช่องไม่ตรงกัน';
     return;
    }
    btn.disabled = true;
    btn.textContent = 'กำลังบันทึก...';
    try {
     const res = await fetch('/api/v1/auth/change-password', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword: p1 })
     });
     const r = await res.json();
     if (!r.ok) throw new Error(r.error?.message || 'เปลี่ยนรหัสผ่านไม่สำเร็จ');
     modal.style.display = 'none';
     if (currentUser) currentUser.mustChangePassword = false;
     resolve();
    } catch (err) {
     errEl.textContent = err.message || 'บันทึกรหัสผ่านไม่สำเร็จ';
    } finally {
     btn.disabled = false;
     btn.textContent = 'บันทึกรหัสผ่านใหม่';
    }
   };
  });
 }

 function promptLogin() {
  if (loginPromise) return loginPromise.promise;
  const modal = ensureLoginModal();
  modal.style.display = 'flex';
  const errEl = modal.querySelector('#em-auth-error');
  if (errEl) errEl.textContent = '';
  const userInput = modal.querySelector('#em-auth-user');
  if (userInput) { userInput.value = ''; userInput.focus(); }
  const passInput = modal.querySelector('#em-auth-pass');
  if (passInput) passInput.value = '';

  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  loginPromise = { promise, resolve, reject };
  return promise;
 }

 function initNavUI() {
    const hamburgerBtn = document.getElementById('em-hamburger-btn');
    const drawer = document.getElementById('em-drawer');
    const overlay = document.getElementById('em-drawer-overlay');
    const closeBtn = document.getElementById('em-drawer-close');

    if (drawer && !drawer.classList.contains('is-active')) {
      drawer.inert = true;
      drawer.setAttribute('inert', '');
    }

    function openDrawer() {
      if (drawer) {
        drawer.inert = false;
        drawer.removeAttribute('inert');
        drawer.classList.add('is-active');
        hamburgerBtn?.setAttribute('aria-expanded', 'true');
      }
      if (overlay) overlay.classList.add('is-active');
      document.body.style.overflow = 'hidden';
      if (closeBtn) {
        closeBtn.focus();
      } else if (drawer) {
        const focusables = getFocusableElements(drawer);
        if (focusables[0]) focusables[0].focus();
      }
    }

    function closeDrawer(restoreFocus = true) {
      const wasActive = drawer && drawer.classList.contains('is-active');
      if (drawer) {
        drawer.classList.remove('is-active');
        drawer.inert = true;
        drawer.setAttribute('inert', '');
        hamburgerBtn?.setAttribute('aria-expanded', 'false');
      }
      if (overlay) overlay.classList.remove('is-active');
      document.body.style.overflow = '';
      if (restoreFocus && wasActive && hamburgerBtn) {
        hamburgerBtn.focus();
      }
    }

    closeNavDrawer = closeDrawer;

    if (hamburgerBtn) hamburgerBtn.onclick = openDrawer;
    if (closeBtn) closeBtn.onclick = () => closeDrawer(true);
    if (overlay) overlay.onclick = () => closeDrawer(true);

    if (drawer) {
      installFocusTrap(
        drawer,
        () => drawer.classList.contains('is-active'),
        () => closeDrawer(true)
      );
    }

    // Desktop dropdowns: click/keyboard toggle + Escape-to-close
    const dropdowns = Array.from(document.querySelectorAll('.em-dropdown'));
    function closeAllDropdowns(except) {
      dropdowns.forEach(dd => {
        if (dd === except) return;
        dd.classList.remove('is-open');
        const trg = dd.querySelector('.em-dropdown-trigger');
        if (trg) trg.setAttribute('aria-expanded', 'false');
      });
    }

    dropdowns.forEach(dd => {
      const trigger = dd.querySelector('.em-dropdown-trigger');
      const menu = dd.querySelector('.em-dropdown-menu');
      if (!trigger || !menu) return;

      const setOpen = (open) => {
        if (open) closeAllDropdowns(dd);
        dd.classList.toggle('is-open', open);
        trigger.setAttribute('aria-expanded', String(open));
      };

      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        setOpen(!dd.classList.contains('is-open'));
      });

      trigger.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === ' ') {
          e.preventDefault();
          setOpen(true);
          const firstItem = menu.querySelector('.em-dropdown-item');
          if (firstItem) firstItem.focus();
        } else if (e.key === 'Escape') {
          if (dd.classList.contains('is-open')) {
            e.preventDefault();
            setOpen(false);
            trigger.focus();
          }
        }
      });

      dd.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setOpen(false);
          trigger.focus();
        }
      });

      dd.addEventListener('focusout', (e) => {
        if (!dd.contains(e.relatedTarget)) {
          setOpen(false);
        }
      });
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.em-dropdown')) {
        closeAllDropdowns();
      }
    });

    // Drawer accordions
    document.querySelectorAll('.em-drawer-group-btn').forEach(btn => {
      btn.onclick = () => {
        const expanded = btn.getAttribute('aria-expanded') === 'true';
        btn.setAttribute('aria-expanded', String(!expanded));
        const sublist = btn.nextElementSibling;
        if (sublist) {
          sublist.style.display = expanded ? 'none' : 'flex';
        }
      };
    });

    // Auto-handle ?dept= in Equipment BOM
    if (location.pathname.startsWith('/bom')) {
      const params = new URLSearchParams(location.search);
      const targetDept = params.get('dept');
      if (targetDept) {
        try {
          sessionStorage.setItem('BOM_LAST_DEPT', targetDept);
          sessionStorage.removeItem('BOM_LAST_LINE');
          sessionStorage.removeItem('BOM_LAST_MACHINE');
        } catch (_) {}
      } else if (!location.search && !sessionStorage.getItem('BOM_LAST_MACHINE')) {
        try {
          sessionStorage.removeItem('BOM_LAST_DEPT');
          sessionStorage.removeItem('BOM_LAST_LINE');
        } catch (_) {}
      }
    }

    // Auto-handle ?view=bulk or ?action=add in Parts
    if (location.pathname.startsWith('/parts')) {
      const params = new URLSearchParams(location.search);
      if (params.get('view') === 'bulk' || params.get('action') === 'bulk' || location.hash === '#bulk') {
        let attempts = 0;
        const checkBulk = () => {
          if (typeof window.switchView === 'function') {
            window.switchView('bulk');
          } else {
            const btn = document.getElementById('nav-bulk') || document.getElementById('bulk-add-btn');
            if (btn) btn.click();
            else if (++attempts < 40) setTimeout(checkBulk, 80);
          }
        };
        setTimeout(checkBulk, 80);
      } else if (params.get('view') === 'batch' || location.hash === '#batch') {
        let attempts = 0;
        const checkBatch = () => {
          if (typeof window.switchView === 'function') {
            window.switchView('batch');
          } else {
            const btn = document.getElementById('nav-batch');
            if (btn) btn.click();
            else if (++attempts < 40) setTimeout(checkBatch, 80);
          }
        };
        setTimeout(checkBatch, 80);
      } else if (params.get('action') === 'add') {
        let attempts = 0;
        const checkAddBtn = () => {
          const btn = document.getElementById('add-part');
          if (btn && !btn.disabled) {
            btn.click();
          } else if (++attempts < 30) {
            setTimeout(checkAddBtn, 100);
          }
        };
        setTimeout(checkAddBtn, 300);
      }

      // Smooth in-page switching when clicking parts dropdown items
      document.querySelectorAll('a[href*="/parts"]').forEach(a => {
        a.addEventListener('click', (e) => {
          if (!location.pathname.startsWith('/parts') || typeof window.switchView !== 'function') return;
          const href = a.getAttribute('href') || '';
          if (href.includes('view=bulk') || href.includes('action=bulk') || href.includes('#bulk')) {
            e.preventDefault();
            history.pushState(null, '', '/parts/?view=bulk');
            window.switchView('bulk');
          } else if (href.includes('view=batch') || href.includes('#batch')) {
            e.preventDefault();
            history.pushState(null, '', '/parts/?view=batch');
            window.switchView('batch');
          } else if (href === '/parts/' || href === '/parts') {
            e.preventDefault();
            history.pushState(null, '', '/parts/');
            window.switchView('catalog');
          }
        });
      });
    }
  }

  function updateBadge() {
    const badge = document.getElementById('em-user-badge');
    const navUsers = document.getElementById('em-nav-users');
    const drawerNavUsers = document.getElementById('em-drawer-nav-users');
    const drawerUserCard = document.getElementById('em-drawer-user-card');
    const drawerFooter = document.getElementById('em-drawer-footer');

    const canManageUsers = currentUser && (currentUser.role === 'admin' || currentUser.permissions?.users === 'admin');
    if (navUsers) navUsers.style.display = canManageUsers ? 'inline-flex' : 'none';
    if (drawerNavUsers) drawerNavUsers.style.display = canManageUsers ? 'flex' : 'none';

    try {
      window.dispatchEvent(new CustomEvent('em-auth-changed', { detail: currentUser }));
    } catch (_) {}

    if (!currentUser) {
      if (badge) {
        badge.innerHTML = '<button id="em-open-login" style="background:linear-gradient(135deg, #0284c7, #0369a1);color:#fff;border:1px solid rgba(56,189,248,0.4);border-radius:6px;padding:6px 14px;font-size:13px;font-weight:600;cursor:pointer;transition:all 0.2s;box-shadow:0 2px 8px rgba(2,132,199,0.3)">เข้าสู่ระบบ</button>';
        const btn = document.getElementById('em-open-login');
        if (btn) btn.onclick = () => promptLogin();
      }
      if (drawerUserCard) {
        drawerUserCard.innerHTML = '<div style="font-size:13px;color:#94a3b8;margin-bottom:8px">ยังไม่ได้เข้าสู่ระบบ</div><button id="em-drawer-open-login" style="width:100%;background:linear-gradient(135deg, #0284c7, #0369a1);color:#fff;border:1px solid rgba(56,189,248,0.4);border-radius:6px;padding:8px;font-size:13px;font-weight:600;cursor:pointer">เข้าสู่ระบบ</button>';
        const dBtn = document.getElementById('em-drawer-open-login');
        if (dBtn) dBtn.onclick = () => {
          if (typeof closeNavDrawer === 'function') {
            closeNavDrawer(false);
          } else {
            const overlay = document.getElementById('em-drawer-overlay');
            const drawer = document.getElementById('em-drawer');
            if (drawer) {
              drawer.classList.remove('is-active');
              drawer.inert = true;
              drawer.setAttribute('inert', '');
            }
            if (overlay) overlay.classList.remove('is-active');
            document.body.style.overflow = '';
          }
          promptLogin();
        };
      }
      if (drawerFooter) drawerFooter.innerHTML = '';
      return;
    }

    const roleTh = currentUser.role === 'admin' ? 'ผู้ดูแลระบบ' : currentUser.role === 'editor' ? 'แก้ไขได้' : 'ดูอย่างเดียว';

    if (badge) {
      badge.innerHTML = `
        <span style="color:#e2e8f0;display:inline-flex;align-items:center;gap:5px;font-size:11.5px">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
          <strong style="font-weight:600">${currentUser.displayName || currentUser.username}</strong>
          <span style="font-size:10.5px;color:#94a3b8">(${roleTh})</span>
        </span>
        <button id="em-btn-logout" style="background:transparent;color:#94a3b8;border:1px solid #475569;border-radius:5px;padding:2px 7px;font-size:11px;cursor:pointer;transition:all 0.2s" onmouseover="this.style.color='#fff';this.style.borderColor='#cbd5e1'" onmouseout="this.style.color='#94a3b8';this.style.borderColor='#475569'">ออกจากระบบ</button>
      `;
      const logoutBtn = document.getElementById('em-btn-logout');
      if (logoutBtn) {
        logoutBtn.onclick = async () => {
          try {
            await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } });
          } catch (_) {}
          location.reload();
        };
      }
    }

    if (drawerUserCard) {
      drawerUserCard.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px">
          <div style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg, #1d4ed8, #0ea5e9);border:2px solid rgba(56,189,248,0.6);box-shadow:0 0 10px rgba(14,165,233,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:16px">
            ${(currentUser.displayName || currentUser.username).charAt(0).toUpperCase()}
          </div>
          <div>
            <div style="font-weight:600;font-size:14px;color:#fff">${currentUser.displayName || currentUser.username}</div>
            <div style="font-size:12px;color:#94a3b8">${roleTh}</div>
          </div>
        </div>
      `;
    }

    if (drawerFooter) {
      drawerFooter.innerHTML = `
        <button id="em-drawer-btn-logout" style="width:100%;background:rgba(239, 68, 68, 0.15);color:#fca5a5;border:1px solid rgba(239, 68, 68, 0.3);border-radius:6px;padding:9px;font-size:13px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;transition:all 0.2s">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
          ออกจากระบบ
        </button>
      `;
      const dLogoutBtn = document.getElementById('em-drawer-btn-logout');
      if (dLogoutBtn) {
        dLogoutBtn.onclick = async () => {
          try {
            await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } });
          } catch (_) {}
          location.reload();
        };
      }
    }
  }


  if (typeof window !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
      initNavUI();
      fetch('/api/v1/auth/me', { credentials: 'same-origin' })
        .then(r => r.json())
        .then(async res => {
          if (res.ok && res.data) {
            currentUser = res.data;
            window.currentUser = currentUser;
            window.EM_CURRENT_USER = currentUser;
            updateBadge();
            if (res.data.mustChangePassword) {
              await promptForceChangePassword();
            }
          } else {
            updateBadge();
          }
        })
        .catch(() => updateBadge());
    });
  }

  const safeUUID = () => {
    if (typeof window !== 'undefined' && window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'req-' + Date.now() + '-' + Math.random().toString(36).slice(2, 11) + '-' + Math.random().toString(36).slice(2, 9);
  };

  const executeRPC = async (targetScope, method, ...args) => {
    const activeScope = targetScope || scope;
    const signature = JSON.stringify([activeScope, method, args]);
    const payload = [...args].reverse().find(a => a && typeof a === 'object' && !Array.isArray(a));
    const requestId = payload?.requestId || payload?.operationId || inFlight.get(signature) || safeUUID();
    inFlight.set(signature, requestId);

    const doRequest = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60000);
      try {
        const response = await fetch(`/api/v1/${activeScope}/rpc`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestId },
          body: JSON.stringify({ method, args }),
          signal: controller.signal
        });

        if (response.status === 401) {
          // Wait for user to log in via modal dialog
          await promptLogin();
          // Retry the request after successful login
          return await doRequest();
        }

        if (response.redirected) {
          if (typeof window !== 'undefined' && window.location.protocol === 'http:') {
            throw Object.assign(new Error('คำขอถูก Redirect เนื่องจากเปิดด้วย HTTP กรุณาเข้าใช้งานผ่าน https://'), { code: 'REDIRECT_HTTP' });
          }
          throw Object.assign(new Error('การเชื่อมต่อถูก Redirect (เช่น เซสชัน Cloudflare Access หมดอายุ) กรุณารีเฟรชหน้าเว็บ'), { code: 'REDIRECT' });
        }

        const contentType = response.headers.get('Content-Type') || '';
        if (!contentType.includes('application/json')) {
          if (response.status === 404) {
            throw Object.assign(new Error(`ไม่พบเซิร์ฟเวอร์หรือ API (/api/v1/${activeScope}/rpc) HTTP 404 - หากทดสอบ Local กรุณาตรวจสอบว่าเปิด npm run dev หรือยัง`), { code: 'NOT_FOUND' });
          }
          if (response.status >= 500) {
            throw Object.assign(new Error(`เซิร์ฟเวอร์ขัดข้อง (HTTP ${response.status}) กรุณาตรวจสอบสถานะ Cloudflare Worker หรือฐานข้อมูล D1`), { code: 'SERVER_ERROR' });
          }
          throw Object.assign(new Error(`เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง (HTTP ${response.status}) กรุณารีเฟรชหน้าเว็บและลองใหม่อีกครั้ง`), { code: 'INVALID_RESPONSE' });
        }

        const result = await response.json();
        if (!result.ok) {
          if (result.error?.code === 'AUTH') {
            await promptLogin();
            return await doRequest();
          }
          throw Object.assign(new Error(result.error?.message || 'เชื่อมต่อไม่สำเร็จ'), result.error);
        }

        return result.data;
      } catch (error) {
        if (error.name === 'AbortError') {
          throw Object.assign(new Error('ยังยืนยันผลไม่ได้ กรุณาตรวจข้อมูลล่าสุดหรือลองคำขอเดิมอีกครั้ง'), { code: 'TIMEOUT' });
        }
        if (!error.code) {
          const detail = error.message ? (' (' + error.message + ')') : '';
          error.message = 'เชื่อมต่อไม่สำเร็จ ข้อมูลที่กรอกยังอยู่ กรุณาลองใหม่' + detail;
          error.code = 'NETWORK';
        }
        throw error;
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      return await doRequest();
    } finally {
      inFlight.delete(signature);
    }
  };

  window.EM_RPC = async (method, ...args) => {
    return executeRPC(scope, method, ...args);
  };

  window.EM_RPC_SCOPE = async (targetScope, method, ...args) => {
    return executeRPC(targetScope, method, ...args);
  };

  window.isAdmin = () => Boolean(currentUser && (currentUser.role === 'admin' || currentUser.permissions?.bom === 'admin'));
  window.promptLogin = promptLogin;
  window.callRPC = async (method, ...args) => {
    return window.EM_RPC(method, ...args);
  };

  // =========================================================================
  // GLOBAL AUTO-COMBOBOX ENHANCER (Converts all <select> to Searchable Combobox)
  // =========================================================================
  function initGlobalComboboxes() {
    if (typeof document === 'undefined' || document.getElementById('em-combobox-style')) return;

    const style = document.createElement('style');
    style.id = 'em-combobox-style';
    style.textContent = `
      .em-cb-native-hidden {
        position: absolute !important;
        width: 1px !important;
        height: 1px !important;
        padding: 0 !important;
        margin: -1px !important;
        overflow: hidden !important;
        clip: rect(0, 0, 0, 0) !important;
        white-space: nowrap !important;
        border: 0 !important;
        pointer-events: none !important;
        opacity: 0 !important;
      }
      .em-cb-wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
        width: 100%;
        min-width: 0;
        font-family: inherit;
      }
      .em-cb-trigger {
        width: 100%;
        min-height: 36px;
        padding: 6px 30px 6px 10px;
        background: #ffffff;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        color: #0f172a;
        font-family: inherit;
        font-size: 13.5px;
        line-height: 1.35;
        text-align: left;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        transition: border-color 0.15s, box-shadow 0.15s;
        box-sizing: border-box;
      }
      .em-cb-trigger:hover:not(:disabled) {
        border-color: #94a3b8;
      }
      .em-cb-trigger:focus,
      .em-cb-wrap.is-open .em-cb-trigger {
        outline: none;
        border-color: #0284c7;
        box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.14);
      }
      .em-cb-trigger:disabled {
        background: #f1f5f9;
        color: #94a3b8;
        cursor: not-allowed;
        opacity: 0.7;
      }
      .em-cb-label {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .em-cb-arrow {
        position: absolute;
        right: 9px;
        top: 50%;
        transform: translateY(-50%);
        pointer-events: none;
        color: #64748b;
        transition: transform 0.15s;
      }
      .em-cb-wrap.is-open .em-cb-arrow {
        transform: translateY(-50%) rotate(180deg);
        color: #0284c7;
      }
      .em-cb-dropdown {
        position: fixed;
        z-index: var(--z-floating-control, 1700);
        background: #ffffff;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        box-shadow: 0 12px 32px rgba(15, 23, 42, 0.2), 0 2px 6px rgba(15, 23, 42, 0.08);
        display: none;
        flex-direction: column;
        overflow: hidden;
        min-width: 180px;
        max-width: min(460px, calc(100vw - 16px));
        font-family: inherit;
      }
      .em-cb-dropdown.is-open {
        display: flex;
      }
      .em-cb-search-box {
        padding: 8px;
        border-bottom: 1px solid #e2e8f0;
        background: #f8fafc;
        flex-shrink: 0;
      }
      .em-cb-search-input {
        width: 100% !important;
        min-height: 32px !important;
        height: 32px !important;
        padding: 4px 10px !important;
        border: 1px solid #cbd5e1 !important;
        border-radius: 6px !important;
        font-size: 13px !important;
        font-family: inherit !important;
        background: #ffffff !important;
        color: #0f172a !important;
        box-sizing: border-box !important;
      }
      .em-cb-search-input:focus {
        outline: none !important;
        border-color: #0284c7 !important;
        box-shadow: 0 0 0 2px rgba(2, 132, 199, 0.15) !important;
      }
      .em-cb-list {
        overflow-y: auto;
        max-height: 260px;
        padding: 4px;
      }
      .em-cb-group-label {
        padding: 6px 10px 3px;
        font-size: 11px;
        font-weight: 700;
        color: #64748b;
        text-transform: uppercase;
        letter-spacing: 0.03em;
      }
      .em-cb-option {
        padding: 7px 10px;
        font-size: 13px;
        color: #1e293b;
        border-radius: 5px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        word-break: break-word;
      }
      .em-cb-option:hover,
      .em-cb-option.is-highlighted {
        background: #e0f2fe;
        color: #0369a1;
      }
      .em-cb-option.is-selected {
        background: #eff6ff;
        color: #0284c7;
        font-weight: 600;
      }
      .em-cb-option.is-disabled {
        opacity: 0.45;
        cursor: not-allowed;
        pointer-events: none;
      }
      .em-cb-empty {
        padding: 14px 10px;
        text-align: center;
        font-size: 12.5px;
        color: #94a3b8;
      }
    `;
    document.head.appendChild(style);

    const dropdown = document.createElement('div');
    dropdown.className = 'em-cb-dropdown';
    dropdown.innerHTML = `
      <div class="em-cb-search-box">
        <input type="text" class="em-cb-search-input" placeholder="พิมพ์เพื่อค้นหา..." autocomplete="off">
      </div>
      <div class="em-cb-list" role="listbox"></div>
    `;
    document.body.appendChild(dropdown);

    const searchInput = dropdown.querySelector('.em-cb-search-input');
    const listEl = dropdown.querySelector('.em-cb-list');
    let activeSelect = null;
    let activeWrap = null;
    let highlightedIdx = -1;

    // Hook HTMLSelectElement.prototype.value so programmatic changes update Combobox UI
    const nativeDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    if (nativeDesc && nativeDesc.set && !HTMLSelectElement.prototype._emCbHooked) {
      HTMLSelectElement.prototype._emCbHooked = true;
      Object.defineProperty(HTMLSelectElement.prototype, 'value', {
        configurable: true,
        enumerable: true,
        get() {
          return nativeDesc.get.call(this);
        },
        set(val) {
          nativeDesc.set.call(this, val);
          if (this._emCbSync) this._emCbSync();
        }
      });
    }

    function positionDropdown() {
      if (!activeWrap || !dropdown.classList.contains('is-open')) return;
      const rect = activeWrap.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const dropHeight = Math.min(320, dropdown.scrollHeight || 280);
      dropdown.style.width = Math.max(rect.width, 190) + 'px';
      dropdown.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 190) - 8)) + 'px';
      if (spaceBelow < dropHeight && rect.top > spaceBelow) {
        dropdown.style.top = 'auto';
        dropdown.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
      } else {
        dropdown.style.bottom = 'auto';
        dropdown.style.top = (rect.bottom + 4) + 'px';
      }
    }

    function closeDropdown() {
      if (activeWrap) activeWrap.classList.remove('is-open');
      dropdown.classList.remove('is-open');
      activeSelect = null;
      activeWrap = null;
      highlightedIdx = -1;
    }

    function renderOptions(filterText = '') {
      if (!activeSelect) return;
      const q = filterText.trim().toLowerCase();
      listEl.innerHTML = '';
      highlightedIdx = -1;
      const currentVal = activeSelect.value;
      let count = 0;

      const appendOpt = (opt) => {
        const text = (opt.textContent || opt.label || '').trim();
        if (q && !text.toLowerCase().includes(q) && !String(opt.value).toLowerCase().includes(q)) return;
        const item = document.createElement('div');
        item.className = 'em-cb-option' + (opt.value === currentVal ? ' is-selected' : '') + (opt.disabled ? ' is-disabled' : '');
        item.textContent = text || opt.value || '-';
        item.dataset.value = opt.value;
        item.setAttribute('role', 'option');
        if (!opt.disabled) {
          item.addEventListener('mousedown', (e) => {
            e.preventDefault();
            selectOption(opt.value);
          });
        }
        listEl.appendChild(item);
        count++;
      };

      Array.from(activeSelect.children).forEach(child => {
        if (child.tagName === 'OPTGROUP') {
          const matchingOpts = Array.from(child.children).filter(o => {
            if (o.tagName !== 'OPTION') return false;
            const t = (o.textContent || o.label || '').trim();
            return !q || t.toLowerCase().includes(q) || String(o.value).toLowerCase().includes(q);
          });
          if (matchingOpts.length > 0) {
            const grp = document.createElement('div');
            grp.className = 'em-cb-group-label';
            grp.textContent = child.label || '';
            listEl.appendChild(grp);
            matchingOpts.forEach(appendOpt);
          }
        } else if (child.tagName === 'OPTION') {
          appendOpt(child);
        }
      });

      if (count === 0) {
        listEl.innerHTML = '<div class="em-cb-empty">ไม่พบรายการที่ค้นหา</div>';
      }
      positionDropdown();
    }

    function selectOption(val) {
      if (!activeSelect) return;
      const sel = activeSelect;
      const changed = sel.value !== val;
      nativeDesc.set.call(sel, val);
      if (sel._emCbSync) sel._emCbSync();
      closeDropdown();
      if (changed) {
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        sel.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }

    function openDropdown(sel, wrap) {
      if (sel.disabled) return;
      if (activeSelect === sel && dropdown.classList.contains('is-open')) {
        closeDropdown();
        return;
      }
      if (activeWrap) activeWrap.classList.remove('is-open');
      const targetParent = sel.closest('dialog[open]') || document.body;
      if (dropdown.parentNode !== targetParent) {
        targetParent.appendChild(dropdown);
      }
      activeSelect = sel;
      activeWrap = wrap;
      wrap.classList.add('is-open');
      searchInput.value = '';
      renderOptions('');
      dropdown.classList.add('is-open');
      positionDropdown();
      setTimeout(() => searchInput.focus(), 10);
    }

    searchInput.addEventListener('input', () => renderOptions(searchInput.value));
    searchInput.addEventListener('keydown', (e) => {
      const opts = Array.from(listEl.querySelectorAll('.em-cb-option:not(.is-disabled)'));
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        highlightedIdx = Math.min(opts.length - 1, highlightedIdx + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        highlightedIdx = Math.max(0, highlightedIdx - 1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (highlightedIdx >= 0 && opts[highlightedIdx]) {
          selectOption(opts[highlightedIdx].dataset.value);
        } else if (opts.length === 1) {
          selectOption(opts[0].dataset.value);
        }
        return;
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeDropdown();
        return;
      } else {
        return;
      }
      opts.forEach((o, i) => o.classList.toggle('is-highlighted', i === highlightedIdx));
      if (opts[highlightedIdx]) opts[highlightedIdx].scrollIntoView({ block: 'nearest' });
    });

    document.addEventListener('mousedown', (e) => {
      if (!dropdown.classList.contains('is-open')) return;
      if (dropdown.contains(e.target) || (activeWrap && activeWrap.contains(e.target))) return;
      closeDropdown();
    });
    window.addEventListener('resize', positionDropdown);
    window.addEventListener('scroll', positionDropdown, true);

    function enhanceSelect(sel) {
      if (!sel || sel._emCbEnhanced || sel.multiple || sel.hasAttribute('data-no-combobox')) return;
      if (sel.closest('.em-main-nav')) return;
      sel._emCbEnhanced = true;

      const wrap = document.createElement('div');
      wrap.className = 'em-cb-wrap';

      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'em-cb-trigger';
      trigger.innerHTML = `<span class="em-cb-label"></span><svg class="em-cb-arrow" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"></polyline></svg>`;

      const labelEl = trigger.querySelector('.em-cb-label');

      const sync = () => {
        const selectedOpt = sel.options[sel.selectedIndex];
        labelEl.textContent = selectedOpt ? (selectedOpt.textContent || selectedOpt.label || selectedOpt.value) : (sel.value || '-- เลือก --');
        trigger.disabled = sel.disabled;
        const isHidden = sel.hidden || sel.style.display === 'none';
        wrap.style.display = isHidden ? 'none' : 'inline-flex';
      };

      sel._emCbSync = sync;
      sel.classList.add('em-cb-native-hidden');
      sel.parentNode.insertBefore(wrap, sel.nextSibling);
      wrap.appendChild(trigger);
      sync();

      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        openDropdown(sel, wrap);
      });
      sel.addEventListener('change', sync);

      const selObs = new MutationObserver(sync);
      selObs.observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'style'] });
    }

    document.querySelectorAll('select').forEach(enhanceSelect);

    const bodyObs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.tagName === 'SELECT') enhanceSelect(node);
          else if (node.querySelectorAll) node.querySelectorAll('select').forEach(enhanceSelect);
        }
      }
    });
    bodyObs.observe(document.body, { childList: true, subtree: true });
  }

  if (typeof window !== 'undefined') {
    const startEnhancers = () => {
      initGlobalComboboxes();
      initGlobalTableActionMenus();
      disableSearchAutofill();
      initIdleAutoLogout();
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', startEnhancers);
    } else {
      startEnhancers();
    }
  }

  // =========================================================================
  // GLOBAL TABLE ACTION MENU ENHANCER (Groups row action buttons into Dropdown)
  // =========================================================================
  function initGlobalTableActionMenus() {
    if (typeof document === 'undefined' || document.getElementById('em-action-menu-style')) return;

    const style = document.createElement('style');
    style.id = 'em-action-menu-style';
    style.textContent = `
      .em-act-col {
        width: 52px !important;
        min-width: 52px !important;
        max-width: 60px !important;
        text-align: center !important;
        padding-left: 6px !important;
        padding-right: 6px !important;
        white-space: nowrap !important;
      }
      .em-act-trigger {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 30px;
        height: 30px;
        padding: 0;
        background: #ffffff;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        color: #334155;
        font-family: inherit;
        font-size: 16px;
        font-weight: 700;
        line-height: 1;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .em-act-trigger:hover {
        background: #f1f5f9;
        border-color: #94a3b8;
        color: #0f172a;
      }
      .em-act-trigger.is-open {
        background: #e0f2fe;
        border-color: #0284c7;
        color: #0369a1;
      }
      .em-act-menu {
        position: fixed;
        z-index: var(--z-floating-control, 1700);
        min-width: 168px;
        max-width: 240px;
        background: #ffffff;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        box-shadow: 0 12px 32px rgba(15, 23, 42, 0.2), 0 2px 6px rgba(15, 23, 42, 0.08);
        padding: 4px;
        display: none;
        flex-direction: column;
        gap: 2px;
        font-family: inherit;
      }
      .em-act-menu.is-open {
        display: flex;
      }
      .em-act-item {
        width: 100%;
        padding: 7px 10px;
        border: none;
        background: transparent;
        border-radius: 5px;
        color: #1e293b;
        font-family: inherit;
        font-size: 13px;
        font-weight: 500;
        text-align: left;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 8px;
        transition: background 0.12s ease;
      }
      .em-act-item:hover:not(:disabled) {
        background: #f1f5f9;
        color: #0f172a;
      }
      .em-act-item.is-danger {
        color: #dc2626;
      }
      .em-act-item.is-danger:hover:not(:disabled) {
        background: #fef2f2;
        color: #b91c1c;
      }
      .em-act-item:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
    `;
    document.head.appendChild(style);

    const menu = document.createElement('div');
    menu.className = 'em-act-menu';
    menu.setAttribute('role', 'menu');
    document.body.appendChild(menu);

    let activeTrigger = null;

    function closeMenu() {
      if (activeTrigger) activeTrigger.classList.remove('is-open');
      menu.classList.remove('is-open');
      activeTrigger = null;
    }

    function positionMenu(trigger) {
      const rect = trigger.getBoundingClientRect();
      const menuW = Math.max(168, menu.offsetWidth || 168);
      const menuH = menu.offsetHeight || 140;
      let left = rect.right - menuW;
      if (left < 8) left = rect.left;
      if (left + menuW > window.innerWidth - 8) left = window.innerWidth - menuW - 8;
      menu.style.left = Math.max(8, left) + 'px';

      if (window.innerHeight - rect.bottom < menuH + 8 && rect.top > menuH + 8) {
        menu.style.top = 'auto';
        menu.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
      } else {
        menu.style.bottom = 'auto';
        menu.style.top = (rect.bottom + 4) + 'px';
      }
    }

    function getButtonLabel(btn) {
      const text = (btn.textContent || '').replace(/\s+/g, ' ').trim();
      const title = (btn.getAttribute('title') || btn.getAttribute('aria-label') || '').trim();
      if (text && !/^[\u{1F300}-\u{1FAFF}\u2600-\u27BF✏️🔍🗑️🔑🚫✅⚡]+$/u.test(text) && text.length > 2) {
        return text;
      }
      if (title) {
        const iconMatch = text.match(/^([\u{1F300}-\u{1FAFF}\u2600-\u27BF✏️🔍🗑️🔑🚫✅⚡]+)/u);
        return iconMatch ? `${iconMatch[1]} ${title}` : title;
      }
      return text || 'ดำเนินการ';
    }

    function enhanceRowActions(td) {
      if (!td || td._emActEnhanced) return;
      const tr = td.closest('tr');
      if (!tr || tr.classList.contains('row-inline-editing')) return;
      if (td.closest('thead, tfoot, .em-main-nav')) return;

      const btns = Array.from(td.querySelectorAll('button, a.btn, a.action-btn')).filter(b => {
        if (b.classList.contains('em-act-trigger')) return false;
        if (b.style.display === 'none' || b.hidden) return false;
        return true;
      });
      if (btns.length < 2) return;

      td._emActEnhanced = true;
      td.classList.add('em-act-col');
      const table = td.closest('table');
      if (table) {
        const th = table.querySelector(`thead tr th:nth-child(${td.cellIndex + 1})`);
        if (th) th.classList.add('em-act-col');
      }
      const group = btns[0].parentElement;
      if (group && group !== td) {
        group.style.display = 'none';
      } else {
        btns.forEach(b => { b.style.display = 'none'; });
      }

      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'em-act-trigger';
      trigger.title = 'เมนูจัดการ';
      trigger.setAttribute('aria-label', 'เมนูจัดการ');
      trigger.textContent = '⋮';
      td.appendChild(trigger);

      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (activeTrigger === trigger && menu.classList.contains('is-open')) {
          closeMenu();
          return;
        }
        closeMenu();

        const targetParent = td.closest('dialog[open]') || document.body;
        if (menu.parentNode !== targetParent) targetParent.appendChild(menu);

        menu.innerHTML = '';
        btns.forEach(origBtn => {
          if (origBtn.hidden) return;
          const item = document.createElement('button');
          item.type = 'button';
          const isDanger = origBtn.classList.contains('delete') ||
            origBtn.classList.contains('btn-delete') ||
            origBtn.classList.contains('btn-danger') ||
            origBtn.classList.contains('btn-danger-ghost') ||
            origBtn.classList.contains('action-btn-danger') ||
            origBtn.dataset.action === 'delete';
          item.className = 'em-act-item' + (isDanger ? ' is-danger' : '');
          item.textContent = getButtonLabel(origBtn);
          item.disabled = Boolean(origBtn.disabled);
          item.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            closeMenu();
            origBtn.click();
          });
          menu.appendChild(item);
        });

        activeTrigger = trigger;
        trigger.classList.add('is-open');
        menu.classList.add('is-open');
        positionMenu(trigger);
      });
    }

    function scanTables(root = document) {
      root.querySelectorAll('table tbody tr td:last-child').forEach(enhanceRowActions);
    }

    document.addEventListener('click', (e) => {
      if (!menu.classList.contains('is-open')) return;
      if (menu.contains(e.target) || (activeTrigger && activeTrigger.contains(e.target))) return;
      closeMenu();
    });
    window.addEventListener('resize', closeMenu);
    window.addEventListener('scroll', closeMenu, true);

    scanTables();

    const obs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.tagName === 'TR') {
            const lastTd = node.querySelector('td:last-child');
            if (lastTd) enhanceRowActions(lastTd);
          } else if (node.querySelectorAll) {
            scanTables(node);
          }
        }
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  function disableSearchAutofill() {
    if (typeof document === 'undefined') return;
    const apply = (inp) => {
      if (!inp || inp._emNoAutofill) return;
      inp._emNoAutofill = true;
      inp.setAttribute('autocomplete', 'off');
      inp.setAttribute('data-lpignore', 'true');
      inp.setAttribute('data-form-type', 'other');
      if (!inp.readOnly && !inp.value) {
        inp.setAttribute('readonly', 'readonly');
        const unlock = () => inp.removeAttribute('readonly');
        inp.addEventListener('focus', unlock, { once: true });
        inp.addEventListener('pointerdown', unlock, { once: true });
      }
    };
    const sel = 'input[type="search"], input[id*="search"], input[id*="query"], input[placeholder*="ค้นหา"], .em-cb-search-input';
    document.querySelectorAll(sel).forEach(apply);
  }

  function initIdleAutoLogout() {
    if (typeof window === 'undefined' || location.pathname.includes('/tv.html')) return;
    const IDLE_LIMIT_MS = 5 * 24 * 60 * 60 * 1000; // 5 days
    const STORAGE_KEY = 'em_last_activity_at';
    let lastWrite = 0;
    let loggingOut = false;

    const performAutoLogout = async () => {
      if (loggingOut) return;
      loggingOut = true;
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
      try {
        await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } });
      } catch (_) {}
      location.reload();
    };

    const checkIdle = () => {
      if (!currentUser && !window.EM_CURRENT_USER) return;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const last = raw ? Number(raw) : 0;
        if (last && (Date.now() - last > IDLE_LIMIT_MS)) {
          performAutoLogout();
        }
      } catch (_) {}
    };

    const recordActivity = () => {
      const now = Date.now();
      if (now - lastWrite < 30000) return;
      lastWrite = now;
      try { localStorage.setItem(STORAGE_KEY, String(now)); } catch (_) {}
    };

    window.addEventListener('em-auth-changed', (e) => {
      if (e.detail) {
        checkIdle();
        if (!loggingOut) {
          try {
            if (!localStorage.getItem(STORAGE_KEY)) localStorage.setItem(STORAGE_KEY, String(Date.now()));
          } catch (_) {}
        }
      }
    });

    ['pointerdown', 'keydown', 'mousemove', 'scroll', 'touchstart'].forEach(evt => {
      window.addEventListener(evt, recordActivity, { passive: true });
    });

    setInterval(checkIdle, 60 * 1000);
    checkIdle();
  }
})();
