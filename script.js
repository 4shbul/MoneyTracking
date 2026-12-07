'use strict';
/* ====== Util & Konstanta ====== */
const KEY = 'mfpd.v2';
const LEGACY_KEY = 'mfpd.v1';
const FOCUS_KEY = 'mfpd.focus.v1';
const $ = s => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);
const rp = n => (n < 0 ? '-' : '') + 'Rp' + Math.round(Math.abs(n)).toLocaleString('id-ID');
const mrp = n => `<span class="money tnum">${rp(n)}</span>`;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const addD = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const diffD = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5);
const rng = (a, b) => { const r = []; for (let d = a; d <= b && r.length < 400; d = addD(d, 1)) r.push(d); return r; };
const sum = a => a.reduce((s, x) => s + (Number(x.amount) || 0), 0);
const dm = d => d.slice(8) + '/' + d.slice(5, 7);

const RATES = {
  'Puzzle feed Instagram 3×3': 150000,
  'Feed Instagram 3×1': 50000,
  'Flyer per lembar': 20000,
  'Desain Logo / Branding': 250000,
  'Kustom (Isi Manual)': 0
};
const STATUS = ['Belum mulai', 'Sedang dikerjakan', 'Revisi', 'Selesai, belum dibayar', 'Selesai dan dibayar'];
const CHART_COLORS = ['#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#65a30d'];
const ALT = [
  'Minum segelas air putih dingin perlahan',
  'Jalan kaki 5 menit keluar ruangan',
  'Latihan napas 4-4-6: tarik 4 detik, tahan 4, buang 6',
  'Buka Figma/Inkscape dan selesaikan satu komponen kecil',
  'Kunyah permen karet atau camilan sehat',
  'Kabari teman dan ceritakan dorongannya'
];

/* ====== State, Migrasi v1 -> v2 & Penyimpanan ====== */
const def = () => {
  const wCash = uid(), wBank = uid(), wEwal = uid();
  return {
    dark: false,
    privacy: false,
    workView: 'list',
    profile: { name: 'Studio Desain Kreatif', city: 'Makassar', phone: '', bankInfo: '' },
    wallets: [
      { id: wCash, name: 'Dompet Tunai', type: 'Tunai', initial: 125000 },
      { id: wBank, name: 'Rekening Bank', type: 'Bank', initial: 100000 },
      { id: wEwal, name: 'E-Wallet (DANA/GoPay)', type: 'E-Wallet', initial: 50000 }
    ],
    periodStart: today(),
    periodDays: 14,
    budgets: [
      ['WiFi', 60000],
      ['Bensin', 120000],
      ['Rokok', 34000],
      ['Warkop', 30000],
      ['Makan & Minum', 100000]
    ].map(([name, amount]) => ({ id: uid(), name, amount })),
    tx: [],
    recurring: [
      { id: uid(), name: 'Paket WiFi / Kuota', type: 'out', cat: 'WiFi', amount: 60000, cycleDays: 14, nextDate: addD(today(), 14), walletId: wEwal, active: true }
    ],
    projects: [
      { id: uid(), name: 'Puzzle Feed Instagram 3×3', client: '', type: 'Puzzle feed Instagram 3×3', qty: 1, value: 150000, dp: 0, hours: 4, start: today(), deadline: addD(today(), 5), status: 0, walletId: wBank, tasks: [] }
    ],
    warkop: { planned: 2, cost: 15000, visits: [] },
    smoke: { price: 17000, perPack: 16, base: 8, target: 6, remind: 0, logs: [], delays: [] },
    saving: ['Dana darurat', 'Tabungan pribadi', 'Upgrade Gear Desain'].map(name => ({ id: uid(), name, target: 500000, saved: 0, deadline: '', hist: [] })),
    debts: [],
    focusLogs: [],
    quickPresets: [
      { id: uid(), label: 'Bensin 20rb', type: 'out', name: 'Isi Bensin', cat: 'Bensin', amount: 20000 },
      { id: uid(), label: 'Makan 25rb', type: 'out', name: 'Makan Siang', cat: 'Makan & Minum', amount: 25000 },
      { id: uid(), label: 'Ngopi 15rb', type: 'out', name: 'Ngopi Warkop', cat: 'Warkop', amount: 15000 }
    ]
  };
};

function hydrateState(raw) {
  const base = def();
  const merged = Object.assign(base, raw);
  merged.profile = Object.assign(base.profile, raw.profile || {});
  merged.warkop = Object.assign(base.warkop, raw.warkop || {});
  merged.smoke = Object.assign(base.smoke, raw.smoke || {});
  merged.debts = Array.isArray(raw.debts) ? raw.debts : [];
  merged.focusLogs = Array.isArray(raw.focusLogs) ? raw.focusLogs : [];
  merged.quickPresets = Array.isArray(raw.quickPresets) ? raw.quickPresets : base.quickPresets;
  merged.projects = (merged.projects || []).map(p => ({ tasks: [], ...p }));
  return merged;
}

function load() {
  try {
    const d2 = JSON.parse(localStorage.getItem(KEY));
    if (d2 && Array.isArray(d2.budgets) && Array.isArray(d2.tx)) return hydrateState(d2);
    const d1 = JSON.parse(localStorage.getItem(LEGACY_KEY));
    if (d1 && Array.isArray(d1.budgets) && Array.isArray(d1.tx)) {
      const base = def();
      base.wallets[0].initial = Number(d1.start) || 0;
      base.wallets[1].initial = 0;
      base.wallets[2].initial = 0;
      const defW = base.wallets[0].id;
      base.periodStart = d1.periodStart || today();
      base.budgets = d1.budgets;
      base.tx = d1.tx.map(t => ({ walletId: defW, ...t }));
      base.projects = (d1.projects || []).map(p => ({ dp: 0, hours: 3, walletId: defW, tasks: [], ...p }));
      if (d1.warkop) base.warkop = Object.assign(base.warkop, d1.warkop);
      if (d1.smoke) base.smoke = Object.assign(base.smoke, d1.smoke);
      if (d1.saving) base.saving = d1.saving;
      return base;
    }
  } catch (e) {}
  return def();
}

let S = load();
let page = 'dash';
let undoBuffer = null;

const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('Gagal menyimpan data ke browser'); }
};

function toast(m, undoFn = null) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(m)}</span>` + (undoFn ? `<button type="button" class="toast-undo" id="t-undo">Urungkan</button>` : '');
  if (undoFn) {
    undoBuffer = undoFn;
    $('#t-undo').onclick = () => {
      if (undoBuffer) {
        const fn = undoBuffer;
        undoBuffer = null;
        fn();
        t.classList.remove('on');
      }
    };
  }
  t.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.classList.remove('on'); undoBuffer = null; }, undoFn ? 5500 : 3500);
}

/* ====== Efek Konfeti & Animasi Angka ====== */
function burstConfetti() {
  if (typeof document.createElement !== 'function' || !document.body.appendChild) return;
  const cols = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
  const cx = (typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 800) / 2;
  const cy = (typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 600) * 0.38;
  for (let i = 0; i < 28; i++) {
    const dot = document.createElement('i');
    dot.className = 'confetti-dot';
    const ang = (Math.PI * 2 * i) / 28 + (Math.random() - 0.5) * 0.3;
    const dist = 70 + Math.random() * 140;
    dot.style.left = cx + 'px';
    dot.style.top = cy + 'px';
    dot.style.background = cols[i % cols.length];
    dot.style.setProperty('--tx', Math.cos(ang) * dist + 'px');
    dot.style.setProperty('--ty', (Math.sin(ang) * dist - 40) + 'px');
    dot.style.setProperty('--rot', (Math.random() * 520 - 260) + 'deg');
    document.body.appendChild(dot);
    setTimeout(() => dot.remove(), 1200);
  }
}

function animateCounters() {
  if (typeof requestAnimationFrame !== 'function' || S.privacy) return;
  document.querySelectorAll('[data-count]').forEach(el => {
    const target = Number(el.dataset.count);
    const isRp = el.dataset.fmt === 'rp';
    if (!Number.isFinite(target)) return;
    const dur = 420;
    const t0 = performance.now();
    const step = now => {
      const p = Math.min(1, (now - t0) / dur);
      const ease = 1 - Math.pow(1 - p, 3);
      const val = target * ease;
      el.textContent = isRp ? rp(val) : Math.round(val);
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = isRp ? rp(target) : target;
    };
    requestAnimationFrame(step);
  });
}

/* ====== Perhitungan Keuangan & Multi-Dompet ====== */
const walletName = id => S.wallets.find(w => w.id === id)?.name || S.wallets[0]?.name || 'Utama';
const defaultWalletId = () => S.wallets[0]?.id || '';

function walletBal(w) {
  const ins = sum(S.tx.filter(t => (t.type === 'in' && (t.walletId || defaultWalletId()) === w.id) || (t.type === 'transfer' && t.toWalletId === w.id)));
  const outs = sum(S.tx.filter(t => (t.type === 'out' && (t.walletId || defaultWalletId()) === w.id) || (t.type === 'transfer' && t.walletId === w.id)));
  return (Number(w.initial) || 0) + ins - outs;
}

const totalStart = () => S.wallets.reduce((s, w) => s + (Number(w.initial) || 0), 0);
const inc = () => sum(S.tx.filter(t => t.type === 'in'));
const exp = () => sum(S.tx.filter(t => t.type === 'out'));
const bal = () => S.wallets.reduce((s, w) => s + walletBal(w), 0);
const totalSaved = () => S.saving.reduce((s, x) => s + (Number(x.saved) || 0), 0);
const netWorth = () => bal() + totalSaved();

const pDays = () => Number(S.periodDays) || 14;
const inPeriod = t => t.date >= S.periodStart && t.date < addD(S.periodStart, pDays());
const spent = n => sum(S.tx.filter(t => t.type === 'out' && t.cat === n && inPeriod(t)));
const sorted = () => [...S.tx].sort((a, b) => b.date.localeCompare(a.date));
const cats = () => [...new Set([...S.budgets.map(b => b.name), 'Freelance', 'Tabungan', 'Hutang/Piutang', 'Lainnya'])];

const bar = (p, cls = '') => `<div class=bar><i class="${cls || (p > 100 ? 'r' : p >= 80 ? 'o' : 'g')}" style="width:${Math.min(100, Math.max(0, p))}%"></i></div>`;
const card = (l, v, c = '', x = '') => `<div class=card><small>${l}</small><b class="${c}">${v}</b>${x}</div>`;

/* ====== Analisis Kesehatan Finansial, Insights & Forecast ====== */
function getHealthMetrics() {
  const t = today();
  const d14 = addD(t, -13);
  const exp14 = sum(S.tx.filter(x => x.type === 'out' && x.date >= d14 && x.date <= t));
  const dailyBurn = exp14 / 14;
  const currentBal = bal();
  const runway = dailyBurn > 0 ? Math.floor(currentBal / dailyBurn) : (currentBal > 0 ? 999 : 0);

  const totIn = inc();
  const totOut = exp();
  const savingsRate = totIn > 0 ? Math.max(0, Math.round(((totIn - totOut) / totIn) * 100)) : 0;

  const totBud = sum(S.budgets);
  const spBud = S.budgets.reduce((s, b) => s + spent(b.name), 0);
  const budRatio = totBud > 0 ? spBud / totBud : 0;

  let score = 50;
  if (currentBal > 0) score += 15;
  if (runway >= 30) score += 15; else if (runway >= 14) score += 8;
  if (budRatio <= 0.85) score += 10; else if (budRatio > 1) score -= 15;
  if (totalSaved() > 0) score += 10;
  score = Math.max(0, Math.min(100, score));

  return { dailyBurn, runway, savingsRate, score, budRatio };
}

function getCashflowForecast(daysAhead = 14) {
  const t = today();
  const h = getHealthMetrics();
  const burn = h.dailyBurn;
  let cur = bal();
  const dates = [];
  const vals = [];

  for (let i = 0; i <= daysAhead; i++) {
    const d = addD(t, i);
    if (i > 0) {
      cur -= burn;
      S.recurring.filter(r => r.active).forEach(r => {
        const cyc = Number(r.cycleDays) || 14;
        if (r.nextDate === d || (r.nextDate < d && diffD(r.nextDate, d) % cyc === 0)) {
          cur += r.type === 'in' ? Number(r.amount) : -Number(r.amount);
        }
      });
    }
    dates.push(d);
    vals.push(Math.round(cur));
  }
  return { dates, vals };
}

function getSmartInsights() {
  const list = [];
  const t = today();
  const totBud = sum(S.budgets);
  const spBud = S.budgets.reduce((s, b) => s + spent(b.name), 0);
  const elapsedDays = Math.max(1, Math.min(pDays(), diffD(S.periodStart, t) + 1));
  const timePct = (elapsedDays / pDays()) * 100;
  const budPct = totBud ? (spBud / totBud) * 100 : 0;

  if (totBud > 0 && budPct > timePct + 15) {
    list.push({ type: 'warn', icon: '⚡', text: `Laju belanja (${budPct.toFixed(0)}%) lebih cepat dari perjalanan siklus (${timePct.toFixed(0)}% waktu berlalu).` });
  } else if (totBud > 0 && spBud > 0) {
    list.push({ type: 'good', icon: '✅', text: `Belanja siklus terjaga (${budPct.toFixed(0)}% terpakai pada hari ke-${elapsedDays} dari ${pDays()}).` });
  }

  const overduePr = S.projects.filter(p => p.status < 4 && p.deadline && p.deadline < t);
  if (overduePr.length) {
    list.push({ type: 'warn', icon: '🎨', text: `${overduePr.length} proyek freelance melewati deadline. Segera tindak lanjuti atau selesaikan.` });
  }

  const openPiutang = S.debts.filter(d => d.kind === 'piutang' && d.paid < d.amount);
  if (openPiutang.length) {
    const totP = openPiutang.reduce((s, d) => s + (d.amount - d.paid), 0);
    list.push({ type: 'info', icon: '🤝', text: `Ada ${openPiutang.length} piutang aktif senilai ${mrp(totP)} yang belum ditagih lunas.` });
  }

  const todaySmk = dayCnt(t);
  if (S.smoke.logs.length > 0 && todaySmk <= S.smoke.target) {
    list.push({ type: 'good', icon: '🫁', text: `Konsumsi rokok hari ini (${todaySmk}/${S.smoke.target} batang) masih dalam batas target harian.` });
  }

  if (!list.length) {
    list.push({ type: 'info', icon: '💡', text: 'Gunakan bilah Catat Cepat di atas untuk input transaksi dalam 1 detik (contoh: "Bensin 25rb").' });
  }
  return list;
}

/* ====== Smart Natural-Text Quick Parser ====== */
function guessCategory(text, type) {
  const s = text.toLowerCase();
  if (type === 'in') {
    if (/(desain|logo|feed|flyer|klien|project|proyek|freelance|dp|lunas)/.test(s)) return 'Freelance';
    return 'Freelance';
  }
  const rules = [
    [/(bensin|bbm|pertalite|pertamax|solar|parkir|ojek|grab|gojek)/, 'Bensin'],
    [/(kopi|ngopi|warkop|cafe|kafe|es teh|nongkrong)/, 'Warkop'],
    [/(rokok|batang|surya|sampoerna|filter|kretek|marlboro|vape)/, 'Rokok'],
    [/(wifi|kuota|internet|paket data|pulsa|listrik|pln)/, 'WiFi'],
    [/(makan|nasi|minum|bakso|mie|ayam|geprek|sarapan|jajan|air)/, 'Makan & Minum'],
    [/(tabung|nabung|simpan|darurat)/, 'Tabungan']
  ];
  for (const [rx, target] of rules) {
    if (rx.test(s)) {
      const found = S.budgets.find(b => b.name.toLowerCase() === target.toLowerCase());
      return found ? found.name : target;
    }
  }
  const direct = S.budgets.find(b => s.includes(b.name.toLowerCase()));
  return direct ? direct.name : (S.budgets[0]?.name || 'Lainnya');
}

function quickParseAdd(raw) {
  const text = (raw || '').trim();
  if (!text) return toast('Ketik transaksi, misal: "Bensin 25rb"');
  const isInc = text.startsWith('+');
  const clean = text.replace(/^[+-]\s*/, '');
  const m = clean.match(/(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k|m)?\b/i);
  if (!m) return toast('Nominal tidak terdeteksi. Contoh: "Kopi 15rb" atau "+250rb Logo"');

  let num = parseFloat(m[1].replace(',', '.'));
  const unit = (m[2] || '').toLowerCase();
  if (unit === 'rb' || unit === 'ribu' || unit === 'k') num *= 1000;
  else if (unit === 'jt' || unit === 'juta' || unit === 'm') num *= 1000000;
  num = Math.round(num);
  if (!(num > 0)) return toast('Nominal harus lebih dari 0');

  const name = clean.replace(m[0], '').replace(/\s{2,}/g, ' ').trim() || (isInc ? 'Pemasukan Cepat' : 'Pengeluaran Cepat');
  const type = isInc ? 'in' : 'out';
  const cat = guessCategory(name, type);

  S.tx.push({ id: uid(), type, name, cat, walletId: defaultWalletId(), amount: num, date: today(), note: 'Input cepat' });
  save();
  render();
  toast(`${type === 'in' ? '+' : '-'}${rp(num)} (${cat}) dicatat`);
}

function runQuickPreset(id) {
  const pr = S.quickPresets.find(x => x.id === id);
  if (!pr) return;
  S.tx.push({ id: uid(), type: pr.type, name: pr.name, cat: pr.cat, walletId: defaultWalletId(), amount: pr.amount, date: today(), note: 'Preset cepat' });
  save();
  render();
  toast(`${pr.name} (${rp(pr.amount)}) dicatat`);
}

/* ====== Timer Fokus / Pomodoro Persisten ====== */
const F = { running: false, endAt: 0, totalMin: 25, label: 'Deep Work', projectId: '', iv: null };

function loadFocus() {
  try {
    const d = JSON.parse(localStorage.getItem(FOCUS_KEY));
    if (d && d.running && d.endAt > Date.now()) {
      Object.assign(F, d);
      startFocusInterval();
    } else if (d && d.running && d.endAt <= Date.now()) {
      completeFocusSession(d);
    }
  } catch (e) {}
}

function saveFocus() {
  try {
    localStorage.setItem(FOCUS_KEY, JSON.stringify({ running: F.running, endAt: F.endAt, totalMin: F.totalMin, label: F.label, projectId: F.projectId }));
  } catch (e) {}
}

function completeFocusSession(src = F) {
  F.running = false;
  clearInterval(F.iv);
  F.iv = null;
  localStorage.removeItem(FOCUS_KEY);
  const mins = Number(src.totalMin) || 25;
  S.focusLogs.push({ id: uid(), date: today(), min: mins, projectId: src.projectId || '', label: src.label || 'Sesi Fokus' });
  if (src.projectId) {
    const pr = S.projects.find(p => p.id === src.projectId);
    if (pr) pr.hours = Number(((Number(pr.hours) || 0) + mins / 60).toFixed(2));
  }
  save();
  toast(`Sesi fokus ${mins} menit selesai & tercatat!`);
  burstConfetti();
  render();
}

function startFocusInterval() {
  clearInterval(F.iv);
  F.iv = setInterval(() => {
    const left = Math.max(0, Math.ceil((F.endAt - Date.now()) / 1000));
    const txt = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    document.querySelectorAll('.focus-clk').forEach(el => { el.textContent = txt; });
    if (left <= 0) completeFocusSession();
  }, 500);
}

function startFocus(mins = 25, projectId = '', label = 'Sesi Fokus') {
  F.running = true;
  F.totalMin = mins;
  F.projectId = projectId;
  F.label = label;
  F.endAt = Date.now() + mins * 60 * 1000;
  saveFocus();
  startFocusInterval();
  render();
  toast(`Timer fokus ${mins} menit dimulai`);
}

function stopFocus(logPartial = false) {
  if (!F.running) return;
  const elapsedMin = Math.max(1, Math.round((F.totalMin * 60000 - Math.max(0, F.endAt - Date.now())) / 60000));
  F.running = false;
  clearInterval(F.iv);
  F.iv = null;
  localStorage.removeItem(FOCUS_KEY);
  if (logPartial && elapsedMin >= 1) {
    S.focusLogs.push({ id: uid(), date: today(), min: elapsedMin, projectId: F.projectId, label: F.label });
    if (F.projectId) {
      const pr = S.projects.find(p => p.id === F.projectId);
      if (pr) pr.hours = Number(((Number(pr.hours) || 0) + elapsedMin / 60).toFixed(2));
    }
    save();
    toast(`${elapsedMin} menit fokus disimpan`);
  } else {
    toast('Timer fokus dihentikan');
  }
  render();
}

function openFocusModal(preProjectId = '') {
  const prOpts = [{ v: '', l: 'Tanpa proyek (Umum)' }, ...S.projects.filter(p => p.status < 4).map(p => ({ v: p.id, l: p.name }))];
  form('Mulai Timer Fokus (Pomodoro)', [
    { k: 'mins', l: 'Durasi (menit)', t: 'select', o: ['15', '25', '45', '60', '90'] },
    { k: 'projectId', l: 'Tautkan ke Proyek Freelance', t: 'select', o: prOpts },
    { k: 'label', l: 'Target pekerjaan sesi ini', req: 1, ph: 'Contoh: Selesaikan revisi slide 1-4' }
  ], { mins: '25', projectId: preProjectId, label: preProjectId ? (S.projects.find(p => p.id === preProjectId)?.name || 'Fokus Proyek') : 'Deep Work Desain' }, o => {
    startFocus(+o.mins, o.projectId, o.label);
  });
}

/* ====== Form Dialog Generik & Validasi ====== */
function form(title, fs, v, ok, wide = false) {
  const d = $('#dlg');
  d.className = wide ? 'wide' : '';
  d.innerHTML = `<form id=f><h3>${title}</h3>${fs.map(f => {
    if (f.t === 'select') {
      const opts = f.o.map(o => {
        const val = typeof o === 'object' ? o.v : o;
        const lbl = typeof o === 'object' ? o.l : o;
        return `<option value="${esc(val)}"${v[f.k] == val ? ' selected' : ''}>${esc(lbl)}</option>`;
      }).join('');
      return `<label>${f.l}<select name="${f.k}">${opts}</select></label>`;
    }
    return `<label>${f.l}<input name="${f.k}" type="${f.t || 'text'}" value="${esc(v[f.k] ?? '')}"${f.t === 'number' ? ' step=any' : ''}${f.ph ? ` placeholder="${esc(f.ph)}"` : ''}></label>`;
  }).join('')}<p class=err id=err></p><div class=row><button type=button class="ghost no-print" onclick="dlg.close()">Batal</button><button class="pri no-print">Simpan</button></div></form>`;

  $('#f').onsubmit = e => {
    e.preventDefault();
    const fd = new FormData(e.target), o = {};
    for (const f of fs) {
      let x = (fd.get(f.k) || '').trim();
      if (f.t === 'number') {
        x = parseFloat(x);
        const mn = f.min ?? 0;
        if (isNaN(x) || x < mn) return $('#err').textContent = `${f.l} harus berupa angka ≥ ${mn}`;
      } else if (f.req && !x) {
        return $('#err').textContent = `${f.l} wajib diisi`;
      }
      o[f.k] = x;
    }
    const res = ok(o);
    if (res === false) return;
    save();
    d.close();
    render();
  };
  d.showModal();
}

/* ====== Grafik SVG Interaktif 2.0 (Bar, Area Line, Donut, Gauge) ====== */
function chart(d, ss, line, isCurrency = false) {
  const W = 680, H = 195, m = 26, n = Math.max(1, d.length);
  const mx = Math.max(1, line || 0, ...ss.flatMap(s => s.v));
  const gw = (W - 22) / n;
  const bw = Math.max(3, (gw * 0.74) / ss.length);
  const sy = v => H - m - (v / mx) * (H - m - 14);
  const fmt = val => isCurrency ? rp(val) : val;

  let o = `<div class=chart-wrap><div class=ch-tip></div><svg viewBox="0 0 ${W} ${H}" class=ch role=img>`;
  [0.25, 0.5, 0.75, 1].forEach(f => {
    const y = sy(mx * f);
    o += `<line x1=10 x2=${W - 6} y1="${y}" y2="${y}" stroke="currentColor" stroke-opacity="0.08" stroke-dasharray="3 3"/>`;
  });
  d.forEach((x, i) => {
    ss.forEach((s, j) => {
      const val = s.v[i] || 0;
      const h = Math.max(0, H - m - sy(val));
      const label = `${dm(x)}${s.label ? ' (' + s.label + ')' : ''}: ${fmt(val)}`;
      o += `<rect style="--i:${i}" x="${12 + i * gw + j * bw}" y="${sy(val)}" width="${bw}" height="${h}" fill="${s.c}" rx=3 data-tip="${esc(label)}"></rect>`;
    });
    if (i % Math.ceil(n / 8) === 0) {
      o += `<text x="${12 + i * gw}" y="${H - 7}" font-size=10 fill="#64748b">${dm(x)}</text>`;
    }
  });
  if (line) {
    o += `<line x1=10 x2=${W - 6} y1="${sy(line)}" y2="${sy(line)}" stroke="#f59e0b" stroke-width=1.8 stroke-dasharray="5 4"/>`;
  }
  return o + '</svg></div>';
}

function areaChart(dates, vals, color = '#2563eb') {
  const W = 680, H = 175, padL = 14, padR = 14, padT = 14, padB = 26;
  const minV = Math.min(0, ...vals);
  const maxV = Math.max(1, ...vals);
  const span = Math.max(1, maxV - minV);
  const sx = i => padL + (i / Math.max(1, dates.length - 1)) * (W - padL - padR);
  const sy = v => H - padB - ((v - minV) / span) * (H - padT - padB);

  const pts = vals.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
  const areaPts = `${sx(0).toFixed(1)},${H - padB} ${pts} ${sx(vals.length - 1).toFixed(1)},${H - padB}`;
  const zeroY = sy(0);
  const gid = 'grad-' + uid();

  let o = `<div class=chart-wrap><div class=ch-tip></div><svg viewBox="0 0 ${W} ${H}" class=ch role=img>
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity="0.32"/><stop offset="100%" stop-color="${color}" stop-opacity="0.02"/></linearGradient></defs>`;
  if (minV < 0 && maxV > 0) {
    o += `<line x1=${padL} x2=${W - padR} y1="${zeroY}" y2="${zeroY}" stroke="#ef4444" stroke-dasharray="4 4" stroke-opacity="0.6"/>`;
  }
  o += `<polygon class="area-poly" points="${areaPts}" fill="url(#${gid})"/>`;
  o += `<polyline class="area-line" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" points="${pts}"/>`;
  vals.forEach((v, i) => {
    const cx = sx(i).toFixed(1), cy = sy(v).toFixed(1);
    o += `<circle class=pt style="--i:${i}" cx="${cx}" cy="${cy}" r="4" fill="${v < 0 ? '#dc2626' : color}" stroke="#fff" stroke-width="1.5" data-tip="${esc(dm(dates[i]) + ': ' + rp(v))}"></circle>`;
    if (i % Math.ceil(dates.length / 7) === 0 || i === dates.length - 1) {
      o += `<text x="${cx}" y="${H - 7}" font-size="10" text-anchor="middle" fill="#64748b">${dm(dates[i])}</text>`;
    }
  });
  return o + '</svg></div>';
}

function donutChart(entries, total) {
  if (!entries.length || total <= 0) return '<p class=mut>Belum ada data untuk ditampilkan.</p>';
  const R = 54, C = 2 * Math.PI * R;
  let offset = 0;
  const circles = entries.slice(0, 7).map(([name, val], i) => {
    const pct = val / total;
    const dash = pct * C;
    const col = CHART_COLORS[i % CHART_COLORS.length];
    const el = `<circle style="--i:${i}" cx="70" cy="70" r="${R}" fill="none" stroke="${col}" stroke-width="18" stroke-dasharray="${dash} ${C}" stroke-dashoffset="${-offset}" transform="rotate(-90 70 70)" data-tip="${esc(name + ': ' + rp(val) + ' (' + (pct * 100).toFixed(1) + '%)')}"></circle>`;
    offset += dash;
    return { el, name, val, pct, col };
  });

  return `<div class=donut-wrap>
    <div class=chart-wrap>
      <div class=ch-tip></div>
      <svg viewBox="0 0 140 140" class="donut-svg">${circles.map(c => c.el).join('')}</svg>
    </div>
    <div class=legend-list>
      ${circles.map(c => `<div class=legend-row>
        <span style="display:flex;align-items:center;gap:8px"><i class=legend-dot style="background:${c.col}"></i><b>${esc(c.name)}</b></span>
        <span>${mrp(c.val)} <small style="display:inline">(${(c.pct * 100).toFixed(0)}%)</small></span>
      </div>`).join('')}
    </div>
  </div>`;
}

function healthGauge(score, color) {
  const R = 31, C = 2 * Math.PI * R;
  const dash = (score / 100) * C;
  return `<div class=gauge-box>
    <svg viewBox="0 0 76 76">
      <circle cx="38" cy="38" r="${R}" fill="none" stroke="var(--border)" stroke-width="7"/>
      <circle class="gauge-arc" cx="38" cy="38" r="${R}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${dash} ${C}"/>
    </svg>
    <div class=gauge-val style="color:${color}" data-count="${score}">${score}</div>
  </div>`;
}

function bindCharts() {
  document.querySelectorAll('.chart-wrap').forEach(wrap => {
    const tip = wrap.querySelector('.ch-tip');
    if (!tip) return;
    wrap.querySelectorAll('[data-tip]').forEach(r => {
      r.onmouseenter = () => { tip.textContent = r.dataset.tip; tip.style.opacity = '1'; };
      r.onmousemove = e => {
        const rect = wrap.getBoundingClientRect();
        const x = Math.min(rect.width - tip.offsetWidth - 8, Math.max(0, e.clientX - rect.left + 12));
        const y = Math.max(0, e.clientY - rect.top - 34);
        tip.style.left = x + 'px';
        tip.style.top = y + 'px';
      };
      r.onmouseleave = () => { tip.style.opacity = '0'; };
    });
  });
}

/* ====== Modul Transaksi & Transfer Antar-Dompet ====== */
const walletOpts = () => S.wallets.map(w => ({ v: w.id, l: `${w.name} (${rp(walletBal(w))})` }));

function txRow(t, act) {
  if (t.type === 'transfer') {
    return `<div class=row2>
      <div><b>⇄ ${esc(walletName(t.walletId))} → ${esc(walletName(t.toWalletId))}</b>
      <small>${t.date} · Antar-Dompet${t.note ? ' · ' + esc(t.note) : ''}</small></div>
      <b class=b>${mrp(t.amount)}</b>
      ${act ? `<span><button class="ghost sm" onclick="delTx('${t.id}')">Hapus</button></span>` : ''}
    </div>`;
  }
  const wBadge = S.wallets.length > 1 ? ` · ${esc(walletName(t.walletId))}` : '';
  return `<div class=row2>
    <div><b>${esc(t.name)}</b>
    <small>${t.date} · <span class="badge xs">${esc(t.cat)}</span>${wBadge}${t.note ? ' · ' + esc(t.note) : ''}</small></div>
    <b class="${t.type === 'in' ? 'g' : 'r'}">${t.type === 'in' ? '+' : '-'}${mrp(t.amount)}</b>
    ${act && !t.src ? `<span style="display:flex;gap:4px">
      <button class="ghost sm" onclick="dupTx('${t.id}')" title="Duplikat ke hari ini">📋</button>
      <button class="ghost sm" onclick="editTx('${t.id}')">Ubah</button>
      <button class="ghost sm" onclick="delTx('${t.id}')">Hapus</button>
    </span>` : ''}
  </div>`;
}

const txF = () => [
  { k: 'name', l: 'Nama transaksi', req: 1, ph: 'Contoh: Beli bensin / Bayar klien' },
  { k: 'cat', l: 'Kategori', t: 'select', o: cats() },
  { k: 'walletId', l: 'Dompet / Akun', t: 'select', o: walletOpts() },
  { k: 'amount', l: 'Nominal (Rp)', t: 'number', min: 1 },
  { k: 'date', l: 'Tanggal', t: 'date', req: 1 },
  { k: 'note', l: 'Keterangan (opsional)' }
];

const addTx = type => form(
  type === 'in' ? 'Tambah Pemasukan' : 'Tambah Pengeluaran',
  txF(),
  { date: today(), cat: type === 'in' ? 'Freelance' : S.budgets[0]?.name, walletId: defaultWalletId() },
  o => { S.tx.push({ id: uid(), type, ...o }); toast('Transaksi berhasil dicatat'); }
);

const transferTx = () => {
  if (S.wallets.length < 2) return toast('Tambahkan minimal 2 dompet terlebih dahulu');
  form('Transfer Antar-Dompet', [
    { k: 'walletId', l: 'Dari Dompet', t: 'select', o: walletOpts() },
    { k: 'toWalletId', l: 'Ke Dompet', t: 'select', o: walletOpts() },
    { k: 'amount', l: 'Nominal Transfer (Rp)', t: 'number', min: 1 },
    { k: 'date', l: 'Tanggal', t: 'date', req: 1 },
    { k: 'note', l: 'Catatan (opsional)' }
  ], { walletId: S.wallets[0].id, toWalletId: S.wallets[1].id, date: today() }, o => {
    if (o.walletId === o.toWalletId) {
      $('#err').textContent = 'Dompet asal dan tujuan tidak boleh sama';
      return false;
    }
    S.tx.push({ id: uid(), type: 'transfer', name: 'Transfer Saldo', cat: 'Transfer', ...o });
    toast('Transfer saldo berhasil');
  });
};

const editTx = id => {
  const t = S.tx.find(x => x.id === id);
  form('Ubah Transaksi', txF(), { walletId: defaultWalletId(), ...t }, o => Object.assign(t, o));
};

const dupTx = id => {
  const t = S.tx.find(x => x.id === id);
  if (!t) return;
  S.tx.push({ ...t, id: uid(), date: today(), note: (t.note ? t.note + ' ' : '') + '(Duplikat)' });
  save();
  render();
  toast('Transaksi diduplikat ke hari ini');
};

const delTx = id => {
  const idx = S.tx.findIndex(x => x.id === id);
  if (idx < 0) return;
  const removed = S.tx[idx];
  S.tx.splice(idx, 1);
  save();
  render();
  toast(`"${removed.name}" dihapus`, () => {
    S.tx.splice(Math.min(idx, S.tx.length), 0, removed);
    save();
    render();
    toast('Transaksi dipulihkan');
  });
};

function txList() {
  const q = ($('#fq')?.value || '').toLowerCase();
  const tp = $('#ft')?.value || '';
  const c = $('#fc')?.value || '';
  const w = $('#fw')?.value || '';
  const a = $('#fa')?.value || '';
  const b = $('#fb')?.value || '';
  const l = sorted().filter(t =>
    (!q || (t.name + ' ' + (t.note || '') + ' ' + t.cat).toLowerCase().includes(q)) &&
    (!tp || t.type === tp) &&
    (!c || t.cat === c) &&
    (!w || (t.walletId || defaultWalletId()) === w || t.toWalletId === w) &&
    (!a || t.date >= a) &&
    (!b || t.date <= b)
  );
  const fIn = sum(l.filter(x => x.type === 'in'));
  const fOut = sum(l.filter(x => x.type === 'out'));
  const sumEl = $('#tx-sum');
  if (sumEl) {
    sumEl.innerHTML = `<span class=badge>${l.length} transaksi</span> <span class="badge g">+${mrp(fIn)}</span> <span class="badge r">-${mrp(fOut)}</span>`;
  }
  $('#txl').innerHTML = l.length
    ? l.map(t => txRow(t, 1)).join('')
    : '<p class=mut>Tidak ada transaksi yang cocok dengan filter.</p>';
}

/* ====== Transaksi Berulang (Recurring) ====== */
const addRec = () => form('Jadwal Transaksi Berulang', [
  { k: 'name', l: 'Nama tagihan / pemasukan rutin', req: 1, ph: 'Contoh: Langganan WiFi' },
  { k: 'type', l: 'Jenis', t: 'select', o: [{ v: 'out', l: 'Pengeluaran' }, { v: 'in', l: 'Pemasukan' }] },
  { k: 'cat', l: 'Kategori', t: 'select', o: cats() },
  { k: 'walletId', l: 'Dompet', t: 'select', o: walletOpts() },
  { k: 'amount', l: 'Nominal (Rp)', t: 'number', min: 1 },
  { k: 'cycleDays', l: 'Siklus pengulangan (hari)', t: 'number', min: 1 },
  { k: 'nextDate', l: 'Tanggal eksekusi berikutnya', t: 'date', req: 1 }
], { type: 'out', cat: S.budgets[0]?.name, walletId: defaultWalletId(), cycleDays: 14, nextDate: today() }, o => {
  S.recurring.push({ id: uid(), active: true, ...o });
  toast('Jadwal rutin ditambahkan');
});

function toggleRec(id) {
  const r = S.recurring.find(x => x.id === id);
  if (!r) return;
  r.active = !r.active;
  save();
  render();
  toast(r.active ? 'Jadwal rutin diaktifkan' : 'Jadwal rutin dijeda');
}

function runRec(id) {
  const r = S.recurring.find(x => x.id === id);
  if (!r) return;
  S.tx.push({ id: uid(), type: r.type, name: r.name, cat: r.cat, walletId: r.walletId, amount: r.amount, date: today(), note: 'Otomatis dari jadwal rutin' });
  r.nextDate = addD(r.nextDate <= today() ? today() : r.nextDate, Number(r.cycleDays) || 14);
  save();
  render();
  toast(`"${r.name}" dicatat & jadwal berikutnya diperbarui`);
}

const delRec = id => {
  if (confirm('Hapus jadwal rutin ini?')) {
    S.recurring = S.recurring.filter(x => x.id !== id);
    save();
    render();
  }
};

/* ====== Modul Dompet & Anggaran ====== */
const addWallet = () => form('Tambah Dompet / Akun', [
  { k: 'name', l: 'Nama dompet / bank', req: 1, ph: 'Contoh: BCA / SeaBank / Kas' },
  { k: 'type', l: 'Tipe akun', t: 'select', o: ['Tunai', 'Bank', 'E-Wallet', 'Lainnya'] },
  { k: 'initial', l: 'Saldo awal (Rp)', t: 'number', min: 0 }
], { type: 'Bank', initial: 0 }, o => { S.wallets.push({ id: uid(), ...o }); toast('Dompet ditambahkan'); });

const editWallet = id => {
  const w = S.wallets.find(x => x.id === id);
  form('Ubah Dompet: ' + esc(w.name), [
    { k: 'name', l: 'Nama dompet', req: 1 },
    { k: 'type', l: 'Tipe akun', t: 'select', o: ['Tunai', 'Bank', 'E-Wallet', 'Lainnya'] },
    { k: 'initial', l: 'Saldo awal (Rp)', t: 'number', min: 0 }
  ], w, o => Object.assign(w, o));
};

const delWallet = id => {
  if (S.wallets.length <= 1) return toast('Minimal harus ada 1 dompet aktif');
  if (confirm('Hapus dompet ini?')) {
    S.wallets = S.wallets.filter(w => w.id !== id);
    save();
    render();
  }
};

const addBud = () => form('Kategori Anggaran Baru', [
  { k: 'name', l: 'Nama kategori', req: 1 },
  { k: 'amount', l: 'Batas anggaran (Rp)', t: 'number', min: 1 }
], {}, o => {
  if (S.budgets.some(b => b.name.toLowerCase() === o.name.toLowerCase())) o.name += ' 2';
  S.budgets.push({ id: uid(), ...o });
});

const editBud = id => {
  const b = S.budgets.find(x => x.id === id);
  form('Ubah Anggaran ' + esc(b.name), [{ k: 'amount', l: 'Anggaran (Rp)', t: 'number', min: 1 }], b, o => Object.assign(b, o));
};

const delBud = id => {
  if (confirm('Hapus kategori anggaran ini?')) {
    S.budgets = S.budgets.filter(b => b.id !== id);
    save();
    render();
  }
};

const setPeriod = () => form('Atur Siklus Anggaran', [
  { k: 'periodStart', l: 'Mulai periode', t: 'date', req: 1 },
  { k: 'periodDays', l: 'Durasi siklus (hari)', t: 'number', min: 1 }
], { periodStart: S.periodStart, periodDays: pDays() }, o => Object.assign(S, o));

/* ====== Modul Hutang & Piutang ====== */
const addDebt = () => form('Catat Hutang / Piutang', [
  { k: 'kind', l: 'Jenis', t: 'select', o: [{ v: 'piutang', l: 'Piutang (Orang berhutang ke saya)' }, { v: 'hutang', l: 'Hutang (Saya berhutang ke orang)' }] },
  { k: 'person', l: 'Nama orang / pihak', req: 1, ph: 'Contoh: Andi / Klien Budi' },
  { k: 'title', l: 'Keperluan / Keterangan', req: 1, ph: 'Contoh: Talangan makan / Pinjaman modal' },
  { k: 'amount', l: 'Nominal (Rp)', t: 'number', min: 1 },
  { k: 'dueDate', l: 'Jatuh tempo (opsional)', t: 'date' },
  { k: 'affectWallet', l: 'Langsung catat ke mutasi dompet?', t: 'select', o: [{ v: '', l: 'Tidak (catat daftar saja)' }, ...walletOpts()] }
], { kind: 'piutang', dueDate: addD(today(), 7), affectWallet: '' }, o => {
  const id = uid();
  S.debts.push({ id, kind: o.kind, person: o.person, title: o.title, amount: o.amount, paid: 0, dueDate: o.dueDate, createdAt: today() });
  if (o.affectWallet) {
    S.tx.push({
      id: uid(),
      type: o.kind === 'piutang' ? 'out' : 'in',
      name: `${o.kind === 'piutang' ? 'Pinjamkan ke' : 'Pinjaman dari'} ${o.person}`,
      cat: 'Hutang/Piutang',
      walletId: o.affectWallet,
      amount: o.amount,
      date: today(),
      note: o.title
    });
  }
  toast('Catatan berhasil disimpan');
});

const payDebt = id => {
  const d = S.debts.find(x => x.id === id);
  if (!d) return;
  const rem = Math.max(0, d.amount - d.paid);
  if (rem <= 0) return toast('Sudah lunas');
  form(`${d.kind === 'piutang' ? 'Terima Pembayaran dari' : 'Bayar Cicilan ke'} ${esc(d.person)}`, [
    { k: 'amount', l: `Nominal pembayaran (Sisa ${rp(rem)})`, t: 'number', min: 1 },
    { k: 'walletId', l: 'Catat ke saldo dompet', t: 'select', o: [{ v: '', l: 'Jangan ubah saldo dompet' }, ...walletOpts()] },
    { k: 'date', l: 'Tanggal', t: 'date', req: 1 }
  ], { amount: rem, walletId: defaultWalletId(), date: today() }, o => {
    const pay = Math.min(rem, o.amount);
    d.paid += pay;
    if (o.walletId) {
      S.tx.push({
        id: uid(),
        type: d.kind === 'piutang' ? 'in' : 'out',
        name: `${d.kind === 'piutang' ? 'Pelunasan Piutang' : 'Bayar Hutang'}: ${d.person}`,
        cat: 'Hutang/Piutang',
        walletId: o.walletId,
        amount: pay,
        date: o.date,
        note: d.title
      });
    }
    toast(d.paid >= d.amount ? 'Lunas sepenuhnya!' : `Pembayaran ${rp(pay)} dicatat`);
    if (d.paid >= d.amount) burstConfetti();
  });
};

const delDebt = id => {
  if (confirm('Hapus catatan hutang/piutang ini?')) {
    S.debts = S.debts.filter(x => x.id !== id);
    save();
    render();
  }
};

/* ====== Modul Freelance Desain Grafis, Kanban, Tasks & Invoice ====== */
const prF = () => [
  { k: 'name', l: 'Nama proyek', req: 1, ph: 'Contoh: Feed IG Kopi Kenangan' },
  { k: 'client', l: 'Nama klien / brand', ph: 'Contoh: @kopilokal.mks' },
  { k: 'type', l: 'Paket / Jenis desain', t: 'select', o: Object.keys(RATES) },
  { k: 'qty', l: 'Jumlah item', t: 'number', min: 1 },
  { k: 'customPrice', l: 'Total harga kesepakatan (Rp, 0 = pakai tarif paket)', t: 'number', min: 0 },
  { k: 'dp', l: 'DP diterima (Rp, 0 jika tanpa DP)', t: 'number', min: 0 },
  { k: 'hours', l: 'Estimasi / total jam kerja', t: 'number', min: 0.5 },
  { k: 'walletId', l: 'Rekening penerima pembayaran', t: 'select', o: walletOpts() },
  { k: 'start', l: 'Tanggal mulai', t: 'date', req: 1 },
  { k: 'deadline', l: 'Deadline', t: 'date' },
  { k: 'status', l: 'Status pengerjaan', t: 'select', o: STATUS }
];

function syncPay(p) {
  const oldFull = S.tx.find(t => t.src === p.id);
  const oldDp = S.tx.find(t => t.src === p.id + '_dp');
  S.tx = S.tx.filter(t => t.src !== p.id && t.src !== p.id + '_dp');
  const wId = p.walletId || defaultWalletId();

  if (p.status === 4) {
    S.tx.push({
      id: uid(), type: 'in', name: 'Lunas Proyek: ' + p.name, cat: 'Freelance',
      walletId: wId, amount: p.value, date: oldFull ? oldFull.date : today(),
      note: p.client ? `Klien: ${p.client}` : 'Pembayaran penuh', src: p.id
    });
  } else if (Number(p.dp) > 0) {
    S.tx.push({
      id: uid(), type: 'in', name: 'DP Proyek: ' + p.name, cat: 'Freelance',
      walletId: wId, amount: Math.min(p.value, Number(p.dp)), date: oldDp ? oldDp.date : today(),
      note: 'Uang muka (DP)', src: p.id + '_dp'
    });
  }
}

function prSave(p, o) {
  o.status = STATUS.indexOf(o.status);
  const calcVal = o.customPrice > 0 ? o.customPrice : (RATES[o.type] || 0) * o.qty;
  Object.assign(p, o, { value: calcVal });
  if (!Array.isArray(p.tasks)) p.tasks = [];
  syncPay(p);
}

const addPr = () => form('Proyek Desain Baru', prF(), {
  type: Object.keys(RATES)[0], qty: 1, customPrice: 0, dp: 0, hours: 3,
  walletId: defaultWalletId(), start: today(), status: STATUS[0]
}, o => { const p = { id: uid(), tasks: [] }; prSave(p, o); S.projects.push(p); toast('Proyek ditambahkan'); }, true);

const editPr = id => {
  const p = S.projects.find(x => x.id === id);
  form('Ubah Proyek', prF(), { ...p, customPrice: p.value, status: STATUS[p.status] }, o => prSave(p, o), true);
};

const delPr = id => {
  if (confirm('Hapus proyek ini? Transaksi pembayaran terkait ikut terhapus.')) {
    S.projects = S.projects.filter(p => p.id !== id);
    S.tx = S.tx.filter(t => t.src !== id && t.src !== id + '_dp');
    save();
    render();
  }
};

const setSt = (id, i) => {
  const p = S.projects.find(x => x.id === id);
  p.status = i;
  syncPay(p);
  save();
  render();
  if (i === 4) { toast('Status Lunas! Pemasukan otomatis ditambahkan ke saldo.'); burstConfetti(); }
};

function addPrTask(id) {
  const p = S.projects.find(x => x.id === id);
  if (!p) return;
  form('Tambah Checklist Deliverable', [{ k: 'text', l: 'Tugas / revisi', req: 1, ph: 'Contoh: Kirim draft 1 ke klien' }], {}, o => {
    p.tasks = p.tasks || [];
    p.tasks.push({ id: uid(), text: o.text, done: false });
  });
}

function togglePrTask(pid, tid) {
  const p = S.projects.find(x => x.id === pid);
  const tk = p?.tasks?.find(x => x.id === tid);
  if (tk) { tk.done = !tk.done; save(); render(); }
}

function delPrTask(pid, tid) {
  const p = S.projects.find(x => x.id === pid);
  if (p?.tasks) { p.tasks = p.tasks.filter(x => x.id !== tid); save(); render(); }
}

function showInvoice(id) {
  const p = S.projects.find(x => x.id === id);
  if (!p) return;
  const paid = p.status === 4 ? p.value : (Number(p.dp) || 0);
  const due = Math.max(0, p.value - paid);
  const bankTxt = S.profile.bankInfo ? `Rekening Transfer: ${S.profile.bankInfo}` : `Pembayaran via: ${walletName(p.walletId)}`;
  const waMsg = [
    `*INVOICE #INV-${p.id.toUpperCase()}*`,
    `Dari: ${S.profile.name || 'Studio Desain'}`,
    `Kepada: ${p.client || 'Klien'}`,
    `--------------------------------`,
    `Item: ${p.name} (${p.type} ×${p.qty})`,
    `Total: ${rp(p.value)}`,
    `Sudah Dibayar: ${rp(paid)}`,
    `*Sisa Tagihan: ${rp(due)}*`,
    `--------------------------------`,
    bankTxt,
    `Status: ${p.status === 4 ? 'LUNAS' : 'BELUM LUNAS'}`,
    `Terima kasih!`
  ].join('\n');

  const d = $('#dlg');
  d.className = 'wide';
  d.innerHTML = `
    <div class="invoice-box">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:12px">
        <div>
          <h2 style="margin:0;color:#0f172a">${esc(S.profile.name || 'Studio Desain Grafis')}</h2>
          <small style="color:#64748b">${esc(S.profile.city || '')} ${S.profile.phone ? '· ' + esc(S.profile.phone) : ''}</small>
        </div>
        <div style="text-align:right">
          <b style="font-size:18px;letter-spacing:1px">INVOICE</b>
          <small style="color:#64748b;display:block">#INV-${p.id.toUpperCase()}<br>Tanggal: ${today()}</small>
        </div>
      </div>
      <div style="margin:14px 0">
        <small style="color:#64748b;display:block">Ditagihkan Kepada:</small>
        <b>${esc(p.client || 'Klien Umum')}</b>
      </div>
      <table>
        <thead><tr><th>Deskripsi Pekerjaan</th><th>Qty</th><th>Total</th></tr></thead>
        <tbody>
          <tr><td><b>${esc(p.name)}</b><br><small style="color:#64748b">${esc(p.type)}</small></td><td>${p.qty}</td><td>${rp(p.value)}</td></tr>
        </tbody>
      </table>
      <div style="text-align:right;line-height:1.8">
        <div>Subtotal: <b>${rp(p.value)}</b></div>
        <div>Sudah Dibayar (DP/Lunas): <b style="color:#16a34a">${rp(paid)}</b></div>
        <div style="font-size:16px;margin-top:4px">Sisa Tagihan: <b style="color:${due > 0 ? '#dc2626' : '#16a34a'}">${rp(due)}</b></div>
      </div>
      <div style="margin-top:18px;padding-top:10px;border-top:1px dashed #cbd5e1;font-size:12px;color:#475569">
        ${esc(bankTxt)} · Status: <b>${p.status === 4 ? 'LUNAS' : 'BELUM LUNAS'}</b>
      </div>
    </div>
    <div class="row no-print">
      <button type="button" class="ghost" onclick="dlg.close()">Tutup</button>
      <button type="button" class="ghost" id="copy-wa">📱 Salin Pesan WhatsApp</button>
      <button type="button" class="pri" onclick="window.print()">🖨️ Cetak / Simpan PDF</button>
    </div>`;
  $('#copy-wa').onclick = () => {
    navigator.clipboard?.writeText(waMsg).then(() => toast('Format tagihan WhatsApp disalin!')).catch(() => toast('Gagal menyalin otomatis'));
  };
  d.showModal();
}

/* ====== Modul Warkop ====== */
function syncWarkopBudget() {
  const v = S.warkop.planned * S.warkop.cost;
  let b = S.budgets.find(x => x.name === 'Warkop');
  if (b) b.amount = v;
  else S.budgets.push({ id: uid(), name: 'Warkop', amount: v });
}

const setWk = () => form('Rencana Anggaran Warkop', [
  { k: 'planned', l: 'Target kunjungan per siklus', t: 'number', min: 1 },
  { k: 'cost', l: 'Estimasi biaya per kunjungan (Rp)', t: 'number', min: 1 }
], S.warkop, o => { Object.assign(S.warkop, o); syncWarkopBudget(); });

const addVisit = () => form('Catat Kunjungan Warkop', [
  { k: 'date', l: 'Tanggal', t: 'date', req: 1 },
  { k: 'cost', l: 'Biaya aktual (Rp)', t: 'number', min: 0 },
  { k: 'walletId', l: 'Bayar pakai dompet', t: 'select', o: walletOpts() },
  { k: 'min', l: 'Durasi fokus kerja (menit)', t: 'number', min: 1 },
  { k: 'work', l: 'Pekerjaan / desain yang diselesaikan', req: 1, ph: 'Contoh: Selesaikan 6 slide puzzle feed' }
], { date: today(), cost: S.warkop.cost, walletId: defaultWalletId(), min: 90 }, o => {
  const id = uid();
  S.warkop.visits.push({ id, ...o });
  if (o.cost > 0) {
    S.tx.push({ id: uid(), type: 'out', name: 'Ngopi & Kerja Warkop', cat: 'Warkop', walletId: o.walletId, amount: o.cost, date: o.date, note: o.work, src: 'w' + id });
  }
  toast('Kunjungan warkop & pengeluaran tercatat');
});

const delVisit = id => {
  if (confirm('Hapus riwayat kunjungan ini beserta pengeluarannya?')) {
    S.warkop.visits = S.warkop.visits.filter(v => v.id !== id);
    S.tx = S.tx.filter(t => t.src !== 'w' + id);
    save();
    render();
  }
};

/* ====== Modul Pengendalian Rokok ====== */
const sm = () => S.smoke;
const dayCnt = d => sm().logs.filter(l => l.date === d).reduce((s, l) => s + l.count, 0);
const perStick = () => sm().price / sm().perPack;

function smokeStreak() {
  let streak = 0;
  const t = today();
  for (let i = 0; i < 60; i++) {
    const d = addD(t, -i);
    if (dayCnt(d) <= sm().target) streak++;
    else break;
  }
  return streak;
}

const logStick = () => {
  const n = new Date();
  sm().logs.push({ id: uid(), date: today(), count: 1, time: n.toTimeString().slice(0, 5) });
  save();
  render();
  toast('Tercatat (+1 batang). Pantau terus ritmemu.');
};

const addLog = () => form('Catat Konsumsi Manual', [
  { k: 'date', l: 'Tanggal', t: 'date', req: 1 },
  { k: 'count', l: 'Jumlah batang', t: 'number', min: 0 },
  { k: 'time', l: 'Waktu (opsional)', t: 'time' }
], { date: today(), count: 1 }, o => { o.count = +o.count; sm().logs.push({ id: uid(), ...o }); });

const setSm = () => form('Pengaturan Pengendalian Rokok', [
  { k: 'target', l: 'Target maksimal batang per hari', t: 'number', min: 0 },
  { k: 'base', l: 'Kebiasaan awal (batang per hari)', t: 'number', min: 1 },
  { k: 'perPack', l: 'Isi per bungkus (batang)', t: 'number', min: 1 },
  { k: 'price', l: 'Harga per bungkus (Rp)', t: 'number', min: 1 },
  { k: 'remind', l: 'Pengingat evaluasi tiap (menit, 0 = mati)', t: 'select', o: ['0', '30', '60', '120'] }
], sm(), o => { o.remind = +o.remind; Object.assign(sm(), o); setRemind(); });

const delLog = id => { sm().logs = sm().logs.filter(l => l.id !== id); save(); render(); };

let RV;
function setRemind() {
  clearInterval(RV);
  if (sm().remind > 0) RV = setInterval(() => toast('Evaluasi: seberapa kuat dorongan sekarang? Coba tunda 10 menit.'), sm().remind * 6e4);
}

const T = { left: 0, iv: null, m: 0 };
function tick() {
  const e = $('#tm');
  if (e) e.textContent = Math.floor(T.left / 60) + ':' + String(T.left % 60).padStart(2, '0');
  const b = $('#breath-lbl');
  if (b) {
    const c = (T.m * 60 - T.left) % 14;
    b.textContent = c < 4 ? 'Tarik Napas...' : c < 8 ? 'Tahan...' : 'Buang Perlahan...';
  }
}
function startT(m) {
  clearInterval(T.iv);
  T.m = m;
  T.left = m * 60;
  T.iv = setInterval(() => { T.left--; T.left <= 0 ? endT(true) : tick(); }, 1000);
  render();
}
function endT(ok) {
  clearInterval(T.iv);
  T.iv = null;
  sm().delays.push({ id: uid(), date: today(), min: T.m, ok });
  save();
  toast(ok ? 'Hebat! Dorongan berhasil dilewati.' : 'Dicatat. Tidak apa-apa, coba lagi nanti.');
  if (ok) burstConfetti();
  render();
}

/* ====== Modul Tabungan & Dana Darurat ====== */
const svF = [
  { k: 'name', l: 'Nama pos tabungan', req: 1 },
  { k: 'target', l: 'Target nominal (Rp)', t: 'number', min: 0 },
  { k: 'deadline', l: 'Target tanggal tercapai (opsional)', t: 'date' }
];
const addSv = () => form('Pos Tabungan Baru', svF, {}, o => S.saving.push({ id: uid(), saved: 0, hist: [], ...o }));
const editSv = id => { const s = S.saving.find(x => x.id === id); form('Ubah Pos Tabungan', svF, s, o => Object.assign(s, o)); };

const depSv = id => {
  const s = S.saving.find(x => x.id === id);
  form('Setor ke Tabungan: ' + esc(s.name), [
    { k: 'amount', l: 'Nominal setoran (Rp)', t: 'number', min: 1 },
    { k: 'walletId', l: 'Ambil dari dompet (opsional potong saldo)', t: 'select', o: [{ v: '', l: 'Jangan potong saldo dompet' }, ...walletOpts()] },
    { k: 'date', l: 'Tanggal', t: 'date', req: 1 }
  ], { date: today(), walletId: defaultWalletId() }, o => {
    s.saved += o.amount;
    s.hist.push({ date: o.date, amount: o.amount, type: 'in' });
    if (o.walletId) {
      S.tx.push({ id: uid(), type: 'out', name: 'Sisihkan Tabungan: ' + s.name, cat: 'Tabungan', walletId: o.walletId, amount: o.amount, date: o.date, note: 'Alokasi tabungan' });
    }
    toast('Tabungan bertambah ' + rp(o.amount));
    if (s.target > 0 && s.saved >= s.target) burstConfetti();
  });
};

const wdSv = id => {
  const s = S.saving.find(x => x.id === id);
  if (s.saved <= 0) return toast('Saldo tabungan masih Rp0');
  form('Tarik Tabungan: ' + esc(s.name), [
    { k: 'amount', l: `Nominal tarik (Maks ${rp(s.saved)})`, t: 'number', min: 1 },
    { k: 'walletId', l: 'Masukkan ke dompet', t: 'select', o: [{ v: '', l: 'Jangan tambah ke dompet' }, ...walletOpts()] },
    { k: 'date', l: 'Tanggal', t: 'date', req: 1 }
  ], { date: today(), walletId: defaultWalletId() }, o => {
    const amt = Math.min(s.saved, o.amount);
    s.saved -= amt;
    s.hist.push({ date: o.date, amount: -amt, type: 'out' });
    if (o.walletId) {
      S.tx.push({ id: uid(), type: 'in', name: 'Cairkan Tabungan: ' + s.name, cat: 'Tabungan', walletId: o.walletId, amount: amt, date: o.date, note: 'Pencairan tabungan' });
    }
    toast('Dana tabungan dicairkan ' + rp(amt));
  });
};

const delSv = id => {
  if (confirm('Hapus pos tabungan ini?')) {
    S.saving = S.saving.filter(s => s.id !== id);
    save();
    render();
  }
};

/* ====== Laporan, Data Demo & Ekspor CSV/JSON ====== */
let R = { m: 'month', a: '', b: '' };

function exportCSV() {
  const rows = [['Tanggal', 'Tipe', 'Nama', 'Kategori', 'Dompet', 'Nominal', 'Keterangan']];
  sorted().forEach(t => {
    rows.push([
      t.date,
      t.type === 'in' ? 'Pemasukan' : t.type === 'out' ? 'Pengeluaran' : 'Transfer',
      `"${(t.name || '').replace(/"/g, '""')}"`,
      `"${(t.cat || '').replace(/"/g, '""')}"`,
      `"${walletName(t.walletId).replace(/"/g, '""')}"`,
      t.amount,
      `"${(t.note || '').replace(/"/g, '""')}"`
    ]);
  });
  const csv = '\uFEFF' + rows.map(r => r.join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = 'laporan-keuangan-' + today() + '.csv';
  a.click();
}

function exportData() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' }));
  a.download = 'finance-backup-' + today() + '.json';
  a.click();
}

function importData(e) {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!Array.isArray(d.budgets) || !Array.isArray(d.tx)) throw 0;
      if (confirm('Timpa data saat ini dengan file backup ini?')) {
        S = hydrateState(d);
        save();
        render();
        toast('Data berhasil dipulihkan');
      }
    } catch (x) { toast('File JSON tidak valid'); }
  };
  r.readAsText(f);
}

function loadDemoData() {
  if (!confirm('Muat contoh data realistis? Data saat ini akan diganti dengan data demo.')) return;
  const d = def();
  const t = today();
  const wCash = d.wallets[0].id, wBank = d.wallets[1].id, wEw = d.wallets[2].id;
  d.profile = { name: 'Aksara Visual Studio', city: 'Makassar', phone: '0812-3456-7890', bankInfo: 'BCA 7890123456 a.n. Studio Kreatif' };
  d.wallets[0].initial = 150000;
  d.wallets[1].initial = 1450000;
  d.wallets[2].initial = 280000;
  d.tx = [
    { id: uid(), type: 'in', name: 'Pelunasan Logo Kopi Senja', cat: 'Freelance', walletId: wBank, amount: 350000, date: addD(t, -10), note: 'Klien UMKM' },
    { id: uid(), type: 'out', name: 'Paket WiFi Bulanan', cat: 'WiFi', walletId: wEw, amount: 60000, date: addD(t, -9), note: 'Internet kerja' },
    { id: uid(), type: 'out', name: 'Pertalite Motor', cat: 'Bensin', walletId: wCash, amount: 30000, date: addD(t, -8), note: '' },
    { id: uid(), type: 'out', name: 'Ngopi & Editing Warkop', cat: 'Warkop', walletId: wCash, amount: 18000, date: addD(t, -7), note: '3 slide feed' },
    { id: uid(), type: 'out', name: 'Makan Malam Geprek', cat: 'Makan & Minum', walletId: wEw, amount: 28000, date: addD(t, -5), note: '' },
    { id: uid(), type: 'in', name: 'DP Feed Instagram 3x3', cat: 'Freelance', walletId: wBank, amount: 150000, date: addD(t, -3), note: 'DP 50%' },
    { id: uid(), type: 'out', name: 'Bensin & Parkir', cat: 'Bensin', walletId: wCash, amount: 25000, date: addD(t, -2), note: '' },
    { id: uid(), type: 'out', name: 'Makan Siang', cat: 'Makan & Minum', walletId: wCash, amount: 22000, date: addD(t, -1), note: '' }
  ];
  d.projects = [
    { id: uid(), name: 'Rebranding Kopi Senja', client: '@kopisenja.id', type: 'Desain Logo / Branding', qty: 1, value: 350000, dp: 0, hours: 7, start: addD(t, -14), deadline: addD(t, -9), status: 4, walletId: wBank, tasks: [{ id: uid(), text: 'Konsep 3 sketsa logo', done: true }, { id: uid(), text: 'Finalisasi file AI & PNG', done: true }] },
    { id: uid(), name: 'Puzzle Feed Ramadhan', client: '@butikhijab', type: 'Puzzle feed Instagram 3×3', qty: 2, value: 300000, dp: 150000, hours: 6, start: addD(t, -3), deadline: addD(t, 4), status: 1, walletId: wBank, tasks: [{ id: uid(), text: 'Moodboard & warna', done: true }, { id: uid(), text: 'Layout 9 grid pertama', done: false }] },
    { id: uid(), name: 'Flyer Promo Grand Opening', client: 'Bakso Mas Roy', type: 'Flyer per lembar', qty: 3, value: 60000, dp: 0, hours: 2.5, start: t, deadline: addD(t, 2), status: 2, walletId: wEw, tasks: [{ id: uid(), text: 'Revisi ukuran font harga', done: false }] }
  ];
  d.warkop.visits = [
    { id: uid(), date: addD(t, -7), cost: 18000, walletId: wCash, min: 110, work: 'Desain 3 slide feed + ekspor aset' },
    { id: uid(), date: addD(t, -2), cost: 15000, walletId: wCash, min: 95, work: 'Sketsa konsep branding' }
  ];
  d.smoke.logs = [
    { id: uid(), date: addD(t, -4), count: 6, time: '10:00' },
    { id: uid(), date: addD(t, -3), count: 5, time: '14:20' },
    { id: uid(), date: addD(t, -2), count: 5, time: '19:15' },
    { id: uid(), date: addD(t, -1), count: 4, time: '16:00' }
  ];
  d.saving[0].saved = 350000;
  d.saving[2].saved = 200000;
  d.debts = [
    { id: uid(), kind: 'piutang', person: 'Rafi (Klien Lama)', title: 'Sisa bayar revisi poster', amount: 75000, paid: 25000, dueDate: addD(t, 3), createdAt: addD(t, -5) }
  ];
  d.focusLogs = [
    { id: uid(), date: addD(t, -1), min: 50, projectId: '', label: 'Deep work layout feed' },
    { id: uid(), date: t, min: 25, projectId: '', label: 'Eksplorasi tipografi' }
  ];
  S = d;
  save();
  render();
  toast('Data demo realistis berhasil dimuat!');
}

function resetData() {
  if (confirm('Hapus SEMUA data dan kembali ke pengaturan awal?')) {
    localStorage.removeItem(KEY);
    localStorage.removeItem(LEGACY_KEY);
    localStorage.removeItem(FOCUS_KEY);
    S = def();
    save();
    render();
    toast('Semua data direset');
  }
}

/* ====== Searchable Command Palette (Ctrl+K) ====== */
function openQuickCmd() {
  const cmds = [
    { l: '💸 Catat Pengeluaran Baru', k: 'Aksi', fn: () => addTx('out') },
    { l: '💰 Catat Pemasukan Baru', k: 'Aksi', fn: () => addTx('in') },
    { l: '⇄ Transfer Antar-Dompet', k: 'Aksi', fn: transferTx },
    { l: '🎨 Tambah Proyek Freelance', k: 'Aksi', fn: addPr },
    { l: '⏱️ Mulai Timer Fokus (Pomodoro)', k: 'Fokus', fn: () => openFocusModal() },
    { l: '🤝 Catat Hutang / Piutang', k: 'Aksi', fn: addDebt },
    { l: '☕ Catat Kunjungan Warkop', k: 'Aksi', fn: addVisit },
    { l: '🚬 Catat +1 Batang Rokok', k: 'Kebiasaan', fn: logStick },
    { l: `${S.privacy ? '👁️ Tampilkan Nominal Saldo' : '🙈 Sembunyikan Nominal (Stealth)'}`, k: 'Shift+H', fn: togglePrivacy },
    { l: `${S.dark ? '☀️ Aktifkan Mode Terang' : '🌙 Aktifkan Mode Gelap'}`, k: 'Shift+D', fn: toggleDark },
    ...NAV.map(([p, name]) => ({ l: `Buka Halaman: ${name}`, k: 'Navigasi', fn: () => { page = p; render(); } }))
  ];

  const d = $('#dlg');
  d.className = 'cmd-dlg';
  d.innerHTML = `
    <input id="cmd-q" class="cmd-input" placeholder="Cari aksi cepat, halaman, atau shortcut..." autocomplete="off">
    <div id="cmd-l" class="cmd-list"></div>
    <div class=row style="margin-top:10px;justify-content:space-between;align-items:center">
      <small class=mut>Tips: Gunakan tombol panah / Enter, atau Esc untuk menutup</small>
      <button type=button class="ghost sm" onclick="dlg.close()">Tutup</button>
    </div>`;

  let sel = 0;
  let filtered = cmds;

  function drawList() {
    const q = ($('#cmd-q').value || '').toLowerCase();
    filtered = cmds.filter(c => c.l.toLowerCase().includes(q) || c.k.toLowerCase().includes(q));
    if (sel >= filtered.length) sel = 0;
    $('#cmd-l').innerHTML = filtered.length
      ? filtered.map((c, i) => `<button type=button class="cmd-item${i === sel ? ' sel' : ''}" data-idx="${i}"><span>${esc(c.l)}</span><span class=badge>${esc(c.k)}</span></button>`).join('')
      : '<p class=mut style="padding:12px">Tidak ditemukan.</p>';
    $('#cmd-l').querySelectorAll('.cmd-item').forEach(btn => {
      btn.onclick = () => { d.close(); filtered[+btn.dataset.idx].fn(); };
    });
  }

  $('#cmd-q').oninput = () => { sel = 0; drawList(); };
  $('#cmd-q').onkeydown = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, filtered.length); drawList(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length); drawList(); }
    else if (e.key === 'Enter' && filtered[sel]) { e.preventDefault(); d.close(); filtered[sel].fn(); }
  };

  d.showModal();
  drawList();
  $('#cmd-q').focus();
}

/* ====== Halaman Aplikasi ====== */
const pg = {
  dash() {
    const tot = sum(S.budgets);
    const sp = S.budgets.reduce((s, b) => s + spent(b.name), 0);
    const p = tot ? (sp / tot) * 100 : 0;
    const act = S.projects.filter(x => x.status < 4);
    const dueRec = S.recurring.filter(r => r.active && r.nextDate <= addD(today(), 2));
    const h = getHealthMetrics();
    const scoreColor = h.score >= 75 ? 'var(--green)' : h.score >= 50 ? 'var(--orange)' : 'var(--red)';
    const fc = getCashflowForecast(14);
    const insights = getSmartInsights();
    const focusToday = S.focusLogs.filter(x => x.date === today()).reduce((s, x) => s + x.min, 0);

    return `
      <div class=topbar>
        <div>
          <h1>Dashboard Keuangan &amp; Produktivitas</h1>
          <small class=mut>${esc(S.profile.name)} · ${today()} · Fokus hari ini: <b>${focusToday} menit</b></small>
        </div>
        <div class=tools style="margin:0">
          <button class=ghost onclick="openFocusModal()">⏱️ Timer Fokus</button>
          <button class=pri onclick="addTx('out')">- Pengeluaran</button>
          <button class=pri onclick="addTx('in')">+ Pemasukan</button>
        </div>
      </div>

      <div class=hero-card>
        <div>
          <small>Total Saldo Likuid (${S.wallets.length} Dompet)</small>
          <div class=hero-bal><span class="money tnum" data-count="${bal()}" data-fmt="rp">${rp(bal())}</span></div>
          <div class=hero-meta>
            <span>💎 Kekayaan Bersih (+Tabungan): <b>${mrp(netWorth())}</b></span>
            <span>🔥 Burn Rate: <b>${mrp(h.dailyBurn)}/hari</b></span>
          </div>
        </div>
        <div class=tools style="margin:0;z-index:1">
          <button class="ghost" style="background:rgba(255,255,255,0.14);color:#fff;border-color:rgba(255,255,255,0.22)" onclick="togglePrivacy()">${S.privacy ? '👁️ Tampilkan' : '🙈 Stealth Mode'}</button>
          <button class="ghost" style="background:rgba(255,255,255,0.14);color:#fff;border-color:rgba(255,255,255,0.22)" onclick="transferTx()">⇄ Transfer</button>
        </div>
      </div>

      <form class=quick-bar onsubmit="event.preventDefault();quickParseAdd($('#q-input').value);$('#q-input').value=''">
        <span style="font-size:16px">⚡</span>
        <input id=q-input placeholder='Catat 1 detik: ketik "Bensin 25rb", "Kopi 15k", atau "+250rb Logo" lalu Enter...'>
        <div class=preset-chips>
          ${S.quickPresets.map(pr => `<button type=button class=preset-chip onclick="runQuickPreset('${pr.id}')">+ ${esc(pr.label)}</button>`).join('')}
        </div>
        <button class="pri sm">Catat</button>
      </form>

      ${dueRec.length ? `<div class=card style="border-left:4px solid var(--orange)">
        <h3><span>⏰ Tagihan / Jadwal Rutin Mendekati Jatuh Tempo</span></h3>
        ${dueRec.map(r => `<div class=row2>
          <div><b>${esc(r.name)}</b><small>Jatuh tempo: ${r.nextDate} · ${mrp(r.amount)} (${esc(walletName(r.walletId))})</small></div>
          <button class="pri sm" onclick="runRec('${r.id}')">Eksekusi Sekarang</button>
        </div>`).join('')}
      </div>` : ''}

      <div class=grid>
        ${card('Total Pemasukan', mrp(inc()), 'g', `<small>Semua periode tercatat</small>`)}
        ${card('Total Pengeluaran', mrp(exp()), 'r', `<small>Rasio tabungan: ${h.savingsRate}%</small>`)}
        ${card(`Anggaran (${pDays()} Hari)`, p.toFixed(0) + '%', p > 100 ? 'r' : p >= 80 ? 'o' : '', bar(p) + `<small style="margin-top:6px">Sisa ${mrp(tot - sp)} dari ${mrp(tot)}</small>`)}
        ${card('Piutang Freelance Aktif', mrp(act.reduce((s, x) => s + Math.max(0, x.value - (x.dp || 0)), 0)), 'b', `<small>${act.length} proyek berjalan</small>`)}
      </div>

      <div class=grid-2>
        <div class=card>
          <h3><span>Dompet &amp; Akun</span><button class="ghost sm" onclick="page='budget';render()">Kelola →</button></h3>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px">
            ${S.wallets.map(w => {
              const wb = walletBal(w);
              return `<div class=wallet-card>
                <div><span class=badge>${esc(w.type)}</span><b style="display:block;margin-top:6px;font-size:13.5px">${esc(w.name)}</b></div>
                <b class="${wb >= 0 ? 'g' : 'r'}" style="font-size:16px">${mrp(wb)}</b>
              </div>`;
            }).join('')}
          </div>
        </div>

        <div class=card>
          <h3><span>Kesehatan Finansial</span><span class="badge ${h.runway >= 30 ? 'g' : 'o'}">${h.runway >= 999 ? 'Aman (>999 hari)' : h.runway + ' Hari Runway'}</span></h3>
          <div class=health-ring>
            ${healthGauge(h.score, scoreColor)}
            <div style="flex:1">
              <b>Skor Finansial: ${h.score}/100</b>
              <small>Rata-rata belanja 14 hari: <b>${mrp(h.dailyBurn)}/hari</b></small>
              <small>Total tabungan: <b>${mrp(totalSaved())}</b></small>
            </div>
          </div>
          <div class=insight-list style="margin-top:12px">
            ${insights.slice(0, 2).map(it => `<div class="insight-item ${it.type}"><span>${it.icon}</span><span>${it.text}</span></div>`).join('')}
          </div>
        </div>
      </div>

      <div class=grid-2>
        <div class=card>
          <h3><span>Proyeksi Saldo 14 Hari Ke Depan</span><span class=badge>Berdasarkan Burn Rate &amp; Rutin</span></h3>
          ${areaChart(fc.dates, fc.vals, '#2563eb')}
          <small class=mut>Estimasi saldo akhir 14 hari lagi: <b>${mrp(fc.vals[fc.vals.length - 1])}</b></small>
        </div>

        <div class=card>
          <h3><span>Transaksi Terbaru</span><button class="ghost sm" onclick="page='tx';render()">Lihat Semua →</button></h3>
          ${sorted().slice(0, 5).map(t => txRow(t)).join('') || '<p class=mut>Belum ada transaksi. Gunakan input cepat di atas.</p>'}
        </div>
      </div>`;
  },

  tx() {
    return `
      <div class=topbar>
        <h1>Riwayat Transaksi</h1>
        <div class=tools style="margin:0">
          <button class=pri onclick="addTx('in')">+ Pemasukan</button>
          <button class=pri onclick="addTx('out')">- Pengeluaran</button>
          <button class=ghost onclick="transferTx()">⇄ Transfer</button>
        </div>
      </div>
      <div class=tools>
        <input id=fq placeholder="Cari nama, catatan, kategori..." oninput=txList()>
        <select id=ft onchange=txList()><option value="">Semua Tipe</option><option value="in">Pemasukan</option><option value="out">Pengeluaran</option><option value="transfer">Transfer</option></select>
        <select id=fc onchange=txList()><option value="">Semua Kategori</option>${cats().map(c => `<option>${esc(c)}</option>`).join('')}</select>
        <select id=fw onchange=txList()><option value="">Semua Dompet</option>${S.wallets.map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>
        <input id=fa type=date onchange=txList() aria-label="Dari tanggal">
        <input id=fb type=date onchange=txList() aria-label="Sampai tanggal">
      </div>
      <div id=tx-sum class=tools style="margin-bottom:10px"></div>
      <div class=card id=txl></div>`;
  },

  budget() {
    const tot = sum(S.budgets);
    const sp = S.budgets.reduce((s, b) => s + spent(b.name), 0);
    const elapsed = Math.max(1, Math.min(pDays(), diffD(S.periodStart, today()) + 1));
    const idealRatio = elapsed / pDays();

    return `
      <div class=topbar>
        <h1>Dompet, Anggaran &amp; Jadwal Rutin</h1>
        <div class=tools style="margin:0">
          <button class=pri onclick=addBud()>+ Kategori Anggaran</button>
          <button class=ghost onclick=setPeriod()>Atur Siklus (${pDays()} Hari)</button>
        </div>
      </div>

      <div class=card>
        <h3><span>Daftar Dompet / Akun Keuangan</span><button class="ghost sm" onclick=addWallet()>+ Dompet Baru</button></h3>
        ${S.wallets.map(w => {
          const wb = walletBal(w);
          return `<div class=row2>
            <div><b>${esc(w.name)}</b> <span class=badge>${esc(w.type)}</span><small>Saldo awal: ${mrp(w.initial)}</small></div>
            <div style="display:flex;align-items:center;gap:8px">
              <b class="${wb >= 0 ? 'g' : 'r'}">${mrp(wb)}</b>
              <button class="ghost sm" onclick="editWallet('${w.id}')">Ubah</button>
              <button class="ghost sm" onclick="delWallet('${w.id}')">Hapus</button>
            </div>
          </div>`;
        }).join('')}
      </div>

      <div class=card>
        <h3><span>Alokasi Anggaran (Hari ke-${elapsed}/${pDays()})</span><small class=mut>${S.periodStart} s/d ${addD(S.periodStart, pDays() - 1)}</small></h3>
        ${S.budgets.map(b => {
          const s = spent(b.name);
          const p = b.amount ? (s / b.amount) * 100 : 0;
          const idealAmt = b.amount * idealRatio;
          const badge = s > b.amount ? '<span class="badge r">Melebihi batas</span>' : p >= 80 ? '<span class="badge o">Hampir habis</span>' : s > idealAmt * 1.15 ? '<span class="badge o">Boros</span>' : '<span class="badge g">Aman</span>';
          return `<div class=row2>
            <div style="flex:1;min-width:220px">
              <b>${esc(b.name)}</b> ${badge}
              <small>Terpakai ${mrp(s)} dari ${mrp(b.amount)} · sisa ${mrp(b.amount - s)} · Patokan hari ini: ${mrp(idealAmt)}</small>
              ${bar(p)}
            </div>
            <span>
              <button class="ghost sm" onclick="editBud('${b.id}')">Ubah</button>
              <button class="ghost sm" onclick="delBud('${b.id}')">Hapus</button>
            </span>
          </div>`;
        }).join('') || '<p class=mut>Belum ada kategori anggaran.</p>'}
        <div class=row2 style="margin-top:8px"><b>Total Anggaran: ${mrp(tot)}</b><b>Sisa Total: ${mrp(tot - sp)}</b></div>
      </div>

      <div class=card>
        <h3><span>Transaksi Berulang (Recurring)</span><button class="ghost sm" onclick=addRec()>+ Jadwal Rutin</button></h3>
        ${S.recurring.map(r => `<div class=row2 style="${r.active ? '' : 'opacity:0.55'}">
          <div><b>${esc(r.name)}</b> <span class=badge>${r.type === 'in' ? 'Pemasukan' : 'Pengeluaran'} · Tiap ${r.cycleDays} hari</span> ${r.active ? '' : '<span class="badge o">Dijeda</span>'}
          <small>Berikutnya: ${r.nextDate} · ${mrp(r.amount)} (${esc(walletName(r.walletId))})</small></div>
          <span style="display:flex;gap:5px;flex-wrap:wrap">
            <button class="pri sm" onclick="runRec('${r.id}')">Catat</button>
            <button class="ghost sm" onclick="toggleRec('${r.id}')">${r.active ? 'Jeda' : 'Aktifkan'}</button>
            <button class="ghost sm" onclick="delRec('${r.id}')">Hapus</button>
          </span>
        </div>`).join('') || '<p class=mut>Belum ada jadwal rutin.</p>'}
      </div>`;
  },

  debt() {
    const piutang = S.debts.filter(d => d.kind === 'piutang');
    const hutang = S.debts.filter(d => d.kind === 'hutang');
    const remPiutang = piutang.reduce((s, d) => s + Math.max(0, d.amount - d.paid), 0);
    const remHutang = hutang.reduce((s, d) => s + Math.max(0, d.amount - d.paid), 0);

    return `
      <div class=topbar>
        <div>
          <h1>Hutang &amp; Piutang</h1>
          <small class=mut>Pantau pinjaman, cicilan, dan tagihan jatuh tempo</small>
        </div>
        <button class=pri onclick=addDebt()>+ Catat Baru</button>
      </div>

      <div class=grid>
        ${card('Total Piutang (Hak Anda)', mrp(remPiutang), 'g', `<small>${piutang.filter(d => d.paid < d.amount).length} catatan belum lunas</small>`)}
        ${card('Total Hutang (Kewajiban)', mrp(remHutang), 'r', `<small>${hutang.filter(d => d.paid < d.amount).length} catatan belum lunas</small>`)}
        ${card('Selisih Bersih', mrp(remPiutang - remHutang), remPiutang >= remHutang ? 'b' : 'o', `<small>Piutang dikurangi hutang</small>`)}
      </div>

      <div class=card>
        <h3>Daftar Hutang &amp; Piutang</h3>
        ${S.debts.map(d => {
          const rem = Math.max(0, d.amount - d.paid);
          const pct = d.amount ? (d.paid / d.amount) * 100 : 100;
          const isDone = rem <= 0;
          const overdue = !isDone && d.dueDate && d.dueDate < today();
          return `<div class=row2>
            <div style="flex:1;min-width:220px">
              <b>${esc(d.person)}</b>
              <span class="badge ${d.kind === 'piutang' ? 'g' : 'r'}">${d.kind === 'piutang' ? 'Piutang' : 'Hutang'}</span>
              ${isDone ? '<span class="badge b">Lunas</span>' : overdue ? '<span class="badge r">Lewat Jatuh Tempo</span>' : ''}
              <small>${esc(d.title)}${d.dueDate ? ' · Jatuh tempo: ' + d.dueDate : ''}</small>
              <small>Terbayar ${mrp(d.paid)} dari ${mrp(d.amount)} · Sisa: <b>${mrp(rem)}</b></small>
              ${bar(pct, d.kind === 'piutang' ? 'g' : 'b')}
            </div>
            <span style="display:flex;gap:6px">
              ${!isDone ? `<button class="pri sm" onclick="payDebt('${d.id}')">Bayar / Cicil</button>` : ''}
              <button class="ghost sm" onclick="delDebt('${d.id}')">Hapus</button>
            </span>
          </div>`;
        }).join('') || '<p class=mut>Belum ada catatan hutang atau piutang. Klik "+ Catat Baru" untuk menambahkan.</p>'}
      </div>`;
  },

  work() {
    const act = S.projects.filter(p => p.status < 4);
    const rec = S.projects.filter(p => p.status === 4);
    const totalHours = S.projects.reduce((s, p) => s + (Number(p.hours) || 0), 0);
    const totalAllVal = S.projects.reduce((s, p) => s + (Number(p.value) || 0), 0);
    const avgHourly = totalHours > 0 ? totalAllVal / totalHours : 0;
    const isKanban = S.workView === 'kanban';

    const renderProjectCard = p => {
      const rateHr = p.hours > 0 ? p.value / p.hours : 0;
      const overdue = p.status < 4 && p.deadline && p.deadline < today();
      const tasks = p.tasks || [];
      return `<div class=card>
        <div class=row2>
          <div>
            <b>${esc(p.name)}</b> ${overdue ? '<span class="badge r">Deadline Lewat</span>' : ''}
            <small>${esc(p.client || 'Klien Umum')} · ${esc(p.type)} (×${p.qty}) · Mulai ${p.start}${p.deadline ? ' · Deadline ' + p.deadline : ''}</small>
            <small>Estimasi: ${p.hours || 0} jam (${mrp(rateHr)}/jam)${p.dp > 0 ? ` · DP diterima: ${mrp(p.dp)}` : ''} · Akun: ${esc(walletName(p.walletId))}</small>
          </div>
          <b style="font-size:18px">${mrp(p.value)}</b>
        </div>
        ${tasks.length ? `<div class=task-list>
          ${tasks.map(tk => `<div class="task-item ${tk.done ? 'done' : ''}">
            <input type=checkbox ${tk.done ? 'checked' : ''} onchange="togglePrTask('${p.id}','${tk.id}')">
            <span style="flex:1">${esc(tk.text)}</span>
            <button type=button class="ghost xs" onclick="delPrTask('${p.id}','${tk.id}')">×</button>
          </div>`).join('')}
        </div>` : ''}
        <div class=row2>
          <select style="width:auto" onchange="setSt('${p.id}',this.selectedIndex)" aria-label="Status">${STATUS.map((s, i) => `<option${i === p.status ? ' selected' : ''}>${s}</option>`).join('')}</select>
          <span class="badge ${p.status === 4 ? 'g' : p.dp > 0 ? 'b' : 'o'}">${p.status === 4 ? 'Lunas' : p.dp > 0 ? 'DP Masuk' : 'Belum Dibayar'}</span>
          <span style="display:flex;gap:5px;flex-wrap:wrap">
            ${p.status < 4 ? `<button class="ghost sm" onclick="openFocusModal('${p.id}')">⏱️ Fokus</button>` : ''}
            <button class="ghost sm" onclick="addPrTask('${p.id}')">+ Tugas</button>
            <button class="ghost sm" onclick="showInvoice('${p.id}')">🧾 Invoice</button>
            <button class="ghost sm" onclick="editPr('${p.id}')">Ubah</button>
            <button class="ghost sm" onclick="delPr('${p.id}')">Hapus</button>
          </span>
        </div>
      </div>`;
    };

    const renderKanban = () => `<div class=kanban>
      ${STATUS.map((st, idx) => {
        const items = S.projects.filter(p => p.status === idx);
        return `<div class=k-col>
          <div class=k-head><span>${st}</span><span class=badge>${items.length}</span></div>
          ${items.map(p => `<div class=k-card>
            <b>${esc(p.name)}</b>
            <small>${esc(p.client || 'Klien Umum')}</small>
            <b class="b" style="font-size:14px">${mrp(p.value)}</b>
            ${p.deadline ? `<small>DL: ${p.deadline}</small>` : ''}
            <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">
              ${idx > 0 ? `<button class="ghost xs" onclick="setSt('${p.id}',${idx - 1})">←</button>` : ''}
              ${idx < 4 ? `<button class="pri xs" onclick="setSt('${p.id}',${idx + 1})">Maju →</button>` : ''}
              <button class="ghost xs" onclick="showInvoice('${p.id}')">🧾</button>
              <button class="ghost xs" onclick="editPr('${p.id}')">✎</button>
            </div>
          </div>`).join('') || '<small class=mut>Kosong</small>'}
        </div>`;
      }).join('')}
    </div>`;

    return `
      <div class=topbar>
        <div>
          <h1>Freelance Desain Grafis</h1>
          <small class=mut>Kelola pipeline proyek, checklist revisi, timer kerja &amp; invoice</small>
        </div>
        <div class=tools style="margin:0">
          <button class="ghost ${!isKanban ? 'active' : ''}" onclick="S.workView='list';save();render()">☰ List</button>
          <button class="ghost ${isKanban ? 'active' : ''}" onclick="S.workView='kanban';save();render()">◫ Kanban</button>
          <button class=pri onclick=addPr()>+ Proyek Baru</button>
        </div>
      </div>
      <div class=grid>
        ${card('Piutang Proyek Aktif', mrp(act.reduce((s, p) => s + Math.max(0, p.value - (p.dp || 0)), 0)), 'o', `<small>${act.length} proyek belum lunas</small>`)}
        ${card('Pendapatan Lunas', mrp(rec.reduce((s, p) => s + p.value, 0)), 'g', `<small>${rec.length} proyek selesai dibayar</small>`)}
        ${card('Efektivitas Tarif / Jam', mrp(avgHourly) + '/jam', 'b', `<small>Total ${totalHours} jam kerja tercatat</small>`)}
      </div>
      ${S.projects.length ? (isKanban ? renderKanban() : S.projects.map(renderProjectCard).join('')) : '<div class=card><p class=mut>Belum ada proyek desain. Klik "+ Proyek Baru" untuk memulai.</p></div>'}`;
  },

  cafe() {
    const w = S.warkop;
    const n = w.visits.length;
    const tot = w.planned * w.cost;
    const actualSpent = w.visits.reduce((s, v) => s + (Number(v.cost) ?? w.cost), 0);
    const totalMin = w.visits.reduce((s, v) => s + (Number(v.min) || 0), 0);
    const costPerHour = totalMin > 0 ? actualSpent / (totalMin / 60) : 0;

    return `
      <div class=topbar>
        <h1>Produktivitas &amp; Anggaran Warkop</h1>
        <div class=tools style="margin:0">
          <button class=ghost onclick="openFocusModal()">⏱️ Timer Fokus</button>
          <button class=pri onclick=addVisit()>+ Catat Kunjungan</button>
          <button class=ghost onclick=setWk()>Atur Rencana</button>
        </div>
      </div>
      <div class=grid>
        ${card('Anggaran Warkop', mrp(tot), '', `<small>Target ${w.planned}× @ ${mrp(w.cost)}</small>`)}
        ${card('Frekuensi Kunjungan', `${n} / ${w.planned} kali`, n > w.planned ? 'o' : 'g')}
        ${card('Biaya Terpakai', mrp(actualSpent), actualSpent > tot ? 'r' : '', `<small>Efisiensi: ${mrp(costPerHour)}/jam fokus</small>`)}
        ${card('Total Fokus Kerja', (totalMin / 60).toFixed(1) + ' Jam', 'b', `<small>${totalMin} menit produktif</small>`)}
      </div>
      <div class=card>
        <h3>Riwayat Kunjungan &amp; Hasil Kerja</h3>
        ${[...w.visits].sort((a, b) => b.date.localeCompare(a.date)).map(v => `<div class=row2>
          <div><b>${esc(v.work)}</b><small>${v.date} · Fokus ${v.min} menit · Biaya ${mrp(v.cost ?? w.cost)}</small></div>
          <button class="ghost sm" onclick="delVisit('${v.id}')">Hapus</button>
        </div>`).join('') || '<p class=mut>Belum ada kunjungan tercatat.</p>'}
      </div>`;
  },

  smoke() {
    const s = sm(), t = today(), days = rng(addD(t, -13), t);
    const wk = rng(addD(t, -6), t).reduce((a, d) => a + dayCnt(d), 0);
    const total = s.logs.reduce((a, l) => a + l.count, 0);
    const first = s.logs.map(l => l.date).sort()[0];
    const nd = first ? rng(first, t).length : 0;
    const saved = Math.max(0, s.base * nd - total) * perStick();
    const yrProj = Math.max(0, s.base - s.target) * 365 * perStick();
    const td = dayCnt(t);
    const ok = s.delays.filter(d => d.ok).length;
    const streak = smokeStreak();

    return `
      <div class=topbar>
        <h1>Pengendalian Konsumsi Rokok</h1>
        <div class=tools style="margin:0">
          <button class=pri onclick=logStick()>+1 Batang Sekarang</button>
          <button class=ghost onclick=addLog()>Catat Manual</button>
          <button class=ghost onclick=setSm()>Pengaturan</button>
        </div>
      </div>
      <div class=grid>
        ${card('Hari Ini', `${td} / ${s.target} batang`, td > s.target ? 'o' : 'g', bar(s.target ? (td / s.target) * 100 : (td ? 101 : 0)))}
        ${card('Streak Terkendali', `${streak} Hari`, 'b', `<small>7 hari terakhir: ${wk} btg (batas ${s.target * 7})</small>`)}
        ${card('Estimasi Uang Dihemat', mrp(saved), 'g', `<small>Proyeksi hemat/tahun: ${mrp(yrProj)}</small>`)}
        ${card('Total Pengeluaran', mrp(total * perStick()), 'r', `<small>${total} batang · ${ok}× tunda sukses</small>`)}
      </div>
      ${td > s.target ? '<div class=card style="border-left:4px solid var(--orange)"><b class=o>Hari ini sudah melewati batas target harian.</b><small>Tidak masalah. Gunakan panduan napas 4-4-6 di bawah untuk menunda dorongan berikutnya.</small></div>' : ''}
      <div class=card>
        <h3>Grafik Konsumsi 14 Hari Terakhir</h3>
        ${chart(days, [{ v: days.map(dayCnt), c: '#3b82f6', label: 'Batang' }], s.target, false)}
        <small class=mut>Garis putus-putus oranye menunjukkan target maksimal harian (${s.target} batang).</small>
      </div>
      <div class=card>
        <h3>Timer Tunda Keinginan (Urge Surfing &amp; Napas 4-4-6)</h3>
        ${T.iv
          ? `<div class=breath-wrap>
               <div class=breath-circle id=breath-lbl>Tarik Napas...</div>
               <div class=timer id=tm></div>
             </div>
             <div class=tools style="justify-content:center"><button class=pri onclick="endT(true)">✅ Berhasil Melewatinya</button><button class=ghost onclick="endT(false)">Tetap Merokok</button></div>`
          : `<div class=chips>${[5, 10, 15, 20].map(m => `<button class=pri onclick=startT(${m})>Tunda ${m} Menit</button>`).join('')}</div>`}
        <p class=mut style="margin-top:12px">Aktivitas pengganti sambil menunggu timer selesai:</p>
        <ul style="margin:6px 0 0;padding-left:20px;color:var(--muted)">${ALT.map(a => `<li>${a}</li>`).join('')}</ul>
      </div>
      <div class=card>
        <h3>Log Konsumsi Terbaru</h3>
        ${[...s.logs].sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''))).slice(0, 8).map(l => `<div class=row2>
          <span>${l.date}${l.time ? ' pukul ' + l.time : ''} · <b>${l.count} batang</b> (${mrp(l.count * perStick())})</span>
          <button class="ghost sm" onclick="delLog('${l.id}')">Hapus</button>
        </div>`).join('') || '<p class=mut>Belum ada catatan konsumsi.</p>'}
      </div>`;
  },

  save() {
    return `
      <div class=topbar>
        <h1>Tabungan &amp; Dana Darurat</h1>
        <button class=pri onclick=addSv()>+ Target Tabungan Baru</button>
      </div>
      <div class=grid>
        ${card('Total Dana Tersimpan', mrp(totalSaved()), 'g', `<small>Tersebar di ${S.saving.length} pos tabungan</small>`)}
        ${card('Total Kekayaan Bersih', mrp(netWorth()), 'b', `<small>Saldo Dompet (${mrp(bal())}) + Tabungan</small>`)}
      </div>
      ${S.saving.map(s => {
        const p = s.target ? Math.min(100, (s.saved / s.target) * 100) : 0;
        const rem = Math.max(0, s.target - s.saved);
        let dailyNeed = '';
        if (s.deadline && rem > 0) {
          const daysLeft = diffD(today(), s.deadline);
          if (daysLeft > 0) dailyNeed = ` · Perlu ${mrp(rem / daysLeft)}/hari`;
        }
        return `<div class=card>
          <div class=row2>
            <div>
              <b>${esc(s.name)}</b>
              <small>${s.target ? 'Target ' + mrp(s.target) : 'Belum ada nominal target'}${s.deadline ? ' · Deadline ' + s.deadline + dailyNeed : ''}</small>
            </div>
            <b style="font-size:18px">${mrp(s.saved)} <span class=badge>${p.toFixed(0)}%</span></b>
          </div>
          ${bar(p)}
          <div class=tools style="margin-top:14px">
            <button class="pri sm" onclick="depSv('${s.id}')">+ Setor Dana</button>
            <button class="ghost sm" onclick="wdSv('${s.id}')">- Cairkan</button>
            <button class="ghost sm" onclick="editSv('${s.id}')">Ubah</button>
            <button class="ghost sm" onclick="delSv('${s.id}')">Hapus</button>
          </div>
          ${s.hist.length ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border)">${[...s.hist].reverse().slice(0, 3).map(h => `<small>${h.date} · <span class="${h.amount >= 0 ? 'g' : 'r'}">${h.amount >= 0 ? '+' : ''}${mrp(h.amount)}</span></small>`).join('')}</div>` : ''}
        </div>`;
      }).join('')}`;
  },

  report() {
    const t = today();
    let a, b;
    if (R.m === 'week') { a = addD(t, -6); b = t; }
    else if (R.m === 'cycle') { a = S.periodStart; b = addD(S.periodStart, pDays() - 1); }
    else if (R.m === 'month') { a = t.slice(0, 8) + '01'; b = t; }
    else { a = R.a || t; b = R.b || t; if (a > b) [a, b] = [b, a]; }

    const days = rng(a, b);
    const L = S.tx.filter(x => x.date >= a && x.date <= b && x.type !== 'transfer');
    const I = L.filter(x => x.type === 'in');
    const O = L.filter(x => x.type === 'out');
    const by = {};
    O.forEach(x => by[x.cat] = (by[x.cat] || 0) + x.amount);
    const ent = Object.entries(by).sort((x, y) => y[1] - x[1]);
    const totOut = sum(O) || 1;
    const ds = (l, d) => sum(l.filter(x => x.date === d));
    const fl = sum(I.filter(x => x.cat === 'Freelance'));
    const net = sum(I) - sum(O);
    const fc30 = getCashflowForecast(30);

    return `
      <div class=topbar>
        <h1>Laporan &amp; Analitik Keuangan</h1>
        <div class=tools style="margin:0">
          <select onchange="R.m=this.value;render()" aria-label="Periode">
            <option value=week${R.m === 'week' ? ' selected' : ''}>7 Hari Terakhir</option>
            <option value=cycle${R.m === 'cycle' ? ' selected' : ''}>Siklus Anggaran (${pDays()}H)</option>
            <option value=month${R.m === 'month' ? ' selected' : ''}>Bulan Ini</option>
            <option value=custom${R.m === 'custom' ? ' selected' : ''}>Rentang Khusus</option>
          </select>
          ${R.m === 'custom' ? `<input type=date value="${a}" onchange="R.a=this.value;render()"><input type=date value="${b}" onchange="R.b=this.value;render()">` : ''}
          <button class=ghost onclick=exportCSV()>📊 CSV</button>
        </div>
      </div>
      <p class=mut style="margin-top:-10px;margin-bottom:16px">Periode laporan: ${a} s/d ${b}</p>
      <div class=grid>
        ${card('Total Pemasukan', mrp(sum(I)), 'g')}
        ${card('Total Pengeluaran', mrp(sum(O)), 'r')}
        ${card('Arus Kas Bersih', mrp(net), net >= 0 ? 'g' : 'r')}
        ${card('Pendapatan Freelance', mrp(fl), 'b')}
      </div>
      <div class=card>
        <h3>Arus Kas Harian (Pemasukan vs Pengeluaran)</h3>
        ${chart(days, [{ v: days.map(d => ds(I, d)), c: '#16a34a', label: 'Masuk' }, { v: days.map(d => ds(O, d)), c: '#dc2626', label: 'Keluar' }], 0, true)}
        <small class=mut>Arahkan kursor / sentuh batang grafik untuk melihat detail nominal harian.</small>
      </div>
      <div class=grid-2>
        <div class=card>
          <h3>Distribusi Pengeluaran (Donut Chart)</h3>
          ${donutChart(ent, sum(O))}
        </div>
        <div class=card>
          <h3>Proyeksi Saldo 30 Hari Ke Depan</h3>
          ${areaChart(fc30.dates, fc30.vals, '#10b981')}
          <small class=mut>Simulasi berdasarkan rata-rata pengeluaran 14 hari terakhir &amp; jadwal rutin aktif.</small>
        </div>
      </div>
      <div class=card>
        <h3>Ringkasan Eksekutif</h3>
        <p style="margin:0">Pada periode <b>${a}</b> hingga <b>${b}</b>, total pemasukan tercatat sebesar <b class=g>${mrp(sum(I))}</b> dan pengeluaran <b class=r>${mrp(sum(O))}</b>, menghasilkan <b>${net >= 0 ? 'surplus' : 'defisit'} ${mrp(Math.abs(net))}</b>.${ent[0] ? ` Pos pengeluaran terbesar berada pada kategori <b>${esc(ent[0][0])}</b> (${mrp(ent[0][1])}).` : ''}</p>
      </div>`;
  },

  data() {
    const usedKB = (new Blob([JSON.stringify(S)]).size / 1024).toFixed(1);
    return `
      <div class=topbar>
        <div>
          <h1>Pengaturan Profil &amp; Manajemen Data</h1>
          <small class=mut>Kapasitas data lokal terpakai: <b>${usedKB} KB</b></small>
        </div>
      </div>
      <div class=card>
        <h3>Identitas Studio / Freelancer &amp; Rekening (Untuk Invoice)</h3>
        <div class=form-grid>
          <label>Nama Usaha / Freelancer<input value="${esc(S.profile?.name || '')}" onchange="S.profile.name=this.value;save();toast('Profil disimpan')"></label>
          <label>Kota<input value="${esc(S.profile?.city || '')}" onchange="S.profile.city=this.value;save();toast('Profil disimpan')"></label>
          <label>Kontak / WhatsApp<input value="${esc(S.profile?.phone || '')}" onchange="S.profile.phone=this.value;save();toast('Profil disimpan')"></label>
          <label>Info Rekening Pembayaran (Invoice)<input placeholder="Contoh: BCA 1234567890 a.n. Nama" value="${esc(S.profile?.bankInfo || '')}" onchange="S.profile.bankInfo=this.value;save();toast('Info rekening disimpan')"></label>
        </div>
      </div>
      <div class=card>
        <h3>Cadangkan, Ekspor, Demo &amp; Pulihkan Data</h3>
        <p class=mut style="margin-bottom:14px">Seluruh data tersimpan secara lokal di browser Anda (LocalStorage) dan bekerja 100% offline. Gunakan ekspor CSV untuk Excel/Sheets atau JSON untuk cadangan penuh.</p>
        <div class=tools>
          <button class=pri onclick=exportData()>💾 Ekspor Backup (JSON)</button>
          <button class=pri onclick=exportCSV()>📊 Ekspor Transaksi (CSV)</button>
          <label class=ghost style="cursor:pointer;margin:0;width:auto">📂 Impor Backup JSON<input type=file accept=".json,application/json" hidden onchange=importData(event)></label>
          <button class=ghost onclick=loadDemoData()>✨ Muat Data Demo</button>
          <button class=ghost style="color:var(--red)" onclick=resetData()>🗑️ Reset Semua Data</button>
        </div>
      </div>`;
  }
};

/* ====== Navigasi, Tema Gelap, Stealth Mode & Pintasan Keyboard ====== */
const IC = {
  dash: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  tx: 'M7 7h13M7 7l3-3M7 7l3 3M17 17H4M17 17l-3-3M17 17l-3 3',
  budget: 'M12 3a9 9 0 1 0 9 9h-9z',
  debt: 'M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M8.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM20 8v6M23 11h-6',
  work: 'M3 8h18v12H3zM9 8V5h6v3',
  cafe: 'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h2a2 2 0 0 1 0 4h-2',
  smoke: 'M3 15h14v4H3zM19 15v4M21 15v4M18 4c-2 2 2 3 0 5',
  save: 'M5 12a7 6 0 0 1 14 0v3l-2 3H7l-2-3z',
  report: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  data: 'M4 6c0-2 16-2 16 0v12c0 2-16 2-16 0zM4 12c0 2 16 2 16 0'
};
const NAV = [
  ['dash', 'Dashboard', 'KEUANGAN'],
  ['tx', 'Transaksi', null],
  ['budget', 'Dompet & Anggaran', null],
  ['debt', 'Hutang & Piutang', null],
  ['save', 'Tabungan', null],
  ['work', 'Freelance', 'PRODUKTIVITAS'],
  ['cafe', 'Warkop', null],
  ['smoke', 'Rokok', null],
  ['report', 'Laporan', 'ANALITIK & SISTEM'],
  ['data', 'Data & Profil', null]
];

function toggleDark() {
  S.dark = !S.dark;
  document.body.classList.toggle('dark', S.dark);
  save();
  renderNav();
}

function togglePrivacy() {
  S.privacy = !S.privacy;
  document.body.classList.toggle('privacy', S.privacy);
  save();
  render();
  toast(S.privacy ? 'Mode Stealth aktif (nominal disamarkan)' : 'Nominal ditampilkan kembali');
}

function renderNav() {
  const dueCount = S.recurring.filter(r => r.active && r.nextDate <= addD(today(), 2)).length;
  const focusLeft = F.running ? Math.max(0, Math.ceil((F.endAt - Date.now()) / 1000)) : 0;
  const focusTxt = F.running ? Math.floor(focusLeft / 60) + ':' + String(focusLeft % 60).padStart(2, '0') : '';

  $('#mob-bar').innerHTML = `
    <div style="display:flex;align-items:center;gap:8px">
      <div class="brand-logo" style="width:28px;height:28px;font-size:13px;border-radius:8px">F</div>
      <b style="font-size:14px">FinFlow Pro</b>
      ${F.running ? `<span class="badge b focus-clk">${focusTxt}</span>` : ''}
    </div>
    <div class="mob-acts">
      <button class="mob-btn" onclick="openQuickCmd()" title="Aksi Cepat">⚡</button>
      <button class="mob-btn" onclick="togglePrivacy()" title="Stealth Mode">${S.privacy ? '👁️' : '🙈'}</button>
      <button class="mob-btn" onclick="toggleDark()" title="Mode Gelap">${S.dark ? '☀️' : '🌙'}</button>
    </div>`;

  $('#nav').innerHTML = `
    <div class=brand>
      <div class=brand-logo>F</div>
      <div><h2>FinFlow Pro</h2><span>FINANCE &amp; WORKSPACE</span></div>
    </div>
    ${NAV.map(([k, l, sec]) => `
      ${sec ? `<div class=nav-sec>${sec}</div>` : ''}
      <button data-p="${k}" class="${page === k ? 'on' : ''}">
        <svg viewBox="0 0 24 24"><path d="${IC[k]}"/></svg>${l}
        ${k === 'budget' && dueCount ? `<span class=nav-badge>${dueCount}</span>` : ''}
      </button>`).join('')}
    <div class=nav-foot>
      ${F.running ? `<div class=focus-mini>
        <div><small style="color:#94a3b8;font-size:10.5px;display:block">${esc(F.label)}</small><b class=focus-clk>${focusTxt}</b></div>
        <button class="ghost xs" style="background:rgba(255,255,255,0.12);border:0;color:#fff" onclick="stopFocus(true)">Selesai</button>
      </div>` : ''}
      <button onclick="openQuickCmd()"><svg viewBox="0 0 24 24"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>Aksi Cepat <span class=kbd>Ctrl+K</span></button>
      <button onclick="togglePrivacy()"><svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z"/></svg>${S.privacy ? 'Tampilkan Saldo' : 'Stealth Mode'} <span class=kbd>⇧H</span></button>
      <button onclick="toggleDark()"><svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>${S.dark ? 'Mode Terang' : 'Mode Gelap'} <span class=kbd>⇧D</span></button>
    </div>`;

  $('#nav').onclick = e => {
    const b = e.target.closest('button[data-p]');
    if (b) { page = b.dataset.p; render(); window.scrollTo(0, 0); }
  };
}

document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openQuickCmd();
    return;
  }
  if (e.target.matches('input, select, textarea')) return;
  if (e.shiftKey && e.key.toLowerCase() === 'h') { e.preventDefault(); togglePrivacy(); }
  if (e.shiftKey && e.key.toLowerCase() === 'd') { e.preventDefault(); toggleDark(); }
});

function render() {
  document.body.classList.toggle('dark', !!S.dark);
  document.body.classList.toggle('privacy', !!S.privacy);
  renderNav();
  $('#main').innerHTML = pg[page]();
  if (page === 'tx') txList();
  if (T.iv) tick();
  bindCharts();
  animateCounters();
}

syncWarkopBudget();
save();
setRemind();
loadFocus();
render();
