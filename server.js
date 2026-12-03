require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');

const app = express();
const port = Number(process.env.PORT || 3000);
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) throw new Error('Set JWT_SECRET to a random value at least 32 characters long.');
const dbSsl = process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined;

const db = mysql.createPool({
  host: process.env.DB_HOST || process.env.MYSQLHOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || process.env.MYSQLPORT || 3306),
  user: process.env.DB_USER || process.env.MYSQLUSER || 'root',
  password: process.env.DB_PASSWORD || process.env.MYSQLPASSWORD || '',
  database: process.env.DB_NAME || process.env.MYSQLDATABASE || 'campusfind',
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
  ssl: dbSsl
});

app.use(express.json({ limit: '3mb' }));
app.use(express.static(__dirname));
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const publicUser = u => ({ id: u.id, name: u.name, email: u.email });
function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  try { req.user = jwt.verify(token, jwtSecret); next(); }
  catch { res.status(401).json({ error: 'Please log in to continue.' }); }
}
function makeToken(user) { return jwt.sign(publicUser(user), jwtSecret, { expiresIn: '7d' }); }
function reportShape(r) {
  return { id: r.id, type: r.type, category: r.category, name: r.name, location: r.location,
    date: typeof r.item_date === 'string' ? r.item_date.slice(0, 10) : r.item_date.toISOString().slice(0, 10),
    description: r.description, contact: r.contact, photo: r.photo || '', ownerId: r.user_id,
    created: new Date(r.created_at).getTime() || Date.now() };
}
function validateReport(body) {
  const { type, category, name, location, date, description = '', contact, photo = '' } = body;
  const cats = ['Electronics','Accessories','Books','Clothing','Keys','Other'];
  if (!['Lost','Found'].includes(type) || !cats.includes(category) || !String(name || '').trim() || String(name).length > 60 || !String(location || '').trim() || String(location).length > 60 || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !String(contact || '').trim() || String(contact).length > 80 || String(description).length > 350 || (photo && (!/^data:image\/(png|jpeg|webp|gif);base64,/.test(photo) || photo.length > 2100000))) return null;
  return { type, category, name: name.trim(), location: location.trim(), date, description, contact: contact.trim(), photo: photo || null };
}

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!name || name.length > 40 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 72)
    return res.status(400).json({ error: 'Enter a name, valid email, and password of at least 8 characters.' });
  const [existing] = await db.execute('SELECT id FROM users WHERE email = ?', [email]);
  if (existing.length) return res.status(409).json({ error: 'An account with this email already exists.' });
  const hash = await bcrypt.hash(password, 12);
  const [result] = await db.execute('INSERT INTO users (name,email,password_hash) VALUES (?,?,?)', [name,email,hash]);
  const user = { id: result.insertId, name, email };
  res.status(201).json({ token: makeToken(user), user });
}));
app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const [rows] = await db.execute('SELECT id,name,email,password_hash FROM users WHERE email = ?', [email]);
  const row = rows[0];
  if (!row || !(await bcrypt.compare(String(req.body.password || ''), row.password_hash))) return res.status(401).json({ error: 'Email or password is incorrect.' });
  const user = publicUser(row);
  res.json({ token: makeToken(user), user });
}));
app.get('/api/auth/me', auth, (req, res) => res.json({ user: req.user }));

app.get('/api/reports', asyncRoute(async (req, res) => {
  const [rows] = await db.execute('SELECT * FROM reports ORDER BY created_at DESC, id DESC');
  res.json({ reports: rows.map(reportShape) });
}));
app.post('/api/reports', auth, asyncRoute(async (req, res) => {
  const report = validateReport(req.body);
  if (!report) return res.status(400).json({ error: 'Please check the report fields and image size.' });
  const [result] = await db.execute('INSERT INTO reports (user_id,type,category,name,location,item_date,description,contact,photo) VALUES (?,?,?,?,?,?,?,?,?)',
    [req.user.id,report.type,report.category,report.name,report.location,report.date,report.description,report.contact,report.photo]);
  const [rows] = await db.execute('SELECT * FROM reports WHERE id = ?', [result.insertId]);
  res.status(201).json({ report: reportShape(rows[0]) });
}));
app.put('/api/reports/:id', auth, asyncRoute(async (req, res) => {
  const report = validateReport(req.body);
  if (!report) return res.status(400).json({ error: 'Please check the report fields and image size.' });
  const [result] = await db.execute('UPDATE reports SET type=?,category=?,name=?,location=?,item_date=?,description=?,contact=?,photo=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?',
    [report.type,report.category,report.name,report.location,report.date,report.description,report.contact,report.photo,req.params.id,req.user.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Report not found or you do not own it.' });
  const [rows] = await db.execute('SELECT * FROM reports WHERE id = ?', [req.params.id]);
  res.json({ report: reportShape(rows[0]) });
}));
app.delete('/api/reports/:id', auth, asyncRoute(async (req, res) => {
  const [result] = await db.execute('DELETE FROM reports WHERE id=? AND user_id=?', [req.params.id,req.user.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Report not found or you do not own it.' });
  res.json({ ok: true });
}));

app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'An account with this email already exists.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Image is too large. Choose a smaller photo.' });
  if (err.code === 'ECONNREFUSED' || err.code === 'ER_BAD_DB_ERROR' || err.code === 'ER_ACCESS_DENIED_ERROR')
    return res.status(503).json({ error: 'Cannot connect to MySQL. Check that MySQL is running and your .env settings are correct.' });
  res.status(500).json({ error: 'Something went wrong. Check the server settings.' });
});

async function start() {
  const connection = await db.getConnection();
  await connection.ping();
  connection.release();
  await db.query(`CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(40) NOT NULL,
    email VARCHAR(190) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY users_email_unique (email)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await db.query(`CREATE TABLE IF NOT EXISTS reports (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    type ENUM('Lost','Found') NOT NULL,
    category ENUM('Electronics','Accessories','Books','Clothing','Keys','Other') NOT NULL,
    name VARCHAR(60) NOT NULL,
    location VARCHAR(60) NOT NULL,
    item_date DATE NOT NULL,
    description VARCHAR(350) NOT NULL DEFAULT '',
    contact VARCHAR(80) NOT NULL,
    photo MEDIUMTEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY reports_type_date (type, item_date),
    KEY reports_category (category),
    KEY reports_user_id (user_id),
    CONSTRAINT reports_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  app.listen(port, () => console.log(`CampusFind running at http://localhost:${port}\nMySQL database: ${process.env.DB_NAME || process.env.MYSQLDATABASE || 'campusfind'}`));
}
if (require.main === module) {
  start().catch(err => { console.error('Could not connect to MySQL or create its tables. Check database settings.', err.message); process.exit(1); });
}

module.exports = app;
