const fs = require("fs");
try {
  const Database = require("better-sqlite3");
  fs.appendFileSync(
    "/tmp/debug.log",
    "Database loaded: " + typeof Database + "\n",
  );
  const path = require("path");
  const dbPath = path.join(__dirname, "..", "data.db");
  const db = new Database(dbPath);
  fs.appendFileSync("/tmp/debug.log", "db typeof: " + typeof db + "\n");
  fs.appendFileSync(
    "/tmp/debug.log",
    "prepare typeof: " + typeof db.prepare + "\n",
  );
  const users = db.prepare("SELECT COUNT(*) c FROM users").get();
  fs.appendFileSync("/tmp/debug.log", "users: " + JSON.stringify(users) + "\n");
  module.exports = db;
} catch (e) {
  fs.appendFileSync(
    "/tmp/debug.log",
    "ERROR: " + e.message + "\n" + e.stack + "\n",
  );
  module.exports = {};
}
