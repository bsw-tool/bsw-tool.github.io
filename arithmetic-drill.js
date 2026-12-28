function initArithmeticDrill() {
  'use strict';
  const E = globalThis.ArithmeticDrill;
  const key = `cpns.arithmetic.v1:${location.pathname}`;
  const root = document.createElement('dialog');
  root.id = 'arithmetic-drill';
  const digitOptions = Array.from({ length: E.MAX_DIGITS }, (_, i) => `<option value="${i + 1}">${i + 1} digit</option>`).join('');
  root.setAttribute('aria-labelledby', 'ad-title');
  root.innerHTML = `
    <div class="ad-shell">
      <header class="ad-header"><span class="ad-brand">± <strong>Hitung cepat</strong></span><theme-picker></theme-picker><button id="ad-close" type="button" class="ad-text-button">Kembali ke CAT</button></header>
      <div class="ad-intro"><p class="ad-eyebrow">LATIHAN MANDIRI · TIME ATTACK</p><h1 id="ad-title" tabindex="-1">Drill hitung</h1><p>Selesaikan sebanyak mungkin hitungan dengan benar sebelum waktu habis.</p></div>
      <p id="ad-storage-warning" class="ad-notice" role="status" hidden></p>
      <nav class="ad-tabs" aria-label="Mode drill"><button id="ad-tab-practice" type="button" aria-pressed="true">Operasi hitung</button><button id="ad-tab-factor" type="button" aria-pressed="false">Faktor prima</button><button id="ad-tab-stats" type="button" aria-pressed="false">Statistik</button></nav>
      <section id="ad-setup">
        <form id="ad-config">
          <fieldset id="ad-factor-settings" hidden>
            <legend>Faktor prima terkecil</legend>
            <p>Bagi angka yang muncul dengan faktor prima terkecilnya. Ketik hasil baginya saja.</p>
            <div class="ad-columns">
              <label>Minimum<select id="ad-digit-min">${digitOptions}</select></label>
              <label>Maksimum<select id="ad-digit-max">${digitOptions}</select></label>
            </div>
            <label class="ad-check"><input id="ad-include-primes" type="checkbox">Sertakan bilangan prima</label>
          </fieldset>
          <div id="ad-binary-settings">
          <fieldset><legend>Operasi</legend><div class="ad-operations">
            <label><input type="checkbox" name="ad-op" value="+" checked><span>+ <small>Tambah</small></span></label>
            <label><input type="checkbox" name="ad-op" value="-" checked><span>− <small>Kurang</small></span></label>
            <label><input type="checkbox" name="ad-op" value="*" checked><span>× <small>Kali</small></span></label>
            <label><input type="checkbox" name="ad-op" value="/" checked><span>÷ <small>Bagi</small></span></label>
          </div></fieldset>
          <div class="ad-columns">
            <fieldset><legend>Angka kiri</legend><label class="ad-label" for="ad-left-preset">Jumlah digit</label><select id="ad-left-preset"><option value="1">1 digit (1–9)</option><option value="2">2 digit (10–99)</option><option value="mixed">Campuran (1–99)</option><option value="custom">Rentang sendiri</option></select><div id="ad-left-custom" class="ad-range" hidden><label>Minimum<input id="ad-left-min" type="number" min="0" max="99" step="1" value="1" required></label><label>Maksimum<input id="ad-left-max" type="number" min="0" max="99" step="1" value="9" required></label></div></fieldset>
            <fieldset><legend>Angka kanan</legend><label class="ad-label" for="ad-right-preset">Jumlah digit</label><select id="ad-right-preset"><option value="1">1 digit (1–9)</option><option value="2">2 digit (10–99)</option><option value="mixed">Campuran (1–99)</option><option value="custom">Rentang sendiri</option></select><div id="ad-right-custom" class="ad-range" hidden><label>Minimum<input id="ad-right-min" type="number" min="0" max="99" step="1" value="1" required></label><label>Maksimum<input id="ad-right-max" type="number" min="0" max="99" step="1" value="9" required></label></div></fieldset>
          </div>
          </div>
          <fieldset><legend>Waktu &amp; hasil</legend><div class="ad-columns"><div><label class="ad-label" for="ad-duration">Durasi (detik)</label><input id="ad-duration" type="number" min="10" max="1800" step="1" value="60" required><div class="ad-presets"><button type="button" data-duration="30">30 dtk</button><button type="button" data-duration="60">1 mnt</button><button type="button" data-duration="120">2 mnt</button></div><small>Custom: 10 detik–30 menit.</small></div><div id="ad-binary-results"><label class="ad-label" for="ad-division">Hasil pembagian</label><select id="ad-division"><option value="integer">Bilangan bulat</option><option value="decimal">Bulat &amp; desimal (maks. 2 angka)</option></select><label class="ad-check"><input id="ad-negatives" type="checkbox">Izinkan hasil pengurangan negatif</label></div></div></fieldset>
          <p id="ad-pool-info" class="ad-muted"></p><p id="ad-config-error" class="ad-error" role="alert"></p>
          <button type="submit" class="ad-primary ad-start">Mulai time attack</button>
          <p class="ad-muted ad-help">Jawab dengan keyboard + Enter atau tombol angka. Soal dibuat saat sesi berjalan. Waktu terus berjalan saat pindah tab atau memuat ulang halaman.</p>
        </form>
      </section>
      <section id="ad-play" hidden aria-label="Latihan berlangsung">
        <div class="ad-live"><div><span>Sisa waktu</span><output id="ad-timer" aria-label="Sisa waktu">01:00</output></div><div><span>Benar</span><strong id="ad-live-correct">0</strong></div><div><span>Dijawab</span><strong id="ad-live-answered">0</strong></div></div>
        <progress id="ad-time-progress" aria-label="Waktu tersisa" max="60" value="60"></progress>
        <form id="ad-answer-form" autocomplete="off"><label id="ad-question" for="ad-answer"></label><input id="ad-answer" type="text" inputmode="decimal" maxlength="10" autocomplete="off" spellcheck="false" aria-describedby="ad-answer-error" placeholder="Jawaban" aria-label="Jawaban hitungan"><p id="ad-answer-error" class="ad-error" role="alert"></p>
          <div class="ad-keypad" aria-label="Tombol angka">${['7', '8', '9', '4', '5', '6', '1', '2', '3', '−', '0', ','].map(v => `<button type="button" data-key="${v}">${v}</button>`).join('')}<button type="button" data-key="backspace" aria-label="Hapus satu karakter">⌫</button><button class="ad-primary ad-submit" type="submit">Jawab ↵</button></div>
        </form>
        <p id="ad-feedback" class="ad-feedback" role="status" aria-live="polite">Ketik jawaban, lalu tekan Enter.</p>
        <div class="ad-play-actions"><button id="ad-skip" type="button" class="ad-text-button">Lewati soal</button><button id="ad-finish" type="button" class="ad-text-button">Akhiri sesi</button></div>
      </section>
      <section id="ad-result" hidden><h2 id="ad-result-title" tabindex="-1">Hasil latihan</h2><p id="ad-result-context" class="ad-muted"></p><div id="ad-result-cards" class="ad-cards"></div><p id="ad-result-record" class="ad-notice"></p><div id="ad-breakdown"></div><details id="ad-mistakes"><summary>Koreksi jawaban &amp; soal dilewati (maks. 20 terakhir)</summary><ul id="ad-mistake-list"></ul></details><div class="ad-actions"><button id="ad-again" class="ad-primary" type="button">Ulangi pengaturan ini</button><button id="ad-settings" type="button">Atur latihan</button></div></section>
      <section id="ad-stats" hidden><h2>Perkembangan latihan</h2><label class="ad-label" for="ad-stats-filter">Riwayat yang ditampilkan</label><select id="ad-stats-filter"><option value="matching">Pengaturan latihan saat ini</option><option value="all">Semua pengaturan</option></select><p id="ad-stats-context" class="ad-muted"></p><div id="ad-stats-cards" class="ad-cards"></div><p id="ad-stats-empty" class="ad-notice" hidden>Belum ada sesi. Mulai time attack pertama untuk melihat perkembanganmu.</p><div id="ad-trend-wrap"><h3>Benar per menit · 12 sesi terakhir</h3><p class="ad-muted">Bandingkan pengaturan yang sama untuk melihat perkembangan yang setara.</p><div id="ad-trend" class="ad-trend" role="img"></div></div><div id="ad-history" class="ad-history"></div><p class="ad-muted">Menyimpan 100 sesi terakhir di browser ini. Rekor dihitung dari sesi dengan durasi penuh dan pengaturan yang sama. Menghapus data situs juga menghapus riwayat.</p></section>
    </div>`;
  document.body.append(root);
  const $ = id => document.getElementById(`ad-${id}`);
  const text = (id, value) => { $(id).textContent = value; };
  const make = (tag, value, cls) => { const n = document.createElement(tag); n.textContent = value; if (cls) n.className = cls; return n; };
  let settings = E.config(E.DEFAULTS), history = [], session = null, interval = null, result = null, view = 'setup';
  let storage = null;
  function warn(message) { text('storage-warning', message); $('storage-warning').hidden = false; }
  try {
    storage = localStorage;
    const saved = JSON.parse(storage.getItem(key) || 'null');
    if (saved) {
      if (saved.version !== 1 || !Array.isArray(saved.history)) throw new Error('format');
      settings = E.config(saved.settings);
      history = saved.history.filter(E.validSummary).slice(-100);
      if (history.length !== Math.min(saved.history.length, 100)) warn('Sebagian riwayat rusak dan tidak dapat dimuat.');
      if (saved.active) {
        try { session = E.Session.restore(saved.active); }
        catch { warn('Sesi aktif tersimpan rusak. Silakan mulai sesi baru; riwayat yang valid tetap tersedia.'); }
      }
    }
  } catch { warn('Data lokal tidak dapat dibaca. Riwayat tersedia selama halaman ini terbuka; penyimpanan akan dicoba saat latihan.'); }
  function persist() {
    try {
      if (!storage) throw new Error('unavailable');
      storage.setItem(key, JSON.stringify({ version: 1, settings, history, active: session && !session.state.finished ? session.snapshot() : null }));
    } catch { warn('Penyimpanan browser tidak tersedia atau penuh. Progres hanya bertahan selama halaman ini terbuka.'); }
  }
  const presets = { '1': [1, 9], '2': [10, 99], mixed: [1, 99] };
  let factorMode = E.isFactor(settings);
  function fillSettings() {
    const binary = factorMode ? E.DEFAULTS : settings;
    for (const input of root.querySelectorAll('[name="ad-op"]')) input.checked = binary.operations.includes(input.value);
    for (const side of ['left', 'right']) {
      const range = binary[side];
      $(`${side}-preset`).value = Object.keys(presets).find(k => String(presets[k]) === String(range)) || 'custom';
      $(`${side}-min`).value = range[0]; $(`${side}-max`).value = range[1];
    }
    $('duration').value = settings.duration;
    $('division').value = binary.division;
    $('negatives').checked = binary.negatives;
    $('digit-min').value = settings.digits?.[0] ?? 1;
    $('digit-max').value = settings.digits?.[1] ?? 3;
    $('include-primes').checked = !!settings.includePrimes;
    updateConfig();
  }
  function readSettings() {
    if (factorMode) return E.config({
      operations: ['factor'], digits: [Number($('digit-min').value), Number($('digit-max').value)],
      duration: $('duration').valueAsNumber, includePrimes: $('include-primes').checked,
    });
    const range = side => presets[$(`${side}-preset`).value] || [$(`${side}-min`).valueAsNumber, $(`${side}-max`).valueAsNumber];
    return E.config({ operations: [...root.querySelectorAll('[name="ad-op"]:checked')].map(n => n.value), left: range('left'), right: range('right'), duration: $('duration').valueAsNumber, negatives: $('negatives').checked, division: $('division').value });
  }
  function updateConfig() {
    $('factor-settings').hidden = !factorMode;
    $('binary-settings').hidden = $('binary-results').hidden = factorMode;
    for (const side of ['left', 'right']) {
      const custom = !factorMode && $(`${side}-preset`).value === 'custom';
      $(`${side}-custom`).hidden = !custom;
      $(`${side}-min`).disabled = $(`${side}-max`).disabled = !custom;
    }
    $('division').disabled = !root.querySelector('[name="ad-op"][value="/"]').checked;
    $('negatives').disabled = !root.querySelector('[name="ad-op"][value="-"]').checked;
    try {
      const c = readSettings(), p = E.pools(c);
      settings = c;
      text('config-error', '');
      text('pool-info', factorMode ? 'Setiap jumlah digit yang dipilih mendapat giliran secara acak.' :
        `${Object.values(p).reduce((n, pairs) => n + pairs.length, 0).toLocaleString('id-ID')} pasangan soal tersedia. Operasi bergiliran dan hasil dibuat bervariasi. Pasangan diacak ulang setelah habis.`);
      persist();
    } catch (error) { text('config-error', error.message); text('pool-info', ''); }
  }
  function description(c) {
    if (E.isFactor(c)) {
      const [min, max] = c.digits;
      return `Faktor prima · ${min === max ? min : c.digits.join('–')} digit · ${c.includePrimes ? 'termasuk prima' : 'komposit'} · ${c.duration} dtk`;
    }
    return `${c.operations.map(op => E.SYMBOLS[op]).join(' ')} · ${c.left.join('–')} dengan ${c.right.join('–')} · ${c.duration} dtk${c.operations.includes('-') && c.negatives ? ' · negatif diizinkan' : ''}${c.operations.includes('/') ? (c.division === 'integer' ? ' · bagi bulat' : ' · bagi desimal') : ''}`;
  }
  function show(next) {
    view = next;
    for (const id of ['setup', 'play', 'result', 'stats']) $(id).hidden = id !== next;
    $('tab-practice').setAttribute('aria-pressed', String(next !== 'stats' && !factorMode));
    $('tab-factor').setAttribute('aria-pressed', String(next !== 'stats' && factorMode));
    $('tab-stats').setAttribute('aria-pressed', String(next === 'stats'));
    $('tab-practice').disabled = $('tab-factor').disabled = $('tab-stats').disabled = next === 'play';
    root.scrollTop = 0;
  }
  function open() {
    if (!root.open) { root.showModal(); document.documentElement.classList.add('ad-open'); }
    if (session && !session.state.finished) resume();
    else { show(result ? 'result' : 'setup'); $('title').focus(); }
  }
  function close() {
    if (session && !session.state.finished) {
      if (!confirm('Akhiri latihan dan kembali ke CAT? Hasil saat ini tetap dicatat.')) return;
      finish();
    }
    root.close(); document.documentElement.classList.remove('ad-open');
  }
  function begin() {
    try {
      settings = readSettings();
      session = new E.Session(settings);
      result = null;
      persist();
      text('feedback', 'Ketik jawaban, lalu tekan Enter.');
      $('feedback').className = 'ad-feedback';
      resume();
    } catch (error) { text('config-error', error.message); show('setup'); }
  }
  function resume() {
    if (session.tick()) { finish(); return; }
    factorMode = E.isFactor(session.state.config);
    $('answer-form').classList.toggle('ad-integer', factorMode);
    $('answer').placeholder = factorMode ? 'Hasil bagi' : 'Jawaban';
    show('play'); renderQuestion(); renderLive();
    clearInterval(interval); interval = setInterval(renderLive, 100);
  }
  function renderQuestion() {
    const prompt = E.expression(session.state.current);
    text('question', factorMode ? prompt : `${prompt} = ?`);
    $('answer').value = ''; text('answer-error', '');
    // The on-screen keypad is always available on touch devices without covering the timer.
    $('answer').inputMode = matchMedia('(pointer: coarse)').matches ? 'none' : factorMode ? 'numeric' : 'decimal';
    $('answer').focus({ preventScroll: true });
  }
  function renderLive() {
    if (!session || session.state.finished) return;
    const now = Date.now();
    if (session.tick(now)) { finish(); return; }
    const seconds = Math.ceil((session.state.deadline - now) / 1000);
    text('timer', `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`);
    $('timer').classList.toggle('ad-urgent', seconds <= 10);
    $('time-progress').max = session.state.config.duration * 1000;
    $('time-progress').value = Math.max(0, session.state.deadline - now);
    const s = session.summary(now);
    text('live-correct', s.correct); text('live-answered', s.answered);
  }
  function respond(skipped = false) {
    if (!session || session.state.finished) return;
    const outcome = skipped ? session.skip() : session.submit($('answer').value);
    if (session.state.finished) { finish(); return; }
    if (!outcome.accepted) { text('answer-error', outcome.error || ''); return; }
    const a = outcome.result;
    const wrong = !a.skipped && !a.correct;
    const feedback = wrong ? `${fullCorrection(a)} (jawabanmu ${E.format(a.value)})` : correction(a);
    text('feedback', `${a.skipped ? 'Dilewati' : a.correct ? 'Benar' : 'Belum tepat'} · ${feedback}`);
    $('feedback').className = `ad-feedback ${a.correct ? 'ad-good' : 'ad-correction'}`;
    persist(); renderQuestion(); renderLive();
  }
  function correction(a) {
    return `${E.expression(a)} ${a.op === 'factor' ? '→' : '='} ${E.format(a.expected)}`;
  }
  function fullCorrection(a) {
    if (a.op !== 'factor') return correction(a);
    const quotient = a.expected / 100;
    return `${a.a} = ${a.a / quotient} × ${quotient}`;
  }
  const number = n => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  function cards(target, values) {
    $(target).replaceChildren(...values.map(([label, value]) => { const card = make('div', '', 'ad-card'); card.append(make('span', label), make('strong', String(value))); return card; }));
  }
  function operationTable(s) {
    const table = document.createElement('table');
    const caption = make('caption', 'Performa per operasi'); table.append(caption);
    const head = document.createElement('thead'), row = document.createElement('tr');
    for (const h of ['Operasi', 'Benar / jawab', 'Lewati', 'Rata-rata']) { const th = make('th', h); th.scope = 'col'; row.append(th); }
    head.append(row); table.append(head);
    const body = document.createElement('tbody');
    for (const op of s.config.operations) {
      const r = s.byOperation[op], tr = document.createElement('tr');
      for (const value of [E.SYMBOLS[op], `${r.correct} / ${r.answered}`, r.skipped, r.answered ? `${number(r.ms / r.answered / 1000)} dtk` : '—']) tr.append(make('td', String(value)));
      body.append(tr);
    }
    table.append(body); $('breakdown').replaceChildren(table);
  }
  function finish() {
    clearInterval(interval); interval = null;
    result = session.finish();
    const previous = E.progress(history.filter(r => r.id !== result.id), result.config).best;
    history = E.addHistory(history, result); persist();
    text('result-title', result.completed ? 'Waktu habis!' : 'Sesi diakhiri');
    text('result-context', `${description(result.config)} · waktu terpakai ${number(result.elapsedMs / 1000)} dtk`);
    cards('result-cards', [['Benar', result.correct], ['Dijawab', result.answered], ['Salah', result.wrong], ['Dilewati', result.skipped], ['Akurasi', `${number(result.accuracy)}%`], ['Benar / menit', number(result.perMinute)], ['Rata-rata / jawaban', `${number(result.averageMs / 1000)} dtk`]]);
    text('result-record', !result.completed ? 'Sesi berakhir lebih awal. Hasil disimpan, tetapi tidak dihitung sebagai rekor time attack.' : previous === null ? 'Sesi penuh pertama untuk pengaturan ini. Ini menjadi patokan latihan berikutnya.' : result.correct > previous ? `Rekor baru! Sebelumnya ${previous} benar, sekarang ${result.correct}.` : `Rekor pada pengaturan ini: ${Math.max(previous, result.correct)} benar. Selisih dari rekor sebelumnya: ${result.correct - previous}.`);
    operationTable(result);
    $('mistakes').hidden = !result.mistakes.length;
    $('mistakes').open = false;
    $('mistake-list').replaceChildren(...result.mistakes.map(a => make('li', `${fullCorrection(a)} · ${a.skipped ? 'dilewati' : `jawabanmu ${E.format(a.value)}`}`)));
    show('result'); $('result-title').focus();
  }
  function renderStats() {
    const all = $('stats-filter').value === 'all';
    const p = E.progress(history, settings), rows = all ? history : p.matching;
    text('stats-context', all ? 'Semua pengaturan. Kecepatan antar rentang dan durasi dapat berbeda.' : description(settings));
    const answered = rows.reduce((n, r) => n + r.answered, 0), correct = rows.reduce((n, r) => n + r.correct, 0);
    cards('stats-cards', [['Sesi', rows.length], ['Total benar', correct], ['Akurasi gabungan', `${number(answered ? correct / answered * 100 : 0)}%`], ['Rekor pengaturan saat ini', p.best === null ? '—' : `${p.best} benar`]]);
    $('stats-empty').hidden = !!rows.length;
    $('trend-wrap').hidden = !rows.length;
    const recent = rows.slice(-12), max = Math.max(1, ...recent.map(r => r.perMinute));
    const chart = $('trend'); chart.replaceChildren();
    chart.setAttribute('aria-label', recent.map((r, i) => `Sesi ${i + 1}: ${number(r.perMinute)} benar per menit`).join('; '));
    for (const [i, r] of recent.entries()) {
      const col = make('div', '', 'ad-bar-column');
      const bar = make('meter', '', 'ad-bar'); bar.min = 0; bar.max = max; bar.value = r.perMinute;
      bar.setAttribute('aria-label', `Sesi ${i + 1}: ${number(r.perMinute)} benar per menit`);
      col.append(make('span', number(r.perMinute)), bar, make('small', String(i + 1))); chart.append(col);
    }
    $('history').replaceChildren(...[...rows].reverse().map(r => {
      const card = make('article', '', 'ad-history-row');
      card.append(make('h3', new Date(r.startedAt).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })), make('p', description(r.config), 'ad-muted'), make('p', `${r.correct} benar / ${r.answered} dijawab · ${number(r.accuracy)}% · ${number(r.perMinute)} benar/mnt · ${r.skipped} dilewati`), make('small', r.completed ? 'Durasi penuh' : `Diakhiri awal · ${number(r.elapsedMs / 1000)} dtk`, r.completed ? 'ad-good' : 'ad-muted'));
      return card;
    }));
  }
  $('config').addEventListener('input', updateConfig);
  $('config').addEventListener('change', updateConfig);
  $('config').addEventListener('submit', event => { event.preventDefault(); begin(); });
  root.querySelectorAll('[data-duration]').forEach(button => button.addEventListener('click', () => { $('duration').value = button.dataset.duration; updateConfig(); }));
  $('answer-form').addEventListener('submit', event => { event.preventDefault(); respond(); });
  root.querySelectorAll('[data-key]').forEach(button => {
    button.addEventListener('pointerdown', event => event.preventDefault());
    button.addEventListener('click', () => {
      if (!session || session.tick()) { if (session) finish(); return; }
      const input = $('answer'), value = button.dataset.key;
      const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? start;
      if (value === 'backspace') input.setRangeText('', start === end ? Math.max(0, start - 1) : start, end, 'end');
      else if (value === '−') { input.value = input.value.startsWith('-') ? input.value.slice(1) : `-${input.value}`; input.setSelectionRange(input.value.length, input.value.length); }
      else if (input.value.length - (end - start) < input.maxLength) input.setRangeText(value, start, end, 'end');
      input.focus({ preventScroll: true });
    });
  });
  $('skip').addEventListener('click', () => respond(true));
  $('finish').addEventListener('click', () => { if (confirm('Akhiri sesi sekarang? Hasil akan dicatat sebagai sesi yang berakhir lebih awal.')) finish(); });
  $('close').addEventListener('click', close);
  root.addEventListener('cancel', event => { event.preventDefault(); close(); });
  $('again').addEventListener('click', begin);
  $('settings').addEventListener('click', () => { show('setup'); $('duration').focus(); });
  function chooseMode(factor) {
    if (factorMode !== factor) {
      factorMode = factor;
      result = null;
      updateConfig();
    }
    show(result ? 'result' : 'setup');
  }
  $('tab-practice').addEventListener('click', () => chooseMode(false));
  $('tab-factor').addEventListener('click', () => chooseMode(true));
  $('tab-stats').addEventListener('click', () => { renderStats(); show('stats'); });
  $('stats-filter').addEventListener('change', renderStats);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && session && !session.state.finished) renderLive(); });
  window.addEventListener('pagehide', persist);
  document.querySelector('[data-open-arithmetic]').addEventListener('click', open);
  fillSettings();
  if (session) { if (session.tick()) { root.showModal(); document.documentElement.classList.add('ad-open'); finish(); } else open(); }
}
