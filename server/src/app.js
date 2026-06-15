const express = require("express");
const cors = require("cors");
const dayjs = require("dayjs");
const path = require("path");
const fs = require("fs");

const db = require("./db");
const {
  CATEGORIES,
  POINT_RULES,
  ensureSlotsForDate,
  isSuspended,
  checkAndApplySuspension,
  promoteWaitlist,
  countNoShowRecent,
  addCreditPoints,
  recalculateUserLevel,
  getUserLevel,
  getAllLevels,
  getLevelByKey,
  updateLevel,
  getUserCreditInfo,
  countActiveBookings,
  canBookNow,
  getLevelDistribution,
  getHighLevelByResource,
} = require("./utils");

const app = express();
app.use(cors());
app.use(express.json());

const currentUser = (req) => {
  const uid = Number(req.headers["x-user-id"] || 1);
  return (
    db.prepare("SELECT * FROM users WHERE id=?").get(uid) ||
    db.prepare("SELECT * FROM users ORDER BY id LIMIT 1").get()
  );
};

app.get("/api/me", (req, res) => {
  const u = currentUser(req);
  if (!u) return res.json({ user: null });
  const suspended = isSuspended(u.id);
  const noShow30 = countNoShowRecent(u.id, 30);
  const creditLogs = db
    .prepare(
      "SELECT * FROM credit_logs WHERE user_id=? ORDER BY created_at DESC LIMIT 20",
    )
    .all(u.id);
  const credit = getUserCreditInfo(u.id);
  const activeBookings = countActiveBookings(u.id);
  res.json({
    user: u,
    suspended,
    noShow30,
    creditLogs,
    credit,
    activeBookings,
  });
});

app.get("/api/users", (req, res) => {
  const list = db
    .prepare(
      `
    SELECT u.*,
      l.name level_name, l.icon level_icon, l.color level_color,
      (SELECT COUNT(*) FROM suspensions s WHERE s.user_id=u.id AND s.active=1
        AND s.start_date<=date('now','localtime') AND s.end_date>=date('now','localtime')) suspended,
      (SELECT COUNT(*) FROM bookings b WHERE b.user_id=u.id AND b.status='no_show'
        AND b.created_at>=datetime('now','localtime','-30 days')) no_show_30
    FROM users u
    LEFT JOIN credit_levels l ON l.level_key = u.credit_level
    ORDER BY u.id
  `,
    )
    .all();
  res.json(list);
});

app.post("/api/users/:id/suspend", (req, res) => {
  const { days, reason } = req.body;
  const start = dayjs().format("YYYY-MM-DD");
  const end = dayjs()
    .add(Number(days) || 7, "day")
    .format("YYYY-MM-DD");
  db.prepare(
    "INSERT INTO suspensions (user_id,start_date,end_date,reason,active) VALUES (?,?,?,?,1)",
  ).run(req.params.id, start, end, reason || "管理员手动封禁");
  res.json({ ok: true });
});

app.post("/api/users/:id/unsuspend", (req, res) => {
  db.prepare(
    `UPDATE suspensions SET active=0 WHERE user_id=? AND active=1
     AND start_date<=date('now','localtime') AND end_date>=date('now','localtime')`,
  ).run(req.params.id);
  res.json({ ok: true });
});

app.get("/api/resources", (req, res) => {
  const { category } = req.query;
  let q = "SELECT * FROM resources";
  const params = [];
  if (category) {
    q += " WHERE category=?";
    params.push(category);
  }
  q += " ORDER BY category, id";
  const list = db
    .prepare(q)
    .all(...params)
    .map((r) => ({
      ...r,
      meta: r.meta ? JSON.parse(r.meta) : null,
      category_label: CATEGORIES[r.category]?.label,
      category_icon: CATEGORIES[r.category]?.icon,
    }));
  res.json(list);
});

app.get("/api/resources/:id", (req, res) => {
  const r = db.prepare("SELECT * FROM resources WHERE id=?").get(req.params.id);
  if (!r) return res.status(404).json({ error: "资源不存在" });
  r.meta = r.meta ? JSON.parse(r.meta) : null;
  r.category_label = CATEGORIES[r.category]?.label;
  r.category_icon = CATEGORIES[r.category]?.icon;
  res.json(r);
});

app.post("/api/resources", (req, res) => {
  const body = req.body;
  const id = db
    .prepare(
      `INSERT INTO resources (category,name,description,capacity,open_time,close_time,slot_minutes,status,meta)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      body.category,
      body.name,
      body.description || "",
      Number(body.capacity) || 1,
      body.open_time || "08:00",
      body.close_time || "22:00",
      Number(body.slot_minutes) || 60,
      body.status || "available",
      body.meta ? JSON.stringify(body.meta) : null,
    ).lastInsertRowid;
  res.json({ id, ok: true });
});

app.put("/api/resources/:id", (req, res) => {
  const body = req.body;
  const info = db
    .prepare(
      `UPDATE resources SET category=?,name=?,description=?,capacity=?,open_time=?,close_time=?,
     slot_minutes=?,status=?,meta=? WHERE id=?`,
    )
    .run(
      body.category,
      body.name,
      body.description || "",
      Number(body.capacity) || 1,
      body.open_time,
      body.close_time,
      Number(body.slot_minutes) || 60,
      body.status,
      body.meta ? JSON.stringify(body.meta) : null,
      req.params.id,
    );
  res.json({ ok: true, changes: info.changes });
});

app.patch("/api/resources/:id/status", (req, res) => {
  const { status } = req.body;
  if (!["available", "full", "maintenance"].includes(status))
    return res.status(400).json({ error: "状态非法" });
  db.prepare("UPDATE resources SET status=? WHERE id=?").run(
    status,
    req.params.id,
  );
  if (status === "maintenance") {
    db.prepare(
      "UPDATE time_slots SET status='maintenance' WHERE resource_id=?",
    ).run(req.params.id);
  }
  if (status === "available") {
    db.prepare(
      "UPDATE time_slots SET status='available' WHERE resource_id=?",
    ).run(req.params.id);
  }
  res.json({ ok: true });
});

app.delete("/api/resources/:id", (req, res) => {
  db.prepare("DELETE FROM resources WHERE id=?").run(req.params.id);
  res.json({ ok: true });
});

app.get("/api/resources/:id/slots", (req, res) => {
  const date = req.query.date || dayjs().format("YYYY-MM-DD");
  const r = db.prepare("SELECT * FROM resources WHERE id=?").get(req.params.id);
  if (!r) return res.status(404).json({ error: "资源不存在" });
  if (r.category === "apartment") {
    const from = req.query.from || dayjs().format("YYYY-MM-DD");
    const to = req.query.to || dayjs().add(90, "day").format("YYYY-MM-DD");
    const occupied = db
      .prepare(
        `SELECT start_date,end_date,qty FROM bookings
       WHERE resource_id=? AND status='confirmed' AND booking_type='range'
       AND NOT (end_date<? OR start_date>?)`,
      )
      .all(req.params.id, from, to);
    return res.json({ bookingType: "range", capacity: r.capacity, occupied });
  }
  const slots = ensureSlotsForDate(r.id, date).map((s) => ({
    ...s,
    remaining: s.capacity - s.booked,
    rate: s.capacity > 0 ? Math.round((s.booked / s.capacity) * 100) : 0,
  }));
  res.json({ bookingType: "slot", capacity: r.capacity, slots });
});

app.get("/api/resources/:id/waitlist", (req, res) => {
  const list = db
    .prepare(
      `
    SELECT w.*, u.name user_name, u.phone user_phone, u.room_no
    FROM waitlist w JOIN users u ON u.id=w.user_id
    WHERE w.resource_id=? AND w.status='waiting'
    ORDER BY w.position, w.created_at
  `,
    )
    .all(req.params.id);
  res.json(list);
});

app.post("/api/bookings", (req, res) => {
  const u = currentUser(req);
  const sus = isSuspended(u.id);
  if (sus)
    return res
      .status(403)
      .json({ error: `账号已被限制，至${sus.end_date}`, suspension: sus });

  const {
    resource_id,
    slot_id,
    booking_type,
    start_date,
    end_date,
    qty,
    to_waitlist,
  } = req.body;
  const r = db.prepare("SELECT * FROM resources WHERE id=?").get(resource_id);
  if (!r) return res.status(404).json({ error: "资源不存在" });
  if (r.status === "maintenance")
    return res.status(400).json({ error: "资源维护中，暂不可预约" });

  let targetDate = start_date;
  if (slot_id) {
    const s = db
      .prepare("SELECT slot_date FROM time_slots WHERE id=?")
      .get(slot_id);
    if (s) targetDate = s.slot_date;
  }
  const checkResult = canBookNow(
    u.id,
    targetDate || dayjs().format("YYYY-MM-DD"),
  );
  if (!checkResult.ok) {
    return res.status(403).json({ error: checkResult.msg });
  }

  const quantity = Math.max(1, Number(qty) || 1);
  const tx = db.transaction(() => {
    if (booking_type === "range" || r.category === "apartment") {
      const overlap = db
        .prepare(
          `SELECT COALESCE(SUM(qty),0) s FROM bookings
         WHERE resource_id=? AND status='confirmed' AND booking_type='range'
         AND NOT (end_date<? OR start_date>?)`,
        )
        .get(resource_id, start_date, end_date).s;
      if (overlap + quantity > r.capacity) {
        if (to_waitlist) {
          const pos = db
            .prepare(
              `SELECT COALESCE(MAX(position),0)+1 p FROM waitlist
             WHERE resource_id=? AND status='waiting' AND start_date=? AND end_date=?`,
            )
            .get(resource_id, start_date, end_date).p;
          const wid = db
            .prepare(
              `INSERT INTO waitlist (user_id,resource_id,slot_id,booking_type,start_date,end_date,qty,position,status)
             VALUES (?,?,?,'range',?,?,?,?, 'waiting')`,
            )
            .run(
              u.id,
              resource_id,
              null,
              start_date,
              end_date,
              quantity,
              pos,
            ).lastInsertRowid;
          return { waitlist: true, waitlistId: wid, position: pos };
        }
        throw new Error("该时段房源已被预订");
      }
      const bid = db
        .prepare(
          `INSERT INTO bookings (user_id,resource_id,slot_id,booking_type,start_date,end_date,qty,status)
         VALUES (?,?,?,'range',?,?,?, 'confirmed')`,
        )
        .run(
          u.id,
          resource_id,
          null,
          start_date,
          end_date,
          quantity,
        ).lastInsertRowid;
      return { id: bid, waitlist: false };
    }

    const slot = db.prepare("SELECT * FROM time_slots WHERE id=?").get(slot_id);
    if (!slot) throw new Error("时段不存在");
    if (slot.status === "maintenance") throw new Error("时段维护中");
    if (slot.booked + quantity > slot.capacity) {
      if (to_waitlist) {
        const pos = db
          .prepare(
            `SELECT COALESCE(MAX(position),0)+1 p FROM waitlist
           WHERE slot_id=? AND status='waiting'`,
          )
          .get(slot_id).p;
        const wid = db
          .prepare(
            `INSERT INTO waitlist (user_id,resource_id,slot_id,booking_type,start_date,end_date,qty,position,status)
           VALUES (?,?,?,'slot',NULL,NULL,?,?, 'waiting')`,
          )
          .run(u.id, resource_id, slot_id, quantity, pos).lastInsertRowid;
        return { waitlist: true, waitlistId: wid, position: pos };
      }
      throw new Error("时段已满");
    }
    const bid = db
      .prepare(
        `INSERT INTO bookings (user_id,resource_id,slot_id,booking_type,start_date,end_date,qty,status)
       VALUES (?,?,?,'slot',NULL,NULL,?, 'confirmed')`,
      )
      .run(u.id, resource_id, slot_id, quantity).lastInsertRowid;
    db.prepare("UPDATE time_slots SET booked=booked+? WHERE id=?").run(
      quantity,
      slot_id,
    );
    return { id: bid, waitlist: false };
  });

  try {
    const result = tx();
    res.json({ ok: true, ...result });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/bookings/:id/cancel", (req, res) => {
  const u = currentUser(req);
  const b = db.prepare("SELECT * FROM bookings WHERE id=?").get(req.params.id);
  if (!b) return res.status(404).json({ error: "预约不存在" });
  if (b.user_id !== u.id && !u.is_admin)
    return res.status(403).json({ error: "无权取消他人预约" });
  if (b.status !== "confirmed")
    return res.status(400).json({ error: "当前状态不可取消" });

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE bookings SET status='cancelled', cancelled_at=datetime('now','localtime') WHERE id=?`,
    ).run(b.id);
    if (b.slot_id) {
      db.prepare("UPDATE time_slots SET booked=MAX(0,booked-?) WHERE id=?").run(
        b.qty,
        b.slot_id,
      );
    }
  });
  tx();

  if (b.slot_id) promoteWaitlist(b.slot_id);
  else if (b.booking_type === "range")
    promoteWaitlist(null, b.resource_id, {
      start: b.start_date,
      end: b.end_date,
    });

  res.json({ ok: true });
});

app.post("/api/bookings/:id/checkin", (req, res) => {
  const u = currentUser(req);
  if (!u.is_admin) return res.status(403).json({ error: "仅管理员可操作" });
  const b = db.prepare("SELECT * FROM bookings WHERE id=?").get(req.params.id);
  if (!b || b.status !== "confirmed")
    return res.status(400).json({ error: "状态不合法" });
  db.prepare(
    `UPDATE bookings SET status='checked_in', checked_in_at=datetime('now','localtime') WHERE id=?`,
  ).run(b.id);
  const levelResult = addCreditPoints(
    b.user_id,
    POINT_RULES.CHECK_IN,
    "reward",
    "按时到场核销",
    b.id,
  );
  res.json({
    ok: true,
    points_added: POINT_RULES.CHECK_IN,
    level_changed: levelResult?.level_changed,
    new_level: levelResult?.new_level,
  });
});

app.post("/api/bookings/:id/noshow", (req, res) => {
  const u = currentUser(req);
  if (!u.is_admin) return res.status(403).json({ error: "仅管理员可操作" });
  const b = db.prepare("SELECT * FROM bookings WHERE id=?").get(req.params.id);
  if (!b || b.status !== "confirmed")
    return res.status(400).json({ error: "状态不合法" });
  const tx = db.transaction(() => {
    db.prepare(
      "UPDATE bookings SET status='no_show', no_show=1 WHERE id=?",
    ).run(b.id);
    if (b.slot_id)
      db.prepare("UPDATE time_slots SET booked=MAX(0,booked-?) WHERE id=?").run(
        b.qty,
        b.slot_id,
      );
  });
  tx();
  const levelResult = addCreditPoints(
    b.user_id,
    POINT_RULES.NO_SHOW,
    "penalty",
    "预约未到场/爽约",
    b.id,
  );
  const suspendedNow = checkAndApplySuspension(b.user_id);
  if (b.slot_id) promoteWaitlist(b.slot_id);
  res.json({
    ok: true,
    points_deducted: Math.abs(POINT_RULES.NO_SHOW),
    suspendedNow,
    level_changed: levelResult?.level_changed,
    new_level: levelResult?.new_level,
  });
});

app.post("/api/waitlist/:id/cancel", (req, res) => {
  const u = currentUser(req);
  const w = db.prepare("SELECT * FROM waitlist WHERE id=?").get(req.params.id);
  if (!w) return res.status(404).json({ error: "候补不存在" });
  if (w.user_id !== u.id && !u.is_admin)
    return res.status(403).json({ error: "无权限" });
  db.prepare("UPDATE waitlist SET status='cancelled' WHERE id=?").run(w.id);
  res.json({ ok: true });
});

app.get("/api/bookings/mine", (req, res) => {
  const u = currentUser(req);
  const { status } = req.query;
  let q = `
    SELECT b.*, r.name resource_name, r.category,
      ts.slot_date, ts.start_time, ts.end_time
    FROM bookings b
    JOIN resources r ON r.id=b.resource_id
    LEFT JOIN time_slots ts ON ts.id=b.slot_id
    WHERE b.user_id=?
  `;
  const params = [u.id];
  if (status) {
    q += " AND b.status=?";
    params.push(status);
  }
  q += " ORDER BY b.created_at DESC";
  const list = db
    .prepare(q)
    .all(...params)
    .map((b) => ({
      ...b,
      category_label: CATEGORIES[b.category]?.label,
      category_icon: CATEGORIES[b.category]?.icon,
    }));
  const waitlist = db
    .prepare(
      `
    SELECT w.*, r.name resource_name, r.category,
      ts.slot_date, ts.start_time, ts.end_time
    FROM waitlist w JOIN resources r ON r.id=w.resource_id
    LEFT JOIN time_slots ts ON ts.id=w.slot_id
    WHERE w.user_id=? AND w.status='waiting'
    ORDER BY w.created_at DESC
  `,
    )
    .all(u.id)
    .map((w) => ({
      ...w,
      category_label: CATEGORIES[w.category]?.label,
      category_icon: CATEGORIES[w.category]?.icon,
    }));
  res.json({ bookings: list, waitlist });
});

app.get("/api/bookings", (req, res) => {
  const { resource_id, status, from, to } = req.query;
  let q = `
    SELECT b.*, u.name user_name, u.phone, u.room_no,
      r.name resource_name, r.category,
      ts.slot_date, ts.start_time, ts.end_time
    FROM bookings b
    JOIN users u ON u.id=b.user_id
    JOIN resources r ON r.id=b.resource_id
    LEFT JOIN time_slots ts ON ts.id=b.slot_id
    WHERE 1=1
  `;
  const params = [];
  if (resource_id) {
    q += " AND b.resource_id=?";
    params.push(resource_id);
  }
  if (status) {
    q += " AND b.status=?";
    params.push(status);
  }
  if (from) {
    q += " AND b.created_at>=?";
    params.push(from);
  }
  if (to) {
    q += " AND b.created_at<=?";
    params.push(to);
  }
  q += " ORDER BY b.created_at DESC LIMIT 500";
  const list = db
    .prepare(q)
    .all(...params)
    .map((b) => ({
      ...b,
      category_label: CATEGORIES[b.category]?.label,
      category_icon: CATEGORIES[b.category]?.icon,
    }));
  res.json(list);
});

app.get("/api/stats/overview", (req, res) => {
  const totalUsers = db
    .prepare("SELECT COUNT(*) c FROM users WHERE is_admin=0")
    .get().c;
  const totalResources = db.prepare("SELECT COUNT(*) c FROM resources").get().c;
  const todayBookings = db
    .prepare(
      "SELECT COUNT(*) c FROM bookings WHERE date(created_at)=date('now','localtime')",
    )
    .get().c;
  const waitingCount = db
    .prepare("SELECT COUNT(*) c FROM waitlist WHERE status='waiting'")
    .get().c;
  res.json({ totalUsers, totalResources, todayBookings, waitingCount });
});

app.get("/api/stats/by-resource", (req, res) => {
  const { from, to } = req.query;
  const f = from || dayjs().subtract(30, "day").format("YYYY-MM-DD");
  const t = to || dayjs().format("YYYY-MM-DD");
  const rows = db
    .prepare(
      `
    SELECT r.id, r.name, r.category,
      (SELECT COUNT(*) FROM bookings b
        WHERE b.resource_id=r.id AND b.status IN ('confirmed','checked_in','no_show')
        AND date(b.created_at) BETWEEN ? AND ?) total_bookings,
      (SELECT COUNT(*) FROM bookings b
        WHERE b.resource_id=r.id AND b.status='no_show'
        AND date(b.created_at) BETWEEN ? AND ?) no_show_count,
      (SELECT COUNT(*) FROM bookings b
        WHERE b.resource_id=r.id AND b.status='checked_in'
        AND date(b.created_at) BETWEEN ? AND ?) checked_in_count
    FROM resources r ORDER BY total_bookings DESC
  `,
    )
    .all(f, t, f, t, f, t)
    .map((r) => ({
      ...r,
      category_label: CATEGORIES[r.category]?.label,
      category_icon: CATEGORIES[r.category]?.icon,
      no_show_rate:
        r.total_bookings > 0
          ? Math.round((r.no_show_count / r.total_bookings) * 100)
          : 0,
      checkin_rate:
        r.total_bookings > 0
          ? Math.round((r.checked_in_count / r.total_bookings) * 100)
          : 0,
    }));
  res.json(rows);
});

app.get("/api/stats/by-slot", (req, res) => {
  const { resource_id, date } = req.query;
  if (!resource_id || !date) return res.json([]);
  ensureSlotsForDate(Number(resource_id), date);
  const rows = db
    .prepare(
      `
    SELECT ts.*, r.name resource_name,
      (SELECT COUNT(*) FROM bookings b WHERE b.slot_id=ts.id AND b.status='no_show') no_show_in_slot,
      (SELECT COUNT(*) FROM bookings b WHERE b.slot_id=ts.id AND b.status='checked_in') checked_in_slot
    FROM time_slots ts JOIN resources r ON r.id=ts.resource_id
    WHERE ts.resource_id=? AND ts.slot_date=?
    ORDER BY ts.start_time
  `,
    )
    .all(resource_id, date)
    .map((s) => ({
      ...s,
      booking_rate:
        s.capacity > 0 ? Math.round((s.booked / s.capacity) * 100) : 0,
      noshow_rate:
        s.booked > 0 ? Math.round((s.no_show_in_slot / s.booked) * 100) : 0,
    }));
  res.json(rows);
});

app.get("/api/stats/trend", (req, res) => {
  const days = Number(req.query.days) || 7;
  const arr = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = dayjs().subtract(i, "day").format("YYYY-MM-DD");
    const total = db
      .prepare("SELECT COUNT(*) c FROM bookings WHERE date(created_at)=?")
      .get(d).c;
    const ns = db
      .prepare(
        "SELECT COUNT(*) c FROM bookings WHERE date(created_at)=? AND status='no_show'",
      )
      .get(d).c;
    arr.push({
      date: d,
      total,
      no_show: ns,
      noshow_rate: total ? Math.round((ns / total) * 100) : 0,
    });
  }
  res.json(arr);
});

app.get("/api/meta/categories", (req, res) => {
  res.json(Object.entries(CATEGORIES).map(([k, v]) => ({ key: k, ...v })));
});

app.get("/api/credit/levels", (req, res) => {
  const levels = getAllLevels();
  res.json(levels);
});

app.get("/api/credit/levels/:key", (req, res) => {
  const level = getLevelByKey(req.params.key);
  if (!level) return res.status(404).json({ error: "等级不存在" });
  res.json(level);
});

app.put("/api/credit/levels/:key", (req, res) => {
  const u = currentUser(req);
  if (!u.is_admin) return res.status(403).json({ error: "仅管理员可操作" });
  const ok = updateLevel(req.params.key, req.body);
  if (!ok) return res.status(400).json({ error: "更新失败" });
  const usersAffected = db
    .prepare("SELECT id FROM users WHERE is_admin=0")
    .all()
    .forEach((user) => recalculateUserLevel(user.id));
  res.json({ ok: true });
});

app.post("/api/users/:id/adjust-credit", (req, res) => {
  const admin = currentUser(req);
  if (!admin.is_admin) return res.status(403).json({ error: "仅管理员可操作" });
  const { points, reason } = req.body;
  if (!points || isNaN(Number(points)))
    return res.status(400).json({ error: "积分值非法" });
  const userId = Number(req.params.id);
  const type = Number(points) >= 0 ? "reward" : "penalty";
  const levelResult = addCreditPoints(
    userId,
    Number(points),
    type,
    reason || (type === "reward" ? "管理员奖励" : "管理员处罚"),
    null,
  );
  res.json({
    ok: true,
    points_adjusted: Number(points),
    level_changed: levelResult?.level_changed,
    new_level: levelResult?.new_level,
  });
});

app.get("/api/users/:id/credit", (req, res) => {
  const info = getUserCreditInfo(Number(req.params.id));
  if (!info) return res.status(404).json({ error: "用户不存在" });
  const logs = db
    .prepare(
      "SELECT * FROM credit_logs WHERE user_id=? ORDER BY created_at DESC LIMIT 50",
    )
    .all(Number(req.params.id));
  res.json({ ...info, logs });
});

app.get("/api/stats/level-distribution", (req, res) => {
  const dist = getLevelDistribution();
  const total = dist.reduce((s, d) => s + d.user_count, 0) || 1;
  const rows = dist.map((d) => ({
    ...d,
    percentage: Math.round((d.user_count / total) * 100),
  }));
  res.json({ total, distribution: rows });
});

app.get("/api/stats/high-level-by-resource", (req, res) => {
  const rows = getHighLevelByResource().map((r) => ({
    ...r,
    category_label: CATEGORIES[r.category]?.label,
    category_icon: CATEGORIES[r.category]?.icon,
    high_level_ratio:
      r.total_users > 0
        ? Math.round((r.high_level_users / r.total_users) * 100)
        : 0,
  }));
  res.json(rows);
});

const BUILD_DIR = path.join(__dirname, "..", "..", "client", "dist");
if (fs.existsSync(BUILD_DIR)) {
  app.use(express.static(BUILD_DIR));
  app.get(/^\/(?!api).*/, (req, res) => {
    res.sendFile(path.join(BUILD_DIR, "index.html"));
  });
}

module.exports = app;
