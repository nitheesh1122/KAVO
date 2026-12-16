#!/usr/bin/env node
/**
 * Generates the synthetic statement corpus in docs/samples/ (KAVO_SYSTEMS_DESIGN.md
 * §14 task 2). Deterministic: a fixed seed means re-running produces identical
 * files, so the committed corpus and docs/samples/manifest.json never drift.
 *
 * All data is invented. Layouts imitate common Indian bank export shapes without
 * copying any bank's real file. Run: `node scripts/generate-samples.mjs`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../docs/samples/', import.meta.url));

// ---- deterministic PRNG (mulberry32) ---------------------------------------
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- invented transactions -------------------------------------------------
// [description template, min rupees, max rupees, direction]
const SPEND = [
  ['UPI/{ref}/SWIGGY/swiggy@icici/Food order', 150, 900],
  ['UPI/{ref}/ZOMATO ORDER/zomato@hdfc/Paid', 180, 1200],
  ['POS {card} BIGBASKET BANGALORE', 600, 4500],
  ['UPI/{ref}/BLINKIT/blinkit@axis/Groceries', 200, 1500],
  ['UPI/{ref}/UBER INDIA/uber@icici/Ride', 120, 650],
  ['POS {card} HP PETROL PUMP KORAMANGALA', 500, 3000],
  ['UPI/{ref}/NAMMA METRO/bmrcl@sbi/Recharge', 200, 500],
  ['POS {card} AMAZON PAY INDIA', 300, 6000],
  ['UPI/{ref}/MYNTRA/myntra@icici/Order', 500, 3500],
  ['BESCOM ELECTRICITY BILL {ref}', 800, 2600],
  ['UPI/{ref}/AIRTEL PREPAID/airtel@ybl/Recharge', 299, 799],
  ['ACT FIBERNET BROADBAND {ref}', 700, 1200],
  ['UPI/{ref}/APOLLO PHARMACY/apollo@hdfc/Medicines', 150, 2200],
  ['UPI/{ref}/NETFLIX/netflix@icici/Subscription', 199, 649],
  ['POS {card} PVR CINEMAS FORUM MALL', 350, 1400],
  ['IRCTC TICKET BOOKING {ref}', 450, 3800],
  ['ACH/HDFC LTD HOME LOAN EMI/{ref}', 18000, 18000],
  ['NACH/ZERODHA SIP/{ref}', 5000, 5000],
  ['ATM WDL {card} MG ROAD BANGALORE', 500, 5000],
  ['UPI/{ref}/RAJU KIRANA STORE/raju.k@okaxis/Paid', 80, 900],
  ['IMPS/{ref}/RENT NOVEMBER/9876543210', 22000, 22000],
  ['CHQ PAID {ref} SCHOOL FEES', 15000, 15000],
];
const INCOME = [
  ['NEFT/{ref}/ACME TECHNOLOGIES PVT LTD/SALARY', 85000, 85000],
  ['INT CREDIT SAVINGS ACCOUNT', 120, 480],
  ['UPI/{ref}/REFUND AMAZON/amazon@apl/Refund', 300, 2500],
  ['IMPS/{ref}/FROM PRIYA S/Split dinner', 400, 1800],
];
const TRANSFER = [['NEFT/{ref}/SELF TRANSFER TO SAVINGS', 10000, 10000]];

function makeTransactions(seed, year, month, count) {
  const r = rng(seed);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const ref = () => String(Math.floor(r() * 9e11) + 1e11);
  const card = () => `XXXX${String(Math.floor(r() * 9000) + 1000)}`;
  const rupees = (min, max) => {
    const whole = min === max ? min : Math.floor(min + r() * (max - min));
    const paise = min === max ? 0 : Math.floor(r() * 100);
    return whole * 100 + paise; // integer paise — never floats
  };
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const txns = [];
  // Salary on the 1st, then a mix through the month.
  const salary = INCOME[0];
  txns.push({
    day: 1,
    description: salary[0].replace('{ref}', ref()),
    amountMinor: rupees(salary[1], salary[2]),
  });
  for (let i = 1; i < count; i++) {
    const roll = r();
    const [tpl, min, max] =
      roll < 0.12 ? pick(INCOME.slice(1)) : roll < 0.16 ? TRANSFER[0] : pick(SPEND);
    const sign = roll < 0.12 ? 1 : -1;
    txns.push({
      day: 1 + Math.floor(r() * daysInMonth),
      description: tpl.replace('{ref}', ref()).replace('{card}', card()),
      amountMinor: sign * rupees(min, max),
    });
  }
  txns.sort((a, b) => a.day - b.day);
  let balance = 4_215_050; // ₹42,150.50 opening
  return txns.map((t) => {
    balance += t.amountMinor;
    return { ...t, year, month, balanceMinor: balance };
  });
}

// ---- formatting helpers ----------------------------------------------------
const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dates = {
  'DD/MM/YY': (t) => `${pad(t.day)}/${pad(t.month)}/${String(t.year).slice(2)}`,
  'DD/MM/YYYY': (t) => `${pad(t.day)}/${pad(t.month)}/${t.year}`,
  'DD-MM-YYYY': (t) => `${pad(t.day)}-${pad(t.month)}-${t.year}`,
  'D MMM YYYY': (t) => `${t.day} ${MONTHS[t.month - 1]} ${t.year}`,
  'YYYY-MM-DD': (t) => `${t.year}-${pad(t.month)}-${pad(t.day)}`,
};
/** Paise → "1234.50" (plain) or "1,23,450.50" (Indian grouping), via string maths. */
function money(minor, indian = false) {
  const abs = Math.abs(minor);
  let whole = String(Math.floor(abs / 100));
  const paise = pad(abs % 100);
  if (indian && whole.length > 3) {
    const last3 = whole.slice(-3);
    const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    whole = `${rest},${last3}`;
  }
  return `${whole}.${paise}`;
}
const csvCell = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

// ---- layouts ----------------------------------------------------------------
const LAYOUTS = {
  /** Separate withdrawal/deposit columns, DD/MM/YY. */
  A: {
    headers: [
      'Date',
      'Narration',
      'Chq./Ref.No.',
      'Value Dt',
      'Withdrawal Amt.',
      'Deposit Amt.',
      'Closing Balance',
    ],
    mapping: {
      date: 'Date',
      description: 'Narration',
      debit: 'Withdrawal Amt.',
      credit: 'Deposit Amt.',
      balance: 'Closing Balance',
    },
    row: (t, fmt) => [
      fmt(t),
      t.description,
      String(100000 + t.day),
      fmt(t),
      t.amountMinor < 0 ? money(t.amountMinor) : '',
      t.amountMinor > 0 ? money(t.amountMinor) : '',
      money(t.balanceMinor),
    ],
  },
  /** Debit/credit columns, month-name dates, Indian digit grouping. */
  B: {
    headers: [
      'Txn Date',
      'Value Date',
      'Description',
      'Ref No./Cheque No.',
      'Debit',
      'Credit',
      'Balance',
    ],
    mapping: {
      date: 'Txn Date',
      description: 'Description',
      debit: 'Debit',
      credit: 'Credit',
      balance: 'Balance',
    },
    row: (t, fmt) => [
      fmt(t),
      fmt(t),
      t.description,
      `TXN${t.day}${Math.abs(t.amountMinor) % 997}`,
      t.amountMinor < 0 ? money(t.amountMinor, true) : '',
      t.amountMinor > 0 ? money(t.amountMinor, true) : '',
      money(t.balanceMinor, true),
    ],
  },
  /** One unsigned amount column plus a Dr/Cr indicator, DD-MM-YYYY. */
  C: {
    headers: ['Transaction Date', 'Transaction Remarks', 'Amount (INR)', 'Dr/Cr', 'Balance (INR)'],
    mapping: {
      date: 'Transaction Date',
      description: 'Transaction Remarks',
      amount: 'Amount (INR)',
      drCr: 'Dr/Cr',
      balance: 'Balance (INR)',
    },
    row: (t, fmt) => [
      fmt(t),
      t.description,
      money(t.amountMinor, true),
      t.amountMinor < 0 ? 'DR' : 'CR',
      money(t.balanceMinor, true),
    ],
  },
  /** One signed amount column, ISO dates. */
  D: {
    headers: ['Date', 'Description', 'Amount', 'Balance'],
    mapping: { date: 'Date', description: 'Description', amount: 'Amount', balance: 'Balance' },
    row: (t, fmt) => [
      fmt(t),
      t.description,
      `${t.amountMinor < 0 ? '-' : ''}${money(t.amountMinor)}`,
      money(t.balanceMinor),
    ],
  },
};

// ---- encoders ---------------------------------------------------------------
const encoders = {
  'utf-8': (s) => Buffer.from(s, 'utf8'),
  'utf-8-bom': (s) => Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(s, 'utf8')]),
  'utf-16le': (s) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(s, 'utf16le')]),
  'windows-1252': (s) => {
    // Latin-1 covers every character used here; ₹ never appears in this file.
    if ([...s].some((ch) => (ch.codePointAt(0) ?? 0) > 0xff)) {
      throw new Error('windows-1252 file contains a non-Latin-1 character');
    }
    return Buffer.from(s, 'latin1');
  },
};

// ---- the corpus --------------------------------------------------------------
const manifest = [];

function emit({ file, layout, dateFormat, encoding, txns, extraRows = [], invalid = [], notes }) {
  const L = LAYOUTS[layout];
  const rows = [L.headers, ...txns.map((t) => L.row(t, dates[dateFormat])), ...extraRows];
  writeFileSync(join(OUT, file), encoders[encoding](csv(rows)));
  manifest.push({
    file,
    layout,
    encoding,
    dateFormat,
    mapping: L.mapping,
    dataRows: txns.length + extraRows.length,
    validRows: txns.length,
    invalidRows: invalid,
    totals: {
      creditMinor: txns.filter((t) => t.amountMinor > 0).reduce((s, t) => s + t.amountMinor, 0),
      debitMinor: txns.filter((t) => t.amountMinor < 0).reduce((s, t) => s + t.amountMinor, 0),
    },
    notes,
  });
  return txns;
}

mkdirSync(OUT, { recursive: true });

const oct = makeTransactions(101, 2026, 10, 42);
emit({
  file: 'a-2026-10.csv',
  layout: 'A',
  dateFormat: 'DD/MM/YY',
  encoding: 'utf-8',
  txns: oct,
  notes: 'Baseline layout A.',
});

const nov = makeTransactions(102, 2026, 11, 30);
const overlap = [...oct.slice(-10), ...nov];
emit({
  file: 'a-2026-10-11-overlap.csv',
  layout: 'A',
  dateFormat: 'DD/MM/YY',
  encoding: 'utf-8',
  txns: overlap,
  notes:
    'Repeats the last 10 rows of a-2026-10.csv: importing both must skip exactly 10 exact duplicates.',
});

emit({
  file: 'b-2026-11.csv',
  layout: 'B',
  dateFormat: 'D MMM YYYY',
  encoding: 'utf-8-bom',
  txns: makeTransactions(201, 2026, 11, 38),
  notes: 'UTF-8 with BOM; quoted Indian-grouped amounts.',
});
emit({
  file: 'b-2026-12.csv',
  layout: 'B',
  dateFormat: 'D MMM YYYY',
  encoding: 'utf-8',
  txns: makeTransactions(202, 2026, 12, 25),
  notes: 'Same layout as b-2026-11 — the mapping cache should hit.',
});
emit({
  file: 'c-2026-11.csv',
  layout: 'C',
  dateFormat: 'DD-MM-YYYY',
  encoding: 'utf-16le',
  txns: makeTransactions(301, 2026, 11, 35),
  notes: 'UTF-16LE with BOM; unsigned amount + Dr/Cr column.',
});

const dTx = makeTransactions(401, 2026, 9, 28);
dTx[3] = { ...dTx[3], description: 'POS XXXX4411 CAFÉ COFFEE DAY JAYANAGAR' };
emit({
  file: 'd-2026-09.csv',
  layout: 'D',
  dateFormat: 'YYYY-MM-DD',
  encoding: 'windows-1252',
  txns: dTx,
  notes: 'Windows-1252 (not UTF-8): contains "CAFÉ" encoded as a single byte.',
});

// Every day ≤ 12, so DD/MM vs MM/DD cannot be proven from the data.
const amb = makeTransactions(501, 2026, 11, 20).map((t) => ({ ...t, day: ((t.day - 1) % 12) + 1 }));
amb.sort((a, b) => a.day - b.day);
emit({
  file: 'e-ambiguous-dates.csv',
  layout: 'A',
  dateFormat: 'DD/MM/YYYY',
  encoding: 'utf-8',
  txns: amb,
  notes: 'All days ≤ 12: the date order is ambiguous and must be confirmed by the user.',
});

const fTx = makeTransactions(601, 2026, 11, 18);
emit({
  file: 'f-malformed-rows.csv',
  layout: 'B',
  dateFormat: 'D MMM YYYY',
  encoding: 'utf-8',
  txns: fTx,
  extraRows: [
    ['31 Feb 2026', '31 Feb 2026', 'UPI/1/IMPOSSIBLE DATE', 'X1', '100.00', '', '1.00'],
    ['5 Nov 2026', '5 Nov 2026', 'UPI/2/NOT A NUMBER', 'X2', 'abc', '', '1.00'],
    ['6 Nov 2026', '6 Nov 2026', 'UPI/3/BOTH SIDES', 'X3', '10.00', '20.00', '1.00'],
    ['7 Nov 2026', '7 Nov 2026', 'UPI/4/NO AMOUNT', 'X4', '', '', '1.00'],
    ['8 Nov 2026', '8 Nov 2026', 'UPI/5/TOO MANY DECIMALS', 'X5', '10.505', '', '1.00'],
  ],
  invalid: [
    'INVALID_DATE',
    'INVALID_AMOUNT',
    'AMOUNT_BOTH_SIDES',
    'AMOUNT_MISSING',
    'INVALID_AMOUNT',
  ],
  notes: '18 good rows plus 5 rows that must be reported (with reasons), never silently dropped.',
});

writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Wrote ${manifest.length} statements + manifest.json to docs/samples/`);
