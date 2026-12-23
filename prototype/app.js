'use strict';
/* Stay rules prototype. One flow: scan -> edit -> review -> home. No build step, no backend.
   1 sample data · 2 rule logic · 3 shared pieces · 4 screens · 5 events */
{
/* ---------- 1. Sample data ---------- */
const $ = s => document.querySelector(s);
const CH = ['A', 'B', 'C', 'D'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const ORD = [1, 2, 3, 4, 5, 6, 0]; // weeks start on Monday
const SPEED = { A: 'Within 1 minute', B: 'Within 1 minute', C: 'Within 5 minutes', D: 'Up to 30 minutes' };
const LONG_MIN = 30; // assumption: the minimum stay we set on Channel A's closed arrival days
const OWN_MIN = 3;   // from the request: 3-night minimum in summer
const TODAY = 150, NEXT = 500;
const N1 = ['Harbour', 'Old Town', 'Sea View', 'Garden', 'Riverside', 'Lighthouse', 'Market', 'Hillside', 'Dune', 'Pine'], N2 = ['Loft', 'Villa', 'Studio', 'House', 'Flat'];
const channelsOf = i => i < 120 ? 'ABCD' : i < 134 ? 'ABC' : i < 144 ? 'AB' : i < 150 ? 'AD' : i % 10 < 8 ? 'ABCD' : i % 10 === 8 ? 'ABC' : 'AB';
const ALL = Array.from({ length: NEXT }, (_, i) => ({ id: i, name: N1[i % 10] + ' ' + N2[(i * 7) % 5] + ' ' + String(i + 1).padStart(3, '0'), tag: i >= TODAY && i % 4 === 0 ? 'cabin' : i % 5 < 2 ? 'beach' : 'city', on: channelsOf(i) }));
const GROUPS = { all: 'All listings', beach: 'Beach houses', city: 'City apartments', cabin: 'Mountain cabins' };
const DOPT = { alert: 'Open, with alerts', close: 'Closed for these dates' };

/* The channel that refuses some listings is Channel C. The brief's own example names Vrbo. */
const FAIL = { signin: [15, 103, 182, 240, 333, 417], paused: [62, 127, 205, 351, 468], timeout: [7, 41, 88, 163, 218, 274, 306, 391, 455] };
const WHY = {
  signin: { who: 'Needs you', t: 'Channel C signed you out', d: 'Channel C refuses changes for these listings until you sign in again.', a: [['fixed', 'Reconnect Channel C']] },
  paused: { who: 'Your choice', t: 'Paused on Channel C', d: 'Channel C refuses changes while a listing is paused. Nobody can book it there now, so there is no hurry.', a: [['queued', 'Send when it’s live again'], ['out', 'Leave out on Channel C']] },
  timeout: { who: 'We’re on it', t: 'Channel C didn’t answer', d: 'We try again every 15 minutes. You don’t have to do anything, but you can retry now.', a: [['retry', 'Retry now']] }
};
/* Status of one listing on one channel */
const LBL = { exact: 'Active', near: 'Active, close match', closed: 'Closed for these dates', alert: 'Can’t apply, alerts on', fail: 'Needs attention', pending: 'On its way', queued: 'Waiting for listing', out: 'Left out by you', off: 'Not sent', na: 'Not listed', none: 'No rule' };
const CLS = { exact: 'ok', near: 'near', closed: 'ok', alert: 'warn', fail: 'bad', pending: 'mute', queued: 'mute', out: 'mute', off: 'mute', na: 'na', none: 'mute' };
const HOLDS = ['exact', 'near', 'closed'];
const RES = ALL.filter(l => l.id % 4 === 1).map(l => ({ l, wd: l.id % 7 })); // reservations already in the calendar

/* What Hostaway stores per channel today, before there is one rule */
const NOW = (l, c) => !l.on.includes(c) ? 'na' : c === 'D' ? 'cant' : c === 'A' ? (l.id % 5 ? 'none' : 'year') : c === 'B' ? (l.id % 12 === 0 ? 'sat' : l.id % 3 ? 'match' : 'none') : (l.id % 2 ? 'none' : 'match');
const nowN = (c, k, ls) => (ls || L()).filter(l => NOW(l, c) === k).length;

const BRIEF = [['set', 'Set once'], ['effect', 'Understand it'], ['where', 'See where it’s active'], ['fix', 'Fix failed syncs'], ['change', 'Change with a preview']];

/* ---------- state ---------- */
const defRule = () => ({ days: [5, 6], from: '2027-07-01', to: '2027-08-31', scope: 'all', ch: { A: true, B: true, C: true, D: true }, dOpt: 'alert', auto: true });
const fresh = () => ({ n: TODAY, sentN: TODAY, draft: defRule(), live: null, prev: null, removing: false, ver: 0, fx: {}, retried: false, dPending: false, booking: null, wrong: 0, log: [], done: {}, ui: { drawer: null, q: '', flt: 'all', more: 8, t: null, open: {} } });
const KEY = 'stay-rules-v3';
let S = fresh(), route = 'home', sending = false, dTimer;
try { const x = JSON.parse(sessionStorage.getItem(KEY)); if (x && x.ui && x.draft) { S = x; S.dPending = false; } } catch (e) { /* start fresh */ }
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
const L = () => ALL.slice(0, S.n);

/* ---------- 2. Rule logic ---------- */
const clone = o => JSON.parse(JSON.stringify(o));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const addD = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return iso(d); };
const fd = s => pd(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fdw = s => pd(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const wdOf = s => pd(s).getDay();
const num = n => n.toLocaleString('en-GB');
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const list = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || '';
const names = r => list(ORD.filter(d => r.days.includes(d)).map(d => LONG[d]));
const inP = (r, s) => s >= r.from && s <= r.to;
const isClosed = (r, s) => inP(r, s) && !r.days.includes(wdOf(s));
const datesOf = r => { const a = []; if (!r.from || !r.to || r.to < r.from) return a; for (let s = r.from; s <= r.to && a.length < 800; s = addD(s, 1)) a.push(s); return a; };
const cnt = r => { const a = datesOf(r), c = a.filter(s => isClosed(r, s)).length; return { t: a.length, c, o: a.length - c }; };
const groupList = g => L().filter(l => g === 'all' || l.tag === g);
const inScope = r => groupList(r.scope);
const onCh = (ls, c) => ls.filter(l => l.on.includes(c));
const pairs = ls => ls.reduce((a, l) => a + l.on.length, 0);
const fullYear = r => r.from.slice(5) === '01-01' && r.to.slice(5) === '12-31';
const mode = (c, r) => c === 'A' ? (fullYear(r) ? 'exact' : 'near') : c === 'D' ? (r.dOpt === 'close' ? 'closed' : 'alert') : 'exact';
const reasonOf = l => Object.keys(FAIL).find(k => FAIL[k].includes(l.id));
const fxOf = l => { const k = reasonOf(l); return k ? S.fx[l.id] || 'open' : 'fixed'; };
/* The one function every number on screen comes from */
function status(l, c, r, live) {
  if (!l.on.includes(c)) return 'na';
  if (r.scope !== 'all' && l.tag !== r.scope) return 'none';
  if (live && l.id >= S.sentN && !r.auto) return 'none';
  if (!r.ch[c]) return 'off';
  if (live && c === 'C') { const f = fxOf(l); if (f === 'open') return 'fail'; if (f !== 'fixed') return f; }
  if (live && c === 'D' && r.dOpt === 'close' && S.dPending) return 'pending';
  return mode(c, r);
}
function tally(r, ls, live) {
  const m = {}; let na = 0, tot = 0;
  ls.forEach(l => CH.forEach(c => { const k = status(l, c, r, live); if (k === 'na') na++; else { tot++; m[k] = (m[k] || 0) + 1; } }));
  return { m, na, tot, holds: HOLDS.reduce((a, k) => a + (m[k] || 0), 0) };
}
const openFails = () => S.live && S.live.ch.C ? onCh(inScope(S.live), 'C').filter(l => status(l, 'C', S.live, true) === 'fail') : [];
const midWeek = r => RES.filter(x => x.l.id < S.n && (r.scope === 'all' || x.l.tag === r.scope) && !r.days.includes(x.wd)).length;
/* After the shortest allowed stay, how many nights pass until the next open arrival day? */
const unsold = r => { let worst = 0, from = 0; r.days.forEach(d => { const out = (d + OWN_MIN) % 7; let g = 0; while (!r.days.includes((out + g) % 7)) g++; if (g > worst) { worst = g; from = d; } }); return { n: worst, from, out: (from + OWN_MIN) % 7 }; };
function problem(r) {
  const n = cnt(r);
  if (!n.t) return 'Pick a start date and a later end date.';
  if (!r.days.length) return 'Pick at least one arrival day. To close a whole period, block the dates instead.';
  if (r.days.length === 7) return 'All seven days are open, so this rule changes nothing.';
  if (!CH.some(c => r.ch[c])) return 'Pick at least one channel.';
  return '';
}
function diff(o, r) {
  const d = [], chs = x => CH.filter(c => x.ch[c]).join(', ');
  if (o.days.join() !== r.days.join()) d.push(['Arrival days', names(o), names(r)]);
  if (o.from !== r.from || o.to !== r.to) d.push(['Dates', fd(o.from) + ' to ' + fd(o.to), fd(r.from) + ' to ' + fd(r.to)]);
  if (o.scope !== r.scope) d.push(['Listings', GROUPS[o.scope] + ' (' + inScope(o).length + ')', GROUPS[r.scope] + ' (' + inScope(r).length + ')']);
  if (chs(o) !== chs(r)) d.push(['Channels', chs(o), chs(r)]);
  if (o.dOpt !== r.dOpt) d.push(['Channel D', DOPT[o.dOpt], DOPT[r.dOpt]]);
  if (o.auto !== r.auto) d.push(['New listings', o.auto ? 'Get the rule' : 'Don’t get the rule', r.auto ? 'Get the rule' : 'Don’t get the rule']);
  return d;
}
/* Which arrival dates flip between two versions, per listing */
function flips(o, r) { const a = new Set(datesOf(o).filter(s => isClosed(o, s))), b = new Set(datesOf(r).filter(s => isClosed(r, s))); return { opens: [...a].filter(s => !b.has(s)).length, closes: [...b].filter(s => !a.has(s)).length }; }
/* How many listings get an update on a channel, and how many lose the rule there */
function touched(c, o, r) {
  const N = r.ch[c] ? onCh(inScope(r), c) : [];
  if (!o) return { k: N.length, rm: 0 };
  const O = o.ch[c] ? onCh(inScope(o), c) : [], dates = o.from !== r.from || o.to !== r.to;
  const core = c === 'D' ? o.dOpt !== r.dOpt || (r.dOpt === 'close' && dates) : dates || o.days.join() !== r.days.join();
  const oi = new Set(O.map(l => l.id)), ni = new Set(N.map(l => l.id));
  return { k: core ? N.length : N.filter(l => !oi.has(l.id)).length, rm: O.filter(l => !ni.has(l.id)).length };
}
/* What one channel does with one booking request: accepted or refused, and why */
function verdict(c, r, d, n) {
  if (!r.ch[c]) return ['ok', 'The rule isn’t sent to this channel'];
  const closed = isClosed(r, d);
  if (c === 'D') {
    if (r.dOpt === 'close') return d <= r.to && addD(d, n - 1) >= r.from ? ['no', 'Channel D is closed for these dates'] : ['ok', 'Outside the closed dates'];
    return ['ok', closed ? 'Channel D can’t refuse it. You get an alert' : 'No arrival limit on this channel'];
  }
  if (!closed) return ['ok', inP(r, d) ? 'An allowed arrival day' : 'Outside the rule’s dates'];
  if (c === 'A' && !fullYear(r)) return n >= LONG_MIN ? ['ok', `A stay of ${LONG_MIN} nights or more gets past the close match`] : ['no', `A ${LONG_MIN}-night minimum applies on this day`];
  return ['no', 'Closed to arrival'];
}
const firstIn = (a, b, ok) => { for (let s = a, i = 0; s <= b && i < 800; s = addD(s, 1), i++) if (ok(s)) return s; return null; };
const firstDay = (r, open) => firstIn(r.from, r.to, s => r.days.includes(wdOf(s)) === open);

/* ---------- 3. Shared pieces ---------- */
const tag = (k, t) => `<span class="tag ${CLS[k] || k}">${t || LBL[k]}</span>`;
const say = r => `From ${fd(r.from)} to ${fd(r.to)}, guests can arrive only on ${names(r)}.`;
const table = (heads, rows, cls = '') => `<div class="scroll" tabindex="0"><table class="${cls}"><thead><tr>${heads.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const steps = i => `<ol class="steps">${['Set the rule', 'Review', 'Send'].map((s, n) => `<li class="${n === i ? 'on' : n < i ? 'was' : ''}"${n === i ? ' aria-current="step"' : ''}>${s}</li>`).join('')}</ol>`;

function effect(r) {
  const n = cnt(r), pb = problem(r);
  if (pb && (!n.t || !r.days.length || r.days.length === 7)) return `<h2>What this does</h2><p class="big">${pb}</p>`;
  const a = r.ch.A && mode('A', r) === 'near', dc = r.ch.D && r.dOpt === 'close';
  return `<h2>What this does</h2><p class="big">${say(r)}</p>
<div class="stats"><div><b>${n.o}</b><span>dates open for arrival, per listing</span></div><div><b>${n.c}</b><span>dates closed to arrival, per listing</span></div><div><b>${inScope(r).length}</b><span>listings get the rule</span></div></div>
<h3>What it does not change</h3>
<ul class="keep"><li><b>Nights stay bookable.</b> Guests can sleep through a closed arrival day${dc ? `. Only Channel D is different: you chose to block all ${n.t} nights there` : ''}</li>
<li><b>Departures.</b> Guests can still leave on any day</li>
<li><b>Existing reservations.</b> ${midWeek(r)} arrive on a closed day and stay as booked</li>
<li><b>Prices</b> and all dates outside this period</li>
<li><b>Your minimum stays</b>${a ? `, except on Channel A. There we send a ${LONG_MIN}-night minimum on the ${n.c} closed dates. We keep your own value and put it back when you change or remove the rule` : ''}</li></ul>`;
}
function advice(r) {
  if (problem(r)) return '';
  const u = unsold(r);
  return `${u.n > 1 ? `<div class="tip"><b>Worth knowing.</b> With your ${OWN_MIN}-night minimum, a guest who arrives on ${WD[u.from]} can leave on ${WD[u.out]}. The next guest can’t arrive for ${u.n} more nights, and those nights stay empty. A longer minimum stay would sell more of the week. That is your call.</div>` : ''}`;
}
function chCard(c, r) {
  const sc = inScope(r), k = onCh(sc, c).length, miss = sc.length - k, n = cnt(r), m = mode(c, r), on = r.ch[c];
  const kind = !on ? tag('mute', 'Not sent') : c === 'D' ? (m === 'closed' ? tag('ok', 'Closed for these dates') : tag('warn', 'Can’t apply')) : m === 'near' ? tag('near', 'Close match') : tag('ok', 'Exact');
  let b;
  if (!on) b = `<p>Guests on Channel ${c} can arrive on any day.</p>`;
  else if (c === 'A') b = m === 'exact' ? '<p>Your dates cover the whole year, so Channel A’s own weekday setting does the job.</p>' : `<p>Channel A can limit arrival days only all year, not for a season. So we set a ${LONG_MIN}-night minimum stay on the ${n.c} closed dates.</p><p class="sm"><b>The catch:</b> a stay of ${LONG_MIN} nights or more can still start on a closed day.</p>`;
  else if (c === 'B') b = `<p>We mark ${n.c} dates as closed to arrival.</p>`;
  else if (c === 'C') b = '<p>We send one date range with your arrival days.</p>';
  else b = `<p>Channel D has no arrival-day setting. Choose what happens there:</p>
<label class="opt"><input type="radio" name="dopt" value="alert" ${r.dOpt === 'alert' ? 'checked' : ''}><span><b>Keep it open.</b> We alert you when a booking arrives on a closed day</span></label>
<label class="opt"><input type="radio" name="dopt" value="close" ${r.dOpt === 'close' ? 'checked' : ''}><span><b>Close these dates.</b> ${k} listings take no Channel D bookings for ${n.t} nights</span></label>`;
  return `<div class="mini ${on ? '' : 'dim'}"><label class="chh"><input type="checkbox" data-chk="${c}" ${on ? 'checked' : ''}><span>Channel ${c}</span>${kind}</label>${b}<p class="sm foot2">${k} listings${miss ? ` · ${miss} aren’t on Channel ${c}, nothing to do` : ''}</p></div>`;
}
function sendRows(o, r) {
  const n = cnt(r), f = o ? flips(o, r) : null;
  return CH.map(c => {
    const u = touched(c, o, r), m = mode(c, r); let what, k = u.k;
    if (!r.ch[c]) { k = 0; what = u.rm ? '' : 'Not sent. Your choice'; }
    else if (c === 'D' && m === 'alert') { if (o && o.ch.D && o.dOpt === 'close') what = 'Open the blocked nights again. After that, alerts only'; else { k = 0; what = 'Nothing to send. We alert you about bookings on closed days'; } }
    else if (o && !k) what = u.rm ? '' : 'No change';
    else if (c === 'A') what = m === 'exact' ? 'Allowed arrival weekdays, for the whole year' : `A ${LONG_MIN}-night minimum stay on ${n.c} closed dates` + (f && f.opens ? `. Your own minimum stay goes back on the ${f.opens} dates that open up` : '');
    else if (c === 'B') what = `${n.c} dates marked closed to arrival` + (f && f.opens ? `, ${f.opens} opened again` : '');
    else if (c === 'C') what = `One date range with ${names(r)}`;
    else what = `${n.t} nights blocked, on Channel D only`;
    if (u.rm) what += (what ? '<br>' : '') + `Rule removed from ${plural(u.rm, 'listing')}${c === 'A' ? '. Your own minimum stays go back' : ''}`;
    return [`<b>Channel ${c}</b>`, k || u.rm || '—', what, k || u.rm ? SPEED[c] : '—'];
  });
}
const word = v => v === 'ok' ? 'Accepted' : 'Refused';
function cases(r) {
  const o = firstDay(r, true), x = firstDay(r, false); if (!o || !x) return [];
  const out = firstIn(addD(r.to, 1), addD(r.to, 8), s => !r.days.includes(wdOf(s)));
  return [{ d: x, n: 4, want: 'no', t: 'Arrives on a closed day' }, { d: o, n: 3, want: 'ok', t: 'Arrives on an open day' }, { d: o, n: 6, want: 'ok', t: 'Sleeps through closed days' }, { d: x, n: LONG_MIN, want: 'no', t: 'Very long stay from a closed day' }, { d: out, n: 3, want: 'ok', t: 'Same weekday, after the season' }];
}
/* Live listings on Channel C without the rule accept what the channel would refuse. Paused ones can't be booked at all */
const holesC = (live) => live ? onCh(inScope(S.live), 'C').filter(l => ['fail', 'none'].includes(status(l, 'C', S.live, true)) && !(reasonOf(l) === 'paused' && fxOf(l) !== 'fixed')).length : 0;
function resultCell(c, r, k, want, live) {
  const [v, why] = verdict(c, r, k.d, k.n), h = c === 'C' && v === 'no' ? holesC(live) : 0;
  return { ok: v === want && !h, html: `<span class="tag ${h ? 'bad' : v === want ? 'ok' : 'warn'}">${word(v)}</span><small>${h ? `But ${plural(h, 'listing')} without the rule would accept it` : why}</small>` };
}
function tests(r, live) {
  let good = 0, tot = 0;
  const rows = cases(r).map(k => [`<b>${k.t}</b><small>${fdw(k.d)}, ${k.n} nights</small>`, k.want === 'ok' ? 'Accept' : 'Refuse', ...CH.map(c => { const x = resultCell(c, r, k, k.want, live); tot++; if (x.ok) good++; return x.html; })]);
  return `${table(['Test booking', 'You want', ...CH.map(c => 'Channel ' + c)], rows, 'tests')}<p class="after"><b>${good} of ${tot} results are what you want.</b> The others are marked, with the reason.</p>`;
}
function tryIt(r, live) {
  const t = S.ui.t || { d: firstDay(r, false) || r.from, n: 4 }, cl = isClosed(r, t.d);
  return `<h3 class="gapt">Try your own booking</h3><div class="try"><label>Arrival date<input type="date" id="tdate" value="${t.d}"></label><label>Nights<input type="number" id="tn" min="1" max="90" value="${t.n}"></label><p class="sm">${fdw(t.d)} is ${inP(r, t.d) ? (cl ? 'a closed arrival day. You want this refused' : 'an open arrival day. You want this accepted') : 'outside the rule’s dates. The rule should not touch it'}.</p></div>
<div class="g4">${CH.map(c => `<div class="mini tests"><h3>Channel ${c}</h3><div>${resultCell(c, r, t, cl ? 'no' : 'ok', live).html}</div></div>`).join('')}</div>`;
}
/* Bookings whose result differs between the live rule and the draft */
function changedBookings(o, r) {
  const seen = new Set(), rows = [];
  const lo = o.from < r.from ? o.from : r.from, hi = o.to > r.to ? o.to : r.to;
  const add = (d, t) => { if (!d || seen.has(d)) return; seen.add(d); const cells = CH.map(c => { const a = verdict(c, o, d, 3)[0], b = verdict(c, r, d, 3)[0]; return a === b ? '' : `${word(a)} → <b>${word(b)}</b>`; }); if (cells.some(Boolean)) rows.push([`<b>${t}</b><small>${fdw(d)}, 3 nights</small>`, ...cells.map(x => x || '<span class="sm">No change</span>')]); };
  ORD.forEach(w => add(firstIn(lo, hi, s => wdOf(s) === w && isClosed(o, s) !== isClosed(r, s)), 'A ' + LONG[w].slice(0, -1) + ' arrival'));
  if (o.dOpt !== r.dOpt || o.ch.D !== r.ch.D) add(firstDay(r, true), 'An open arrival day');
  return rows.length ? table(['Booking', ...CH.map(c => 'Channel ' + c)], rows.slice(0, 4), 'tests') : '';
}

/* ---------- 4. Screens ---------- */
/* First visit: the four setups that exist today */
function vScan() {
  const none = nowN('B', 'none') + nowN('C', 'none'), all = L(), na = all.length * 4 - pairs(all);
  const F = [
    [none, 'bad', 'Wrong-day bookings', 'channel listings can take arrivals on any day', `The rule is missing on ${nowN('B', 'none')} listings on Channel B and ${nowN('C', 'none')} on Channel C. Both channels could apply it.`],
    [nowN('A', 'year'), 'bad', 'Lost winter bookings', 'listings refuse most arrivals all year', 'Channel A can’t limit a season, so Friday and Saturday was set for the whole year.'],
    [nowN('A', 'none'), 'warn', 'Partly fixable', 'listings have no arrival rule on Channel A', 'We can get close to your summer rule with a minimum stay on the closed dates.'],
    [nowN('B', 'sat'), 'warn', 'Please check', 'listings allow only Saturdays on Channel B', 'On purpose, or a slip? One rule replaces it.'],
    [nowN('D', 'cant'), 'mute', 'Channel limit', 'listings can’t have this rule on Channel D', 'Channel D has no arrival-day setting. You choose: alerts, or closed dates.']];
  return `<section class="card zone"><p class="sm">We compared your arrival-day settings for all four channels</p>
<h2 class="h">You have one rule, set up three different ways</h2>
<p class="lead">The version we found most often: arrivals on <b>Fridays and Saturdays, 1 Jul to 31 Aug 2027</b>. Set it once, and we send it to each channel in the form it understands.</p>
<div class="row gapt"><button class="btn p" data-act="adopt">Turn this into one rule</button></div></section>
<section class="card"><h2>What this costs you today</h2>${F.map(f => `<div class="find"><b class="n">${f[0]}</b><div><h3>${f[3]}</h3><p class="sm">${f[4]}</p></div>${tag(f[1], f[2])}</div>`).join('')}
<p class="sm after">${na} more listing and channel combinations don’t exist, because the listing isn’t on that channel. That is not a problem.</p></section>
<section class="card"><h2>What is set today, by channel</h2>${table(['Channel', 'Listings', 'Fri and Sat, Jul and Aug', 'Something else', 'No rule'], [
    ['<b>Channel A</b>', onCh(all, 'A').length, '0', nowN('A', 'year') + ' · Fri and Sat, all year', nowN('A', 'none')],
    ['<b>Channel B</b>', onCh(all, 'B').length, nowN('B', 'match'), nowN('B', 'sat') + ' · Saturdays only', nowN('B', 'none')],
    ['<b>Channel C</b>', onCh(all, 'C').length, nowN('C', 'match'), '0', nowN('C', 'none')],
    ['<b>Channel D</b>', onCh(all, 'D').length, 'Not possible', '—', nowN('D', 'cant')]])}</section>`;
}
function vEdit() {
  const r = S.draft, o = S.live, pb = problem(r), t = tally(r, inScope(r), false);
  const opts = Object.keys(GROUPS).filter(k => groupList(k).length);
  return `${steps(0)}<div class="g2 ed"><section class="card"><h2>${o ? 'Change the rule' : 'Set the rule once'}</h2>
<p class="lab" id="ld">Guests can arrive on</p><div class="days" role="group" aria-labelledby="ld">${ORD.map(d => `<button data-day="${d}" aria-pressed="${r.days.includes(d)}">${WD[d]}</button>`).join('')}</div>
<p class="lab">Between</p><div class="row"><input type="date" id="from" value="${r.from}" aria-label="Start date"><span>and</span><input type="date" id="to" value="${r.to}" aria-label="End date"></div>
<p class="lab"><label for="scope">For</label></p><select id="scope">${opts.map(k => `<option value="${k}" ${r.scope === k ? 'selected' : ''}>${GROUPS[k]} (${groupList(k).length})</option>`).join('')}</select>
<label class="chk"><input type="checkbox" id="auto" ${r.auto ? 'checked' : ''}><span>New listings in this group get the rule automatically</span></label>
${advice(r)}${o ? '<div class="rm"><button class="btn lk" data-act="remove">Remove this rule</button></div>' : ''}</section>
<section class="card zone">${effect(r)}</section></div>
<section class="card"><h2>Which channels get it, and how each one applies it</h2><div class="g4">${CH.map(c => chCard(c, r)).join('')}</div>
<p class="after"><b>The rule can hold on ${num(t.holds)} of ${num(t.tot)} channel listings.</b> <span class="sm">A channel listing is one listing on one channel.</span></p></section>
<div class="cta">${pb ? `<span class="sm">${pb}</span>` : ''}<button class="btn" data-act="home">Cancel</button><button class="btn p" data-act="review" ${pb ? 'disabled' : ''}>${o ? 'Review the change' : 'Review before sending'}</button></div>`;
}
function vReview() {
  const r = S.draft, o = S.live;
  if (S.removing) return vRemove(o);
  const D = o ? diff(o, r) : [], pb = problem(r) || (o && !D.length ? 'You haven’t changed anything yet.' : ''), sc = inScope(r);
  const skip = sc.length * 4 - pairs(sc), H = ['Channel', 'Listings updated', 'What we send', 'Shows on the channel'];
  let top;
  if (o) {
    const f = flips(o, r), a = tally(o, inScope(o), true), b = tally(r, sc, true), bk = changedBookings(o, r), up = CH.reduce((x, c) => { const u = touched(c, o, r); return x + (c === 'D' && r.dOpt === 'alert' && o.dOpt === 'alert' ? 0 : u.k + u.rm); }, 0);
    top = `<section class="card zone"><h2>What this change will affect</h2>
<div class="stats"><div><b>${f.opens}</b><span>dates open up for arrival, per listing</span></div><div><b>${f.closes}</b><span>dates close to arrival, per listing</span></div><div><b>${num(up)}</b><span>channel listings get an update</span></div><div><b>${midWeek(r)}</b><span>existing reservations arrive on a closed day. They stay as booked</span></div></div>
${D.length ? table(['Setting', 'Now', 'After'], [...D.map(d => [`<b>${d[0]}</b>`, d[1], d[2]]), ['<b>Rule holds on</b>', `${num(a.holds)} of ${num(a.tot)} channel listings`, `${num(b.holds)} of ${num(b.tot)} channel listings`]]) : '<p>You haven’t changed anything yet.</p>'}
${o.dOpt === 'alert' && r.dOpt === 'close' && r.ch.D ? `<div class="tip"><b>This one costs bookings.</b> ${onCh(sc, 'D').length} listings go off sale on Channel D for ${cnt(r).t} nights in your high season. Bookings you already have there stay.</div>` : ''}</section>
${bk ? `<section class="card"><h2>Bookings that get a different answer</h2>${bk}</section>` : ''}`;
  } else {
    top = `<section class="card zone"><h2>Check before it goes out</h2><p class="big">${say(r)}</p><p class="after">This replaces the separate settings you have on each channel now.${r.ch.A && nowN('A', 'year', sc) ? ` ${nowN('A', 'year', sc)} listings on Channel A take winter arrivals on every day again.` : ''} You can put the old settings back for 30 days.</p></section>
<section class="card"><h2>Would a guest get through?</h2><p class="sm">Five test bookings against this rule. Nothing has been sent yet.</p>${tests(r, false)}</section>`;
  }
  return `${steps(1)}${top}<section class="card"><h2>What we send to each channel</h2>${table(H, sendRows(o, r))}
<ul class="keep"><li><b>${skip} combinations are skipped on purpose.</b> The listing isn’t on that channel</li>${o ? '' : `<li><b>${midWeek(r)} existing reservations</b> arrive on a closed day. They stay as booked</li>`}<li><b>Each listing and channel is sent on its own.</b> If one fails, the rest still go through${o && openFails().length ? `. The ${openFails().length} that need attention get this new version once they are fixed` : ''}</li></ul></section>
<div class="cta">${pb ? `<span class="sm">${pb}</span>` : ''}<button class="btn" data-act="edit">Back</button><button class="btn p" data-act="send" ${pb ? 'disabled' : ''}>Send to channels</button></div>`;
}
function vRemove(o) {
  const sc = inScope(o), n = cnt(o);
  return `${steps(1)}<section class="card zone"><h2>Remove the rule and put your old settings back?</h2><p class="lead">Each channel goes back to what it had before this rule. That includes the gaps we found on your first visit.</p></section>
<section class="card"><h2>What we send to each channel</h2>${table(['Channel', 'What goes back', 'Shows on the channel'], [
    ['<b>Channel A</b>', o.ch.A ? `Your own minimum stay on ${n.c} dates. ${nowN('A', 'year', sc)} listings go back to Friday and Saturday all year` : 'Nothing to send', SPEED.A],
    ['<b>Channel B</b>', o.ch.B ? `${nowN('B', 'match', sc)} listings keep Friday and Saturday, ${nowN('B', 'sat', sc)} go back to Saturdays only, ${nowN('B', 'none', sc)} open on every day` : 'Nothing to send', SPEED.B],
    ['<b>Channel C</b>', o.ch.C ? `${nowN('C', 'match', sc)} listings keep Friday and Saturday, ${nowN('C', 'none', sc)} open on every day` : 'Nothing to send', SPEED.C],
    ['<b>Channel D</b>', o.ch.D && o.dOpt === 'close' ? 'The blocked nights open again' : 'Nothing to send. Alerts stop', o.ch.D && o.dOpt === 'close' ? SPEED.D : '—']])}</section>
<div class="cta"><button class="btn" data-act="home">Keep the rule</button><button class="btn p" data-act="send">Remove and restore</button></div>`;
}
/* Home: coverage. Problems first, everything else on demand */
const SEG = [['exact', 'exact', 'Channels B and C can apply it as you said it'], ['near', 'close match', 'Channel A gets close with a long minimum stay'], ['closed', 'closed for these dates', 'Channel D takes no bookings'], ['pending', 'on their way', 'Channel D can take up to 30 minutes'], ['alert', 'can’t apply', 'Channel D is open. You get alerts'], ['fail', 'need attention', 'Channel C has not confirmed the rule'], ['queued', 'waiting', 'Sent when the listing is live again'], ['out', 'left out by you', ''], ['off', 'not sent by you', ''], ['none', 'no rule', 'New listings don’t get it automatically']];
function vHome() {
  const r = S.live, sc = inScope(r), t = tally(r, sc, true), segs = SEG.filter(x => t.m[x[0]]);
  const fails = openFails(), al = r.ch.D && r.dOpt === 'alert' ? onCh(sc, 'D').length : 0;
  return `<section class="card zone"><div class="rulebar"><div><p class="sm">Arrival rule · ${GROUPS[r.scope]} · version ${S.ver}</p><p class="big">${say(r)}</p></div><div class="row">${S.prev ? '<button class="btn" data-act="undo">Undo last change</button>' : ''}<button class="btn p" data-act="edit">Change the rule</button></div></div>
<h2 class="h">The rule holds on ${num(t.holds)} of ${num(t.tot)} channel listings</h2>
<div class="bar" role="img" aria-label="${segs.map(x => t.m[x[0]] + ' ' + x[1]).join(', ')}">${segs.map(x => `<i class="s-${x[0]}" style="flex-grow:${t.m[x[0]]}"></i>`).join('')}</div>
<ul class="leg">${segs.map(x => `<li><i class="s-${x[0]}"></i><div><b>${t.m[x[0]]}</b> ${x[1]}${x[2] ? `<small>${x[2]}</small>` : ''}</div></li>`).join('')}</ul>
<p class="sm">${t.na} combinations aren’t counted, because the listing isn’t on that channel. Wrong-day bookings since the rule went live: <b>${S.wrong}</b>.</p></section>
${bookingAlert(r)}${fixList('all')}
${al ? `<section class="nudge"><p><b>Channel D is open on every day.</b> It has no arrival-day setting, so ${al} listings can get a wrong-day booking there. You chose alerts.</p><div class="row"><button class="btn" data-act="closeD">Preview closing D</button><button class="btn lk" data-act="simD">Demo: send me a booking from D</button></div></section>` : ''}
<section class="card"><h2>Where the rule is active</h2><p class="sm">Listings where the rule holds, out of the listings on that channel. Select a tile for details.</p>${board()}</section>
${fold('tests', 'Would a guest get through?', 'Test bookings against what each channel has now', () => tests(r, true) + tryIt(r, true))}
${fold('find', 'Find a listing', 'For when an owner or a guest asks about one', finder)}
${fold('log', 'Activity', 'Every send, failure and fix', () => `<ul class="log">${S.log.slice(0, 12).map(x => `<li><time>${x.t}</time><span>${x.m}</span></li>`).join('')}</ul>`)}${drawer()}`;
}
const fold = (k, t, sub, body) => `<section class="card fold"><button class="fh" data-fold="${k}" aria-expanded="${!!S.ui.open[k]}"><span><b>${t}</b><small>${sub}</small></span><svg class="ic chev" aria-hidden="true"><use href="#i-chev"/></svg></button>${S.ui.open[k] ? `<div class="fb">${body()}</div>` : ''}</section>`;
function bookingAlert(r) {
  const b = S.booking; if (!b) return '';
  return `<section class="alert" role="alert"><h3>A Channel D booking arrives on a closed day</h3><p>${b.name}: ${fdw(b.d)} to ${fdw(addD(b.d, b.n))}, ${b.n} nights. Channel D can’t refuse this. The booking reached us about a minute ago, so your crew has time to plan.</p><div class="row"><button class="btn p" data-act="task">Add a cleaning task</button>${r.dOpt === 'alert' ? '<button class="btn" data-act="closeD">Preview closing D</button>' : ''}<button class="btn lk" data-act="ack">Dismiss</button></div></section>`;
}
function fixList(g) {
  const fs = openFails().filter(l => g === 'all' || l.tag === g);
  if (!fs.length) return g === 'all' ? `<section class="card allok"><h2>Nothing needs your attention</h2><p>Every listing that can have the rule has it, or waits for a reason you chose. We check every day that the channels still have it.</p></section>` : '';
  const gs = Object.keys(WHY).map(k => ({ k, ls: fs.filter(l => reasonOf(l) === k) })).filter(x => x.ls.length);
  return `<section class="card fails"><h2>${plural(fs.length, 'listing')} on Channel C ${fs.length === 1 ? 'needs' : 'need'} attention</h2><p class="sm">Grouped by reason. One action covers the whole group. Until it’s fixed, a listing that is live on Channel C can get arrivals on any day there. The other channels are not affected.</p>
${gs.map(x => `<div class="fx"><div class="fxt"><h3><b>${plural(x.ls.length, 'listing')}.</b> ${WHY[x.k].t} <span class="tag ${{ signin: 'bad', paused: 'warn', timeout: 'mute' }[x.k]}">${WHY[x.k].who}</span></h3><p>${x.k === 'timeout' && S.retried && x.ls.length === 1 ? 'This one still doesn’t answer. We try again in 15 minutes.' : WHY[x.k].d}</p><details><summary>Show listings</summary><p class="sm">${x.ls.map(l => l.name).join(' · ')}</p></details></div><div class="row">${WHY[x.k].a.map((a, i) => `<button class="btn ${i || x.k === 'timeout' ? '' : 'p'}" data-fix="${x.k}:${a[0]}:${g}">${a[1]}</button>`).join('')}</div></div>`).join('')}</section>`;
}
function board() {
  const gs = Object.keys(GROUPS).filter(k => k !== 'all' && groupList(k).length).concat('all');
  return `<div class="scroll" tabindex="0"><div class="mx"><div class="hd"></div>${CH.map(c => `<div class="hd">Channel ${c}</div>`).join('')}${gs.map(g => `<div class="rw"><b>${GROUPS[g]}</b><small>${groupList(g).length} listings</small></div>${CH.map(c => {
    const i = cell(g, c), bad = i.m.fail;
    return `<button class="cell ${bad ? 'cbad' : ''}" data-cell="${g}:${c}"><span class="cn"><b>${i.holds}</b> of ${i.on}</span>${tag(i.top, bad ? bad + (bad === 1 ? ' needs' : ' need') + ' attention' : LBL[i.top])}<small>${i.na ? i.na + ' not listed' : '&nbsp;'}</small></button>`;
  }).join('')}`).join('')}</div></div>`;
}
function cell(g, c) {
  const ls = groupList(g), on = onCh(ls, c), m = {}; on.forEach(l => { const k = status(l, c, S.live, true); m[k] = (m[k] || 0) + 1; });
  return { ls: on, on: on.length, na: ls.length - on.length, m, holds: HOLDS.reduce((a, k) => a + (m[k] || 0), 0), top: ['fail', 'pending', 'alert', 'near', 'closed', 'exact', 'queued', 'out', 'off', 'none'].find(k => m[k]) || 'none' };
}
const HOW = { A: `Channel A can limit arrival days only for the whole year. For a season we set a ${LONG_MIN}-night minimum stay on the closed dates. A very long stay could still start then.`, B: 'Channel B can close single dates to arrival, so the rule applies exactly.', C: 'Channel C takes arrival days for a date range, so the rule applies exactly.', D: 'Channel D has no arrival-day setting. You choose: keep it open with alerts, or close the dates.' };
function drawer() {
  const d = S.ui.drawer; if (!d || !S.live) return '';
  const i = cell(d.g, d.c), rank = k => ['fail', 'queued', 'out', 'pending', 'alert', 'none'].indexOf(k), at = l => status(l, d.c, S.live, true);
  const sorted = [...i.ls].sort((a, b) => { const x = rank(at(a)), y = rank(at(b)); return (x < 0 ? 9 : x) - (y < 0 ? 9 : y) || a.id - b.id; });
  return `<div class="veil" data-act="shut"></div><aside class="drawer" role="dialog" aria-modal="true" aria-label="Channel ${d.c}, ${GROUPS[d.g]}"><header><h2>Channel ${d.c} · ${GROUPS[d.g]}</h2><button class="btn" data-act="shut" id="shut">Close</button></header><div class="body">
<p class="big">The rule holds on ${i.holds} of ${i.on} listings</p><div class="row after">${Object.keys(i.m).map(k => `<span>${i.m[k]} ${tag(k)}</span>`).join('')}${i.na ? `<span>${i.na} ${tag('na')}</span>` : ''}</div>
<p class="after">${HOW[d.c]}</p>${i.na ? `<p class="sm after">${plural(i.na, 'listing')} ${i.na === 1 ? 'isn’t' : 'aren’t'} on Channel ${d.c}. Not an error, nothing to do.</p>` : ''}
${d.c === 'C' ? fixList(d.g).replace('class="card fails"', 'class="card fails gapt"') : ''}
<h3 class="gapt">Listings, problems first</h3>${table(['Listing', 'Status'], sorted.slice(0, 10).map(l => [l.name, tag(at(l))]), 'slim')}<p class="sm after">Showing ${Math.min(10, i.on)} of ${i.on}.</p></div></aside>`;
}
const finder = () => `<div class="row"><input type="search" id="q" placeholder="Search by name or number" aria-label="Search by name or number" value="${esc(S.ui.q)}"><div class="flt">${[['all', 'All'], ['fail', 'Needs attention'], ['part', 'On fewer than 4 channels']].map(f => `<button data-flt="${f[0]}" aria-pressed="${S.ui.flt === f[0]}">${f[1]}</button>`).join('')}</div></div><div id="list" class="after"></div>`;
function drawList() {
  const r = S.live, q = S.ui.q.trim().toLowerCase(); let a = L().filter(l => l.name.toLowerCase().includes(q));
  if (S.ui.flt === 'fail') a = a.filter(l => status(l, 'C', r, true) === 'fail');
  if (S.ui.flt === 'part') a = a.filter(l => l.on.length < 4);
  $('#list').innerHTML = a.length ? table(['Listing', ...CH.map(c => 'Channel ' + c)], a.slice(0, S.ui.more).map(l => [l.name, ...CH.map(c => tag(status(l, c, r, true)))])) + `<p class="sm after">Showing ${Math.min(S.ui.more, a.length)} of ${a.length}.</p>${a.length > S.ui.more ? '<button class="btn" data-act="more">Show 20 more</button>' : ''}` : '<p>No listing matches.</p>';
}
function vAbout() {
  return `<section class="card zone"><h2 class="h">Say it once. See where it holds.</h2><p class="lead">A property manager with 150 listings wants guests to arrive only on Fridays and Saturdays in July and August. Today that is four setups, and it still goes wrong. This prototype turns them into one rule, and is honest about where a channel can’t follow it.</p></section>
<section class="card"><h2>Walk through it in five minutes</h2><ol><li>On the first screen, see how the four setups differ today. Turn them into one rule</li><li>Read what the rule does, then choose what happens on Channel D</li><li>Review the five test bookings and send</li><li>Fix the 7 listings that Channel C refused. Retry the group that didn’t answer: one listing fails again, on purpose</li><li>Add Sundays to the rule and read the preview before you send it</li><li>Switch to 500 listings at the top. The screen stays the same size</li></ol></section>
<section class="card"><h2>Why the channels differ</h2>${table(['Channel', 'What it can do with arrival days', 'A July and August rule', 'Shows a change'], [['<b>A</b>', 'Weekdays, but only for the whole year', tag('near', 'Close match'), SPEED.A], ['<b>B</b>', 'Single dates closed to arrival', tag('ok', 'Exact'), SPEED.B], ['<b>C</b>', 'Weekdays for a date range', tag('ok', 'Exact'), SPEED.C], ['<b>D</b>', 'Nothing', tag('warn', 'Can’t apply'), SPEED.D]])}</section>
<div class="g2"><section class="card"><h2>Choices I made</h2><ul><li><b>Problems first, not listings first.</b> Nobody checks 150 rows</li><li><b>A close match counts, but apart.</b> It works for normal stays, and I say where it doesn’t</li><li><b>Channel D stays open by default.</b> Closing it costs high-season bookings. That is the manager’s choice, not ours</li><li><b>Failures are grouped by who acts.</b> Some need the manager, some don’t</li></ul></section>
<section class="card"><h2>Left out, and why</h2><ul><li><b>Cleaning night and gap rules.</b> They react to each booking, and Channel D can lag 30 minutes. Arrival days are sent ahead, so they are the safer start</li><li><b>Editing minimum stays.</b> Next, on the same pattern</li><li><b>Writing the rule in free text.</b> Nice later. The exact form has to be right first</li></ul><h2 class="gapt">Invented for this demo</h2><p class="sm">Listing names, today’s settings, reservations, the three failure reasons and the ${LONG_MIN}-night minimum on Channel A.</p></section></div>
<div class="cta"><button class="btn p" data-act="home">Open the prototype</button></div>`;
}

/* ---------- 5. Events ---------- */
const now = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const log = m => S.log.unshift({ t: now(), m });
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 5000); }
function draw() {
  const inFlow = route === 'edit' || route === 'review';
  const v = route === 'about' ? vAbout : route === 'edit' ? vEdit : route === 'review' ? vReview : S.live ? vHome : vScan;
  $('#app').innerHTML = `<div class="ph"><h1>${route === 'about' ? 'About this prototype' : 'Arrival days'}</h1>${route === 'about' ? '' : `<p class="sm">${S.n} listings · ${num(pairs(L()))} channel listings</p>`}</div>` + v() + (sending ? `<div class="over"><div class="card" role="status"><h2>Sending to channels</h2><div class="pbar"><i></i></div><p class="sm">Channels A and B show changes within 1 minute, Channel C within 5. Channel D can take up to 30 minutes. We sped it up here.</p></div></div>` : '');
  $('#brief').innerHTML = BRIEF.map(b => `<li class="${S.done[b[0]] ? 'dn' : ''}">${b[1]}${S.done[b[0]] ? '<span class="vh"> (done)</span>' : ''}</li>`).join('');
  document.querySelectorAll('[data-n]').forEach(b => { b.setAttribute('aria-pressed', +b.dataset.n === S.n); b.disabled = inFlow; });
  document.body.classList.toggle('lock', !!(S.ui.drawer && route === 'home' && S.live));
  if ($('#list')) drawList();
  save();
}
/* Redraw without losing keyboard focus */
function redraw() {
  const a = document.activeElement, k = a && a !== document.body ? (a.id ? '#' + a.id : ['data-day', 'data-chk', 'data-fold', 'data-flt', 'data-cell'].map(x => a.hasAttribute(x) ? `[${x}="${a.getAttribute(x)}"]` : '').find(Boolean) || (a.name === 'dopt' ? `[name=dopt][value=${a.value}]` : '')) : '';
  draw(); if (k && $(k)) $(k).focus({ preventScroll: true });
}
function go(to) { S.ui.drawer = null; if (location.hash.slice(1) === to) { route = to; draw(); scrollTo(0, 0); } else location.hash = to; }
function onHash() {
  const h = location.hash.slice(1) || 'home'; route = ['home', 'edit', 'review', 'about'].includes(h) ? h : 'home';
  if (route === 'review' && !S.removing && problem(S.draft)) route = 'edit';
  if (route !== 'review') S.removing = false;
  if (route === 'review') S.done.effect = true;
  draw(); scrollTo(0, 0);
}
function send() {
  if (sending) return; sending = true; draw();
  setTimeout(() => {
    sending = false; clearTimeout(dTimer);
    if (S.removing) { log('Rule removed. Your old settings are back on each channel'); S.live = S.prev = S.booking = null; S.removing = false; S.draft = defRule(); S.fx = {}; S.retried = false; go('home'); toast('Rule removed. Your old settings are back.'); return; }
    const o = S.live, r = S.draft; S.prev = o ? clone(o) : null; S.live = clone(r); S.ver++; S.sentN = S.n; S.done.set = S.done.where = true; if (o) S.done.change = true;
    S.dPending = r.ch.D && r.dOpt === 'close' && (!o || o.dOpt !== 'close' || o.from !== r.from || o.to !== r.to);
    const f = openFails().length; log(`Version ${S.ver} sent: ${say(r)}`); if (f) log(`Channel C has not confirmed ${plural(f, 'listing')}. Grouped by reason`);
    if (S.dPending) dTimer = setTimeout(() => { S.dPending = false; log('Channel D confirmed the closed dates'); if (route === 'home') redraw(); toast('Channel D confirmed the closed dates. We sped up the 30 minutes.'); save(); }, 7000);
    go('home'); toast(f ? `Sent. ${plural(f, 'listing')} on Channel C ${f === 1 ? 'needs' : 'need'} attention.` : 'Sent. Every channel that can apply it has it.');
  }, 1700);
}
function fix(k, v, g) {
  let ls = openFails().filter(l => reasonOf(l) === k && (g === 'all' || l.tag === g));
  const n = ls.length;
  if (v === 'retry') {
    const stay = !S.retried && n > 1 ? ls[n - 1] : null; ls = ls.filter(l => l !== stay); ls.forEach(l => { S.fx[l.id] = 'fixed'; }); if (stay) S.retried = true;
    const m = stay ? `${ls.length} of ${n} went through. ${stay.name} still doesn’t answer.` : `Done. The rule is active on ${n === 1 ? 'this listing' : 'these listings'}.`; log(`Channel C retry: ${m}`); toast(m);
  } else {
    ls.forEach(l => { S.fx[l.id] = v; });
    const m = { fixed: `Reconnected. The rule is active on ${plural(n, 'listing')}.`, queued: `We send the rule when ${n === 1 ? 'this listing is' : `these ${n} listings are`} live again.`, out: `${plural(n, 'listing')} left out on Channel C.` }[v]; log(m); toast(m);
  }
  if (!openFails().length) S.done.fix = true;
}
const closeDrawer = () => { const d = S.ui.drawer; S.ui.drawer = null; draw(); if (d) { const c = $(`[data-cell="${d.g}:${d.c}"]`); if (c) c.focus({ preventScroll: true }); } };
const ACT = {
  adopt() { S.draft = defRule(); go('edit'); },
  home() { S.draft = S.live ? clone(S.live) : defRule(); go('home'); },
  edit() { if (route !== 'review' && S.live) S.draft = clone(S.live); go('edit'); },
  review() { S.removing = false; go('review'); },
  send,
  remove() { S.removing = true; S.draft = clone(S.live); go('review'); },
  undo() { S.draft = clone(S.prev); go('review'); },
  closeD() { S.draft = clone(S.live); S.draft.dOpt = 'close'; go('review'); },
  simD() { const r = S.live, d = firstIn('2027-07-13', r.to, s => isClosed(r, s)) || firstDay(r, false), l = onCh(inScope(r), 'D')[0]; S.booking = { d, n: 4, name: l.name }; S.wrong++; log(`Alert: a Channel D booking arrives on a closed day (${l.name}, ${fdw(d)})`); draw(); scrollTo({ top: 0, behavior: 'smooth' }); },
  task() { log(`Cleaning task added for ${S.booking.name}, ${fdw(S.booking.d)}`); S.booking = null; draw(); toast('Cleaning task added for the crew.'); },
  ack() { S.booking = null; draw(); },
  shut: closeDrawer,
  more() { S.ui.more += 20; drawList(); },
  reset() { clearTimeout(dTimer); S = fresh(); go('home'); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('button,[data-act]'); if (!b || b.disabled || sending) return; const d = b.dataset;
  if (d.menu !== undefined) { $('#shell').classList.toggle('slim'); return; }
  if (d.day !== undefined) { const x = +d.day, r = S.draft; r.days = r.days.includes(x) ? r.days.filter(y => y !== x) : [...r.days, x].sort(); redraw(); }
  else if (d.n) { const n = +d.n; if (n === S.n) return; S.n = n; if (S.draft.scope === 'cabin' && n === TODAY) S.draft.scope = 'all'; if (S.live) { if (S.live.scope === 'cabin' && n === TODAY) { S.live = S.prev = null; S.ver = 0; } else if (n === NEXT) { const m = S.live.auto ? '350 new listings joined and got the rule automatically.' : '350 new listings joined without the rule.'; log(m); toast(m); } } S.ui.drawer = null; draw(); }
  else if (d.cell) { const [g, c] = d.cell.split(':'); S.ui.drawer = { g, c }; draw(); $('#shut').focus(); }
  else if (d.fix) { const [k, v, g] = d.fix.split(':'); fix(k, v, g); redraw(); }
  else if (d.fold) { S.ui.open[d.fold] = !S.ui.open[d.fold]; redraw(); }
  else if (d.flt) { S.ui.flt = d.flt; S.ui.more = 8; redraw(); }
  else if (d.act && ACT[d.act]) ACT[d.act]();
});
document.addEventListener('change', e => {
  const t = e.target, r = S.draft;
  if (t.id === 'tdate' || t.id === 'tn') { const d = $('#tdate').value, n = Math.max(1, Math.min(90, Math.round(+$('#tn').value) || 1)); if (d) S.ui.t = { d, n }; redraw(); return; }
  if (t.id === 'from') r.from = t.value; else if (t.id === 'to') r.to = t.value; else if (t.id === 'scope') r.scope = t.value; else if (t.id === 'auto') r.auto = t.checked;
  else if (t.name === 'dopt') r.dOpt = t.value; else if (t.dataset.chk) r.ch[t.dataset.chk] = t.checked; else return;
  redraw();
});
document.addEventListener('input', e => { if (e.target.id === 'q') { S.ui.q = e.target.value; S.ui.more = 8; drawList(); save(); } });
document.addEventListener('keydown', e => { if (!S.ui.drawer) return; if (e.key === 'Escape') closeDrawer(); if (e.key === 'Tab') { const f = [...document.querySelectorAll('.drawer button,.drawer summary,.drawer [tabindex]')], a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } });
addEventListener('hashchange', onHash);
onHash();
}
