import benchmark from '../test/bench-results.json';
import { MAX_BYTES, encode, decodeFile, outputName } from './encoding.mjs';

const $ = (id) => document.getElementById(id);
const demo = `local function price(amount, rate)
  if amount < 0 then return nil, 'Jumlah tidak valid' end
  if amount > 100 then rate = rate * 0.9 end
  return amount * rate, 'Total belanja'
end

local total, label = price(120, 5)
print(label, total)
`;
let filename = 'main.lua', encoding = 'utf-8', result = null, worker = null, deadline = null;
const formatBytes = (n) => n < 1024 ? `${n} byte` : `${(n / 1024).toFixed(1)} KiB`;
const controls = ['source', 'flatten', 'seed', 'keep-names', 'pretty', 'generate', 'upload', 'file-input', 'demo', 'clear'];

function notice(text, kind = '') {
  $('notice').className = `notice ${kind}`;
  $('notice-text').textContent = text;
}
function lines(textarea, target) {
  const count = Math.min(textarea.value.split('\n').length, 20000);
  target.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
  target.scrollTop = textarea.scrollTop;
}
function clearResult() {
  result = null;
  $('output').value = '';
  $('copy').disabled = true; $('download').disabled = true;
  $('output-badge').textContent = 'BELUM DIPROSES';
  $('output-info').textContent = 'Menunggu transformasi';
  for (const stat of ['renamed', 'strings', 'size', 'time']) $(`stat-${stat}`).textContent = '-';
  lines($('output'), $('output-lines'));
}
function updateSource() {
  clearResult();
  try { $('source-info').textContent = `${formatBytes(encode($('source').value, encoding).length)} · ${encoding === 'utf-8' ? 'UTF-8' : 'LATIN-1'}`; }
  catch (error) { notice(error.message, 'error'); return; }
  lines($('source'), $('input-lines'));
  notice('Source atau opsi berubah. Klik Obfuscate source untuk membuat hasil baru.');
}
function setBusy(value, reading = false) {
  for (const name of controls) $(name).disabled = value;
  document.querySelectorAll('input[name="profile"]').forEach((input) => { input.disabled = value; });
  $('generate-label').textContent = value ? (reading ? 'Membaca berkas…' : 'Memproses…') : 'Obfuscate source';
  $('cancel').hidden = !value || reading;
}
function finish() {
  clearTimeout(deadline); deadline = null;
  worker?.terminate(); worker = null;
  setBusy(false);
}
function loadSource(text, name = 'main.lua', mode = 'utf-8') {
  $('source').value = text; filename = name; encoding = mode;
  $('file-name').textContent = filename;
  $('output-name').textContent = outputName(filename);
  $('file-input').value = '';
  updateSource();
}
function randomSeed() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
}
$('source').addEventListener('input', updateSource);
$('source').addEventListener('scroll', () => { $('input-lines').scrollTop = $('source').scrollTop; });
$('output').addEventListener('scroll', () => { $('output-lines').scrollTop = $('output').scrollTop; });
$('source').addEventListener('keydown', (event) => {
  if (event.key === 'Tab' && !event.shiftKey) {
    event.preventDefault();
    $('source').setRangeText('  ', $('source').selectionStart, $('source').selectionEnd, 'end');
    updateSource();
  }
});
for (const name of ['flatten', 'seed', 'pretty', 'keep-names']) $(name).addEventListener('input', updateSource);
document.querySelectorAll('input[name="profile"]').forEach((input) => input.addEventListener('change', () => {
  $('profile-note').textContent = input.value === 'fast'
    ? 'Benchmark lokal: 1,00–1,06× waktu asli. String tetap terbaca pada profil fast.'
    : 'Benchmark lokal: 0,99–1,16× waktu asli. Bukan jaminan untuk setiap script.';
  updateSource();
}));
$('demo').addEventListener('click', () => loadSource(demo));
$('clear').addEventListener('click', () => loadSource(''));
$('upload').addEventListener('click', () => $('file-input').click());
async function loadFile(file) {
  if (!file || worker) return;
  clearResult();
  if (!/\.(lua|txt)$/i.test(file.name)) { notice('Pilih berkas .lua atau .txt, bukan bytecode.', 'error'); return; }
  if (file.size > MAX_BYTES) { notice('Berkas melebihi batas 2 MiB.', 'error'); return; }
  setBusy(true, true);
  try {
    const decoded = decodeFile(new Uint8Array(await file.arrayBuffer()));
    loadSource(decoded.text, file.name, decoded.encoding);
    notice(`Berkas ${file.name} dimuat. Source tidak diunggah ke server.`);
  } catch (error) { notice(`Gagal membaca berkas: ${error.message}`, 'error'); }
  finally { setBusy(false); }
}
$('file-input').addEventListener('change', () => loadFile($('file-input').files[0]));
$('dropzone').addEventListener('dragover', (event) => {
  event.preventDefault(); if (!worker && !$('source').disabled) $('dropzone').classList.add('dragover');
});
$('dropzone').addEventListener('dragleave', () => $('dropzone').classList.remove('dragover'));
$('dropzone').addEventListener('drop', (event) => {
  event.preventDefault(); $('dropzone').classList.remove('dragover');
  if (!$('source').disabled) loadFile(event.dataTransfer.files[0]);
});
$('generate').addEventListener('click', () => {
  if (worker) return;
  clearResult();
  let bytes;
  try {
    bytes = encode($('source').value, encoding);
    if (!$('source').value.trim()) throw new Error('Source masih kosong. Tempel Lua atau muat contoh.');
    if (bytes.length > MAX_BYTES) throw new Error('Source melebihi batas 2 MiB.');
  } catch (error) { notice(error.message, 'error'); return; }
  const seed = $('seed').value || randomSeed();
  const options = { seed, profile: document.querySelector('input[name="profile"]:checked').value,
    pretty: $('pretty').checked, rename: !$('keep-names').checked,
    flatten: $('flatten').value.split(',').map((s) => s.trim()).filter(Boolean) };
  setBusy(true);
  notice('Memproses AST di Web Worker. Lua tidak dijalankan.');
  try {
    worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      finish();
      if (!data.ok) { notice(`Transformasi gagal: ${data.message}`, 'error'); return; }
      result = { ...data, seed };
      const outputBytes = encode(data.code, 'latin1');
      $('output').value = encoding === 'utf-8' ? new TextDecoder().decode(outputBytes) : data.code;
      $('copy').disabled = false; $('download').disabled = false;
      $('output-badge').textContent = 'BUILD SELESAI';
      $('output-info').textContent = `${formatBytes(data.stats.outputBytes)} · ${data.stats.flattened} fungsi di-flatten`;
      $('stat-renamed').textContent = data.stats.renamed;
      $('stat-strings').textContent = data.stats.strings;
      $('stat-size').textContent = `${(data.stats.outputBytes / data.stats.inputBytes).toFixed(2)}×`;
      $('stat-time').textContent = `${data.elapsed.toFixed(1)} ms`;
      lines($('output'), $('output-lines'));
      notice(`Build selesai. Seed: ${seed}. Belum diuji pada runtime host-mu.`, 'success');
    };
    worker.onerror = () => { finish(); notice('Worker gagal dimuat. Muat ulang halaman dan coba lagi.', 'error'); };
    deadline = setTimeout(() => { finish(); notice('Transformasi melewati 15 detik dan dibatalkan. Kurangi source atau opsi flatten.', 'error'); }, 15000);
    worker.postMessage({ bytes: bytes.buffer, options }, [bytes.buffer]);
  } catch (error) { finish(); notice(error.message, 'error'); }
});
$('cancel').addEventListener('click', () => { finish(); clearResult(); notice('Transformasi dibatalkan. Source tetap tersimpan di editor.'); });
$('copy').addEventListener('click', async () => {
  if (!result) return;
  try { await navigator.clipboard.writeText($('output').value); notice('Kode disalin ke clipboard.', 'success'); }
  catch { notice('Clipboard tidak tersedia. Pilih kode pada panel hasil dan salin manual.', 'error'); }
});
$('download').addEventListener('click', () => {
  if (!result) return;
  const url = URL.createObjectURL(new Blob([encode(result.code, 'latin1')], { type: 'text/plain' }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = outputName(filename);
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notice(`${outputName(filename)} diunduh. Uji hasilnya pada host milikmu.`, 'success');
});

function showView(name) {
  if (!['workspace', 'comparison', 'guide'].includes(name)) name = 'workspace';
  for (const view of document.querySelectorAll('.view')) view.hidden = view.id !== `view-${name}`;
  document.querySelectorAll('.nav-item').forEach((button) => {
    const active = button.dataset.view === name;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  $('breadcrumb').textContent = { workspace: 'Workspace', comparison: 'Perbandingan', guide: 'Panduan' }[name];
}
document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => {
  location.hash = button.dataset.view;
  showView(button.dataset.view);
}));
window.addEventListener('hashchange', () => showView(location.hash.slice(1)));
showView(location.hash.slice(1));
const comparisons = [
  ['Guard / Fast', 'Rendah', 'Rename local, komentar dibuang. Literal string terbaca.', '1,00–1,06×'],
  ['Guard / Balanced', 'Rendah–menengah', 'Masking reversibel; decoder dan seed ikut dikirim.', '0,99–1,16×'],
  ['Guard / Flatten', 'Menengah terbatas', 'Dispatch hanya pada fungsi pilihan. Bukan VM khusus.', '4,31× fungsi pilihan'],
];
for (const row of comparisons) {
  const tr = document.createElement('tr');
  for (const value of row) { const td = document.createElement('td'); td.textContent = value; tr.append(td); }
  $('comparison-rows').append(tr);
}
for (const sample of benchmark.cases) {
  const heading = document.createElement('div'); heading.className = 'bench-workload';
  heading.textContent = { arithmetic: 'Aritmetika', strings: 'String & table', 'selected-function': 'Fungsi pilihan' }[sample.name];
  $('benchmark-bars').append(heading);
  for (const variant of sample.variants.filter((v) => v.profile !== 'original')) {
    const row = document.createElement('div'); row.className = 'bench-row';
    const label = document.createElement('span'); label.textContent = variant.profile;
    const track = document.createElement('div'); track.className = 'bench-track';
    const fill = document.createElement('div'); fill.className = `bench-fill ${variant.profile.includes('flatten') ? 'flatten' : ''}`;
    fill.style.width = `${variant.factor / 4.31 * 100}%`;
    const value = document.createElement('strong'); value.textContent = `${variant.factor.toFixed(2).replace('.', ',')}×`;
    track.append(fill); row.append(label, track, value); $('benchmark-bars').append(row);
  }
}
const benchmarkURL = URL.createObjectURL(new Blob([JSON.stringify(benchmark, null, 2)], { type: 'application/json' }));
$('benchmark-download').href = benchmarkURL;
window.addEventListener('pagehide', () => { finish(); URL.revokeObjectURL(benchmarkURL); });
loadSource(demo);
notice('Siap. Contoh Lua sudah dimuat. Pilih profil lalu klik Obfuscate source.');
