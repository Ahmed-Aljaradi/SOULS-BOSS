import { strategies } from './learning.js';
import { presets, policies, summarize } from './simulation.js';

const labels = { fixed: 'Fixed', random: 'Random', adaptive: 'Adaptive' };
const fmt = n => n.toFixed(1);
const percent = (value, n) => n ? fmt(100 * value / n) + '%' : '—';
const colors = ['#ad9aae','#c37889','#e1b98b'];
const titleCase = text => text[0].toUpperCase() + text.slice(1);

function table(entries, single = false) {
  return '<div class="table-scroll"><table><caption>Rates use all completed fights, including timeouts. Damage is HP lost per fight.</caption><thead><tr><th scope="col">' +
    (single ? 'Opponent' : 'Policy') + '</th><th scope="col">Fights</th><th scope="col">Boss wins</th><th scope="col">Player wins</th><th scope="col">Timeouts</th><th scope="col">Boss dealt</th><th scope="col">Player dealt</th><th scope="col">Time</th></tr></thead><tbody>' +
    entries.map(([label, m]) => '<tr><th scope="row">' + label + '</th><td>' + m.n + '</td><td>' + percent(m.bossWins,m.n) + '</td><td>' +
      percent(m.playerWins,m.n) + '</td><td>' + m.timeouts + '</td><td>' + fmt(m.bossDamage) + '</td><td>' +
      fmt(m.playerDamage) + '</td><td>' + fmt(m.duration) + ' s</td></tr>').join('') + '</tbody></table></div>';
}

function graph(series, xLabel) {
  const occupied = series.flatMap(set => set.values).filter(v => v?.n);
  if (!occupied.length) return '<p>No decisions recorded.</p>';
  const max = Math.max(.1, ...occupied.map(v => v.mean));
  const min = Math.min(-.1, ...occupied.map(v => v.mean));
  const count = Math.max(...series.map(set => set.values.length));
  const x = i => 37 + 282 * i / Math.max(1, count-1);
  const y = m => 91 - (m-min) / (max-min) * 76;
  const horizontal = [max,0,min].map(v =>
    '<path d="M37 ' + y(v) + 'H319" stroke="#67596b" opacity=".4"/><text x="1" y="' + (y(v)+3) + '">' + v.toFixed(2) + '</text>').join('');
  return '<svg viewBox="0 0 330 121" role="img" aria-label="Mean bounded reward by ' + xLabel + '">' +
    '<g fill="#c1aebb" font-size="8" font-family="Segoe UI,sans-serif">' + horizontal + '<text x="38" y="110">' + xLabel + ' 1</text><text text-anchor="end" x="319" y="110">' + xLabel + ' ' + count + '</text></g>' +
    series.map(set => {
      const valid = set.values.flatMap((v,i) => v?.n ? [[x(i),y(v.mean),v]] : []);
      return '<polyline fill="none" stroke="' + set.color + '" stroke-width="1.5" points="' + valid.map(v=>v.slice(0,2).join(',')).join(' ') + '"/>' +
        valid.map(([cx,cy,v])=>'<circle cx="'+cx+'" cy="'+cy+'" r="2.7" fill="'+set.color+'"><title>'+set.name+' · '+v.mean.toFixed(3)+' ('+v.n+' decisions)</title></circle>').join('');
    }).join('') + '</svg>' +
    '<p>' + series.map(set => '<span style="color:'+set.color+'">'+set.name+'</span>').join(' · ') + '</p>';
}

const frequencies = (m, heading) => {
  const total = Object.values(m.counts).reduce((sum, n) => sum+n,0);
  return '<section class="lab-card"><h2>' + heading + '</h2>' + strategies.map(strategy => {
    const value = m.counts[strategy];
    return '<div class="frequency"><span>'+strategy+'</span><span><i style="width:'+ (total ? 100 * value / total : 0) +'%"></i></span><span>'+percent(value,total)+'</span></div>';
  }).join('') + '</section>';
};

function localLearning(rows) {
  const decisions = rows.flatMap(row => row.log);
  if (!decisions.length) return '';
  const moves = new Map();
  for (const decision of decisions) {
    if (typeof decision.move !== 'string' || !/^[a-z]+$/i.test(decision.move)) continue;
    const move = moves.get(decision.move) ?? { attempts:0, hits:0 };
    move.attempts++;
    move.hits += Number(decision.dealt > 0);
    moves.set(decision.move,move);
  }
  const attacks = [...moves].sort(([a],[b])=>a.localeCompare(b)).map(([name,move])=>
    '<tr><th scope="row">'+name+'</th><td>'+move.attempts+'</td><td>'+percent(move.hits,move.attempts)+'</td></tr>'
  ).join('');
  const width = Math.ceil(rows.length/8);
  const timeline = [];
  for (let start=0; start<rows.length; start+=width) {
    const end = Math.min(start+width,rows.length);
    const sample = rows.slice(start,end).flatMap(row=>row.log);
    const updates = sample.filter(decision=>decision.update).length;
    const reward = sample.length ? (sample.reduce((sum,d)=>sum+d.reward,0)/sample.length).toFixed(3) : '—';
    const shares = strategies.map((_,i)=>percent(sample.filter(d=>d.arm===i).length,sample.length));
    timeline.push('<tr><th scope="row">'+(end === start+1 ? end : (start+1)+'–'+end)+'</th><td>'+updates+'</td><td>'+reward+
      '</td>'+shares.map(share=>'<td>'+share+'</td>').join('')+'</tr>');
  }
  return '<section class="lab-card"><h2>Adaptive attack success</h2><div class="table-scroll"><table>'+
    '<caption>A success means the boss dealt HP damage during the selected move, including chip through guard.</caption>'+
    '<thead><tr><th scope="col">Move</th><th scope="col">Selections</th><th scope="col">Dealt damage</th></tr></thead>'+
    '<tbody>'+attacks+'</tbody></table></div></section>'+
    '<section class="lab-card"><h2>Adaptive strategy over time</h2><div class="table-scroll"><table>'+
    '<caption>Completed local Adaptive duels, oldest first. Shares are based on selected tactics.</caption>'+
    '<thead><tr><th scope="col">Duels</th><th scope="col">Updates</th><th scope="col">Mean reward</th>'+
    strategies.map(name=>'<th scope="col">'+name+'</th>').join('')+'</tr></thead><tbody>'+timeline.join('')+
    '</tbody></table></div></section>';
}

export function renderLab(node, { report, kind, style, human }) {
  node.innerHTML = '<p class="eyebrow"><span></span> Combat research</p><h1>Research Lab</h1>' +
    '<p class="lab-lead">Compare boss policies under identical combat rules, or inspect the outcomes recorded in your own duels.</p>' +
    '<div class="lab-tools"><button class="secondary" data-action="lab-benchmark" aria-pressed="'+(kind==='benchmark')+'">Seeded benchmark</button>' +
    '<button class="secondary" data-action="lab-human" aria-pressed="'+(kind==='human')+'">Local human duels</button>' +
    (kind === 'benchmark' ? '<label>Opponent <select id="lab-style"><option value="all">All styles</option>'+presets.map(s=>'<option value="'+s+'" '+(style===s?'selected':'')+'>'+titleCase(s)+'</option>').join('')+'</select></label>' :
      '<button class="secondary" data-action="export" '+(!human.length?'disabled':'')+'>Export telemetry ↗</button>')+'</div>';
  if (kind === 'human') {
    if (!human.length) {
      node.insertAdjacentHTML('beforeend','<p class="lab-note">Finish a Classic or Adaptive duel on this device to populate the local view.</p>');
      return;
    }
    const stats = summarize(human);
    node.insertAdjacentHTML('beforeend',table(policies.filter(p=>human.some(r=>r.policy===p)).map(p=>[labels[p],summarize(human.filter(r=>r.policy===p))])) +
      '<div class="lab-details">'+frequencies(stats,'Tactics selected')+
      '<section class="lab-card"><h2>Reward within duels</h2>'+graph([{name:'Human duels',values:stats.reward,color:colors[2]}],'Decision bin')+
      '<p>Four decisions per bin. The last bin covers all remaining decisions. '+stats.updates+' learning updates.</p></section></div>'+
      localLearning(human.filter(row=>row.policy==='adaptive')));
    return;
  }
  if (!report?.results) {
    node.insertAdjacentHTML('beforeend','<p class="lab-note">'+(report === null ? 'Loading cached benchmark…' : 'The benchmark file could not be loaded.')+'</p>');
    return;
  }
  const select = p => style==='all' ? report.results[p].all : report.results[p].styles[style];
  const m = select('adaptive');
  const { seeds, rounds, level, limit, switchTime } = report.protocol;
  const adaptation = report.results.adaptive.styles.switching;
  const speed = adaptation.adaptationDecisions === null
    ? 'The adaptive sample did not establish a recovery threshold for this chart.'
    : 'Decision '+adaptation.adaptationDecisions+' was within 0.03 of the adaptive mean at decisions 4–6.';
  const series = policies.map((p,i) => ({
    name:labels[p],color:colors[i],values:style==='all' ? report.results[p].rounds.map(r=>({n:r.n,mean:r.reward})) : select(p).reward
  }));
  node.insertAdjacentHTML('beforeend',
    table(policies.map(p=>[labels[p],select(p)]))+'<div class="lab-details">' +
    '<section class="lab-card"><h2>'+ (style==='all'?'Reward across training bouts':'Reward within bouts') +'</h2>'+graph(series,style==='all'?'Bout':'Decision bin')+
    '<p>'+ (style==='all'?'Mean reward for each chronological bout across seed and style runs.':'Four tactical decisions per bin. The last bin covers all remaining decisions.') +'</p></section>' +
    frequencies(m,'Adaptive tactics')+
    '<section class="lab-card"><h2>After a style switch</h2>'+graph(policies.map((p,i)=>({name:labels[p],color:colors[i],values:report.results[p].styles.switching.afterSwitch})),'Decision')+
    '<p>'+speed+' Sample counts depend on how long bouts last. The last point includes later decisions.</p></section>'+
    '<section class="lab-card"><h2>Experiment protocol</h2><p>'+seeds+' seeds × '+rounds+' bouts per style and policy at level '+level+'. Each bout is capped at '+limit+' simulation seconds. The switching opponent changes from aggressive to evasive at '+switchTime+' seconds.</p><p>'+m.updates+' adaptive updates in the selected sample. Opponents are scripted combat agents.</p></section>'+
    '</div><p class="lab-note"><a href="assets/benchmark.json" download>Download benchmark summary</a> · <a href="docs/benchmark-decisions.jsonl.gz" download>Download decision logs</a> · <a href="output/pdf/souls-boss-user-guide.pdf">Read the user guide</a></p>');
}
