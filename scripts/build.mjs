import { readFile, writeFile, mkdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url), workspace = new URL('../../', import.meta.url);
const read = url => readFile(url, 'utf8');

await mkdir(new URL('src/generated/', root), { recursive: true });

// 1. Core modules for server/tests
for (const [source, name, exportName] of [
  ['Spare part/gas/Core.js', 'machine', 'MachineCore'],
  ['Part List/gas/Core.js', 'part', 'PartCore'],
  ['Equipment BOM/gas/Core.js', 'bom', 'BomCore']
]) {
  try {
    const domain = await read(new URL(source, workspace));
    const cleanDomain = domain.replace(/if\s*\(\s*typeof\s+module\s*!==\s*['"]undefined['"]\s*\)\s*module\.exports\s*=[^;]+;?/g, '');
    await writeFile(new URL(`src/generated/${name}-core.js`, root), cleanDomain + `\nexport {${exportName}};\n`);
  } catch (err) {
    console.log(`Skipping rebuild of generated/${name}-core.js (source not found in workspace)`);
  }
}

// 2. BomService module for server
try {
  const bomServiceSrc = await read(new URL('Equipment BOM/gas/Service.js', workspace));
  const cleanService = bomServiceSrc
    .replace(/require\(['"](\.\/Core\.js|\.\.\/gas\/Core\.js)['"]\)/g, 'BomCore')
    .replace(/if\s*\(\s*typeof\s+module\s*!==\s*['"]undefined['"]\s*\)\s*module\.exports\s*=[^;]+;?/g, '');
  await writeFile(
    new URL('src/generated/bom-service.js', root),
    `import {BomCore} from './bom-core.js';\n` + cleanService + `\nexport {BomService};\n`
  );
} catch (err) {
  console.log('Skipping rebuild of generated/bom-service.js (source not found in workspace)');
}

// 3. Web Bundles: /machines/, /parts/, /bom/, /users/, /announcements/
const transportJs = await read(new URL('web/transport.js', root));

for (const [sourceFile, scope] of [
  ['Spare part/Index.html', 'machines'],
  ['Part List/Index.html', 'parts'],
  ['Equipment BOM/Index.html', 'bom'],
  ['', 'users'],
  ['', 'announcements'],
  ['', 'en'],
  ['', 'pm'],
  ['', 'pm-expenses'],
  ['', 'pr-tracker'],
  ['', 'pm-aircooling'],
  ['', 'electrical-diagram'],
  ['', 'department-pay']
]) {
  let output = '';
  if (scope === 'users') {
    const html = await read(new URL('src/users/index.html', root));
    const css = await read(new URL('src/users/styles.css', root));
    const appJs = await read(new URL('src/users/app.js', root));
    const js = transportJs + '\n' + appJs;
    output = html
      .replace('<!-- APP_STYLE -->', () => '<style>\n' + css + '\n</style>')
      .replace('<!-- APP_SCRIPT -->', () => '<script>\n' + js + '\n</script>');
  } else if (scope === 'announcements') {
    const html = await read(new URL('src/announcements/index.html', root));
    const css = await read(new URL('src/announcements/styles.css', root));
    const appJs = await read(new URL('src/announcements/app.js', root));
    const js = transportJs + '\n' + appJs;
    output = html
      .replace('<!-- APP_STYLE -->', () => '<style>\n' + css + '\n</style>')
      .replace('<!-- APP_SCRIPT -->', () => '<script>\n' + js + '\n</script>');
  } else if (scope === 'en') {
    const html = await read(new URL('src/en/index.html', root));
    const css = await read(new URL('src/en/styles.css', root));
    const appJs = await read(new URL('src/en/app.js', root));
    const js = transportJs + '\n' + appJs;
    output = html
      .replace('<!-- APP_STYLE -->', () => '<style>\n' + css + '\n</style>')
      .replace('<!-- APP_SCRIPT -->', () => '<script>\n' + js + '\n</script>');
  } else if (scope === 'pm') {
    const html = await read(new URL('src/pm/index.html', root));
    const css = await read(new URL('src/pm/styles.css', root));
    const appJs = await read(new URL('src/pm/app.js', root));
    const js = transportJs + '\n' + appJs;
    output = html
      .replace('<!-- APP_STYLE -->', () => '<style>\n' + css + '\n</style>')
      .replace('<!-- APP_SCRIPT -->', () => '<script>\n' + js + '\n</script>');
  } else if (scope === 'pm-expenses') {
    const html = await read(new URL('src/pm-expenses/index.html', root));
    const css = await read(new URL('src/pm-expenses/styles.css', root));
    const appJs = await read(new URL('src/pm-expenses/app.js', root));
    const js = transportJs + '\n' + appJs;
    output = html
      .replace('<!-- APP_STYLE -->', () => '<style>\n' + css + '\n</style>')
      .replace('<!-- APP_SCRIPT -->', () => '<script>\n' + js + '\n</script>');
  } else if (scope === 'pr-tracker') {
    const html = await read(new URL('src/pr-tracker/index.html', root));
    const css = await read(new URL('src/pr-tracker/styles.css', root));
    const appJs = await read(new URL('src/pr-tracker/app.js', root));
    const js = transportJs + '\n' + appJs;
    output = html
      .replace('<!-- APP_STYLE -->', () => '<style>\n' + css + '\n</style>')
      .replace('<!-- APP_SCRIPT -->', () => '<script>\n' + js + '\n</script>');
  } else if (scope === 'pm-aircooling') {
    const html = await read(new URL('src/pm-aircooling/index.html', root));
    const css = await read(new URL('src/pm-aircooling/styles.css', root));
    const appJs = await read(new URL('src/pm-aircooling/app.js', root));
    const js = transportJs + '\n' + appJs;
    output = html
      .replace('<!-- APP_STYLE -->', () => '<style>\n' + css + '\n</style>')
      .replace('<!-- APP_SCRIPT -->', () => '<script>\n' + js + '\n</script>');
  } else if (scope === 'electrical-diagram') {
    const html = await read(new URL('src/electrical-diagram/index.html', root));
    const css = await read(new URL('src/electrical-diagram/styles.css', root));
    const appJs = await read(new URL('src/electrical-diagram/app.js', root));
    const js = transportJs + '\n' + appJs;
    output = html
      .replace('<!-- APP_STYLE -->', () => '<style>\n' + css + '\n</style>')
      .replace('<!-- APP_SCRIPT -->', () => '<script>\n' + js + '\n</script>');
  } else if (scope === 'department-pay') {
    const html = await read(new URL('src/department-pay/index.html', root));
    const css = await read(new URL('src/department-pay/styles.css', root));
    const appJs = await read(new URL('src/department-pay/app.js', root));
    const js = transportJs + '\n' + appJs;
    output = html
      .replace('<!-- APP_STYLE -->', () => '<style>\n' + css + '\n</style>')
      .replace('<!-- APP_SCRIPT -->', () => '<script>\n' + js + '\n</script>');
  } else {
    let html;
    try {
      html = await read(new URL(sourceFile, workspace));
    } catch {
      html = await read(new URL(`public/${scope}/index.html`, root));
    }

    // Always strip any previously injected navigation bars and transport scripts
    html = html.replace(/<nav\s+aria-label="ระบบซ่อมบำรุงไฟฟ้า"\s+class="em-main-nav">[\s\S]*?<\/style>/gi, '');
    html = html.replace(/<script[^>]*id="em-transport-script"[^>]*>[\s\S]*?<\/script>\s*/gi, '');
    html = html.replace(/<script(?:\s[^>]*)?>[\s\S]*?const inFlight = new Map[\s\S]*?<\/script>\s*/gi, '');

    const scriptInsert = '<script id="em-transport-script">\n' + transportJs + '\n</script>\n';
    if (html.includes('<script')) {
      output = html.replace(/<script(?:\s[^>]*)?>/, scriptInsert + '$&');
    } else {
      output = html + '\n' + scriptInsert;
    }
  }

  // Strip any lingering nav bars from output before injecting
  output = output.replace(/<nav\s+aria-label="ระบบซ่อมบำรุงไฟฟ้า"\s+class="em-main-nav">[\s\S]*?<\/style>/gi, '');

  output = output.replaceAll('__APP_FAVICON__', '/Logo%20small.png')
    .replaceAll('Google Sheets', 'ทะเบียนกลาง')
    .replaceAll('Google Apps Script', 'Electrical Maintenance')
    .replaceAll('บัญชี Google', 'การเชื่อมต่อ');

  const navHtml = `
<nav aria-label="ระบบซ่อมบำรุงไฟฟ้า" class="em-main-nav">
  <div class="em-nav-container">
    <div class="em-nav-left">
      <!-- Hamburger Toggle Button -->
      <button type="button" id="em-hamburger-btn" class="em-hamburger-btn" aria-label="เปิดเมนูนำทาง" aria-expanded="false" aria-controls="em-drawer">
        <svg class="em-icon-menu" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="3" y1="12" x2="21" y2="12"></line>
          <line x1="3" y1="6" x2="21" y2="6"></line>
          <line x1="3" y1="18" x2="21" y2="18"></line>
        </svg>
      </button>

      <!-- Logo แผนกซ่อมไฟฟ้า -->
      <a href="/bom/" class="em-brand-link" title="แผนกซ่อมไฟฟ้า">
        <img class="em-brand-logo" src="/Logo%20small.png" alt="แผนกซ่อมไฟฟ้า">
        <span class="em-brand-text">แผนกซ่อมไฟฟ้า</span>
      </a>
    </div>

    <!-- Desktop Navigation Links -->
    <div class="em-nav-center">
      <!-- 2. อุปกรณ์ประจำเครื่องจักร with Dropdown -->
      <div class="em-dropdown em-dropdown-bom">
        <a href="/bom/" class="em-nav-link em-dropdown-trigger${scope === 'bom' ? ' active' : ''}"${scope === 'bom' ? ' aria-current="page"' : ''}>
          <span>BoM Parts</span>
          <svg class="em-caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"></polyline></svg>
        </a>
        <div class="em-dropdown-menu">
          <div class="em-dropdown-header">เลือกแผนก</div>
          <a class="em-dropdown-item" href="/bom/"><span class="em-dept-badge">ALL</span> ทุกแผนก</a>
          <a class="em-dropdown-item" href="/bom/?dept=CC"><span class="em-dept-badge">CC</span> ฝาจีบ</a>
          <a class="em-dropdown-item" href="/bom/?dept=PP"><span class="em-dept-badge">PP</span> ฝาเกลียว</a>
          <a class="em-dropdown-item" href="/bom/?dept=MX"><span class="em-dept-badge">MX</span> ฝาแม็กซี่</a>
          <a class="em-dropdown-item" href="/bom/?dept=PC"><span class="em-dept-badge">PC</span> ฝาพลาสติก</a>
          <a class="em-dropdown-item" href="/bom/?dept=PR"><span class="em-dept-badge">PR</span> งานพิมพ์</a>
          <a class="em-dropdown-item" href="/bom/?dept=OT"><span class="em-dept-badge">OT</span> อื่นๆ</a>
        </div>
      </div>

      <!-- 3. โครงสร้าง with Dropdown (Master List, Machines, แผนผังระบบไฟฟ้า) -->
      <div class="em-dropdown em-dropdown-structure">
        <a href="/parts/" class="em-nav-link em-dropdown-trigger${scope === 'parts' || scope === 'machines' || scope === 'electrical-diagram' ? ' active' : ''}"${scope === 'parts' || scope === 'machines' || scope === 'electrical-diagram' ? ' aria-current="page"' : ''}>
          <span>โครงสร้าง</span>
          <svg class="em-caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"></polyline></svg>
        </a>
        <div class="em-dropdown-menu">
          <a class="em-dropdown-item${scope === 'parts' ? ' active' : ''}" href="/parts/"><span class="em-item-icon">▤</span> Master List</a>
          <a class="em-dropdown-item${scope === 'machines' ? ' active' : ''}" href="/machines/"><span class="em-item-icon">⚙️</span> Machines</a>
          <a class="em-dropdown-item${scope === 'electrical-diagram' ? ' active' : ''}" href="/electrical-diagram/"><span class="em-item-icon">⚡</span> แผนผังระบบไฟฟ้า</a>
        </div>
      </div>

      <!-- 5. จัดการ Order PM with Dropdown -->
      <div class="em-dropdown em-dropdown-pm">
        <a href="/pm/" class="em-nav-link em-dropdown-trigger${scope === 'pm' || scope === 'pm-aircooling' ? ' active' : ''}"${scope === 'pm' ? ' aria-current="page"' : ''}>
          <span>PM</span>
          <svg class="em-caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"></polyline></svg>
        </a>
        <div class="em-dropdown-menu">
          <a class="em-dropdown-item" href="/pm/?tab=overview"><span class="em-item-icon">📊</span> ภาพรวม</a>
          <a class="em-dropdown-item" href="/pm/?tab=orders"><span class="em-item-icon">📝</span> ORDER PM</a>
          <a class="em-dropdown-item${scope === 'pm-aircooling' ? ' active' : ''}" href="/pm-aircooling/"><span class="em-item-icon">❄️</span> Air Cooling</a>
        </div>
      </div>

      <!-- 6. ค่าใช้จ่าย PM & ค่าใช้จ่ายแผนก with Dropdown -->
      <div class="em-dropdown em-dropdown-pm-expenses">
        <a href="/pm-expenses/" class="em-nav-link em-dropdown-trigger${scope === 'pm-expenses' || scope === 'department-pay' ? ' active' : ''}"${scope === 'pm-expenses' || scope === 'department-pay' ? ' aria-current="page"' : ''}>
          <span>ค่าใช้จ่าย</span>
          <svg class="em-caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"></polyline></svg>
        </a>
        <div class="em-dropdown-menu">
          <a class="em-dropdown-item" href="/pm-expenses/?tab=table"><span class="em-item-icon">📑</span> รายการค่าใช้จ่าย PM</a>
          <a class="em-dropdown-item" href="/pm-expenses/?tab=dashboard"><span class="em-item-icon">📈</span> Dashboard งบประมาณ</a>
          <a class="em-dropdown-item${scope === 'department-pay' ? ' active' : ''}" href="/department-pay/"><span class="em-item-icon">💳</span> ค่าใช้จ่ายแผนก (Dept Pay)</a>
        </div>
      </div>

      <!-- 7. จัดซื้อ & สโตร์ (PR & Store Tracker) -->
      <a class="em-nav-link${scope === 'pr-tracker' ? ' active' : ''}" href="/pr-tracker/"${scope === 'pr-tracker' ? ' aria-current="page"' : ''}>
        <span>จัดซื้อ &amp; สโตร์</span>
      </a>

      <!-- 8. สื่อประชาสัมพันธ์ with Dropdown -->
      <div class="em-dropdown em-dropdown-announcements">
        <a href="/announcements/" class="em-nav-link em-dropdown-trigger${scope === 'announcements' || scope === 'en' ? ' active' : ''}"${scope === 'announcements' || scope === 'en' ? ' aria-current="page"' : ''}>
          <span>สื่อประชาสัมพันธ์</span>
          <svg class="em-caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"></polyline></svg>
        </a>
        <div class="em-dropdown-menu" style="min-width:225px">
          <div class="em-dropdown-header">แผนกซ่อมไฟฟ้า</div>
          <a class="em-dropdown-item${scope === 'announcements' ? ' active' : ''}" href="/announcements/"><span class="em-item-icon">⚙️</span> สื่อประชาสัมพันธ์</a>
          <a class="em-dropdown-item" href="/announcements/tv.html" target="_blank"><span class="em-item-icon">📺</span> เปิดหน้า TV</a>
          <div class="em-dropdown-header" style="margin-top:6px">พลังงาน</div>
          <a class="em-dropdown-item${scope === 'en' ? ' active' : ''}" href="/en/"><span class="em-item-icon">⚡</span> สื่อประชาสัมพันธ์พลังงาน</a>
          <a class="em-dropdown-item" href="/en/tv" target="_blank"><span class="em-item-icon">📺</span> ประชาสัมพันธ์พลังงาน</a>
        </div>
      </div>

    </div>

    <!-- Right: User management and account -->
    <div class="em-nav-right">
      <a id="em-nav-users" class="em-nav-link${scope === 'users' ? ' active' : ''}" style="display:${scope === 'users' ? 'inline-flex' : 'none'}" href="/users/"${scope === 'users' ? ' aria-current="page"' : ''}>จัดการผู้ใช้งาน</a>
      <span id="em-user-badge" class="em-user-badge"></span>
    </div>
  </div>

  <!-- Mobile Drawer Overlay & Sidebar -->
  <div id="em-drawer-overlay" class="em-drawer-overlay" aria-hidden="true"></div>
  <aside id="em-drawer" class="em-drawer" aria-label="เมนูนำทางหลัก">
    <div class="em-drawer-header">
      <div class="em-drawer-brand">
        <img class="em-brand-logo" src="/Logo%20small.png" alt="แผนกซ่อมไฟฟ้า">
        <div class="em-drawer-brand-text">
          <strong>แผนกซ่อมไฟฟ้า</strong>
          <small>ระบบซ่อมบำรุงไฟฟ้า</small>
        </div>
      </div>
      <button type="button" id="em-drawer-close" class="em-drawer-close" aria-label="ปิดเมนู">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
      </button>
    </div>

    <div class="em-drawer-content">
      <!-- User Info Card in Drawer -->
      <div id="em-drawer-user-card" class="em-drawer-user-card"></div>

      <nav class="em-drawer-nav">
        <!-- 2. อุปกรณ์ประจำเครื่องจักร Accordion -->
        <div class="em-drawer-group">
          <button type="button" class="em-drawer-group-btn" aria-expanded="${scope === 'bom' ? 'true' : 'false'}">
            <span class="em-drawer-group-title">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
              BoM Parts
            </span>
            <svg class="em-drawer-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="em-drawer-sublist"${scope === 'bom' ? '' : ' style="display:none;"'}>
            <a class="em-drawer-subitem" href="/bom/"><span class="em-dept-badge">ALL</span> ทุกแผนก</a>
            <a class="em-drawer-subitem" href="/bom/?dept=CC"><span class="em-dept-badge">CC</span> ฝาจีบ</a>
            <a class="em-drawer-subitem" href="/bom/?dept=PP"><span class="em-dept-badge">PP</span> ฝาเกลียว</a>
            <a class="em-drawer-subitem" href="/bom/?dept=MX"><span class="em-dept-badge">MX</span> ฝาแม็กซี่</a>
            <a class="em-drawer-subitem" href="/bom/?dept=PC"><span class="em-dept-badge">PC</span> ฝาพลาสติก</a>
            <a class="em-drawer-subitem" href="/bom/?dept=PR"><span class="em-dept-badge">PR</span> งานพิมพ์</a>
            <a class="em-drawer-subitem" href="/bom/?dept=OT"><span class="em-dept-badge">OT</span> อื่นๆ</a>
          </div>
        </div>

        <!-- 3. โครงสร้าง Accordion (Master List, Machines, แผนผังระบบไฟฟ้า) -->
        <div class="em-drawer-group">
          <button type="button" class="em-drawer-group-btn" aria-expanded="${scope === 'parts' || scope === 'machines' || scope === 'electrical-diagram' ? 'true' : 'false'}">
            <span class="em-drawer-group-title">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
              โครงสร้าง
            </span>
            <svg class="em-drawer-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="em-drawer-sublist"${scope === 'parts' || scope === 'machines' || scope === 'electrical-diagram' ? '' : ' style="display:none;"'}>
            <a class="em-drawer-subitem${scope === 'parts' ? ' active' : ''}" href="/parts/"><span class="em-item-icon">▤</span> Master List</a>
            <a class="em-drawer-subitem${scope === 'machines' ? ' active' : ''}" href="/machines/"><span class="em-item-icon">⚙️</span> Machines</a>
            <a class="em-drawer-subitem${scope === 'electrical-diagram' ? ' active' : ''}" href="/electrical-diagram/"><span class="em-item-icon">⚡</span> แผนผังระบบไฟฟ้า</a>
          </div>
        </div>

        <!-- 5. จัดการ Order PM Accordion -->
        <div class="em-drawer-group">
          <button type="button" class="em-drawer-group-btn" aria-expanded="${scope === 'pm' || scope === 'pm-aircooling' ? 'true' : 'false'}">
            <span class="em-drawer-group-title">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
              PM
            </span>
            <svg class="em-drawer-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="em-drawer-sublist"${scope === 'pm' || scope === 'pm-aircooling' ? '' : ' style="display:none;"'}>
            <a class="em-drawer-subitem" href="/pm/?tab=overview"><span class="em-item-icon">📊</span> ภาพรวม</a>
            <a class="em-drawer-subitem" href="/pm/?tab=orders"><span class="em-item-icon">📝</span> ORDER PM</a>
            <a class="em-drawer-subitem${scope === 'pm-aircooling' ? ' active' : ''}" href="/pm-aircooling/"><span class="em-item-icon">❄️</span> Air Cooling</a>
          </div>
        </div>

        <!-- 6. ค่าใช้จ่าย PM & แผนก Accordion -->
        <div class="em-drawer-group">
          <button type="button" class="em-drawer-group-btn" aria-expanded="${scope === 'pm-expenses' || scope === 'department-pay' ? 'true' : 'false'}">
            <span class="em-drawer-group-title">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
              ค่าใช้จ่าย PM &amp; แผนก
            </span>
            <svg class="em-drawer-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="em-drawer-sublist"${scope === 'pm-expenses' || scope === 'department-pay' ? '' : ' style="display:none;"'}>
            <a class="em-drawer-subitem" href="/pm-expenses/?tab=table"><span class="em-item-icon">📑</span> รายการค่าใช้จ่าย PM</a>
            <a class="em-drawer-subitem" href="/pm-expenses/?tab=dashboard"><span class="em-item-icon">📈</span> Dashboard งบประมาณ</a>
            <a class="em-drawer-subitem${scope === 'department-pay' ? ' active' : ''}" href="/department-pay/"><span class="em-item-icon">💳</span> ค่าใช้จ่ายแผนก (Department Pay)</a>
          </div>
        </div>

        <!-- 7. จัดซื้อ & สโตร์ (PR & Store Tracker) -->
        <a class="em-drawer-link${scope === 'pr-tracker' ? ' active' : ''}" href="/pr-tracker/"${scope === 'pr-tracker' ? ' aria-current="page"' : ''}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
          จัดซื้อ &amp; สโตร์
        </a>

        <!-- 8. สื่อประชาสัมพันธ์ Accordion -->
        <div class="em-drawer-group">
          <button type="button" class="em-drawer-group-btn" aria-expanded="${scope === 'announcements' || scope === 'en' ? 'true' : 'false'}">
            <span class="em-drawer-group-title">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
              สื่อประชาสัมพันธ์
            </span>
            <svg class="em-drawer-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="em-drawer-sublist"${scope === 'announcements' || scope === 'en' ? '' : ' style="display:none;"'}>
            <a class="em-drawer-subitem${scope === 'announcements' ? ' active' : ''}" href="/announcements/"><span class="em-item-icon">⚙️</span> สื่อประชาสัมพันธ์</a>
            <a class="em-drawer-subitem" href="/announcements/tv.html" target="_blank"><span class="em-item-icon">📺</span> เปิดหน้า TV</a>
            <a class="em-drawer-subitem${scope === 'en' ? ' active' : ''}" href="/en/"><span class="em-item-icon">⚡</span> สื่อประชาสัมพันธ์พลังงาน</a>
            <a class="em-drawer-subitem" href="/en/tv" target="_blank"><span class="em-item-icon">📺</span> ประชาสัมพันธ์พลังงาน</a>
          </div>
        </div>

        <!-- 6. จัดการผู้ใช้งาน -->
        <a id="em-drawer-nav-users" class="em-drawer-link${scope === 'users' ? ' active' : ''}" style="display:${scope === 'users' ? 'flex' : 'none'}" href="/users/"${scope === 'users' ? ' aria-current="page"' : ''}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
          จัดการผู้ใช้งาน
        </a>
      </nav>
    </div>

    <!-- Drawer Footer -->
    <div id="em-drawer-footer" class="em-drawer-footer"></div>
  </aside>
</nav>

<style>
/* --- UNIFIED ELECTRICAL MAINTENANCE NAVIGATION BAR --- */
html, body {
  margin: 0;
  padding: 0;
}
.em-main-nav,
.em-main-nav *,
.em-main-nav *::before,
.em-main-nav *::after {
  box-sizing: border-box;
}
.em-main-nav {
  position: sticky;
  top: 0;
  left: 0;
  right: 0;
  width: 100%;
  z-index: 10000;
  background: #0d1e38;
  color: #ffffff;
  font-family: 'Prompt', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  border-bottom: 1px solid rgba(56, 189, 248, 0.18);
  box-shadow: 0 4px 20px rgba(10, 25, 47, 0.35);
}
.em-nav-container {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 0 20px;
  height: 54px;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}
.em-nav-left {
  display: flex;
  align-items: center;
  gap: 14px;
}
.em-hamburger-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
  color: #f1f5f9;
  cursor: pointer;
  transition: all 0.2s ease;
  padding: 0;
}
.em-hamburger-btn:hover {
  background: rgba(14, 165, 233, 0.2);
  border-color: #38bdf8;
  color: #ffffff;
  transform: scale(1.04);
}
.em-brand-link {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: #ffffff;
  padding: 4px 6px;
  border-radius: 6px;
  transition: opacity 0.2s;
}
.em-brand-link:hover { opacity: 0.92; }
.em-brand-logo {
  width: 30px;
  height: 30px;
  object-fit: contain;
  border-radius: 50%;
  background: #ffffff;
  padding: 2px;
  box-shadow: 0 2px 6px rgba(0,0,0,0.3);
}
.em-brand-text {
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: #ffffff;
  white-space: nowrap;
}

/* Nav Links & Dropdowns */
.em-nav-center {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: 6px;
}
.em-nav-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #cbd5e1;
  text-decoration: none;
  font-size: 12px;
  font-weight: 500;
  padding: 5px 8px;
  border-radius: 5px;
  border-bottom: 2px solid transparent;
  transition: all 0.2s ease;
  cursor: pointer;
}
.em-nav-link:hover {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.08);
}
.em-nav-link.active {
  color: #ffffff;
  font-weight: 600;
  background: rgba(14, 165, 233, 0.18);
  border-bottom-color: #38bdf8;
}
.em-caret {
  width: 12px;
  height: 12px;
  transition: transform 0.2s ease;
  opacity: 0.7;
}

/* Dropdown Menu */
.em-dropdown {
  position: relative;
}
.em-dropdown-menu {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  min-width: 180px;
  background: #0f223d;
  border: 1px solid rgba(56, 189, 248, 0.24);
  border-radius: 7px;
  padding: 5px;
  box-shadow: 0 12px 28px rgba(7, 16, 33, 0.55);
  opacity: 0;
  visibility: hidden;
  transform: translateY(4px);
  transition: opacity 0.2s ease, transform 0.2s ease, visibility 0.2s;
  z-index: 10001;
}
.em-dropdown:hover .em-dropdown-menu,
.em-dropdown.is-open .em-dropdown-menu {
  opacity: 1;
  visibility: visible;
  transform: translateY(0);
}
.em-dropdown:hover .em-caret,
.em-dropdown.is-open .em-caret {
  transform: rotate(180deg);
}
.em-dropdown-header {
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #7dd3fc;
  padding: 4px 8px 3px;
  border-bottom: 1px solid rgba(56, 189, 248, 0.14);
  margin-bottom: 3px;
}
.em-dropdown-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  color: #e2e8f0;
  text-decoration: none;
  font-size: 12px;
  border-radius: 5px;
  transition: all 0.15s ease;
}
.em-dropdown-item:hover {
  background: rgba(14, 165, 233, 0.22);
  color: #ffffff;
}
.em-dropdown-item.active {
  background: rgba(14, 165, 233, 0.25);
  color: #7dd3fc;
  font-weight: 600;
}
.em-dept-badge {
  display: inline-block;
  font-family: monospace;
  font-weight: 700;
  font-size: 10px;
  padding: 1px 5px;
  background: rgba(14, 165, 233, 0.18);
  color: #38bdf8;
  border: 1px solid rgba(56, 189, 248, 0.38);
  border-radius: 4px;
}
.em-item-icon {
  font-size: 13px;
  width: 16px;
  text-align: center;
  color: #38bdf8;
}

/* Right User Info Badge */
.em-nav-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}
.em-user-badge {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  color: #cbd5e1;
}

/* Mobile Drawer Elements */
.em-drawer-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.65);
  backdrop-filter: blur(4px);
  z-index: 10002;
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.28s ease, visibility 0.28s ease;
}
.em-drawer-overlay.is-active {
  opacity: 1;
  visibility: visible;
}
.em-drawer {
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  width: min(320px, 86vw);
  background: #0a1728;
  color: #ffffff;
  z-index: 10003;
  transform: translateX(-100%);
  transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1);
  display: flex;
  flex-direction: column;
  box-shadow: 4px 0 24px rgba(0, 0, 0, 0.4);
}
.em-drawer.is-active {
  transform: translateX(0);
}
.em-drawer-header {
  padding: 16px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.em-drawer-brand {
  display: flex;
  align-items: center;
  gap: 12px;
}
.em-drawer-brand-text strong {
  display: block;
  font-size: 14.5px;
  color: #ffffff;
}
.em-drawer-brand-text small {
  font-size: 11.5px;
  color: #94a3b8;
}
.em-drawer-close {
  background: transparent;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  padding: 4px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.em-drawer-close:hover {
  color: #ffffff;
  background: rgba(255,255,255,0.08);
}
.em-drawer-content {
  flex: 1;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.em-drawer-user-card {
  padding: 12px 14px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 8px;
}
.em-drawer-nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.em-drawer-link {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  color: #cbd5e1;
  text-decoration: none;
  font-size: 14px;
  font-weight: 500;
  border-radius: 8px;
  transition: all 0.15s ease;
}
.em-drawer-link:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
}
.em-drawer-link.active {
  background: rgba(14, 165, 233, 0.18);
  color: #38bdf8;
  font-weight: 600;
  border-left: 3px solid #38bdf8;
}
.em-drawer-group {
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.02);
  margin-bottom: 2px;
  overflow: hidden;
}
.em-drawer-group-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 14px;
  background: transparent;
  border: none;
  color: #cbd5e1;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: background 0.15s ease;
}
.em-drawer-group-btn:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #ffffff;
}
.em-drawer-group-title {
  display: flex;
  align-items: center;
  gap: 12px;
}
.em-drawer-arrow {
  transition: transform 0.2s ease;
  color: #94a3b8;
}
.em-drawer-group-btn[aria-expanded="true"] .em-drawer-arrow {
  transform: rotate(180deg);
  color: #38bdf8;
}
.em-drawer-sublist {
  padding: 4px 8px 10px 32px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.em-drawer-subitem {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  font-size: 13px;
  color: #94a3b8;
  text-decoration: none;
  border-radius: 6px;
  transition: all 0.15s ease;
}
.em-drawer-subitem:hover {
  color: #ffffff;
  background: rgba(14, 165, 233, 0.18);
}
.em-drawer-subitem.active {
  color: #38bdf8;
  background: rgba(14, 165, 233, 0.22);
  font-weight: 600;
}
.em-drawer-footer {
  padding: 14px 18px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(0, 0, 0, 0.15);
}

/* Responsive adjustments */
@media (max-width: 900px) {
  .em-hamburger-btn {
    display: inline-flex;
  }
  .em-nav-center {
    display: none;
  }
}
@media (max-width: 600px) {
  .em-nav-right {
    display: none;
  }
  .em-nav-container {
    padding: 0 14px;
  }
  .em-nav-left {
    min-width: 0;
  }
  .em-brand-text {
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
`;

  output = output.replace(/<body([^>]*)>/, `<body$1>${navHtml}`);

  await mkdir(new URL(`public/${scope}/`, root), { recursive: true });
  await writeFile(new URL(`public/${scope}/index.html`, root), output);

  if (scope === 'announcements') {
    try {
      const tvContent = await read(new URL('src/announcements/tv.html', root));
      await writeFile(new URL('public/announcements/tv.html', root), tvContent);
    } catch (_) {}
  }

  if (scope === 'en') {
    try {
      const enTvContent = await read(new URL('src/en/tv.html', root));
      await mkdir(new URL('public/en/tv/', root), { recursive: true });
      await writeFile(new URL('public/en/tv/index.html', root), enTvContent);
      await writeFile(new URL('public/en/tv.html', root), enTvContent);
    } catch (_) {}
  }
}

console.log('Built /machines/, /parts/, /bom/, /users/ and shared domain modules. No remote data changed.');
