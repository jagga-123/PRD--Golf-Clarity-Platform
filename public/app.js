const state = {
  token: localStorage.getItem("golf_token"),
  user: null
};

const el = {
  authSection: document.getElementById("authSection"),
  dashboardSection: document.getElementById("dashboardSection"),
  subscriberPanel: document.getElementById("subscriberPanel"),
  adminPanel: document.getElementById("adminPanel"),
  toast: document.getElementById("toast"),
  welcomeHeading: document.getElementById("welcomeHeading"),
  roleBadge: document.getElementById("roleBadge"),
  logoutBtn: document.getElementById("logoutBtn"),
  registerCharitySelect: document.getElementById("registerCharitySelect"),
  charitySelect: document.getElementById("charitySelect"),
  subStatus: document.getElementById("subStatus"),
  subPlan: document.getElementById("subPlan"),
  subRenewal: document.getElementById("subRenewal"),
  scoresList: document.getElementById("scoresList"),
  drawEntrySummary: document.getElementById("drawEntrySummary"),
  upcomingSummary: document.getElementById("upcomingSummary"),
  totalWonSummary: document.getElementById("totalWonSummary"),
  winningsList: document.getElementById("winningsList"),
  drawsList: document.getElementById("drawsList"),
  usersList: document.getElementById("usersList"),
  adminWinnersList: document.getElementById("adminWinnersList"),
  adminCharitiesList: document.getElementById("adminCharitiesList"),
  reportOverview: document.getElementById("reportOverview"),
  drawRunOutput: document.getElementById("drawRunOutput"),
  drawModeSelect: document.getElementById("drawModeSelect")
};

const safeText = (text) => {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
};

const formatMoney = (cents) => {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format((cents || 0) / 100);
};

const showToast = (message, isError = false) => {
  el.toast.textContent = message;
  el.toast.style.background = isError ? "#7f1d1d" : "#182621";
  el.toast.classList.remove("hidden");
  setTimeout(() => el.toast.classList.add("hidden"), 3200);
};

const request = async (url, options = {}) => {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const response = await fetch(url, {
    ...options,
    headers
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || "Request failed");
  }
  return payload;
};

const fillCharitySelect = (select, charities, includeDefault = false) => {
  if (!select) return;
  const options = charities.map((item) => {
    return `<option value="${item.id}">${safeText(item.name)}</option>`;
  });
  select.innerHTML = includeDefault
    ? `<option value="">Select charity</option>${options.join("")}`
    : options.join("");
};

const bootstrapCharities = async () => {
  const { charities } = await request("/api/public/charities");
  fillCharitySelect(el.registerCharitySelect, charities, true);
  fillCharitySelect(el.charitySelect, charities, true);
};

const renderAuthState = () => {
  const isLoggedIn = Boolean(state.user);
  el.authSection.classList.toggle("hidden", isLoggedIn);
  el.dashboardSection.classList.toggle("hidden", !isLoggedIn);
  el.logoutBtn.classList.toggle("hidden", !isLoggedIn);
  if (!isLoggedIn) {
    el.adminPanel.classList.add("hidden");
    el.subscriberPanel.classList.add("hidden");
  }
};

const renderSubscriberData = (dashboard, winnings, drawsData) => {
  const sub = dashboard.subscription;
  el.subStatus.textContent = `Status: ${dashboard.subscriptionStatus || "inactive"}`;
  el.subPlan.textContent = `Plan: ${sub?.plan || "-"}`;
  el.subRenewal.textContent = `Renewal: ${sub?.renewal_date ? new Date(sub.renewal_date).toLocaleDateString() : "-"}`;

  const scoreItems = dashboard.scores.length
    ? dashboard.scores.map((item) => `
      <article class="list-item">
        <strong>${item.score}</strong>
        <p>Date: ${new Date(item.date_played).toLocaleDateString()}</p>
      </article>
    `).join("")
    : `<article class="list-item"><p>No scores yet. Add your first score.</p></article>`;
  el.scoresList.innerHTML = scoreItems;

  const winningsItems = winnings.winnings.length
    ? winnings.winnings.map((item) => `
      <article class="list-item">
        <strong>${item.match_type} · ${formatMoney(item.amount_cents)}</strong>
        <p>Month: ${item.month}</p>
        <p>Verification: ${item.verification_status} · Payment: ${item.payment_status}</p>
        ${item.proof_url ? `<p>Proof: <a href="${safeText(item.proof_url)}" target="_blank" rel="noreferrer">View</a></p>` : ""}
        ${!item.proof_url ? `<button class="ghost-btn btn-small" data-proof-id="${item.id}">Upload Proof URL</button>` : ""}
      </article>
    `).join("")
    : `<article class="list-item"><p>No winnings yet.</p></article>`;
  el.winningsList.innerHTML = winningsItems;

  el.drawEntrySummary.textContent = `Draws Entered: ${dashboard.participation.drawsEntered}`;
  el.upcomingSummary.textContent = `Upcoming Draws: ${dashboard.participation.upcomingDraws}`;
  el.totalWonSummary.textContent = `Total Won: ${formatMoney(winnings.totalWonCents)}`;

  const drawItems = drawsData.draws.length
    ? drawsData.draws.map((draw) => `
      <article class="list-item">
        <strong>${draw.month} · ${draw.status}</strong>
        <p>Mode: ${draw.mode}</p>
        <p>Numbers: ${draw.draw_numbers.join(", ")}</p>
        <p>Base Pool: ${formatMoney(draw.base_prize_pool_cents)}</p>
      </article>
    `).join("")
    : `<article class="list-item"><p>No draws generated yet.</p></article>`;
  el.drawsList.innerHTML = drawItems;
};

const renderAdminData = (overview, users, winners, charities) => {
  el.reportOverview.innerHTML = `
    <article class="list-item"><strong>Total Users:</strong> ${overview.totalUsers}</article>
    <article class="list-item"><strong>Active Subscribers:</strong> ${overview.activeUsers}</article>
    <article class="list-item"><strong>Total Prize Pool:</strong> ${formatMoney(overview.totalPrizePoolCents)}</article>
    <article class="list-item"><strong>Total Charity:</strong> ${formatMoney(overview.totalCharityContributionCents)}</article>
    <article class="list-item"><strong>Total Paid Winnings:</strong> ${formatMoney(overview.totalWinningsPaidCents)}</article>
  `;

  el.usersList.innerHTML = users.users.length
    ? users.users.map((user) => `
      <article class="list-item">
        <strong>${safeText(user.name)} (${safeText(user.role)})</strong>
        <p>${safeText(user.email)}</p>
        <p>Plan: ${user.subscription_plan || "-"}</p>
        <p>Status: ${user.subscription_status || "inactive"}</p>
        ${user.subscription_id ? `
          <div class="btn-row">
            <select data-status-select="${user.subscription_id}">
              <option value="active" ${user.subscription_status === "active" ? "selected" : ""}>active</option>
              <option value="cancelled" ${user.subscription_status === "cancelled" ? "selected" : ""}>cancelled</option>
              <option value="lapsed" ${user.subscription_status === "lapsed" ? "selected" : ""}>lapsed</option>
              <option value="inactive" ${user.subscription_status === "inactive" ? "selected" : ""}>inactive</option>
            </select>
            <select data-plan-select="${user.subscription_id}">
              <option value="monthly" ${user.subscription_plan === "monthly" ? "selected" : ""}>monthly</option>
              <option value="yearly" ${user.subscription_plan === "yearly" ? "selected" : ""}>yearly</option>
            </select>
            <button class="ghost-btn btn-small" data-update-sub="${user.subscription_id}">Update</button>
          </div>
        ` : ""}
      </article>
    `).join("")
    : `<article class="list-item"><p>No users found.</p></article>`;

  el.adminWinnersList.innerHTML = winners.winners.length
    ? winners.winners.map((winner) => `
      <article class="list-item">
        <strong>${safeText(winner.user_name)} · ${winner.match_type}</strong>
        <p>Month: ${winner.draw_month} · ${formatMoney(winner.amount_cents)}</p>
        <p>Verification: ${winner.verification_status} · Payment: ${winner.payment_status}</p>
        ${winner.proof_url ? `<p>Proof: <a href="${safeText(winner.proof_url)}" target="_blank" rel="noreferrer">Open</a></p>` : "<p>No proof submitted</p>"}
        <div class="btn-row">
          <button class="ghost-btn btn-small" data-review-id="${winner.id}" data-action="approve">Approve</button>
          <button class="ghost-btn btn-small" data-review-id="${winner.id}" data-action="reject">Reject</button>
          <button class="btn btn-small" data-pay-id="${winner.id}">Mark Paid</button>
        </div>
      </article>
    `).join("")
    : `<article class="list-item"><p>No winners yet.</p></article>`;

  el.adminCharitiesList.innerHTML = charities.charities.length
    ? charities.charities.map((charity) => `
      <article class="list-item">
        <strong>${safeText(charity.name)}</strong>
        <p>${safeText(charity.description)}</p>
        <p>Status: ${safeText(charity.status)} · Featured: ${charity.is_featured ? "Yes" : "No"}</p>
        <button class="ghost-btn btn-small" data-delete-charity="${charity.id}">Delete</button>
      </article>
    `).join("")
    : `<article class="list-item"><p>No charities available.</p></article>`;
};

const loadDashboard = async () => {
  if (!state.user) return;

  if (state.user.role === "admin") {
    el.subscriberPanel.classList.add("hidden");
    el.adminPanel.classList.remove("hidden");

    const [drawConfig, overview, users, winners, charities] = await Promise.all([
      request("/api/admin/draw/config"),
      request("/api/admin/reports/overview"),
      request("/api/admin/users"),
      request("/api/admin/winners"),
      request("/api/admin/charities")
    ]);
    el.drawModeSelect.value = drawConfig.drawMode;
    renderAdminData(overview, users, winners, charities);
  } else {
    el.adminPanel.classList.add("hidden");
    el.subscriberPanel.classList.remove("hidden");
    const [dashboard, winnings, drawsData, publicCharities] = await Promise.all([
      request("/api/dashboard/me"),
      request("/api/winnings/me"),
      request("/api/draws"),
      request("/api/public/charities")
    ]);
    fillCharitySelect(el.charitySelect, publicCharities.charities, true);
    if (dashboard.selectedCharity?.id) {
      el.charitySelect.value = dashboard.selectedCharity.id;
    }
    document.querySelector("#charityPreferenceForm [name='charityPercentage']").value = dashboard.charityPercentage || 10;
    renderSubscriberData(dashboard, winnings, drawsData);
  }
};

const restoreSession = async () => {
  if (!state.token) {
    renderAuthState();
    return;
  }
  try {
    const { user } = await request("/api/auth/me");
    state.user = user;
    el.welcomeHeading.textContent = `Welcome, ${user.name}`;
    el.roleBadge.textContent = user.role === "admin" ? "Administrator" : "Registered Subscriber";
    renderAuthState();
    await loadDashboard();
  } catch (error) {
    localStorage.removeItem("golf_token");
    state.token = null;
    state.user = null;
    renderAuthState();
  }
};

document.getElementById("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    const payload = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: form.get("email"),
        password: form.get("password")
      })
    });
    state.user = payload.user;
    state.token = payload.token;
    localStorage.setItem("golf_token", payload.token);
    el.welcomeHeading.textContent = `Welcome, ${payload.user.name}`;
    el.roleBadge.textContent = payload.user.role === "admin" ? "Administrator" : "Registered Subscriber";
    renderAuthState();
    await loadDashboard();
    showToast("Login successful");
  } catch (error) {
    showToast(error.message, true);
  }
});

document.getElementById("registerForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    const payload = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: form.get("name"),
        email: form.get("email"),
        password: form.get("password"),
        charityId: form.get("charityId") || null,
        charityPercentage: Number(form.get("charityPercentage"))
      })
    });
    state.user = payload.user;
    state.token = payload.token;
    localStorage.setItem("golf_token", payload.token);
    el.welcomeHeading.textContent = `Welcome, ${payload.user.name}`;
    el.roleBadge.textContent = "Registered Subscriber";
    renderAuthState();
    await loadDashboard();
    showToast("Account created");
  } catch (error) {
    showToast(error.message, true);
  }
});

el.logoutBtn.addEventListener("click", () => {
  state.user = null;
  state.token = null;
  localStorage.removeItem("golf_token");
  renderAuthState();
  showToast("Logged out");
});

document.querySelectorAll("[data-plan]").forEach((button) => {
  button.addEventListener("click", async () => {
    try {
      await request("/api/subscriptions/subscribe", {
        method: "POST",
        body: JSON.stringify({ plan: button.dataset.plan })
      });
      await loadDashboard();
      showToast("Subscription activated");
    } catch (error) {
      showToast(error.message, true);
    }
  });
});

document.getElementById("cancelSubscriptionBtn")?.addEventListener("click", async () => {
  try {
    await request("/api/subscriptions/cancel", { method: "POST" });
    await loadDashboard();
    showToast("Subscription cancelled");
  } catch (error) {
    showToast(error.message, true);
  }
});

document.getElementById("scoreForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    await request("/api/scores", {
      method: "POST",
      body: JSON.stringify({
        score: Number(form.get("score")),
        datePlayed: form.get("datePlayed")
      })
    });
    event.currentTarget.reset();
    await loadDashboard();
    showToast("Score added");
  } catch (error) {
    showToast(error.message, true);
  }
});

document.getElementById("charityPreferenceForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    await request("/api/profile/charity", {
      method: "PUT",
      body: JSON.stringify({
        charityId: form.get("charityId") || null,
        charityPercentage: Number(form.get("charityPercentage"))
      })
    });
    await loadDashboard();
    showToast("Charity preference updated");
  } catch (error) {
    showToast(error.message, true);
  }
});

document.getElementById("winningsList")?.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-proof-id]");
  if (!target) return;
  const proofUrl = prompt("Paste proof URL (screenshot link):");
  if (!proofUrl) return;
  try {
    await request(`/api/winners/${target.dataset.proofId}/proof`, {
      method: "POST",
      body: JSON.stringify({ proofUrl })
    });
    await loadDashboard();
    showToast("Proof submitted");
  } catch (error) {
    showToast(error.message, true);
  }
});

document.getElementById("drawModeForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    await request("/api/admin/draw/config", {
      method: "PUT",
      body: JSON.stringify({ drawMode: form.get("drawMode") })
    });
    showToast("Draw mode updated");
  } catch (error) {
    showToast(error.message, true);
  }
});

const runDrawAction = async (publish) => {
  const form = new FormData(document.getElementById("drawModeForm"));
  const month = form.get("month");
  if (!month || !/^\d{4}-\d{2}$/.test(month)) {
    showToast("Month format should be YYYY-MM", true);
    return;
  }
  const endpoint = publish ? "/api/admin/draw/publish" : "/api/admin/draw/simulate";
  try {
    const result = await request(endpoint, {
      method: "POST",
      body: JSON.stringify({
        month,
        mode: form.get("drawMode")
      })
    });
    const data = result.result;
    el.drawRunOutput.innerHTML = `
      <article class="list-item">
        <strong>${publish ? "Published" : "Simulated"} Draw · ${data.month}</strong>
        <p>Numbers: ${data.drawNumbers.join(", ")}</p>
        <p>Participants: ${data.participants}</p>
        <p>Potential Winners: 5M ${data.potentialWinners.fiveMatch}, 4M ${data.potentialWinners.fourMatch}, 3M ${data.potentialWinners.threeMatch}</p>
        <p>Rollover Jackpot: ${formatMoney(data.jackpotRolloverCents)}</p>
      </article>
    `;
    await loadDashboard();
    showToast(publish ? "Draw published" : "Simulation completed");
  } catch (error) {
    showToast(error.message, true);
  }
};

document.getElementById("simulateDrawBtn")?.addEventListener("click", () => runDrawAction(false));
document.getElementById("publishDrawBtn")?.addEventListener("click", () => runDrawAction(true));

document.getElementById("adminWinnersList")?.addEventListener("click", async (event) => {
  const reviewBtn = event.target.closest("[data-review-id]");
  const payBtn = event.target.closest("[data-pay-id]");
  try {
    if (reviewBtn) {
      await request(`/api/admin/winners/${reviewBtn.dataset.reviewId}/review`, {
        method: "POST",
        body: JSON.stringify({ action: reviewBtn.dataset.action })
      });
      showToast(`Winner ${reviewBtn.dataset.action}d`);
      await loadDashboard();
      return;
    }
    if (payBtn) {
      await request(`/api/admin/winners/${payBtn.dataset.payId}/pay`, { method: "POST" });
      showToast("Payment marked as paid");
      await loadDashboard();
    }
  } catch (error) {
    showToast(error.message, true);
  }
});

document.getElementById("usersList")?.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-update-sub]");
  if (!button) return;
  const subscriptionId = button.dataset.updateSub;
  const status = document.querySelector(`[data-status-select='${subscriptionId}']`)?.value;
  const plan = document.querySelector(`[data-plan-select='${subscriptionId}']`)?.value;
  try {
    await request(`/api/admin/subscriptions/${subscriptionId}`, {
      method: "PUT",
      body: JSON.stringify({ status, plan })
    });
    showToast("Subscription updated");
    await loadDashboard();
  } catch (error) {
    showToast(error.message, true);
  }
});

document.getElementById("adminCharityForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    await request("/api/admin/charities", {
      method: "POST",
      body: JSON.stringify({
        name: form.get("name"),
        description: form.get("description"),
        imageUrl: form.get("imageUrl"),
        upcomingEvents: form.get("upcomingEvents"),
        country: form.get("country"),
        status: form.get("status"),
        isFeatured: Boolean(form.get("isFeatured"))
      })
    });
    event.currentTarget.reset();
    await loadDashboard();
    showToast("Charity created");
  } catch (error) {
    showToast(error.message, true);
  }
});

document.getElementById("adminCharitiesList")?.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-delete-charity]");
  if (!target) return;
  if (!confirm("Delete this charity?")) return;
  try {
    await request(`/api/admin/charities/${target.dataset.deleteCharity}`, { method: "DELETE" });
    await loadDashboard();
    showToast("Charity deleted");
  } catch (error) {
    showToast(error.message, true);
  }
});

const init = async () => {
  try {
    await bootstrapCharities();
  } catch (error) {
    showToast("Could not load charities", true);
  }
  await restoreSession();
};

init();
