import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { database, seed } from './db.mjs';
import {
  getPMReferences,
  getPMInitialData,
  getPMCycleData,
  getPMCycleExportData,
  savePMCycleOrders,
  listPMOverview
} from '../src/pm-service.js';
import { savePRItem } from '../src/pr-service.js';

function createD1LikeDb(db) {
  const wrap = (sql, args = []) => {
    const isSelect = /^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql);
    return {
      bind: (...values) => wrap(sql, values),
      async first(column) {
        const row = db.raw.prepare(sql).get(...args);
        return row ? (column ? row[column] : { ...row }) : null;
      },
      async all() {
        return { results: db.raw.prepare(sql).all(...args).map(r => ({ ...r })) };
      },
      async run() {
        const r = db.raw.prepare(sql).run(...args);
        return { success: true, meta: { changes: Number(r.changes) } };
      },
      _isSelect: isSelect
    };
  };

  return {
    prepare: sql => wrap(sql),
    async batch(statements) {
      db.raw.exec('BEGIN');
      try {
        const out = [];
        for (const s of statements) {
          out.push(s._isSelect ? await s.all() : await s.run());
        }
        db.raw.exec('COMMIT');
        return out;
      } catch (e) {
        db.raw.exec('ROLLBACK');
        throw e;
      }
    },
    raw: db.raw
  };
}

test('PM Orders service: lifecycle, validation, and machine orders', async () => {
  const baseDb = database();
  seed(baseDb);
  // Verify new performance index migration applies cleanly
  baseDb.raw.exec(
    readFileSync(new URL('../migrations/0019_pm_perf_indexes.sql', import.meta.url), 'utf8')
  );
  const db = createD1LikeDb(baseDb);

  // Seed a second department/line for filtering checks
  db.raw.exec(`
    INSERT INTO departments VALUES ('D02', 'คลังสินค้า', 1);
    INSERT INTO lines VALUES ('L02', 'D02', 'ไลน์ 2', 1, '');
  `);

  // Seed machines in L01
  db.raw.exec(`
    INSERT INTO machines (
      id, code, normalized_code, name, department_id, line_id,
      criticality, status, created_at, created_by, updated_at, updated_by, is_active, version, request_id
    ) VALUES 
      ('M01', 'RB2', 'rb2', 'ROBOT PALLETZER', 'D01', 'L01', 'สูง', 'ใช้งาน', '2026-01-01', 'sys', '2026-01-01', 'sys', 1, 1, 'r1'),
      ('M02', 'AP301', 'ap301', 'Auto Packing 301', 'D01', 'L01', 'กลาง', 'ใช้งาน', '2026-01-01', 'sys', '2026-01-01', 'sys', 1, 1, 'r2'),
      ('M03', 'AP302', 'ap302', 'Auto Packing 302', 'D01', 'L01', 'กลาง', 'ใช้งาน', '2026-01-01', 'sys', '2026-01-01', 'sys', 1, 1, 'r3'),
      ('M04', 'MX1000', 'mx1000', 'MAXI : Center', 'D01', 'L01', 'สูง', 'ใช้งาน', '2026-01-01', 'sys', '2026-01-01', 'sys', 1, 1, 'r4');
  `);

  const env = { DB: db, MAINTENANCE_MODE: 'false' };
  const actor = { id: 'test-admin', username: 'admin', role: 'admin' };

  // 1. Get references (default includes machines; includeMachines: false skips machines)
  const refs = await getPMReferences(env);
  assert.ok(refs.departments.length >= 2);
  assert.ok(refs.lines.length >= 2);
  assert.equal(refs.machines.length, 4);

  const slimRefs = await getPMReferences(env, { includeMachines: false });
  assert.equal(slimRefs.departments.length, refs.departments.length);
  assert.equal(slimRefs.lines.length, refs.lines.length);
  assert.deepEqual(slimRefs.machines, []);

  // 2. Fetch cycle data when no cycle has been saved yet
  const initData = await getPMCycleData(env, { lineId: 'L01', year: 2026, roundNo: 1 });
  assert.equal(initData.lineId, 'L01');
  assert.equal(initData.year, 2026);
  assert.equal(initData.roundNo, 1);
  assert.equal(initData.machines.length, 4);
  const codes = initData.machines.map(m => m.machineCode);
  assert.ok(codes.includes('RB2'));
  assert.ok(codes.includes('AP301'));
  assert.equal(initData.yearRounds.length, 5); // 5 rounds maximum per year

  // 3. Validation: round number must be 1 to 5
  await assert.rejects(
    async () => getPMCycleData(env, { lineId: 'L01', year: 2026, roundNo: 6 }),
    /รอบ PM ต้องอยู่ระหว่าง 1 ถึง 5/
  );

  // 4. Save orders and budgets for Round 1 (leave M04 orderNo empty to test targetMonth fallback)
  const saveRes = await savePMCycleOrders(env, actor, {
    lineId: 'L01',
    year: 2026,
    roundNo: 1,
    targetMonth: '2026-10',
    orders: [
      { machineId: 'M01', orderNo: '13110001', budgetAmount: 50000 },
      { machineId: 'M02', orderNo: '13110002', budgetAmount: 25000 },
      { machineId: 'M03', orderNo: '13110003', budgetAmount: 10000 },
      { machineId: 'M04', orderNo: '', budgetAmount: 5000 }
    ]
  });
  assert.equal(saveRes.success, true);
  assert.equal(saveRes.savedCount, 4);

  // Insert expenses:
  // - EXP-TEST-1: matches M01 by order_no 13110001 (2500)
  // - EXP-TEST-2: matches M04 by both machine_id and machine_code in 2026-10 (800, must NOT double-count)
  // - EXP-TEST-3: matches M04 by case-insensitive machine_code in 2026-10 (200)
  // - EXP-TEST-4: matches M04 but in 2026-11 (must NOT be included)
  db.raw.exec(`
    INSERT INTO pm_expenses (
      id, plant, gl_account, cost_center, machine_code, machine_id, department_id, line_id,
      pm_order_no, doc_date, doc_no, movement_type, material_no, description, quantity, uom,
      unit_price, amount, currency, order_type, po_no, functional_loc, work_center, notes,
      imported_at, imported_by, created_at, created_by, updated_at, updated_by
    ) VALUES
      (
        'EXP-TEST-1', '1200', 'GL01', 'CC01', 'RB2', 'M01', 'D01', 'L01',
        '13110001', '2026-10-05', 'DOC01', '261', 'MAT01', 'Bearing 6205', 2, 'EA',
        1250, 2500, 'THB', '1PMO', '', 'L01-RB2', '', '',
        '2026-10-12', 'sys', '2026-10-12', 'sys', '2026-10-12', 'sys'
      ),
      (
        'EXP-TEST-2', '1200', 'GL01', 'CC01', 'MX1000', 'M04', 'D01', 'L01',
        '', '2026-10-01', 'DOC02', '261', 'MAT02', 'Seal Kit', 1, 'SET',
        800, 800, 'THB', '1PMO', '', 'L01-MX1000', '', '',
        '2026-10-12', 'sys', '2026-10-12', 'sys', '2026-10-12', 'sys'
      ),
      (
        'EXP-TEST-3', '1200', 'GL01', 'CC01', 'mx1000', NULL, 'D01', 'L01',
        '', '2026-10-31', 'DOC03', '261', 'MAT03', 'O-Ring', 2, 'EA',
        100, 200, 'THB', '1PMO', '', 'L01-MX1000', '', '',
        '2026-10-31', 'sys', '2026-10-31', 'sys', '2026-10-31', 'sys'
      ),
      (
        'EXP-TEST-4', '1200', 'GL01', 'CC01', 'MX1000', 'M04', 'D01', 'L01',
        '', '2026-11-01', 'DOC04', '261', 'MAT04', 'Next Month Part', 1, 'EA',
        999, 999, 'THB', '1PMO', '', 'L01-MX1000', '', '',
        '2026-11-01', 'sys', '2026-11-01', 'sys', '2026-11-01', 'sys'
      );
  `);

  // 5. Fetch after save
  const savedData = await getPMCycleData(env, { lineId: 'L01', year: 2026, roundNo: 1 });
  assert.equal(savedData.targetMonth, '2026-10');
  const m1 = savedData.machines.find(m => m.machineCode === 'RB2');
  assert.equal(m1.orderNo, '13110001');
  assert.equal(m1.budgetAmount, 50000);
  assert.equal(m1.usedAmount, 2500); // from pm_expenses by order_no
  assert.equal(m1.isFilled, true);

  const m4 = savedData.machines.find(m => m.machineCode === 'MX1000');
  assert.equal(m4.orderNo, '');
  assert.equal(m4.usedAmount, 1000); // 800 + 200 from targetMonth fallback, no double-count, excludes 2026-11
  assert.equal(m4.isFilled, false);

  // Round 1 is now marked as existing with 3 filled orders
  const r1Summary = savedData.yearRounds.find(r => r.roundNo === 1);
  assert.equal(r1Summary.exists, true);
  assert.equal(r1Summary.filledCount, 3);

  // 6. Test overview matrix
  const overview = await listPMOverview(env, { year: 2026 });
  assert.equal(overview.year, 2026);
  assert.ok(overview.overview.length >= 2);
  const l01Overview = overview.overview.find(o => o.lineId === 'L01');
  assert.ok(l01Overview);
  assert.equal(l01Overview.totalMachines, 4);
  assert.equal(l01Overview.rounds[0].filledCount, 3);
  assert.equal(l01Overview.rounds[0].isComplete, false);

  // Filtered overview
  const d01Overview = await listPMOverview(env, { year: 2026, deptId: 'D01' });
  assert.equal(d01Overview.overview.length, 1);
  assert.equal(d01Overview.overview[0].deptId, 'D01');

  // 7. Test bootstrap (getPMInitialData)
  const initial = await getPMInitialData(env, { year: 2026 });
  assert.equal(initial.year, 2026);
  assert.deepEqual(initial.departments, refs.departments);
  assert.deepEqual(initial.lines, refs.lines);
  assert.deepEqual(initial.overview, overview.overview);

  // Bootstrap with deptId filter keeps all reference lines but filters overview
  const initialFiltered = await getPMInitialData(env, { year: 2026, deptId: 'D01' });
  assert.equal(initialFiltered.lines.length, refs.lines.length);
  assert.deepEqual(initialFiltered.overview, d01Overview.overview);

  // 8. Test export data (getPMCycleExportData)
  const exportData = await getPMCycleExportData(env, { lineId: 'L01', year: 2026, roundNo: 1 });
  assert.equal(exportData.lineId, 'L01');
  assert.equal(exportData.year, 2026);
  assert.equal(exportData.roundNo, 1);
  assert.equal(exportData.targetMonth, '2026-10');
  assert.equal(exportData.summary.length, 4);

  const s1 = exportData.summary.find(s => s.machineCode === 'RB2');
  assert.equal(s1.orderNo, '13110001');
  assert.equal(s1.budgetAmount, 50000);
  assert.equal(s1.usedAmount, 2500);
  assert.ok(s1.roundLabel.includes('1/5'));

  const s4 = exportData.summary.find(s => s.machineCode === 'MX1000');
  assert.equal(s4.orderNo, '');
  assert.equal(s4.usedAmount, 1000);

  // Expense items: 1 from order_no (EXP-TEST-1) + 2 from targetMonth fallback (EXP-TEST-2, EXP-TEST-3)
  // No duplicate for EXP-TEST-2 and excludes EXP-TEST-4 (2026-11)
  assert.equal(exportData.expenseItems.length, 3);
  const expDocs = exportData.expenseItems.map(i => i.docNo);
  assert.deepEqual(expDocs, ['DOC02', 'DOC03', 'DOC01']); // sorted by machine order (MX1000 before RB2 alphabetically), then doc_date ASC

  const exp1 = exportData.expenseItems.find(i => i.docNo === 'DOC01');
  assert.equal(exp1.machineId, 'M01');
  assert.equal(exp1.machineCode, 'RB2');
  assert.equal(exp1.orderNo, '13110001');
  assert.equal(exp1.amount, 2500);

  const exp2 = exportData.expenseItems.find(i => i.docNo === 'DOC02');
  assert.equal(exp2.machineId, 'M04');
  assert.equal(exp2.machineCode, 'MX1000');
  assert.equal(exp2.orderNo, '');
  assert.equal(exp2.amount, 800);

  const exp3 = exportData.expenseItems.find(i => i.docNo === 'DOC03');
  assert.equal(exp3.machineId, 'M04');
  assert.equal(exp3.machineCode, 'MX1000');
  assert.equal(exp3.amount, 200);
});

test('PM Orders service: plannedCount and plannedAmount aggregation from pr_tracker_items', async () => {
  const baseDb = database();
  seed(baseDb);
  const db = createD1LikeDb(baseDb);

  db.raw.exec(`
    INSERT INTO machines (
      id, code, normalized_code, name, department_id, line_id,
      criticality, status, created_at, created_by, updated_at, updated_by, is_active, version, request_id
    ) VALUES
      ('M01', 'RB2', 'rb2', 'ROBOT PALLETZER', 'D01', 'L01', 'สูง', 'ใช้งาน', '2026-01-01', 'sys', '2026-01-01', 'sys', 1, 1, 'r1'),
      ('M02', 'AP301', 'ap301', 'Auto Packing 301', 'D01', 'L01', 'กลาง', 'ใช้งาน', '2026-01-01', 'sys', '2026-01-01', 'sys', 1, 1, 'r2'),
      ('M04', 'MX1000', 'mx1000', 'MAXI : Center', 'D01', 'L01', 'สูง', 'ใช้งาน', '2026-01-01', 'sys', '2026-01-01', 'sys', 1, 1, 'r4');
  `);

  const env = { DB: db, MAINTENANCE_MODE: 'false' };
  const actor = { id: 'test-admin', username: 'admin', role: 'admin' };

  await savePMCycleOrders(env, actor, {
    lineId: 'L01',
    year: 2026,
    roundNo: 1,
    targetMonth: '2026-10',
    orders: [
      { machineId: 'M01', orderNo: '13118513', budgetAmount: 50000 },
      { machineId: 'M02', orderNo: '13118514', budgetAmount: 25000 },
      { machineId: 'M04', orderNo: '', budgetAmount: 10000 }
    ]
  });

  const today = new Date().toISOString().slice(0, 10);

  // Seed pr_tracker_items directly to test filtering:
  // - M01 (orderNo 13118513):
  //   * PRT-P1: is_archived=2, qty=2, price=1500 => 3000 (INCLUDED)
  //   * PRT-P2: is_archived=2, qty=3, price=NULL => 0 amount, still counts (INCLUDED)
  //   * PRT-INBOX: is_archived=0, same orderNo => IGNORED
  //   * PRT-ARCH: is_archived=1, same orderNo => IGNORED
  //   * PRT-OTHER-ROUND: is_archived=2, same machine M01 but different orderNo 99999999 => IGNORED
  // - M04 (empty orderNo):
  //   * PRT-EMPTY-1: is_archived=2, empty order_no, machine_id='M04', qty=4, price=250 => 1000 (INCLUDED)
  //   * PRT-EMPTY-WITH-ORDER: is_archived=2, non-empty order_no='13999999', machine_id='M04' => IGNORED
  //   * PRT-EMPTY-INBOX: is_archived=0, empty order_no, machine_id='M04' => IGNORED
  db.raw.exec(`
    INSERT INTO pr_tracker_items (
      id, created_date, doc_type, doc_no, department_id, line_id, machine_id, machine_code,
      order_no, description, qty, unit, price, po_no, delivery_date,
      is_archived, archived_at, archived_by, notes, created_at, created_by, updated_at, updated_by
    ) VALUES
      ('PRT-P1', '${today}', 'PR', '', 'D01', 'L01', 'M01', 'RB2', ' 13118513 ', 'Bearing', 2, 'ชิ้น', 1500, '', '', 2, NULL, '', '', '${today}', 'sys', '${today}', 'sys'),
      ('PRT-P2', '${today}', 'STORE', '', 'D01', 'L01', 'M01', 'RB2', '13118513', 'Grease', 3, 'กระป๋อง', NULL, '', '', 2, NULL, '', '', '${today}', 'sys', '${today}', 'sys'),
      ('PRT-INBOX', '${today}', 'PR', 'PR01', 'D01', 'L01', 'M01', 'RB2', '13118513', 'Inbox Item', 1, 'ชิ้น', 9999, '', '', 0, NULL, '', '', '${today}', 'sys', '${today}', 'sys'),
      ('PRT-ARCH', '${today}', 'PR', 'PR02', 'D01', 'L01', 'M01', 'RB2', '13118513', 'Archive Item', 1, 'ชิ้น', 8888, '', '', 1, '${today}', 'sys', '', '${today}', 'sys', '${today}', 'sys'),
      ('PRT-OTHER-ROUND', '${today}', 'PR', '', 'D01', 'L01', 'M01', 'RB2', '99999999', 'Other Round Part', 5, 'ชิ้น', 1000, '', '', 2, NULL, '', '', '${today}', 'sys', '${today}', 'sys'),
      ('PRT-EMPTY-1', '${today}', 'PR', '', 'D01', 'L01', 'M04', 'MX1000', '', 'Seal Kit', 4, 'ชุด', 250, '', '', 2, NULL, '', '', '${today}', 'sys', '${today}', 'sys'),
      ('PRT-EMPTY-WITH-ORDER', '${today}', 'PR', '', 'D01', 'L01', 'M04', 'MX1000', '13999999', 'Other Order On M04', 1, 'ชุด', 777, '', '', 2, NULL, '', '', '${today}', 'sys', '${today}', 'sys'),
      ('PRT-EMPTY-INBOX', '${today}', 'PR', '', 'D01', 'L01', 'M04', 'MX1000', '', 'Inbox On M04', 1, 'ชุด', 666, '', '', 0, NULL, '', '', '${today}', 'sys', '${today}', 'sys');
  `);

  const beforeSave = await getPMCycleData(env, { lineId: 'L01', year: 2026, roundNo: 1 });
  const m1Before = beforeSave.machines.find(m => m.machineId === 'M01');
  const m2Before = beforeSave.machines.find(m => m.machineId === 'M02');
  const m4Before = beforeSave.machines.find(m => m.machineId === 'M04');

  assert.equal(m1Before.plannedCount, 2);
  assert.equal(m1Before.plannedAmount, 3000);
  assert.equal(m2Before.plannedCount, 0);
  assert.equal(m2Before.plannedAmount, 0);
  assert.equal(m4Before.plannedCount, 1);
  assert.equal(m4Before.plannedAmount, 1000);

  // Create a planned item via savePRItem with isPlanning: true and PM Order context
  const created = await savePRItem(env, actor, {
    createdDate: today,
    docType: 'PR',
    departmentId: 'D01',
    lineId: 'L01',
    machineId: 'M01',
    machineCode: 'RB2',
    orderNo: '13118513',
    description: 'Servo Belt PM R1',
    qty: 2,
    unit: 'เส้น',
    price: 750,
    isPlanning: true,
    moveToInbox: false
  });
  assert.equal(created.success, true);

  const persistedRow = await env.DB.prepare(
    'SELECT is_archived, order_no, machine_id, machine_code, department_id, line_id FROM pr_tracker_items WHERE id = ?'
  ).bind(created.id).first();
  assert.equal(persistedRow.is_archived, 2);
  assert.equal(persistedRow.order_no, '13118513');
  assert.equal(persistedRow.machine_id, 'M01');
  assert.equal(persistedRow.machine_code, 'RB2');
  assert.equal(persistedRow.department_id, 'D01');
  assert.equal(persistedRow.line_id, 'L01');

  // Verify immediately reflected in getPMCycleData
  const afterSave = await getPMCycleData(env, { lineId: 'L01', year: 2026, roundNo: 1 });
  const m1After = afterSave.machines.find(m => m.machineId === 'M01');
  assert.equal(m1After.plannedCount, 3);
  assert.equal(m1After.plannedAmount, 4500);

  // Graceful degradation when pr_tracker_items table does not exist
  db.raw.exec('DROP TABLE pr_tracker_items;');
  const degraded = await getPMCycleData(env, { lineId: 'L01', year: 2026, roundNo: 1 });
  const m1Degraded = degraded.machines.find(m => m.machineId === 'M01');
  assert.equal(m1Degraded.plannedCount, 0);
  assert.equal(m1Degraded.plannedAmount, 0);
});
