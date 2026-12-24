const $ = id => document.getElementById(id);
let paths = [], lastReport = null, outputDir = null;
function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function renderFiles() {
  $('count').textContent = paths.length + ' file'; $('scan').disabled = paths.length === 0;
  $('batch').disabled = paths.length === 0 || !outputDir;
  $('outputPath').textContent = outputDir ? '📁 Folder output: ' + outputDir : 'Folder output belum dipilih.';
  $('selected').innerHTML = paths.length ? '<strong>' + paths.length + ' lagu siap diproses</strong><div class="muted">' + paths.slice(0,3).map(p => escapeHtml(p.split(/[\\/]/).pop())).join(' · ') + (paths.length > 3 ? ' · +' + (paths.length-3) + ' lagu lainnya' : '') + '</div>' : '<div class="empty">Belum ada folder atau lagu yang dipilih.</div>';
}
function renderReport(report) {
  lastReport = report; $('save').disabled = false;
  const s = report.summary || {};
  $('summary').innerHTML = '<span class="pill ready">🟢 READY ' + (s.READY||0) + '</span><span class="pill review">🟡 REVIEW ' + (s.REVIEW||0) + '</span><span class="pill failed">🔴 FAILED ' + (s.FAILED||0) + '</span>';
  $('exportApproved').disabled = !(report.results||[]).some(r => r.status === 'READY' && r.extension === '.mp3');
  $('results').innerHTML = '<div class="result-list">' + report.results.map((r,i) => {
    const status = r.status || 'REVIEW';
    const badge = status === 'READY' ? '<span class="pill ready">🟢 READY</span>' : status === 'FAILED' ? '<span class="pill failed">🔴 FAILED</span>' : '<span class="pill review">🟡 REVIEW</span>';
    const needsRepair = !r.metadata?.title || !r.metadata?.artist || !r.metadata?.album;
    const needs320 = Number(r.bitrate || 0) > 0 && Number(r.bitrate) < 320000;
    const fix = r.extension === '.mp3' && (needsRepair || needs320) ? '<button class="small fix" data-index="' + i + '">🛠 Lengkapi Metadata + 320 kbps</button>' : (status === 'REVIEW' ? '<span class="muted">Perlu pemeriksaan manual</span>' : '');
    const convert = '';
    return '<article class="result-card"><div class="result-top"><strong>' + escapeHtml(r.name) + '</strong>' + badge + '</div><div class="muted">' + (r.duration_seconds ?? '—') + ' detik · ' + (r.bitrate ? Math.round(r.bitrate/1000) + ' kbps' : 'bitrate —') + ' · ' + (r.sample_rate ?? '—') + ' Hz · ' + (r.channels ?? '—') + ' channel</div><div>' + Object.entries(r.metadata||{}).map(([k,v]) => '<span class="tag">' + escapeHtml(k) + ': ' + escapeHtml(v) + '</span>').join('') + '</div>' + (r.warnings?.length ? '<div class="warning">' + r.warnings.map(escapeHtml).join(' · ') + '</div>' : '<div class="success-text">File terbaca. Metadata artis dan album dapat dilengkapi otomatis.</div>') + '<div class="muted c2pa">' + escapeHtml(r.c2pa_check) + '</div>' + '<div class="result-actions">' + fix + convert + '</div></article>';
  }).join('') + '</div><p class="muted">' + escapeHtml(report.disclaimer) + '</p>';
  document.querySelectorAll('.convert').forEach(btn => btn.onclick = async () => {
    const r = lastReport.results[Number(btn.dataset.index)];
    if (!r || r.extension !== '.mp3') return;
    const proceed = confirm('Buat salinan MP3 320 kbps dari file ini? File asli tidak diubah. Catatan: konversi dari 192 ke 320 kbps tidak mengembalikan detail audio yang hilang dari sumber.');
    if (!proceed) return;
    btn.disabled = true; btn.textContent = 'MENGONVERSI...';
    try {
      const result = await window.sunoguard.convertMp3To320(r.file);
      if (result.canceled) { btn.disabled = false; btn.textContent = '🎧 Konversi ke 320 kbps'; return; }
      if (!result.success) throw new Error(result.error || 'Konversi gagal.');
      const report = await window.sunoguard.scan([result.output_file]);
      if (report.error) throw new Error(report.error);
      paths.push(result.output_file); renderFiles();
      const merged = lastReport.results.filter(x => x.file !== r.file).concat(report.results);
      renderReport({ ...report, files_scanned: merged.length, results: merged, summary: { READY: merged.filter(x=>x.status==='READY').length, REVIEW: merged.filter(x=>x.status==='REVIEW').length, FAILED: merged.filter(x=>x.status==='FAILED').length } });
      alert('Konversi selesai. Salinan 320 kbps tersimpan di:\n' + result.output_file + '\nBitrate sumber: ' + Math.round((result.source_bitrate||0)/1000) + ' kbps.');
    } catch (error) {
      alert('Konversi gagal: ' + (error?.message || error));
      btn.disabled = false; btn.textContent = '🔁 Coba Konversi Lagi';
    }
  });
  document.querySelectorAll('.fix').forEach(btn => {
    btn.onclick = async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const r = lastReport?.results?.[Number(btn.dataset.index)];
      if (!r || r.extension !== '.mp3') {
        alert('Perbaikan metadata otomatis saat ini khusus MP3.');
        return;
      }
      // Avoid window.prompt(): it is unreliable/unsupported in some Electron builds.
      // Use safe defaults and continue directly to the native output-folder picker.
      btn.disabled = true;
      btn.textContent = 'MEMPERBAIKI...';
      try {
        if (!window.sunoguard?.repairMetadata) {
          throw new Error('Fungsi perbaikan tidak tersedia. Tutup aplikasi lalu buka kembali versi terbaru.');
        }
        const result = await window.sunoguard.repairMetadata(r.file, '');
        if (result?.canceled) {
          btn.disabled = false;
          btn.textContent = '🛠 Lengkapi Metadata';
          return;
        }
        if (!result?.success || !result.output_file) {
          throw new Error(result?.error || 'Mesin perbaikan tidak mengembalikan file hasil.');
        }
        const report = await window.sunoguard.scan([result.output_file]);
        if (report?.error) throw new Error(report.error);
        paths = [...new Set([...paths, result.output_file])];
        renderFiles();
        const merged = lastReport.results.filter(x => x.file !== r.file).concat(report.results || []);
        renderReport({
          ...report,
          files_scanned: merged.length,
          results: merged,
          summary: {
            READY: merged.filter(x => x.status === 'READY').length,
            REVIEW: merged.filter(x => x.status === 'REVIEW').length,
            FAILED: merged.filter(x => x.status === 'FAILED').length
          }
        });
        const bitrateNote = result.converted_to_320 ? 'Bitrate: ' + Math.round((result.source_bitrate || 0) / 1000) + ' → ' + Math.round((result.output_bitrate || 0) / 1000) + ' kbps.' : 'Bitrate sumber sudah 320 kbps atau lebih; audio tidak dikonversi ulang.';
        alert('Salinan SENJA NADA siap!\\nArtis: ' + result.artist + '\\nAlbum: ' + result.album + '\\n' + bitrateNote + '\\nFile asli tetap aman.\\n' + result.output_file);
      } catch (error) {
        alert('Perbaikan gagal: ' + (error?.message || String(error)));
        btn.disabled = false;
        btn.textContent = '🛠 Coba Lagi';
      }
    };
  });
}
$('addFiles').onclick = async () => { paths = [...new Set([...paths, ...(await window.sunoguard.selectAudio())])]; renderFiles(); };
$('addFolder').onclick = async () => { paths = [...new Set([...paths, ...(await window.sunoguard.selectFolder())])]; renderFiles(); };
$('chooseOutput').onclick = async () => { const chosen = await window.sunoguard.selectOutputFolder(); if (chosen) outputDir = chosen; renderFiles(); };
$('batch').onclick = async () => {
  if (!paths.length || !outputDir) return;
  const ok = confirm('Proses semua lagu yang dipilih? Hasil akan disimpan ke folder output. File asli tidak diubah. Proses berjalan satu per satu.');
  if (!ok) return;
  $('batch').disabled = true; $('batch').textContent = 'SEDANG MEMPROSES...';
  $('progressText').textContent = 'Sedang memproses ' + paths.length + ' lagu satu per satu...'; $('progressPct').textContent = 'Mohon tunggu'; $('progressFill').style.width = '35%'; $('results').textContent = 'SunoGuard sedang menyiapkan lagu. File asli tidak diubah.';
  try {
    const result = await window.sunoguard.batchProcess(paths, outputDir);
    if (!result || result.error) throw new Error(result?.error || 'Batch gagal.');
    const detail = (result.results || []).map(x => ({ file: x.file, success: x.success, skipped: x.skipped || false, error: x.error || null, output_file: x.output_file || null }));
    const report = await window.sunoguard.scan([outputDir]);
    if (!report.error) renderReport(report);
    $('progressText').textContent = 'Proses selesai'; $('progressPct').textContent = result.processed + '/' + result.total + ' berhasil'; $('progressFill').style.width = '100%';
    $('results').insertAdjacentHTML('afterbegin', '<div class="notice"><strong>Batch selesai!</strong> Total: ' + result.total + ' · Berhasil: ' + result.processed + ' · Dilewati: ' + result.skipped + ' · Gagal: ' + result.failed + '<br>Folder hasil: ' + escapeHtml(result.output_dir) + '</div>');
    alert('Batch selesai!\\nTotal: ' + result.total + '\\nBerhasil: ' + result.processed + '\\nDilewati: ' + result.skipped + '\\nGagal: ' + result.failed + '\\nFolder: ' + result.output_dir);
  } catch (error) {
    alert('Batch gagal: ' + (error?.message || error));
    $('results').textContent = error?.message || String(error);
  } finally {
    $('batch').textContent = '⚡ PROSES SEMUA LAGU'; renderFiles();
  }
};
$('scan').onclick = async () => {
  $('scan').disabled = true; $('scan').textContent = 'MEMERIKSA...'; $('results').textContent = 'Sedang membaca file audio...';
  const report = await window.sunoguard.scan(paths); $('scan').textContent = 'PERIKSA SEKARANG'; $('scan').disabled = false;
  if (report.error) { $('results').textContent = report.error; return; } renderReport(report);
};
$('exportApproved').onclick = async () => {
  const files = lastReport.results.filter(r => r.status === 'READY' && r.extension === '.mp3').map(r => r.file);
  const result = await window.sunoguard.exportApproved(files);
  if (result.success) alert('Selesai! ' + result.copied + ' MP3 disimpan. Dilewati: ' + result.skipped + '\nFolder: ' + result.folder);
};
$('save').onclick = async () => { if (lastReport) await window.sunoguard.saveReport(lastReport); };
renderFiles();
