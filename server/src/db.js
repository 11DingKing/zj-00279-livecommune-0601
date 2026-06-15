const Database = require("better-sqlite3");
const path = require("path");

const dbPath = path.join(__dirname, "..", "data.db");
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

const init = () => {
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
    CREATE TABLE IF NOT EXISTS group_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      initiator_id INTEGER NOT NULL,
      resource_id INTEGER NOT NULL,
      slot_id INTEGER,
      booking_type TEXT NOT NULL DEFAULT 'slot',
      start_date TEXT,
      end_date TEXT,
      total_needed INTEGER NOT NULL DEFAULT 2,
      current_count INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'collecting',
      deadline TEXT NOT NULL,
      master_booking_id INTEGER,
      note TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      confirmed_at TEXT,
      cancelled_at TEXT,
      FOREIGN KEY (initiator_id) REFERENCES users(id),
      FOREIGN KEY (resource_id) REFERENCES resources(id)
    );
    CREATE TABLE IF NOT EXISTS group_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      qty INTEGER NOT NULL DEFAULT 1,
      is_initiator INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'joined',
      booking_id INTEGER,
      joined_at TEXT DEFAULT (datetime('now','localtime')),
      checked_in_at TEXT,
      no_show INTEGER DEFAULT 0,
      FOREIGN KEY (group_id) REFERENCES group_bookings(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id)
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
};

const createIndexes = () => {
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_slots_resource ON time_slots(resource_id, slot_date);
    CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_waitlist_slot ON waitlist(slot_id, status);
    CREATE INDEX IF NOT EXISTS idx_group_resource ON group_bookings(resource_id, status);
    CREATE INDEX IF NOT EXISTS idx_group_slot ON group_bookings(slot_id, status);
    CREATE INDEX IF NOT EXISTS idx_group_initiator ON group_bookings(initiator_id);
    CREATE INDEX IF NOT EXISTS idx_group_members_group ON group_members(group_id);
    CREATE INDEX IF NOT EXISTS idx_group_members_user ON group_members(user_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_group ON bookings(group_id);
  `);
};

const addMissingColumns = () => {
  const addCol = (table, col, def) => {
    try {
      const rows = db.pragma(`table_info(${table})`);
      if (!rows.find((r) => r.name === col)) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
      }
    } catch (e) {
      console.warn(`[db] addCol ${table}.${col} warn:`, e.message);
    }
  };
  addCol("bookings", "group_id", "INTEGER");
  addCol("bookings", "group_member_id", "INTEGER");
  addCol("users", "room_no", "TEXT");
  addCol("resources", "category", "TEXT NOT NULL DEFAULT 'stadium'");
  addCol("resources", "slot_minutes", "INTEGER NOT NULL DEFAULT 60");
};

const seedDefaultLevels = () => {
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
};

init();
addMissingColumns();
createIndexes();
seedDefaultLevels();
module.exports = db;
