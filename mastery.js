'use strict';

// Keep only the evidence needed for the last five combined sessions.
// No identity, questions, images or answer keys are stored here.
const TiuMastery = (() => {
  const levels = { easy: 'Mudah', medium: 'Sedang', hard: 'Sulit' };
  const labels = {
    mastered: 'Dikuasai', fair: 'Cukup', practice: 'Perlu latihan',
    weak: 'Lemah', pending: 'Belum cukup data',
  };
  const limit = 5;
  const validTime = value => Number.isFinite(value) && value >= 0;

  function summarize(session, catalog) {
    if (!session.finished || session.settings.mode !== 'combined') throw new Error('Sesi gabungan belum selesai.');
    // Both providers qualify topics with the group. Persist the stable catalog ID
    // so a later label change or two groups named "Waktu dan pekerjaan" are safe.
    const ids = new Map(catalog.map(c => [c.group + ' · ' + c.title, c.id]));
    const items = session.questions.map((question, index) => {
      const category = ids.get(question.topic);
      const review = session.result.reviews[index];
      if (!category || review.question_id !== question.id) throw new Error('Subkategori sesi tidak dikenali.');
      const ms = session.answers[index].duration_ms;
      return { category, outcome: review.choice === null ? 'blank' : review.points === 5 ? 'right' : 'wrong',
        ms: validTime(ms) ? ms : null };
    });
    return { id: session.id, level: session.settings.difficulty, savedAt: Date.now(), items };
  }

  function read(storage, key) {
    const raw = storage.getItem(key);
    if (raw === null) return [];
    const history = JSON.parse(raw);
    if (!Array.isArray(history) || history.length > limit || !history.every(s =>
      s && typeof s.id === 'string' && Object.hasOwn(levels, s.level) &&
      Number.isFinite(new Date(s.savedAt).getTime()) && Array.isArray(s.items) &&
      s.items.length >= 1 && s.items.length <= 100 && s.items.every(item =>
        item && typeof item.category === 'string' && ['right', 'wrong', 'blank'].includes(item.outcome) &&
        (item.ms === null || validTime(item.ms))))) throw new Error('Riwayat tidak valid.');
    return history;
  }

  function save(storage, key, session, catalog) {
    const history = read(storage, key);
    if (history.some(s => s.id === session.id)) return;
    const latest = summarize(session, catalog);
    storage.setItem(key, JSON.stringify([latest, ...history].slice(0, limit)));
  }

  function median(times) {
    if (!times.length) return null;
    times.sort((a, b) => a - b);
    const mid = Math.floor(times.length / 2);
    return times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2;
  }

  function classify(total, accuracy, sessions) {
    if (total < 3) return 'pending';
    if (accuracy < 0.5) return 'weak';
    if (accuracy < 0.7) return 'practice';
    if (total >= 5 && sessions >= 3 && accuracy >= 0.85) return 'mastered';
    return 'fair';
  }

  function stats(catalog, history, level) {
    const sessions = history.filter(s => s.level === level);
    const rows = catalog.map(category => {
      const rates = [], times = [];
      let right = 0, wrong = 0, blank = 0;
      for (const session of sessions) {
        const items = session.items.filter(item => item.category === category.id);
        if (!items.length) continue;
        const before = right;
        for (const item of items) {
          if (item.outcome === 'blank') blank++;
          else if (item.outcome === 'wrong') wrong++;
          else {
            right++;
            if (validTime(item.ms)) times.push(item.ms);
          }
        }
        rates.push((right - before) / items.length);
      }
      const total = right + wrong + blank;
      const accuracy = total ? right / total : null;
      return { ...category, right, wrong, blank, total, accuracy, median: median(times),
        sessions: rates.length, trend: rates.length < 2 ? null : Math.sign(rates[0] - rates[1]),
        status: classify(total, accuracy, rates.length) };
    });
    const counts = Object.fromEntries(Object.keys(labels).map(key => [key, rows.filter(r => r.status === key).length]));
    rows.sort((a, b) => (a.accuracy ?? 2) - (b.accuracy ?? 2) || b.total - a.total || a.title.localeCompare(b.title, 'id'));
    return { rows, counts, sessions: sessions.length };
  }

  const percent = rate => rate === null ? '—' : rate.toLocaleString('id-ID', { style: 'percent', maximumFractionDigits: 1 });
  const trends = { '-1': '↓ Turun', 0: '→ Tetap', 1: '↑ Naik' };

  function dashboard(history, catalog, initialLevel, durationText) {
    const $ = id => document.getElementById(id);
    const node = (tag, value, className) => {
      const el = document.createElement(tag);
      if (value !== undefined) el.textContent = value;
      if (className) el.className = className;
      return el;
    };
    let filter = 'all';
    let data;
    const level = $('mastery-level');
    const search = $('mastery-search');
    level.value = initialLevel || history[0]?.level || 'medium';
    search.value = '';

    function renderRows() {
      const query = search.value.trim().toLowerCase();
      const rows = data.rows.filter(row => (filter === 'all' || row.status === filter) &&
        (row.group + ' ' + row.title).toLowerCase().includes(query));
      $('mastery-filter').textContent = (labels[filter] || 'Semua status') + ' · ' + rows.length + ' subkategori · Akurasi terendah dahulu';
      const container = $('mastery-rows');
      container.replaceChildren(...rows.map(row => {
        const item = node('article', undefined, 'mastery-row');
        const heading = node('div');
        heading.append(node('small', row.group), node('h3', row.title));
        const badge = node('span', labels[row.status], 'mastery-badge ' + row.status);
        const metrics = node('dl');
        for (const [title, value] of [
          ['Akurasi', percent(row.accuracy)], ['Benar', row.right], ['Salah', row.wrong], ['Kosong', row.blank],
          ['Median benar', row.median === null ? '—' : durationText(row.median)],
          ['Tren', trends[row.trend] || '—'], ['Sesi', row.sessions],
        ]) {
          const metric = node('div');
          metric.append(node('dt', title), node('dd', value));
          metrics.append(metric);
        }
        item.append(heading, badge, metrics);
        return item;
      }));
      if (!rows.length) container.append(node('p', 'Tidak ada subkategori yang cocok.'));
    }

    function refresh() {
      filter = 'all';
      data = stats(catalog, history, level.value);
      const { rows, counts, sessions } = data;
      const covered = rows.filter(row => row.total).length;
      $('mastery-total').textContent = counts.mastered + ' dari ' + rows.length + ' subkategori dikuasai';
      $('mastery-coverage').textContent = sessions
        ? covered + ' subkategori dikerjakan dalam ' + sessions + ' sesi tingkat ' + levels[level.value] + '. Pilih status untuk menyaring statistik.'
        : 'Belum ada sesi tingkat ' + levels[level.value] + '. Simpan hasil Latihan gabungan untuk mulai melihat perkembangan.';
      const bar = $('mastery-bar');
      bar.replaceChildren();
      for (const [key, count] of Object.entries(counts)) {
        // One segment per category keeps the bar proportional without inline styles.
        for (let i = 0; i < count; i++) bar.append(node('span', undefined, key));
      }
      const statuses = $('mastery-statuses');
      statuses.replaceChildren(...Object.entries({ all: 'Semua', ...labels }).map(([key, label]) => {
        const button = node('button', undefined, key);
        button.type = 'button';
        button.setAttribute('aria-pressed', String(key === filter));
        button.append(node('strong', counts[key] ?? rows.length), node('span', label));
        button.onclick = () => {
          filter = key;
          for (const other of statuses.children) other.setAttribute('aria-pressed', String(button === other));
          renderRows();
        };
        return button;
      }));
      renderRows();
    }

    const list = $('mastery-history');
    list.replaceChildren(...history.map(record => {
      const details = node('details');
      const date = new Date(record.savedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
      const right = record.items.filter(item => item.outcome === 'right').length;
      const summary = node('summary', date + ' · ' + levels[record.level] + ' · ' + right + '/' + record.items.length + ' benar');
      const entries = node('ul');
      for (const row of stats(catalog, [record], record.level).rows.filter(r => r.total)) {
        entries.append(node('li', row.group + ' · ' + row.title + ' — ' + row.right + '/' + row.total + ' benar, ' + row.blank + ' kosong'));
      }
      details.append(summary, entries);
      return details;
    }));
    if (!history.length) list.append(node('p', 'Belum ada sesi tersimpan.', 'secondary'));
    search.oninput = renderRows;
    level.onchange = refresh;
    refresh();
  }

  return { read, save, stats, dashboard, limit };
})();
if (typeof module !== 'undefined') module.exports = TiuMastery;
