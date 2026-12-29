// The functions inside this workflow's Code steps, in one file so they are easy to read and test.
// n8n Code steps cannot import files, so each step in workflow.json carries its own copy.

function claudeBody(o) {
  const content = [];
  if (o.pdfBase64) content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: o.pdfBase64 } });
  const messages = (o.history || []).map((m) => ({ role: m.role, content: m.content }));
  const last = messages[messages.length - 1];
  if (last && last.role === 'user') { messages.pop(); content.push({ type: 'text', text: last.content }); } // keep roles alternating
  content.push({ type: 'text', text: o.user });
  messages.push({ role: 'user', content });
  return {
    model: o.model,
    max_tokens: o.maxTokens || 8000,
    system: o.system,
    output_config: { effort: o.effort || 'low', format: { type: 'json_schema', schema: o.schema } },
    fallbacks: 'default',
    messages,
  };
}

function readClaude(res) {
  if (!res || typeof res !== 'object') return { ok: false, problem: 'No answer from Claude' };
  if (res.type === 'error' || res.error) {
    const e = res.error;
    return { ok: false, problem: 'Claude API error: ' + ((e && (e.message || (typeof e === 'string' && e))) || 'unknown') };
  }
  if (res.stop_reason === 'refusal') return { ok: false, problem: 'Claude declined this request' };
  if (res.stop_reason === 'schema_enforcement_failed') return { ok: false, problem: 'Answer did not match the expected format' };
  if (res.stop_reason === 'max_tokens') return { ok: false, problem: 'Answer was cut off' };
  const block = (res.content || []).find((b) => b.type === 'text');
  if (!block) return { ok: false, problem: 'Answer had no text' };
  try { return { ok: true, data: JSON.parse(block.text) }; } catch (e) { return { ok: false, problem: 'Answer was not valid JSON' }; }
}

function ymd(d) {
  const x = new Date(d);
  return x.getUTCFullYear() + '-' + String(x.getUTCMonth() + 1).padStart(2, '0') + '-' + String(x.getUTCDate()).padStart(2, '0');
}

function addDays(dateText, days) {
  const d = new Date(dateText + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return ymd(d);
}

function money(n, cur) {
  const sym = { GBP: '£', USD: '$', EUR: '€' }[cur || 'GBP'] || '';
  return sym + Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function checkSender(update, s) {
  const msg = (update && (update.message || update.edited_message)) || {};
  const from = msg.from || {};
  const chat_id = msg.chat && msg.chat.id;
  const rep = s.REPS[String(from.id)];
  const voice = msg.voice || msg.audio;
  const base = { chat_id, message_id: msg.message_id, sent_at: new Date((msg.date || 0) * 1000).toISOString() };
  if (!rep) return { ...base, ok: false, reply: 'Sorry, this bot only takes notes from the sales team.' };
  if (!voice) return { ...base, ok: false, rep, reply: 'Hi ' + rep.name + ', send me a voice note after each visit and I will update Pipedrive for you.' };
  if (voice.duration > s.MAX_SECONDS) return { ...base, ok: false, rep, reply: 'That note is over ' + Math.round(s.MAX_SECONDS / 60) + ' minutes. Please split it into shorter notes.' };
  return { ...base, ok: true, rep, file_id: voice.file_id, duration: voice.duration };
}

function localDate(iso, tz) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso));
  const get = (t) => p.find((x) => x.type === t).value;
  return get('year') + '-' + get('month') + '-' + get('day');
}

function resolveDue(text, today) {
  if (!text) return null;
  const t = String(text).toLowerCase();
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const ordinals = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14,
    fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, 'twenty-first': 21, 'twenty-second': 22, 'twenty-third': 23, 'twenty-fourth': 24,
    'twenty-fifth': 25, 'twenty-sixth': 26, 'twenty-seventh': 27, 'twenty-eighth': 28, 'twenty-ninth': 29, thirtieth: 30, 'thirty-first': 31 };
  const dow = new Date(today + 'T12:00:00Z').getUTCDay();
  if (/\btoday\b/.test(t)) return today;
  if (/\btomorrow\b/.test(t)) return addDays(today, 1);
  let m = t.match(/\bin (\d+) days?\b/);
  if (m) return addDays(today, Number(m[1]));
  if (/\bnext week\b/.test(t)) return addDays(today, ((8 - dow) % 7) || 7);
  for (let i = 0; i < 12; i++) {
    const name = months[i];
    const re1 = new RegExp('(\\d{1,2})(?:st|nd|rd|th)? (?:of )?' + name);
    const re2 = new RegExp('(' + Object.keys(ordinals).join('|') + ') (?:of )?' + name);
    const re3 = new RegExp(name + ' (\\d{1,2})(?:st|nd|rd|th)?');
    const hit = t.match(re1) || t.match(re3);
    const hitWord = t.match(re2);
    const day = hit ? Number(hit[1]) : hitWord ? ordinals[hitWord[1]] : null;
    if (day) {
      let y = Number(today.slice(0, 4));
      let d = y + '-' + String(i + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      if (d < today) { y += 1; d = y + d.slice(4); }
      return d;
    }
  }
  for (let i = 0; i < 7; i++) {
    if (new RegExp('\\b(next )?' + days[i] + '\\b').test(t)) {
      let ahead = (i - dow + 7) % 7 || 7;
      if (new RegExp('\\bnext ' + days[i]).test(t) && ahead < 7) ahead += 7;
      return addDays(today, ahead);
    }
  }
  return null;
}

function noteSchema() {
  const str = { type: 'string' };
  const nstr = { type: ['string', 'null'] };
  return {
    type: 'object', additionalProperties: false, required: ['updates', 'unclear'],
    properties: {
      updates: { type: 'array', items: { type: 'object', additionalProperties: false,
        required: ['deal_id', 'deal_match_text', 'confidence', 'note', 'stage_to', 'value', 'outcome', 'lost_reason', 'next_activity'],
        properties: {
          deal_id: { type: ['integer', 'null'] }, deal_match_text: str, confidence: { type: 'number' }, note: str,
          stage_to: nstr, value: { type: ['number', 'null'] }, outcome: { type: 'string', enum: ['open', 'won', 'lost'] }, lost_reason: nstr,
          next_activity: { type: ['object', 'null'], additionalProperties: false, required: ['type', 'subject', 'due_text', 'due_time'],
            properties: { type: { type: 'string', enum: ['call', 'meeting', 'email', 'task'] }, subject: str, due_text: str, due_time: nstr } },
        } } },
      unclear: { type: 'array', items: str },
    },
  };
}

function notePrompt(s) {
  return [
    'You turn a salesperson\'s voice note into Pipedrive updates for ' + s.COMPANY + '.',
    'Pipedrive stages, in order: ' + Object.keys(s.STAGES).join(', ') + '.',
    'Rules:',
    '- One update per deal or task the rep talks about. Match deals only from the list you are given; use deal_id null when nothing fits.',
    '- confidence is how sure you are about the deal match, from 0 to 1.',
    '- note: a short, factual CRM note in the third person. Keep names, numbers and objections the rep said.',
    '- stage_to: one stage name from the list, or null when the stage does not change. value: the new deal value, or null.',
    '- next_activity.due_text: the rep\'s own words for when ("tomorrow", "the sixth of January"). due_time as HH:MM 24-hour, or null.',
    '- unclear: anything you could not place.',
  ].join('\n');
}

function noteUser(transcript, deals, rep, today) {
  return 'Today: ' + today + '\nRep: ' + rep.name + '\nRep\'s open deals:\n' +
    deals.map((d) => '- id ' + d.id + ': ' + d.title + ' | ' + d.org_name + ' | contact ' + (d.person_name || '-') + ' | stage ' + d.stage_name + ' | ' + d.currency + ' ' + d.value).join('\n') +
    '\n\nVoice note transcript:\n' + transcript;
}

function planChanges(read, deals, rep, s, today) {
  if (!read.ok) return { ok: false, problem: read.problem, actions: [], confirm: 'Sorry, I could not read that note (' + read.problem + '). Nothing was changed.' };
  const actions = [];
  const done = [];
  const ask = [];
  const stageName = (id) => Object.keys(s.STAGES).find((k) => s.STAGES[k] === id) || String(id);
  for (const u of read.data.updates) {
    const deal = deals.find((d) => d.id === u.deal_id);
    const sure = deal && u.confidence >= s.MIN_CONFIDENCE;
    if (u.deal_id != null && !sure) { ask.push('Which deal did you mean by "' + u.deal_match_text + '"? I left it alone.'); continue; }
    if (deal) {
      actions.push({ kind: 'note', deal_id: deal.id, body: { deal_id: deal.id, content: '<b>Voice note from ' + rep.name + ', ' + today + '</b><br>' + u.note } });
      const change = {};
      const said = [];
      if (u.outcome === 'lost') { change.status = 'lost'; change.lost_reason = u.lost_reason || 'Not given'; said.push('marked lost (' + change.lost_reason + ')'); }
      if (u.outcome === 'won') { change.status = 'won'; said.push('marked won'); }
      if (u.outcome === 'open' && u.stage_to) {
        const id = s.STAGES[u.stage_to];
        if (!id) ask.push('"' + u.stage_to + '" is not a stage in Pipedrive, so ' + deal.title + ' stays in ' + stageName(deal.stage_id) + '.');
        else if (id !== deal.stage_id) { change.stage_id = id; said.push(stageName(deal.stage_id) + ' → ' + u.stage_to); }
      }
      if (u.value != null && u.value !== deal.value) {
        if (deal.value > 0 && u.value > deal.value * s.MAX_VALUE_JUMP) ask.push('Is ' + money(u.value, deal.currency) + ' right for ' + deal.title + '? It was ' + money(deal.value, deal.currency) + ', so I did not change it.');
        else { change.value = u.value; change.currency = deal.currency; said.push('value ' + money(deal.value, deal.currency) + ' → ' + money(u.value, deal.currency)); }
      }
      if (Object.keys(change).length) actions.push({ kind: 'deal', deal_id: deal.id, body: change });
      done.push('✅ ' + deal.title + ': note added' + (said.length ? ', ' + said.join(', ') : ''));
    } else if (!u.next_activity) {
      ask.push('Which deal did you mean by "' + u.deal_match_text + '"? I left it alone.');
      continue;
    }
    if (u.next_activity) {
      const a = u.next_activity;
      const due = resolveDue(a.due_text, today);
      if (!due) { ask.push('When should "' + a.subject + '" happen? I could not tell from "' + a.due_text + '".'); continue; }
      const body = { subject: a.subject, type: a.type, due_date: due, user_id: rep.pipedrive_user_id, done: 0 };
      if (a.due_time && /^\d{2}:\d{2}$/.test(a.due_time)) body.due_time = a.due_time;
      if (deal) body.deal_id = deal.id;
      actions.push({ kind: 'activity', deal_id: deal ? deal.id : null, body });
      done.push('📅 ' + a.subject + ' on ' + due + (body.due_time ? ' at ' + body.due_time : '') + (deal ? '' : ' (no deal linked)'));
    }
  }
  for (const x of read.data.unclear) ask.push('Not sure what to do with: "' + x + '"');
  const confirm = ['<b>Pipedrive updated from your voice note</b>', ...done];
  if (ask.length) confirm.push('', '<b>Need your help</b>', ...ask.map((x) => '❓ ' + x));
  if (!done.length && !ask.length) confirm.push('I did not find any deal updates in that note.');
  return { ok: true, actions, confirm: confirm.join('\n'), counts: { notes: actions.filter((a) => a.kind === 'note').length, deals: actions.filter((a) => a.kind === 'deal').length, activities: actions.filter((a) => a.kind === 'activity').length, questions: ask.length } };
}

module.exports = {
  claudeBody,
  readClaude,
  ymd,
  addDays,
  money,
  checkSender,
  localDate,
  resolveDue,
  noteSchema,
  notePrompt,
  noteUser,
  planChanges,
};
