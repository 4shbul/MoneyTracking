'use strict';
/* ====== Util & Konstanta ====== */
const KEY = 'mfpd.v2';
const LEGACY_KEY = 'mfpd.v1';
const $ = s => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);
const rp = n => (n < 0 ? '-' : '') + 'Rp' + Math.round(Math.abs(n)).toLocaleString('id-ID');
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
    profile: { name: 'Studio Desain Kreatif', city: 'Makassar', phone: '' },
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
      { id: uid(), name: 'Puzzle Feed Instagram 3×3', client: '', type: 'Puzzle feed Instagram 3×3', qty: 1, value: 150000, dp: 0, hours: 4, start: today(), deadline: addD(today(), 5), status: 0, walletId: wBank }
    ],
    warkop: { planned: 2, cost: 15000, visits: [] },
    smoke: { price: 17000, perPack: 16, base: 8, target: 6, remind: 0, logs: [], delays: [] },
    saving: ['Dana darurat', 'Tabungan pribadi', 'Upgrade Gear Desain'].map(name => ({ id: uid(), name, target: 500000, saved: 0, deadline: '', hist: [] }))
  };
};

function load() {
  try {
    const d2 = JSON.parse(localStorage.getItem(KEY));
    if (d2 && Array.isArray(d2.budgets) && Array.isArray(d2.tx)) return Object.assign(def(), d2);
    // Migrasi otomatis dari versi v1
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
      base.projects = (d1.projects || []).map(p => ({ dp: 0, hours: 3, walletId: defW, ...p }));
      if (d1.warkop) base.warkop = d1.warkop;
      if (d1.smoke) base.smoke = d1.smoke;
      if (d1.saving) base.saving = d1.saving;
      return base;
    }
  } catch (e) {}
  return def();
}

let S = load();
let page = 'dash';
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('Gagal menyimpan data ke browser'); }
};

function toast(m) {
  const t = $('#toast');
  t.textContent = m;
  t.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('on'), 3500);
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
const cats = () => [...new Set([...S.budgets.map(b => b.name), 'Freelance', 'Tabungan', 'Lainnya'])];

const bar = (p, cls = '') => `<div class=bar><i class="${cls || (p > 100 ? 'r' : p >= 80 ? 'o' : 'g')}" style="width:${Math.min(100, Math.max(0, p))}%"></i></div>`;
const card = (l, v, c = '', x = '') => `<div class=card><small>${l}</small><b class="${c}">${v}</b>${x}</div>`;

/* ====== Analisis Kesehatan Finansial & Burn Rate ====== */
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

  return { dailyBurn, runway, savingsRate, score };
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
    ok(o);
    save();
    d.close();
    render();
  };
  d.showModal();
}

/* ====== Grafik SVG Interaktif dengan Tooltip ====== */
function chart(d, ss, line, isCurrency = false) {
  const W = 680, H = 185, m = 24, n = d.length;
  const mx = Math.max(1, line || 0, ...ss.flatMap(s => s.v));
  const gw = (W - 16) / n;
  const bw = Math.max(2, (gw * 0.78) / ss.length);
  const sy = v => H - m - (v / mx) * (H - m - 10);
  const fmt = val => isCurrency ? rp(val) : val;

  let o = `<div class=chart-wrap><div class=ch-tip></div><svg viewBox="0 0 ${W} ${H}" class=ch role=img>`;
  d.forEach((x, i) => {
    ss.forEach((s, j) => {
      const val = s.v[i];
      const h = Math.max(0, H - m - sy(val));
      const label = `${dm(x)}${s.label ? ' (' + s.label + ')' : ''}: ${fmt(val)}`;
      o += `<rect x="${8 + i * gw + j * bw}" y="${sy(val)}" width="${bw}" height="${h}" fill="${s.c}" rx=2 data-tip="${esc(label)}"></rect>`;
    });
    if (i % Math.ceil(n / 8) === 0) {
      o += `<text x="${8 + i * gw}" y="${H - 6}" font-size=10 fill="#64748b">${dm(x)}</text>`;
    }
  });
  if (line) {
    o += `<line x1=0 x2=${W} y1="${sy(line)}" y2="${sy(line)}" stroke="#f59e0b" stroke-width=1.5 stroke-dasharray="5 4"/>`;
  }
  return o + '</svg></div>';
}

function bindCharts() {
  document.querySelectorAll('.chart-wrap').forEach(wrap => {
    const tip = wrap.querySelector('.ch-tip');
    wrap.querySelectorAll('rect[data-tip]').forEach(r => {
      r.onmouseenter = () => { tip.textContent = r.dataset.tip; tip.style.opacity = '1'; };
      r.onmousemove = e => {
        const rect = wrap.getBoundingClientRect();
        tip.style.left = Math.min(rect.width - 150, Math.max(0, e.clientX - rect.left + 10)) + 'px';
        tip.style.top = Math.max(0, e.clientY - rect.top - 32) + 'px';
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
      <div><b>Transfer: ${esc(walletName(t.walletId))} → ${esc(walletName(t.toWalletId))}</b>
      <small>${t.date} · Antar-Dompet${t.note ? ' · ' + esc(t.note) : ''}</small></div>
      <b class=b>${rp(t.amount)}</b>
      ${act ? `<span><button class="ghost sm" onclick="delTx('${t.id}')">Hapus</button></span>` : ''}
    </div>`;
  }
  const wBadge = S.wallets.length > 1 ? ` · ${esc(walletName(t.walletId))}` : '';
  return `<div class=row2>
    <div><b>${esc(t.name)}</b>
    <small>${t.date} · ${esc(t.cat)}${wBadge}${t.note ? ' · ' + esc(t.note) : ''}</small></div>
    <b class="${t.type === 'in' ? 'g' : 'r'}">${t.type === 'in' ? '+' : '-'}${rp(t.amount)}</b>
    ${act && !t.src ? `<span><button class="ghost sm" onclick="editTx('${t.id}')">Ubah</button> <button class="ghost sm" onclick="delTx('${t.id}')">Hapus</button></span>` : ''}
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
    if (o.walletId === o.toWalletId) return toast('Dompet asal dan tujuan tidak boleh sama');
    S.tx.push({ id: uid(), type: 'transfer', name: 'Transfer Saldo', cat: 'Transfer', ...o });
    toast('Transfer saldo berhasil');
  });
};

const editTx = id => {
  const t = S.tx.find(x => x.id === id);
  form('Ubah Transaksi', txF(), { walletId: defaultWalletId(), ...t }, o => Object.assign(t, o));
};

const delTx = id => {
  if (confirm('Hapus transaksi ini?')) {
    S.tx = S.tx.filter(x => x.id !== id);
    save();
    render();
    toast('Transaksi dihapus');
  }
};

function txList() {
  const q = ($('#fq')?.value || '').toLowerCase();
  const c = $('#fc')?.value || '';
  const w = $('#fw')?.value || '';
  const a = $('#fa')?.value || '';
  const b = $('#fb')?.value || '';
  const l = sorted().filter(t =>
    (!q || (t.name + ' ' + (t.note || '') + ' ' + t.cat).toLowerCase().includes(q)) &&
    (!c || t.cat === c) &&
    (!w || (t.walletId || defaultWalletId()) === w || t.toWalletId === w) &&
    (!a || t.date >= a) &&
    (!b || t.date <= b)
  );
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

/* ====== Modul Freelance Desain Grafis & Generator Invoice ====== */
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
  syncPay(p);
}

const addPr = () => form('Proyek Desain Baru', prF(), {
  type: Object.keys(RATES)[0], qty: 1, customPrice: 0, dp: 0, hours: 3,
  walletId: defaultWalletId(), start: today(), status: STATUS[0]
}, o => { const p = { id: uid() }; prSave(p, o); S.projects.push(p); toast('Proyek ditambahkan'); }, true);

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
  if (i === 4) toast('Status Lunas! Pemasukan otomatis ditambahkan ke saldo.');
};

function showInvoice(id) {
  const p = S.projects.find(x => x.id === id);
  if (!p) return;
  const paid = p.status === 4 ? p.value : (Number(p.dp) || 0);
  const due = Math.max(0, p.value - paid);
  const d = $('#dlg');
  d.className = 'wide';
  d.innerHTML = `
    <div class="invoice-box">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #14213d;padding-bottom:12px">
        <div>
          <h2 style="margin:0;color:#14213d">${esc(S.profile.name || 'Studio Desain Grafis')}</h2>
          <small style="color:#64748b">${esc(S.profile.city || '')} ${S.profile.phone ? '· ' + esc(S.profile.phone) : ''}</small>
        </div>
        <div style="text-align:right">
          <b style="font-size:18px;letter-spacing:1px">INVOICE</b>
          <small style="color:#64748b">#INV-${p.id.toUpperCase()}<br>Tanggal: ${today()}</small>
        </div>
      </div>
      <div style="margin:14px 0">
        <small style="color:#64748b">Ditagihkan Kepada:</small>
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
      <div style="margin-top:18px;padding-top:10px;border-top:1px dashed #cbd5e1;font-size:12px;color:#64748b">
        Pembayaran via: <b>${esc(walletName(p.walletId))}</b> · Status: <b>${p.status === 4 ? 'LUNAS' : 'BELUM LUNAS'}</b>
      </div>
    </div>
    <div class="row no-print">
      <button type="button" class="ghost" onclick="dlg.close()">Tutup</button>
      <button type="button" class="pri" onclick="window.print()">Cetak / Simpan PDF</button>
    </div>`;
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
  render();
}

/* ====== Modul Tabungan & Dana Darurat (Terintegrasi dengan Dompet) ====== */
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

/* ====== Laporan & Ekspor CSV/JSON ====== */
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
        S = Object.assign(def(), d);
        save();
        render();
        toast('Data berhasil dipulihkan');
      }
    } catch (x) { toast('File JSON tidak valid'); }
  };
  r.readAsText(f);
}

function resetData() {
  if (confirm('Hapus SEMUA data dan kembali ke pengaturan awal?')) {
    localStorage.removeItem(KEY);
    localStorage.removeItem(LEGACY_KEY);
    S = def();
    render();
    toast('Semua data direset');
  }
}

/* ====== Command Palette Cepat (Ctrl+K / /) ====== */
function openQuickCmd() {
  const d = $('#dlg');
  d.className = '';
  d.innerHTML = `
    <h3>Aksi Cepat (Command Palette)</h3>
    <div style="display:grid;gap:8px">
      <button class=pri onclick="dlg.close();addTx('out')">+ Catat Pengeluaran Baru</button>
      <button class=pri onclick="dlg.close();addTx('in')">+ Catat Pemasukan Baru</button>
      <button class=ghost onclick="dlg.close();transferTx()">⇄ Transfer Antar-Dompet</button>
      <button class=ghost onclick="dlg.close();addPr()">+ Tambah Proyek Freelance</button>
      <button class=ghost onclick="dlg.close();addVisit()">☕ Catat Kunjungan Warkop</button>
      <button class=ghost onclick="dlg.close();logStick()">🚬 Catat +1 Batang Rokok</button>
    </div>
    <div class=row><button class=ghost onclick="dlg.close()">Tutup (Esc)</button></div>`;
  d.showModal();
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

    return `
      <div class=topbar>
        <div>
          <h1>Dashboard Keuangan &amp; Produktivitas</h1>
          <small class=mut>Ringkasan arus kas, dompet aktif, dan target harian · ${today()}</small>
        </div>
        <div class=tools style="margin:0">
          <button class=pri onclick="addTx('out')">- Pengeluaran</button>
          <button class=pri onclick="addTx('in')">+ Pemasukan</button>
          <button class=ghost onclick="openQuickCmd()">⚡ Cepat</button>
        </div>
      </div>

      ${dueRec.length ? `<div class=card style="border-left:4px solid var(--orange)">
        <h3><span>⏰ Tagihan / Jadwal Rutin Mendekati Jatuh Tempo</span></h3>
        ${dueRec.map(r => `<div class=row2>
          <div><b>${esc(r.name)}</b><small>Jatuh tempo: ${r.nextDate} · ${rp(r.amount)} (${walletName(r.walletId)})</small></div>
          <button class="pri sm" onclick="runRec('${r.id}')">Eksekusi Sekarang</button>
        </div>`).join('')}
      </div>` : ''}

      <div class=grid>
        ${card('Total Saldo Likuid', rp(bal()), bal() >= 0 ? 'g' : 'r', `<small>Total Kekayaan (+Tabungan): ${rp(netWorth())}</small>`)}
        ${card('Pemasukan / Pengeluaran', `${rp(inc())}`, 'g', `<small class=r>Keluar: ${rp(exp())}</small>`)}
        ${card(`Anggaran (${pDays()} Hari)`, p.toFixed(0) + '%', p > 100 ? 'r' : p >= 80 ? 'o' : '', bar(p) + `<small style="margin-top:6px">Sisa ${rp(tot - sp)} dari ${rp(tot)}</small>`)}
        ${card('Proyek Freelance Aktif', rp(act.reduce((s, x) => s + (x.value - (x.dp || 0)), 0)), 'b', `<small>${act.length} proyek berjalan (sisa tagihan)</small>`)}
      </div>

      <div class=grid-2>
        <div class=card>
          <h3><span>Dompet &amp; Akun</span><button class="ghost sm" onclick="transferTx()">⇄ Transfer</button></h3>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px">
            ${S.wallets.map(w => {
              const wb = walletBal(w);
              return `<div class=wallet-card>
                <div><span class=badge>${esc(w.type)}</span><b style="display:block;margin-top:6px;font-size:13.5px">${esc(w.name)}</b></div>
                <b class="${wb >= 0 ? 'g' : 'r'}" style="font-size:16px">${rp(wb)}</b>
              </div>`;
            }).join('')}
          </div>
        </div>

        <div class=card>
          <h3><span>Analisis Kesehatan Finansial</span><span class=badge>${h.runway >= 999 ? 'Aman' : h.runway + ' Hari Runway'}</span></h3>
          <div class=health-ring>
            <div class=score-pill style="border-color:${scoreColor};color:${scoreColor}">${h.score}</div>
            <div style="flex:1">
              <b>Skor Finansial: ${h.score}/100</b>
              <small>Rata-rata belanja 14 hari: <b>${rp(h.dailyBurn)}/hari</b></small>
              <small>Rasio tabungan: <b>${h.savingsRate}%</b> · Total tabungan: <b>${rp(totalSaved())}</b></small>
            </div>
          </div>
        </div>
      </div>

      <div class=card>
        <h3><span>Transaksi Terbaru</span><button class="ghost sm" onclick="page='tx';render()">Lihat Semua →</button></h3>
        ${sorted().slice(0, 6).map(t => txRow(t)).join('') || '<p class=mut>Belum ada transaksi. Gunakan tombol + Pemasukan atau - Pengeluaran di atas.</p>'}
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
        <select id=fc onchange=txList()><option value="">Semua Kategori</option>${cats().map(c => `<option>${esc(c)}</option>`).join('')}</select>
        <select id=fw onchange=txList()><option value="">Semua Dompet</option>${S.wallets.map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>
        <input id=fa type=date onchange=txList() aria-label="Dari tanggal">
        <input id=fb type=date onchange=txList() aria-label="Sampai tanggal">
      </div>
      <div class=card id=txl></div>`;
  },

  budget() {
    const tot = sum(S.budgets);
    const sp = S.budgets.reduce((s, b) => s + spent(b.name), 0);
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
            <div><b>${esc(w.name)}</b> <span class=badge>${esc(w.type)}</span><small>Saldo awal: ${rp(w.initial)}</small></div>
            <div style="display:flex;align-items:center;gap:8px">
              <b class="${wb >= 0 ? 'g' : 'r'}">${rp(wb)}</b>
              <button class="ghost sm" onclick="editWallet('${w.id}')">Ubah</button>
              <button class="ghost sm" onclick="delWallet('${w.id}')">Hapus</button>
            </div>
          </div>`;
        }).join('')}
      </div>

      <div class=card>
        <h3><span>Alokasi Anggaran</span><small class=mut>${S.periodStart} s/d ${addD(S.periodStart, pDays() - 1)}</small></h3>
        ${S.budgets.map(b => {
          const s = spent(b.name);
          const p = b.amount ? (s / b.amount) * 100 : 0;
          const badge = s > b.amount ? '<span class="badge r">Melebihi batas</span>' : p >= 80 ? '<span class="badge o">Hampir habis</span>' : '';
          return `<div class=row2>
            <div style="flex:1;min-width:200px">
              <b>${esc(b.name)}</b> ${badge}
              <small>Terpakai ${rp(s)} dari ${rp(b.amount)} · sisa ${rp(b.amount - s)}</small>
              ${bar(p)}
            </div>
            <span>
              <button class="ghost sm" onclick="editBud('${b.id}')">Ubah</button>
              <button class="ghost sm" onclick="delBud('${b.id}')">Hapus</button>
            </span>
          </div>`;
        }).join('') || '<p class=mut>Belum ada kategori anggaran.</p>'}
        <div class=row2 style="margin-top:8px"><b>Total Anggaran: ${rp(tot)}</b><b>Sisa Total: ${rp(tot - sp)}</b></div>
      </div>

      <div class=card>
        <h3><span>Transaksi Berulang (Recurring)</span><button class="ghost sm" onclick=addRec()>+ Jadwal Rutin</button></h3>
        ${S.recurring.map(r => `<div class=row2>
          <div><b>${esc(r.name)}</b> <span class=badge>${r.type === 'in' ? 'Pemasukan' : 'Pengeluaran'} · Tiap ${r.cycleDays} hari</span>
          <small>Berikutnya: ${r.nextDate} · ${rp(r.amount)} (${walletName(r.walletId)})</small></div>
          <span>
            <button class="pri sm" onclick="runRec('${r.id}')">Catat Sekarang</button>
            <button class="ghost sm" onclick="delRec('${r.id}')">Hapus</button>
          </span>
        </div>`).join('') || '<p class=mut>Belum ada jadwal rutin.</p>'}
      </div>`;
  },

  work() {
    const act = S.projects.filter(p => p.status < 4);
    const rec = S.projects.filter(p => p.status === 4);
    const totalHours = S.projects.reduce((s, p) => s + (Number(p.hours) || 0), 0);
    const totalAllVal = S.projects.reduce((s, p) => s + (Number(p.value) || 0), 0);
    const avgHourly = totalHours > 0 ? totalAllVal / totalHours : 0;

    return `
      <div class=topbar>
        <h1>Freelance Desain Grafis</h1>
        <button class=pri onclick=addPr()>+ Proyek Baru</button>
      </div>
      <div class=grid>
        ${card('Piutang Proyek Aktif', rp(act.reduce((s, p) => s + (p.value - (p.dp || 0)), 0)), 'o', `<small>${act.length} proyek belum lunas</small>`)}
        ${card('Pendapatan Lunas', rp(rec.reduce((s, p) => s + p.value, 0)), 'g', `<small>${rec.length} proyek selesai dibayar</small>`)}
        ${card('Efektivitas Tarif / Jam', rp(avgHourly) + '/jam', 'b', `<small>Total ${totalHours} jam kerja tercatat</small>`)}
      </div>
      ${S.projects.map(p => {
        const rateHr = p.hours > 0 ? p.value / p.hours : 0;
        const overdue = p.status < 4 && p.deadline && p.deadline < today();
        return `<div class=card>
          <div class=row2>
            <div>
              <b>${esc(p.name)}</b> ${overdue ? '<span class="badge r">Deadline Lewat</span>' : ''}
              <small>${esc(p.client || 'Klien Umum')} · ${esc(p.type)} (×${p.qty}) · Mulai ${p.start}${p.deadline ? ' · Deadline ' + p.deadline : ''}</small>
              <small>Estimasi: ${p.hours || 0} jam (${rp(rateHr)}/jam)${p.dp > 0 ? ` · DP diterima: ${rp(p.dp)}` : ''} · Akun: ${esc(walletName(p.walletId))}</small>
            </div>
            <b style="font-size:18px">${rp(p.value)}</b>
          </div>
          <div class=row2>
            <select style="width:auto" onchange="setSt('${p.id}',this.selectedIndex)" aria-label="Status">${STATUS.map((s, i) => `<option${i === p.status ? ' selected' : ''}>${s}</option>`).join('')}</select>
            <span class="badge ${p.status === 4 ? 'g' : p.dp > 0 ? 'b' : 'o'}">${p.status === 4 ? 'Lunas' : p.dp > 0 ? 'DP Masuk' : 'Belum Dibayar'}</span>
            <span>
              <button class="ghost sm" onclick="showInvoice('${p.id}')">🧾 Invoice</button>
              <button class="ghost sm" onclick="editPr('${p.id}')">Ubah</button>
              <button class="ghost sm" onclick="delPr('${p.id}')">Hapus</button>
            </span>
          </div>
        </div>`;
      }).join('') || '<div class=card><p class=mut>Belum ada proyek desain. Klik "+ Proyek Baru" untuk memulai.</p></div>'}`;
  },

  cafe() {
    const w = S.warkop;
    const n = w.visits.length;
    const tot = w.planned * w.cost;
    const actualSpent = w.visits.reduce((s, v) => s + (Number(v.cost) ?? w.cost), 0);
    const totalMin = w.visits.reduce((s, v) => s + (Number(v.min) || 0), 0);

    return `
      <div class=topbar>
        <h1>Produktivitas &amp; Anggaran Warkop</h1>
        <div class=tools style="margin:0">
          <button class=pri onclick=addVisit()>+ Catat Kunjungan</button>
          <button class=ghost onclick=setWk()>Atur Rencana</button>
        </div>
      </div>
      <div class=grid>
        ${card('Anggaran Warkop', rp(tot), '', `<small>Target ${w.planned}× @ ${rp(w.cost)}</small>`)}
        ${card('Frekuensi Kunjungan', `${n} / ${w.planned} kali`, n > w.planned ? 'o' : 'g')}
        ${card('Biaya Terpakai', rp(actualSpent), actualSpent > tot ? 'r' : '', `<small>Sisa anggaran: ${rp(tot - actualSpent)}</small>`)}
        ${card('Total Fokus Kerja', (totalMin / 60).toFixed(1) + ' Jam', 'b', `<small>${totalMin} menit produktif</small>`)}
      </div>
      <div class=card>
        <h3>Riwayat Kunjungan &amp; Hasil Kerja</h3>
        ${[...w.visits].sort((a, b) => b.date.localeCompare(a.date)).map(v => `<div class=row2>
          <div><b>${esc(v.work)}</b><small>${v.date} · Fokus ${v.min} menit · Biaya ${rp(v.cost ?? w.cost)}</small></div>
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
    const td = dayCnt(t);
    const ok = s.delays.filter(d => d.ok).length;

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
        ${card('7 Hari Terakhir', wk + ' batang', wk > s.target * 7 ? 'o' : '', `<small>Batas mingguan ≤ ${s.target * 7} batang</small>`)}
        ${card('Estimasi Pengeluaran', rp(total * perStick()), 'r', `<small>Total ${total} batang tercatat</small>`)}
        ${card('Estimasi Uang Dihemat', rp(saved), 'g', `<small>Vs kebiasaan awal ${s.base} btg/hari · ${ok}× tunda sukses</small>`)}
      </div>
      ${td > s.target ? '<div class=card style="border-left:4px solid var(--orange)"><b class=o>Hari ini sudah melewati batas target harian.</b><small>Tidak masalah. Gunakan timer di bawah untuk menunda dorongan berikutnya.</small></div>' : ''}
      <div class=card>
        <h3>Grafik Konsumsi 14 Hari Terakhir</h3>
        ${chart(days, [{ v: days.map(dayCnt), c: '#3b82f6', label: 'Batang' }], s.target, false)}
        <small class=mut>Garis putus-putus oranye menunjukkan target maksimal harian (${s.target} batang).</small>
      </div>
      <div class=card>
        <h3>Timer Tunda Keinginan (Urge Surfing)</h3>
        ${T.iv
          ? `<div class=timer id=tm></div><div class=tools style="justify-content:center"><button class=pri onclick="endT(true)">Berhasil Melewatinya</button><button class=ghost onclick="endT(false)">Tetap Merokok</button></div>`
          : `<div class=chips>${[5, 10, 15, 20].map(m => `<button class=pri onclick=startT(${m})>Tunda ${m} Menit</button>`).join('')}</div>`}
        <p class=mut style="margin-top:12px">Aktivitas pengganti sambil menunggu timer selesai:</p>
        <ul style="margin:6px 0 0;padding-left:20px;color:var(--muted)">${ALT.map(a => `<li>${a}</li>`).join('')}</ul>
      </div>
      <div class=card>
        <h3>Log Konsumsi Terbaru</h3>
        ${[...s.logs].sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''))).slice(0, 8).map(l => `<div class=row2>
          <span>${l.date}${l.time ? ' pukul ' + l.time : ''} · <b>${l.count} batang</b> (${rp(l.count * perStick())})</span>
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
        ${card('Total Dana Tersimpan', rp(totalSaved()), 'g', `<small>Tersebar di ${S.saving.length} pos tabungan</small>`)}
        ${card('Total Kekayaan Bersih', rp(netWorth()), 'b', `<small>Saldo Dompet (${rp(bal())}) + Tabungan</small>`)}
      </div>
      ${S.saving.map(s => {
        const p = s.target ? Math.min(100, (s.saved / s.target) * 100) : 0;
        const rem = Math.max(0, s.target - s.saved);
        let dailyNeed = '';
        if (s.deadline && rem > 0) {
          const daysLeft = diffD(today(), s.deadline);
          if (daysLeft > 0) dailyNeed = ` · Perlu ${rp(rem / daysLeft)}/hari`;
        }
        return `<div class=card>
          <div class=row2>
            <div>
              <b>${esc(s.name)}</b>
              <small>${s.target ? 'Target ' + rp(s.target) : 'Belum ada nominal target'}${s.deadline ? ' · Deadline ' + s.deadline + dailyNeed : ''}</small>
            </div>
            <b style="font-size:18px">${rp(s.saved)} <span class=badge>${p.toFixed(0)}%</span></b>
          </div>
          ${bar(p)}
          <div class=tools style="margin-top:14px">
            <button class="pri sm" onclick="depSv('${s.id}')">+ Setor Dana</button>
            <button class="ghost sm" onclick="wdSv('${s.id}')">- Cairkan</button>
            <button class="ghost sm" onclick="editSv('${s.id}')">Ubah</button>
            <button class="ghost sm" onclick="delSv('${s.id}')">Hapus</button>
          </div>
          ${s.hist.length ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border)">${[...s.hist].reverse().slice(0, 3).map(h => `<small>${h.date} · <span class="${h.amount >= 0 ? 'g' : 'r'}">${h.amount >= 0 ? '+' : ''}${rp(h.amount)}</span></small>`).join('')}</div>` : ''}
        </div>`;
      }).join('')}`;
  },

  report() {
    const t = today();
    let a, b;
    if (R.m === 'week') { a = addD(t, -6); b = t; }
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

    return `
      <div class=topbar>
        <h1>Laporan &amp; Analitik Keuangan</h1>
        <div class=tools style="margin:0">
          <select onchange="R.m=this.value;render()" aria-label="Periode">
            <option value=week${R.m === 'week' ? ' selected' : ''}>7 Hari Terakhir</option>
            <option value=month${R.m === 'month' ? ' selected' : ''}>Bulan Ini</option>
            <option value=custom${R.m === 'custom' ? ' selected' : ''}>Rentang Khusus</option>
          </select>
          ${R.m === 'custom' ? `<input type=date value="${a}" onchange="R.a=this.value;render()"><input type=date value="${b}" onchange="R.b=this.value;render()">` : ''}
        </div>
      </div>
      <p class=mut style="margin-top:-10px;margin-bottom:16px">Periode laporan: ${a} s/d ${b}</p>
      <div class=grid>
        ${card('Total Pemasukan', rp(sum(I)), 'g')}
        ${card('Total Pengeluaran', rp(sum(O)), 'r')}
        ${card('Arus Kas Bersih', rp(net), net >= 0 ? 'g' : 'r')}
        ${card('Pendapatan Freelance', rp(fl), 'b')}
      </div>
      <div class=card>
        <h3>Arus Kas Harian (Pemasukan vs Pengeluaran)</h3>
        ${chart(days, [{ v: days.map(d => ds(I, d)), c: '#16a34a', label: 'Masuk' }, { v: days.map(d => ds(O, d)), c: '#dc2626', label: 'Keluar' }], 0, true)}
        <small class=mut>Arahkan kursor / sentuh batang grafik untuk melihat detail nominal harian.</small>
      </div>
      <div class=card>
        <h3>Distribusi Pengeluaran per Kategori</h3>
        ${ent.map(([k, v]) => {
          const pct = (v / totOut) * 100;
          return `<div class=row2 style="display:block">
            <div class=row2 style="border:0;padding:0"><span><b>${esc(k)}</b> <small style="display:inline">(${pct.toFixed(1)}%)</small></span><b>${rp(v)}</b></div>
            ${bar(pct, 'b')}
          </div>`;
        }).join('') || '<p class=mut>Belum ada pengeluaran pada periode ini.</p>'}
      </div>
      <div class=card>
        <h3>Ringkasan Eksekutif</h3>
        <p style="margin:0">Pada periode <b>${a}</b> hingga <b>${b}</b>, total pemasukan tercatat sebesar <b class=g>${rp(sum(I))}</b> dan pengeluaran <b class=r>${rp(sum(O))}</b>, menghasilkan <b>${net >= 0 ? 'surplus' : 'defisit'} ${rp(Math.abs(net))}</b>.${ent[0] ? ` Pos pengeluaran terbesar berada pada kategori <b>${esc(ent[0][0])}</b> (${rp(ent[0][1])}).` : ''}</p>
      </div>`;
  },

  data() {
    return `
      <h1>Pengaturan Profil &amp; Manajemen Data</h1>
      <div class=card>
        <h3>Identitas Studio / Freelancer (Untuk Invoice)</h3>
        <div class=form-grid>
          <label>Nama Usaha / Freelancer<input value="${esc(S.profile?.name || '')}" onchange="S.profile.name=this.value;save();toast('Profil disimpan')"></label>
          <label>Kota<input value="${esc(S.profile?.city || '')}" onchange="S.profile.city=this.value;save();toast('Profil disimpan')"></label>
          <label>Kontak / WhatsApp<input value="${esc(S.profile?.phone || '')}" onchange="S.profile.phone=this.value;save();toast('Profil disimpan')"></label>
        </div>
      </div>
      <div class=card>
        <h3>Cadangkan, Ekspor &amp; Pulihkan Data</h3>
        <p class=mut style="margin-bottom:14px">Seluruh data tersimpan secara lokal di browser Anda (LocalStorage). Gunakan ekspor CSV untuk membuka data di Excel/Google Sheets, atau JSON untuk cadangan penuh.</p>
        <div class=tools>
          <button class=pri onclick=exportData()>💾 Ekspor Backup (JSON)</button>
          <button class=pri onclick=exportCSV()>📊 Ekspor Transaksi (CSV / Excel)</button>
          <label class=ghost style="cursor:pointer;margin:0;width:auto">📂 Impor Backup JSON<input type=file accept=".json,application/json" hidden onchange=importData(event)></label>
          <button class=ghost style="color:var(--red)" onclick=resetData()>🗑️ Reset Semua Data</button>
        </div>
      </div>`;
  }
};

/* ====== Navigasi, Tema Gelap & Pintasan Keyboard ====== */
const IC = {
  dash: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  tx: 'M7 7h13M7 7l3-3M7 7l3 3M17 17H4M17 17l-3-3M17 17l-3 3',
  budget: 'M12 3a9 9 0 1 0 9 9h-9z',
  work: 'M3 8h18v12H3zM9 8V5h6v3',
  cafe: 'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h2a2 2 0 0 1 0 4h-2',
  smoke: 'M3 15h14v4H3zM19 15v4M21 15v4M18 4c-2 2 2 3 0 5',
  save: 'M5 12a7 6 0 0 1 14 0v3l-2 3H7l-2-3z',
  report: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  data: 'M4 6c0-2 16-2 16 0v12c0 2-16 2-16 0zM4 12c0 2 16 2 16 0'
};
const NAV = [
  ['dash', 'Dashboard'],
  ['tx', 'Transaksi'],
  ['budget', 'Dompet & Anggaran'],
  ['work', 'Freelance'],
  ['cafe', 'Warkop'],
  ['smoke', 'Rokok'],
  ['save', 'Tabungan'],
  ['report', 'Laporan'],
  ['data', 'Data & Profil']
];

function toggleDark() {
  S.dark = !S.dark;
  document.body.classList.toggle('dark', S.dark);
  save();
  renderNav();
}

function renderNav() {
  $('#nav').innerHTML = `
    <div class=brand>
      <div><h2>Finance &amp; Work</h2><span>PRO WORKSPACE</span></div>
    </div>
    ${NAV.map(([k, l]) => `<button data-p="${k}" class="${page === k ? 'on' : ''}"><svg viewBox="0 0 24 24"><path d="${IC[k]}"/></svg>${l}</button>`).join('')}
    <div class=nav-foot>
      <button onclick="openQuickCmd()"><svg viewBox="0 0 24 24"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>Aksi Cepat <span class=kbd>Ctrl+K</span></button>
      <button onclick="toggleDark()"><svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>${S.dark ? 'Mode Terang' : 'Mode Gelap'}</button>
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
  }
});

function render() {
  document.body.classList.toggle('dark', !!S.dark);
  renderNav();
  $('#main').innerHTML = pg[page]();
  if (page === 'tx') txList();
  if (T.iv) tick();
  bindCharts();
}

syncWarkopBudget();
save();
setRemind();
render();