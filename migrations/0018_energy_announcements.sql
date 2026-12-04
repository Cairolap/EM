-- Separate channel support for Energy PR announcements (/en and /en/tv)
ALTER TABLE announcements ADD COLUMN channel TEXT NOT NULL DEFAULT 'main';

CREATE INDEX IF NOT EXISTS idx_announcements_channel_order
  ON announcements(channel, sort_order, created_at);

INSERT OR IGNORE INTO announcement_settings (
  id,
  company_last_incident,
  company_target_days,
  dept_last_incident,
  dept_target_days,
  slide_interval_seconds,
  show_clock,
  show_safety,
  updated_at
)
VALUES (
  'en',
  '2023-10-28',
  1200,
  '2016-09-12',
  3802,
  60,
  1,
  0,
  CURRENT_TIMESTAMP
);
