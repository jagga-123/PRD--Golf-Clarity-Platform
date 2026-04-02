const bcrypt = require("bcryptjs");
const { nanoid } = require("nanoid");
const dayjs = require("dayjs");
const { init, db, now } = require("./db");
const { pricing } = require("./config");

init();

const ensureUser = async ({ name, email, password, role = "subscriber", charityPercentage = 10 }) => {
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) return existing.id;
  const hash = await bcrypt.hash(password, 10);
  const id = nanoid();
  const stamp = now();
  const featuredCharity = db.prepare("SELECT id FROM charities ORDER BY is_featured DESC, created_at ASC LIMIT 1").get();
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, selected_charity_id, charity_percentage, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, name, email, hash, role, featuredCharity?.id || null, charityPercentage, stamp, stamp);
  return id;
};

const ensureSubscription = (userId, plan = "monthly") => {
  const existing = db.prepare("SELECT id FROM subscriptions WHERE user_id = ?").get(userId);
  if (existing) return existing.id;

  const amount = plan === "yearly" ? pricing.yearlyCents : pricing.monthlyCents;
  const charity = Math.round(amount * 0.1);
  const prize = Math.round(amount * (pricing.defaultPrizePercent / 100));
  const start = dayjs();
  const end = plan === "yearly" ? start.add(1, "year") : start.add(1, "month");

  db.prepare(`
    INSERT INTO subscriptions (
      id, user_id, plan, status, start_date, end_date, renewal_date,
      amount_cents, charity_amount_cents, prize_amount_cents, cancel_at_period_end, created_at, updated_at
    )
    VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(
    nanoid(),
    userId,
    plan,
    start.toISOString(),
    end.toISOString(),
    end.toISOString(),
    amount,
    charity,
    prize,
    now(),
    now()
  );
  return userId;
};

const ensureScores = (userId) => {
  const count = db.prepare("SELECT COUNT(*) AS total FROM scores WHERE user_id = ?").get(userId).total;
  if (count >= 5) return;

  const base = dayjs();
  const insert = db.prepare(`
    INSERT INTO scores (id, user_id, score, date_played, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  [28, 31, 34, 27, 36].forEach((score, idx) => {
    const date = base.subtract(idx, "week").toISOString();
    insert.run(nanoid(), userId, score, date, now(), now());
  });
};

const run = async () => {
  const adminId = await ensureUser({
    name: "Platform Admin",
    email: "admin@golfclarity.app",
    password: "Admin@123",
    role: "admin",
    charityPercentage: 10
  });

  const userId = await ensureUser({
    name: "Demo Subscriber",
    email: "user@golfclarity.app",
    password: "User@123",
    role: "subscriber",
    charityPercentage: 15
  });

  ensureSubscription(userId, "monthly");
  ensureScores(userId);

  // eslint-disable-next-line no-console
  console.log("Seed complete.");
  // eslint-disable-next-line no-console
  console.log("Admin login: admin@golfclarity.app / Admin@123");
  // eslint-disable-next-line no-console
  console.log("Subscriber login: user@golfclarity.app / User@123");
  // eslint-disable-next-line no-console
  console.log("Admin user id:", adminId);
};

run();
