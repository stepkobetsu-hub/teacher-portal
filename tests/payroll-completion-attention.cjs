const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync(__dirname + '/../gas/PayrollAppScreen.html', 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/init\(\);\s*$/, '');
new vm.Script(script);
const keys = ['import', 'completed', 'koma', 'monthly'];
const storage = new Map();
function harness(blockStorage = false) {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      const e = { className: '', textContent: '', value: '', dataset: {}, style: {}, hidden: false,
        setAttribute() {}, removeAttribute() {}, addEventListener() {}, scrollIntoView() {} };
      e.classList = {
        toggle(c, on) { const set = new Set(e.className.split(/\s+/)); on ? set.add(c) : set.delete(c); e.className = [...set].filter(Boolean).join(' '); },
        remove(c) { this.toggle(c, false); }, add(c) { this.toggle(c, true); },
        contains(c) { return e.className.split(/\s+/).includes(c); }
      };
      elements.set(id, e);
    }
    return elements.get(id);
  }
  let pending;
  const api = { withSuccessHandler(f) { this.ok = f; return this; }, withFailureHandler(f) { this.fail = f; return this; },
    runPayrollAppStep(step, y, m) { pending = { step, y, m, ok: this.ok, fail: this.fail }; } };
  const ctx = vm.createContext({ document: { getElementById: element, body: { style: {} } },
    google: { script: { run: api } }, year: element('year'), month: element('month'), confirm: () => true,
    localStorage: { getItem(k) { if (blockStorage) throw Error('blocked'); return storage.get(k) || null; },
      setItem(k,v) { if (blockStorage) throw Error('blocked'); storage.set(k,v); },
      removeItem(k) { if (blockStorage) throw Error('blocked'); storage.delete(k); } } });
  vm.runInContext(script, ctx);
  element('year').value = '2026'; element('month').value = '11';
  return { ctx, element, pending: () => pending, blinking: () => keys.filter(k => element('st-' + k).classList.contains('completion-pending')) };
}
const state = { year: 2026, month: 11, period: '2026年11月', sheets: {}, sheetUrl: '#', teachers: [], progress: {} };
const msg1 = '2026年11月分を取り込みました。講師34名、打刻436件、出勤日224日、作成行1020行です。';
const msg2 = '完成版を作成しました。対象年月: 2026/11、データ行: 225 行、重複整理: 10 行';
state.progress.import = { done: true, at: '2026/11/30 18:34', message: msg1 };
let h = harness();
h.ctx.renderState(state);
assert.deepEqual(h.blinking(), []); // history alone does not claim a new completion
h.ctx.runStep('import', h.element('btn-import'));
h.pending().ok({ state, message: msg1 });
assert.deepEqual(h.blinking(), ['import']);
const text1 = h.element('st-import').textContent;
h.ctx.renderState(state);
assert.deepEqual(h.blinking(), ['import']); // refresh preserves attention
h.ctx.confirm = () => false;
h.ctx.runStep('completed', h.element('btn-completed'));
assert.deepEqual(h.blinking(), ['import']); // cancel leaves prior attention
h.ctx.confirm = () => true;
h.ctx.runStep('completed', h.element('btn-completed'));
assert.deepEqual(h.blinking(), []); // stops when next operation begins, before success
assert.equal(h.element('st-import').textContent, text1);
state.progress.completed = { done: true, at: '2026/11/30 18:35', message: msg2 };
h.pending().ok({ state, message: msg2 });
assert.deepEqual(h.blinking(), ['completed']);
assert.equal(h.element('st-import').textContent, text1);
assert.equal(h.element('st-completed').textContent, '✓ ' + msg2 + '（2026/11/30 18:35）');
h.ctx.acknowledgeCompletedReview();
assert.deepEqual(h.blinking(), ['completed']); // viewing content does not dismiss the result
h = harness(); h.ctx.renderState(state);
assert.deepEqual(h.blinking(), ['completed']); // browser reload
h.ctx.renderState({ ...state, month: 10, progress: {} });
assert.deepEqual(h.blinking(), []);
h.ctx.renderState(state);
assert.deepEqual(h.blinking(), ['completed']); // separate month state
for (const step of ['koma', 'monthly']) {
  h.ctx.runStep(step, h.element('btn-' + step));
  assert.deepEqual(h.blinking(), []);
  state.progress[step] = { done: true, at: step, message: step + '完了' };
  h.pending().ok({ state, message: step + '完了' });
  assert.deepEqual(h.blinking(), [step]);
}
h.ctx.openYuchoDialog();
assert.deepEqual(h.blinking(), []);
assert.match(html, /id="payslipLink"[^>]*onclick="advancePayrollStep\(\)"/);
h.ctx.startCompletionAttention(state, 'completed');
h.ctx.runStep('koma', h.element('btn-koma'));
h.pending().fail(new Error('通信失敗'));
assert.deepEqual(h.blinking(), []);
assert.equal(h.element('st-import').textContent, text1);
h.ctx.startCompletionAttention(state, 'completed');
h.ctx.renderState({ ...state, progress: { ...state.progress, completed: { ...state.progress.completed, at: 'newer' } } });
assert.deepEqual(h.blinking(), []); // stale completion token
const noStorage = harness(true);
noStorage.ctx.renderState(state); noStorage.ctx.startCompletionAttention(state, 'import');
assert.deepEqual(noStorage.blinking(), ['import']);
noStorage.ctx.advancePayrollStep();
assert.deepEqual(noStorage.blinking(), []);
assert.match(html, /prefers-reduced-motion:reduce\)\{\.state.done.completion-pending\{animation:none/);
console.log('PASS: completion sequence, text preservation, start timing, cancel, refresh/reload, month isolation, steps 3–6, failure, stale tokens, blocked storage, reduced motion.');
