const sections = ['TWK', 'TIU', 'TKP'];
const titles = ['Tes Wawasan Kebangsaan', 'Tes Intelegensia Umum', 'Tes Karakteristik Pribadi'];
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
function integer(value, min, max) { return Number.isInteger(value) && value >= min && value <= max; }
export function summary(exam) {
  return { id: exam.id, title: exam.title, description: exam.description, duration_seconds: exam.duration_seconds,
    question_count: exam.questions.length, max_score: exam.questions.length * 5,
    sections: sections.map((section, i) => ({ section, title: titles[i], count: exam.questions.filter(q => q.section === section).length })) };
}
export function view(record, now) {
  const { exam, answers } = record;
  const finished = record.finished_at !== null;
  const reviews = finished ? exam.questions.map((q, i) => ({ question_id: q.id, choice: answers[i].choice,
    points: answers[i].choice === null ? 0 : q.points[answers[i].choice], option_points: q.points,
    best_choice: q.points.indexOf(5), explanation: q.explanation, explanation_image: q.explanation_image })) : [];
  const result = finished ? {
    score: reviews.reduce((sum, r) => sum + r.points, 0), max_score: exam.questions.length * 5,
    answered: answers.filter(a => a.choice !== null).length,
    elapsed_seconds: Math.max(0, record.finished_at - record.started_at), timed_out: record.finished_at === record.deadline,
    sections: sections.map(section => {
      const indices = exam.questions.flatMap((q, i) => q.section === section ? [i] : []);
      return { section, count: indices.length, max_score: indices.length * 5,
        score: indices.reduce((sum, i) => sum + reviews[i].points, 0), answered: indices.filter(i => answers[i].choice !== null).length };
    }), reviews,
  } : null;
  return structuredClone({ id: record.id, exam: summary(exam), settings: record.settings, server_now: now,
    deadline: record.deadline, finished, answers, result,
    questions: exam.questions.map(({ points, explanation, explanation_image, answer_key, ...q }) => q) });
}
export function createApi({ manifest, load, store, now = () => Math.floor(Date.now() / 1000), uuid = () => crypto.randomUUID(), random = Math.random }) {
  const titles = { series: 'Deret angka', calculation: 'Hitungan', comparison: 'Perbandingan kuantitatif',
    story: 'Soal cerita', ...manifest.titles };
  const combinedCatalog = Object.entries(manifest.categories).flatMap(([mode, categories]) =>
    categories.map(({ id, title }) => ({ id: mode + '/' + id, title, group: titles[mode] })));
  const shuffle = values => {
    const copy = [...values];
    for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
    return copy;
  };
  return async (path, method = 'GET', body) => {
    if (path === '/api/exam' && method === 'GET') return manifest.sample;
    if (path === '/api/packages' && method === 'GET') return manifest.packages;
    if (path === '/api/tryout-mix' && method === 'GET') return manifest.tryout_mix;
    if (path === '/api/combined/categories' && method === 'GET') return combinedCatalog;
    const categories = path.match(/^\/api\/([a-z_]+)\/categories$/);
    if (categories && method === 'GET' && Object.hasOwn(manifest.categories, categories[1])) return manifest.categories[categories[1]];
    if (path === '/api/sessions' && method === 'POST') {
      const settings = structuredClone(body || { mode: 'sample' });
      let exam;
      if (settings.mode === 'sample') exam = structuredClone(await load('sample'));
      else if (settings.mode === 'package') {
        if (!manifest.packages.some(p => p.id === settings.package_id) || !integer(settings.duration_minutes, 1, 1440)) fail(400, 'Paket atau durasi tidak valid.');
        exam = structuredClone(await load(settings.package_id));
        exam.duration_seconds = settings.duration_minutes * 60;
      } else if (settings.mode === 'tryout_mix') {
        const selected = settings.sections;
        if (!Array.isArray(selected) || !selected.length || selected.length > 3 || new Set(selected).size !== selected.length || selected.some(s => !sections.includes(s)) || !integer(settings.duration_minutes, 1, 1440)) fail(400, 'Pilih bagian TWK, TIU, atau TKP dan durasi 1–1440 menit.');
        const catalog = manifest.tryout_mix;
        const slots = catalog?.slots.filter(slot => selected.includes(slot.section)) || [];
        if (selected.some(s => !slots.some(slot => slot.section === s))) fail(400, 'Belum ada soal yang lolos filter untuk bagian terpilih.');
        const excluded = new Set(catalog.excluded.map(item => item.id));
        const plan = new Map();
        for (const [index, slot] of slots.entries()) {
          const candidates = slot.candidates.filter(c => !excluded.has(c.question_id));
          if (!candidates.length) fail(400, 'Nomor soal tidak memiliki kandidat yang lolos filter. Bangun ulang situs.');
          const candidate = candidates[Math.floor(random() * candidates.length)];
          if (!manifest.packages.some(p => p.id === candidate.package_id)) fail(400, 'Paket sumber tidak tersedia.');
          if (!plan.has(candidate.package_id)) plan.set(candidate.package_id, []);
          plan.get(candidate.package_id).push({ index, slot, candidate });
        }
        const questions = Array(slots.length);
        // Load each selected source once, without retaining all package banks in the cache.
        for (const [packageId, entries] of plan) {
          const source = await load(packageId, { transient: true });
          for (const { index, slot, candidate } of entries) {
            const q = source.questions.find(q => q.id === candidate.question_id);
            if (!q || q.section !== slot.section || q.id !== `${packageId}-q${String(slot.number).padStart(3, '0')}`) fail(400, 'Soal sumber tidak sesuai nomor atau bagian yang ditinjau.');
            questions[index] = { ...structuredClone(q), topic: `${source.title} · ${q.topic}` };
          }
        }
        exam = { id: 'tryout-mix', title: `Campuran tryout · ${sections.filter(s => selected.includes(s)).join(' + ')}`,
          description: 'Setiap nomor sumber dipilih acak dari paket yang telah ditinjau. Soal bertanda di luar kisi-kisi dikeluarkan; nomor tanpa kandidat dilewati. Sumber, gambar, bobot, dan pembahasan mengikuti soal asal.',
          duration_seconds: settings.duration_minutes * 60, questions };
      } else {
        const combined = settings.mode === 'combined';
        if (!combined && !Object.hasOwn(manifest.categories, settings.mode)) fail(400, 'Jenis latihan tidak valid.');
        const catalog = combined ? combinedCatalog : manifest.categories[settings.mode];
        const config = settings.config;
        if (!config || !integer(config.count, 1, 100) || !integer(config.duration_minutes, 1, 180)) fail(400, 'Pengaturan latihan tidak valid.');
        if (config.categories === undefined) config.categories = [];
        if (!Array.isArray(config.categories) || config.categories.length > catalog.length) fail(400, 'Kategori tidak valid.');
        const levels = ['easy', 'medium', 'hard'];
        if ((combined || settings.difficulty != null) && !levels.includes(settings.difficulty)) fail(400, 'Tingkat kesulitan tidak valid.');
        const ids = config.categories.length ? [...new Set(config.categories)] : catalog.map(c => c.id);
        if (ids.some(id => !catalog.some(c => c.id === id))) fail(400, 'Kategori tidak valid.');
        if (combined && config.categories.length > ids.length) fail(400, 'Subkategori dipilih lebih dari sekali.');
        const selected = settings.difficulty ? [settings.difficulty] : levels;
        // Plan the order first. A short session may need only a few of the banks.
        const slots = [];
        while (slots.length < config.count) slots.push(...shuffle(ids).slice(0, config.count - slots.length));
        const byMode = new Map();
        for (const [index, id] of slots.entries()) {
          const [mode, category] = combined ? id.split('/') : [settings.mode, id];
          if (!byMode.has(mode)) byMode.set(mode, new Map());
          const group = byMode.get(mode);
          if (!group.has(category)) group.set(category, []);
          group.get(category).push(index);
        }
        const questions = Array(config.count);
        const seen = new Set();
        for (const [mode, group] of byMode) {
          const bank = await load(mode, { transient: combined });
          for (const [category, indices] of group) {
            const pool = shuffle(selected.flatMap(level => bank[category][level]));
            for (const index of indices) {
              let question;
              do { question = pool.pop(); } while (question && seen.has(question.prompt));
              if (!question) fail(400, 'Bank soal kategori tidak cukup.');
              seen.add(question.prompt);
              const topic = combined ? titles[mode] + ' · ' + question.topic : question.topic;
              questions[index] = { ...question, topic, id: `static-${index + 1}` };
            }
          }
        }
        const title = combined ? 'Latihan TIU gabungan' : `Latihan TIU · ${titles[settings.mode]}`;
        exam = { id: `static-${settings.mode}`, title, description: 'Soal dipilih acak dari bank latihan statis.', duration_seconds: config.duration_minutes * 60, questions };
      }
      const time = now();
      const record = { id: uuid(), settings, exam, started_at: time, deadline: time + exam.duration_seconds, finished_at: null,
        answers: exam.questions.map(() => ({ choice: null, flagged: false, duration_ms: null })) };
      await store.create(record);
      return view(record, time);
    }
    const match = path.match(/^\/api\/sessions\/([^/]+)(?:\/(answer|finish))?$/);
    if (!match || !((!match[2] && method === 'GET') || (match[2] === 'answer' && method === 'PUT') || (match[2] === 'finish' && method === 'POST'))) fail(404, 'Permintaan tidak ditemukan.');
    let rejection;
    const time = now();
    const record = await store.mutate(decodeURIComponent(match[1]), record => {
      if (!record || time >= record.deadline + 86400) fail(404, 'Sesi tidak ditemukan atau sudah kedaluwarsa. Mulai latihan baru.');
      if (time >= record.deadline && record.finished_at === null) record.finished_at = record.deadline;
      if (match[2] === 'finish' && record.finished_at === null) record.finished_at = time;
      if (match[2] === 'answer') {
        if (record.finished_at !== null) rejection = [409, 'Sesi sudah selesai. Jawaban tidak dapat diubah.'];
        else {
          const index = record.exam.questions.findIndex(q => q.id === body?.question_id);
          if (index < 0 || !(body.choice === null || integer(body.choice, 0, 4)) || typeof body.flagged !== 'boolean') fail(400, 'Jawaban tidak valid.');
          if (body.duration_ms != null && !integer(body.duration_ms, 0, 0xffffffff)) fail(400, 'Durasi jawaban tidak valid.');
          record.answers[index] = { choice: body.choice, flagged: body.flagged,
            duration_ms: body.choice === null ? null : body.duration_ms ?? null };
        }
      }
      return record;
    });
    if (rejection) fail(...rejection);
    return view(record, time);
  };
}

export async function browserStore(name) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('sessions', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Penyimpanan browser tidak tersedia. Izinkan data situs untuk menyimpan latihan.'));
  });
  function transaction(id, update, insert) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('sessions', 'readwrite');
      const table = tx.objectStore('sessions');
      let result, error;
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () => reject(error || new Error('Jawaban gagal disimpan di browser. Periksa ruang penyimpanan dan izin data situs.'));
      const apply = current => { try { result = update(current); table.put(result); } catch (e) { error = e; tx.abort(); } };
      if (insert) {
        const cursor = table.openCursor();
        cursor.onsuccess = () => { const row = cursor.result; if (row) { if (row.value.deadline + 86400 <= Date.now() / 1000) row.delete(); row.continue(); } else apply(); };
      } else { const request = table.get(id); request.onsuccess = () => apply(request.result); }
    });
  }
  return { create: record => transaction(record.id, () => record, true), mutate: (id, update) => transaction(id, update, false) };
}
