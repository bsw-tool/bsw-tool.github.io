'use strict';

const AiExport = (() => {
  const letters = 'ABCDE';
  const goals = {
    tutor: 'Jadilah tutor SKD CPNS. Kerjakan tiap soal langkah demi langkah, jelaskan alasan pilihan terbaik dan kesalahan saya jika ada. Beri satu latihan serupa.',
    fast: 'Tunjukkan cara tercepat yang akurat untuk tiap soal SKD CPNS. Jelaskan ciri pola, langkah singkat, dan jebakan yang perlu dihindari.',
    weak: 'Analisis pola kesalahan dan waktu pengerjaan saya berdasarkan data yang tersedia. Kelompokkan kelemahan per materi dan usulkan prioritas latihan SKD CPNS.',
    verify: 'Kerjakan soal SKD CPNS ini secara mandiri. Tentukan pilihan terbaik dan jelaskan alasannya sebelum saya memberikan kunci pembanding. Tandai soal yang ambigu.',
    tkp: 'Evaluasi setiap opsi TKP berdasarkan kompetensi yang diuji. Urutkan kualitas tindakan, jelaskan perbedaannya, dan bandingkan dengan bobot jika tersedia.',
  };
  const seconds = ms => (ms / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' detik';

  function numbers(input, total) {
    const selected = new Set();
    for (const part of input.split(',')) {
      const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!match) return null;
      const from = Number(match[1]), to = Number(match[2] ?? match[1]);
      if (from < 1 || to < from || to > total) return null;
      for (let n = from; n <= to; n++) selected.add(n);
    }
    return selected;
  }

  function select(session, { sections, filter, manual, minimum, goal }) {
    const rows = [];
    session.questions.forEach((q, index) => {
      if (!sections.includes(q.section) || (goal === 'tkp' && q.section !== 'TKP')) return;
      const review = session.result.reviews[index];
      const ms = session.answers[index].duration_ms;
      const blank = review.choice === null;
      const below = !blank && review.points < 5;
      const include = {
        all: true,
        practice: blank || below,
        blank,
        wrong: below && q.section !== 'TKP',
        tkp: below && q.section === 'TKP',
        slow: !blank && Number.isFinite(ms) && ms >= minimum * 1000,
        manual: manual?.has(index + 1),
      };
      if (include[filter]) rows.push({ number: index + 1, q, review, ms });
    });
    return rows;
  }

  // Only explicitly selected fields go into the shared Markdown/PDF representation.
  function report(session, rows, goal, fields, instructions = false) {
    const include = name => goal !== 'verify' && fields.includes(name);
    const result = session.result;
    const blocks = [{ title: 1, text: 'Latihan SKD CPNS' }];
    if (instructions) {
      blocks.push({ text: goals[goal] + ' Gunakan nomor soal yang tertera. Jika informasi gambar tidak cukup, minta gambarnya dan jangan menebak.' });
    }
    blocks.push({ text: session.exam.title + ' · ' + rows.length + ' soal dipilih' });
    if (include('stats')) {
      const sections = result.sections.filter(s => s.count).map(s => s.section + ' ' + s.score + '/' + s.max_score);
      blocks.push({ text: 'Seluruh sesi: ' + sections.join(' · ') + '\nNilai: ' + result.score + '/' + result.max_score +
        ' · Dijawab: ' + result.answered + '/' + session.questions.length + ' · Durasi: ' + seconds(result.elapsed_seconds * 1000) });
    }
    for (const { number, q, review, ms } of rows) {
      blocks.push({ title: 2, number, text: 'Soal ' + number + ' · ' + q.section + ' · ' + q.topic });
      blocks.push({ text: q.prompt, image: q.prompt_image });
      const visual = q.options.every((option, i) => {
        const image = q.option_images?.[i];
        return image && (!option || option === image.alt);
      });
      q.options.forEach((option, i) => {
        blocks.push({ visual, label: letters[i] + '. ', text: option, image: q.option_images?.[i] });
      });
      if (include('answer')) blocks.push({ text: 'Jawaban saya: ' + (review.choice === null ? 'Tidak dijawab' : letters[review.choice]) });
      if (include('time') && review.choice !== null && Number.isFinite(ms)) blocks.push({ text: 'Waktu: ' + seconds(ms) });
      if (include('key')) {
        const weights = review.option_points.map((points, i) => letters[i] + '=' + points);
        blocks.push({ text: 'Kunci bank soal: ' + letters[review.best_choice] + ' · Bobot: ' + weights.join(', ') });
      }
      if (include('explanation')) blocks.push({ label: 'Pembahasan asli: ', text: review.explanation, image: review.explanation_image });
    }
    return blocks;
  }

  function markdown(blocks) {
    return blocks.map(({ title, label, text, image }) => {
      const alt = image?.alt || 'Lihat gambar di PDF';
      const description = image && !text.includes(alt) ? ' [Gambar: ' + alt + ']' : '';
      return (title ? '#'.repeat(title) + ' ' : label || '') + text + description;
    }).join('\n\n') + '\n';
  }

  function download(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  // The offline builder substitutes the bundled font here.
  async function loadFont() {
    const response = await fetch('./assets/roboto.ttf');
    if (!response.ok) throw new Error('Font tidak tersedia.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(binary);
  }

  // Preserve superscripts. Only normalize math italic letters missing from Roboto.
  function pdfText(text) {
    const replacements = { '→': '->', '⇒': '=>', '∘': '°', '∴': 'jadi', '∼': '~', '\t': '    ', '\u200b': '', '\ue020': ' ' };
    return text.replace(/[ℎ\u{1D434}-\u{1D467}]/gu, c => c.normalize('NFKC'))
      .replace(/[→⇒∘∴∼\t\u200b\ue020]/g, c => replacements[c]);
  }

  async function raster(data) {
    if (!data.src.startsWith('data:image/')) throw new Error('Gambar tidak tertanam.');
    const image = new Image();
    image.src = data.src;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(data.src.startsWith('data:image/svg') ? 3 : 1, 1700 / image.naturalWidth, 2400 / image.naturalHeight);
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = canvas.toDataURL('image/jpeg', 0.94);
    canvas.width = 0;
    return { jpeg, width: image.naturalWidth, height: image.naturalHeight };
  }

  async function pdf(blocks, progress) {
    const doc = new globalThis.jspdf.jsPDF({ unit: 'pt', format: 'a4', compress: true, putOnlyUsedFonts: true });
    doc.addFileToVFS('Roboto.ttf', await loadFont());
    doc.addFont('Roboto.ttf', 'Roboto', 'normal');
    doc.setFont('Roboto');
    const margin = 40, width = doc.internal.pageSize.width - 2 * margin;
    const bottom = doc.internal.pageSize.height - 44;
    let y = margin, count = 0, questionNumber;
    function space(height, continued = true) {
      if (y + height <= bottom) return;
      doc.addPage();
      y = margin;
      if (continued && questionNumber) {
        doc.text('Soal ' + questionNumber + ' (lanjutan)', margin, y + 12);
        y += 26;
      }
    }
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      const { title, image, label = '' } = block;
      // Keep the five visual choices together, each under its own letter.
      if (block.visual) {
        const options = [];
        while (blocks[i]?.visual) options.push(blocks[i++]);
        i--;
        space(123);
        const cell = width / options.length;
        for (const [j, option] of options.entries()) {
          const x = margin + cell * j;
          const pic = await raster(option.image);
          const scale = Math.min((cell - 8) / pic.width, 94 / pic.height);
          doc.text(option.label, x, y + 11);
          doc.addImage(pic.jpeg, 'JPEG', x, y + 18, pic.width * scale, pic.height * scale);
        }
        y += 123;
        continue;
      }
      if (title === 2) {
        questionNumber = block.number;
        if (!progress(++count)) return null;
        if (count % 4 === 0) await new Promise(resolve => setTimeout(resolve, 0));
        space(blocks[i + 1].image ? 300 : 125, false);
        y += 10;
      }
      const size = title === 1 ? 19 : title ? 14 : 11;
      doc.setFontSize(size);
      doc.setTextColor(title ? '#244e94' : '#192b43');
      let text = block.text;
      if (image && text.endsWith('\n\n' + image.alt)) text = text.slice(0, -image.alt.length - 2);
      if (image && text === image.alt) text = '';
      const lines = doc.splitTextToSize(pdfText(label + text), width);
      const pic = image ? await raster(image) : null;
      const scale = pic ? Math.min(0.85, width / pic.width, 590 / pic.height) : 0;
      const imageHeight = pic ? pic.height * scale + 5 : 0;
      const height = lines.length * size * 1.4 + imageHeight;
      if (height <= bottom - margin - 26) space(height);
      for (const line of lines) {
        space(size * 1.4);
        doc.text(line, margin, y + size);
        y += size * 1.4;
      }
      if (pic) {
        space(imageHeight);
        doc.addImage(pic.jpeg, 'JPEG', margin, y + 5, pic.width * scale, pic.height * scale);
        y += imageHeight;
      }
      y += 6;
    }
    const pages = doc.getNumberOfPages();
    doc.setFontSize(9);
    doc.setTextColor('#526681');
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.text('Latihan SKD CPNS     /     ' + i + ' dari ' + pages, margin, bottom + 22);
    }
    return doc.output('blob');
  }

  function open(session, index) {
    if (!session?.finished || !session.result) return;
    const get = id => document.getElementById('export-' + id);
    const dialog = document.getElementById('ai-export');
    const form = get('form');
    form.reset();
    const instructions = get('instructions');
    const preference = 'cpns.export.instructions';
    try { instructions.checked = localStorage.getItem(preference) === 'true'; } catch { /* Storage is optional. */ }
    instructions.onchange = () => {
      try { localStorage.setItem(preference, String(instructions.checked)); } catch { /* Use this dialog's choice. */ }
    };
    get('settings').inert = false;
    const sections = session.result.sections.filter(s => s.count);
    get('sections').replaceChildren(...sections.map(({ section }) => {
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = true;
      checkbox.value = section;
      label.append(checkbox, ' ' + section);
      return label;
    }));
    get('goal').querySelector('[value=tkp]').disabled = !sections.some(s => s.section === 'TKP');
    if (index !== undefined) {
      get('filter').value = 'manual';
      get('numbers').value = String(index + 1);
      get('fields').querySelector('[name=stats]').checked = false;
    }
    const buttons = [get('copy'), get('md'), get('pdf')];
    let rows, blocks, busy = false, closed = false;
    function update() {
      const filter = get('filter').value, goal = get('goal').value;
      for (const [name, active] of [['numbers', filter === 'manual'], ['seconds', filter === 'slow']]) {
        const input = get(name);
        input.disabled = input.hidden = input.labels[0].hidden = !active;
      }
      get('fields').hidden = goal === 'verify';
      get('blind').hidden = goal !== 'verify';
      const manual = filter === 'manual' ? numbers(get('numbers').value, session.questions.length) : null;
      const selected = [...get('sections').querySelectorAll(':checked')].map(el => el.value);
      const fields = [...get('fields').querySelectorAll(':checked')].map(el => el.name);
      const invalid = filter === 'manual' && !manual ? 'Masukkan nomor 1 hingga ' + session.questions.length + ', misalnya 1, 3-5.' :
        filter === 'slow' && !get('seconds').validity.valid ? 'Masukkan jumlah detik bulat minimal 1.' : '';
      rows = invalid ? [] : select(session, { sections: selected, goal, filter, manual, minimum: get('seconds').valueAsNumber });
      blocks = report(session, rows, goal, fields, instructions.checked);
      const images = blocks.filter(b => b.image).length;
      get('count').textContent = invalid || (rows.length ? rows.length + ' soal dipilih · ' + images + ' gambar' : 'Tidak ada soal yang cocok.');
      get('images').hidden = !images;
      get('status').textContent = '';
      get('text').hidden = true;
      for (const button of buttons) button.disabled = busy || !rows.length;
    }
    async function copy() {
      const content = markdown(blocks);
      try {
        await navigator.clipboard.writeText(content);
        if (!closed) get('status').textContent = 'Teks disalin. Tempelkan ke percakapan AI.';
      } catch {
        if (closed) return;
        get('status').textContent = 'Salin teks berikut secara manual.';
        get('text').hidden = false;
        get('text').value = content;
        get('text').select();
        get('text').scrollIntoView({ block: 'nearest' });
      }
    }
    form.oninput = update;
    dialog.onclose = () => {
      closed = true;
      form.oninput = dialog.onclose = null;
      for (const button of buttons) button.onclick = null;
      get('text').value = '';
    };
    get('copy').onclick = copy;
    get('md').onclick = () => download(new Blob([markdown(blocks)], { type: 'text/markdown;charset=utf-8' }), 'latihan-skd.md');
    get('pdf').onclick = async () => {
      busy = true;
      get('settings').inert = true;
      const total = rows.length;
      for (const button of buttons) button.disabled = true;
      get('status').textContent = 'Menyiapkan PDF…';
      try {
        const data = await pdf(blocks, n => {
          if (!closed) get('status').textContent = 'Membuat PDF · ' + n + ' / ' + total;
          return !closed;
        });
        if (!closed && data) {
          download(data, 'latihan-skd.pdf');
          get('status').textContent = 'PDF siap. Periksa unduhan browser.';
        }
      } catch (error) {
        console.error(error);
        if (!closed) get('status').textContent = 'Gagal membuat PDF. Coba pilih lebih sedikit soal atau unduh Markdown.';
      } finally {
        busy = false;
        if (!closed) get('settings').inert = false;
        if (!closed) for (const button of buttons) button.disabled = !rows.length;
      }
    };
    update();
    dialog.showModal();
    dialog.scrollTop = 0;
    if (index !== undefined) copy();
  }

  return { open, numbers, select, report, markdown, pdf };
})();
if (typeof module !== 'undefined') module.exports = AiExport;
