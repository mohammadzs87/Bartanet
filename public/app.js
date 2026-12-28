const $ = id => document.getElementById(id);
const fa = n => Number(n||0).toLocaleString('fa-IR');
const esc = s => String(s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateText = iso => iso ? new Date(iso).toLocaleString('fa-IR') : 'همین الان';

/* تب‌ها */
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.add('hidden'));
    $(tab.dataset.tab).classList.remove('hidden');
    if (tab.dataset.tab === 'services') loadPrices();
  });
});

function msg(id, text, type='') {
  const el = $(id);
  el.textContent = text;
  el.className = 'notice ' + type;
  el.classList.remove('hidden');
}

/* بارگذاری قیمت‌ها */
async function loadPrices() {
  try {
    const r = await fetch('/api/prices');
    const list = await r.json();
    $('service').innerHTML = '<option value="">انتخاب کنید...</option>' +
      list.map(p => `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('');
    $('priceList').innerHTML = list.map(p =>
      `<div class="item row between"><span>${esc(p.name)}</span><b>${fa(p.amount)} تومان</b></div>`
    ).join('') || '<p class="muted">هنوز قیمتی ثبت نشده است.</p>';
  } catch (e) {
    console.error(e);
    $('priceList').innerHTML = '<p class="notice error">خطا در بارگذاری قیمت‌ها</p>';
  }
}
loadPrices();

/* ثبت سفارش */
$('submitOrder').onclick = async () => {
  try {
    $('orderMsg').classList.add('hidden');
    const name = $('name').value.trim();
    const phone = $('phone').value.trim();
    const service = $('service').value;
    const title = $('title').value.trim();
    const description = $('description').value.trim();

    if (!name || name.length < 2) throw Error('نام را کامل وارد کنید');
    if (!/^09\d{9}$/.test(phone)) throw Error('شماره موبایل معتبر نیست (نمونه: 09123456789)');
    $('service').innerHTML = '<option value="">انتخاب کنید...</option>' +
  list.map(p => `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('');
    if (!title || title.length < 2) throw Error('عنوان درخواست را وارد کنید');

    $('submitOrder').disabled = true;
    $('submitOrder').textContent = 'در حال ارسال...';

    const r = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, phone, service, title, description })
    });
    const data = await r.json();
    if (!r.ok) throw Error(data.error || 'خطا در ثبت');

    const code = data.code;

    const files = $('files').files;
    if (files.length > 0) {
      const fd = new FormData();
      for (let i = 0; i < files.length; i++) fd.append('files', files[i]);
      const upR = await fetch(`/api/orders/${code}/files`, { method: 'POST', body: fd });
      if (!upR.ok) {
        const upData = await upR.json();
        throw Error('خطا در آپلود فایل: ' + (upData.error || 'نامشخص'));
      }
    }

    $('orderMsg').innerHTML = `✅ سفارش با موفقیت ثبت شد.<br>
      کد پیگیری شما: <span class="code-badge">${code}</span><br>
      <small class="muted">این کد را یادداشت کنید. برای پیگیری به تب «پیگیری سفارش» برو.</small>`;
    $('orderMsg').className = 'notice success';
    $('orderMsg').classList.remove('hidden');

    $('name').value = ''; $('phone').value = '';
    $('title').value = ''; $('description').value = ''; $('files').value = '';
  } catch (e) {
    msg('orderMsg', e.message, 'error');
  } finally {
    $('submitOrder').disabled = false;
    $('submitOrder').textContent = 'ثبت درخواست';
  }
};

/* پیگیری سفارش */
let trackCode = null;
let chatTimer = null;

$('trackBtn').onclick = async () => {
  try {
    $('trackMsg').classList.add('hidden');
    $('trackResult').innerHTML = '';
    const phone = $('trackPhone').value.trim();
    const code = $('trackCode').value.trim().toUpperCase();
    if (!phone || !code) throw Error('شماره موبایل و کد پیگیری را وارد کنید');
    if (!/^09\d{9}$/.test(phone)) throw Error('شماره موبایل معتبر نیست');

    const r = await fetch(`/api/orders/${code}?phone=${encodeURIComponent(phone)}`);
    const data = await r.json();
    if (!r.ok) throw Error(data.error || 'سفارش یافت نشد');

    trackCode = code;
    renderTrack(data);
    msg('trackMsg', 'سفارش پیدا شد', 'success');
    startChatPolling();
  } catch (e) {
    msg('trackMsg', e.message, 'error');
    $('trackResult').innerHTML = '';
    trackCode = null;
    stopChatPolling();
  }
};

function renderTrack(order) {
  const statusClass = order.status === 'تکمیل‌شده' ? 'done'
    : (order.status === 'در حال انجام' ? 'progress' : '');
  const filesHtml = (order.files || []).map(f =>
    `<div class="file">📎 <a href="${esc(f.path)}" target="_blank">${esc(f.name)}</a></div>`
  ).join('');

  $('trackResult').innerHTML = `
    <article class="item" style="margin-top:14px">
      <div class="row between">
        <h3>${esc(order.title)}</h3>
        <span class="pill status ${statusClass}">${esc(order.status)}</span>
      </div>
      <div class="muted">${esc(order.service)} • ${dateText(order.createdAt)}</div>
      <p>${esc(order.description || 'بدون توضیحات')}</p>
      ${filesHtml}
      <div class="row between">
        <span>مبلغ: <b>${fa(order.amount)} تومان</b></span>
        <span class="file">کد: ${esc(order.code)}</span>
      </div>
    </article>
    <div class="card" style="margin-top:14px">
      <h3>گفتگو با مدیریت</h3>
      <div id="chatList"><p class="muted">در حال بارگذاری...</p></div>
      <label>پیام شما</label>
      <textarea id="chatText" placeholder="پیام خود را بنویسید..."></textarea>
      <div class="actions"><button onclick="sendChat()">ارسال پیام</button></div>
    </div>
  `;
}

async function loadChat() {
  if (!trackCode) return;
  try {
    const r = await fetch(`/api/orders/${trackCode}/messages`);
    const list = await r.json();
    const el = $('chatList');
    if (!el) return;
    el.innerHTML = list.map(m => `
      <div class="item">
        <b>${esc(m.senderName)} ${m.fromAdmin ? '(مدیریت)' : ''}</b>
        <p style="margin:5px 0">${esc(m.text)}</p>
        <small class="muted">${dateText(m.createdAt)}</small>
      </div>
    `).join('') || '<p class="muted">هنوز پیامی ثبت نشده است.</p>';
  } catch (e) { console.error(e); }
}

window.sendChat = async () => {
  const text = $('chatText').value.trim();
  if (!text || !trackCode) return;
  try {
    const r = await fetch(`/api/orders/${trackCode}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    if (!r.ok) throw Error((await r.json()).error);
    $('chatText').value = '';
    loadChat();
  } catch (e) { alert(e.message); }
};

function startChatPolling() {
  stopChatPolling();
  loadChat();
  chatTimer = setInterval(loadChat, 3000);
}
function stopChatPolling() {
  if (chatTimer) { clearInterval(chatTimer); chatTimer = null; }
}r) { clearInterval(chatTimer); chatTimer = null; }
}
