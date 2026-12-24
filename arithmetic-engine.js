/* Shared runtime arithmetic engine: browser global and Node test entry point. */
(function (root) {
  'use strict';
  const OPS = ['+', '-', '*', '/'];
  const SYMBOLS = { '+': '+', '-': '−', '*': '×', '/': '÷', factor: 'Faktor prima' };
  const MAX_DIGITS = 6;
  const isFactor = c => c.operations.length === 1 && c.operations[0] === 'factor';
  const DEFAULTS = { operations: [...OPS], left: [1, 9], right: [1, 9], duration: 60, negatives: false, division: 'integer' };
  function config(input = DEFAULTS) {
    if (!Number.isInteger(input.duration) || input.duration < 10 || input.duration > 1800) throw new Error('Durasi harus 10–1800 detik.');
    if (Array.isArray(input.operations) && isFactor(input)) {
      const d = input.digits;
      if (!Array.isArray(d) || d.length !== 2 || !d.every(n => Number.isInteger(n) && n >= 1 && n <= MAX_DIGITS) || d[0] > d[1]) {
        throw new Error(`Pilih 1–${MAX_DIGITS} digit. Minimum tidak boleh melebihi maksimum.`);
      }
      return { operations: ['factor'], digits: [...d], includePrimes: input.includePrimes === true, duration: input.duration };
    }
    const range = value => Array.isArray(value) && value.length === 2 && value.every(n => Number.isInteger(n) && n >= 0 && n <= 99) && value[0] <= value[1];
    if (!Array.isArray(input.operations) || !input.operations.length || input.operations.some(op => !OPS.includes(op))) throw new Error('Pilih minimal satu operasi.');
    if (!range(input.left) || !range(input.right)) throw new Error('Rentang angka harus bilangan bulat 0–99, minimum tidak melebihi maksimum.');
    if (typeof input.negatives !== 'boolean' || !['integer', 'decimal'].includes(input.division)) throw new Error('Pengaturan hasil tidak valid.');
    return { operations: OPS.filter(op => input.operations.includes(op)), left: [...input.left], right: [...input.right], duration: input.duration, negatives: input.negatives, division: input.division };
  }
  // A one-number school arithmetic question. Keep the divisor out of the prompt and saved state.
  function quotient(n) {
    if (!Number.isInteger(n) || n < 2 || n >= 10 ** MAX_DIGITS) return NaN;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) return n / d;
    return 1;
  }
  function answer(a, b, op) {
    if (op === 'factor') return quotient(a) * 100;
    if (op === '+') return (a + b) * 100;
    if (op === '-') return (a - b) * 100;
    if (op === '*') return a * b * 100;
    return b ? a * 100 / b : NaN;
  }
  // Preserve doubles and squares. For custom ranges, relax the exclusions
  // only as far as necessary to keep each requested operation playable.
  function practicePairs(pairs, op) {
    const distinct = op === '/' || op === '-' ? pairs.filter(([a, b]) => a !== b) : pairs;
    if (!distinct.length) return pairs;
    const varied = list => list.some(pair => answer(...pair, op) !== answer(...list[0], op));
    const nonzero = distinct.filter(([a, b]) => a && b);
    if (op === '*' || op === '/') {
      const useful = nonzero.filter(([a, b]) => b > 1 && (op === '/' || a > 1));
      if (varied(useful)) return useful;
    }
    return varied(nonzero) ? nonzero : distinct;
  }
  function pools(c, version = 2) {
    const result = {};
    if (isFactor(c)) return result;
    for (const op of c.operations) {
      const pairs = [];
      for (let a = c.left[0]; a <= c.left[1]; a++) {
        for (let b = c.right[0]; b <= c.right[1]; b++) {
          if (op === '-' && !c.negatives && a < b) continue;
          if (op === '/' && (!b || (c.division === 'integer' ? a % b !== 0 : (a * 100) % b !== 0))) continue;
          pairs.push([a, b]);
        }
      }
      if (!pairs.length) throw new Error(`Tidak ada soal ${SYMBOLS[op]} untuk rentang ini. ${op === '/' ? 'Ubah rentang atau pilih pembagian desimal.' : 'Ubah rentang atau izinkan hasil negatif.'}`);
      result[op] = version === 1 ? pairs : practicePairs(pairs, op);
    }
    return result;
  }
  // A seeded shuffle lets reload reconstruct a deck without storing thousands of pairs.
  function random(state) {
    state.seed = (state.seed + 0x6D2B79F5) >>> 0;
    let t = state.seed;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  function shuffle(values, state) {
    for (let i = values.length - 1; i > 0; i--) {
      const j = Math.floor(random(state) * (i + 1));
      [values[i], values[j]] = [values[j], values[i]];
    }
    return values;
  }
  function rotation(c) {
    if (!isFactor(c)) return [...c.operations];
    const [min, max] = c.digits;
    return Array.from({ length: max - min + 1 }, (_, i) => min + i);
  }
  function nextNumber(s, digits) {
    const low = Math.max(2, 10 ** (digits - 1)), size = 10 ** digits - low;
    const recent = s.attempts.slice(digits === 1 ? -2 : -10);
    // Retry random draws so rejecting a prime doesn't always favour the next even number.
    const start = Math.floor(random(s) * size);
    for (let i = -12; i < size; i++) {
      const n = low + (i < 0 ? Math.floor(random(s) * size) : (start + i) % size);
      if (recent.some(q => q.a === n)) continue;
      const value = quotient(n);
      if ((s.config.includePrimes || value > 1) && value * 100 !== recent.at(-1)?.expected) return n;
    }
    throw new Error('Tidak ada angka yang sesuai.');
  }
  // Shuffle pairs within each exact answer. Open with one of each answer
  // when enough pairs remain to keep the rest of the deck interleaved.
  function balancedOrder(pairs, op, rng) {
    const groups = new Map();
    for (const pair of pairs) {
      const value = answer(...pair, op);
      if (!groups.has(value)) groups.set(value, []);
      groups.get(value).push(pair);
    }
    const buckets = shuffle([...groups.values()], rng);
    for (const bucket of buckets) shuffle(bucket, rng);
    let largest = Math.max(...buckets.map(bucket => bucket.length));
    if (largest === 1) return buckets.flat();
    const order = [];
    if (pairs.length - buckets.length >= 2 * (largest - 1)) {
      for (const bucket of buckets) order.push(bucket.pop());
      largest--;
    }
    // Deal cyclically into as many rounds as the largest bucket. Each
    // answer occurs at most once per round, even for very skewed pools.
    const rounds = Array.from({ length: largest }, () => []);
    let i = 0;
    for (const bucket of buckets) {
      for (const pair of bucket) rounds[i++ % largest].push(pair);
    }
    for (const round of shuffle(rounds, rng)) order.push(...shuffle(round, rng));
    return order;
  }
  function remainingDeck(s, op, pairs, deck) {
    const rng = { seed: deck.seed };
    if (s.version === 1) return shuffle([...pairs], rng).slice(deck.cursor).reverse();
    const order = balancedOrder(pairs, op, rng);
    if (!deck.cursor) return order.reverse();
    // A conflicting answer may have been deferred. Rebuild only the
    // unused pairs, in their original order, using the saved attempts.
    const used = new Set();
    for (let i = s.attempts.length - 1; i >= 0 && used.size < deck.cursor; i--) {
      const q = s.attempts[i];
      if (q.op === op) used.add(q.a * 100 + q.b);
    }
    return order.filter(([a, b]) => !used.has(a * 100 + b)).reverse();
  }
  function freshSeed() {
    return root.crypto?.getRandomValues ? root.crypto.getRandomValues(new Uint32Array(1))[0] : Math.floor(Math.random() * 4294967296);
  }
  function parseAnswer(text) {
    const value = String(text).trim();
    if (!/^-?\d{1,6}(?:[.,]\d{1,2})?$/.test(value)) return null;
    const [whole, fraction = ''] = value.replace(',', '.').replace('-', '').split('.');
    return (value.startsWith('-') ? -1 : 1) * (Number(whole) * 100 + Number(fraction.padEnd(2, '0')));
  }
  function format(value) {
    return (value / 100).toLocaleString('id-ID', { useGrouping: false, maximumFractionDigits: 2 });
  }
  function expression(q) { return q.op === 'factor' ? String(q.a) : `${q.a} ${SYMBOLS[q.op]} ${q.b}`; }
  function signature(c) {
    const n = config(c);
    if (isFactor(n)) return JSON.stringify(n);
    // Irrelevant toggles do not split records for addition-only sessions, for example.
    if (!n.operations.includes('-')) n.negatives = false;
    if (!n.operations.includes('/')) n.division = 'integer';
    return JSON.stringify(n);
  }
  class Session {
    constructor(input = DEFAULTS, now = Date.now(), seed = freshSeed()) {
      const c = config(input);
      this.pools = pools(c);
      this.cache = {};
      this.state = { version: 2, config: c, id: `${now}-${seed}-${freshSeed()}`, startedAt: now, deadline: now + c.duration * 1000, seed: seed >>> 0, decks: {}, bag: [], attempts: [], current: null, questionStarted: now, finished: false, endedAt: null };
      this.next(now);
    }
    next(now) {
      const s = this.state;
      if (!s.bag.length) s.bag = shuffle(rotation(s.config), s);
      if (isFactor(s.config)) {
        s.current = { a: nextNumber(s, s.bag.pop()), op: 'factor', id: s.attempts.length + 1 };
        s.questionStarted = now;
        return;
      }
      const op = s.bag.pop();
      let deck = s.decks[op];
      if (!deck || deck.cursor >= this.pools[op].length) {
        deck = s.decks[op] = { seed: Math.floor(random(s) * 4294967296), cursor: 0 };
        delete this.cache[op];
      }
      const pending = this.cache[op] ??= remainingDeck(s, op, this.pools[op], deck);
      const previous = s.attempts.at(-1);
      let index = pending.length - 1;
      if (s.version === 2 && previous) {
        // Also check across operation changes and reshuffles. Keep skipped
        // pairs in place so a reload can recover the order from the seed.
        while (index >= 0 && answer(...pending[index], op) === previous.expected) index--;
        if (index < 0) index = pending.length - 1;
      }
      const [a, b] = pending.splice(index, 1)[0];
      deck.cursor++;
      s.current = { a, b, op, id: s.attempts.length + 1 };
      s.questionStarted = now;
    }
    tick(now = Date.now()) {
      if (!this.state.finished && now >= this.state.deadline) this.finish(this.state.deadline);
      return this.state.finished;
    }
    submit(text, now = Date.now(), questionId = this.state.current.id) {
      return this.record(text, false, now, questionId);
    }
    skip(now = Date.now(), questionId = this.state.current.id) { return this.record(null, true, now, questionId); }
    record(text, skipped, now, questionId) {
      const s = this.state;
      if (this.tick(now) || questionId !== s.current.id) return { accepted: false };
      if (!skipped && isFactor(s.config) && !/^\d{1,6}$/.test(String(text).trim())) {
        return { accepted: false, error: 'Ketik hasil bagi berupa bilangan bulat.' };
      }
      const value = skipped ? null : parseAnswer(text);
      if (!skipped && value === null) return { accepted: false, error: 'Masukkan angka; maksimal dua angka di belakang koma.' };
      const q = s.current;
      const expected = answer(q.a, q.b, q.op);
      const result = { ...q, value, expected, skipped, correct: !skipped && value === expected, ms: Math.max(0, now - s.questionStarted) };
      s.attempts.push(result);
      this.next(now);
      return { accepted: true, result };
    }
    finish(now = Date.now()) {
      if (!this.state.finished) {
        this.state.endedAt = Math.max(this.state.startedAt, Math.min(now, this.state.deadline));
        this.state.finished = true;
      }
      return this.summary();
    }
    snapshot() { return JSON.parse(JSON.stringify(this.state)); }
    static restore(saved) {
      if (!saved || ![1, 2].includes(saved.version)) throw new Error('Sesi tersimpan tidak valid.');
      const s = JSON.parse(JSON.stringify(saved));
      s.config = config(s.config);
      const cycle = rotation(s.config);
      const finite = n => Number.isFinite(n) && n >= 0;
      if (typeof s.id !== 'string' || !finite(s.startedAt) || s.deadline !== s.startedAt + s.config.duration * 1000 || !finite(s.questionStarted) || s.questionStarted < s.startedAt || s.questionStarted > s.deadline || !Number.isInteger(s.seed) || !Array.isArray(s.attempts) || s.attempts.length > 100000 || !Array.isArray(s.bag) || s.bag.length > cycle.length || new Set(s.bag).size !== s.bag.length || s.bag.some(item => !cycle.includes(item)) || typeof s.finished !== 'boolean' || (s.finished && (!finite(s.endedAt) || s.endedAt < s.startedAt || s.endedAt > s.deadline))) throw new Error('Sesi tersimpan rusak.');
      const instance = Object.create(Session.prototype);
      instance.pools = pools(s.config, s.version);
      const validQ = q => {
        if (!q || !s.config.operations.includes(q.op) || !Number.isInteger(q.a)) return false;
        if (q.op === 'factor') return cycle.includes(String(q.a).length) && quotient(q.a) >= (s.config.includePrimes ? 1 : 2);
        return Number.isInteger(q.b) && instance.pools[q.op].some(([a, b]) => a === q.a && b === q.b);
      };
      if (!validQ(s.current) || s.current.id !== s.attempts.length + 1 || !s.decks) throw new Error('Soal tersimpan rusak.');
      for (const [op, deck] of Object.entries(s.decks)) {
        if (!instance.pools[op] || !Number.isInteger(deck.seed) || !Number.isInteger(deck.cursor) || deck.cursor < 0 || deck.cursor > instance.pools[op].length) throw new Error('Urutan soal tersimpan rusak.');
      }
      for (const a of s.attempts) {
        if (!validQ(a) || !finite(a.ms) || typeof a.skipped !== 'boolean' || a.expected !== answer(a.a, a.b, a.op) || (a.skipped ? a.value !== null : !Number.isInteger(a.value)) || a.correct !== (!a.skipped && a.value === a.expected)) throw new Error('Jawaban tersimpan rusak.');
      }
      instance.state = s;
      instance.cache = {};
      return instance;
    }
    summary(now = Date.now()) {
      const s = this.state;
      const elapsedMs = Math.max(0, (s.finished ? s.endedAt : Math.min(now, s.deadline)) - s.startedAt);
      const byOperation = Object.fromEntries(s.config.operations.map(op => [op, { answered: 0, correct: 0, skipped: 0, ms: 0 }]));
      for (const a of s.attempts) {
        const row = byOperation[a.op];
        if (a.skipped) row.skipped++;
        else { row.answered++; row.correct += Number(a.correct); row.ms += a.ms; }
      }
      const rows = Object.values(byOperation);
      const sum = key => rows.reduce((n, r) => n + r[key], 0);
      const answered = sum('answered'), correct = sum('correct');
      return { id: s.id, config: s.config, signature: signature(s.config), startedAt: s.startedAt, elapsedMs, completed: s.finished && s.endedAt === s.deadline, answered, correct, wrong: answered - correct, skipped: sum('skipped'), accuracy: answered ? correct / answered * 100 : 0, perMinute: elapsedMs ? correct * 60000 / elapsedMs : 0, averageMs: answered ? sum('ms') / answered : 0, byOperation, mistakes: s.attempts.filter(a => !a.correct).slice(-20) };
    }
  }
  function validSummary(r) {
    try {
      if (!r || r.signature !== signature(r.config) || typeof r.id !== 'string' || typeof r.completed !== 'boolean') return false;
      for (const key of ['startedAt', 'elapsedMs', 'answered', 'correct', 'wrong', 'skipped', 'accuracy', 'perMinute', 'averageMs']) if (!Number.isFinite(r[key]) || r[key] < 0) return false;
      return r.answered === r.correct + r.wrong && r.accuracy <= 100 && r.elapsedMs <= r.config.duration * 1000 && r.byOperation && Array.isArray(r.mistakes);
    } catch { return false; }
  }
  function addHistory(history, record) { return [...history.filter(r => r.id !== record.id), record].slice(-100); }
  function progress(history, c) {
    const matching = history.filter(r => r.signature === signature(c));
    const completed = matching.filter(r => r.completed);
    return { matching, completed, best: completed.length ? Math.max(...completed.map(r => r.correct)) : null };
  }
  const api = { OPS, SYMBOLS, DEFAULTS, MAX_DIGITS, isFactor, config, pools, answer, parseAnswer, format, expression, signature, Session, validSummary, addHistory, progress };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ArithmeticDrill = api;
})(globalThis);
