const $ = id => document.getElementById(id);
const fa = n => Number(n||0).toLocaleString('fa-IR');
const esc = s => String(s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateText = iso => iso ? new Date(iso).toLocaleString('fa-IR') : 'همین الان';
const statuses = ['جدید','در حال بررسی','در حال انجام','آماده تحویل','تکمیل‌شده','لغوشده'];

let token = localStorage.getItem('admin_token') || null;

function showLogin() {
  $('loginView').classList.remove('hidden');
  $('adminView').classList.add('hidden');
}
function showAdmin() {
  $('loginView').classList.add('hidden');
  $('adminView').classList.remove('hidden');
  loadOrders();
  loadPrices();
}

if (token) showAdmin(); else showLogin();

$('loginBtn').onclick = async () => {
  try {
    $('loginMsg').classList.add('hidden');
    const password = $('password').value;
    if (!password) throw Error('رمز را وارد کنید');
    const r = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
    const data = await r.json();
    if (!r.ok) throw Error(data.error || 'خطا');
    token = data.token;
    localStorage.setItem('admin_token', token);
    $('password').value = '';
    showAdmin();
  } catch (e) {
    $('loginMsg').textContent = e.message;
    $('loginMsg').className = 'notice error';
    $('loginMsg').classList.remove('hidden');
  }
};

$('logoutBtn').onclick = async () => {
  try { await fetch('/api/admin/logout', { method: 'POST', headers: { 'x-admin-token': token } }); } catch (e) {}
  token = null;
  localStorage.removeItem('admin_token');
  showLogin();
};

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.add('hidden'));
    $(tab.dataset.tab).classList.remove('hidden');
  });
});

async function api(path, opts) {
  opts = opts || {};
  opts.headers = Object.assign({}, opts.headers || {}, { 'x-admin-token': token });
  const r = await fetch(path, opts);
  if (r.status === 401) {
    token = null;
    localStorage.removeItem('admin_token');
    showLogin();
    throw Error('نشست منقضی شده. دوباره وارد شو.');
  }
  return r;
}

async function loadOrders() {
  try {
    const ordersR = await api('/api/admin/orders');
    const statsR = await api('/api/admin/stats');
    const orders = await ordersR.json();
    const stats = await statsR.json();
    $('statTotal').textContent = fa(stats.total);
    $('statRevenue').textContent = fa(stats.revenue);
    $('statPending').textContent = fa(stats.pending);
    $('orderList').innerHTML = orders.map(orderCard).join('') || '<p class="muted">سفارشی وجود ندارد</p>';
  } catch (e) {
    console.error(e);
  }
}

function orderCard(o) {
  const statusClass = o.status === 'تکمیل‌شده' ? 'done'
    : (o.status === 'در حال انجام' ? 'progress' : '');
  const filesHtml = (o.files || []).map(f =>
    '<div class="file">📎 <a href="' + esc(f.path) + '" target="_blank">' + esc(f.name) + '</a></div>'
  ).join('');
  return '<article class="item" id="ord_' + esc(o.code) + '">' +
    '<div class="row between">' +
      '<h3>' + esc(o.title) + '</h3>' +
      '<span class="pill status ' + statusClass + '">' + esc(o.status) + '</span>' +
    '</div>' +
    '<div class="muted">' + esc(o.name) + ' • ' + esc(o.phone) + ' • ' + dateText(o.createdAt) + '</div>' +
    '<p>' + esc(o.description || 'بدون توضیحات') + '</p>' +
    filesHtml +
    '<div class="row between">' +
      '<span class="file">کد: <b>' + esc(o.code) + '</b></span>' +
      '<span>مبلغ: <b>' + fa(o.amount) + ' تومان</b></span>' +
    '</div>' +
    '<div class="grid" style="margin-top:8px">' +
      '<div class="span-6">' +
        '<label>وضعیت</label>' +
        '<select id="st_' + esc(o.code) + '">' +
          statuses.map(s => '<option ' + (s === o.status ? 'selected' : '') + '>' + s + '</option>').join('') +
        '</select>' +
      '</div>' +
      '<div class="span-6">' +
        '<label>مبلغ نهایی (تومان)</label>' +
        '<input id="am_' + esc(o.code) + '" type="number" min="0" value="' + (Number(o.amount) || 0) + '">' +
      '</div>' +
    '</div>' +
    '<div class="actions">' +
      '<button onclick="saveOrder(\'' + esc(o.code) + '\')">ذخیره تغییرات</button>' +
      '<button class="secondary" onclick="openChat(\'' + esc(o.code) + '\',\'' + esc(o.name) + '\')">گفتگو</button>' +
    '</div>' +
  '</article>';
}

window.saveOrder = async (code) => {
  try {
    const status = $('st_' + code).value;
    const amount = Number($('am_' + code).value) || 0;
    const r = await api('/api/admin/orders/' + code, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, amount })
    });
    if (!r.ok) throw Error((await r.json()).error);
    alert('ذخیره شد');
    loadOrders();
  } catch (e) { alert(e.message); }
};

let chatCode = null;
let chatTimer = null;

window.openChat = (code, name) => {
  chatCode = code;
  $('chatTitle').textContent = 'گفتگو با ' + name + ' — کد ' + code;
  $('chatModal').classList.remove('hidden');
  loadChat();
  if (chatTimer) clearInterval(chatTimer);
  chatTimer = setInterval(loadChat, 3000);
};

window.closeChat = () => {
  if (chatTimer) { clearInterval(chatTimer); chatTimer = null; }
  chatCode = null;
  $('chatModal').classList.add('hidden');
};

async function loadChat() {
  if (!chatCode) return;
  try {
    const r = await fetch('/api/orders/' + chatCode + '/messages');
    const list = await r.json();
    $('chatList').innerHTML = list.map(m =>
      '<div class="item">' +
        '<b>' + esc(m.senderName) + (m.fromAdmin ? ' (مدیریت)' : '') + '</b>' +
        '<p style="margin:5px 0">' + esc(m.text) + '</p>' +
        '<small class="muted">' + dateText(m.createdAt) + '</small>' +
      '</div>'
    ).join('') || '<p class="muted">هنوز پیامی ثبت نشده است.</p>';
  } catch (e) { console.error(e); }
}

window.sendChat = async () => {
  const text = $('chatText').value.trim();
  if (!text || !chatCode) return;
  try {
    const r = await fetch('/api/orders/' + chatCode + '/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
      body: JSON.stringify({ text, fromAdmin: true, senderName: 'مدیریت برتر نت' })
    });
    if (!r.ok) throw Error((await r.json()).error);
    $('chatText').value = '';
    loadChat();
  } catch (e) { alert(e.message); }
};

async function loadPrices() {
  try {
    const r = await api('/api/admin/prices');
    const list = await r.json();
    $('priceList').innerHTML = list.map(p =>
      '<div class="item row between">' +
        '<span>' + esc(p.name) + '</span>' +
        '<div class="row">' +
          '<b>' + fa(p.amount) + ' تومان</b>' +
          '<button class="danger" onclick="deletePrice(\'' + esc(p.id) + '\')" style="padding:6px 12px;font-size:12px">حذف</button>' +
        '</div>' +
      '</div>'
    ).join('') || '<p class="muted">هنوز قیمتی ثبت نشده است.</p>';
  } catch (e) { console.error(e); }
}

window.deletePrice = async (id) => {
  if (!confirm('حذف شود؟')) return;
  try {
    await api('/api/admin/prices/' + id, { method: 'DELETE' });
    loadPrices();
  } catch (e) { alert(e.message); }
};

$('savePrice').onclick = async () => {
  try {
    const name = $('priceName').value.trim();
    const amount = Number($('priceValue').value);
    if (!name || !Number.isFinite(amount) || amount < 0) throw Error('نام و قیمت معتبر وارد کنید');
    const r = await api('/api/admin/prices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, amount })
    });
    if (!r.ok) throw Error((await r.json()).error);
    $('priceName').value = '';
    $('priceValue').value = '';
    loadPrices();
  } catch (e) { alert(e.message); }
};

$('refreshBtn').onclick = loadOrders;