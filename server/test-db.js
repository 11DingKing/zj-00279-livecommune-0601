const m = require('./src/db');
console.log('typeof:', typeof m);
console.log('keys:', Object.keys(m));
console.log('has prepare:', typeof m.prepare);
try {
  const r = m.prepare('SELECT COUNT(*) c FROM users').get();
  console.log('users count:', r);
  const r2 = m.prepare('SELECT COUNT(*) c FROM resources').get();
  console.log('resources count:', r2);
} catch(e) { console.log('err:', e.message, e.stack); }
