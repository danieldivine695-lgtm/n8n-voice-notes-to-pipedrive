// Runs the workflow logic on the fictional sample data in samples.json. Run: node test.js
const assert = require('assert');
const L = require('./logic');
const S = require('./samples.json');
S.claude = (data) => ({ type: 'message', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(data) }] });

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok  ' + name); };

const s2 = S.settings;
const c2 = L.checkSender(S.telegramVoice, s2);
test('known rep with a voice note passes', () => { assert.ok(c2.ok); assert.strictEqual(c2.rep.name, 'Marcus Bell'); });
test('strangers are refused', () => assert.strictEqual(L.checkSender({ message: { ...S.telegramVoice.message, from: { id: 1 } } }, s2).ok, false));
const today2 = L.localDate(c2.sent_at, s2.TIMEZONE);
test('relative dates resolve from the note date', () => {
  assert.strictEqual(today2, '2026-12-28');
  assert.strictEqual(L.resolveDue('tomorrow', today2), '2026-12-29');
  assert.strictEqual(L.resolveDue('on the sixth of January at ten', today2), '2027-01-06');
  assert.strictEqual(L.resolveDue('next Tuesday', today2), '2027-01-05');
  assert.strictEqual(L.resolveDue('Friday', today2), '2027-01-01');
  assert.strictEqual(L.resolveDue('14th February', today2), '2027-02-14');
});
const deals2 = S.pipedriveDeals.data.map((d) => ({ ...d, stage_name: Object.keys(s2.STAGES).find((k) => s2.STAGES[k] === d.stage_id) }));
const plan2 = L.planChanges(L.readClaude(S.noteAnswer), deals2, c2.rep, s2, today2);
test('voice note becomes notes, deal changes and activities', () => {
  assert.deepStrictEqual(plan2.counts, { notes: 2, deals: 2, activities: 2, questions: 0 });
  const d418 = plan2.actions.find((a) => a.kind === 'deal' && a.deal_id === 418);
  assert.deepStrictEqual(d418.body, { stage_id: 4, value: 4800, currency: 'GBP' });
  assert.strictEqual(plan2.actions.find((a) => a.kind === 'activity' && a.deal_id === 418).body.due_date, '2027-01-06');
  assert.strictEqual(plan2.actions.find((a) => a.kind === 'activity' && a.deal_id === null).body.due_date, '2026-12-29');
});
test('unsure matches and huge values are asked about, not applied', () => {
  const a = JSON.parse(S.noteAnswer.content[0].text);
  a.updates[0].confidence = 0.4; a.updates[1].value = 99000; a.updates[1].outcome = 'open';
  const p = L.planChanges(L.readClaude(S.claude(a)), deals2, c2.rep, s2, today2);
  assert.strictEqual(p.counts.questions, 2); assert.ok(!p.actions.some((x) => x.deal_id === 418));
});

test('the workflow file is wired correctly, switched off and holds no saved credential', () => {
  const wf = require('./workflow.json');
  const names = new Set(wf.nodes.map((n) => n.name));
  assert.equal(names.size, wf.nodes.length, 'step names are unique');
  assert.equal(wf.active, false);
  for (const [from, outputs] of Object.entries(wf.connections)) {
    assert.ok(names.has(from), 'unknown step ' + from);
    for (const target of outputs.main.flat()) assert.ok(names.has(target.node), 'unknown step ' + target.node);
  }
  for (const n of wf.nodes) for (const c of Object.values(n.credentials || {})) assert.equal(c.id, null, n.name + ' carries a saved credential');
});

console.log('\n' + passed + ' tests passed');
