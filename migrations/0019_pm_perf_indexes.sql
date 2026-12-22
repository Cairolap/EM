-- Performance indexes for PM orders, cycles, machines, and expenses lookups
CREATE INDEX IF NOT EXISTS idx_pm_cycles_year_line ON pm_cycles(year, line_id);
CREATE INDEX IF NOT EXISTS idx_machines_line_active ON machines(line_id, is_active);
CREATE INDEX IF NOT EXISTS idx_pm_expenses_machine_id ON pm_expenses(machine_id);
