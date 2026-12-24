const $ = id => document.getElementById(id);
let paths = [];
let lastReport = null;
function renderFiles() {
  $('count').textContent = paths.length + ' file';
  $('scan').disabled = paths.length === 0;
  $('selected').innerHTML = paths.length ? '<div class="file-list">' + paths.map(p => '<div class="file-row">' + escapeHtml(p.split(/[\\/]/).pop()) + '<span class="muted">' + escapeHtml(p) + '</span></div>').join('') + '</div>' : '<div class="empty">Belum ada lagu. Tambahkan file atau folder album.</div>';
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
$('addFiles').onclick = async () => { paths = [...new Set([...paths, ...(await window.sunoguard.selectAudio())])]; renderFiles(); };
$('addFolder').onclick = async () => { paths = [...new Set([...paths, ...(await window.sunoguard.selectFolder())])]; renderFiles(); };
$('scan').onclick = async () => {
  $('scan').disabled = true; $('scan').textContent = 'MEMERIKSA...'; $('results').textContent = 'Sedang membaca file audio...';
  const report = await window.sunoguard.scan(paths);
  $('scan').textContent = 'PERIKSA SEKARANG'; $('scan').disabled = false;
  if (report.error) { $('results').textContent = report.error; return; }
  lastReport = report; $('save').disabled = false;
  $('results').innerHTML = '<div class="muted">Jumlah file diperiksa: ' + report.files_scanned + '</div><div class="result-list">' + report.results.map(r => '<div class="result-card"><strong>' + escapeHtml(r.name) + '</strong><div class="muted">' + (r.duration_seconds ?? '—') + ' detik · ' + (r.sample_rate ?? '—') + ' Hz · ' + (r.channels ?? '—') + ' channel</div><div>' + Object.entries(r.metadata).map(([k,v]) => '<span class="tag">' + escapeHtml(k) + ': ' + escapeHtml(v) + '</span>').join('') + '</div><p class="muted">' + escapeHtml(r.c2pa_check) + '</p>' + (r.warnings.length ? '<div class="warning">' + r.warnings.map(escapeHtml).join('<br>') + '</div>' : '<span class="tag">Tidak ada peringatan teknis dasar</span>') + '</div>').join('') + '</div><p class="muted">' + escapeHtml(report.disclaimer) + '</p>';
};
$('save').onclick = async () => { if (lastReport) await window.sunoguard.saveReport(lastReport); };
renderFiles();