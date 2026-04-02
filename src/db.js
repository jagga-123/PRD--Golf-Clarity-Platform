const Database = require("better-sqlite3");
const path = require("path");
const { nanoid } = require("nanoid");

const dbPath = path.join(process.cwd(), "data.sqlite");
const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

const now = () => new Date().toISOString();

const init = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'subscriber',
      selected_charity_id TEXT,
      charity_percentage INTEGER NOT NULL DEFAULT 10,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(selected_charity_id) REFERENCES charities(id)
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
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
      updated_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS scores (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      score INTEGER NOT NULL,
      date_played TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS charities (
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

    CREATE TABLE IF NOT EXISTS draw_configs (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      draw_mode TEXT NOT NULL DEFAULT 'random',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS draws (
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

    CREATE TABLE IF NOT EXISTS draw_entries (
      id TEXT PRIMARY KEY,
      draw_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_numbers TEXT NOT NULL,
      matches INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(draw_id) REFERENCES draws(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS winners (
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
      updated_at TEXT NOT NULL,
      FOREIGN KEY(draw_id) REFERENCES draws(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(reviewed_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      created_at TEXT NOT NULL,
      sent_at TEXT,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  const existingConfig = db.prepare("SELECT id FROM draw_configs WHERE id = 1").get();
  if (!existingConfig) {
    db.prepare("INSERT INTO draw_configs (id, draw_mode, updated_at) VALUES (1, 'random', ?)")
      .run(now());
  }

  const charityCount = db.prepare("SELECT COUNT(*) AS total FROM charities").get().total;
  if (charityCount === 0) {
    const stmt = db.prepare(`
      INSERT INTO charities (id, name, description, image_url, upcoming_events, is_featured, country, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `);
    const createdAt = now();
    [
      {
        name: "Fairways For Hope",
        description: "Provides junior golf access and mentoring for under-resourced communities.",
        imageUrl: "https://images.unsplash.com/photo-1517242027094-631f8c218a0f",
        events: "Community Golf Day - April 2026",
        featured: 1,
        country: "India"
      },
      {
        name: "Greens For Growth",
        description: "Funds education and nutrition programs for rural schools.",
        imageUrl: "https://images.unsplash.com/photo-1473448912268-2022ce9509d8",
        events: "Charity Scramble - May 2026",
        featured: 0,
        country: "India"
      },
      {
        name: "Birdies For Better Health",
        description: "Supports preventive healthcare camps for women and children.",
        imageUrl: "https://images.unsplash.com/photo-1535131749006-b7f58c99034b",
        events: "Wellness Golf Weekend - June 2026",
        featured: 0,
        country: "India"
      }
    ].forEach((charity) => {
      stmt.run(
        nanoid(),
        charity.name,
        charity.description,
        charity.imageUrl,
        charity.events,
        charity.featured,
        charity.country,
        createdAt,
        createdAt
      );
    });
  }
};

module.exports = {
  db,
  init,
  now
};
