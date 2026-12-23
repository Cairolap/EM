import {fail} from './errors.js';
import {authorizeWrite} from './auth.js';

function mapDepartments(rows) {
  return (rows || []).map(d => ({
    deptId: d.id,
    deptName: d.name
  }));
}

function mapLines(rows) {
  return (rows || []).map(l => ({
    lineId: l.id,
    lineName: l.name,
    deptId: l.department_id,
    deptName: l.department_name,
    remark: l.remark
  }));
}

function buildOverview(lines, machineCountRows, cycles, filledCountRows) {
  const machineCountMap = new Map();
  for (const row of machineCountRows || []) {
    machineCountMap.set(row.line_id, Number(row.cnt) || 0);
  }

  const filledCountMap = new Map();
  for (const row of filledCountRows || []) {
    filledCountMap.set(row.cycle_id, Number(row.cnt) || 0);
  }

  const cyclesByLineMap = new Map();
  for (const c of cycles || []) {
    let byRound = cyclesByLineMap.get(c.line_id);
    if (!byRound) {
      byRound = new Map();
      cyclesByLineMap.set(c.line_id, byRound);
    }
    byRound.set(c.round_no, c);
  }

  return (lines || []).map(line => {
    const lineId = line.id;
    const totalMachines = machineCountMap.get(lineId) || 0;
    const byRound = cyclesByLineMap.get(lineId);
    const rounds = [1, 2, 3, 4, 5].map(roundNum => {
      const c = byRound ? byRound.get(roundNum) : null;
      const filledCount = c ? (filledCountMap.get(c.id) || 0) : 0;
      return {
        roundNo: roundNum,
        cycleId: c ? c.id : null,
        targetMonth: c ? c.target_month : '',
        status: c ? c.status : 'PENDING',
        filledCount,
        totalMachines,
        isComplete: Boolean(c && totalMachines > 0 && filledCount >= totalMachines)
      };
    });

    return {
      lineId,
      lineName: line.name,
      deptId: line.department_id,
      deptName: line.department_name,
      totalMachines,
      rounds
    };
  });
}

function getMonthDateRange(targetMonth) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(targetMonth || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return {
    start: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`,
    endExclusive: `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-01`
  };
}

export async function getPMReferences(env, options = {}) {
  const includeMachines = options?.includeMachines !== false;

  const statements = [
    env.DB.prepare(
      'SELECT id, name, is_active FROM departments WHERE is_active = 1 ORDER BY name ASC'
    ),
    env.DB.prepare(
      'SELECT l.id, l.name, l.department_id, d.name as department_name, l.remark FROM lines l JOIN departments d ON d.id = l.department_id WHERE l.is_active = 1 ORDER BY d.name ASC, l.name ASC'
    )
  ];

  if (includeMachines) {
    statements.push(
      env.DB.prepare(
        'SELECT id, code, normalized_code, name, department_id, line_id FROM machines WHERE is_active = 1 ORDER BY code ASC'
      )
    );
  }

  const results = await env.DB.batch(statements);
  const departmentsResult = results[0];
  const linesResult = results[1];
  const machinesResult = includeMachines ? results[2] : null;

  return {
    departments: mapDepartments(departmentsResult?.results),
    lines: mapLines(linesResult?.results),
    machines: includeMachines
      ? (machinesResult?.results || []).map(m => ({
          id: m.id,
          code: m.code,
          normalizedCode: m.normalized_code,
          name: m.name,
          deptId: m.department_id,
          lineId: m.line_id
        }))
      : []
  };
}

export async function getPMInitialData(env, { year, deptId } = {}) {
  const y = Number(year) || new Date().getFullYear();

  const [departmentsRes, linesRes, machineCountsRes, cyclesRes, filledCountsRes] = await env.DB.batch([
    env.DB.prepare(
      'SELECT id, name, is_active FROM departments WHERE is_active = 1 ORDER BY name ASC'
    ),
    env.DB.prepare(
      'SELECT l.id, l.name, l.department_id, d.name as department_name, l.remark FROM lines l JOIN departments d ON d.id = l.department_id WHERE l.is_active = 1 ORDER BY d.name ASC, l.name ASC'
    ),
    env.DB.prepare(
      'SELECT line_id, COUNT(*) as cnt FROM machines WHERE is_active = 1 GROUP BY line_id'
    ),
    env.DB.prepare(
      'SELECT id, line_id, round_no, target_month, status, updated_at FROM pm_cycles WHERE year = ?'
    ).bind(y),
    env.DB.prepare(`
      SELECT mo.cycle_id, COUNT(*) as cnt
      FROM pm_machine_orders mo
      JOIN pm_cycles c ON c.id = mo.cycle_id
      WHERE c.year = ? AND TRIM(mo.order_no) != ''
      GROUP BY mo.cycle_id
    `).bind(y)
  ]);

  const allLines = linesRes?.results || [];
  const overviewLines = deptId
    ? allLines.filter(l => l.department_id === deptId)
    : allLines;

  return {
    departments: mapDepartments(departmentsRes?.results),
    lines: mapLines(allLines),
    year: y,
    overview: buildOverview(
      overviewLines,
      machineCountsRes?.results,
      cyclesRes?.results,
      filledCountsRes?.results
    )
  };
}

export async function getPMCycleData(env, { lineId, year, roundNo }) {
  if (!lineId) fail('VALIDATION', 'กรุณาระบุสายการผลิต (Line ID)');
  const y = Number(year) || new Date().getFullYear();
  const r = Number(roundNo) || 1;
  if (r < 1 || r > 5) fail('VALIDATION', 'รอบ PM ต้องอยู่ระหว่าง 1 ถึง 5 ครั้งต่อปี');

  const [lineRes, cycleRes, roundsRes, roundCountsRes, machinesRes] = await env.DB.batch([
    env.DB.prepare(
      'SELECT l.id, l.name, l.department_id, d.name as department_name FROM lines l JOIN departments d ON d.id = l.department_id WHERE l.id = ?'
    ).bind(lineId),
    env.DB.prepare(
      'SELECT * FROM pm_cycles WHERE line_id = ? AND year = ? AND round_no = ?'
    ).bind(lineId, y, r),
    env.DB.prepare(`
      SELECT id, round_no, target_month, plan_date, status, updated_at
      FROM pm_cycles
      WHERE line_id = ? AND year = ?
      ORDER BY round_no ASC
    `).bind(lineId, y),
    env.DB.prepare(`
      SELECT mo.cycle_id, COUNT(*) as cnt
      FROM pm_machine_orders mo
      JOIN pm_cycles c ON c.id = mo.cycle_id
      WHERE c.line_id = ? AND c.year = ? AND TRIM(mo.order_no) != ''
      GROUP BY mo.cycle_id
    `).bind(lineId, y),
    env.DB.prepare(`
      SELECT
        m.id as machine_id,
        m.code as machine_code,
        m.name as machine_name,
        m.line_order,
        m.status,
        m.criticality,
        pmo.id as order_id,
        COALESCE(pmo.order_no, '') as order_no,
        COALESCE(pmo.budget_amount, 0) as budget_amount,
        COALESCE(pmo.pr_no, '') as pr_no,
        COALESCE(pmo.pr_status, 'PENDING') as pr_status,
        COALESCE(pmo.notes, '') as notes,
        pmo.updated_at
      FROM machines m
      LEFT JOIN pm_cycles c
        ON c.line_id = m.line_id AND c.year = ? AND c.round_no = ?
      LEFT JOIN pm_machine_orders pmo
        ON pmo.machine_id = m.id AND pmo.cycle_id = c.id
      WHERE m.line_id = ? AND m.is_active = 1
      ORDER BY CASE WHEN m.line_order IS NULL THEN 1 ELSE 0 END, m.line_order, m.code COLLATE NOCASE, m.id
    `).bind(y, r, lineId)
  ]);

  const line = (lineRes?.results || [])[0] || null;
  if (!line) fail('NOT_FOUND', 'ไม่พบสายการผลิตที่ระบุ', 404);

  const cycle = (cycleRes?.results || [])[0] || null;
  const machines = machinesRes?.results || [];
  const targetMonth = cycle ? cycle.target_month : '';

  const usedAmountByMachine = new Map();
  if (cycle && machines.length > 0) {
    const orderNoSet = new Set();
    const emptyMachines = [];

    for (const m of machines) {
      const trimmedOrder = String(m.order_no || '').trim();
      if (trimmedOrder) {
        orderNoSet.add(trimmedOrder);
      } else {
        emptyMachines.push(m);
      }
    }

    const orderNos = Array.from(orderNoSet);
    const expenseStmts = [];
    const orderStmtCount = Math.ceil(orderNos.length / 90);

    for (let i = 0; i < orderNos.length; i += 90) {
      const chunk = orderNos.slice(i, i + 90);
      const placeholders = chunk.map(() => '?').join(', ');
      expenseStmts.push(
        env.DB.prepare(
          `SELECT pm_order_no, SUM(amount) as total FROM pm_expenses WHERE pm_order_no IN (${placeholders}) GROUP BY pm_order_no`
        ).bind(...chunk)
      );
    }

    const monthRange = emptyMachines.length > 0 ? getMonthDateRange(targetMonth) : null;
    if (monthRange) {
      expenseStmts.push(
        env.DB.prepare(
          'SELECT machine_id, machine_code, amount FROM pm_expenses WHERE doc_date >= ? AND doc_date < ?'
        ).bind(monthRange.start, monthRange.endExclusive)
      );
    }

    if (expenseStmts.length > 0) {
      const expenseResults = await env.DB.batch(expenseStmts);

      const orderTotals = new Map();
      for (let i = 0; i < orderStmtCount; i++) {
        for (const row of expenseResults[i]?.results || []) {
          const key = String(row.pm_order_no || '').trim();
          if (!key) continue;
          orderTotals.set(key, (orderTotals.get(key) || 0) + (Number(row.total) || 0));
        }
      }

      for (const m of machines) {
        const trimmedOrder = String(m.order_no || '').trim();
        if (trimmedOrder) {
          usedAmountByMachine.set(m.machine_id, orderTotals.get(trimmedOrder) || 0);
        }
      }

      if (monthRange) {
        const emptyById = new Map();
        const emptyByCode = new Map();
        for (const m of emptyMachines) {
          emptyById.set(m.machine_id, m.machine_id);
          const lowerCode = String(m.machine_code || '').toLowerCase();
          if (lowerCode) {
            let ids = emptyByCode.get(lowerCode);
            if (!ids) {
              ids = [];
              emptyByCode.set(lowerCode, ids);
            }
            ids.push(m.machine_id);
          }
        }

        const monthRows = expenseResults[orderStmtCount]?.results || [];
        for (const e of monthRows) {
          const matchedIds = new Set();
          if (e.machine_id && emptyById.has(e.machine_id)) {
            matchedIds.add(e.machine_id);
          }
          const lowerCode = String(e.machine_code || '').toLowerCase();
          if (lowerCode && emptyByCode.has(lowerCode)) {
            for (const id of emptyByCode.get(lowerCode)) {
              matchedIds.add(id);
            }
          }
          const amount = Number(e.amount) || 0;
          for (const id of matchedIds) {
            usedAmountByMachine.set(id, (usedAmountByMachine.get(id) || 0) + amount);
          }
        }
      }
    }
  }

  const plannedByMachine = new Map();
  if (machines.length > 0) {
    const plannedOrderNoSet = new Set();
    const emptyOrderMachineIdSet = new Set();

    for (const m of machines) {
      const trimmedOrder = String(m.order_no || '').trim();
      if (trimmedOrder) {
        plannedOrderNoSet.add(trimmedOrder);
      } else if (m.machine_id) {
        emptyOrderMachineIdSet.add(m.machine_id);
      }
    }

    const plannedOrderNos = Array.from(plannedOrderNoSet);
    const emptyOrderMachineIds = Array.from(emptyOrderMachineIdSet);
    const plannedStmts = [];
    const plannedOrderStmtCount = Math.ceil(plannedOrderNos.length / 90);

    for (let i = 0; i < plannedOrderNos.length; i += 90) {
      const chunk = plannedOrderNos.slice(i, i + 90);
      const placeholders = chunk.map(() => '?').join(', ');
      plannedStmts.push(
        env.DB.prepare(`
          SELECT
            TRIM(order_no) as order_key,
            COUNT(*) as cnt,
            SUM(COALESCE(qty, 0) * COALESCE(price, 0)) as total_amount
          FROM pr_tracker_items
          WHERE is_archived = 2 AND TRIM(order_no) IN (${placeholders})
          GROUP BY TRIM(order_no)
        `).bind(...chunk)
      );
    }

    for (let i = 0; i < emptyOrderMachineIds.length; i += 90) {
      const chunk = emptyOrderMachineIds.slice(i, i + 90);
      const placeholders = chunk.map(() => '?').join(', ');
      plannedStmts.push(
        env.DB.prepare(`
          SELECT
            machine_id,
            COUNT(*) as cnt,
            SUM(COALESCE(qty, 0) * COALESCE(price, 0)) as total_amount
          FROM pr_tracker_items
          WHERE is_archived = 2
            AND (order_no IS NULL OR TRIM(order_no) = '')
            AND machine_id IN (${placeholders})
          GROUP BY machine_id
        `).bind(...chunk)
      );
    }

    if (plannedStmts.length > 0) {
      try {
        const plannedResults = await env.DB.batch(plannedStmts);
        const plannedByOrderNo = new Map();
        const plannedByEmptyMachineId = new Map();

        for (let i = 0; i < plannedOrderStmtCount; i++) {
          for (const row of plannedResults[i]?.results || []) {
            const key = String(row.order_key || '').trim();
            if (!key) continue;
            const prev = plannedByOrderNo.get(key) || { count: 0, amount: 0 };
            plannedByOrderNo.set(key, {
              count: prev.count + (Number(row.cnt) || 0),
              amount: prev.amount + (Number(row.total_amount) || 0)
            });
          }
        }

        for (let i = plannedOrderStmtCount; i < plannedResults.length; i++) {
          for (const row of plannedResults[i]?.results || []) {
            const id = String(row.machine_id || '').trim();
            if (!id) continue;
            const prev = plannedByEmptyMachineId.get(id) || { count: 0, amount: 0 };
            plannedByEmptyMachineId.set(id, {
              count: prev.count + (Number(row.cnt) || 0),
              amount: prev.amount + (Number(row.total_amount) || 0)
            });
          }
        }

        for (const m of machines) {
          const trimmedOrder = String(m.order_no || '').trim();
          const stats = trimmedOrder
            ? plannedByOrderNo.get(trimmedOrder)
            : plannedByEmptyMachineId.get(m.machine_id);
          if (stats) {
            plannedByMachine.set(m.machine_id, stats);
          }
        }
      } catch (err) {
        if (!/no such table/i.test(String(err?.message || ''))) {
          throw err;
        }
      }
    }
  }

  const filledCountMap = new Map();
  for (const row of roundCountsRes?.results || []) {
    filledCountMap.set(row.cycle_id, Number(row.cnt) || 0);
  }

  const roundsByNo = new Map();
  for (const item of roundsRes?.results || []) {
    roundsByNo.set(item.round_no, item);
  }

  const yearRounds = [1, 2, 3, 4, 5].map(roundNum => {
    const match = roundsByNo.get(roundNum);
    return {
      roundNo: roundNum,
      exists: Boolean(match),
      cycleId: match ? match.id : null,
      targetMonth: match ? match.target_month : '',
      planDate: match ? match.plan_date : '',
      status: match ? match.status : 'PENDING',
      filledCount: match ? (filledCountMap.get(match.id) || 0) : 0,
      totalMachines: machines.length
    };
  });

  return {
    lineId: line.id,
    lineName: line.name,
    departmentId: line.department_id,
    departmentName: line.department_name,
    year: y,
    roundNo: r,
    cycle: cycle ? {
      id: cycle.id,
      targetMonth: cycle.target_month,
      planDate: cycle.plan_date,
      status: cycle.status,
      notes: cycle.notes,
      updatedAt: cycle.updated_at,
      updatedBy: cycle.updated_by
    } : null,
    targetMonth,
    planDate: cycle ? cycle.plan_date : '',
    notes: cycle ? cycle.notes : '',
    machines: machines.map(m => {
      const planned = plannedByMachine.get(m.machine_id);
      return {
        machineId: m.machine_id,
        machineCode: m.machine_code,
        machineName: m.machine_name,
        orderNo: m.order_no,
        budgetAmount: Number(m.budget_amount) || 0,
        usedAmount: Number(usedAmountByMachine.get(m.machine_id)) || 0,
        plannedCount: planned ? planned.count : 0,
        plannedAmount: planned ? planned.amount : 0,
        prNo: m.pr_no,
        prStatus: m.pr_status,
        notes: m.notes,
        isFilled: Boolean(m.order_no && m.order_no.trim().length > 0)
      };
    }),
    yearRounds
  };
}

export async function getPMCycleExportData(env, { lineId, year, roundNo } = {}) {
  const cycleData = await getPMCycleData(env, { lineId, year, roundNo });
  const machines = cycleData.machines || [];
  const targetMonth = cycleData.targetMonth || '';
  const roundLabel = targetMonth
    ? `รอบที่ ${cycleData.roundNo}/5 (${cycleData.year} • ${targetMonth})`
    : `รอบที่ ${cycleData.roundNo}/5 (${cycleData.year})`;

  const summary = machines.map(m => ({
    roundNo: cycleData.roundNo,
    roundLabel,
    machineId: m.machineId,
    machineCode: m.machineCode,
    machineName: m.machineName,
    orderNo: String(m.orderNo || ''),
    budgetAmount: Number(m.budgetAmount) || 0,
    usedAmount: Number(m.usedAmount) || 0
  }));

  const matchedItems = [];

  if (cycleData.cycle && machines.length > 0) {
    const orderNoToMachine = new Map();
    const emptyMachines = [];
    const machineIndexMap = new Map();

    machines.forEach((m, idx) => {
      machineIndexMap.set(m.machineId, idx);
      const trimmedOrder = String(m.orderNo || '').trim();
      if (trimmedOrder) {
        if (!orderNoToMachine.has(trimmedOrder)) {
          orderNoToMachine.set(trimmedOrder, m);
        }
      } else {
        emptyMachines.push(m);
      }
    });

    const orderNos = Array.from(orderNoToMachine.keys());
    const expenseStmts = [];
    const orderStmtCount = Math.ceil(orderNos.length / 90);
    const selectCols = 'id, machine_id, machine_code, pm_order_no, doc_date, doc_no, material_no, description, quantity, uom, unit_price, amount, po_no, notes';

    for (let i = 0; i < orderNos.length; i += 90) {
      const chunk = orderNos.slice(i, i + 90);
      const placeholders = chunk.map(() => '?').join(', ');
      expenseStmts.push(
        env.DB.prepare(
          `SELECT ${selectCols} FROM pm_expenses WHERE pm_order_no IN (${placeholders})`
        ).bind(...chunk)
      );
    }

    const monthRange = emptyMachines.length > 0 ? getMonthDateRange(targetMonth) : null;
    if (monthRange) {
      expenseStmts.push(
        env.DB.prepare(
          `SELECT ${selectCols} FROM pm_expenses WHERE doc_date >= ? AND doc_date < ?`
        ).bind(monthRange.start, monthRange.endExclusive)
      );
    }

    if (expenseStmts.length > 0) {
      const expenseResults = await env.DB.batch(expenseStmts);
      const seenExpenseIds = new Set();

      const pushExpense = (machine, e) => {
        if (!machine || !e) return;
        const expenseId = e.id !== undefined && e.id !== null ? String(e.id) : '';
        if (expenseId) {
          if (seenExpenseIds.has(expenseId)) return;
          seenExpenseIds.add(expenseId);
        }
        matchedItems.push({
          _id: expenseId,
          _machineIndex: machineIndexMap.get(machine.machineId) ?? Number.MAX_SAFE_INTEGER,
          roundNo: cycleData.roundNo,
          roundLabel,
          machineId: machine.machineId,
          machineCode: machine.machineCode,
          machineName: machine.machineName,
          orderNo: String(machine.orderNo || '').trim() || String(e.pm_order_no || '').trim() || '',
          docDate: e.doc_date || '',
          docNo: e.doc_no || '',
          materialNo: e.material_no || '',
          description: e.description || '',
          quantity: Number(e.quantity) || 0,
          uom: e.uom || '',
          unitPrice: Number(e.unit_price) || 0,
          amount: Number(e.amount) || 0,
          poNo: e.po_no || '',
          notes: e.notes || ''
        });
      };

      for (let i = 0; i < orderStmtCount; i++) {
        for (const e of expenseResults[i]?.results || []) {
          const key = String(e.pm_order_no || '').trim();
          const machine = key ? orderNoToMachine.get(key) : null;
          if (machine) {
            pushExpense(machine, e);
          }
        }
      }

      if (monthRange) {
        const emptyById = new Map();
        const emptyByCode = new Map();
        for (const m of emptyMachines) {
          emptyById.set(m.machineId, m);
          const lowerCode = String(m.machineCode || '').toLowerCase();
          if (lowerCode && !emptyByCode.has(lowerCode)) {
            emptyByCode.set(lowerCode, m);
          }
        }

        const monthRows = expenseResults[orderStmtCount]?.results || [];
        for (const e of monthRows) {
          let matchedMachine = null;
          if (e.machine_id && emptyById.has(e.machine_id)) {
            matchedMachine = emptyById.get(e.machine_id);
          } else {
            const lowerCode = String(e.machine_code || '').toLowerCase();
            if (lowerCode && emptyByCode.has(lowerCode)) {
              matchedMachine = emptyByCode.get(lowerCode);
            }
          }
          if (matchedMachine) {
            pushExpense(matchedMachine, e);
          }
        }
      }
    }
  }

  matchedItems.sort((a, b) => {
    if (a._machineIndex !== b._machineIndex) return a._machineIndex - b._machineIndex;
    const dateCmp = String(a.docDate || '').localeCompare(String(b.docDate || ''));
    if (dateCmp !== 0) return dateCmp;
    const docCmp = String(a.docNo || '').localeCompare(String(b.docNo || ''));
    if (docCmp !== 0) return docCmp;
    return String(a._id || '').localeCompare(String(b._id || ''));
  });

  const expenseItems = matchedItems.map(({ _id, _machineIndex, ...item }) => item);

  return {
    lineId: cycleData.lineId,
    lineName: cycleData.lineName,
    departmentId: cycleData.departmentId,
    departmentName: cycleData.departmentName,
    year: cycleData.year,
    roundNo: cycleData.roundNo,
    targetMonth,
    summary,
    expenseItems
  };
}

export async function savePMCycleOrders(env, actor, payload) {
  // Authorize write permission (pm or machines fallback)
  try {
    authorizeWrite(actor, env, 'pm');
  } catch (err) {
    authorizeWrite(actor, env, 'machines');
  }

  if (!payload) fail('VALIDATION', 'ไม่พบข้อมูลสำหรับบันทึก');
  const { lineId, departmentId, year, roundNo, targetMonth = '', planDate = '', notes = '', orders = [] } = payload;

  if (!lineId) fail('VALIDATION', 'กรุณาระบุสายการผลิต (Line ID)');
  const y = Number(year) || new Date().getFullYear();
  const r = Number(roundNo);
  if (!r || r < 1 || r > 5) fail('VALIDATION', 'รอบ PM ต้องอยู่ระหว่าง 1 ถึง 5 ครั้งต่อปี');

  const now = new Date().toISOString();
  const user = actor.username || actor.id || 'system';

  // Check if line exists and get department if not passed
  let deptId = departmentId;
  if (!deptId) {
    const lineRow = await env.DB.prepare('SELECT department_id FROM lines WHERE id = ?').bind(lineId).first();
    if (!lineRow) fail('NOT_FOUND', 'ไม่พบสายการผลิตที่ระบุ', 404);
    deptId = lineRow.department_id;
  }

  const cycleId = `PMC-${lineId}-${y}-R${r}`;
  const existingCycle = await env.DB.prepare('SELECT id FROM pm_cycles WHERE id = ?').bind(cycleId).first();

  const statements = [];

  if (existingCycle) {
    statements.push(
      env.DB.prepare(`
        UPDATE pm_cycles 
        SET target_month = ?, plan_date = ?, notes = ?, updated_at = ?, updated_by = ?
        WHERE id = ?
      `).bind(targetMonth, planDate, notes, now, user, cycleId)
    );
  } else {
    statements.push(
      env.DB.prepare(`
        INSERT INTO pm_cycles (
          id, department_id, line_id, year, round_no, 
          target_month, plan_date, status, notes, 
          created_at, created_by, updated_at, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?)
      `).bind(cycleId, deptId, lineId, y, r, targetMonth, planDate, notes, now, user, now, user)
    );
  }

  // Upsert machine orders
  for (const item of orders) {
    if (!item.machineId) continue;
    const orderNo = String(item.orderNo || '').trim();
    const budgetAmount = Math.max(0, parseFloat(String(item.budgetAmount || '0').replace(/,/g, '')) || 0);
    const prNo = String(item.prNo || '').trim();
    const itemNotes = String(item.notes || '').trim();
    const orderId = `PMO-${cycleId}-${item.machineId}`;
    const prStatus = orderNo ? (prNo ? 'PR_OPENED' : 'ORDER_ASSIGNED') : 'PENDING';

    statements.push(
      env.DB.prepare(`
        INSERT INTO pm_machine_orders (
          id, cycle_id, machine_id, order_no, budget_amount, pr_no, pr_status, notes,
          created_at, created_by, updated_at, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(cycle_id, machine_id) DO UPDATE SET
          order_no = excluded.order_no,
          budget_amount = excluded.budget_amount,
          pr_no = excluded.pr_no,
          pr_status = excluded.pr_status,
          notes = excluded.notes,
          updated_at = excluded.updated_at,
          updated_by = excluded.updated_by
      `).bind(orderId, cycleId, item.machineId, orderNo, budgetAmount, prNo, prStatus, itemNotes, now, user, now, user)
    );
  }

  await env.DB.batch(statements);

  return {
    success: true,
    cycleId,
    lineId,
    year: y,
    roundNo: r,
    savedCount: orders.length,
    updatedAt: now
  };
}

export async function listPMOverview(env, { year, deptId } = {}) {
  const y = Number(year) || new Date().getFullYear();

  let linesSql = `
    SELECT
      l.id,
      l.name,
      l.department_id,
      d.name as department_name
    FROM lines l
    JOIN departments d ON d.id = l.department_id
    WHERE l.is_active = 1
  `;
  const linesParams = [];
  if (deptId) {
    linesSql += ' AND l.department_id = ?';
    linesParams.push(deptId);
  }
  linesSql += ' ORDER BY d.name ASC, l.name ASC';

  const [linesRes, machineCountsRes, cyclesRes, filledCountsRes] = await env.DB.batch([
    env.DB.prepare(linesSql).bind(...linesParams),
    env.DB.prepare(
      'SELECT line_id, COUNT(*) as cnt FROM machines WHERE is_active = 1 GROUP BY line_id'
    ),
    env.DB.prepare(
      'SELECT id, line_id, round_no, target_month, status, updated_at FROM pm_cycles WHERE year = ?'
    ).bind(y),
    env.DB.prepare(`
      SELECT mo.cycle_id, COUNT(*) as cnt
      FROM pm_machine_orders mo
      JOIN pm_cycles c ON c.id = mo.cycle_id
      WHERE c.year = ? AND TRIM(mo.order_no) != ''
      GROUP BY mo.cycle_id
    `).bind(y)
  ]);

  return {
    year: y,
    overview: buildOverview(
      linesRes?.results,
      machineCountsRes?.results,
      cyclesRes?.results,
      filledCountsRes?.results
    )
  };
}
