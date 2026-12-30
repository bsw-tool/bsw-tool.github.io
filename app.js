'use strict';

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = 'cpns.cat.static.v1:' + location.pathname;
const MASTERY_KEY = STORAGE_KEY + '.mastery.v1';
let masteryChoice = null;
const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const SECTION_NAMES = { TWK: 'Tes Wawasan Kebangsaan', TIU: 'Tes Intelegensia Umum', TKP: 'Tes Karakteristik Pribadi' };
let exam = null;
let sampleExam = null;
let packageCatalog = [];
let tryoutCatalog = null;
const drillNames = { combined: 'gabungan', series: 'deret', calculation: 'hitungan', story: 'soal cerita', comparison: 'perbandingan kuantitatif' };
{
  const modes = $('practice-mode');
  const before = modes.querySelector('option[value="package"]');
  for (const [id, title] of Object.entries({
    sufficiency: 'Kecukupan data',
    equivalence: 'Kesetaraan operasi',
    estimation: 'Estimasi hasil hitung',
    semantic: 'Argumentasi',
    inductive: 'Penalaran induktif',
    routes: 'Rute dan jaringan',
    constraints: 'Susunan dan penjadwalan',
    logic: 'Logika verbal',
    figural: 'Penalaran figural',
    tables: 'Pola tabel dan kotak angka',
  })) {
    drillNames[id] = title.toLowerCase();
    modes.add(new Option(`${title} (TIU)`, id), before);
  }
}
const categoryCatalogs = {};
let categoryListMode = null;
const pickerDefaults = {
  combined: { selection: 'selected', difficulty: 'medium' },
  single: { selection: 'all', difficulty: '' },
};
let pickerKind = 'single';
const categorySelections = Object.fromEntries(Object.keys(drillNames).map(mode => [mode, []]));
let session = null;
let current = 0;
let draft = null;
let navigationVisible = false;
let busy = false;
let localDeadline = 0;
let questionStarted = null;
let spentMs = [];
let lastExpiryCheck = -Infinity;
let participantName = 'PESERTA LATIHAN';
let pendingId = null;

function readStored() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; }
  catch { return {}; }
}
function persist() {
  try {
    if (session && masteryChoice !== 'discard') localStorage.setItem(STORAGE_KEY, JSON.stringify({ id: session.id, current, name: participantName, spentMs }));
    else localStorage.removeItem(STORAGE_KEY);
  } catch { /* Practice remains usable when browser storage is disabled. */ }
}
// Accumulate visits locally. Only saving an answer commits its duration to the results.
function pauseQuestion() {
  if (questionStarted === null) return;
  spentMs[current] += Math.max(0, Math.min(performance.now(), localDeadline) - questionStarted);
  questionStarted = null;
}
function resumeQuestion() {
  if (questionStarted !== null || !session || session.finished || busy || document.hidden || $('finish-dialog').open) return;
  questionStarted = performance.now();
}
function text(id, value) { $(id).textContent = value; }
function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}
function appendImage(container, data, controls) {
  if (!data) return;
  const media = element('span', undefined, 'question-media');
  const img = document.createElement('img');
  img.alt = data.alt;
  img.decoding = 'async';
  const error = element('span', `Gambar tidak dapat dimuat. ${data.alt}`, 'image-error');
  error.hidden = true;
  error.setAttribute('role', 'status');
  let zoom;
  if (controls !== null) {
    zoom = element('button', 'Perbesar gambar', 'image-zoom secondary-button');
    zoom.type = 'button';
    zoom.setAttribute('aria-label', `Perbesar gambar: ${data.alt}`);
    zoom.setAttribute('aria-haspopup', 'dialog');
    zoom.addEventListener('click', () => {
      $('image-preview').replaceChildren();
      appendImage($('image-preview'), data, null);
      $('image-dialog').showModal();
    });
  }
  img.addEventListener('error', () => {
    img.hidden = true;
    error.hidden = false;
    if (zoom) zoom.disabled = true;
  });
  img.src = data.src;
  const viewport = element('span', undefined, data.contains_text ? 'image-scroll' : 'image-fit');
  if (data.contains_text) {
    viewport.tabIndex = 0;
    viewport.setAttribute('role', 'region');
    viewport.setAttribute('aria-label', `${data.alt}. Geser untuk melihat seluruh gambar.`);
  }
  viewport.append(img);
  media.append(viewport, error);
  container.append(media);
  if (zoom) (controls || media).append(zoom);
}
function appendAlternative(container, value) {
  if (!value) return;
  const details = element('details', undefined, 'text-alternative');
  details.append(element('summary', 'Teks alternatif'), element('p', value));
  container.append(details);
}
function showError(message) {
  text('error-message', message);
  $('connection-error').hidden = false;
}
function clearError() { $('connection-error').hidden = true; }
function setStatus(message, dirty = false) {
  text('save-status', message);
  $('save-status').classList.toggle('dirty', dirty);
  $('save-status').classList.toggle('sr-only', !dirty);
}
async function api(path, method = 'GET', body) {
  return globalThis.cpnsStaticApi(path, method, body);
}
function sessionPath(suffix = '') { return `/api/sessions/${encodeURIComponent(session.id)}${suffix}`; }
function answeredCount() { return session ? session.answers.filter((answer) => answer.choice !== null).length : 0; }
function isDirty() { return session && !session.finished && draft !== session.answers[current].choice; }
function syncButtons() {
  $('start-button').disabled = busy || !exam || (isGenerated() && !currentCategories().length) || ($('practice-mode').value === 'package' && !packageCatalog.length) || Boolean(pendingId) || !validCategorySelection();
  $('practice-settings').disabled = busy;
  $('retry').disabled = busy;
  const active = session && !session.finished;
  $('finish-button').disabled = busy || !active;
  $('finish-button').title = 'Akhiri sesi sekarang dan lihat hasil jawaban yang sudah disimpan.';
  $('finish-area').hidden = !active;
  $('open-mastery').disabled = busy || !categoryCatalogs.combined || Boolean(pendingId);
  $('restart-button').disabled = busy || awaitingChoice();
  for (const id of ['save-next', 'skip', 'confirm-finish']) $(id).disabled = busy;
  document.querySelectorAll('.option input, #question-grid button').forEach((button) => { button.disabled = busy; });
}
async function runAction(action) {
  if (busy) return;
  pauseQuestion();
  busy = true;
  syncButtons();
  clearError();
  try { await action(); }
  catch (error) {
    if (error.status === 409 && session) {
      try {
        acceptSnapshot(await api(sessionPath()), true);
        if (session.finished) return;
      } catch { /* Keep the original error and the current draft. */ }
    }
    if (error.status === 404) {
      session = null;
      pendingId = null;
      persist();
      showScreen('setup');
      if ($('finish-dialog').open) $('finish-dialog').close();
    }
    showError(error.name === 'TimeoutError' || error.name === 'TypeError'
      ? 'Data situs tidak dapat dimuat. Jawaban belum tersimpan tetap berada di layar. Periksa koneksi lalu coba lagi.'
      : error.message);
  } finally {
    busy = false;
    syncButtons();
    resumeQuestion();
  }
}
function requestEntry(onSuccess) {
  const key = STORAGE_KEY + '.verifiedAt';
  const lifetime = 24 * 60 * 60 * 1000;
  const screen = $('entry-screen');
  const input = $('entry-answer');
  let verifiedInMemory = 0;
  let timer;
  let started = false;
  let code = '';
  function refresh(failed = false) {
    const previous = code;
    do {
      // Drawing without replacement prevents a code that reads the same both ways.
      const pool = [...'0123456789'];
      const bytes = crypto.getRandomValues(new Uint8Array(6));
      code = Array.from(bytes, byte => pool.splice(byte % pool.length, 1)[0]).join('');
    } while (code === previous);
    text('entry-code', code);
    input.value = '';
    input.setAttribute('aria-invalid', String(failed));
    text('entry-error', failed ? 'Kode salah. Coba lagi dengan kode baru.' : '');
  }
  function checkEntry() {
    clearTimeout(timer);
    let verifiedAt = verifiedInMemory;
    if (!verifiedAt) {
      try { verifiedAt = Number(localStorage.getItem(key)); }
      catch { /* Verification can still work for this tab. */ }
    }
    const age = Date.now() - verifiedAt;
    if (Number.isSafeInteger(verifiedAt) && verifiedAt > 0 && age >= 0 && age < lifetime) {
      timer = setTimeout(checkEntry, lifetime - age);
      if (screen.open) screen.close();
      if (!started) {
        started = true;
        onSuccess();
      }
      return;
    }
    verifiedInMemory = 0;
    if (!screen.open) {
      refresh();
      $('entry-controls').disabled = false;
      screen.showModal();
    }
  }
  // Recheck after sleep or history navigation, when timers may have been suspended.
  window.addEventListener('pageshow', checkEntry);
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) {
      verifiedInMemory = 0;
      checkEntry();
    }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkEntry(); });
  screen.addEventListener('cancel', event => event.preventDefault());
  $('entry-refresh').addEventListener('click', () => {
    refresh();
    input.focus();
  });
  $('entry-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!screen.open) return;
    if (input.value !== [...code].reverse().join('')) {
      refresh(true);
      input.focus();
      return;
    }
    input.value = '';
    $('entry-controls').disabled = true;
    const now = Date.now();
    try { localStorage.setItem(key, String(now)); }
    catch { verifiedInMemory = now; }
    checkEntry();
  });
  checkEntry();
}
function showScreen(screen) {
  if (screen !== document.body.dataset.screen && $('image-dialog').open) $('image-dialog').close();
  document.body.dataset.screen = screen;
  for (const name of ['setup', 'exam', 'result', 'mastery']) $(`${name}-screen`).hidden = name !== screen;
  $('exam-status').hidden = screen !== 'exam';
  text('header-subtitle', screen === 'mastery' ? 'Latihan gabungan · TIU' : screen === 'setup' ? 'Latihan TIU otomatis dan paket SKD' : `Peserta: ${participantName}`);
}
function acceptSnapshot(data, preserveDraft = false) {
  const newSession = data.id !== session?.id;
  const oldDraft = draft;
  const keepDraft = preserveDraft && isDirty();
  session = data;
  exam = data.exam;
  pendingId = null;
  current = Math.min(Math.max(current, 0), session.questions.length - 1);
  localDeadline = performance.now() + Math.max(0, data.deadline - data.server_now) * 1000;
  draft = keepDraft ? oldDraft : session.answers[current].choice;
  if (newSession) {
    masteryChoice = null;
    const stored = readStored();
    spentMs = data.answers.map((answer, i) => {
      const previous = stored.id === data.id ? stored.spentMs?.[i] : null;
      return Math.max(answer.duration_ms ?? 0, Number.isFinite(previous) ? previous : 0);
    });
    restoreSettings(data.settings);
  }
  persist();
  if (session.finished) renderResults();
  else renderExam();
}
function selectedCategories() {
  return [...document.querySelectorAll('#category-list input:checked')].map((input) => input.value);
}
function selectedMixSections() {
  return [...document.querySelectorAll('[name="mix-section"]:checked')].map(input => input.value);
}
function selectedMixSlots() {
  const selected = selectedMixSections();
  return (tryoutCatalog?.slots || []).filter(slot => selected.includes(slot.section));
}
function validCategorySelection() {
  if ($('practice-mode').value === 'tryout_mix') {
    const selected = selectedMixSections(), slots = selectedMixSlots();
    return selected.length > 0 && selected.every(section => slots.some(slot => slot.section === section));
  }
  if ($('practice-mode').value === 'combined' && !$('difficulty').value) return false;
  return !isGenerated() || $('category-mode').value === 'all' || selectedCategories().length > 0;
}
function isGenerated() { return !['sample', 'package', 'tryout_mix'].includes($('practice-mode').value); }
function startSettings() {
  if ($('practice-mode').value === 'tryout_mix') return { mode: 'tryout_mix', sections: selectedMixSections(), duration_minutes: Number($('mix-duration').value) };
  if ($('practice-mode').value === 'sample') return { mode: 'sample' };
  if ($('practice-mode').value === 'package') return { mode: 'package', package_id: $('package-id').value, duration_minutes: Number($('package-duration').value) };
  const difficulty = $('difficulty').value;
  return { mode: $('practice-mode').value, ...(difficulty ? { difficulty } : {}), config: {
    categories: $('category-mode').value === 'all' ? [] : selectedCategories(),
    count: Number($('series-count').value),
    duration_minutes: Number($('series-duration').value),
  } };
}
function restoreSettings(settings) {
  $('practice-mode').value = settings.mode;
  if (settings.mode === 'tryout_mix') {
    document.querySelectorAll('[name="mix-section"]').forEach(input => { input.checked = settings.sections.includes(input.value); });
    $('mix-duration').value = settings.duration_minutes;
  } else if (settings.mode === 'package') {
    $('package-id').value = settings.package_id;
    $('package-duration').value = settings.duration_minutes;
  } else if (settings.mode !== 'sample') {
    renderCategoryList();
    const { categories, count, duration_minutes } = settings.config;
    $('difficulty').value = settings.difficulty || '';
    $('category-mode').value = categories.length ? 'selected' : 'all';
    document.querySelectorAll('#category-list input').forEach((input) => { input.checked = categories.includes(input.value); });
    $('series-count').value = count;
    $('series-duration').value = duration_minutes;
  }
  renderMetadata();
}
function currentCategories() {
  return categoryCatalogs[$('practice-mode').value] || [];
}
function categoryOption(category, selected) {
  const label = element('label');
  const input = document.createElement('input');
  input.type = 'checkbox'; input.value = category.id; input.checked = selected.has(category.id);
  label.append(input, element('span', category.title));
  return label;
}
function categoryGroup(mode, categories, selected) {
  const group = element('details', undefined, 'category-group');
  const title = drillNames[mode];
  const summary = element('summary', title[0].toUpperCase() + title.slice(1));
  const count = element('span', undefined, 'group-count');
  summary.append(count);
  const toggle = element('button', undefined, 'secondary-button');
  toggle.type = 'button';
  const list = element('div', undefined, 'category-list');
  list.append(...categories.map(category => categoryOption(category, selected)));
  toggle.addEventListener('click', () => {
    const check = Boolean(list.querySelector('input:not(:checked)'));
    list.querySelectorAll('input').forEach(input => { input.checked = check; });
    renderMetadata();
  });
  group.append(summary, toggle, list);
  return group;
}
function renderCategoryList() {
  const mode = $('practice-mode').value;
  if (!isGenerated() || categoryListMode === mode) return;
  if (categoryListMode) categorySelections[categoryListMode] = selectedCategories();
  categoryListMode = mode;
  const selected = new Set(categorySelections[mode]);
  const combined = mode === 'combined';
  const kind = combined ? 'combined' : 'single';
  if (pickerKind !== kind) {
    pickerDefaults[pickerKind] = { selection: $('category-mode').value, difficulty: $('difficulty').value };
    pickerKind = kind;
    $('category-mode').value = pickerDefaults[kind].selection;
    $('difficulty').value = pickerDefaults[kind].difficulty;
  }
  $('mixed-level').hidden = $('mixed-level').disabled = combined;
  $('combined-instruction').hidden = $('combined-coverage').hidden = !combined;
  const list = $('category-list');
  list.classList.toggle('grouped', combined);
  if (!combined) {
    list.replaceChildren(...currentCategories().map(category => categoryOption(category, selected)));
    return;
  }
  const groups = new Map();
  for (const category of currentCategories()) {
    const mode = category.id.split('/')[0];
    if (!groups.has(mode)) groups.set(mode, []);
    groups.get(mode).push(category);
  }
  list.replaceChildren(...Array.from(groups, ([mode, categories]) => categoryGroup(mode, categories, selected)));
}
function updateCoverage(total) {
  for (const group of $('category-list').children) {
    const count = group.querySelectorAll('input:checked').length;
    const size = group.querySelectorAll('input').length;
    group.classList.toggle('has-selection', count > 0);
    group.querySelector('.group-count').textContent = `${count}/${size}`;
    group.querySelector('button').textContent = count === size ? 'Hapus pilihan kelompok' : 'Pilih semua dalam kelompok';
  }
  const count = Number($('series-count').value);

  $('one-per-category').disabled = !total || count === total;
  let hint = total ? 'Masukkan jumlah soal antara 1 dan 100.' : 'Pilih minimal satu subkategori.';
  if (total && Number.isInteger(count) && count > 0 && count <= 100) {
    const per = Math.floor(count / total);
    const extra = count % total;
    hint = count < total ? `${count} dari ${total} subkategori akan dipilih secara acak.`
      : `${total} subkategori · ${per}${extra ? '–' + (per + 1) : ''} soal per subkategori.`;
  }
  text('coverage-hint', hint);
}
$('one-per-category').addEventListener('click', () => {
  $('series-count').value = $('category-mode').value === 'all' ? currentCategories().length : selectedCategories().length;
  renderMetadata();
});
$('mix-select-all').addEventListener('click', () => {
  document.querySelectorAll('[name="mix-section"]').forEach(input => { input.checked = true; });
  renderMetadata();
});
function renderMetadata() {
  renderCategoryList();
  const generated = isGenerated();
  const packaged = $('practice-mode').value === 'package';
  const mixed = $('practice-mode').value === 'tryout_mix';
  $('mix-settings').hidden = $('mix-settings').disabled = !mixed;
  $('package-settings').hidden = !packaged;
  $('package-settings').disabled = !packaged;
  const series = $('practice-mode').value === 'series';
  const mode = $('practice-mode').value;
  const kind = drillNames[mode];
  const custom = $('category-mode').value === 'selected';
  $('series-settings').hidden = !generated;
  $('series-settings').disabled = !generated;
  $('category-picker').hidden = !custom;
  $('category-picker').disabled = !custom;
  const selected = selectedCategories();
  if (mode === 'combined') updateCoverage(custom ? selected.length : currentCategories().length);
  text('category-hint', selected.length ? `${selected.length} kategori dipilih.` : 'Pilih minimal satu kategori untuk mulai latihan.');
  if (generated) {
    const label = !custom ? 'Campuran semua kategori' : selected.length === 1
      ? currentCategories().find((category) => category.id === selected[0]).title : `Campuran ${selected.length} kategori`;
    text('exam-title', `Latihan ${kind} — ${label}`);
    text('exam-code', 'Dipilih dari bank latihan statis');
    text('exam-details', `${$('series-count').value || '—'} soal TIU · ${$('series-duration').value || '—'} menit`);
    const instruction = {
      combined: 'Soal dibagi merata di antara subkategori terpilih. Setiap subkategori mendapat giliran sebelum diulang.',
      comparison: 'Bandingkan P dan Q yang nilainya pasti. Pilih satu hubungan yang benar.',
      sufficiency: 'Gunakan informasi awal, termasuk tabel jika ada. Uji (1) dan (2) secara terpisah, lalu gabungkan jika perlu. Jawaban pasti “tidak” juga cukup.',
      equivalence: 'Pilih operasi dengan hasil yang sama persis. Perhatikan faktor dan pecahan yang setara.',
      estimation: 'Pilih nilai yang paling dekat dengan hasil hitung. Perhatikan jarak antar pilihan.',
      inductive: 'Bandingkan pengamatan dan pilih simpulan yang paling didukung bukti. Perhatikan batas data serta kemungkinan penjelasan lain.',
      semantic: 'Pilih bukti yang paling memperkuat atau memperlemah klaim.',
      routes: 'Ikuti arah panah pada peta. Persilangan garis di luar pos tidak membentuk sambungan.',
      constraints: 'Gabungkan petunjuk untuk menemukan susunan yang mungkin, wajib, atau mustahil.',
      logic: 'Gunakan hanya premis yang diberikan. Pilih kesimpulan yang berlaku pada setiap keadaan yang memenuhi premis.',
      figural: 'Amati perubahan gambar. Pilih satu gambar yang memenuhi aturan dan gunakan tombol perbesar untuk memeriksa detail.',
      tables: 'Temukan hubungan antarangka dan pilih nilai pengganti tanda tanya.',
    }[mode] || `Soal ${kind === 'soal cerita' ? 'cerita' : kind} otomatis dengan lima pilihan jawaban.`;
    text('exam-description', `${instruction} Benar 5 poin, salah atau kosong 0 poin. Pembahasan ${series ? 'pola' : 'langkah demi langkah'} tersedia setelah latihan selesai.`);
  } else if (mixed) {
    const selected = selectedMixSections(), slots = selectedMixSlots();
    const counts = selected.map(section => `${section} ${slots.filter(slot => slot.section === section).length}`);
    const skipped = selected.reduce((n, section) => n + ({ TWK: 30, TIU: 35, TKP: 45 }[section]), 0) - slots.length;
    text('exam-title', `Campuran tryout · ${selected.join(' + ') || 'Pilih bagian'}`);
    text('exam-code', 'Diacak dari nomor sumber yang sama');
    text('exam-details', `${slots.length} soal · ${$('mix-duration').value || '—'} menit · ${counts.join(', ')}`);
    text('exam-description', 'Angka, pilihan, gambar, bobot nilai, dan pembahasan tetap mengikuti soal asal. Sesi baru mengacak pilihan paket untuk setiap nomor; soal dapat berulang antar sesi.');
    text('mix-coverage', !selected.length ? 'Pilih minimal satu bagian.' : `${tryoutCatalog?.package_count || 0} paket sumber · ${slots.length} nomor tersedia${skipped ? ` · ${skipped} nomor dilewati karena tidak ada kandidat` : ''}. Analogi verbal dan gambar berbeda yang sudah ditandai dikeluarkan.`);
  } else if (packaged) {
    const selectedPackage = packageCatalog.find((item) => item.id === $('package-id').value);
    text('exam-title', selectedPackage?.title || 'Belum ada paket lokal');
    text('exam-code', selectedPackage?.id || '—');
    text('exam-details', selectedPackage ? `${selectedPackage.question_count} soal · ${$('package-duration').value || '—'} menit · ${selectedPackage.sections.filter((s) => s.count).map((s) => `${s.section} ${s.count}`).join(', ')}` : 'Tambahkan paket untuk mulai latihan.');
    text('exam-description', selectedPackage?.description || 'Paket yang tersedia akan muncul di daftar ini.');
  } else if (sampleExam) {
    text('exam-title', sampleExam.title);
    text('exam-code', sampleExam.id);
    text('exam-details', `${sampleExam.question_count} soal · ${Math.ceil(sampleExam.duration_seconds / 60)} menit · ${sampleExam.sections.filter((s) => s.count).map((s) => `${s.section} ${s.count}`).join(', ')}`);
    text('exam-description', sampleExam.description);
  }
  syncButtons();
}
// Generated diagrams carry a plain-text copy for accessible and text-only clients.
function promptText(question) {
  const alt = question.prompt_image?.alt;
  return alt && question.prompt.endsWith('\n\n' + alt)
    ? question.prompt.slice(0, -alt.length - 2) : question.prompt;
}
// Match the original question IDs, independent of display order or progress.
let legacyTopics = new Map();
function appendSyllabusNote(container, question) {
  if (session.settings.mode !== 'package' || question.section !== 'TIU') return;
  const topic = legacyTopics.get(question.id);
  if (topic) container.append(element('span', `${topic} · Tidak disebut khusus dalam kisi-kisi TIU 2026`, 'syllabus-note'));
}
function renderExam() {
  showScreen('exam');
  text('status-total', session.questions.length);
  text('status-answered', answeredCount());
  $('answer-progress').max = session.questions.length;
  $('answer-progress').value = answeredCount();
  const question = session.questions[current];
  text('question-topic', `${SECTION_NAMES[question.section] || question.section} (${question.section})`);
  text('question-source', ['package', 'tryout_mix'].includes(session.settings.mode) ? question.topic : '');
  appendSyllabusNote($('question-source'), question);
  $('question-source').hidden = !['package', 'tryout_mix'].includes(session.settings.mode);
  text('question-number', `Soal ${current + 1} dari ${session.questions.length}`);
  $('skip').hidden = current === session.questions.length - 1;
  text('question-prompt', promptText(question));
  $('question-prompt').hidden = Boolean(question.prompt_image?.contains_text);
  $('question-image').replaceChildren();
  appendImage($('question-image'), question.prompt_image);
  if (question.prompt_image?.contains_text) appendAlternative($('question-image'), question.prompt);
  const figural = session.settings.mode === 'figural' ||
    (session.settings.mode === 'combined' && question.option_images?.length === 5 && question.option_images.every(Boolean));
  $('answer-options').classList.toggle('figural-options', figural);
  $('answer-options').replaceChildren(...question.options.map((option, index) => {
    const choice = element('div', undefined, 'option-choice');
    const label = element('label', undefined, 'option');
    const radio = document.createElement('input');
    radio.type = 'radio'; radio.name = 'answer'; radio.value = index;
    radio.checked = draft === index;
    const letter = element('span', LETTERS[index], 'option-letter');
    const wording = element('span', undefined, 'option-text');
    if (!figural) wording.append(element('span', option, question.option_images?.[index]?.contains_text ? 'sr-only' : undefined));
    // Zoom is outside the label so opening the diagram never selects an answer.
    appendImage(wording, question.option_images?.[index], choice);
    if (figural) {
      const zoom = choice.querySelector('.image-zoom');
      zoom.textContent = 'Perbesar';
      zoom.setAttribute('aria-label', `Perbesar pilihan ${LETTERS[index]}`);
    }
    radio.addEventListener('change', () => {
      draft = index;
      setStatus(isDirty() ? 'Pilihan belum disimpan. Klik Simpan dan Lanjutkan.' : 'Jawaban ini sudah tersimpan.', isDirty());
      syncButtons();
    });
    label.append(radio, letter, wording);
    choice.prepend(label);
    return choice;
  }));
  renderGrid();
  tick();
  syncButtons();
}
function renderGrid() {
  const scrollTop = $('navigation').scrollTop;
  const focusedIndex = [...$('question-grid').children].indexOf(document.activeElement);
  $('question-grid').replaceChildren(...session.questions.map((_, index) => {
    const choice = session.answers[index].choice;
    const button = element('button', index + 1);
    button.type = 'button';
    button.classList.toggle('answered', choice !== null);
    button.classList.toggle('current', index === current);
    const status = `Soal ${index + 1}, ${choice === null ? 'belum dijawab' : `jawaban ${LETTERS[choice]}`}${index === current ? ', soal aktif' : ''}`;
    button.setAttribute('aria-label', status);
    button.title = status;
    if (index === current) button.setAttribute('aria-current', 'step');
    button.addEventListener('click', () => goTo(index));
    return button;
  }));
  $('navigation').scrollTop = scrollTop;
  if (focusedIndex >= 0) $('question-grid').children[focusedIndex]?.focus({ preventScroll: true });
  $('navigation-content').classList.toggle('collapsed', !navigationVisible);
  $('nav-toggle').setAttribute('aria-expanded', String(navigationVisible));
  text('nav-toggle', `${navigationVisible ? 'Sembunyikan' : 'Tampilkan'} nomor soal · ${current + 1} / ${session.questions.length}`);
  syncButtons();
}
function focusQuestion() {
  $('question-scroll').scrollTop = 0;
  $('question-number').focus({ preventScroll: true });
}
function goTo(index, message = '') {
  if (!session || session.finished || busy) return;
  pauseQuestion();
  const discarded = isDirty();
  current = index;
  draft = session.answers[index].choice;
  persist();
  renderExam();
  resumeQuestion();
  setStatus(message || (discarded ? 'Perubahan pilihan sebelumnya tidak disimpan.' : ''), discarded);
  focusQuestion();
}
function nextQuestion() { return (current + 1) % session.questions.length; }
function tick() {
  if (!session || session.finished) return;
  const remaining = Math.max(0, Math.ceil((localDeadline - performance.now()) / 1000));
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  const seconds = remaining % 60;
  text('timer', [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':'));
  $('timer').classList.toggle('urgent', remaining <= 60);
  if (!remaining && !busy && performance.now() - lastExpiryCheck > 5000) {
    lastExpiryCheck = performance.now();
    runAction(async () => {
      setStatus('Waktu habis. Mengambil hasil ujian…');
      acceptSnapshot(await api(sessionPath()));
    });
  }
}
function durationText(ms) {
  return (ms / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' detik';
}
function awaitingChoice() {
  return session?.finished && session.settings.mode === 'combined' && !masteryChoice;
}
function renderMasteryChoice() {
  const combined = session.settings.mode === 'combined';
  $('mastery-decision').hidden = !combined;
  if (!combined) return;
  let message = 'Simpan hasil untuk memperbarui statistik di browser ini, atau buang sesi tanpa mengubah riwayat.';
  if (!masteryChoice) {
    try {
      const history = TiuMastery.read(localStorage, MASTERY_KEY);
      if (history.some(record => record.id === session.id)) masteryChoice = 'save';
      else if (history.length === TiuMastery.limit) message = 'Sudah ada lima sesi tersimpan. Menyimpan hasil ini akan menggantikan sesi paling lama.';
    } catch {
      message = 'Riwayat tidak dapat dibaca. Periksa penyimpanan browser sebelum menyimpan.';
    }
  }
  if (masteryChoice === 'save') message = 'Sesi tersimpan di browser ini. Statistik penguasaan sudah diperbarui.';
  if (masteryChoice === 'discard') message = 'Sesi dibuang dari statistik. Pembahasan masih dapat dibaca sampai Anda meninggalkan hasil ini.';
  text('decision-message', message);
  $('save-mastery').hidden = $('discard-mastery').hidden = Boolean(masteryChoice);
  $('result-mastery').hidden = !masteryChoice;
}
function decideMastery(choice) {
  if (!awaitingChoice()) return;
  if (choice === 'save') {
    try {
      TiuMastery.save(localStorage, MASTERY_KEY, session, categoryCatalogs.combined);
    } catch {
      text('decision-message', 'Sesi belum tersimpan. Periksa izin dan ruang penyimpanan browser, lalu coba lagi atau buang sesi.');
      return;
    }
  }
  masteryChoice = choice;
  persist();
  renderMasteryChoice();
  syncButtons();
  $('result-mastery').focus();
}
function openMastery() {
  $('mastery-notice').hidden = true;
  let history;
  try {
    history = TiuMastery.read(localStorage, MASTERY_KEY);
  } catch {
    history = [];
    text('mastery-notice', 'Riwayat tidak dapat dibaca. Periksa penyimpanan browser.');
    $('mastery-notice').hidden = false;
  }
  const fromResult = Boolean(session?.finished);
  text('close-mastery', fromResult ? 'Kembali ke hasil' : 'Kembali ke latihan');
  TiuMastery.dashboard(history, categoryCatalogs.combined, fromResult ? session.settings.difficulty : null, durationText);
  showScreen('mastery');
  $('mastery-title').focus();
}
$('save-mastery').addEventListener('click', () => decideMastery('save'));
$('discard-mastery').addEventListener('click', () => decideMastery('discard'));
$('open-mastery').addEventListener('click', openMastery);
$('result-mastery').addEventListener('click', openMastery);
$('close-mastery').addEventListener('click', () => {
  showScreen(session?.finished ? 'result' : 'setup');
  $(session?.finished ? 'result-mastery' : 'open-mastery').focus();
});
function renderResults() {
  if ($('image-dialog').open) $('image-dialog').close();
  if ($('finish-dialog').open) $('finish-dialog').close();
  showScreen('result');
  renderMasteryChoice();
  const result = session.result;
  const timed = session.answers.filter(a => a.choice !== null && Number.isFinite(a.duration_ms));
  const totalMs = timed.reduce((sum, a) => sum + a.duration_ms, 0);
  text('result-exam', exam.title);
  text('result-code', exam.id);
  const rows = [
    ['NAMA PESERTA', participantName], ['NO PESERTA', 'SIM-0001'],
    ...result.sections.filter((section) => section.count > 0).map((section) => [section.section, `${section.score} / ${section.max_score}`]),
    ['SOAL DIJAWAB', `${result.answered} / ${session.questions.length}`],
    ['WAKTU PENGERJAAN', `${Math.floor(result.elapsed_seconds / 60)} menit ${result.elapsed_seconds % 60} detik`],
    ['RATA-RATA WAKTU MENJAWAB', timed.length ? `${durationText(totalMs / timed.length)} per soal` : '—'],
    ['Total Nilai', `${result.score} / ${result.max_score}`],
  ];
  $('result-rows').replaceChildren(...rows.map(([label, value]) => {
    const row = element('tr');
    const heading = element('th', label); heading.scope = 'row';
    row.append(heading, element('td', value));
    return row;
  }));
  text('result-message', `${result.timed_out ? 'Waktu ujian telah habis.' : 'Terima kasih sudah mengikuti latihan.'} Nilai latihan ini bukan penentuan kelulusan SKD.`);
  $('review-list').replaceChildren(...result.reviews.map((review, index) => {
    const question = session.questions[index];
    const details = element('details');
    const ms = session.answers[index].duration_ms;
    const timing = review.choice === null ? 'Tidak dijawab' : Number.isFinite(ms) ? durationText(ms) : 'Waktu tidak tercatat';
    const summary = element('summary', `${index + 1}. ${question.section} — ${question.topic} · ${review.points}/5 · ${timing}`);
    appendSyllabusNote(summary, question);
    details.append(summary);
    if (!question.prompt_image?.contains_text) details.append(element('p', promptText(question)));
    appendImage(details, question.prompt_image);
    if (question.prompt_image?.contains_text) appendAlternative(details, question.prompt);
    const list = element('ol'); list.type = 'A';
    question.options.forEach((option, i) => {
      const visual = session.settings.mode === 'figural' || question.option_images?.[i]?.contains_text;
      const item = element('li', `${visual ? '' : option} (${review.option_points[i]} poin)${review.choice === i ? ' — jawaban Anda' : ''}${review.best_choice === i ? ' — jawaban terbaik' : ''}`);
      item.classList.toggle('best', review.best_choice === i);
      item.classList.toggle('chosen', review.choice === i);
      appendImage(item, question.option_images?.[i]);
      if (question.option_images?.[i]?.contains_text) appendAlternative(item, option);
      list.append(item);
    });
    details.append(list);
    if (review.choice === null) details.append(element('p', 'Soal ini tidak dijawab. Nilai: 0.'));
    details.append(element('p', review.explanation, 'review-note'));
    appendImage(details, review.explanation_image);
    const copy = element('button', 'Salin untuk AI', 'secondary-button');
    copy.type = 'button';
    copy.addEventListener('click', () => AiExport.open(session, index));
    details.append(copy);
    return details;
  }));
}
async function loadPage() {
  const stored = readStored();
  if (!session) {
    pendingId = typeof stored.id === 'string' ? stored.id : null;
    participantName = typeof stored.name === 'string' ? stored.name.slice(0, 60) : participantName;
    current = Number.isInteger(stored.current) && stored.current >= 0 ? stored.current : 0;
  }
  $('participant-name').value = participantName;
  await runAction(async () => {
    [sampleExam, packageCatalog, tryoutCatalog] = await Promise.all([
      api('/api/exam'), api('/api/packages'), api('/api/tryout-mix'),
      ...Object.keys(drillNames).map(async mode => {
        categoryCatalogs[mode] = await api(`/api/${mode}/categories`);
      }),
    ]);
    legacyTopics = new Map((tryoutCatalog?.excluded || []).map(item => [item.id, item.label]));
    const previousPackage = $('package-id').value;
    $('package-id').replaceChildren(...packageCatalog.map((item) => {
      const option = element('option', item.title);
      option.value = item.id;
      return option;
    }));
    if (packageCatalog.some((item) => item.id === previousPackage)) $('package-id').value = previousPackage;
    exam = sampleExam;
    if (categoryListMode) categorySelections[categoryListMode] = selectedCategories();
    categoryListMode = null;
    renderMetadata();
    const id = session?.id || pendingId;
    if (id) {
      const snapshot = await api(`/api/sessions/${encodeURIComponent(id)}`);
      current = Math.min(current, snapshot.questions.length - 1);
      acceptSnapshot(snapshot, true);
    } else showScreen('setup');
  });
}

$('start-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!exam || pendingId || !validCategorySelection()) return;
  const settings = startSettings();
  participantName = $('participant-name').value.trim() || 'PESERTA LATIHAN';
  runAction(async () => {
    current = 0; navigationVisible = false;
    acceptSnapshot(await api('/api/sessions', 'POST', settings));
    setStatus('Pilih jawaban, lalu klik Simpan dan Lanjutkan.');
    focusQuestion();
  });
});
$('practice-settings').addEventListener('input', renderMetadata);
$('practice-settings').addEventListener('change', renderMetadata);
$('reset-name').addEventListener('click', () => { $('participant-name').value = 'PESERTA LATIHAN'; });
for (const [id, rules] of [['tab-start', false], ['tab-rules', true]]) {
  $(id).addEventListener('click', () => {
    $('setup-content').hidden = rules;
    $('rules-content').hidden = !rules;
    $('tab-start').setAttribute('aria-pressed', String(!rules));
    $('tab-rules').setAttribute('aria-pressed', String(rules));
  });
}
$('save-next').addEventListener('click', () => {
  if (draft === null) {
    setStatus('Pilih satu jawaban terlebih dahulu, atau buka nomor soal lainnya.', true);
    document.querySelector('.option input')?.focus();
    return;
  }
  runAction(async () => {
    const index = current;
    const data = await api(sessionPath('/answer'), 'PUT', {
      question_id: session.questions[index].id, choice: draft, flagged: false, duration_ms: Math.round(spentMs[index]),
    });
    current = nextQuestion();
    acceptSnapshot(data);
    setStatus(`Jawaban soal ${index + 1} tersimpan.${answeredCount() === session.questions.length ? ' Semua soal sudah dijawab. Anda dapat memilih Akhiri Sesi.' : ''}`);
    focusQuestion();
  });
});
$('skip').addEventListener('click', () => goTo(nextQuestion()));
$('nav-toggle').addEventListener('click', () => { navigationVisible = !navigationVisible; renderGrid(); });
$('finish-button').addEventListener('click', () => {
  text('dialog-unanswered', session.questions.length - answeredCount());
  $('dialog-unsaved').hidden = !isDirty();
  $('finish-dialog').showModal();
  pauseQuestion();
  $('cancel-finish').focus();
});
$('finish-dialog').addEventListener('close', resumeQuestion);
$('cancel-finish').addEventListener('click', () => $('finish-dialog').close());
$('confirm-finish').addEventListener('click', () => runAction(async () => {
  acceptSnapshot(await api(sessionPath('/finish'), 'POST'));
}));
$('open-export').addEventListener('click', () => AiExport.open(session));
$('review-button').addEventListener('click', () => {
  $('review-list').hidden = !$('review-list').hidden;
  $('review-button').setAttribute('aria-expanded', String(!$('review-list').hidden));
  text('review-button', $('review-list').hidden ? 'Lihat Pembahasan' : 'Tutup Pembahasan');
});
$('restart-button').addEventListener('click', () => {
  if (awaitingChoice()) return;
  masteryChoice = null;
  session = null; pendingId = null; current = 0; draft = null;
  persist(); clearError(); showScreen('setup'); renderMetadata();
  $('review-list').hidden = true;
  text('review-button', 'Lihat Pembahasan');
  $('review-button').setAttribute('aria-expanded', 'false');
  $('tab-start').click();
  $('start-button').focus();
});
$('retry').addEventListener('click', loadPage);
function suspendQuestion() {
  if (!session || session.finished) return;
  pauseQuestion();
  persist();
}
window.addEventListener('pagehide', suspendQuestion);
window.addEventListener('pageshow', resumeQuestion);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspendQuestion();
  else if (session && !session.finished && !busy) runAction(async () => acceptSnapshot(await api(sessionPath()), true));
});
window.addEventListener('beforeunload', (event) => {
  if (isDirty()) { event.preventDefault(); event.returnValue = ''; }
});
requestEntry(() => {
  showScreen('setup');
  setInterval(tick, 250);
  loadPage();
  initArithmeticDrill();
});
