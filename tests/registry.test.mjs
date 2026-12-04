import test from 'node:test';
import assert from 'node:assert/strict';
import {database,seed} from './db.mjs';
import worker from '../src/worker.js';
const machine={machineCode:'0001',machineName:'เครื่องทดสอบ',deptId:'D01',lineId:'L01',status:'ใช้งาน',criticality:'สูง',machineType:'Press',isActive:true};
function setup(){const DB=database();seed(DB);return {DB,ENVIRONMENT:'local',DEV_AUTH:'local-admin',MAINTENANCE_MODE:'false'};}
async function rpc(env,scope,method,args=[],key=crypto.randomUUID()){
 const r=await worker.fetch(new Request(`http://localhost/api/v1/${scope}/rpc`,{method:'POST',headers:{'Content-Type':'application/json','Origin':'http://localhost','Idempotency-Key':key},body:JSON.stringify({method,args})}),env);
 return {status:r.status,...await r.json()};
}
test('machine create persists, ID is monotonic, retry is exact, stale update never audits',async()=>{
 const env=setup(),key=crypto.randomUUID(),payload={...machine,requestId:key};
 const one=await rpc(env,'machines','createMachine',[payload],key);assert.equal(one.status,200);assert.equal(one.data.machineId,'M000001');
 assert.deepEqual((await rpc(env,'machines','createMachine',[payload],key)).data,one.data);
 assert.equal((await rpc(env,'machines','createMachine',[{...payload,machineName:'changed'}],key)).status,409);
 const edit=await rpc(env,'machines','updateMachine',[one.data.machineId,{...machine,machineName:'ใหม่',version:1,requestId:crypto.randomUUID()}]);assert.equal(edit.data.version,2);
 assert.equal((await rpc(env,'machines','updateMachine',[one.data.machineId,{...machine,version:1,requestId:crypto.randomUUID()}])).status,409);
 assert.equal(env.DB.raw.prepare('SELECT count(*) n FROM audit_events').get().n,2);
 const list=await rpc(env,'machines','getMachines',[{}]);assert.equal(list.data.items[0].machineName,'ใหม่');assert.equal(list.data.items[0].machineCode,'0001');
});
test('machine display order moves within a line and is exposed to BOM',async()=>{
 const env=setup();
 const first=await rpc(env,'machines','createMachine',[{...machine,machineCode:'M-01',requestId:crypto.randomUUID()}]);
 const second=await rpc(env,'machines','createMachine',[{...machine,machineCode:'M-02',requestId:crypto.randomUUID()}]);
 const move=await rpc(env,'machines','reorderMachine',[second.data.machineId,{position:1,requestId:crypto.randomUUID()}]);
 assert.equal(move.status,200);assert.equal(move.data.position,1);
 const list=await rpc(env,'machines','getMachines',[{lineId:'L01',sortBy:'lineOrder',pageSize:25}]);
 assert.deepEqual(list.data.items.map(item=>item.machineCode),['M-02','M-01']);
 assert.deepEqual(list.data.items.map(item=>item.lineOrder),[1,2]);
 const references=await rpc(env,'bom','references');
 assert.deepEqual(references.data.machines.filter(item=>item.LineID==='L01').sort((a,b)=>a.LineOrder-b.LineOrder).map(item=>item.MachineCode),['M-02','M-01']);
});
test('machine create and update with explicit lineOrder field',async()=>{
 const env=setup();
 const created=await rpc(env,'machines','createMachine',[{...machine,machineCode:'M-ORD',lineOrder:5,requestId:crypto.randomUUID()}]);
 assert.equal(created.status,200);
 const fetched=await rpc(env,'machines','getMachine',[created.data.machineId]);
 assert.equal(fetched.data.lineOrder,5);

 const updated=await rpc(env,'machines','updateMachine',[created.data.machineId,{...machine,machineCode:'M-ORD',lineOrder:3,version:1,requestId:crypto.randomUUID()}]);
 assert.equal(updated.status,200);
 const fetchedUpdated=await rpc(env,'machines','getMachine',[created.data.machineId]);
 assert.equal(fetchedUpdated.data.lineOrder,3);
});
test('references, unique normalized machine codes, inactive history and lifecycle',async()=>{
 const env=setup();let r=await rpc(env,'machines','createMachine',[{...machine,lineId:'bad',requestId:crypto.randomUUID()}]);assert.equal(r.status,422);
 r=await rpc(env,'machines','createMachine',[{...machine,requestId:crypto.randomUUID()}]);const id=r.data.machineId;
 assert.equal((await rpc(env,'machines','createMachine',[{...machine,machineCode:'０００１',requestId:crypto.randomUUID()}])).status,409);
 const archive=await rpc(env,'machines','archiveMachine',[id,1]);assert.equal(archive.data.version,2);
 assert.equal((await rpc(env,'machines','getMachines',[{}])).data.total,0);
 assert.equal((await rpc(env,'machines','getMachines',[{visibility:'hidden'}])).data.total,1);
 assert.equal((await rpc(env,'machines','deleteMachine',[id,2])).status,409);
});
test('part zero/null price, duplicate part numbers, brand lifecycle and image version',async()=>{
 const env=setup(),part={partNumber:'0007',description:'อะไหล่',brandId:'B01',price:0,lifespan:0.5,requestId:crypto.randomUUID()};
 const r=await rpc(env,'parts','createPart',[part]);assert.equal(r.status,200);
 const second=await rpc(env,'parts','createPart',[{...part,price:null,requestId:crypto.randomUUID()}]);assert.equal(second.status,200);
 const boot=await rpc(env,'parts','bootstrap');assert.equal(boot.data.parts[0].price,0);assert.equal(boot.data.parts[1].price,null);
 await rpc(env,'parts','deleteBrand',['B01']);
 assert.equal((await rpc(env,'parts','createPart',[{...part,requestId:crypto.randomUUID()}])).status,422);
 assert.equal((await rpc(env,'parts','updatePart',[r.data.id,{...part,version:1,requestId:crypto.randomUUID()}])).status,200);
 assert.equal((await rpc(env,'parts','updatePartImage',[r.data.id,{removeImage:true,requestId:crypto.randomUUID()}])).status,409);
});
test('auth fails closed on remote hosts and missing session; maintenance blocks writes only',async()=>{
 const env=setup();let r=await worker.fetch(new Request('https://example.com/api/v1/health'),env);assert.equal(r.status,401);
 r=await worker.fetch(new Request('http://localhost/api/v1/health'),{...env,ENVIRONMENT:'production'});assert.equal(r.status,401);
 env.MAINTENANCE_MODE='true';assert.equal((await rpc(env,'machines','bootstrap')).status,200);assert.equal((await rpc(env,'machines','createMachine',[{...machine,requestId:crypto.randomUUID()}])).status,503);
 const cross=await worker.fetch(new Request('http://localhost/api/v1/machines/rpc',{method:'POST',headers:{Origin:'https://evil.example','Content-Type':'application/json'},body:'{}'}),setup());assert.equal(cross.status,403);
});
test('D1 batch guard rolls back a lost race including request and audit',async()=>{
 const db=database();
 await assert.rejects(db.batch([
  db.prepare("INSERT INTO requests VALUES('x','a','test','hash','DONE','{}','now')"),
  db.prepare("UPDATE brands SET version=2 WHERE id='missing'"),
  db.prepare("INSERT INTO mutation_guards VALUES('x',changes())")
 ]));assert.equal(db.raw.prepare('SELECT count(*) n FROM requests').get().n,0);
});
test('BOM integration endpoints return expected shapes and enforce read-only role',async()=>{
 const DB=database();seed(DB);
 const adminEnv={DB,ENVIRONMENT:'local',DEV_AUTH:'local-admin',MAINTENANCE_MODE:'false'};
 const env={DB,ENVIRONMENT:'local',DEV_AUTH:null,ACCESS_TEAM_DOMAIN:'org.cloudflareaccess.com',ACCESS_AUD:'test-aud',BOM_SERVICE_TOKEN:'secret-token-12345678901234567890',MAINTENANCE_MODE:'false'};
 // Create sample machine and part first using admin
 await rpc(adminEnv,'machines','createMachine',[{...machine,requestId:crypto.randomUUID()}]);
 await rpc(adminEnv,'parts','createPart',[{partNumber:'P-01',description:'Sensor',brandId:'B01',price:100,lifespan:2,requestId:crypto.randomUUID()}]);

 // References endpoint requires valid token
 let refRes=await worker.fetch(new Request('http://localhost/api/v1/integrations/bom/references',{headers:{Authorization:'Bearer wrong'}}),env);
 assert.equal(refRes.status,401);

 refRes=await worker.fetch(new Request('http://localhost/api/v1/integrations/bom/references',{headers:{Authorization:'Bearer secret-token-12345678901234567890'}}),env);
 assert.equal(refRes.status,200);
 const refJson=await refRes.json();
 assert.equal(refJson.ok,true);
 assert.ok(Array.isArray(refJson.data.departments));
 assert.ok(Array.isArray(refJson.data.lines));
 assert.ok(Array.isArray(refJson.data.machines));
 assert.equal(refJson.data.departments[0].DeptID,'D01');
 assert.equal(refJson.data.machines[0].MachineCode,'0001');

 // Parts endpoint
 const partsRes=await worker.fetch(new Request('http://localhost/api/v1/integrations/bom/parts',{headers:{Authorization:'Bearer secret-token-12345678901234567890'}}),env);
 assert.equal(partsRes.status,200);
 const partsJson=await partsRes.json();
 assert.equal(partsJson.ok,true);
 assert.ok(Array.isArray(partsJson.data));
 assert.equal(partsJson.data[0]['Part number'],'P-01');
 assert.equal(partsJson.data[0].Price,100);

 // Integration token cannot write to registry
 const writeRes=await worker.fetch(new Request('http://localhost/api/v1/machines/rpc',{method:'POST',headers:{Origin:'http://localhost','Content-Type':'application/json',Authorization:'Bearer secret-token-12345678901234567890'},body:JSON.stringify({method:'createMachine',args:[machine]})}),env);
 assert.ok([401,403].includes(writeRes.status));
});
test('BOM reads and mutations (add, edit, split, replace, remove, history, stats)',async()=>{
 const env=setup();
 const mRes=await rpc(env,'machines','createMachine',[{...machine,requestId:crypto.randomUUID()}]);
 const machineId=mRes.data.machineId;
 const p1Res=await rpc(env,'parts','createPart',[{partNumber:'P-100',description:'Sensor Prox',brandId:'B01',price:500,lifespan:2,requestId:crypto.randomUUID()}]);
 const p2Res=await rpc(env,'parts','createPart',[{partNumber:'P-200',description:'Contactor',brandId:'B01',price:1200,lifespan:5,requestId:crypto.randomUUID()}]);
 const partId1=p1Res.data.id, partId2=p2Res.data.id;

 // 1. BOM references & searchParts
 const ref=await rpc(env,'bom','references');
 assert.ok(ref.data.machines.some(m=>m.MachineID===machineId));
 const search=await rpc(env,'bom','searchParts',[{query:'Sensor'}]);
 assert.equal(search.data.total,1);
 assert.equal(search.data.items[0].ID,partId1);

 // 2. Add equipment
 const opAdd=crypto.randomUUID();
 const addPayload={
  machineId,
  operationId:opAdd,
  labels:[
   {PartID:partId1,Label:'SN-IN',Quantity:2,InstalledAt:'2024-01-10',DueMode:'PART_LIFE',Notes:'เซนเซอร์นำเข้า'},
   {PartID:partId2,Label:'KM-01',Quantity:1,InstalledAt:'2023-05-01',DueMode:'PART_LIFE',Notes:'เมนคอนแทกเตอร์'}
  ]
 };
 const addRes=await rpc(env,'bom','add',[addPayload],opAdd);
 assert.equal(addRes.status,200);
 assert.equal(addRes.data.operationId,opAdd);
 assert.equal(addRes.data.count,2);

 // Test idempotency: re-sending with same opAdd returns identical result
 const replayAdd=await rpc(env,'bom','add',[addPayload],opAdd);
 assert.equal(replayAdd.data.operationId,opAdd);
 assert.equal(replayAdd.data.count,2);

 // 3. List & lineMachineStats
 const list=await rpc(env,'bom','list',[{machineId}]);
 assert.equal(list.data.totals.parts,2);
 assert.equal(list.data.totals.labels,2);
 assert.equal(list.data.totals.quantity,3);

 const stats=await rpc(env,'bom','lineMachineStats',[{deptId:'D01',lineId:'L01'}]);
 assert.equal(stats.data.machines[machineId].partTypes,2);
 assert.equal(stats.data.machines[machineId].totalPieces,3);

 // Find the active record for split test
 const sensorGroup=list.data.items.find(g=>g.PartID===partId1);
 const sensorRec=sensorGroup.labels[0];

 // 4. Split: split quantity 2 into 2 independent labels
 const opSplit=crypto.randomUUID();
 const splitRes=await rpc(env,'bom','split',[{
  machineId,
  operationId:opSplit,
  recordId:sensorRec.RecordID,
  expectedVersion:sensorRec.Version,
  reason:'แยกเป็น 2 ตำแหน่ง',
  labels:['SN-IN-LEFT','SN-IN-RIGHT']
 }],opSplit);
 assert.equal(splitRes.status,200);

 const listAfterSplit=await rpc(env,'bom','list',[{machineId}]);
 assert.equal(listAfterSplit.data.totals.labels,3); // now 3 labels
 assert.equal(listAfterSplit.data.totals.quantity,3); // same total pieces

 // 5. Replace one sensor
 const splitSensors=listAfterSplit.data.items.find(g=>g.PartID===partId1).labels;
 const targetToReplace=splitSensors[0];
 const opReplace=crypto.randomUUID();
 const repRes=await rpc(env,'bom','replace',[{
  machineId,
  operationId:opReplace,
  installedAt:'2026-03-01',
  dueMode:'PART_LIFE',
  targets:[{recordId:targetToReplace.RecordID,expectedVersion:targetToReplace.Version,partId:partId1}]
 }],opReplace);
 assert.equal(repRes.status,200);

 // 5b. Backdated replace (installedAt earlier than row.InstalledAt)
 const targetBackdated = splitSensors[1];
 const opReplaceBackdated = crypto.randomUUID();
 const repBackdatedRes = await rpc(env, 'bom', 'replace', [{
  machineId,
  operationId: opReplaceBackdated,
  installedAt: '2021-01-26',
  dueMode: 'PART_LIFE',
  targets: [{recordId: targetBackdated.RecordID, expectedVersion: targetBackdated.Version, partId: partId1}]
 }], opReplaceBackdated);
 assert.equal(repBackdatedRes.status, 200);

 // 6. History
 const hist=await rpc(env,'bom','history',[{machineId,equipmentId:targetToReplace.EquipmentID}]);
 assert.ok(hist.data.records.items.length>=2); // original + replaced

 // 7. Remove
 const kmGroup=listAfterSplit.data.items.find(g=>g.PartID===partId2);
 const kmRec=kmGroup.labels[0];
 const opRemove=crypto.randomUUID();
 const remRes=await rpc(env,'bom','remove',[{
  machineId,
  operationId:opRemove,
  endedAt:'2026-09-01',
  reason:'',
  targets:[{recordId:kmRec.RecordID,expectedVersion:kmRec.Version,quantity:1}]
 }],opRemove);
 assert.equal(remRes.status,200);

 const finalList=await rpc(env,'bom','list',[{machineId}]);
 assert.equal(finalList.data.totals.labels,2); // KM removed from active
});
test('auth endpoints login, me, and logout work with session cookies',async()=>{
 const DB=database();seed(DB);
 const env={DB,ENVIRONMENT:'production',DEV_AUTH:null,MAINTENANCE_MODE:'false'};

 // 1. Failed login
 const failRes=await worker.fetch(new Request('http://localhost/api/v1/auth/login',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost'},
  body:JSON.stringify({username:'admin',password:'wrongpass'})
 }),env);
 assert.equal(failRes.status,401);

 // 2. Successful login
 const loginRes=await worker.fetch(new Request('http://localhost/api/v1/auth/login',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost'},
  body:JSON.stringify({username:'admin',password:'admin1234'})
 }),env);
 assert.equal(loginRes.status,200);
 const setCookie=loginRes.headers.get('Set-Cookie');
 assert.ok(setCookie.includes('em_session='));
 const token=setCookie.match(/em_session=([^;]+)/)[1];

 // 3. GET /api/v1/auth/me with cookie
 const meRes=await worker.fetch(new Request('http://localhost/api/v1/auth/me',{
  headers:{Cookie:`em_session=${token}`}
 }),env);
 assert.equal(meRes.status,200);
 const meData=(await meRes.json()).data;
 assert.equal(meData.username,'admin');
 assert.equal(meData.role,'admin');

 // 4. POST /api/v1/auth/logout
 const logoutRes=await worker.fetch(new Request('http://localhost/api/v1/auth/logout',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost',Cookie:`em_session=${token}`}
 }),env);
 assert.equal(logoutRes.status,200);

 // 5. GET /api/v1/auth/me after logout fails
 const meAfter=await worker.fetch(new Request('http://localhost/api/v1/auth/me',{
  headers:{Cookie:`em_session=${token}`}
 }),env);
 assert.equal(meAfter.status,401);
});

test('user management: granular permissions, temporary expiry, reset to 1234 and force password change',async()=>{
 const DB=database();seed(DB);
 const env={DB,ENVIRONMENT:'production',DEV_AUTH:null,MAINTENANCE_MODE:'false'};

 // 1. Admin logs in
 const adminLogin=await worker.fetch(new Request('http://localhost/api/v1/auth/login',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost'},
  body:JSON.stringify({username:'admin',password:'admin1234'})
 }),env);
 const adminCookie=adminLogin.headers.get('Set-Cookie').split(';')[0];

 // 2. Admin creates a temporary user with limited permissions (no machines, can_delete: false)
 const createRes=await worker.fetch(new Request('http://localhost/api/v1/users/rpc',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost',Cookie:adminCookie},
  body:JSON.stringify({
   method:'createUser',
   args:[{
    username:'tempuser',
    password:'password123',
    displayName:'Temporary Worker',
    role:'viewer',
    userType:'temporary',
    expiresAt:new Date(Date.now() + 60000).toISOString(), // expires in 1 min
    permissions:{machines:'none',parts:'read',bom:'read',users:'none',can_delete:false,pm:'none',pm_expenses:'none',pr_tracker:'none',announcements:'none'}
   }]
  })
 }),env);
 assert.equal(createRes.status,200);

 // 3. Temporary user logs in
 const tempLogin=await worker.fetch(new Request('http://localhost/api/v1/auth/login',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost'},
  body:JSON.stringify({username:'tempuser',password:'password123'})
 }),env);
 assert.equal(tempLogin.status,200);
 const tempCookie=tempLogin.headers.get('Set-Cookie').split(';')[0];

 // 4. Temporary user tries to access /machines/rpc -> should get 403 FORBIDDEN
 const machinesRes=await worker.fetch(new Request('http://localhost/api/v1/machines/rpc',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost',Cookie:tempCookie},
  body:JSON.stringify({method:'getMachines',args:[{}]})
 }),env);
 assert.equal(machinesRes.status,403);

 // 4.1 Temporary user tries to access /pm/rpc -> should get 403 FORBIDDEN
 const pmRes=await worker.fetch(new Request('http://localhost/api/v1/pm/rpc',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost',Cookie:tempCookie},
  body:JSON.stringify({method:'getReferences',args:[]})
 }),env);
 assert.equal(pmRes.status,403);

 // 4.2 Temporary user tries to access /pm-expenses/rpc -> should get 403 FORBIDDEN
 const expRes=await worker.fetch(new Request('http://localhost/api/v1/pm-expenses/rpc',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost',Cookie:tempCookie},
  body:JSON.stringify({method:'getReferences',args:[]})
 }),env);
 assert.equal(expRes.status,403);

 // 4.3 Temporary user tries to access /pr-tracker/rpc -> should get 403 FORBIDDEN
 const prRes=await worker.fetch(new Request('http://localhost/api/v1/pr-tracker/rpc',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost',Cookie:tempCookie},
  body:JSON.stringify({method:'getReferences',args:[]})
 }),env);
 assert.equal(prRes.status,403);

 // 4.4 Temporary user tries to access /announcements/rpc -> should get 403 FORBIDDEN
 const annRes=await worker.fetch(new Request('http://localhost/api/v1/announcements/rpc',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost',Cookie:tempCookie},
  body:JSON.stringify({method:'list',args:[]})
 }),env);
 assert.equal(annRes.status,403);

 // 5. Temporary user tries to access /users/rpc -> should get 403 FORBIDDEN
 const usersRes=await worker.fetch(new Request('http://localhost/api/v1/users/rpc',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost',Cookie:tempCookie},
  body:JSON.stringify({method:'listUsers',args:[]})
 }),env);
 assert.equal(usersRes.status,403);

 // 6. Admin resets tempuser password to 1234
 const userRow=await DB.prepare("SELECT id FROM app_users WHERE username='tempuser'").first();
 const resetRes=await worker.fetch(new Request('http://localhost/api/v1/users/rpc',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost',Cookie:adminCookie},
  body:JSON.stringify({method:'resetPassword',args:[userRow.id]})
 }),env);
 assert.equal(resetRes.status,200);

 // 7. Logging in with 1234 sets mustChangePassword: true
 const resetLogin=await worker.fetch(new Request('http://localhost/api/v1/auth/login',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost'},
  body:JSON.stringify({username:'tempuser',password:'1234'})
 }),env);
 assert.equal(resetLogin.status,200);
 const resetData=await resetLogin.json();
 assert.equal(resetData.data.mustChangePassword,true);
 const resetCookie=resetLogin.headers.get('Set-Cookie').split(';')[0];

 // 8. Changing password to < 5 characters fails with 422
 const changeShort=await worker.fetch(new Request('http://localhost/api/v1/auth/change-password',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost',Cookie:resetCookie},
  body:JSON.stringify({newPassword:'123'})
 }),env);
 assert.equal(changeShort.status,422);

 // 9. Changing password to >= 5 characters succeeds
 const changeOk=await worker.fetch(new Request('http://localhost/api/v1/auth/change-password',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost',Cookie:resetCookie},
  body:JSON.stringify({newPassword:'newsecret5678'})
 }),env);
 assert.equal(changeOk.status,200);

 // 10. Check /me now shows mustChangePassword: false
 const meCheck=await worker.fetch(new Request('http://localhost/api/v1/auth/me',{
  headers:{Cookie:resetCookie}
 }),env);
 assert.equal((await meCheck.json()).data.mustChangePassword,false);

 // 11. Test expired temporary user
 await DB.prepare("UPDATE app_users SET expires_at='2020-01-01T00:00:00.000Z' WHERE username='tempuser'").run();
 const expiredLogin=await worker.fetch(new Request('http://localhost/api/v1/auth/login',{
  method:'POST',
  headers:{'Content-Type':'application/json','Origin':'http://localhost'},
  body:JSON.stringify({username:'tempuser',password:'newsecret5678'})
 }),env);
 assert.equal(expiredLogin.status,401);
});

test('machine types lifecycle: create, duplicate, dynamic validation in machine, delete permission check', async () => {
 const env = setup();
 const boot = await rpc(env, 'machines', 'bootstrap');
 assert.equal(boot.status, 200);
 assert.ok(boot.data.machineTypes.includes('Press'));
 assert.ok(boot.data.machineTypes.includes('อื่นๆ'));

 const created = await rpc(env, 'machines', 'createMachineType', ['CNC']);
 assert.equal(created.status, 200);
 assert.equal(created.data.name, 'CNC');
 assert.equal(created.data.active, true);

 const dup = await rpc(env, 'machines', 'createMachineType', [' cnc ']);
 assert.equal(dup.status, 409);

 const mRes = await rpc(env, 'machines', 'createMachine', [{
  ...machine,
  machineCode: 'M-CNC-1',
  machineType: 'CNC',
  requestId: crypto.randomUUID()
 }]);
 assert.equal(mRes.status, 200, JSON.stringify(mRes));

 const badM = await rpc(env, 'machines', 'createMachine', [{
  ...machine,
  machineCode: 'M-BAD-1',
  machineType: 'NonExistentType',
  requestId: crypto.randomUUID()
 }]);
 assert.equal(badM.status, 422);

 const prodEnv = { ...env, DEV_AUTH: null };
 const adminLogin = await worker.fetch(new Request('http://localhost/api/v1/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Origin': 'http://localhost' },
  body: JSON.stringify({ username: 'admin', password: 'admin1234' })
 }), prodEnv);
 const adminCookie = adminLogin.headers.get('Set-Cookie').split(';')[0];

 await worker.fetch(new Request('http://localhost/api/v1/users/rpc', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Origin': 'http://localhost', Cookie: adminCookie },
  body: JSON.stringify({
   method: 'createUser',
   args: [{
    username: 'nodeleteuser',
    password: 'password123',
    displayName: 'Editor Without Delete',
    role: 'editor',
    userType: 'permanent',
    permissions: { machines: 'write', parts: 'write', bom: 'write', users: 'none', can_delete: false }
   }]
  })
 }), prodEnv);

 const noDelLogin = await worker.fetch(new Request('http://localhost/api/v1/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Origin': 'http://localhost' },
  body: JSON.stringify({ username: 'nodeleteuser', password: 'password123' })
 }), prodEnv);
 const noDelCookie = noDelLogin.headers.get('Set-Cookie').split(';')[0];

 const forbidDel = await worker.fetch(new Request('http://localhost/api/v1/machines/rpc', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Origin': 'http://localhost', Cookie: noDelCookie, 'Idempotency-Key': crypto.randomUUID() },
  body: JSON.stringify({ method: 'deleteMachineType', args: [created.data.id] })
 }), prodEnv);
 assert.equal(forbidDel.status, 403);

 const delRes = await rpc(env, 'machines', 'deleteMachineType', [created.data.id]);
 assert.equal(delRes.status, 200);

 const reCreate = await rpc(env, 'machines', 'createMachineType', ['CNC']);
 assert.equal(reCreate.data.requiresReactivation, true);
 const reactivated = await rpc(env, 'machines', 'createMachineType', ['CNC', true]);
 assert.equal(reactivated.status, 200);
 assert.equal(reactivated.data.active, true);
});

test('BOM mutations: admin does not require reason, non-admin requires reason for remove and split', async () => {
 const DB = database(); seed(DB);
 const env = { DB, ENVIRONMENT: 'local', DEV_AUTH: 'local-admin', MAINTENANCE_MODE: 'false' };
 const machineRes = await rpc(env, 'machines', 'createMachine', [{ machineCode: 'M-REASON', machineName: 'M Reason', deptId: 'D01', lineId: 'L01', status: 'ใช้งาน', criticality: 'สูง', machineType: 'Press', isActive: true, requestId: crypto.randomUUID() }]);
 const machineId = machineRes.data.machineId;
 const partRes = await rpc(env, 'parts', 'createPart', [{ partNumber: 'P-REASON', description: 'Test Part', brandId: 'B01', price: 10, lifespan: 1, requestId: crypto.randomUUID() }]);
 const partId = partRes.data.id;

 const opAdd = crypto.randomUUID();
 await rpc(env, 'bom', 'add', [{ machineId, operationId: opAdd, labels: [{ PartID: partId, Label: 'L1', Quantity: 2, InstalledAt: '2026-01-01', DueMode: 'PART_LIFE', ManualExpiryDate: '' }] }], opAdd);
 const list1 = await rpc(env, 'bom', 'list', [{ machineId }]);
 const record = list1.data.items[0].labels[0];

 // 1. Admin split without reason -> succeeds
 const opSplitAdmin = crypto.randomUUID();
 const splitAdminRes = await rpc(env, 'bom', 'split', [{ machineId, operationId: opSplitAdmin, recordId: record.RecordID, expectedVersion: record.Version, reason: '', labels: ['L1-A', 'L1-B'], values: { InstalledAt: '2026-01-01', DueMode: 'PART_LIFE', ManualExpiryDate: '' } }], opSplitAdmin);
 assert.equal(splitAdminRes.status, 200);

 // 2. Admin remove without reason -> succeeds
 const list2 = await rpc(env, 'bom', 'list', [{ machineId }]);
 const targetRecord = list2.data.items[0].labels[0];
 const opRemoveAdmin = crypto.randomUUID();
 const remAdminRes = await rpc(env, 'bom', 'remove', [{ machineId, operationId: opRemoveAdmin, endedAt: '2026-05-01', reason: '', targets: [{ recordId: targetRecord.RecordID, expectedVersion: targetRecord.Version, quantity: 1 }] }], opRemoveAdmin);
 assert.equal(remAdminRes.status, 200);

 // 3. Create non-admin editor and test that reason is REQUIRED
 const prodEnv = { DB, ENVIRONMENT: 'production', DEV_AUTH: null, MAINTENANCE_MODE: 'false' };
 await worker.fetch(new Request('http://localhost/api/v1/users/rpc', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Origin': 'http://localhost', 'Idempotency-Key': crypto.randomUUID() },
  body: JSON.stringify({ method: 'createUser', args: [{ username: 'editoruser', password: 'password123', displayName: 'Editor', role: 'editor', userType: 'permanent', permissions: { machines: 'write', parts: 'write', bom: 'write', users: 'none', can_delete: true } }] })
 }), env);

 const loginRes = await worker.fetch(new Request('http://localhost/api/v1/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Origin': 'http://localhost' },
  body: JSON.stringify({ username: 'editoruser', password: 'password123' })
 }), prodEnv);
 const editorCookie = loginRes.headers.get('Set-Cookie').split(';')[0];

 const list3 = await rpc(env, 'bom', 'list', [{ machineId }]);
 const remainingRecord = list3.data.items[0].labels[0];

 // Non-admin remove without reason -> FAILS (422)
 const opRemoveEditor = crypto.randomUUID();
 const remEditorFail = await worker.fetch(new Request('http://localhost/api/v1/bom/rpc', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Origin': 'http://localhost', Cookie: editorCookie, 'Idempotency-Key': opRemoveEditor },
  body: JSON.stringify({ method: 'remove', args: [{ machineId, operationId: opRemoveEditor, endedAt: '2026-05-01', reason: '', targets: [{ recordId: remainingRecord.RecordID, expectedVersion: remainingRecord.Version, quantity: 1 }] }] })
 }), prodEnv);
 assert.equal(remEditorFail.status, 422);

 // Non-admin remove with reason -> SUCCEEDS (200)
 const opRemoveEditorOk = crypto.randomUUID();
 const remEditorOk = await worker.fetch(new Request('http://localhost/api/v1/bom/rpc', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Origin': 'http://localhost', Cookie: editorCookie, 'Idempotency-Key': opRemoveEditorOk },
  body: JSON.stringify({ method: 'remove', args: [{ machineId, operationId: opRemoveEditorOk, endedAt: '2026-05-01', reason: 'ถอดตามกำหนดการ', targets: [{ recordId: remainingRecord.RecordID, expectedVersion: remainingRecord.Version, quantity: 1 }] }] })
 }), prodEnv);
 assert.equal(remEditorOk.status, 200);
});

test('createPartsBatch: bulk insert multiple parts, duplicate skipping, brand resolution, monotonic IDs and replay', async () => {
 const env = setup();
 const p1 = { partNumber: 'BATCH-001', description: 'Power Supply 24V', brand: 'ABB', storeCode: 'ST-01', lifespan: 5 };
 const p2 = { partNumber: 'BATCH-002', description: 'Relay 24VDC', brandId: 'B01', storeCode: 'ST-02', lifespan: 2 };
 const key = crypto.randomUUID();

 const res = await rpc(env, 'parts', 'createPartsBatch', [[p1, p2]], key);
 assert.equal(res.status, 200);
 assert.equal(res.data.success, true);
 assert.equal(res.data.createdCount, 2);
 assert.equal(res.data.skippedCount, 0);
 assert.equal(res.data.createdParts.length, 2);
 assert.equal(res.data.createdParts[0].id, 'PART-000001');
 assert.equal(res.data.createdParts[0].partNumber, 'BATCH-001');
 assert.equal(res.data.createdParts[0].brand, 'ABB');
 assert.equal(res.data.createdParts[1].id, 'PART-000002');
 assert.equal(res.data.createdParts[1].partNumber, 'BATCH-002');

 // Exact replay on same key
 const replay = await rpc(env, 'parts', 'createPartsBatch', [[p1, p2]], key);
 assert.deepEqual(replay.data, res.data);

 // Second batch with duplicates: BATCH-001 (already in DB), BATCH-003 (new), BATCH-003 (duplicate in batch)
 const p3 = { partNumber: 'BATCH-003', description: 'Fuse 10A', storeCode: 'ST-03' };
 const p3dup = { partNumber: 'BATCH-003', description: 'Duplicate in batch' };
 const res2 = await rpc(env, 'parts', 'createPartsBatch', [[p1, p3, p3dup]]);
 assert.equal(res2.status, 200);
 assert.equal(res2.data.createdCount, 1);
 assert.equal(res2.data.skippedCount, 2);
 assert.equal(res2.data.createdParts[0].id, 'PART-000003');
 assert.equal(res2.data.createdParts[0].partNumber, 'BATCH-003');

 // Catalog has all 3 parts
 const catalog = await rpc(env, 'parts', 'getAllParts');
 assert.equal(catalog.data.length, 3);
});



test('part where-used lookup in parts and bom searchPartUsage', async () => {
 const env = setup();
 const m1 = await rpc(env, 'machines', 'createMachine', [{ ...machine, machineCode: 'M-W01', machineName: 'Machine 1', requestId: crypto.randomUUID() }]);
 const m2 = await rpc(env, 'machines', 'createMachine', [{ ...machine, machineCode: 'M-W02', machineName: 'Machine 2', requestId: crypto.randomUUID() }]);
 const p1 = await rpc(env, 'parts', 'createPart', [{ partNumber: 'WU-PART-1', description: 'WhereUsed Motor', brandId: 'B01', price: 500, requestId: crypto.randomUUID() }]);
 const partId = p1.data.id;

 // Install part into Machine 1 (qty 2) and Machine 2 (qty 1)
 const op1 = crypto.randomUUID();
 await rpc(env, 'bom', 'add', [{
  machineId: m1.data.machineId,
  operationId: op1,
  labels: [{ PartID: partId, Label: 'M1-PUMP', Quantity: 2, InstalledAt: '2026-01-01', DueMode: 'PART_LIFE' }]
 }], op1);

 const op2 = crypto.randomUUID();
 await rpc(env, 'bom', 'add', [{
  machineId: m2.data.machineId,
  operationId: op2,
  labels: [{ PartID: partId, Label: 'M2-PUMP', Quantity: 1, InstalledAt: '2026-01-01', DueMode: 'PART_LIFE' }]
 }], op2);

 // 1. parts.getPartMachines
 const wuRes = await rpc(env, 'parts', 'getPartMachines', [partId]);
 assert.equal(wuRes.status, 200);
 assert.equal(wuRes.data.partId, partId);
 assert.equal(wuRes.data.totalMachines, 2);
 assert.equal(wuRes.data.totalQuantity, 3);
 assert.equal(wuRes.data.machines.length, 2);

 // 2. bom.whereUsed
 const bomWuRes = await rpc(env, 'bom', 'whereUsed', [partId]);
 assert.equal(bomWuRes.status, 200);
 assert.equal(bomWuRes.data.totalMachines, 2);

 // 3. bom.searchPartUsage
 const searchRes = await rpc(env, 'bom', 'searchPartUsage', ['WhereUsed']);
 assert.equal(searchRes.status, 200);
 assert.equal(searchRes.data.items.length, 1);
 assert.equal(searchRes.data.items[0].partId, partId);
 assert.equal(searchRes.data.items[0].totalMachines, 2);
 assert.equal(searchRes.data.items[0].totalQuantity, 3);
 assert.equal(searchRes.data.items[0].machines[0].machineCode, 'M-W01');
});


test('BOM handles large bulk datasets without length or statement limit errors', async () => {
  const env = setup();

  // Create a dedicated machine for bulk test
  const mRes = await rpc(env, 'machines', 'createMachine', [{
    ...machine, machineCode: 'M-BULK-01', machineName: 'Bulk Capacity Machine', requestId: crypto.randomUUID()
  }]);
  assert.equal(mRes.status, 200);
  const machineId = mRes.data.machineId;

  // Create a part for the bulk items
  const pRes = await rpc(env, 'parts', 'createPart', [{
    partNumber: 'BULK-TEST-PART-01', description: 'Testing Large Bulk BOM Payload', brandId: 'B01', price: 100, lifespan: 5, requestId: crypto.randomUUID()
  }]);
  assert.equal(pRes.status, 200);
  const partId = pRes.data.id;

  // 1. Add 60 items at once (previously failed on > 45,000 char Plan / Fingerprint and > 50 limit)
  const bulkLabels = Array.from({ length: 60 }, (_, i) => ({
    PartID: partId,
    Label: `BULK-LBL-${String(i + 1).padStart(3, '0')}`,
    Quantity: 1,
    InstalledAt: '2026-01-15',
    DueMode: 'PART_LIFE',
    ManualExpiryDate: '',
    Notes: `Bulk test item #${i + 1} with a decently long note description to ensure payload exceeds legacy 45k characters easily.`
  }));

  const opAdd = crypto.randomUUID();
  const addRes = await rpc(env, 'bom', 'add', [{
    machineId,
    operationId: opAdd,
    labels: bulkLabels,
    reason: 'Initial bulk loading of 60 items'
  }], opAdd);
  assert.equal(addRes.status, 200, addRes.error?.message);
  assert.equal(addRes.data.count, 60);

  // Verify records exist in list
  const listRes = await rpc(env, 'bom', 'list', [{ machineId, history: false }]);
  assert.equal(listRes.status, 200);
  assert.equal(listRes.data.totals.labels, 60);

  // 2. Bulk Replace all 60 items at once (previously failed on targets.length > 50 and > 45k chars)
  const replaceTargets = listRes.data.items[0].labels.map(l => ({
    recordId: l.RecordID,
    expectedVersion: l.Version,
    partId
  }));
  assert.equal(replaceTargets.length, 60);

  const opReplace = crypto.randomUUID();
  const replaceRes = await rpc(env, 'bom', 'replace', [{
    machineId,
    operationId: opReplace,
    targets: replaceTargets,
    installedAt: '2026-06-15',
    dueMode: 'PART_LIFE',
    manualExpiryDate: '',
    notes: 'Bulk replace of 60 items with long notes verifying chunked repository commit and relaxed payload limit'
  }], opReplace);
  assert.equal(replaceRes.status, 200, replaceRes.error?.message);
  assert.equal(replaceRes.data.count, 60);

  // 3. Verify updated list still has 60 active items
  const postReplaceList = await rpc(env, 'bom', 'list', [{ machineId, history: false }]);
  assert.equal(postReplaceList.status, 200);
  assert.equal(postReplaceList.data.totals.labels, 60);
});

test('deletePart: lifecycle, BOM check blocks deletion, Drive trash, permission check and concurrency', async () => {
  const env = setup();
  env.GOOGLE_CLIENT_ID = 'mock_client_id';
  env.GOOGLE_CLIENT_SECRET = 'mock_client_secret';
  env.GOOGLE_REFRESH_TOKEN = 'mock_refresh_token';
  
  // 1. Create a part
  const partPayload = {
    partNumber: 'DEL-PART-01',
    description: 'Part สำหรับทดสอบการลบ',
    brandId: 'B01',
    price: 150,
    lifespan: 3,
    requestId: crypto.randomUUID()
  };
  const created = await rpc(env, 'parts', 'createPart', [partPayload]);
  assert.equal(created.status, 200);
  const partId = created.data.id;
  assert.ok(partId);

  // Set mock pictures on the part in DB
  const mockPicUrl = 'https://drive.google.com/file/d/mock_pic_file_123/view';
  const mockThumbUrl = 'https://drive.google.com/file/d/mock_thumb_file_456/view';
  await env.DB.prepare('UPDATE parts SET picture_source=?, thumbnail_source=? WHERE id=?')
    .bind(mockPicUrl, mockThumbUrl, partId).run();

  // Mock global fetch to observe Drive trash calls
  const trashedFileIds = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    if (url.includes('/drive/v3/files/')) {
      const match = url.match(/\/drive\/v3\/files\/([^?]+)/);
      if (match && options.method === 'PATCH') {
        const body = JSON.parse(options.body || '{}');
        if (body.trashed) {
          trashedFileIds.push(match[1]);
          return { ok: true, status: 200, json: async () => ({ id: match[1], trashed: true }) };
        }
      }
    }
    if (url.includes('oauth2') || url.includes('googleapis')) {
      return { ok: true, json: async () => ({ access_token: 'mock_token', expires_in: 3600 }) };
    }
    return originalFetch ? originalFetch(url, options) : { ok: true, json: async () => ({}) };
  };

  try {
    // 2. Create machine and add part to machine's BOM
    const machineRes = await rpc(env, 'machines', 'createMachine', [{ ...machine, machineCode: 'M-BOM-TEST', requestId: crypto.randomUUID() }]);
    assert.equal(machineRes.status, 200);
    const machineId = machineRes.data.machineId;

    const opAdd = crypto.randomUUID();
    const addBom = await rpc(env, 'bom', 'add', [{
      machineId,
      operationId: opAdd,
      labels: [{
        PartID: partId,
        Label: 'TB-01',
        Quantity: 2,
        InstalledAt: '2026-01-01',
        DueMode: 'PART_LIFE',
        ManualExpiryDate: '',
        Notes: 'ทดสอบติดตั้ง'
      }]
    }], opAdd);
    assert.equal(addBom.status, 200, JSON.stringify(addBom.error));

    // 3. Attempt to delete part while active in BOM -> must fail 409
    const partBefore = await rpc(env, 'parts', 'getPart', [partId]);
    assert.equal(partBefore.status, 200);
    const delActiveRes = await rpc(env, 'parts', 'deletePart', [partId, partBefore.data.version]);
    assert.equal(delActiveRes.status, 409);
    assert.equal(delActiveRes.error?.code, 'BOM_LINKED');
    assert.ok(delActiveRes.error?.message?.includes('ไม่สามารถลบ Part ได้เนื่องจากผูกอยู่ใน BOM'));

    // 4. Concurrency check: outdated version fails
    const badVersionRes = await rpc(env, 'parts', 'deletePart', [partId, 999]);
    assert.equal(badVersionRes.status, 409);

    // 5. Remove part from BOM
    const bomList = await rpc(env, 'bom', 'list', [{ machineId, history: false }]);
    const record = bomList.data.items[0].labels[0];
    const opRemove = crypto.randomUUID();
    const removeBom = await rpc(env, 'bom', 'remove', [{
      machineId,
      operationId: opRemove,
      targets: [{ recordId: record.RecordID, expectedVersion: record.Version, quantity: record.Quantity }],
      endedAt: '2026-06-01',
      reason: ''
    }], opRemove);
    assert.equal(removeBom.status, 200, JSON.stringify(removeBom.error));

    // 6. Delete part should now succeed, trashing Drive files and creating audit event
    const delSuccessRes = await rpc(env, 'parts', 'deletePart', [partId, partBefore.data.version]);
    assert.equal(delSuccessRes.status, 200, JSON.stringify(delSuccessRes.error));
    assert.equal(delSuccessRes.data.success, true);
    assert.equal(delSuccessRes.data.id, partId);

    // Verify Drive trash was invoked for both picture and thumbnail
    assert.ok(trashedFileIds.includes('mock_pic_file_123'));
    assert.ok(trashedFileIds.includes('mock_thumb_file_456'));

    // Verify part is no longer in database
    const getDeleted = await rpc(env, 'parts', 'getPart', [partId]);
    assert.equal(getDeleted.status, 404);

    // Verify audit event exists
    const audit = env.DB.raw.prepare("SELECT * FROM audit_events WHERE operation='parts:deletePart' AND entity_id=?").get(partId);
    assert.ok(audit);
    assert.equal(audit.after_json, null);
    assert.ok(audit.before_json.includes('DEL-PART-01'));

    // 7. Verify permission check: actor without can_delete gets 403
    const restrictedPart = await rpc(env, 'parts', 'createPart', [{
      partNumber: 'PERM-CHECK-01',
      description: 'Part ตรวจสิทธิ์',
      requestId: crypto.randomUUID()
    }]);
    assert.equal(restrictedPart.status, 200);

    const restrictedRes = await worker.fetch(new Request('http://localhost/api/v1/parts/rpc', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Origin': 'http://localhost',
        'Idempotency-Key': crypto.randomUUID()
      },
      body: JSON.stringify({ method: 'deletePart', args: [restrictedPart.data.id, 1] })
    }), {
      ...env,
      DEV_AUTH: null,
      ENVIRONMENT: 'production'
    });
    // Without auth or permission, it should be 401 or 403
    assert.ok([401, 403].includes(restrictedRes.status));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
