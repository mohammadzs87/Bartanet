const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
// ⚠️ رمز مدیر — قبل از استفاده واقعی حتماً عوض کن
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'bartar-1234';

/* ===== پوشه‌ها و فایل‌های داده ===== */
const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR);

const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const PRICES_FILE = path.join(DATA_DIR, 'prices.json');
const MESSAGES_FILE = path.join(DATA_DIR, 'messages.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

function loadJSON(file, def) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return def; }
}
function saveJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

let orders = loadJSON(ORDERS_FILE, []);
let prices = loadJSON(PRICES_FILE, [
  { id: 'p1', name: 'ثبت‌نام اینترنتی', amount: 50000 },
  { id: 'p2', name: 'چاپ و اسکن', amount: 5000 },
  { id: 'p3', name: 'تایپ و امور اداری', amount: 30000 },
  { id: 'p4', name: 'امور دانشجویی', amount: 40000 },
  { id: 'p5', name: 'امور بیمه', amount: 60000 },
  { id: 'p6', name: 'طراحی و خدمات گرافیکی', amount: 100000 },
  { id: 'p7', name: 'سایر خدمات', amount: 0 }
]);
let messages = loadJSON(MESSAGES_FILE, []);
let sessions = loadJSON(SESSIONS_FILE, {});

const saveOrders = () => saveJSON(ORDERS_FILE, orders);
const savePrices = () => saveJSON(PRICES_FILE, prices);
const saveMessages = () => saveJSON(MESSAGES_FILE, messages);
const saveSessions = () => saveJSON(SESSIONS_FILE, sessions);

/* ===== آپلود فایل ===== */
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const code = req.params.code || 'temp';
    const dir = path.join(UPLOADS_DIR, code);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/[^\w.\-آ-ی]/g, '_');
    cb(null, Date.now() + '_' + safe);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedMime = [
      'image/jpeg', 'image/png', 'image/gif', 'image/webp',
      'application/pdf', 'text/plain',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ];
    const allowedExt = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf', '.txt', '.doc', '.docx', '.xls', '.xlsx'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedMime.includes(file.mimetype) || allowedExt.includes(ext)) cb(null, true);
    else cb(new Error('نوع فایل مجاز نیست: ' + file.originalname));
  }
});

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOADS_DIR));

/* ===== احراز هویت مدیر ===== */
function requireAdmin(req, res, next) {
  const token = req.headers['x-admin-token'] || req.query.token;
  if (!token || !sessions[token]) {
    return res.status(401).json({ error: 'احراز هویت لازم است' });
  }
  next();
}

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) code += chars[bytes[i] % chars.length];
  return code;
}

/* ============ API عمومی ============ */

app.get('/api/prices', (req, res) => res.json(prices));

app.post('/api/orders', (req, res) => {
  try {
    const { name, phone, service, title, description } = req.body;
    if (!name || name.trim().length < 2) return res.status(400).json({ error: 'نام را کامل وارد کنید' });
    if (!/^09\d{9}$/.test(phone || '')) return res.status(400).json({ error: 'شماره موبایل معتبر نیست' });
    if (!title || title.trim().length < 2) return res.status(400).json({ error: 'عنوان درخواست را وارد کنید' });
    if (description && description.length > 2000) return res.status(400).json({ error: 'توضیحات خیلی طولانی است' });

    let code, tries = 0;
    do { code = generateCode(); tries++; } while (orders.find(o => o.code === code) && tries < 10);
    if (tries >= 10) return res.status(500).json({ error: 'خطا در تولید کد' });

    const order = {
      code, name: name.trim(), phone, service: (service || '').trim().slice(0, 100),
      title: title.trim(),
      description: (description || '').trim(),
      status: 'جدید', amount: 0, files: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    orders.push(order);
    saveOrders();
    res.json({ ok: true, code });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/orders/:code/files', upload.array('files', 20), (req, res) => {
  try {
    const { code } = req.params;
    const order = orders.find(o => o.code === code);
    if (!order) {
      const dir = path.join(UPLOADS_DIR, code);
      if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true });
      return res.status(404).json({ error: 'سفارش یافت نشد' });
    }
    const uploaded = req.files.map(f => ({
      name: f.originalname,
      path: '/uploads/' + code + '/' + f.filename,
      size: f.size
    }));
    order.files = [...(order.files || []), ...uploaded];
    order.updatedAt = new Date().toISOString();
    saveOrders();
    res.json({ ok: true, files: uploaded });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// پیگیری سفارش — نیازمند تطابق شماره موبایل
app.get('/api/orders/:code', (req, res) => {
  const order = orders.find(o => o.code === req.params.code.toUpperCase());
  if (!order) return res.status(404).json({ error: 'سفارش یافت نشد' });
  const phone = req.query.phone;
  if (!phone || order.phone !== phone) {
    return res.status(403).json({ error: 'شماره موبایل با این سفارش مطابقت ندارد' });
  }
  res.json(order);
});

app.get('/api/orders/:code/messages', (req, res) => {
  const order = orders.find(o => o.code === req.params.code);
  if (!order) return res.status(404).json({ error: 'سفارش یافت نشد' });
  res.json(messages.filter(m => m.orderCode === req.params.code));
});

app.post('/api/orders/:code/messages', (req, res) => {
  try {
    const { code } = req.params;
    const order = orders.find(o => o.code === code);
    if (!order) return res.status(404).json({ error: 'سفارش یافت نشد' });
    const { text, fromAdmin, senderName } = req.body;
    if (!text || !text.trim()) return res.status(400).json({ error: 'متن پیام خالی است' });
    if (text.length > 2000) return res.status(400).json({ error: 'پیام خیلی طولانی است' });

    // فقط مدیر واقعی می‌تواند پیام fromAdmin=true بفرستد
    const token = req.headers['x-admin-token'];
    const isAdmin = !!(fromAdmin && token && sessions[token]);

    const msg = {
      id: crypto.randomBytes(8).toString('hex'),
      orderCode: code,
      text: text.trim(),
      senderName: isAdmin ? (senderName || 'مدیریت') : order.name,
      fromAdmin: isAdmin,
      createdAt: new Date().toISOString()
    };
    messages.push(msg);
    saveMessages();
    res.json({ ok: true, message: msg });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/* ============ API مدیر ============ */

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body || {};
  if (password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'رمز اشتباه است' });
  const token = crypto.randomBytes(32).toString('hex');
  sessions[token] = { createdAt: new Date().toISOString() };
  saveSessions();
  res.json({ ok: true, token });
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  const token = req.headers['x-admin-token'] || req.query.token;
  delete sessions[token];
  saveSessions();
  res.json({ ok: true });
});

app.get('/api/admin/orders', requireAdmin, (req, res) => {
  const sorted = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(sorted);
});

app.patch('/api/admin/orders/:code', requireAdmin, (req, res) => {
  const order = orders.find(o => o.code === req.params.code);
  if (!order) return res.status(404).json({ error: 'سفارش یافت نشد' });
  const { status, amount } = req.body || {};
  if (status !== undefined) order.status = status;
  if (amount !== undefined) order.amount = Number(amount) || 0;
  order.updatedAt = new Date().toISOString();
  saveOrders();
  res.json({ ok: true, order });
});

app.get('/api/admin/prices', requireAdmin, (req, res) => res.json(prices));

app.post('/api/admin/prices', requireAdmin, (req, res) => {
  const { name, amount } = req.body || {};
  if (!name || name.trim().length < 2) return res.status(400).json({ error: 'نام خدمت معتبر نیست' });
  if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ error: 'قیمت معتبر نیست' });
  const price = { id: crypto.randomBytes(6).toString('hex'), name: name.trim(), amount };
  prices.push(price);
  savePrices();
  res.json({ ok: true, price });
});

app.delete('/api/admin/prices/:id', requireAdmin, (req, res) => {
  const idx = prices.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'یافت نشد' });
  prices.splice(idx, 1);
  savePrices();
  res.json({ ok: true });
});

app.get('/api/admin/stats', requireAdmin, (req, res) => {
  const total = orders.length;
  const revenue = orders.filter(o => o.status === 'تکمیل‌شده').reduce((s, o) => s + (Number(o.amount) || 0), 0);
  const pending = orders.filter(o => o.status === 'جدید' || o.status === 'در حال بررسی').length;
  res.json({ total, revenue, pending });
});

/* ===== مدیریت خطا ===== */
app.use((err, req, res, next) => {
  if (err) return res.status(400).json({ error: err.message || 'خطا' });
  next();
});

/* ===== راه‌اندازی ===== */
app.listen(PORT, () => {
  console.log('\n========================================');
  console.log('✅ سرور برتر نت راه‌اندازی شد');
  console.log('========================================');
  console.log('📍 سایت مشتری:  http://localhost:' + PORT);
  console.log('📍 پنل مدیر:    http://localhost:' + PORT + '/admin.html');
  console.log('🔑 رمز مدیر:    ' + ADMIN_PASSWORD);
  console.log('========================================\n');
});e.log('========================================\n');
});
