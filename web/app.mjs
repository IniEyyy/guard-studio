import benchmark from '../test/bench-results.json';
import { MAX_BYTES, encode, decodeFile, outputName } from './encoding.mjs';

const $ = (id) => document.getElementById(id);
const demo = `local function price(amount, rate)
  if amount < 0 then return nil, 'Invalid amount' end
  if amount > 100 then rate = rate * 0.9 end
  return amount * rate, 'Order total'
end

local total, label = price(120, 5)
print(label, total)
`;
let filename = 'main.lua', encoding = 'utf-8', result = null, worker = null, deadline = null;
const formatBytes = (n) => n < 1024 ? `${n} bytes` : `${(n / 1024).toFixed(1)} KiB`;
const controls = ['source', 'flatten', 'seed', 'keep-names', 'pretty', 'custom-rename', 'custom-strings', 'custom-numbers', 'custom-globals', 'custom-branches', 'generate', 'upload', 'file-input', 'demo', 'clear'];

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
  $('output-badge').textContent = 'NOT PROCESSED';
  $('output-info').textContent = 'Waiting for transformation';
  for (const stat of ['renamed', 'strings', 'constants', 'globals', 'size', 'time']) $(`stat-${stat}`).textContent = '-';
  lines($('output'), $('output-lines'));
}
function updateSource() {
  clearResult();
  try { $('source-info').textContent = `${formatBytes(encode($('source').value, encoding).length)} · ${encoding === 'utf-8' ? 'UTF-8' : 'LATIN-1'}`; }
  catch (error) { notice(error.message, 'error'); return; }
  lines($('source'), $('input-lines'));
  notice('Source or options changed. Click Obfuscate source to build a new result.');
}
function setBusy(value, reading = false) {
  for (const name of controls) $(name).disabled = value;
  document.querySelectorAll('input[name="profile"]').forEach((input) => { input.disabled = value; });
  $('generate-label').textContent = value ? (reading ? 'Reading file…' : 'Processing…') : 'Obfuscate source';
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
for (const name of ['flatten', 'seed', 'pretty', 'keep-names', 'custom-rename', 'custom-strings', 'custom-numbers', 'custom-globals', 'custom-branches']) $(name).addEventListener('input', updateSource);
const profileNotes = {
  fast: 'Local benchmark: 1.00–1.06× original time. Strings remain readable in the fast profile.',
  balanced: 'Local benchmark: 0.99–1.16× original time. Not a guarantee for every script.',
  custom: 'Custom: choose rename, string masking, constant encoding, global masking, and opaque branches independently. Flatten remains under Advanced options.',
};
function updateProfileControls(profile) {
  $('custom-options').hidden = profile !== 'custom';
  $('keep-names-option').hidden = profile === 'custom';
  $('profile-note').textContent = profileNotes[profile];
}
document.querySelectorAll('input[name="profile"]').forEach((input) => input.addEventListener('change', () => {
  updateProfileControls(input.value);
  updateSource();
}));
$('demo').addEventListener('click', () => loadSource(demo));
$('clear').addEventListener('click', () => loadSource(''));
$('upload').addEventListener('click', () => $('file-input').click());
async function loadFile(file) {
  if (!file || worker) return;
  clearResult();
  if (!/\.(lua|txt)$/i.test(file.name)) { notice('Choose a .lua or .txt file, not bytecode.', 'error'); return; }
  if (file.size > MAX_BYTES) { notice('File exceeds the 2 MiB limit.', 'error'); return; }
  setBusy(true, true);
  try {
    const decoded = decodeFile(new Uint8Array(await file.arrayBuffer()));
    loadSource(decoded.text, file.name, decoded.encoding);
    notice(`Loaded ${file.name}. Source is not uploaded to a server.`);
  } catch (error) { notice(`Could not read file: ${error.message}`, 'error'); }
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
    if (!$('source').value.trim()) throw new Error('Source is empty. Paste Lua or load the example.');
    if (bytes.length > MAX_BYTES) throw new Error('Source exceeds the 2 MiB limit.');
  } catch (error) { notice(error.message, 'error'); return; }
  const seed = $('seed').value || randomSeed();
  const profile = document.querySelector('input[name="profile"]:checked').value;
  const rename = profile === 'custom' ? $('custom-rename').checked : !$('keep-names').checked;
  const options = { seed, profile, pretty: $('pretty').checked, rename,
    maskStrings: profile === 'custom' && $('custom-strings').checked,
    encodeNumbers: profile === 'custom' && $('custom-numbers').checked,
    maskGlobals: profile === 'custom' && $('custom-globals').checked,
    opaqueBranches: profile === 'custom' && $('custom-branches').checked,
    flatten: $('flatten').value.split(',').map((s) => s.trim()).filter(Boolean) };
  setBusy(true);
  notice('Processing AST in a Web Worker. Lua is not executed.');
  try {
    worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      finish();
      if (!data.ok) { notice(`Transformation failed: ${data.message}`, 'error'); return; }
      result = { ...data, seed };
      const outputBytes = encode(data.code, 'latin1');
      $('output').value = encoding === 'utf-8' ? new TextDecoder().decode(outputBytes) : data.code;
      $('copy').disabled = false; $('download').disabled = false;
      $('output-badge').textContent = 'BUILD COMPLETE';
      $('output-info').textContent = `${formatBytes(data.stats.outputBytes)} · ${data.stats.flattened} flattened · ${data.stats.branches} branches`;
      $('stat-renamed').textContent = data.stats.renamed;
      $('stat-strings').textContent = data.stats.strings;
      $('stat-constants').textContent = data.stats.constants;
      $('stat-globals').textContent = data.stats.globals;
      $('stat-size').textContent = `${(data.stats.outputBytes / data.stats.inputBytes).toFixed(2)}×`;
      $('stat-time').textContent = `${data.elapsed.toFixed(1)} ms`;
      lines($('output'), $('output-lines'));
      notice(`Build complete. Seed: ${seed}. Not yet tested on your host runtime.`, 'success');
    };
    worker.onerror = () => { finish(); notice('Worker failed to load. Reload the page and try again.', 'error'); };
    deadline = setTimeout(() => { finish(); notice('Transformation exceeded 15 seconds and was cancelled. Reduce the source size or flatten options.', 'error'); }, 15000);
    worker.postMessage({ bytes: bytes.buffer, options }, [bytes.buffer]);
  } catch (error) { finish(); notice(error.message, 'error'); }
});
$('cancel').addEventListener('click', () => { finish(); clearResult(); notice('Transformation cancelled. Your source remains in the editor.'); });
$('copy').addEventListener('click', async () => {
  if (!result) return;
  try { await navigator.clipboard.writeText($('output').value); notice('Code copied to clipboard.', 'success'); }
  catch { notice('Clipboard unavailable. Select the code in the result panel and copy it manually.', 'error'); }
});
$('download').addEventListener('click', () => {
  if (!result) return;
  const url = URL.createObjectURL(new Blob([encode(result.code, 'latin1')], { type: 'text/plain' }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = outputName(filename);
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notice(`${outputName(filename)} downloaded. Test the result on your own host.`, 'success');
});

function showView(name) {
  if (!['workspace', 'comparison', 'guide'].includes(name)) name = 'workspace';
  for (const view of document.querySelectorAll('.view')) view.hidden = view.id !== `view-${name}`;
  document.querySelectorAll('.nav-item').forEach((button) => {
    const active = button.dataset.view === name;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  $('breadcrumb').textContent = { workspace: 'Workspace', comparison: 'Comparison', guide: 'Guide' }[name];
}
document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => {
  location.hash = button.dataset.view;
  showView(button.dataset.view);
}));
window.addEventListener('hashchange', () => showView(location.hash.slice(1)));
showView(location.hash.slice(1));
const comparisons = [
  ['Fast', 'Low', 'Locals renamed, comments removed. String literals remain readable.', '1.00–1.06×'],
  ['Balanced', 'Low to medium', 'Reversible masking; decoder and seed are shipped in the output.', '0.99–1.16×'],
  ['Custom: encode numbers', 'Low', 'Number and boolean literals are rebuilt from runtime keys.', 'Not benchmarked'],
  ['Custom: mask globals', 'Low to medium', 'Global access goes through _ENV; names are hidden when masking is on.', 'Not benchmarked'],
  ['Custom: opaque branches', 'Low', 'Adds one always-true branch per function. Raises reading cost only.', 'Not benchmarked'],
  ['Flatten', 'Limited medium', 'Dispatch only for selected functions. Not a custom VM.', '4.31× selected function'],
];
for (const row of comparisons) {
  const tr = document.createElement('tr');
  for (const value of row) { const td = document.createElement('td'); td.textContent = value; tr.append(td); }
  $('comparison-rows').append(tr);
}
for (const sample of benchmark.cases) {
  const heading = document.createElement('div'); heading.className = 'bench-workload';
  heading.textContent = { arithmetic: 'Arithmetic', strings: 'Strings & tables', 'selected-function': 'Selected function' }[sample.name];
  $('benchmark-bars').append(heading);
  for (const variant of sample.variants.filter((v) => v.profile !== 'original')) {
    const row = document.createElement('div'); row.className = 'bench-row';
    const label = document.createElement('span'); label.textContent = variant.profile;
    const track = document.createElement('div'); track.className = 'bench-track';
    const fill = document.createElement('div'); fill.className = `bench-fill ${variant.profile.includes('flatten') ? 'flatten' : ''}`;
    fill.style.width = `${variant.factor / 4.31 * 100}%`;
    const value = document.createElement('strong'); value.textContent = `${variant.factor.toFixed(2)}×`;
    track.append(fill); row.append(label, track, value); $('benchmark-bars').append(row);
  }
}
const benchmarkURL = URL.createObjectURL(new Blob([JSON.stringify(benchmark, null, 2)], { type: 'application/json' }));
$('benchmark-download').href = benchmarkURL;
window.addEventListener('pagehide', () => { finish(); URL.revokeObjectURL(benchmarkURL); });
updateProfileControls(document.querySelector('input[name="profile"]:checked').value);
loadSource(demo);
notice('Ready. Example Lua loaded. Choose a profile and click Obfuscate source.');
