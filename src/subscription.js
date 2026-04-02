const dayjs = require("dayjs");
const { db, now } = require("./db");
const { pricing, constraints } = require("./config");

const getCurrentSubscription = (userId) => {
  return db
    .prepare(`
      SELECT *
      FROM subscriptions
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT 1
    `)
    .get(userId);
};

const normalizeStatus = (subscription) => {
  if (!subscription) {
    return { status: "inactive", subscription: null };
  }

  const today = dayjs();
  const endDate = dayjs(subscription.end_date);
  let status = subscription.status;

  if (status === "active" && endDate.isBefore(today, "day")) {
    status = "lapsed";
    db.prepare("UPDATE subscriptions SET status = 'lapsed', updated_at = ? WHERE id = ?")
      .run(now(), subscription.id);
  }

  const updatedSub = db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(subscription.id);
  return { status, subscription: updatedSub };
};

const createOrRenewSubscription = ({ userId, plan, charityPercentage }) => {
  const isYearly = plan === "yearly";
  const amountCents = isYearly ? pricing.yearlyCents : pricing.monthlyCents;
  const startDate = dayjs();
  const endDate = isYearly ? startDate.add(1, "year") : startDate.add(1, "month");
  const charityShare = Math.max(charityPercentage, constraints.minCharityPercent) / 100;
  const charityAmountCents = Math.round(amountCents * charityShare);
  const prizeAmountCents = Math.round(amountCents * (pricing.defaultPrizePercent / 100));
  const stamp = now();

  const existing = getCurrentSubscription(userId);
  if (existing) {
    db.prepare(`
      UPDATE subscriptions
      SET plan = ?, status = 'active', start_date = ?, end_date = ?, renewal_date = ?,
          amount_cents = ?, charity_amount_cents = ?, prize_amount_cents = ?, cancel_at_period_end = 0,
          updated_at = ?
      WHERE id = ?
    `).run(
      plan,
      startDate.toISOString(),
      endDate.toISOString(),
      endDate.toISOString(),
      amountCents,
      charityAmountCents,
      prizeAmountCents,
      stamp,
      existing.id
    );
    return db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(existing.id);
  }

  const id = `sub_${userId}`;
  db.prepare(`
    INSERT INTO subscriptions (
      id, user_id, plan, status, start_date, end_date, renewal_date,
      amount_cents, charity_amount_cents, prize_amount_cents, cancel_at_period_end, created_at, updated_at
    )
    VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(
    id,
    userId,
    plan,
    startDate.toISOString(),
    endDate.toISOString(),
    endDate.toISOString(),
    amountCents,
    charityAmountCents,
    prizeAmountCents,
    stamp,
    stamp
  );

  return db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(id);
};

const ensureActiveSubscription = (req, res, next) => {
  const current = getCurrentSubscription(req.user.id);
  const { status, subscription } = normalizeStatus(current);
  req.subscription = subscription;
  req.subscriptionStatus = status;

  if (status !== "active") {
    return res.status(402).json({
      error: "Active subscription required",
      subscriptionStatus: status
    });
  }

  next();
};

module.exports = {
  getCurrentSubscription,
  normalizeStatus,
  createOrRenewSubscription,
  ensureActiveSubscription
};
