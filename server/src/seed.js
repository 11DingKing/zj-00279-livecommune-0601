const db = require("./db");
const dayjs = require("dayjs");
const {
  CATEGORIES,
  addCreditPoints,
  recalculateUserLevel,
  POINT_RULES,
} = require("./utils");

const seed = () => {
  const users = db.prepare("SELECT COUNT(*) c FROM users").get().c;
  if (users > 0) {
    console.log("[seed] 数据已存在，跳过");
    return;
  }

  const insUser = db.prepare(
    "INSERT INTO users (name,phone,room_no,is_admin) VALUES (?,?,?,?)",
  );
  const user1 = insUser.run(
    "张小明",
    "13800000001",
    "A-1201",
    0,
  ).lastInsertRowid;
  const user2 = insUser.run(
    "李小红",
    "13800000002",
    "B-0805",
    0,
  ).lastInsertRowid;
  const user3 = insUser.run(
    "王大伟",
    "13800000003",
    "A-0502",
    0,
  ).lastInsertRowid;
  const user4 = insUser.run(
    "赵雨晴",
    "13800000004",
    "C-1506",
    0,
  ).lastInsertRowid;
  const admin = insUser.run("社区运营", "13800000000", null, 1).lastInsertRowid;
  console.log("[seed] 创建用户 OK");

  const insRes = db.prepare(
    `INSERT INTO resources (category,name,description,capacity,open_time,close_time,slot_minutes,status,meta)
     VALUES (?,?,?,?,?,?,?,?,?)`,
  );
  const apt1 = insRes.run(
    "apartment",
    "豪华单身公寓 3F-01",
    "35㎡ 南向，独立卫浴，拎包入住，含家电家具",
    1,
    "00:00",
    "23:59",
    1440,
    "available",
    JSON.stringify({ price: 3200, floor: 3, area: 35 }),
  ).lastInsertRowid;
  const apt2 = insRes.run(
    "apartment",
    "温馨两居室 5F-03",
    "62㎡ 南北通透，两室一厅，适合夫妻/合租",
    1,
    "00:00",
    "23:59",
    1440,
    "available",
    JSON.stringify({ price: 5500, floor: 5, area: 62 }),
  ).lastInsertRowid;
  const apt3 = insRes.run(
    "apartment",
    "经济单间 2F-07",
    "22㎡ 朝北，基础配套，性价比之选",
    1,
    "00:00",
    "23:59",
    1440,
    "available",
    JSON.stringify({ price: 2200, floor: 2, area: 22 }),
  ).lastInsertRowid;

  const sport1 = insRes.run(
    "sports",
    "篮球主场 A",
    "标准半场，木地板，含4个篮球",
    20,
    "06:00",
    "22:00",
    60,
    "available",
    JSON.stringify({ type: "半场篮球" }),
  ).lastInsertRowid;
  const sport2 = insRes.run(
    "sports",
    "羽毛球馆 B1-B2",
    "2片连体羽毛球场，PVC专业地胶",
    8,
    "06:00",
    "22:00",
    60,
    "available",
    JSON.stringify({ type: "羽毛球" }),
  ).lastInsertRowid;
  const sport3 = insRes.run(
    "sports",
    "健身房综合区",
    "有氧区+力量区，含专业器械20台",
    30,
    "06:00",
    "22:00",
    60,
    "available",
    JSON.stringify({ type: "综合健身" }),
  ).lastInsertRowid;

  const can1 = insRes.run(
    "canteen",
    "特色窗口 · 川湘小炒",
    "每日限定特色位，提供招牌辣子鸡、剁椒鱼头等",
    24,
    "11:00",
    "13:30",
    30,
    "available",
    JSON.stringify({ window: 3 }),
  ).lastInsertRowid;
  const can2 = insRes.run(
    "canteen",
    "私宴包厢 · 竹韵厅",
    "10人圆桌包厢，适合商务宴请、家庭聚餐",
    10,
    "11:00",
    "21:00",
    120,
    "available",
    JSON.stringify({ private: true }),
  ).lastInsertRowid;

  const cafe1 = insRes.run(
    "cafe",
    "会客卡座 A区",
    "半封闭沙发卡座，安静私密，2-4人，含免费柠檬水",
    20,
    "08:00",
    "22:00",
    60,
    "available",
    JSON.stringify({ type: "卡座" }),
  ).lastInsertRowid;
  const cafe2 = insRes.run(
    "cafe",
    "独立会议室 · 星空厅",
    "8人会议桌，含4K投影+白板，适合商务洽谈",
    8,
    "08:00",
    "22:00",
    60,
    "available",
    JSON.stringify({ type: "会议室" }),
  ).lastInsertRowid;
  console.log("[seed] 创建资源 OK");

  const today = dayjs();
  const slotDates = [];
  for (let i = 0; i < 14; i++) {
    slotDates.push(today.add(i, "day").format("YYYY-MM-DD"));
  }

  const insSlot = db.prepare(
    `INSERT INTO time_slots (resource_id,slot_date,start_time,end_time,capacity,status)
     VALUES (?,?,?,?,?,?)`,
  );

  const genSlots = (r, dateStr) => {
    const out = [];
    let cur = dayjs(`${dateStr} ${r.open_time}`);
    const close = dayjs(`${dateStr} ${r.close_time}`);
    while (cur.add(r.slot_minutes, "minute").diff(close) <= 0) {
      const end = cur.add(r.slot_minutes, "minute");
      out.push({
        rid: r.id,
        date: dateStr,
        start: cur.format("HH:mm"),
        end: end.format("HH:mm"),
        cap: r.capacity,
        st: r.status === "available" ? "available" : "maintenance",
      });
      cur = end;
    }
    return out;
  };

  const slotResources = [sport1, sport2, sport3, can1, can2, cafe1, cafe2].map(
    (id) => db.prepare("SELECT * FROM resources WHERE id=?").get(id),
  );
  const allSlots = [];
  slotResources.forEach((r) => {
    slotDates.forEach((d) => allSlots.push(...genSlots(r, d)));
  });
  const txSlots = db.transaction((arr) => {
    arr.forEach((s) => insSlot.run(s.rid, s.date, s.start, s.end, s.cap, s.st));
  });
  txSlots(allSlots);
  console.log(`[seed] 创建时段 ${allSlots.length} 条 OK`);

  const insBooking = db.prepare(
    `INSERT INTO bookings (user_id,resource_id,slot_id,booking_type,start_date,end_date,qty,status,created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
  );
  const updateSlotBooked = db.prepare(
    "UPDATE time_slots SET booked=booked+? WHERE id=?",
  );

  insBooking.run(
    user2,
    apt1,
    null,
    "range",
    today.add(2, "day").format("YYYY-MM-DD"),
    today.add(32, "day").format("YYYY-MM-DD"),
    1,
    "confirmed",
    today.subtract(5, "day").format("YYYY-MM-DD HH:mm:ss"),
  );
  insBooking.run(
    user3,
    apt3,
    null,
    "range",
    today.format("YYYY-MM-DD"),
    today.add(90, "day").format("YYYY-MM-DD"),
    1,
    "confirmed",
    today.subtract(15, "day").format("YYYY-MM-DD HH:mm:ss"),
  );
  console.log("[seed] 公寓预约 OK");

  const slotsS1 = db
    .prepare(
      "SELECT * FROM time_slots WHERE resource_id=? AND slot_date=? ORDER BY start_time",
    )
    .all(sport1, slotDates[1]);
  if (slotsS1[5]) {
    insBooking.run(
      user1,
      sport1,
      slotsS1[5].id,
      "slot",
      null,
      null,
      6,
      "confirmed",
      today.subtract(2, "day").format("YYYY-MM-DD HH:mm:ss"),
    );
    updateSlotBooked.run(6, slotsS1[5].id);
  }
  if (slotsS1[7]) {
    insBooking.run(
      user4,
      sport1,
      slotsS1[7].id,
      "slot",
      null,
      null,
      8,
      "confirmed",
      today.subtract(1, "day").format("YYYY-MM-DD HH:mm:ss"),
    );
    updateSlotBooked.run(8, slotsS1[7].id);
  }
  const slotsS2 = db
    .prepare(
      "SELECT * FROM time_slots WHERE resource_id=? AND slot_date=? ORDER BY start_time",
    )
    .all(sport2, slotDates[0]);
  if (slotsS2[2]) {
    insBooking.run(
      user3,
      sport2,
      slotsS2[2].id,
      "slot",
      null,
      null,
      4,
      "confirmed",
      today.format("YYYY-MM-DD HH:mm:ss"),
    );
    updateSlotBooked.run(4, slotsS2[2].id);
  }

  const slotsC1 = db
    .prepare(
      "SELECT * FROM time_slots WHERE resource_id=? AND slot_date=? ORDER BY start_time",
    )
    .all(can1, slotDates[0]);
  if (slotsC1[2]) {
    insBooking.run(
      user1,
      can1,
      slotsC1[2].id,
      "slot",
      null,
      null,
      2,
      "confirmed",
      today.subtract(1, "day").format("YYYY-MM-DD HH:mm:ss"),
    );
    updateSlotBooked.run(2, slotsC1[2].id);
  }
  if (slotsC1[3]) {
    insBooking.run(
      user2,
      can1,
      slotsC1[3].id,
      "slot",
      null,
      null,
      3,
      "confirmed",
      today.subtract(1, "day").format("YYYY-MM-DD HH:mm:ss"),
    );
    updateSlotBooked.run(3, slotsC1[3].id);
  }
  const slotsC2 = db
    .prepare(
      "SELECT * FROM time_slots WHERE resource_id=? AND slot_date=? ORDER BY start_time",
    )
    .all(can2, slotDates[3]);
  if (slotsC2[0]) {
    insBooking.run(
      user4,
      can2,
      slotsC2[0].id,
      "slot",
      null,
      null,
      10,
      "confirmed",
      today.subtract(3, "day").format("YYYY-MM-DD HH:mm:ss"),
    );
    updateSlotBooked.run(10, slotsC2[0].id);
  }

  const slotsCf1 = db
    .prepare(
      "SELECT * FROM time_slots WHERE resource_id=? AND slot_date=? ORDER BY start_time",
    )
    .all(cafe1, slotDates[1]);
  if (slotsCf1[3]) {
    insBooking.run(
      user2,
      cafe1,
      slotsCf1[3].id,
      "slot",
      null,
      null,
      3,
      "confirmed",
      today.subtract(1, "day").format("YYYY-MM-DD HH:mm:ss"),
    );
    updateSlotBooked.run(3, slotsCf1[3].id);
  }
  const slotsCf2 = db
    .prepare(
      "SELECT * FROM time_slots WHERE resource_id=? AND slot_date=? ORDER BY start_time",
    )
    .all(cafe2, slotDates[2]);
  if (slotsCf2[5]) {
    insBooking.run(
      user1,
      cafe2,
      slotsCf2[5].id,
      "slot",
      null,
      null,
      6,
      "confirmed",
      today.subtract(2, "day").format("YYYY-MM-DD HH:mm:ss"),
    );
    updateSlotBooked.run(6, slotsCf2[5].id);
  }
  console.log("[seed] 时段预约 OK");

  const insWait = db.prepare(
    `INSERT INTO waitlist (user_id,resource_id,slot_id,booking_type,start_date,end_date,qty,position,status,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  );
  if (slotsC1[3]) {
    insWait.run(
      user3,
      can1,
      slotsC1[3].id,
      "slot",
      null,
      null,
      2,
      1,
      "waiting",
      today.format("YYYY-MM-DD HH:mm:ss"),
    );
    insWait.run(
      user4,
      can1,
      slotsC1[3].id,
      "slot",
      null,
      null,
      1,
      2,
      "waiting",
      today.format("YYYY-MM-DD HH:mm:ss"),
    );
  }
  console.log("[seed] 候补记录 OK");

  const past1 = insBooking.run(
    user1,
    sport3,
    null,
    "slot",
    null,
    null,
    1,
    "no_show",
    today.subtract(8, "day").format("YYYY-MM-DD HH:mm:ss"),
  ).lastInsertRowid;
  addCreditPoints(
    user1,
    POINT_RULES.NO_SHOW,
    "penalty",
    "健身时段未到场",
    past1,
  );
  const past2 = insBooking.run(
    user1,
    cafe1,
    null,
    "slot",
    null,
    null,
    1,
    "no_show",
    today.subtract(15, "day").format("YYYY-MM-DD HH:mm:ss"),
  ).lastInsertRowid;
  addCreditPoints(
    user1,
    POINT_RULES.NO_SHOW,
    "penalty",
    "书吧卡座未到场",
    past2,
  );
  console.log("[seed] 爽约历史 OK");

  const allUserIds = db
    .prepare("SELECT id FROM users WHERE is_admin=0")
    .all()
    .map((u) => u.id);
  allUserIds.forEach((id) => recalculateUserLevel(id));
  console.log("[seed] 已重算所有用户信誉等级");

  console.log("[seed] 全部完成 🎉");
};

seed();
