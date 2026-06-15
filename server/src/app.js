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
  checkExpiredGroupBookings,
  confirmGroupBooking,
  cancelGroupBooking,
  getGroupDetail,
  getActiveGroupsByResource,
  getUserGroups,
  markGroupMemberNoShow,
  markGroupMemberCheckIn,
  markGroupCompleted,
} = require("./utils");

const app = express();
app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  try {
    checkExpiredGroupBookings();
  } catch (e) {
    console.error("[拼场过期检查] 出错:", e.message);
  }
  next();
});

const currentUser = (req, res) => {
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

app.get("/api/group-bookings/active/:resourceId", (req, res) => {
  const { slot_id } = req.query;
  const rid = Number(req.params.resourceId);
  const list = getActiveGroupsByResource(
    rid,
    slot_id ? Number(slot_id) : null,
  ).map((g) => ({
    ...g,
    remaining: Math.max(0, g.total_needed - g.current_count),
    progress: Math.round((g.current_count / g.total_needed) * 100),
  }));
  res.json(list);
});

app.get("/api/group-bookings/public", (req, res) => {
  const list = db
    .prepare(
      `SELECT gb.*, r.name resource_name, r.category, r.category category_key
       FROM group_bookings gb
       JOIN resources r ON r.id=gb.resource_id
       WHERE gb.status='collecting'
       ORDER BY gb.created_at DESC LIMIT 50`,
    )
    .all()
    .map((g) => {
      const members = db
        .prepare(
          "SELECT gm.*, u.name, u.room_no FROM group_members gm JOIN users u ON u.id=gm.user_id WHERE gm.group_id=? ORDER BY gm.joined_at",
        )
        .all(g.id);
      return {
        ...g,
        members,
        remaining: Math.max(0, g.total_needed - g.current_count),
        progress: Math.round((g.current_count / g.total_needed) * 100),
        category_label: CATEGORIES[g.category]?.label,
        category_icon: CATEGORIES[g.category]?.icon,
      };
    });
  res.json(list);
});

app.get("/api/group-bookings/mine", (req, res) => {
  const u = currentUser(req);
  const list = getUserGroups(u.id).map((g) => ({
    ...g,
    remaining: Math.max(0, g.total_needed - g.current_count),
    progress: Math.round((g.current_count / g.total_needed) * 100),
    category_label:
      CATEGORIES[g.booking_type === "range" ? "apartment" : "sports"]?.label,
  }));
  const resources = db.prepare("SELECT id,name,category FROM resources").all();
  const withRes = list.map((g) => {
    const r = resources.find((x) => x.id === g.resource_id) || {};
    return {
      ...g,
      resource_name: r.name || "(资源已下架)",
      category: r.category || g.booking_type,
      category_label: CATEGORIES[r.category]?.label || g.category_label,
      category_icon: CATEGORIES[r.category]?.icon || "🏢",
    };
  });
  res.json(withRes);
});

app.get("/api/group-bookings/:id", (req, res) => {
  const u = currentUser(req);
  const g = getGroupDetail(Number(req.params.id));
  if (!g) return res.status(404).json({ error: "拼场不存在" });
  const isMember = g.members.some((m) => m.user_id === u.id);
  if (!isMember && !u.is_admin)
    return res.status(403).json({ error: "无权限查看" });
  g.remaining = Math.max(0, g.total_needed - g.current_count);
  g.progress = Math.round((g.current_count / g.total_needed) * 100);
  g.category_label = CATEGORIES[g.resource?.category]?.label;
  g.category_icon = CATEGORIES[g.resource?.category]?.icon;
  res.json(g);
});

app.post("/api/group-bookings", (req, res) => {
  const u = currentUser(req);
  const sus = isSuspended(u.id);
  if (sus)
    return res
      .status(403)
      .json({ error: `账号已被限制，至${sus.end_date}`, suspension: sus });
  const {
    resource_id,
    slot_id,
    total_needed,
    start_date,
    end_date,
    deadline,
    note,
    qty = 1,
  } = req.body;
  const r = db.prepare("SELECT * FROM resources WHERE id=?").get(resource_id);
  if (!r) return res.status(404).json({ error: "资源不存在" });
  if (r.status === "maintenance")
    return res.status(400).json({ error: "资源维护中" });
  const booking_type = r.category === "apartment" ? "range" : "slot";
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
  if (!checkResult.ok) return res.status(403).json({ error: checkResult.msg });
  const need = Math.max(2, Number(total_needed) || 2);
  if (need > r.capacity)
    return res
      .status(400)
      .json({ error: `拼场人数不能超过资源容量${r.capacity}` });
  const myQty = Math.max(1, Math.min(need, Number(qty) || 1));
  const dl = deadline || dayjs().add(6, "hour").format("YYYY-MM-DD HH:mm:ss");

  const tx = db.transaction(() => {
    const gid = db
      .prepare(
        `INSERT INTO group_bookings (initiator_id,resource_id,slot_id,booking_type,start_date,end_date,total_needed,current_count,deadline,note)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        u.id,
        resource_id,
        slot_id || null,
        booking_type,
        booking_type === "range" ? start_date : null,
        booking_type === "range" ? end_date : null,
        need,
        myQty,
        dl,
        note || null,
      ).lastInsertRowid;
    db.prepare(
      `INSERT INTO group_members (group_id,user_id,qty,is_initiator,status) VALUES (?,?,?,1,'joined')`,
    ).run(gid, u.id, myQty);
    return gid;
  });
  try {
    const gid = tx();
    const g = getGroupDetail(gid);
    g.remaining = Math.max(0, g.total_needed - g.current_count);
    g.progress = Math.round((g.current_count / g.total_needed) * 100);
    res.json({ ok: true, id: gid, group: g });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/group-bookings/:id/join", (req, res) => {
  const u = currentUser(req);
  const sus = isSuspended(u.id);
  if (sus) return res.status(403).json({ error: `账号已被限制` });
  const gid = Number(req.params.id);
  const g = db.prepare("SELECT * FROM group_bookings WHERE id=?").get(gid);
  if (!g) return res.status(404).json({ error: "拼场不存在" });
  if (g.status !== "collecting")
    return res.status(400).json({ error: "拼场已结束/已取消" });
  const exists = db
    .prepare("SELECT id FROM group_members WHERE group_id=? AND user_id=?")
    .get(gid, u.id);
  if (exists) return res.status(400).json({ error: "您已加入此拼场" });
  const remaining = g.total_needed - g.current_count;
  if (remaining <= 0) return res.status(400).json({ error: "拼场人数已满" });
  const qty = Math.max(1, Math.min(remaining, Number(req.body?.qty) || 1));
  let targetDate = g.start_date;
  if (g.slot_id) {
    const s = db
      .prepare("SELECT slot_date FROM time_slots WHERE id=?")
      .get(g.slot_id);
    if (s) targetDate = s.slot_date;
  }
  const checkResult = canBookNow(
    u.id,
    targetDate || dayjs().format("YYYY-MM-DD"),
  );
  if (!checkResult.ok) return res.status(403).json({ error: checkResult.msg });

  const tx = db.transaction(() => {
    db.prepare(
      "INSERT INTO group_members (group_id,user_id,qty,is_initiator,status) VALUES (?,?,?,0,'joined')",
    ).run(gid, u.id, qty);
    db.prepare(
      "UPDATE group_bookings SET current_count=current_count+? WHERE id=?",
    ).run(qty, gid);
  });
  tx();
  const updated = db
    .prepare("SELECT * FROM group_bookings WHERE id=?")
    .get(gid);
  let confirmed = null;
  if (updated.current_count >= updated.total_needed) {
    confirmed = confirmGroupBooking(gid);
  }
  const detail = getGroupDetail(gid);
  detail.remaining = Math.max(0, detail.total_needed - detail.current_count);
  detail.progress = Math.round(
    (detail.current_count / detail.total_needed) * 100,
  );
  res.json({ ok: true, joined: true, confirmed: !!confirmed, group: detail });
});

app.post("/api/group-bookings/:id/leave", (req, res) => {
  const u = currentUser(req);
  const gid = Number(req.params.id);
  const g = db.prepare("SELECT * FROM group_bookings WHERE id=?").get(gid);
  if (!g) return res.status(404).json({ error: "拼场不存在" });
  if (g.status !== "collecting")
    return res
      .status(400)
      .json({ error: "拼场已成单/已取消，需通过取消预约方式退出" });
  const member = db
    .prepare("SELECT * FROM group_members WHERE group_id=? AND user_id=?")
    .get(gid, u.id);
  if (!member) return res.status(400).json({ error: "您未加入此拼场" });
  if (member.is_initiator) {
    cancelGroupBooking(gid, "发起人退出拼场");
    return res.json({
      ok: true,
      cancelled: true,
      message: "发起人退出，拼场已取消",
    });
  }
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM group_members WHERE id=?").run(member.id);
    db.prepare(
      "UPDATE group_bookings SET current_count=current_count-? WHERE id=?",
    ).run(member.qty, gid);
  });
  tx();
  const detail = getGroupDetail(gid);
  detail.remaining = Math.max(0, detail.total_needed - detail.current_count);
  detail.progress = Math.round(
    (detail.current_count / detail.total_needed) * 100,
  );
  res.json({ ok: true, left: true, group: detail });
});

app.post("/api/group-bookings/:id/cancel", (req, res) => {
  const u = currentUser(req);
  const gid = Number(req.params.id);
  const g = db.prepare("SELECT * FROM group_bookings WHERE id=?").get(gid);
  if (!g) return res.status(404).json({ error: "拼场不存在" });
  if (g.initiator_id !== u.id && !u.is_admin)
    return res.status(403).json({ error: "仅发起人或管理员可取消拼场" });
  if (g.status === "completed" || g.status === "cancelled")
    return res.status(400).json({ error: "拼场状态不可取消" });
  cancelGroupBooking(
    gid,
    req.body?.reason || (u.is_admin ? "管理员取消拼场" : "发起人取消拼场"),
  );
  res.json({ ok: true, cancelled: true });
});

app.post("/api/group-bookings/members/:memberId/checkin", (req, res) => {
  const u = currentUser(req);
  if (!u.is_admin) return res.status(403).json({ error: "仅管理员可操作" });
  const r = markGroupMemberCheckIn(Number(req.params.memberId));
  if (!r) return res.status(404).json({ error: "成员不存在" });
  res.json({
    ok: true,
    points_added: POINT_RULES.CHECK_IN,
    level_changed: r.levelResult?.level_changed,
    new_level: r.levelResult?.new_level,
  });
});

app.post("/api/group-bookings/members/:memberId/noshow", (req, res) => {
  const u = currentUser(req);
  if (!u.is_admin) return res.status(403).json({ error: "仅管理员可操作" });
  const r = markGroupMemberNoShow(Number(req.params.memberId));
  if (!r) return res.status(404).json({ error: "成员不存在" });
  res.json({
    ok: true,
    points_deducted: Math.abs(POINT_RULES.NO_SHOW),
    suspendedNow: r.suspendedNow,
    level_changed: r.levelResult?.level_changed,
    new_level: r.levelResult?.new_level,
  });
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
      ts.slot_date, ts.start_time, ts.end_time,
      gb.status group_status, gb.total_needed group_total_needed, gb.current_count group_count,
      gm.is_initiator group_is_initiator, gm.status member_status,
      ui.name initiator_name
    FROM bookings b
    JOIN users u ON u.id=b.user_id
    JOIN resources r ON r.id=b.resource_id
    LEFT JOIN time_slots ts ON ts.id=b.slot_id
    LEFT JOIN group_bookings gb ON gb.id=b.group_id
    LEFT JOIN group_members gm ON gm.id=b.group_member_id
    LEFT JOIN users ui ON ui.id=gb.initiator_id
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
      is_group: !!b.group_id,
      group_member_id: b.group_member_id,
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

app.get("/api/stats/group-bookings", (req, res) => {
  const { from, to } = req.query;
  const f = from || dayjs().subtract(30, "day").format("YYYY-MM-DD");
  const t = to || dayjs().format("YYYY-MM-DD");
  const overall = db
    .prepare(
      `SELECT
       COUNT(*) total_groups,
       SUM(CASE WHEN status='confirmed' OR status='completed' THEN 1 ELSE 0 END) success_groups,
       SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) failed_groups,
       AVG(CASE WHEN status='confirmed' OR status='completed' THEN current_count END) avg_people_success,
       AVG(total_needed) avg_people_target,
       AVG(current_count) avg_people_all
      FROM group_bookings WHERE date(created_at) BETWEEN ? AND ?`,
    )
    .get(f, t);
  const byResource = db
    .prepare(
      `SELECT
       r.id, r.name, r.category,
       COUNT(gb.id) total_groups,
       SUM(CASE WHEN gb.status IN ('confirmed','completed') THEN 1 ELSE 0 END) success_groups,
       SUM(CASE WHEN gb.status='cancelled' AND (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id=gb.id AND gm.status='joined')>0 THEN 1
            WHEN gb.status='cancelled' THEN 1 ELSE 0 END) failed_groups,
       AVG(CASE WHEN gb.status IN ('confirmed','completed') THEN gb.current_count END) avg_people_success,
       AVG(gb.total_needed) avg_people_target
      FROM resources r
      LEFT JOIN group_bookings gb ON gb.resource_id=r.id AND date(gb.created_at) BETWEEN ? AND ?
      GROUP BY r.id ORDER BY total_groups DESC`,
    )
    .all(f, t)
    .map((r) => ({
      ...r,
      category_label: CATEGORIES[r.category]?.label,
      category_icon: CATEGORIES[r.category]?.icon,
      success_rate:
        r.total_groups > 0
          ? Math.round(((r.success_groups || 0) / r.total_groups) * 100)
          : 0,
      avg_people_success: r.avg_people_success
        ? Math.round(r.avg_people_success * 10) / 10
        : 0,
      avg_people_target: r.avg_people_target
        ? Math.round(r.avg_people_target * 10) / 10
        : 0,
    }));
  const collectingNow = db
    .prepare("SELECT COUNT(*) c FROM group_bookings WHERE status='collecting'")
    .get().c;
  res.json({
    overall: {
      total_groups: overall.total_groups || 0,
      success_groups: overall.success_groups || 0,
      failed_groups: overall.failed_groups || 0,
      success_rate:
        overall.total_groups > 0
          ? Math.round(
              ((overall.success_groups || 0) / overall.total_groups) * 100,
            )
          : 0,
      avg_people_success: overall.avg_people_success
        ? Math.round(overall.avg_people_success * 10) / 10
        : 0,
      avg_people_target: overall.avg_people_target
        ? Math.round(overall.avg_people_target * 10) / 10
        : 0,
      collecting_now: collectingNow || 0,
    },
    by_resource: byResource,
  });
});

app.get("/api/admin/group-bookings", (req, res) => {
  const { resource_id, status, from, to } = req.query;
  let q = `
    SELECT gb.*,
      r.name resource_name, r.category,
      ui.name initiator_name, ui.room_no initiator_room,
      (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id=gb.id) member_count,
      (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id=gb.id AND gm.status='no_show') no_show_count,
      (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id=gb.id AND gm.status='checked_in') checked_in_count
    FROM group_bookings gb
    JOIN resources r ON r.id=gb.resource_id
    JOIN users ui ON ui.id=gb.initiator_id
    WHERE 1=1
  `;
  const params = [];
  if (resource_id) {
    q += " AND gb.resource_id=?";
    params.push(resource_id);
  }
  if (status) {
    q += " AND gb.status=?";
    params.push(status);
  }
  if (from) {
    q += " AND date(gb.created_at)>=?";
    params.push(from);
  }
  if (to) {
    q += " AND date(gb.created_at)<=?";
    params.push(to);
  }
  q += " ORDER BY gb.created_at DESC LIMIT 500";
  const list = db
    .prepare(q)
    .all(...params)
    .map((g) => ({
      ...g,
      category_label: CATEGORIES[g.category]?.label,
      category_icon: CATEGORIES[g.category]?.icon,
      progress: Math.round((g.current_count / g.total_needed) * 100),
      success:
        g.status === "confirmed" || g.status === "completed" ? true : false,
    }));
  res.json(list);
});

app.get("/api/admin/group-bookings/:id", (req, res) => {
  const u = currentUser(req);
  if (!u.is_admin) return res.status(403).json({ error: "仅管理员可访问" });
  const g = getGroupDetail(Number(req.params.id));
  if (!g) return res.status(404).json({ error: "拼场不存在" });
  g.progress = Math.round((g.current_count / g.total_needed) * 100);
  g.category_label = CATEGORIES[g.resource?.category]?.label;
  g.category_icon = CATEGORIES[g.resource?.category]?.icon;
  res.json(g);
});

const BUILD_DIR = path.join(__dirname, "..", "..", "client", "dist");
if (fs.existsSync(BUILD_DIR)) {
  app.use(express.static(BUILD_DIR));
  app.get(/^\/(?!api).*/, (req, res) => {
    res.sendFile(path.join(BUILD_DIR, "index.html"));
  });
}

module.exports = app;
