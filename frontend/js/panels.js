const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const number = value => Number.isFinite(Number(value)) ? String(Number(value)) : '—';
const list = (values, empty = 'None reported') => values?.length ? values.map(escapeHtml).join(', ') : empty;

export function renderImpact(container, model) {
  const scenario = model.explanations.scenarios[0] ?? {};
  container.innerHTML = `<h2>Impact</h2><div class="panel-grid"><div><strong>${model.disconnected.length}</strong><span>Disconnected junctions</span></div><div><strong>${number(model.disruptedDemand)} L/s</strong><span>Disrupted demand</span></div><div><strong>${model.isolation.valvesToClose.length}</strong><span>Valves to close</span></div><div><strong>${model.isolation.extraDisrupted.length}</strong><span>Extra disruption from stuck valves</span></div></div><dl class="panel-list"><dt>Disconnected junctions</dt><dd>${list(scenario.disconnectedJunctions?.length ? scenario.disconnectedJunctions : model.disconnected)}</dd><dt>Valves to close</dt><dd>${list(model.isolation.valvesToClose)}</dd><dt>Stuck boundary</dt><dd>${list((scenario.stuckBoundary ?? []).map(item => item.link))}</dd></dl>`;
}

export function renderIsolation(container, model) {
  const scenarios = model.explanations.scenarios ?? [];
  const feasible = model.isolation.isolationFeasible;
  const status = feasible === false ? 'Isolation is not feasible; the backend applied worst-case network demand.' : feasible === true ? 'Isolation is feasible for the reported failure segment.' : 'Feasibility was not reported by the backend.';
  const expanded = new Set(Array.from(container.querySelectorAll('details[data-scenario][open]'), el => el.dataset.scenario));
  const wasOpen = container.querySelector('.scenario-drawer')?.open ?? false;
  const details = scenarios.map((scenario, index) => {
    const label = scenario.isolationFeasible === false ? 'Not feasible' : scenario.isolationFeasible === true ? 'Feasible' : 'Not reported';
    const tone = scenario.isolationFeasible === false ? 'negative' : scenario.isolationFeasible === true ? 'positive' : 'neutral';
    const key = String(index);
    return `<details class="explanation" data-scenario="${key}" ${expanded.has(key) ? 'open' : ''}><summary><span><strong>Scenario ${escapeHtml(scenario.scenario || '—')}</strong><small>Failure links: ${list(scenario.failedLinks)}</small></span><span class="scenario-status ${tone}">${label}</span></summary><div class="scenario-body"><dl class="panel-list"><dt>Failure links</dt><dd>${list(scenario.failedLinks)}</dd><dt>Valves</dt><dd>${list(scenario.valvesToClose.map(item => `${item.link} — ${item.reason}`))}</dd><dt>Stuck boundary</dt><dd>${list(scenario.stuckBoundary.map(item => `${item.link} — ${item.reason}`))}</dd><dt>Alternative routes</dt><dd>${list(scenario.alternativeRoutes.map(route => `${route.source}: ${route.viaLinks.join(' → ')}`))}</dd></dl></div></details>`;
  }).join('');
  const feasibleCount = scenarios.filter(s => s.isolationFeasible === true).length;
  const infeasibleCount = scenarios.filter(s => s.isolationFeasible === false).length;
  container.innerHTML = `<h2>Isolation analysis</h2><p class="feasibility ${feasible === true ? 'positive' : feasible === false ? 'negative' : ''}">${escapeHtml(status)}</p>${scenarios.length ? `<div class="scenario-counts"><span><strong>${scenarios.length}</strong> scenarios</span><span><strong>${feasibleCount}</strong> feasible</span><span><strong>${infeasibleCount}</strong> not feasible</span>${scenarios.length - feasibleCount - infeasibleCount ? `<span><strong>${scenarios.length - feasibleCount - infeasibleCount}</strong> not reported</span>` : ''}</div><details class="scenario-drawer" ${wasOpen ? 'open' : ''}><summary>Explore all ${scenarios.length} scenario reports <small>Failure details, valves and alternative routes</small></summary><div class="scenario-toolbar"><button type="button" data-scenarios="expand">Expand all</button><button type="button" data-scenarios="collapse">Collapse all</button></div><div class="scenario-list">${details}</div></details>` : '<p>No scenario explanation was supplied.</p>'}`;
  container.querySelectorAll('[data-scenarios]').forEach(button => button.addEventListener('click', () => {
    container.querySelectorAll('details[data-scenario]').forEach(detail => { detail.open = button.dataset.scenarios === 'expand'; });
  }));
}

export function renderRanking(container, model, onFocus) {
  let rows = [...model.rankedLinks]; let sortKey = 'score'; let direction = -1;
  const draw = () => { rows.sort((a, b) => { const left = a[sortKey] ?? ''; const right = b[sortKey] ?? ''; return (typeof left === 'number' ? left - right : String(left).localeCompare(String(right))) * direction; }); container.innerHTML = `<h2>Critical link ranking</h2><p class="panel-description">Sort by link or score. Select a row to locate that link in the network graph.</p><div class="table-wrap ranking-scroll"><table class="data-table"><thead><tr><th data-sort="linkId">Link</th><th data-sort="score">Score</th><th>Reason</th></tr></thead><tbody>${rows.map(row => `<tr data-link-id="${escapeHtml(row.linkId)}"><td>${escapeHtml(row.linkId)}</td><td>${number(row.score)}</td><td>${escapeHtml(row.reason)}</td></tr>`).join('')}</tbody></table></div>`; container.querySelectorAll('[data-sort]').forEach(header => header.addEventListener('click', () => { const key = header.dataset.sort; direction = sortKey === key ? direction * -1 : key === 'score' ? -1 : 1; sortKey = key; draw(); })); container.querySelectorAll('tbody tr').forEach(row => row.addEventListener('click', () => onFocus(row.dataset.linkId))); };
  draw();
}

export function renderOptimization(container, model) {
  const methods = ['greedy', 'random', 'topology', 'exhaustive'];
  const results = methods.map(key => ({ key, result: model.optimization[key] ?? {} }));
  const values = results.map(item => Number(item.result.totalDisruption) || 0); const max = Math.max(1, ...values.map(value => Math.abs(value)));
  const rows = results.map(item => { const result = item.result; if (result.skipped) return `<tr><td>${escapeHtml(result.algorithm || item.key)}</td><td colspan="7">Skipped: ${escapeHtml(result.skippedReason || 'No reason supplied')}</td></tr>`; const placements = result.placementExplanations.map(entry => escapeHtml(`${entry.valve}: ${entry.why}`)).join('<br>'); return `<tr><td>${escapeHtml(result.algorithm || item.key)}</td><td>${number(result.baselineDisruption)}</td><td>${number(result.totalDisruption)}</td><td>${number(result.improvementPct)}%</td><td>${number(result.meanDisruption)}</td><td>${number(result.bestDisruption)}</td><td>${number(result.runtimeMs)} ms</td><td>${number(result.candidatesEvaluated)}<br><small>${placements}</small></td></tr>`; }).join('');
  const valid = results.filter(({result}) => !result.skipped && result.totalDisruption != null && Number.isFinite(Number(result.totalDisruption)));
  const lowest = valid.length ? Math.min(...valid.map(({result}) => Number(result.totalDisruption))) : null;
  const leaders = valid.filter(({result}) => Number(result.totalDisruption) === lowest).map(({key, result}) => escapeHtml(result.algorithm || key));
  const leader = lowest == null ? '' : `<div class="optimization-highlight"><div><span>Lowest reported total disruption</span><strong>${number(lowest)}</strong></div><div><span>${leaders.length > 1 ? 'Tied methods' : 'Method'}</span><strong>${leaders.join(' · ')}</strong></div></div>`;
  container.innerHTML = `<h2>Valve placement optimization</h2><p class="panel-description">Compare the four algorithms across ${number(model.optimization.scenarioCount)} scenario(s) · Seed ${number(model.optimization.seed)}. Lower total disruption is better.</p>${leader}<div class="chart-wrap"><h3>Total disruption by method</h3><p class="chart-note">Reported values only; skipped methods are not plotted.</p><div class="method-chart">${results.map(({key,result}) => { const value = result.totalDisruption; const available = !result.skipped && value != null && Number.isFinite(Number(value)); return `<div class="method-row"><span>${escapeHtml(result.algorithm || key)}</span><div class="method-track">${available ? `<span class="method-bar ${key}" style="width:${Math.min(100,Math.abs(Number(value))/max*100)}%"></span>` : ''}</div><strong>${available ? number(value) : result.skipped ? 'Skipped' : '—'}</strong></div>`; }).join('')}</div></div><div class="table-wrap"><table class="data-table optimization-table"><thead><tr><th>Method</th><th>Baseline</th><th>Optimized</th><th>Improvement %</th><th>Mean</th><th>Best</th><th>Runtime</th><th>Candidates / placement reasons</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

export function renderPerformance(container, model) {
  const performance = model.performance ?? {};
  const memory = performance.memoryKb == null || performance.memoryKb < 0 ? '—' : `${number(performance.memoryKb)} KB`;
  container.innerHTML = `<h2>Performance</h2><div class="panel-grid"><div><strong>${number(performance.bfsMs)} ms</strong><span>BFS time</span></div><div><strong>${number(performance.optimizationRuntimeMs)} ms</strong><span>Optimization runtime</span></div><div><strong>${number(performance.candidates)}</strong><span>Candidates evaluated</span></div><div><strong>${memory}</strong><span>Peak memory</span></div></div>`;
}

export function renderHydraulics(container, model) {
  const hydraulics = model.hydraulics ?? { available: false, states: {} };
  if (!hydraulics.available) { container.innerHTML = '<h2>Hydraulics</h2><span class="badge">hydraulics unavailable</span><p class="empty-state">No hydraulic results were provided by the backend.</p>'; return; }
  const labels = { baseline: 'Baseline', after_failure: 'After failure', after_isolation: 'After isolation', after_optimization: 'After optimization' };
  const sourceSet = new Set(model.sources ?? []);
  const rows = Object.keys(labels).map(key => {
    const state = hydraulics.states?.[key] ?? {};
    const junctionPressures = (state.nodes ?? []).filter(node => node.pressure != null && !sourceSet.has(node.id));
    const pressures = junctionPressures.length > 0 ? junctionPressures : (state.nodes ?? []).filter(node => node.pressure != null);
    const lowest = pressures.reduce((best, node) => !best || node.pressure < best.pressure ? node : best, null);
    return `<tr><td>${labels[key]}</td><td>${state.pressureDeficient?.length ?? 0}</td><td>${state.unservedDemand == null ? '—' : number(state.unservedDemand)} ${escapeHtml(hydraulics.units?.flow)}</td><td>${lowest ? `${number(lowest.pressure)} ${escapeHtml(hydraulics.units?.pressure)} (${escapeHtml(lowest.id)})` : '—'}</td></tr>`;
  }).join('');
  container.innerHTML = `<h2>Hydraulics</h2><p><span class="badge">${escapeHtml(hydraulics.engine || 'hydraulic engine')}</span> Minimum pressure: ${hydraulics.minPressure == null ? '—' : number(hydraulics.minPressure)} ${escapeHtml(hydraulics.units?.pressure)}</p><div class="table-wrap"><table class="data-table"><thead><tr><th>State</th><th>Below minimum</th><th>Unserved demand</th><th>Lowest pressure / node</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
