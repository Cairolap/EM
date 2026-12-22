import {authenticate, authenticateUser, changePassword, createSession, destroySession} from './auth.js';
import {dispatch} from './service.js';
import {Repository} from './repository.js';
import {listUsers, createUser, updateUser, resetPassword, deleteUser} from './user-service.js';
import {listAnnouncements, createAnnouncement, deleteAnnouncement, updateAnnouncementSettings, getAnnouncementMedia, forceAnnouncementSlide, reportCurrentAnnouncement, getAnnouncementState, reorderAnnouncements} from './announcement-service.js';
import {getPMReferences, getPMInitialData, getPMCycleData, getPMCycleExportData, savePMCycleOrders, listPMOverview} from './pm-service.js';
import {listExpenses, importExpenseRecords, deleteExpenseItem, clearAllExpenses, deleteExpensesByRange, saveExpenseItem, getDashboardData, saveLineBudgets} from './pm-expense-service.js';
import {getPRReferences, listPRItems, getPRItem, savePRItem, bulkSavePRItems, archivePRItems, bulkUpdateArea, deletePRItems, pruneOldPRItems} from './pr-service.js';
import {listAirCoolingUnits, getAirCoolingUnit, saveAirCoolingUnit, deleteAirCoolingUnit, reportAirCoolingIssue, resolveAirCoolingIssue, syncFromGoogleSheets, getAirCoolingReferences} from './pm-aircooling-service.js';
import {listElectricalNodes, getElectricalNode, saveElectricalNode, bulkUpdateWiring, deleteElectricalNode, getElectricalReferences} from './electrical-service.js';
import {listDepartmentPayPlan, saveDepartmentPayItem, moveDepartmentPayItem, deleteDepartmentPayItem, saveDepartmentPayBudget} from './department-pay-service.js';
import {AppError,fail,json} from './errors.js';

export default {
 async fetch(request,env,ctx){
  try{
   const url=new URL(request.url);

   // Public API for TV Display (No login required)
   if(url.pathname==='/api/v1/announcements/public'){
    if(request.method!=='GET')fail('METHOD','ใช้ GET สำหรับดึงข้อมูลประชาสัมพันธ์',405);
    const data=await listAnnouncements(env,'main');
    return json({ok:true,data});
   }
   if(url.pathname==='/api/v1/announcements/state'){
    if(request.method!=='GET')fail('METHOD','ใช้ GET สำหรับตรวจสอบสถานะประชาสัมพันธ์',405);
    const data=await getAnnouncementState(env,'main');
    return json({ok:true,data});
   }
   if(url.pathname==='/api/v1/announcements/current'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับรายงานสไลด์ปัจจุบัน',405);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบข้อมูลไม่ถูกต้อง'); }
    await reportCurrentAnnouncement(env, body, 'main');
    return json({ok:true});
   }
   if(url.pathname.startsWith('/api/v1/announcements/media/')){
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    const isRange = Boolean(request.headers.get('Range'));
    const cacheKey = new Request(request.url, { method: 'GET' });
    if(cache && request.method === 'GET' && !isRange){
     const cached = await cache.match(cacheKey);
     if(cached) return cached;
    }
    const id=url.pathname.replace('/api/v1/announcements/media/','');
    const response = await getAnnouncementMedia(env,id,request);
    if(cache && response.ok && request.method === 'GET' && !isRange){
     const responseToCache = response.clone();
     if(ctx && typeof ctx.waitUntil === 'function'){
      ctx.waitUntil(cache.put(cacheKey, responseToCache));
     } else {
      await cache.put(cacheKey, responseToCache);
     }
    }
    return response;
   }

   // Public API for Energy PR TV Display (/en/tv - No login required)
   if(url.pathname==='/api/v1/en/public'){
    if(request.method!=='GET')fail('METHOD','ใช้ GET สำหรับดึงข้อมูลสื่อประชาสัมพันธ์พลังงาน',405);
    const data=await listAnnouncements(env,'en');
    return json({ok:true,data});
   }
   if(url.pathname==='/api/v1/en/state'){
    if(request.method!=='GET')fail('METHOD','ใช้ GET สำหรับตรวจสอบสถานะสื่อประชาสัมพันธ์พลังงาน',405);
    const data=await getAnnouncementState(env,'en');
    return json({ok:true,data});
   }
   if(url.pathname==='/api/v1/en/current'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับรายงานสไลด์พลังงานปัจจุบัน',405);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบข้อมูลไม่ถูกต้อง'); }
    await reportCurrentAnnouncement(env, body, 'en');
    return json({ok:true});
   }
   if(url.pathname.startsWith('/api/v1/en/media/')){
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    const isRange = Boolean(request.headers.get('Range'));
    const cacheKey = new Request(request.url, { method: 'GET' });
    if(cache && request.method === 'GET' && !isRange){
     const cached = await cache.match(cacheKey);
     if(cached) return cached;
    }
    const id=url.pathname.replace('/api/v1/en/media/','');
    const response = await getAnnouncementMedia(env,id,request);
    if(cache && response.ok && request.method === 'GET' && !isRange){
     const responseToCache = response.clone();
     if(ctx && typeof ctx.waitUntil === 'function'){
      ctx.waitUntil(cache.put(cacheKey, responseToCache));
     } else {
      await cache.put(cacheKey, responseToCache);
     }
    }
    return response;
   }

   // Public read API for Department Pay (No login required to view 12-month plan)
   if(url.pathname==='/api/v1/department-pay/public'){
    if(request.method!=='GET')fail('METHOD','ใช้ GET สำหรับดึงข้อมูลค่าใช้จ่ายแผนก',405);
    const startMonth=url.searchParams.get('startMonth')||'';
    const months=Number(url.searchParams.get('months'))||12;
    const data=await listDepartmentPayPlan(env,{startMonth,months});
    return json({ok:true,data});
   }

   // Public read API for Electrical Diagram (No login required to view diagram & nodes)
   if(url.pathname==='/api/v1/electrical/public'){
    if(request.method!=='GET')fail('METHOD','ใช้ GET สำหรับดึงข้อมูลผังระบบไฟฟ้า',405);
    const [nodes, references] = await Promise.all([
      listElectricalNodes(env, {}),
      getElectricalReferences(env)
    ]);
    return json({ok:true,data:{nodes, references}});
   }

   // 1. Static Web Assets & Root Redirect (No Auth Required to load HTML/JS/CSS)
   if(!url.pathname.startsWith('/api/')){
    if(!['GET','HEAD'].includes(request.method))fail('METHOD','ไม่รองรับคำขอนี้',405);
    if(url.pathname==='/')return Response.redirect(url.origin+'/machines/',302);
    if(url.pathname==='/iso')return Response.redirect(url.origin+'/iso/',302);
    if(url.pathname.startsWith('/iso/data/'))await authenticate(request,env);
    if(!env.ASSETS)fail('CONFIG','ยังไม่ได้ build หน้าเว็บ',503);
    const response=await env.ASSETS.fetch(request);
    const headers=new Headers(response.headers);
    headers.set('Cache-Control','private, no-store');
    headers.set('X-Content-Type-Options','nosniff');
    headers.set('Referrer-Policy','same-origin');
    headers.set('X-Frame-Options','DENY');
    return new Response(response.body,{status:response.status,headers});
   }

   // 2. CSRF Origin validation for state-changing POST requests
   if(request.method==='POST'){
    const origin=request.headers.get('Origin');
    if(origin && origin!==url.origin)fail('FORBIDDEN','ต้นทางคำขอไม่ถูกต้อง กรุณาเปิดหน้าเว็บใหม่',403);
    if(!request.headers.get('Content-Type')?.startsWith('application/json'))fail('VALIDATION','รองรับ JSON เท่านั้น',415);
   }

   // 3. Authentication Routes
   if(url.pathname==='/api/v1/auth/login'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับการเข้าสู่ระบบ',405);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบข้อมูลไม่ถูกต้อง'); }
    const user=await authenticateUser(env.DB, body?.username, body?.password);
    const session=await createSession(env.DB, user.id);
    const secure=url.protocol==='https:'?'; Secure':'';
    const cookie=`em_session=${session.rawToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`;
    const res=json({ok:true,data:{
      username:user.username,
      displayName:user.display_name,
      role:user.role,
      permissions:user.permissions,
      mustChangePassword:user.mustChangePassword
    }});
    res.headers.set('Set-Cookie',cookie);
    return res;
   }

   if(url.pathname==='/api/v1/auth/logout'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับการออกจากระบบ',405);
    const cookie=request.headers.get('Cookie')||'';
    const sessionToken=cookie.match(/(?:^|;\s*)em_session=([^;]+)/)?.[1]||request.headers.get('Authorization')?.replace(/^Bearer\s+/,'');
    if(sessionToken)await destroySession(env.DB,sessionToken);
    const secure=url.protocol==='https:'?'; Secure':'';
    const res=json({ok:true});
    res.headers.set('Set-Cookie',`em_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
    return res;
   }

   // 4. Authenticate actor for all remaining protected API endpoints
   const actor=await authenticate(request,env);

   if(url.pathname==='/api/v1/auth/change-password'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับการเปลี่ยนรหัสผ่าน',405);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบข้อมูลไม่ถูกต้อง'); }
    await changePassword(env.DB, actor.id, body?.newPassword);
    return json({ok:true});
   }

   if(url.pathname==='/api/v1/auth/me'){
    if(request.method!=='GET')fail('METHOD','ใช้ GET สำหรับการตรวจสอบสิทธิ์',405);
    return json({ok:true,data:{
      id:actor.id,
      username:actor.username,
      displayName:actor.displayName,
      role:actor.role,
      permissions:actor.permissions,
      mustChangePassword:actor.mustChangePassword
    }});
   }

   if(url.pathname==='/api/v1/health')return json({ok:true,data:{environment:env.ENVIRONMENT,maintenance:env.MAINTENANCE_MODE!=='false',role:actor.role}});

   // User Management RPC
   if(url.pathname==='/api/v1/users/rpc'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับคำสั่งผู้ใช้งาน',405);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบคำขอไม่ถูกต้อง'); }
    const {method, args=[]} = body || {};
    let result;
    if(method==='listUsers') result=await listUsers(env,actor);
    else if(method==='createUser') result=await createUser(env,actor,args[0]);
    else if(method==='updateUser') result=await updateUser(env,actor,args[0],args[1]);
    else if(method==='resetPassword') result=await resetPassword(env,actor,args[0]);
    else if(method==='deleteUser') result=await deleteUser(env,actor,args[0]);
    else fail('NOT_FOUND','ไม่พบคำสั่งผู้ใช้นี้',404);
    return json({ok:true,data:result});
   }

   // Announcements Management RPC
   if(url.pathname==='/api/v1/announcements/rpc'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับคำสั่งประชาสัมพันธ์',405);
    if(actor.permissions && actor.permissions.announcements==='none')fail('FORBIDDEN','ไม่มีสิทธิ์เข้าถึงโมดูลประชาสัมพันธ์',403);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบคำขอไม่ถูกต้อง'); }
    const rawMethod = body?.method || '';
    const method = rawMethod.replace(/^announcements\./, '');
    const args = body?.args || [];
    let result;
    if(method==='list') result=await listAnnouncements(env,'main');
    else if(method==='create') result=await createAnnouncement(env,actor,args[0],request.headers.get('Idempotency-Key')||crypto.randomUUID(),'main');
    else if(method==='delete') result=await deleteAnnouncement(env,actor,args[0],'main');
    else if(method==='updateSettings') result=await updateAnnouncementSettings(env,actor,args[0],'main');
    else if(method==='forceSlide') result=await forceAnnouncementSlide(env,actor,args[0],'main');
    else if(method==='reorder') result=await reorderAnnouncements(env,actor,args[0],'main');
    else fail('NOT_FOUND','ไม่พบคำสั่งประชาสัมพันธ์นี้',404);
    return json({ok:true,data:result});
   }

   // Energy PR Announcements Management RPC (/en)
   if(url.pathname==='/api/v1/en/rpc'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับคำสั่งสื่อประชาสัมพันธ์พลังงาน',405);
    if(actor.permissions && actor.permissions.announcements==='none')fail('FORBIDDEN','ไม่มีสิทธิ์เข้าถึงโมดูลสื่อประชาสัมพันธ์พลังงาน',403);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบคำขอไม่ถูกต้อง'); }
    const rawMethod = body?.method || '';
    const method = rawMethod.replace(/^(en|announcements)\./, '');
    const args = body?.args || [];
    let result;
    if(method==='list') result=await listAnnouncements(env,'en');
    else if(method==='create') result=await createAnnouncement(env,actor,args[0],request.headers.get('Idempotency-Key')||crypto.randomUUID(),'en');
    else if(method==='delete') result=await deleteAnnouncement(env,actor,args[0],'en');
    else if(method==='updateSettings') result=await updateAnnouncementSettings(env,actor,args[0],'en');
    else if(method==='forceSlide') result=await forceAnnouncementSlide(env,actor,args[0],'en');
    else if(method==='reorder') result=await reorderAnnouncements(env,actor,args[0],'en');
    else fail('NOT_FOUND','ไม่พบคำสั่งสื่อประชาสัมพันธ์พลังงานนี้',404);
    return json({ok:true,data:result});
   }

   // PM (Preventive Maintenance) Orders RPC
   if(url.pathname==='/api/v1/pm/rpc'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับคำสั่ง PM',405);
    if(actor.permissions && actor.permissions.pm==='none')fail('FORBIDDEN','ไม่มีสิทธิ์เข้าถึงโมดูล PM',403);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบคำขอไม่ถูกต้อง'); }
    const method = body?.method || '';
    const args = body?.args || [];
    let result;
    if(method==='getReferences') result=await getPMReferences(env, args[0]);
    else if(method==='bootstrap') result=await getPMInitialData(env, args[0]);
    else if(method==='getCycleData') result=await getPMCycleData(env, args[0]);
    else if(method==='getCycleExportData') result=await getPMCycleExportData(env, args[0]);
    else if(method==='saveOrders') result=await savePMCycleOrders(env, actor, args[0]);
    else if(method==='listOverview') result=await listPMOverview(env, args[0]);
    else fail('NOT_FOUND','ไม่พบคำสั่ง PM นี้',404);
    return json({ok:true,data:result});
   }

    // PM Expenses & Dashboard RPC
   if(url.pathname==='/api/v1/pm-expenses/rpc'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับคำสั่งค่าใช้จ่าย PM',405);
    if(actor.permissions && (actor.permissions.pm_expenses==='none' || (!actor.permissions.pm_expenses && actor.permissions.pm==='none')))fail('FORBIDDEN','ไม่มีสิทธิ์เข้าถึงโมดูลค่าใช้จ่าย PM',403);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบคำขอไม่ถูกต้อง'); }
    const method = body?.method || '';
    const args = body?.args || [];
    let result;
    if(method==='getReferences') result=await getPMReferences(env);
    else if(method==='listExpenses') result=await listExpenses(env, args[0]);
    else if(method==='importRecords') result=await importExpenseRecords(env, actor, args[0]);
    else if(method==='deleteExpense') result=await deleteExpenseItem(env, actor, args[0]);
    else if(method==='clearAllExpenses') result=await clearAllExpenses(env, actor, args[0]);
    else if(method==='deleteExpensesByRange') result=await deleteExpensesByRange(env, actor, args[0]);
    else if(method==='saveExpense') result=await saveExpenseItem(env, actor, args[0]);
    else if(method==='getDashboard') result=await getDashboardData(env, args[0]);
    else if(method==='saveBudgets') result=await saveLineBudgets(env, actor, args[0]);
    else fail('NOT_FOUND','ไม่พบคำสั่งค่าใช้จ่าย PM นี้',404);
    return json({ok:true,data:result});
   }

   // PM Air Cooling RPC
   if(url.pathname==='/api/v1/pm-aircooling/rpc'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับคำสั่ง Air Cooling',405);
    if(actor.permissions && (actor.permissions.pm_aircooling==='none' || (actor.permissions.pm==='none' && !actor.permissions.pm_aircooling)))fail('FORBIDDEN','ไม่มีสิทธิ์เข้าถึงโมดูล Air Cooling',403);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบคำขอไม่ถูกต้อง'); }
    const method = body?.method || '';
    const args = body?.args || [];
    let result;
    if(method==='listUnits') result=await listAirCoolingUnits(env, args[0]);
    else if(method==='getUnit') result=await getAirCoolingUnit(env, args[0]);
    else if(method==='saveUnit') result=await saveAirCoolingUnit(env, actor, args[0]);
    else if(method==='deleteUnit') {
      if(actor.permissions && !actor.permissions.can_delete && actor.role !== 'admin') fail('FORBIDDEN','บัญชีนี้ไม่ได้รับสิทธิ์ในการลบข้อมูล',403);
      result=await deleteAirCoolingUnit(env, actor, args[0]);
    }
    else if(method==='reportIssue') result=await reportAirCoolingIssue(env, actor, args[0]);
    else if(method==='resolveIssue') result=await resolveAirCoolingIssue(env, actor, args[0]);
    else if(method==='syncGoogleSheets') result=await syncFromGoogleSheets(env, actor);
    else if(method==='getReferences') result=await getAirCoolingReferences(env);
    else fail('NOT_FOUND','ไม่พบคำสั่ง Air Cooling นี้',404);
    return json({ok:true,data:result});
   }

   // PR & Store Tracker RPC
   if(url.pathname==='/api/v1/pr-tracker/rpc'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับคำสั่งทะเบียนจัดซื้อ/สโตร์',405);
    if(actor.permissions && actor.permissions.pr_tracker==='none')fail('FORBIDDEN','ไม่มีสิทธิ์เข้าถึงโมดูลจัดซื้อและสโตร์',403);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบคำขอไม่ถูกต้อง'); }
    const method = body?.method || '';
    const args = body?.args || [];
    let result;
    if(method==='getReferences') result=await getPRReferences(env);
    else if(method==='listItems') result=await listPRItems(env, args[0]);
    else if(method==='getItem') result=await getPRItem(env, args[0]);
    else if(method==='saveItem') result=await savePRItem(env, actor, args[0]);
    else if(method==='bulkSaveItems') result=await bulkSavePRItems(env, actor, args[0]);
    else if(method==='archiveItems') result=await archivePRItems(env, actor, args[0]);
    else if(method==='bulkUpdateArea') result=await bulkUpdateArea(env, actor, args[0]);
    else if(method==='deleteItems') result=await deletePRItems(env, actor, args[0]);
    else if(method==='pruneOldItems') result=await pruneOldPRItems(env);
    else fail('NOT_FOUND','ไม่พบคำสั่งทะเบียนจัดซื้อ/สโตร์นี้',404);
    return json({ok:true,data:result});
   }

   // Electrical Power Distribution Diagram RPC
   if(url.pathname==='/api/v1/electrical/rpc'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับคำสั่งแผนผังระบบไฟฟ้า',405);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบคำขอไม่ถูกต้อง'); }
    const method = body?.method || '';
    const args = body?.args || [];
    let result;
    if(method==='listNodes') result=await listElectricalNodes(env, args[0]);
    else if(method==='getNode') result=await getElectricalNode(env, args[0]);
    else if(method==='saveNode') result=await saveElectricalNode(env, actor, args[0]);
    else if(method==='bulkUpdateWiring') result=await bulkUpdateWiring(env, actor, args[0]);
    else if(method==='deleteNode') {
      if(actor.permissions && !actor.permissions.can_delete && actor.role !== 'admin') fail('FORBIDDEN','บัญชีนี้ไม่ได้รับสิทธิ์ในการลบข้อมูล',403);
      result=await deleteElectricalNode(env, actor, args[0]);
    }
    else if(method==='getReferences') result=await getElectricalReferences(env);
    else fail('NOT_FOUND','ไม่พบคำสั่งแผนผังไฟฟ้านี้',404);
    return json({ok:true,data:result});
   }

   // Department Pay (12-Month Expense Planning) RPC (Authenticated writes)
   if(url.pathname==='/api/v1/department-pay/rpc'){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับคำสั่งค่าใช้จ่ายแผนก',405);
    let body;
    try{ body=await request.json(); }catch{ fail('VALIDATION','รูปแบบคำขอไม่ถูกต้อง'); }
    const method = body?.method || '';
    const args = body?.args || [];
    let result;
    if(method==='listPlan') result=await listDepartmentPayPlan(env, args[0]);
    else if(method==='saveItem') result=await saveDepartmentPayItem(env, actor, args[0]);
    else if(method==='moveItem') result=await moveDepartmentPayItem(env, actor, args[0]);
    else if(method==='deleteItem') result=await deleteDepartmentPayItem(env, actor, args[0]);
    else if(method==='saveBudget') result=await saveDepartmentPayBudget(env, actor, args[0]);
    else fail('NOT_FOUND','ไม่พบคำสั่งค่าใช้จ่ายแผนกนี้',404);
    return json({ok:true,data:result});
   }

   const match=url.pathname.match(/^\/api\/v1\/(machines|parts|bom)\/rpc$/);
   if(match){
    if(request.method!=='POST')fail('METHOD','ใช้ POST สำหรับคำสั่งทะเบียน',405);
    if(actor.role==='integration')fail('FORBIDDEN','บริการนี้อ่านได้เฉพาะข้อมูล BOM',403);
    const scope=match[1];
    if(actor.permissions && actor.permissions[scope]==='none')fail('FORBIDDEN','ไม่มีสิทธิ์เข้าถึงโมดูลนี้',403);
    if(Number(request.headers.get('Content-Length'))>35000000)fail('TOO_LARGE','ขนาดคำขอเกินกำหนด',413);
    const reader=request.body?.getReader();if(!reader)fail('VALIDATION','ไม่พบข้อมูล');
    const chunks=[];let size=0;while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>35000000){await reader.cancel();fail('TOO_LARGE','ขนาดคำขอเกินกำหนด',413);}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
    let body;try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{fail('VALIDATION','รูปแบบคำขอไม่ถูกต้อง');}

    // Check deletion permission
    const isDelete = ['deleteMachine','deleteBrand','remove','deleteMachineType','deletePart'].includes(body.method);
    if(isDelete && actor.permissions && !actor.permissions.can_delete){
      fail('FORBIDDEN','บัญชีนี้ไม่ได้รับสิทธิ์ในการลบข้อมูล',403);
    }

    return json({ok:true,data:await dispatch(env,actor,scope,body.method,body.args||[],request.headers.get('Idempotency-Key'))});
   }

   if(url.pathname.startsWith('/api/v1/integrations/bom/')){
    if(request.method!=='GET')fail('METHOD','บริการ BOM อ่านได้เท่านั้น',405);
    const repo=new Repository(env.DB);let data;
    if(url.pathname.endsWith('/references')){
     const ref=await repo.references(),machines=await repo.catalog('machines');
     data={departments:ref.departments.map(d=>({DeptID:d.deptId,DeptName:d.deptName,IsActive:d.isActive})),lines:ref.lines.map(l=>({LineID:l.lineId,DeptID:l.deptId,LineName:l.lineName,IsActive:l.isActive})),machines:machines.map(m=>({MachineID:m.machineId,MachineCode:m.machineCode,MachineName:m.machineName,DeptID:m.deptId,LineID:m.lineId,LineOrder:m.lineOrder,Status:m.status,IsActive:m.isActive}))};
    }else if(url.pathname.endsWith('/parts')) data=(await repo.catalog('parts')).map(p=>({ID:p.id,'Part number':p.partNumber,Description:p.description,Brand:p.brand,Price:p.price,Picture:p.picture,Thumbnail:p.thumbnail,'Store code':p.storeCode,'อายุอุปกรณ์ (ปี)':p.lifespan,Notes:p.notes}));
    else fail('NOT_FOUND','ไม่พบข้อมูล',404);
    return json({ok:true,data});
   }

   fail('NOT_FOUND','ไม่พบ API นี้',404);
  }catch(e){const known=e instanceof AppError||Boolean(e?.code);const status=e.status||(e.code==='VALIDATION'?422:e.code==='CONFLICT'?409:e.code==='UNAUTHORIZED'||e.code==='AUTH'?401:e.code==='FORBIDDEN'?403:e.code==='NOT_FOUND'?404:known?422:500);if(!known)console.error('Registry request failed',e?.name);return json({ok:false,error:{code:known?e.code:'SERVER',message:e.message||'เชื่อมต่อข้อมูลไม่สำเร็จ กรุณาลองใหม่',fields:e.fields||{}}},status);}
 }
};
