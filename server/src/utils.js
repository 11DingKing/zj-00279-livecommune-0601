const dayjs = require("dayjs");
const db = require("./db");

const POINT_RULES = {
  CHECK_IN: 5,
  NO_SHOW: -20,
  CANCEL_LATE: -3,
  CANCEL_EARLY: 0,
  ADMIN_ADJUST: 0,
};

const CATEGORIES = {
  apartment: { label: "智慧人才公寓", icon: "🏠", bookingType: "range" },
  sports: { label: "充气膜运动馆", icon: "🏀", bookingType: "slot" },
  canteen: { label: "智慧食堂", icon: "🍱", bookingType: "slot" },
  cafe: { label: "云咖书吧", icon: "☕", bookingType: "slot" },
};

const genSlots = (resource, dateStr) => {
  const slots = [];
  const base = dayjs(`${dateStr} ${resource.open_time}`);
  const close = dayjs(`${dateStr} ${resource.close_time}`);
  let cur = base;
  while (cur.add(resource.slot_minutes, "minute").diff(close) <= 0) {
    const end = cur.add(resource.slot_minutes, "minute");
    slots.push({
      resource_id: resource.id,
      slot_date: dateStr,
      start_time: cur.format("HH:mm"),
      end_time: end.format("HH:mm"),
      capacity: resource.capacity,
      status: resource.status === "available" ? "available" : "maintenance",
    });
    cur = end;
  }
  return slots;
};

const ensureSlotsForDate = (resourceId, dateStr) => {
  const resource = db
    .prepare("SELECT * FROM resources WHERE id=?")
    .get(resourceId);
  if (!resource) return [];
  const existing = db
    .prepare(
      "SELECT COUNT(*) c FROM time_slots WHERE resource_id=? AND slot_date=?",
    )
    .get(resourceId, dateStr).c;
  if (existing > 0) {
    return db
      .prepare(
        "SELECT * FROM time_slots WHERE resource_id=? AND slot_date=? ORDER BY start_time",
      )
      .all(resourceId, dateStr);
  }
  const slots = genSlots(resource, dateStr);
  const insert = db.prepare(
    "INSERT INTO time_slots (resource_id,slot_date,start_time,end_time,capacity,status) VALUES (?,?,?,?,?,?)",
  );
  const tx = db.transaction((arr) => {
    arr.forEach((s) =>
      insert.run(
        s.resource_id,
        s.slot_date,
        s.start_time,
        s.end_time,
        s.capacity,
        s.status,
      ),
    );
  });
  tx(slots);
  return db
    .prepare(
      "SELECT * FROM time_slots WHERE resource_id=? AND slot_date=? ORDER BY start_time",
    )
    .all(resourceId, dateStr);
};

const isSuspended = (userId) => {
  const today = dayjs().format("YYYY-MM-DD");
  const s = db
    .prepare(
      "SELECT * FROM suspensions WHERE user_id=? AND active=1 AND start_date<=? AND end_date>=?",
    )
    .get(userId, today, today);
  return s ? s : null;
};

const countNoShowRecent = (userId, days = 30) => {
  const since = dayjs().subtract(days, "day").format("YYYY-MM-DD HH:mm:ss");
  return db
    .prepare(
      "SELECT COUNT(*) c FROM bookings WHERE user_id=? AND status='no_show' AND created_at>=?",
    )
    .get(userId, since).c;
};

const checkAndApplySuspension = (userId) => {
  const n = countNoShowRecent(userId, 30);
  if (n >= 3) {
    const start = dayjs().format("YYYY-MM-DD");
    const end = dayjs().add(14, "day").format("YYYY-MM-DD");
    db.prepare(
      "INSERT INTO suspensions (user_id,start_date,end_date,reason,active) VALUES (?,?,?,?,1)",
    ).run(userId, start, end, "30天内累计爽约达3次，暂停预约权限14天");
    return true;
  }
  return false;
};

const promoteWaitlist = (
  slotId = null,
  resourceId = null,
  dateRange = null,
) => {
  let waitItems;
  if (slotId) {
    waitItems = db
      .prepare(
        "SELECT * FROM waitlist WHERE slot_id=? AND status='waiting' ORDER BY position,created_at",
      )
      .all(slotId);
  } else {
    waitItems = db
      .prepare(
        `SELECT * FROM waitlist WHERE resource_id=? AND status='waiting'
       AND start_date=? AND end_date=? ORDER BY position,created_at`,
      )
      .all(resourceId, dateRange.start, dateRange.end);
  }
  for (const w of waitItems) {
    let capLeft;
    if (slotId) {
      const slot = db
        .prepare("SELECT * FROM time_slots WHERE id=?")
        .get(slotId);
      if (!slot) continue;
      capLeft = slot.capacity - slot.booked;
    } else {
      const resource = db
        .prepare("SELECT * FROM resources WHERE id=?")
        .get(w.resource_id);
      const booked = db
        .prepare(
          `SELECT COALESCE(SUM(qty),0) s FROM bookings
         WHERE resource_id=? AND status='confirmed' AND booking_type='range'
         AND NOT (end_date<? OR start_date>?)`,
        )
        .get(w.resource_id, w.start_date, w.end_date).s;
      capLeft = resource.capacity - booked;
    }
    if (capLeft >= w.qty) {
      const bookingId = db
        .prepare(
          `INSERT INTO bookings (user_id,resource_id,slot_id,booking_type,start_date,end_date,qty,status)
         VALUES (?,?,?,?,?,?,?,'confirmed')`,
        )
        .run(
          w.user_id,
          w.resource_id,
          w.slot_id,
          w.booking_type,
          w.start_date,
          w.end_date,
          w.qty,
        ).lastInsertRowid;
      if (w.slot_id) {
        db.prepare("UPDATE time_slots SET booked=booked+? WHERE id=?").run(
          w.qty,
          w.slot_id,
        );
      }
      db.prepare(
        "UPDATE waitlist SET status='promoted',promoted_at=datetime('now','localtime') WHERE id=?",
      ).run(w.id);
      console.log(`[候补补位] waitlist#${w.id} -> booking#${bookingId}`);
    } else {
      break;
    }
  }
};

const addCreditPoints = (userId, points, type, reason, bookingId = null) => {
  const tx = db.transaction(() => {
    db.prepare(
      "INSERT INTO credit_logs (user_id,type,reason,points,booking_id) VALUES (?,?,?,?,?)",
    ).run(userId, type, reason, points, bookingId);
    db.prepare(
      "UPDATE users SET credit_points = credit_points + ? WHERE id = ?",
    ).run(points, userId);
  });
  tx();
  return recalculateUserLevel(userId);
};

const recalculateUserLevel = (userId) => {
  const user = db.prepare("SELECT * FROM users WHERE id=?").get(userId);
  if (!user) return null;
  const level = db
    .prepare(
      "SELECT * FROM credit_levels WHERE min_points <= ? AND max_points >= ? ORDER BY sort_order DESC LIMIT 1",
    )
    .get(user.credit_points, user.credit_points);
  if (level && level.level_key !== user.credit_level) {
    db.prepare("UPDATE users SET credit_level=? WHERE id=?").run(
      level.level_key,
      userId,
    );
    return {
      ...user,
      credit_level: level.level_key,
      level_changed: true,
      new_level: level,
    };
  }
  return { ...user, level_changed: false, current_level: level };
};

const getUserLevel = (userId) => {
  const user = db
    .prepare("SELECT credit_level FROM users WHERE id=?")
    .get(userId);
  if (!user) return null;
  return db
    .prepare("SELECT * FROM credit_levels WHERE level_key=?")
    .get(user.credit_level);
};

const getAllLevels = () => {
  return db.prepare("SELECT * FROM credit_levels ORDER BY sort_order").all();
};

const getLevelByKey = (levelKey) => {
  return db
    .prepare("SELECT * FROM credit_levels WHERE level_key=?")
    .get(levelKey);
};

const updateLevel = (levelKey, data) => {
  const info = db
    .prepare(
      `UPDATE credit_levels SET name=?,min_points=?,max_points=?,color=?,icon=?,
     booking_advance_days=?,max_concurrent_bookings=?,priority_weight=?,sort_order=?
     WHERE level_key=?`,
    )
    .run(
      data.name,
      data.min_points,
      data.max_points,
      data.color,
      data.icon,
      data.booking_advance_days,
      data.max_concurrent_bookings,
      data.priority_weight,
      data.sort_order,
      levelKey,
    );
  return info.changes > 0;
};

const getUserCreditInfo = (userId) => {
  const user = db
    .prepare("SELECT credit_points, credit_level FROM users WHERE id=?")
    .get(userId);
  if (!user) return null;
  const level = getLevelByKey(user.credit_level);
  const nextLevel = db
    .prepare(
      "SELECT * FROM credit_levels WHERE sort_order > ? ORDER BY sort_order ASC LIMIT 1",
    )
    .get(level?.sort_order || 0);
  const totalLogs = db
    .prepare("SELECT COUNT(*) c FROM credit_logs WHERE user_id=?")
    .get(userId).c;
  return {
    points: user.credit_points,
    level_key: user.credit_level,
    level,
    next_level: nextLevel,
    points_to_next: nextLevel ? nextLevel.min_points - user.credit_points : 0,
    total_logs: totalLogs,
  };
};

const countActiveBookings = (userId) => {
  return db
    .prepare(
      "SELECT COUNT(*) c FROM bookings WHERE user_id=? AND status IN ('confirmed','checked_in')",
    )
    .get(userId).c;
};

const canBookNow = (userId, targetDate) => {
  const level = getUserLevel(userId);
  if (!level) return { ok: false, msg: "等级信息异常" };
  if (level.max_concurrent_bookings <= 0) {
    return { ok: false, msg: "当前等级无预约权限" };
  }
  const active = countActiveBookings(userId);
  if (active >= level.max_concurrent_bookings) {
    return {
      ok: false,
      msg: `当前等级最多同时预约 ${level.max_concurrent_bookings} 个时段，您已有 ${active} 个进行中的预约`,
    };
  }
  const maxAdvance = level.booking_advance_days;
  const target = dayjs(targetDate);
  const latestBookable = dayjs().add(maxAdvance, "day");
  if (target.isAfter(latestBookable, "day")) {
    return {
      ok: false,
      msg: `当前等级最多可提前 ${maxAdvance} 天预约（最远至 ${latestBookable.format(
        "YYYY-MM-DD",
      )}）`,
    };
  }
  return { ok: true, level };
};

const getLevelDistribution = () => {
  return db
    .prepare(
      `SELECT l.level_key, l.name, l.icon, l.color, COUNT(u.id) user_count
     FROM credit_levels l LEFT JOIN users u ON u.credit_level=l.level_key AND u.is_admin=0
     GROUP BY l.level_key ORDER BY l.sort_order`,
    )
    .all();
};

const getHighLevelByResource = (
  highLevelKeys = ["gold", "platinum", "diamond"],
) => {
  const placeholders = highLevelKeys.map(() => "?").join(",");
  return db
    .prepare(
      `SELECT r.id, r.name, r.category,
       COUNT(DISTINCT b.user_id) total_users,
       COUNT(DISTINCT CASE WHEN u.credit_level IN (${placeholders}) THEN b.user_id END) high_level_users
     FROM resources r
     LEFT JOIN bookings b ON b.resource_id=r.id AND b.status IN ('confirmed','checked_in','no_show')
     LEFT JOIN users u ON u.id=b.user_id
     GROUP BY r.id ORDER BY r.id`,
    )
    .all(...highLevelKeys);
};

const checkExpiredGroupBookings = () => {
  const now = dayjs().format("YYYY-MM-DD HH:mm:ss");
  const expired = db
    .prepare(
      "SELECT * FROM group_bookings WHERE status='collecting' AND deadline<=?",
    )
    .all(now);
  for (const g of expired) {
    cancelGroupBooking(g.id, "拼场截止时间已到，人数未凑齐，自动取消");
  }
  return expired.length;
};

const confirmGroupBooking = (groupId) => {
  const group = db
    .prepare("SELECT * FROM group_bookings WHERE id=?")
    .get(groupId);
  if (!group || group.status !== "collecting") return null;
  const members = db
    .prepare("SELECT * FROM group_members WHERE group_id=? ORDER BY joined_at")
    .all(groupId);
  if (group.current_count < group.total_needed) return null;

  const tx = db.transaction(() => {
    let masterBookingId = null;
    const ids = [];
    for (const m of members) {
      const bid = db
        .prepare(
          `INSERT INTO bookings (user_id,resource_id,slot_id,booking_type,start_date,end_date,qty,status,group_id,group_member_id)
         VALUES (?,?,?,?,?,?,?, 'confirmed', ?, ?)`,
        )
        .run(
          m.user_id,
          group.resource_id,
          group.slot_id,
          group.booking_type,
          group.start_date,
          group.end_date,
          m.qty,
          group.id,
          m.id,
        ).lastInsertRowid;
      db.prepare(
        "UPDATE group_members SET booking_id=?, status='confirmed' WHERE id=?",
      ).run(bid, m.id);
      ids.push(bid);
      if (m.is_initiator) masterBookingId = bid;
    }
    if (group.slot_id) {
      const total = members.reduce((s, m) => s + m.qty, 0);
      db.prepare("UPDATE time_slots SET booked=booked+? WHERE id=?").run(
        total,
        group.slot_id,
      );
    }
    db.prepare(
      `UPDATE group_bookings SET status='confirmed', confirmed_at=datetime('now','localtime'), master_booking_id=? WHERE id=?`,
    ).run(masterBookingId, groupId);
    return { masterBookingId, memberBookingIds: ids };
  });
  const result = tx();
  console.log(
    `[拼场成单] group#${groupId} -> booking#${result.masterBookingId}`,
  );
  return result;
};

const cancelGroupBooking = (groupId, reason = "拼场已取消") => {
  const group = db
    .prepare("SELECT * FROM group_bookings WHERE id=?")
    .get(groupId);
  if (!group || group.status === "cancelled" || group.status === "completed")
    return false;

  const tx = db.transaction(() => {
    if (group.status === "confirmed") {
      const members = db
        .prepare("SELECT * FROM group_members WHERE group_id=?")
        .all(groupId);
      for (const m of members) {
        if (m.booking_id) {
          db.prepare(
            `UPDATE bookings SET status='cancelled', cancelled_at=datetime('now','localtime') WHERE id=?`,
          ).run(m.booking_id);
        }
      }
      if (group.slot_id) {
        const total = members.reduce((s, m) => s + m.qty, 0);
        db.prepare(
          "UPDATE time_slots SET booked=MAX(0,booked-?) WHERE id=?",
        ).run(total, group.slot_id);
      }
    }
    db.prepare(
      `UPDATE group_bookings SET status='cancelled', cancelled_at=datetime('now','localtime') WHERE id=?`,
    ).run(groupId);
  });
  tx();
  if (group.slot_id) promoteWaitlist(group.slot_id);
  else if (group.booking_type === "range")
    promoteWaitlist(null, group.resource_id, {
      start: group.start_date,
      end: group.end_date,
    });
  console.log(`[拼场取消] group#${groupId} 原因:${reason}`);
  return true;
};

const getGroupDetail = (groupId) => {
  const g = db.prepare("SELECT * FROM group_bookings WHERE id=?").get(groupId);
  if (!g) return null;
  const members = db
    .prepare(
      `SELECT gm.*, u.name user_name, u.phone user_phone, u.room_no,
       u.credit_level, l.name level_name, l.icon level_icon
      FROM group_members gm
      JOIN users u ON u.id=gm.user_id
      LEFT JOIN credit_levels l ON l.level_key=u.credit_level
      WHERE gm.group_id=? ORDER BY gm.joined_at`,
    )
    .all(groupId);
  const resource = db
    .prepare("SELECT * FROM resources WHERE id=?")
    .get(g.resource_id);
  const initiator = db
    .prepare("SELECT * FROM users WHERE id=?")
    .get(g.initiator_id);
  return { ...g, members, resource, initiator };
};

const getActiveGroupsByResource = (resourceId, slotId = null) => {
  let q =
    "SELECT * FROM group_bookings WHERE resource_id=? AND status='collecting'";
  const params = [resourceId];
  if (slotId) {
    q += " AND slot_id=?";
    params.push(slotId);
  }
  q += " ORDER BY created_at DESC";
  const groups = db.prepare(q).all(...params);
  return groups.map((g) => {
    const members = db
      .prepare(
        "SELECT gm.*, u.name, u.room_no FROM group_members gm JOIN users u ON u.id=gm.user_id WHERE gm.group_id=? ORDER BY gm.joined_at",
      )
      .all(g.id);
    return { ...g, members };
  });
};

const getUserGroups = (userId) => {
  const asMember = db
    .prepare(
      `SELECT DISTINCT gb.* FROM group_bookings gb
      JOIN group_members gm ON gm.group_id=gb.id
      WHERE gm.user_id=?
      ORDER BY gb.created_at DESC`,
    )
    .all(userId);
  return asMember.map((g) => {
    const members = db
      .prepare(
        "SELECT gm.*, u.name, u.room_no, u.is_admin FROM group_members gm JOIN users u ON u.id=gm.user_id WHERE gm.group_id=? ORDER BY gm.joined_at",
      )
      .all(g.id);
    const role =
      g.initiator_id === userId
        ? "initiator"
        : members.find((m) => m.user_id === userId)?.status === "confirmed"
          ? "member_booked"
          : "member";
    return { ...g, members, role };
  });
};

const markGroupMemberNoShow = (memberId) => {
  const m = db.prepare("SELECT * FROM group_members WHERE id=?").get(memberId);
  if (!m) return null;
  const tx = db.transaction(() => {
    db.prepare(
      "UPDATE group_members SET status='no_show', no_show=1 WHERE id=?",
    ).run(memberId);
    if (m.booking_id) {
      db.prepare(
        "UPDATE bookings SET status='no_show', no_show=1 WHERE id=?",
      ).run(m.booking_id);
    }
  });
  tx();
  const levelResult = addCreditPoints(
    m.user_id,
    POINT_RULES.NO_SHOW,
    "penalty",
    "拼场预约未到场/爽约（成员分别记过）",
    m.booking_id,
  );
  const suspendedNow = checkAndApplySuspension(m.user_id);
  return { levelResult, suspendedNow };
};

const markGroupMemberCheckIn = (memberId) => {
  const m = db.prepare("SELECT * FROM group_members WHERE id=?").get(memberId);
  if (!m) return null;
  const tx = db.transaction(() => {
    db.prepare(
      "UPDATE group_members SET status='checked_in', checked_in_at=datetime('now','localtime') WHERE id=?",
    ).run(memberId);
    if (m.booking_id) {
      db.prepare(
        "UPDATE bookings SET status='checked_in', checked_in_at=datetime('now','localtime') WHERE id=?",
      ).run(m.booking_id);
    }
  });
  tx();
  const levelResult = addCreditPoints(
    m.user_id,
    POINT_RULES.CHECK_IN,
    "reward",
    "拼场预约按时到场核销",
    m.booking_id,
  );
  return { levelResult };
};

const markGroupCompleted = (groupId) => {
  db.prepare("UPDATE group_bookings SET status='completed' WHERE id=?").run(
    groupId,
  );
  return true;
};

module.exports = {
  CATEGORIES,
  POINT_RULES,
  genSlots,
  ensureSlotsForDate,
  isSuspended,
  countNoShowRecent,
  checkAndApplySuspension,
  promoteWaitlist,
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
};
