CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'subscriber',
  selected_charity_id TEXT,
  charity_percentage INTEGER NOT NULL DEFAULT 10,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan TEXT NOT NULL,
  status TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  renewal_date TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  charity_amount_cents INTEGER NOT NULL,
  prize_amount_cents INTEGER NOT NULL,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE scores (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  score INTEGER NOT NULL,
  date_played TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE charities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT,
  upcoming_events TEXT,
  is_featured INTEGER NOT NULL DEFAULT 0,
  country TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE draw_configs (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  draw_mode TEXT NOT NULL DEFAULT 'random',
  updated_at TEXT NOT NULL
);

CREATE TABLE draws (
  id TEXT PRIMARY KEY,
  month TEXT NOT NULL,
  draw_numbers TEXT NOT NULL,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  simulation INTEGER NOT NULL DEFAULT 0,
  jackpot_cents INTEGER NOT NULL DEFAULT 0,
  base_prize_pool_cents INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  published_at TEXT
);

CREATE TABLE draw_entries (
  id TEXT PRIMARY KEY,
  draw_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_numbers TEXT NOT NULL,
  matches INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE winners (
  id TEXT PRIMARY KEY,
  draw_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  match_type TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending',
  proof_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE email_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  created_at TEXT NOT NULL,
  sent_at TEXT
);
