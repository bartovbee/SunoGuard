const $ = id => document.getElementById(id);
let paths = [], lastReport = null;
function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function renderFiles() {
  $('count').textContent = paths.length + ' file'; $('scan').disabled = paths.length === 0;
  $('selected').innerHTML = paths.length ? '<div class="file-list">' + paths.map(p => '<div class="file-row">' + escapeHtml(p.split(/[\\/]/).pop()) + '<span class="muted">' + escapeHtml(p) + '</span></div>').join('') + '</div>' : '<div class="empty">Belum ada lagu. Tambahkan file atau folder album.</div>';
}
function renderReport(report) {
  lastReport = report; $('save').disabled = false;
  const s = report.summary || {};
  $('summary').innerHTML = '<span class="pill ready">🟢 READY ' + (s.READY||0) + '</span><span class="pill review">🟡 REVIEW ' + (s.REVIEW||0) + '</span><span class="pill failed">🔴 FAILED ' + (s.FAILED||0) + '</span>';
  $('exportApproved').disabled = !(report.results||[]).some(r => r.status === 'READY' && r.extension === '.mp3');
  $('results').innerHTML = '<div class="result-list">' + report.results.map((r,i) => {
    const status = r.status || 'REVIEW';
    const badge = status === 'READY' ? '<span class="pill ready">🟢 READY</span>' : status === 'FAILED' ? '<span class="pill failed">🔴 FAILED</span>' : '<span class="pill review">🟡 REVIEW</span>';
    const fix = status === 'READY' ? '' : '<button class="small fix" data-index="' + i + '">🛠 Perbaiki Agar Hijau</button>';
    return '<article class="result-card"><div class="result-top"><strong>' + escapeHtml(r.name) + '</strong>' + badge + '</div><div class="muted">' + (r.duration_seconds ?? '—') + ' detik · ' + (r.bitrate ? Math.round(r.bitrate/1000) + ' kbps' : 'bitrate —') + ' · ' + (r.sample_rate ?? '—') + ' Hz · ' + (r.channels ?? '—') + ' channel</div><div>' + Object.entries(r.metadata||{}).map(([k,v]) => '<span class="tag">' + escapeHtml(k) + ': ' + escapeHtml(v) + '</span>').join('') + '</div>' + (r.warnings?.length ? '<div class="warning">' + r.warnings.map(escapeHtml).join(' · ') + '</div>' : '<div class="success-text">Metadata wajib lengkap dan file terbaca.</div>') + '<div class="muted c2pa">' + escapeHtml(r.c2pa_check) + '</div>' + fix + '</article>';
  }).join('') + '</div><p class="muted">' + escapeHtml(report.disclaimer) + '</p>';
  document.querySelectorAll('.fix').forEach(btn => btn.onclick = async () => {
    const r = lastReport.results[Number(btn.dataset.index)];
    if (!r || r.extension !== '.mp3') { alert('Perbaikan metadata otomatis saat ini khusus MP3.'); return; }
    const album = prompt('Nama album untuk metadata:', r.metadata?.album || r.file.split(/[\\\\/]/).slice(-2,-1)[0] || 'Senja Nada');
    if (album === null) return;
    btn.disabled = true; btn.textContent = 'MEMPERBAIKI...';
    let result;
    try {
      result = await window.sunoguard.repairMetadata(r.file, album.trim() || 'Senja Nada');
    } catch (error) {
      alert('Perbaikan gagal: ' + (error?.message || error));
      btn.disabled = false; btn.textContent = '🛠 Coba Lagi'; return;
    }
    if (result.canceled) { btn.disabled = false; btn.textContent = '🛠 Perbaiki Agar Hijau'; return; }
    if (!result.success) { alert(result.error || 'Perbaikan gagal.'); btn.disabled = false; btn.textContent = '🛠 Coba Lagi'; return; }
    alert('Salinan berhasil diperbaiki:\n' + result.output_file + '\n\nFile asli tetap aman. Memeriksa ulang salinan sekarang.');
    const report = await window.sunoguard.scan([result.output_file]);
    if (!report.error) { paths.push(result.output_file); renderFiles(); const merged = lastReport.results.filter(x => x.file !== r.file).concat(report.results); renderReport({ ...report, files_scanned: merged.length, results: merged, summary: { READY: merged.filter(x=>x.status==='READY').length, REVIEW: merged.filter(x=>x.status==='REVIEW').length, FAILED: merged.filter(x=>x.status==='FAILED').length } }); }
  });
}
$('addFiles').onclick = async () => { paths = [...new Set([...paths, ...(await window.sunoguard.selectAudio())])]; renderFiles(); };
$('addFolder').onclick = async () => { paths = [...new Set([...paths, ...(await window.sunoguard.selectFolder())])]; renderFiles(); };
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
