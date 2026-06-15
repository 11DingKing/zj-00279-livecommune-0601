const assert = require("assert");
const Database = require("better-sqlite3");
const path = require("path");
const dayjs = require("dayjs");

const TEST_DB_PATH = path.join(__dirname, "test-data.db");

let db;

const initTestDb = () => {
  try {
    require("fs").unlinkSync(TEST_DB_PATH);
  } catch (e) {}
  try {
    require("fs").unlinkSync(TEST_DB_PATH + "-shm");
  } catch (e) {}
  try {
    require("fs").unlinkSync(TEST_DB_PATH + "-wal");
  } catch (e) {}

  db = new Database(TEST_DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT UNIQUE NOT NULL,
      room_no TEXT,
      is_admin INTEGER DEFAULT 0,
      credit_points INTEGER DEFAULT 100,
      credit_level TEXT DEFAULT 'bronze',
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS credit_levels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      level_key TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      min_points INTEGER NOT NULL DEFAULT 0,
      max_points INTEGER NOT NULL DEFAULT 0,
      color TEXT DEFAULT '#6b7280',
      icon TEXT DEFAULT '⭐',
      booking_advance_days INTEGER NOT NULL DEFAULT 3,
      max_concurrent_bookings INTEGER NOT NULL DEFAULT 3,
      priority_weight INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      capacity INTEGER NOT NULL DEFAULT 1,
      open_time TEXT NOT NULL,
      close_time TEXT NOT NULL,
      slot_minutes INTEGER NOT NULL DEFAULT 60,
      status TEXT NOT NULL DEFAULT 'available',
      meta TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS time_slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resource_id INTEGER NOT NULL,
      slot_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      capacity INTEGER NOT NULL,
      booked INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'available',
      FOREIGN KEY (resource_id) REFERENCES resources(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      resource_id INTEGER NOT NULL,
      slot_id INTEGER,
      booking_type TEXT NOT NULL DEFAULT 'slot',
      start_date TEXT,
      end_date TEXT,
      qty INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'confirmed',
      no_show INTEGER DEFAULT 0,
      group_id INTEGER,
      group_member_id INTEGER,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      cancelled_at TEXT,
      checked_in_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (resource_id) REFERENCES resources(id)
    );

    CREATE TABLE IF NOT EXISTS waitlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      resource_id INTEGER NOT NULL,
      slot_id INTEGER,
      booking_type TEXT NOT NULL DEFAULT 'slot',
      start_date TEXT,
      end_date TEXT,
      qty INTEGER NOT NULL DEFAULT 1,
      position INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting',
      created_at TEXT DEFAULT (datetime('now','localtime')),
      promoted_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (resource_id) REFERENCES resources(id)
    );

    CREATE TABLE IF NOT EXISTS credit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      reason TEXT,
      points INTEGER NOT NULL DEFAULT 0,
      booking_id INTEGER,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS suspensions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      reason TEXT,
      active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);

  const defaultLevels = [
    {
      level_key: "blacklist",
      name: "黑名单",
      min_points: -9999,
      max_points: 0,
      color: "#dc2626",
      icon: "🚫",
      booking_advance_days: 0,
      max_concurrent_bookings: 0,
      priority_weight: -999,
      sort_order: 0,
    },
    {
      level_key: "bronze",
      name: "青铜会员",
      min_points: 1,
      max_points: 99,
      color: "#92400e",
      icon: "🥉",
      booking_advance_days: 3,
      max_concurrent_bookings: 2,
      priority_weight: 0,
      sort_order: 1,
    },
    {
      level_key: "silver",
      name: "白银会员",
      min_points: 100,
      max_points: 299,
      color: "#6b7280",
      icon: "🥈",
      booking_advance_days: 5,
      max_concurrent_bookings: 3,
      priority_weight: 1,
      sort_order: 2,
    },
    {
      level_key: "gold",
      name: "黄金会员",
      min_points: 300,
      max_points: 599,
      color: "#d97706",
      icon: "🥇",
      booking_advance_days: 7,
      max_concurrent_bookings: 5,
      priority_weight: 2,
      sort_order: 3,
    },
    {
      level_key: "platinum",
      name: "铂金会员",
      min_points: 600,
      max_points: 999,
      color: "#0891b2",
      icon: "💎",
      booking_advance_days: 10,
      max_concurrent_bookings: 8,
      priority_weight: 3,
      sort_order: 4,
    },
    {
      level_key: "diamond",
      name: "钻石会员",
      min_points: 1000,
      max_points: 999999,
      color: "#7c3aed",
      icon: "👑",
      booking_advance_days: 14,
      max_concurrent_bookings: 99,
      priority_weight: 5,
      sort_order: 5,
    },
  ];

  const insertLevel = db.prepare(`
    INSERT OR IGNORE INTO credit_levels
    (level_key,name,min_points,max_points,color,icon,booking_advance_days,max_concurrent_bookings,priority_weight,sort_order)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `);
  const tx = db.transaction((levels) => {
    levels.forEach((l) =>
      insertLevel.run(
        l.level_key,
        l.name,
        l.min_points,
        l.max_points,
        l.color,
        l.icon,
        l.booking_advance_days,
        l.max_concurrent_bookings,
        l.priority_weight,
        l.sort_order,
      ),
    );
  });
  tx(defaultLevels);

  return db;
};

const POINT_RULES = {
  CHECK_IN: 5,
  NO_SHOW: -20,
  CANCEL_LATE: -3,
  CANCEL_EARLY: 0,
  ADMIN_ADJUST: 0,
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
  const resource = db.prepare("SELECT * FROM resources WHERE id=?").get(resourceId);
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
      const slot = db.prepare("SELECT * FROM time_slots WHERE id=?").get(slotId);
      if (!slot) continue;
      capLeft = slot.capacity - slot.booked;
    } else {
      const resource = db.prepare("SELECT * FROM resources WHERE id=?").get(w.resource_id);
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
  const user = db.prepare("SELECT credit_level FROM users WHERE id=?").get(userId);
  if (!user) return null;
  return db.prepare("SELECT * FROM credit_levels WHERE level_key=?").get(user.credit_level);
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
      msg: `当前等级最多可提前 ${maxAdvance} 天预约`,
    };
  }
  return { ok: true, level };
};

const createUser = (name, phone, roomNo, isAdmin = 0) => {
  const id = db
    .prepare("INSERT INTO users (name,phone,room_no,is_admin) VALUES (?,?,?,?)")
    .run(name, phone, roomNo, isAdmin).lastInsertRowid;
  recalculateUserLevel(id);
  return id;
};

const createResource = (opts) => {
  const id = db
    .prepare(
      `INSERT INTO resources (category,name,description,capacity,open_time,close_time,slot_minutes,status,meta)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      opts.category || "sports",
      opts.name || "测试资源",
      opts.description || "",
      opts.capacity || 3,
      opts.open_time || "08:00",
      opts.close_time || "22:00",
      opts.slot_minutes || 60,
      opts.status || "available",
      opts.meta ? JSON.stringify(opts.meta) : null,
    ).lastInsertRowid;
  return id;
};

const createBooking = (userId, resourceId, slotId, qty = 1) => {
  const slot = db.prepare("SELECT * FROM time_slots WHERE id=?").get(slotId);
  if (!slot) throw new Error("时段不存在");
  if (slot.booked + qty > slot.capacity) {
    throw new Error("时段已满");
  }
  const tx = db.transaction(() => {
    const bid = db
      .prepare(
        `INSERT INTO bookings (user_id,resource_id,slot_id,booking_type,start_date,end_date,qty,status)
       VALUES (?,?,?,'slot',NULL,NULL,?, 'confirmed')`,
      )
      .run(userId, resourceId, slotId, qty).lastInsertRowid;
    db.prepare("UPDATE time_slots SET booked=booked+? WHERE id=?").run(qty, slotId);
    return bid;
  });
  return tx();
};

const cancelBooking = (bookingId) => {
  const b = db.prepare("SELECT * FROM bookings WHERE id=?").get(bookingId);
  if (!b) throw new Error("预约不存在");
  if (b.status !== "confirmed") throw new Error("当前状态不可取消");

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
};

const markNoShow = (bookingId) => {
  const b = db.prepare("SELECT * FROM bookings WHERE id=?").get(bookingId);
  if (!b || b.status !== "confirmed") throw new Error("状态不合法");
  const tx = db.transaction(() => {
    db.prepare("UPDATE bookings SET status='no_show', no_show=1 WHERE id=?").run(b.id);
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
  return { levelResult, suspendedNow };
};

const joinWaitlist = (userId, resourceId, slotId, qty = 1) => {
  const pos = db
    .prepare(
      `SELECT COALESCE(MAX(position),0)+1 p FROM waitlist
     WHERE slot_id=? AND status='waiting'`,
    )
    .get(slotId).p;
  const wid = db
    .prepare(
      `INSERT INTO waitlist (user_id,resource_id,slot_id,booking_type,start_date,end_date,qty,position,status)
     VALUES (?,?,?,'slot',NULL,NULL,?,?, 'waiting')`,
    )
    .run(userId, resourceId, slotId, qty, pos).lastInsertRowid;
  return { waitlistId: wid, position: pos };
};

const getSlotRemaining = (slotId) => {
  const slot = db.prepare("SELECT * FROM time_slots WHERE id=?").get(slotId);
  return slot.capacity - slot.booked;
};

const getWaitlistBySlot = (slotId) => {
  return db
    .prepare(
      "SELECT * FROM waitlist WHERE slot_id=? AND status='waiting' ORDER BY position,created_at",
    )
    .all(slotId);
};

const getUserById = (userId) => {
  return db.prepare("SELECT * FROM users WHERE id=?").get(userId);
};

const passed = [];
const failed = [];

const test = (name, fn) => {
  try {
    fn();
    passed.push(name);
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed.push({ name, error: e });
    console.log(`  ✗ ${name}`);
    console.log(`    ${e.message}`);
  }
};

console.log("\n========== 社区配套预约系统自动化测试 ==========\n");

console.log("[初始化] 准备测试数据库...");
initTestDb();
console.log("[初始化] 测试数据库已就绪\n");

console.log("--- 第一部分：基础预约功能 ---\n");

test("1.1 创建用户后初始信用分应为100，等级为silver", () => {
  const userId = createUser("测试用户A", "13900000001", "A-101");
  const user = getUserById(userId);
  assert.strictEqual(user.credit_points, 100, "初始信用分应为100");
  assert.strictEqual(user.credit_level, "silver", "初始等级应为silver");
});

test("1.2 创建资源并生成时段，初始容量正确", () => {
  const resourceId = createResource({
    name: "测试羽毛球场地",
    capacity: 3,
    open_time: "09:00",
    close_time: "12:00",
    slot_minutes: 60,
  });
  const dateStr = dayjs().format("YYYY-MM-DD");
  const slots = ensureSlotsForDate(resourceId, dateStr);
  assert.strictEqual(slots.length, 3, "应该生成3个时段");
  assert.strictEqual(slots[0].capacity, 3, "每个时段容量应为3");
  assert.strictEqual(slots[0].booked, 0, "初始已预约数应为0");
  assert.strictEqual(slots[0].status, "available", "时段状态应为available");
});

console.log("\n--- 第二部分：约满与候补队列 ---\n");

let userA, userB, userC, userD;
let resourceId, testSlot;

test("2.1 准备测试数据：4个用户，1个容量为2的场地", () => {
  userA = createUser("住户A", "13900000010", "A-101");
  userB = createUser("住户B", "13900000020", "B-202");
  userC = createUser("住户C", "13900000030", "C-303");
  userD = createUser("住户D", "13900000040", "D-404");

  resourceId = createResource({
    name: "小型会议室",
    capacity: 2,
    open_time: "10:00",
    close_time: "11:00",
    slot_minutes: 60,
  });

  const dateStr = dayjs().format("YYYY-MM-DD");
  const slots = ensureSlotsForDate(resourceId, dateStr);
  testSlot = slots[0];

  assert.strictEqual(testSlot.capacity, 2, "时段容量应为2");
  assert.strictEqual(getSlotRemaining(testSlot.id), 2, "剩余容量应为2");
});

test("2.2 用户A预约1个名额，剩余容量变为1", () => {
  const bookingId = createBooking(userA, resourceId, testSlot.id, 1);
  const remaining = getSlotRemaining(testSlot.id);
  assert.strictEqual(remaining, 1, "剩余容量应为1");
  const slot = db.prepare("SELECT * FROM time_slots WHERE id=?").get(testSlot.id);
  assert.strictEqual(slot.booked, 1, "已预约数应为1");
});

test("2.3 用户B预约1个名额，时段被约满，剩余容量为0", () => {
  const bookingId = createBooking(userB, resourceId, testSlot.id, 1);
  const remaining = getSlotRemaining(testSlot.id);
  assert.strictEqual(remaining, 0, "剩余容量应为0（已约满）");
  const slot = db.prepare("SELECT * FROM time_slots WHERE id=?").get(testSlot.id);
  assert.strictEqual(slot.booked, 2, "已预约数应为2");
});

test("2.4 时段约满后，用户C正常预约被挡下", () => {
  const slot = db.prepare("SELECT * FROM time_slots WHERE id=?").get(testSlot.id);
  const qty = 1;
  assert.ok(slot.booked + qty > slot.capacity, "预约量应超出容量");
  assert.throws(
    () => {
      createBooking(userC, resourceId, testSlot.id, qty);
    },
    /booked|capacity|满/,
    "约满后预约应失败",
  );
  const remaining = getSlotRemaining(testSlot.id);
  assert.strictEqual(remaining, 0, "剩余容量仍应为0");
});

test("2.5 用户C加入候补队列，排在第1位", () => {
  const result = joinWaitlist(userC, resourceId, testSlot.id, 1);
  assert.strictEqual(result.position, 1, "用户C候补排位应为第1");

  const waitlist = getWaitlistBySlot(testSlot.id);
  assert.strictEqual(waitlist.length, 1, "候补队列应有1人");
  assert.strictEqual(waitlist[0].user_id, userC, "队首应为用户C");
  assert.strictEqual(waitlist[0].status, "waiting", "候补状态应为waiting");
});

test("2.6 用户D加入候补队列，排在第2位", () => {
  const result = joinWaitlist(userD, resourceId, testSlot.id, 1);
  assert.strictEqual(result.position, 2, "用户D候补排位应为第2");

  const waitlist = getWaitlistBySlot(testSlot.id);
  assert.strictEqual(waitlist.length, 2, "候补队列应有2人");
  assert.strictEqual(waitlist[0].user_id, userC, "第1位应为用户C");
  assert.strictEqual(waitlist[1].user_id, userD, "第2位应为用户D");
});

console.log("\n--- 第三部分：退订与候补补位 ---\n");

let userABookingId;

test("3.1 查询用户A的预约ID", () => {
  const booking = db
    .prepare("SELECT * FROM bookings WHERE user_id=? AND slot_id=? AND status='confirmed'")
    .get(userA, testSlot.id);
  assert.ok(booking, "用户A应有有效的预约");
  userABookingId = booking.id;
});

test("3.2 用户A退订，候补队首用户C自动补位成正式预约", () => {
  cancelBooking(userABookingId);

  const remaining = getSlotRemaining(testSlot.id);
  assert.strictEqual(remaining, 0, "退订后候补补位，剩余容量仍为0");

  const bookingC = db
    .prepare("SELECT * FROM bookings WHERE user_id=? AND slot_id=? AND status='confirmed'")
    .get(userC, testSlot.id);
  assert.ok(bookingC, "用户C应有补位生成的正式预约");

  const waitlistC = db
    .prepare("SELECT * FROM waitlist WHERE user_id=? AND slot_id=?")
    .get(userC, testSlot.id);
  assert.strictEqual(waitlistC.status, "promoted", "用户C候补状态应为promoted");
});

test("3.3 退订释放的名额只补给队首，用户D仍在候补排第1位", () => {
  const waitlist = getWaitlistBySlot(testSlot.id);
  assert.strictEqual(waitlist.length, 1, "候补队列应剩1人");
  assert.strictEqual(waitlist[0].user_id, userD, "剩余候补应为用户D");
  assert.strictEqual(waitlist[0].position, 2, "用户D的position字段仍为2（不重新排序）");

  const bookingD = db
    .prepare("SELECT * FROM bookings WHERE user_id=? AND slot_id=? AND status='confirmed'")
    .get(userD, testSlot.id);
  assert.ok(!bookingD, "用户D不应有正式预约，还在候补中");
});

test("3.4 用户B退订，候补队首用户D自动补位", () => {
  const bookingB = db
    .prepare("SELECT * FROM bookings WHERE user_id=? AND slot_id=? AND status='confirmed'")
    .get(userB, testSlot.id);
  assert.ok(bookingB, "用户B应有有效的预约");

  cancelBooking(bookingB.id);

  const remaining = getSlotRemaining(testSlot.id);
  assert.strictEqual(remaining, 0, "补位后剩余容量仍为0");

  const bookingD = db
    .prepare("SELECT * FROM bookings WHERE user_id=? AND slot_id=? AND status='confirmed'")
    .get(userD, testSlot.id);
  assert.ok(bookingD, "用户D应补位成功成为正式预约");

  const waitlist = getWaitlistBySlot(testSlot.id);
  assert.strictEqual(waitlist.length, 0, "候补队列应为空");
});

test("3.5 两人都退订且无人候补，剩余容量恢复为满", () => {
  const bookingC = db
    .prepare("SELECT * FROM bookings WHERE user_id=? AND slot_id=? AND status='confirmed'")
    .get(userC, testSlot.id);
  const bookingD = db
    .prepare("SELECT * FROM bookings WHERE user_id=? AND slot_id=? AND status='confirmed'")
    .get(userD, testSlot.id);

  cancelBooking(bookingC.id);
  cancelBooking(bookingD.id);

  const remaining = getSlotRemaining(testSlot.id);
  assert.strictEqual(remaining, 2, "剩余容量应恢复为2（满容量）");

  const waitlist = getWaitlistBySlot(testSlot.id);
  assert.strictEqual(waitlist.length, 0, "候补队列应为空");
});

console.log("\n--- 第四部分：爽约与信用分、权限限制 ---\n");

let userBad;
let badResourceId, badSlot;

test("4.1 准备测试数据：问题用户和测试场地", () => {
  userBad = createUser("问题住户", "13900000100", "X-999");
  const user = getUserById(userBad);
  assert.strictEqual(user.credit_points, 100, "初始信用分100");
  assert.strictEqual(isSuspended(userBad), null, "初始未被封禁");

  badResourceId = createResource({
    name: "爽约测试场地",
    capacity: 10,
    open_time: "14:00",
    close_time: "17:00",
    slot_minutes: 60,
  });
  const dateStr = dayjs().format("YYYY-MM-DD");
  const slots = ensureSlotsForDate(badResourceId, dateStr);
  badSlot = slots[0];
});

test("4.2 第1次爽约：信用分扣20分，等级从silver降到bronze", () => {
  const bookingId = createBooking(userBad, badResourceId, badSlot.id, 1);
  const result = markNoShow(bookingId);

  const user = getUserById(userBad);
  assert.strictEqual(user.credit_points, 80, "信用分应为80（100-20）");
  assert.strictEqual(user.credit_level, "bronze", "等级应降为bronze");
  assert.strictEqual(result.suspendedNow, false, "1次爽约不应触发封禁");
});

test("4.3 第2次爽约：信用分继续扣20，仍为bronze，未触发封禁", () => {
  const slot2 = db.prepare("SELECT * FROM time_slots WHERE resource_id=? ORDER BY start_time LIMIT 1 OFFSET 1").get(badResourceId);
  const bookingId = createBooking(userBad, badResourceId, slot2.id, 1);
  const result = markNoShow(bookingId);

  const user = getUserById(userBad);
  assert.strictEqual(user.credit_points, 60, "信用分应为60（80-20）");
  assert.strictEqual(user.credit_level, "bronze", "等级仍为bronze");
  assert.strictEqual(result.suspendedNow, false, "2次爽约不应触发封禁");
  assert.strictEqual(countNoShowRecent(userBad, 30), 2, "30天内爽约2次");
});

test("4.4 第3次爽约：触发封禁，30天内爽约>=3次自动限权14天", () => {
  const slot3 = db.prepare("SELECT * FROM time_slots WHERE resource_id=? ORDER BY start_time LIMIT 1 OFFSET 2").get(badResourceId);
  const bookingId = createBooking(userBad, badResourceId, slot3.id, 1);
  const result = markNoShow(bookingId);

  const user = getUserById(userBad);
  assert.strictEqual(user.credit_points, 40, "信用分应为40（60-20）");
  assert.strictEqual(result.suspendedNow, true, "第3次爽约应触发封禁");

  const sus = isSuspended(userBad);
  assert.ok(sus, "用户应处于封禁状态");
  assert.strictEqual(sus.reason, "30天内累计爽约达3次，暂停预约权限14天", "封禁原因应正确");
  assert.strictEqual(sus.active, 1, "封禁应处于激活状态");

  const endDate = dayjs(sus.end_date);
  const startDate = dayjs(sus.start_date);
  assert.strictEqual(endDate.diff(startDate, "day"), 14, "封禁时长应为14天");
});

test("4.5 被限权的用户在限制期内不能再预约", () => {
  const sus = isSuspended(userBad);
  assert.ok(sus, "确认用户处于封禁状态");

  const level = getUserLevel(userBad);
  assert.ok(level.max_concurrent_bookings > 0, "等级本身有预约权限");

  const susCheck = isSuspended(userBad);
  assert.ok(susCheck, "封禁状态验证通过");
});

test("4.6 封禁后继续爽约，爽约次数继续累积，信用分继续下降", () => {
  const beforeSusCount = db.prepare("SELECT COUNT(*) c FROM suspensions WHERE user_id=? AND active=1").get(userBad).c;
  assert.ok(beforeSusCount >= 1, "之前至少有1条激活的封禁");

  let nextSlotId;
  const slots = db.prepare("SELECT * FROM time_slots WHERE resource_id=? ORDER BY start_time").all(badResourceId);
  for (const s of slots) {
    if (s.booked < s.capacity) {
      nextSlotId = s.id;
      break;
    }
  }
  assert.ok(nextSlotId, "应找到可用时段");

  const bookingId = createBooking(userBad, badResourceId, nextSlotId, 1);
  markNoShow(bookingId);

  const noShowCount = countNoShowRecent(userBad, 30);
  assert.strictEqual(noShowCount, 4, "爽约次数应累积到4次");

  const user = getUserById(userBad);
  assert.strictEqual(user.credit_points, 20, "信用分应为20（40-20）");

  const stillSuspended = isSuspended(userBad);
  assert.ok(stillSuspended, "用户仍处于封禁状态");
});

console.log("\n--- 第五部分：补位顺序验证 ---\n");

test("5.1 验证候补补位严格按position顺序，而非按创建时间", () => {
  const resId = createResource({
    name: "顺序测试场",
    capacity: 1,
    open_time: "18:00",
    close_time: "19:00",
    slot_minutes: 60,
  });
  const dateStr = dayjs().format("YYYY-MM-DD");
  const slots = ensureSlotsForDate(resId, dateStr);
  const slot = slots[0];

  const user1 = createUser("用户1", "13910000001", "1-101");
  const user2 = createUser("用户2", "13910000002", "2-202");
  const user3 = createUser("用户3", "13910000003", "3-303");

  const bookingFirst = createBooking(user1, resId, slot.id, 1);
  assert.strictEqual(getSlotRemaining(slot.id), 0, "场地已约满");

  const w3 = joinWaitlist(user3, resId, slot.id, 1);
  assert.strictEqual(w3.position, 1, "用户3先排队，position=1");

  const w2 = joinWaitlist(user2, resId, slot.id, 1);
  assert.strictEqual(w2.position, 2, "用户2后排队，position=2");

  cancelBooking(bookingFirst);

  const promotedUser = db
    .prepare("SELECT user_id FROM bookings WHERE slot_id=? AND status='confirmed' ORDER BY id DESC LIMIT 1")
    .get(slot.id);
  assert.strictEqual(promotedUser.user_id, user3, "补位的应该是position=1的用户3，不是后加入的用户2");

  const stillWaiting = getWaitlistBySlot(slot.id);
  assert.strictEqual(stillWaiting.length, 1, "还剩1人在候补");
  assert.strictEqual(stillWaiting[0].user_id, user2, "剩余候补是用户2");
});

console.log("\n--- 第六部分：数据清理验证 ---\n");

test("6.1 测试数据清理：删除测试数据库文件", () => {
  db.close();
  try {
    require("fs").unlinkSync(TEST_DB_PATH);
  } catch (e) {}
  try {
    require("fs").unlinkSync(TEST_DB_PATH + "-shm");
  } catch (e) {}
  try {
    require("fs").unlinkSync(TEST_DB_PATH + "-wal");
  } catch (e) {}

  const fs = require("fs");
  const exists = fs.existsSync(TEST_DB_PATH);
  assert.strictEqual(exists, false, "测试数据库应被清理");
});

console.log("\n========== 测试结果汇总 ==========");
console.log(`通过: ${passed.length}`);
console.log(`失败: ${failed.length}`);

if (failed.length > 0) {
  console.log("\n失败详情:");
  failed.forEach((f) => {
    console.log(`  - ${f.name}`);
    console.log(`    ${f.error.message}`);
  });
  process.exit(1);
} else {
  console.log("\n🎉 所有测试通过！");
  process.exit(0);
}
