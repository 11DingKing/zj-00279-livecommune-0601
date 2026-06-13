const dayjs = require("dayjs");
const db = require("./db");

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

module.exports = {
  CATEGORIES,
  genSlots,
  ensureSlotsForDate,
  isSuspended,
  countNoShowRecent,
  checkAndApplySuspension,
  promoteWaitlist,
};
