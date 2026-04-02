const path = require("path");
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const { nanoid } = require("nanoid");
const dayjs = require("dayjs");

const { init, db, now } = require("./src/db");
const { port, constraints, pricing } = require("./src/config");
const { signToken, authRequired, roleRequired } = require("./src/auth");
const {
  getCurrentSubscription,
  normalizeStatus,
  createOrRenewSubscription,
  ensureActiveSubscription
} = require("./src/subscription");
const { getDrawConfig, setDrawConfig, runDraw, listDraws } = require("./src/draw");
const { isValidDate } = require("./src/utils");
const { queueEmail } = require("./src/email");

init();

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(path.join(process.cwd(), "uploads")));
app.use(express.static(path.join(process.cwd(), "public")));

const attachSubscriptionState = (req, _res, next) => {
  const subscription = getCurrentSubscription(req.user.id);
  const normalized = normalizeStatus(subscription);
  req.subscription = normalized.subscription;
  req.subscriptionStatus = normalized.status;
  next();
};

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    timestamp: now()
  });
});

app.get("/api/public/charities", (req, res) => {
  const { q, featured } = req.query;
  const params = [];
  let sql = "SELECT * FROM charities WHERE status = 'active'";
  if (featured === "true") {
    sql += " AND is_featured = 1";
  }
  if (q) {
    sql += " AND (name LIKE ? OR description LIKE ?)";
    params.push(`%${q}%`, `%${q}%`);
  }
  sql += " ORDER BY is_featured DESC, updated_at DESC";
  const charities = db.prepare(sql).all(...params);
  res.json({ charities });
});

app.post("/api/auth/register", async (req, res) => {
  const {
    name,
    email,
    password,
    charityId,
    charityPercentage = constraints.minCharityPercent
  } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: "Name, email and password are required" });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters" });
  }
  if (charityPercentage < constraints.minCharityPercent) {
    return res.status(400).json({ error: `Minimum charity percentage is ${constraints.minCharityPercent}%` });
  }

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email.toLowerCase());
  if (existing) {
    return res.status(409).json({ error: "Email already registered" });
  }

  if (charityId) {
    const charity = db.prepare("SELECT id FROM charities WHERE id = ?").get(charityId);
    if (!charity) {
      return res.status(400).json({ error: "Selected charity not found" });
    }
  }

  const hash = await bcrypt.hash(password, 10);
  const id = nanoid();
  const stamp = now();
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, selected_charity_id, charity_percentage, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'subscriber', ?, ?, ?, ?)
  `).run(id, name.trim(), email.toLowerCase(), hash, charityId || null, charityPercentage, stamp, stamp);

  queueEmail({
    userId: id,
    type: "welcome",
    subject: "Welcome to Golf Clarity",
    body: "Your account is ready. Complete subscription and add your latest 5 scores to join monthly draws."
  });

  const user = db.prepare("SELECT id, name, email, role, selected_charity_id, charity_percentage FROM users WHERE id = ?").get(id);
  const token = signToken(user);
  return res.status(201).json({ user, token });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email.toLowerCase());
  if (!user) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const cleanUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    selected_charity_id: user.selected_charity_id,
    charity_percentage: user.charity_percentage
  };
  const token = signToken(cleanUser);

  return res.json({ user: cleanUser, token });
});

app.get("/api/auth/me", authRequired, attachSubscriptionState, (req, res) => {
  res.json({
    user: req.user,
    subscriptionStatus: req.subscriptionStatus,
    subscription: req.subscription
  });
});

app.get("/api/subscriptions/me", authRequired, attachSubscriptionState, (req, res) => {
  return res.json({
    status: req.subscriptionStatus,
    subscription: req.subscription
  });
});

app.post("/api/subscriptions/subscribe", authRequired, (req, res) => {
  const { plan } = req.body;
  if (!["monthly", "yearly"].includes(plan)) {
    return res.status(400).json({ error: "Plan must be monthly or yearly" });
  }

  const user = db.prepare("SELECT charity_percentage FROM users WHERE id = ?").get(req.user.id);
  const subscription = createOrRenewSubscription({
    userId: req.user.id,
    plan,
    charityPercentage: user.charity_percentage
  });

  queueEmail({
    userId: req.user.id,
    type: "subscription_active",
    subject: "Subscription Activated",
    body: `Your ${plan} subscription is active. You're eligible for monthly draw participation once you maintain your latest 5 scores.`
  });

  return res.status(201).json({
    message: "Subscription activated",
    subscription
  });
});

app.post("/api/subscriptions/cancel", authRequired, (req, res) => {
  const current = getCurrentSubscription(req.user.id);
  if (!current) {
    return res.status(404).json({ error: "No subscription found" });
  }

  db.prepare(`
    UPDATE subscriptions
    SET cancel_at_period_end = 1, status = 'cancelled', updated_at = ?
    WHERE id = ?
  `).run(now(), current.id);

  queueEmail({
    userId: req.user.id,
    type: "subscription_cancelled",
    subject: "Subscription Cancelled",
    body: "Your subscription has been cancelled. Reactivate any time to continue draw participation."
  });

  const updated = db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(current.id);
  return res.json({ message: "Subscription cancelled", subscription: updated });
});

app.put("/api/profile/charity", authRequired, (req, res) => {
  const { charityId, charityPercentage } = req.body;
  if (charityPercentage < constraints.minCharityPercent) {
    return res.status(400).json({ error: `Minimum charity percentage is ${constraints.minCharityPercent}%` });
  }

  if (charityId) {
    const charity = db.prepare("SELECT id FROM charities WHERE id = ?").get(charityId);
    if (!charity) {
      return res.status(404).json({ error: "Charity not found" });
    }
  }

  db.prepare(`
    UPDATE users
    SET selected_charity_id = ?, charity_percentage = ?, updated_at = ?
    WHERE id = ?
  `).run(charityId || null, charityPercentage, now(), req.user.id);

  const user = db.prepare("SELECT id, name, email, role, selected_charity_id, charity_percentage FROM users WHERE id = ?").get(req.user.id);
  return res.json({ message: "Charity preference updated", user });
});

const enforceLatestFiveScores = (userId) => {
  const rows = db.prepare(`
    SELECT id
    FROM scores
    WHERE user_id = ?
    ORDER BY date_played DESC, created_at DESC
  `).all(userId);

  if (rows.length <= constraints.maxScoresPerUser) {
    return;
  }

  const keepIds = rows.slice(0, constraints.maxScoresPerUser).map((item) => item.id);
  const removeIds = rows
    .filter((item) => !keepIds.includes(item.id))
    .map((item) => item.id);

  const removeStmt = db.prepare("DELETE FROM scores WHERE id = ?");
  removeIds.forEach((id) => removeStmt.run(id));
};

app.get("/api/scores/me", authRequired, attachSubscriptionState, (req, res) => {
  const scores = db.prepare(`
    SELECT *
    FROM scores
    WHERE user_id = ?
    ORDER BY date_played DESC, created_at DESC
  `).all(req.user.id);
  return res.json({ subscriptionStatus: req.subscriptionStatus, scores });
});

app.post("/api/scores", authRequired, attachSubscriptionState, ensureActiveSubscription, (req, res) => {
  const { score, datePlayed } = req.body;
  const numericScore = Number(score);

  if (!Number.isInteger(numericScore) || numericScore < constraints.minStableford || numericScore > constraints.maxStableford) {
    return res.status(400).json({ error: `Score must be between ${constraints.minStableford} and ${constraints.maxStableford}` });
  }
  if (!datePlayed || !isValidDate(datePlayed)) {
    return res.status(400).json({ error: "Valid score date is required" });
  }

  const id = nanoid();
  const stamp = now();
  db.prepare(`
    INSERT INTO scores (id, user_id, score, date_played, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, req.user.id, numericScore, dayjs(datePlayed).toISOString(), stamp, stamp);

  enforceLatestFiveScores(req.user.id);

  const scores = db.prepare(`
    SELECT *
    FROM scores
    WHERE user_id = ?
    ORDER BY date_played DESC, created_at DESC
  `).all(req.user.id);

  return res.status(201).json({
    message: "Score saved",
    scores
  });
});

app.put("/api/scores/:scoreId", authRequired, attachSubscriptionState, (req, res) => {
  const { scoreId } = req.params;
  const { score, datePlayed } = req.body;
  const numericScore = Number(score);

  const targetScore = db.prepare("SELECT * FROM scores WHERE id = ?").get(scoreId);
  if (!targetScore) {
    return res.status(404).json({ error: "Score not found" });
  }
  if (targetScore.user_id !== req.user.id && req.user.role !== "admin") {
    return res.status(403).json({ error: "You can only edit your own scores" });
  }
  if (!Number.isInteger(numericScore) || numericScore < constraints.minStableford || numericScore > constraints.maxStableford) {
    return res.status(400).json({ error: `Score must be between ${constraints.minStableford} and ${constraints.maxStableford}` });
  }
  if (!datePlayed || !isValidDate(datePlayed)) {
    return res.status(400).json({ error: "Valid score date is required" });
  }

  db.prepare(`
    UPDATE scores
    SET score = ?, date_played = ?, updated_at = ?
    WHERE id = ?
  `).run(numericScore, dayjs(datePlayed).toISOString(), now(), scoreId);

  enforceLatestFiveScores(targetScore.user_id);

  return res.json({ message: "Score updated" });
});

app.get("/api/draws", authRequired, attachSubscriptionState, (req, res) => {
  const draws = listDraws();
  const participation = db.prepare(`
    SELECT de.*, d.month, d.draw_numbers
    FROM draw_entries de
    INNER JOIN draws d ON d.id = de.draw_id
    WHERE de.user_id = ?
    ORDER BY de.created_at DESC
  `).all(req.user.id).map((row) => ({
    ...row,
    draw_numbers: JSON.parse(row.draw_numbers),
    user_numbers: JSON.parse(row.user_numbers)
  }));

  res.json({
    subscriptionStatus: req.subscriptionStatus,
    draws,
    participation
  });
});

app.get("/api/winnings/me", authRequired, (req, res) => {
  const winnings = db.prepare(`
    SELECT w.*, d.month
    FROM winners w
    INNER JOIN draws d ON d.id = w.draw_id
    WHERE w.user_id = ?
    ORDER BY w.created_at DESC
  `).all(req.user.id);

  const summary = db.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) AS total_won_cents
    FROM winners
    WHERE user_id = ?
  `).get(req.user.id);

  res.json({
    totalWonCents: summary.total_won_cents || 0,
    winnings
  });
});

app.post("/api/winners/:winnerId/proof", authRequired, (req, res) => {
  const { winnerId } = req.params;
  const { proofUrl } = req.body;
  if (!proofUrl) {
    return res.status(400).json({ error: "Proof URL is required" });
  }

  const winner = db.prepare("SELECT * FROM winners WHERE id = ?").get(winnerId);
  if (!winner) {
    return res.status(404).json({ error: "Winner record not found" });
  }
  if (winner.user_id !== req.user.id) {
    return res.status(403).json({ error: "You can upload proof only for your own winnings" });
  }

  db.prepare(`
    UPDATE winners
    SET proof_url = ?, verification_status = 'submitted', updated_at = ?
    WHERE id = ?
  `).run(proofUrl, now(), winnerId);

  return res.json({ message: "Proof submitted for review" });
});

app.get("/api/notifications/me", authRequired, (req, res) => {
  const notifications = db.prepare(`
    SELECT *
    FROM notifications
    WHERE user_id = ?
    ORDER BY created_at DESC
  `).all(req.user.id);
  res.json({ notifications });
});

app.patch("/api/notifications/:notificationId/read", authRequired, (req, res) => {
  const { notificationId } = req.params;
  db.prepare(`
    UPDATE notifications
    SET read = 1
    WHERE id = ? AND user_id = ?
  `).run(notificationId, req.user.id);
  res.json({ message: "Notification marked as read" });
});

app.get("/api/dashboard/me", authRequired, attachSubscriptionState, (req, res) => {
  const scores = db.prepare(`
    SELECT *
    FROM scores
    WHERE user_id = ?
    ORDER BY date_played DESC, created_at DESC
  `).all(req.user.id);

  const selectedCharity = req.user.selected_charity_id
    ? db.prepare("SELECT id, name, description FROM charities WHERE id = ?").get(req.user.selected_charity_id)
    : null;

  const totalDrawsEntered = db.prepare("SELECT COUNT(*) AS total FROM draw_entries WHERE user_id = ?").get(req.user.id).total;
  const pendingDraws = listDraws().filter((draw) => draw.status === "simulated").length;
  const winningsSummary = db.prepare(`
    SELECT
      COALESCE(SUM(amount_cents), 0) AS total_won_cents,
      SUM(CASE WHEN payment_status = 'paid' THEN 1 ELSE 0 END) AS paid_count,
      SUM(CASE WHEN payment_status != 'paid' THEN 1 ELSE 0 END) AS pending_count
    FROM winners
    WHERE user_id = ?
  `).get(req.user.id);

  res.json({
    subscription: req.subscription,
    subscriptionStatus: req.subscriptionStatus,
    scores,
    selectedCharity,
    charityPercentage: req.user.charity_percentage,
    participation: {
      drawsEntered: totalDrawsEntered,
      upcomingDraws: pendingDraws
    },
    winnings: winningsSummary
  });
});

app.get("/api/admin/users", authRequired, roleRequired("admin"), (req, res) => {
  const users = db.prepare(`
    SELECT
      u.id, u.name, u.email, u.role, u.charity_percentage, u.selected_charity_id, u.created_at,
      s.id AS subscription_id, s.status AS subscription_status, s.plan AS subscription_plan, s.renewal_date
    FROM users u
    LEFT JOIN subscriptions s ON s.user_id = u.id
    ORDER BY u.created_at DESC
  `).all();
  res.json({ users });
});

app.put("/api/admin/users/:userId", authRequired, roleRequired("admin"), (req, res) => {
  const { userId } = req.params;
  const { name, role, charityPercentage } = req.body;

  const target = db.prepare("SELECT id FROM users WHERE id = ?").get(userId);
  if (!target) {
    return res.status(404).json({ error: "User not found" });
  }

  db.prepare(`
    UPDATE users
    SET name = COALESCE(?, name),
        role = COALESCE(?, role),
        charity_percentage = COALESCE(?, charity_percentage),
        updated_at = ?
    WHERE id = ?
  `).run(name || null, role || null, charityPercentage || null, now(), userId);

  res.json({ message: "User updated" });
});

app.put("/api/admin/subscriptions/:subscriptionId", authRequired, roleRequired("admin"), (req, res) => {
  const { subscriptionId } = req.params;
  const { status, plan, renewalDate } = req.body;

  const target = db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(subscriptionId);
  if (!target) {
    return res.status(404).json({ error: "Subscription not found" });
  }
  if (status && !["active", "cancelled", "lapsed", "inactive"].includes(status)) {
    return res.status(400).json({ error: "Invalid status value" });
  }
  if (plan && !["monthly", "yearly"].includes(plan)) {
    return res.status(400).json({ error: "Invalid plan value" });
  }
  if (renewalDate && !isValidDate(renewalDate)) {
    return res.status(400).json({ error: "Invalid renewal date" });
  }

  db.prepare(`
    UPDATE subscriptions
    SET
      status = COALESCE(?, status),
      plan = COALESCE(?, plan),
      renewal_date = COALESCE(?, renewal_date),
      updated_at = ?
    WHERE id = ?
  `).run(
    status || null,
    plan || null,
    renewalDate ? dayjs(renewalDate).toISOString() : null,
    now(),
    subscriptionId
  );

  res.json({ message: "Subscription updated by admin" });
});

app.get("/api/admin/charities", authRequired, roleRequired("admin"), (_req, res) => {
  const charities = db.prepare("SELECT * FROM charities ORDER BY updated_at DESC").all();
  res.json({ charities });
});

app.post("/api/admin/charities", authRequired, roleRequired("admin"), (req, res) => {
  const { name, description, imageUrl, upcomingEvents, isFeatured = false, country = "India", status = "active" } = req.body;
  if (!name || !description) {
    return res.status(400).json({ error: "Name and description are required" });
  }

  db.prepare(`
    INSERT INTO charities (id, name, description, image_url, upcoming_events, is_featured, country, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(nanoid(), name, description, imageUrl || null, upcomingEvents || null, isFeatured ? 1 : 0, country, status, now(), now());

  res.status(201).json({ message: "Charity created" });
});

app.put("/api/admin/charities/:charityId", authRequired, roleRequired("admin"), (req, res) => {
  const { charityId } = req.params;
  const { name, description, imageUrl, upcomingEvents, isFeatured, country, status } = req.body;

  const charity = db.prepare("SELECT id FROM charities WHERE id = ?").get(charityId);
  if (!charity) {
    return res.status(404).json({ error: "Charity not found" });
  }

  db.prepare(`
    UPDATE charities
    SET
      name = COALESCE(?, name),
      description = COALESCE(?, description),
      image_url = COALESCE(?, image_url),
      upcoming_events = COALESCE(?, upcoming_events),
      is_featured = COALESCE(?, is_featured),
      country = COALESCE(?, country),
      status = COALESCE(?, status),
      updated_at = ?
    WHERE id = ?
  `).run(
    name || null,
    description || null,
    imageUrl || null,
    upcomingEvents || null,
    Number.isInteger(isFeatured) ? isFeatured : (typeof isFeatured === "boolean" ? (isFeatured ? 1 : 0) : null),
    country || null,
    status || null,
    now(),
    charityId
  );

  res.json({ message: "Charity updated" });
});

app.delete("/api/admin/charities/:charityId", authRequired, roleRequired("admin"), (req, res) => {
  const { charityId } = req.params;
  const charity = db.prepare("SELECT id FROM charities WHERE id = ?").get(charityId);
  if (!charity) {
    return res.status(404).json({ error: "Charity not found" });
  }
  db.prepare("DELETE FROM charities WHERE id = ?").run(charityId);
  res.json({ message: "Charity deleted" });
});

app.get("/api/admin/draw/config", authRequired, roleRequired("admin"), (_req, res) => {
  res.json({ drawMode: getDrawConfig() });
});

app.put("/api/admin/draw/config", authRequired, roleRequired("admin"), (req, res) => {
  const { drawMode } = req.body;
  if (!["random", "algorithmic"].includes(drawMode)) {
    return res.status(400).json({ error: "drawMode must be random or algorithmic" });
  }
  setDrawConfig(drawMode);
  res.json({ message: "Draw mode updated", drawMode });
});

app.post("/api/admin/draw/simulate", authRequired, roleRequired("admin"), (req, res) => {
  const { month, mode } = req.body;
  const result = runDraw({ month, mode, publish: false });
  res.status(201).json({ message: "Simulation complete", result });
});

app.post("/api/admin/draw/publish", authRequired, roleRequired("admin"), (req, res) => {
  const { month, mode } = req.body;
  const result = runDraw({ month, mode, publish: true });
  res.status(201).json({ message: "Draw published", result });
});

app.get("/api/admin/draws", authRequired, roleRequired("admin"), (_req, res) => {
  res.json({ draws: listDraws() });
});

app.get("/api/admin/winners", authRequired, roleRequired("admin"), (_req, res) => {
  const winners = db.prepare(`
    SELECT
      w.*,
      u.name AS user_name,
      u.email AS user_email,
      d.month AS draw_month
    FROM winners w
    INNER JOIN users u ON u.id = w.user_id
    INNER JOIN draws d ON d.id = w.draw_id
    ORDER BY w.created_at DESC
  `).all();
  res.json({ winners });
});

app.post("/api/admin/winners/:winnerId/review", authRequired, roleRequired("admin"), (req, res) => {
  const { winnerId } = req.params;
  const { action } = req.body;
  if (!["approve", "reject"].includes(action)) {
    return res.status(400).json({ error: "Action must be approve or reject" });
  }

  const winner = db.prepare("SELECT * FROM winners WHERE id = ?").get(winnerId);
  if (!winner) {
    return res.status(404).json({ error: "Winner record not found" });
  }

  db.prepare(`
    UPDATE winners
    SET verification_status = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
    WHERE id = ?
  `).run(action === "approve" ? "approved" : "rejected", req.user.id, now(), now(), winnerId);

  res.json({ message: `Winner ${action}d` });
});

app.post("/api/admin/winners/:winnerId/pay", authRequired, roleRequired("admin"), (req, res) => {
  const { winnerId } = req.params;
  const winner = db.prepare("SELECT * FROM winners WHERE id = ?").get(winnerId);
  if (!winner) {
    return res.status(404).json({ error: "Winner record not found" });
  }
  if (winner.verification_status !== "approved") {
    return res.status(400).json({ error: "Winner must be approved before payout" });
  }

  db.prepare(`
    UPDATE winners
    SET payment_status = 'paid', updated_at = ?
    WHERE id = ?
  `).run(now(), winnerId);

  res.json({ message: "Winner payment marked as completed" });
});

app.get("/api/admin/reports/overview", authRequired, roleRequired("admin"), (_req, res) => {
  const totalUsers = db.prepare("SELECT COUNT(*) AS total FROM users WHERE role = 'subscriber'").get().total;
  const activeUsers = db.prepare("SELECT COUNT(*) AS total FROM subscriptions WHERE status = 'active'").get().total;
  const totalPrizePool = db.prepare("SELECT COALESCE(SUM(prize_amount_cents), 0) AS total FROM subscriptions").get().total;
  const totalCharity = db.prepare("SELECT COALESCE(SUM(charity_amount_cents), 0) AS total FROM subscriptions").get().total;
  const totalWinningsPaid = db.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) AS total
    FROM winners
    WHERE payment_status = 'paid'
  `).get().total;

  res.json({
    totalUsers,
    activeUsers,
    totalPrizePoolCents: totalPrizePool,
    totalCharityContributionCents: totalCharity,
    totalWinningsPaidCents: totalWinningsPaid
  });
});

app.get("/api/admin/reports/draw-stats", authRequired, roleRequired("admin"), (_req, res) => {
  const stats = db.prepare(`
    SELECT
      d.month,
      d.mode,
      d.status,
      d.base_prize_pool_cents,
      d.jackpot_cents,
      COUNT(DISTINCT de.user_id) AS participants,
      COUNT(DISTINCT w.id) AS winners
    FROM draws d
    LEFT JOIN draw_entries de ON de.draw_id = d.id
    LEFT JOIN winners w ON w.draw_id = d.id
    GROUP BY d.id
    ORDER BY d.created_at DESC
  `).all();
  res.json({ stats });
});

app.get("/api/admin/reports/emails", authRequired, roleRequired("admin"), (_req, res) => {
  const emails = db.prepare(`
    SELECT e.*, u.email
    FROM email_logs e
    INNER JOIN users u ON u.id = e.user_id
    ORDER BY e.created_at DESC
    LIMIT 200
  `).all();
  res.json({ emails });
});

app.get("/api/admin/plans", authRequired, roleRequired("admin"), (_req, res) => {
  res.json({
    monthlyCents: pricing.monthlyCents,
    yearlyCents: pricing.yearlyCents,
    defaultPrizePercent: pricing.defaultPrizePercent
  });
});

app.get("/api/pricing", (_req, res) => {
  res.json({
    monthlyCents: pricing.monthlyCents,
    yearlyCents: pricing.yearlyCents,
    defaultPrizePercent: pricing.defaultPrizePercent
  });
});

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api")) return next();
  if (req.path.includes(".")) return next();
  return res.sendFile(path.join(process.cwd(), "public", "index.html"));
});

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`Golf Charity Platform running on http://localhost:${port}`);
});
