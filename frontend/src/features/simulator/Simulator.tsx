import { Fragment, useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { TankCanvas } from '../../components/TankCanvas';
import { TrafficLight, LOAD_WORD } from '../../components/TrafficLight';
import { TimeChart, type ChartRow } from '../../components/charts/TimeChart';
import { Disclaimer, Empty, Prov, Seg, StatusMark, toast } from '../../components/ui';
import type { RangeTable } from '../../domain/parameters';
import type { Level } from '../../domain/status';
import { useApp, useModel, setModel } from '../../state/app-store';
import { useSettings } from '../../state/settings';
import { simulate, tankGeometry, type Scenario, type SimPoint, type SimResult } from '../../simulation/engine';
import { ASSUMPTIONS, DEFAULT_MODEL, MODEL_META, type ModelParams } from '../../simulation/model';
import { SLOT_COLOR, baselineScenario, newDraftFrom, nextSlot, removeSaved, resetSimulation, saveDraft, simStore, useSim } from '../../simulation/sim-store';
import type { AquariumConfig, PopulationEntry } from '../../services/api/contracts';
import { Builder } from './Builder';
import { METRICS, describeChanges, fmtMetric, type MetricDef } from './shared';
import './simulator.css';

export function Simulator({ motionOk }: { motionOk: boolean }) {
  const aquarium = useApp((s) => s.aquarium);
  const sensors = useApp((s) => s.sensors);
  const latest = useApp((s) => s.latest);
  const strips = useApp((s) => s.strips);
  const connection = useApp((s) => s.connection);
  const settings = useSettings();
  const model = useModel();
  const draft = useSim((s) => s.draft);
  const saved = useSim((s) => s.saved);
  const horizon = useSim((s) => s.horizonDays);
  const [snapshotAt, setSnapshotAt] = useState(() => Date.now());
  const base = useMemo(
    () => (aquarium ? baselineScenario(aquarium, { sensors, latest, strips, connection }, model, horizon) : null),
    [aquarium, model, horizon, strips, snapshotAt, sensors.length > 0],
  );

  useEffect(() => {
    if (base && !simStore.get().draft) simStore.set({ draft: newDraftFrom(base.scenario, saved) });
  }, [base, saved]);

  if (!aquarium || !base) {
    return (
      <div className="sim">
        <header className="page-head"><div><h1>Simulador de ecosistema</h1></div></header>
        <Empty title="Falta la configuración del acuario">Indica volumen, filtro y población en Ajustes para poder simular escenarios.</Empty>
      </div>
    );
  }
  const d = draft ?? newDraftFrom(base.scenario, saved);
  const withH = (sc: Scenario) => ({ ...sc, horizonDays: horizon });
  return (
    <SimulatorBody
      aquarium={aquarium}
      base={withH(base.scenario)}
      sources={base.sources}
      draft={withH(d)}
      saved={saved.map(withH)}
      ranges={settings.ranges}
      model={model}
      motionOk={motionOk}
      horizon={horizon}
      onRefreshBase={() => { setSnapshotAt(Date.now()); toast('Condiciones de partida actualizadas con las últimas mediciones', 'info'); }}
    />
  );
}

interface BodyProps {
  aquarium: AquariumConfig;
  base: Scenario;
  sources: ReturnType<typeof baselineScenario>['sources'];
  draft: Scenario;
  saved: Scenario[];
  ranges: RangeTable;
  model: ModelParams;
  motionOk: boolean;
  horizon: number;
  onRefreshBase: () => void;
}

function SimulatorBody({ aquarium, base, sources, draft, saved, ranges, model, motionOk, horizon, onRefreshBase }: BodyProps) {
  const rA = useMemo(() => simulate(base, aquarium, model, ranges, sources), [base, aquarium, model, ranges, sources]);
  const rD = useMemo(() => simulate(draft, aquarium, model, ranges, sources), [draft, aquarium, model, ranges, sources]);
  const rSaved = useMemo(() => saved.map((s) => simulate(s, aquarium, model, ranges, sources)), [saved, aquarium, model, ranges, sources]);
  const changes = describeChanges(draft, base);
  const slot = nextSlot(saved);
  const [name, setName] = useState('');
  const geo = tankGeometry(aquarium);
  const { solid, ghost } = splitPopulation(draft.population, base.population);

  const onSave = () => {
    const sc = saveDraft(name.trim());
    if (sc) toast(`Escenario ${sc.slot} guardado para comparar`);
    setName('');
  };

  return (
    <div className="sim">
      <header className="page-head">
        <div>
          <h1>Simulador de ecosistema</h1>
          <p>Experimenta con situaciones hipotéticas y compara sus efectos estimados. Nada de lo que hagas aquí altera los datos reales.</p>
        </div>
        <div className="sim-head-actions">
          <Seg label="Horizonte de la simulación" value={horizon} onChange={(h) => simStore.set({ horizonDays: h })} options={[7, 14, 30, 60].map((v) => ({ value: v, label: `${v} días` }))} />
          <button className="btn" onClick={() => { resetSimulation(); toast('Simulación restablecida. Los datos reales no se modificaron.', 'info'); }}>
            <Icon name="reset" size={16} />Restablecer simulación
          </button>
        </div>
      </header>

      <Disclaimer>
        Los resultados son <b>hipotéticos</b>: provienen de un modelo inicial basado en reglas, con supuestos que puedes revisar y ajustar al final de esta página.
        Sirven para comparar escenarios entre sí, no son predicciones validadas.
      </Disclaimer>

      <div className="sim-top">
        <Builder draft={draft} base={base} sources={sources} aquarium={aquarium} model={model} />

        <div className="stack">
          <section className="panel sim-verdict" aria-label="Resultado del escenario en edición">
            <div className="sim-vs">
              <VerdictCol r={rA} label="Acuario actual" slot="A" sub="proyección sin cambios" />
              <Icon name="chev-right" size={22} />
              <VerdictCol r={rD} label={draft.name} slot={draft.slot} sub="escenario en edición" />
            </div>
            <div className="sim-changes">
              {changes.length ? changes.map((c) => <span key={c} className="chip chip--hyp">{c}</span>) : <span className="small muted">Sin cambios todavía: modifica variables en el panel de la izquierda.</span>}
            </div>
          </section>

          <section className="panel sim-tank" aria-label="Vista del escenario">
            <div className="sim-tank-cap">
              <span className="small"><b>Vista del escenario</b> <span className="muted">peces a escala; los contornos punteados son hipotéticos</span></span>
              <Prov p="hipotetico" />
            </div>
            <TankCanvas
              population={solid}
              ghostPopulation={ghost}
              turbidity={1}
              plants={aquarium.plants}
              lengthCm={geo.lengthCm}
              heightCm={geo.heightCm}
              animate={motionOk}
              variant="sim"
              height={230}
              label={`Escenario con ${draft.population.reduce((s, p) => s + p.count, 0)} peces`}
            />
          </section>

          <section className="panel" aria-labelledby="sim-mt">
            <div className="panel-head"><h2 id="sim-mt">Cambios estimados</h2><span className="sub">A frente a {draft.slot}, en {horizon} días</span></div>
            <MetricTable results={[rA, rD]} ranges={ranges} />
          </section>
        </div>
      </div>

      <div className="sim-mid">
        <section className="panel" aria-labelledby="sim-proj">
          <div className="panel-head">
            <div>
              <h2 id="sim-proj">Proyección de parámetros</h2>
              <p className="sub">Día 0 = condiciones medidas o supuestas. Líneas: acuario actual (A) y escenario en edición ({draft.slot}).</p>
            </div>
            <div className="legend">
              <span><i style={{ background: SLOT_COLOR.A }} />A, acuario actual</span>
              <span><i style={{ background: SLOT_COLOR[draft.slot] }} />{draft.slot}, en edición</span>
            </div>
          </div>
          <TimeChart rows={projectionRows([rA, rD], ranges)} x={[0, horizon]} xMode="days" rowHeight={74} ariaLabel="Proyección de amoníaco, nitrito, nitrato, oxígeno y pH" />
        </section>
        <aside className="stack">
          <IssuesPanel r={rD} />
          <section className="panel sim-save">
            <h2>Guardar para comparar</h2>
            {slot ? (
              <>
                <label className="field"><span>Nombre del escenario {slot}</span><input className="input" value={name} placeholder={`Escenario ${slot}`} onChange={(e) => setName(e.target.value)} /></label>
                <button className="btn btn--primary" onClick={onSave} disabled={!changes.length}><Icon name="save" size={16} />Guardar como escenario {slot}</button>
                {!changes.length && <p className="xsmall faint">Haz al menos un cambio antes de guardar.</p>}
              </>
            ) : <p className="small muted">Ya hay tres escenarios guardados (B, C y D). Elimina uno en el comparador para guardar otro.</p>}
          </section>
        </aside>
      </div>

      <Comparator base={rA} saved={rSaved} ranges={ranges} horizon={horizon} />
      <ModelPanel model={model} sources={sources} gaps={rD.gaps} onRefreshBase={onRefreshBase} />
    </div>
  );
}

function splitPopulation(draft: PopulationEntry[], base: PopulationEntry[]) {
  const solid: PopulationEntry[] = [];
  const ghost: PopulationEntry[] = [];
  for (const p of draft) {
    const b = base.find((x) => x.speciesId === p.speciesId)?.count ?? 0;
    solid.push({ speciesId: p.speciesId, count: Math.min(b, p.count) });
    if (p.count > b) ghost.push({ speciesId: p.speciesId, count: p.count - b });
  }
  return { solid, ghost };
}

function VerdictCol({ r, label, slot, sub }: { r: SimResult; label: string; slot: string; sub: string }) {
  return (
    <div className="sim-vcol">
      <TrafficLight level={r.level} orientation="vertical" size="sm" hypothetical />
      <div>
        <span className="sim-slot" style={{ ['--c' as string]: SLOT_COLOR[slot as 'A'] }}>{slot}</span>
        <b>{label}</b>
        <span className="xsmall muted">{sub}</span>
        <span className="sim-vword">{LOAD_WORD[r.level]}</span>
      </div>
    </div>
  );
}

function MetricTable({ results, ranges }: { results: SimResult[]; ranges: RangeTable }) {
  const [a, b] = results;
  return (
    <table className="table sim-mtable">
      <thead><tr><th>Indicador</th><th>A</th><th>{b.scenario.slot}</th><th>Estado {b.scenario.slot}</th></tr></thead>
      <tbody>
        {METRICS.map((m) => {
          const va = m.get(a), vb = m.get(b);
          const lvl: Level = m.level ? m.level(vb, ranges) : 'unknown';
          const diff = Math.abs(vb - va) > Math.max(1e-6, Math.abs(va) * 0.02);
          return (
            <tr key={m.id} data-diff={diff || undefined}>
              <td>{m.label}</td>
              <td className="num">{fmtMetric(m, va)}</td>
              <td className="num"><b>{fmtMetric(m, vb)}</b></td>
              <td>{m.level ? <StatusMark level={lvl} size={14} /> : <span className="faint xsmall">referencia</span>}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function IssuesPanel({ r }: { r: SimResult }) {
  const issues = r.compat.filter((c) => c.level !== 'info');
  const info = r.compat.filter((c) => c.level === 'info');
  return (
    <section className="panel" aria-labelledby="sim-rec">
      <div className="panel-head"><h2 id="sim-rec">Advertencias y recomendaciones</h2><Prov p="hipotetico" /></div>
      {issues.length > 0 && (
        <ul className="sb-issues">
          {issues.map((i) => <li key={i.title} className={`sb-issue sb-issue--${i.level}`}><Icon name={i.level === 'crit' ? 'status-crit' : 'status-warn'} size={15} /><span><b>{i.title}.</b> {i.detail}</span></li>)}
        </ul>
      )}
      <ul className="sim-recs">
        {r.recommendations.map((t) => <li key={t}>{t}</li>)}
        {info.map((i) => <li key={i.title}><b>{i.title}.</b> {i.detail}</li>)}
      </ul>
    </section>
  );
}

function projectionRows(results: SimResult[], R: RangeTable): ChartRow[] {
  const mk = (r: SimResult, key: keyof SimPoint) => ({
    id: r.scenario.slot,
    label: r.scenario.slot === 'A' ? 'A, acuario actual' : `${r.scenario.slot}, ${r.scenario.name}`,
    color: SLOT_COLOR[r.scenario.slot],
    points: r.series.map((p) => ({ t: p.day, v: p[key] as number })),
  });
  return [
    { id: 'nh3', label: 'Amoníaco libre', unit: 'mg/L', decimals: 3, band: { hi: R.nh3_free.okMax }, floor: 0, series: results.map((r) => mk(r, 'nh3')) },
    { id: 'no2', label: 'Nitrito', unit: 'mg/L', decimals: 2, band: { hi: R.nitrite.okMax }, floor: 0, series: results.map((r) => mk(r, 'no2')) },
    { id: 'no3', label: 'Nitrato', unit: 'mg/L', decimals: 0, band: { hi: R.nitrate.okMax }, floor: 0, series: results.map((r) => mk(r, 'no3')) },
    { id: 'do', label: 'Oxígeno disuelto', unit: 'mg/L', decimals: 1, band: { lo: R.dissolved_oxygen.okMin }, floor: 0, series: results.map((r) => mk(r, 'dO')) },
    { id: 'ph', label: 'pH', unit: '', decimals: 2, band: { lo: R.ph.okMin, hi: R.ph.okMax }, series: results.map((r) => mk(r, 'ph')) },
  ];
}

const CMP_PARAMS = [
  { value: 'nh3', label: 'NH₃ libre', key: 'nh3', unit: 'mg/L', dec: 3 },
  { value: 'no2', label: 'Nitrito', key: 'no2', unit: 'mg/L', dec: 2 },
  { value: 'no3', label: 'Nitrato', key: 'no3', unit: 'mg/L', dec: 0 },
  { value: 'dO', label: 'Oxígeno', key: 'dO', unit: 'mg/L', dec: 1 },
  { value: 'ph', label: 'pH', key: 'ph', unit: '', dec: 2 },
] as const;

function Comparator({ base, saved, ranges, horizon }: { base: SimResult; saved: SimResult[]; ranges: RangeTable; horizon: number }) {
  const param = useSim((s) => s.compareParam);
  const all = [base, ...saved];
  const cfg = CMP_PARAMS.find((p) => p.value === param)!;
  const bandFor = (): ChartRow['band'] => {
    if (param === 'nh3') return { hi: ranges.nh3_free.okMax };
    if (param === 'no2') return { hi: ranges.nitrite.okMax };
    if (param === 'no3') return { hi: ranges.nitrate.okMax };
    if (param === 'dO') return { lo: ranges.dissolved_oxygen.okMin };
    return { lo: ranges.ph.okMin, hi: ranges.ph.okMax };
  };
  return (
    <section className="panel sim-cmp" aria-labelledby="cmp-h">
      <div className="panel-head">
        <div>
          <h2 id="cmp-h">Comparación de escenarios</h2>
          <p className="sub">El acuario actual (A) frente a los escenarios guardados. Todo es hipotético salvo el punto de partida.</p>
        </div>
      </div>
      {saved.length === 0 ? (
        <Empty title="Aún no hay escenarios guardados">
          Construye un escenario arriba (por ejemplo, agregar un pez) y guárdalo como B. Luego crea otro (dos peces) y guárdalo como C para compararlos aquí.
        </Empty>
      ) : (
        <>
          <div className="cmp-cols" style={{ gridTemplateColumns: `repeat(${all.length}, minmax(0, 1fr))` }}>
            {all.map((r) => (
              <article key={r.scenario.id} className="cmp-col" style={{ ['--c' as string]: SLOT_COLOR[r.scenario.slot] }}>
                <header>
                  <span className="sim-slot" style={{ ['--c' as string]: SLOT_COLOR[r.scenario.slot] }}>{r.scenario.slot}</span>
                  <b>{r.scenario.name}</b>
                  {r.scenario.slot !== 'A' && <button className="icon-btn" aria-label={`Eliminar escenario ${r.scenario.slot}`} title="Eliminar escenario" onClick={() => removeSaved(r.scenario.id)}><Icon name="trash" size={16} /></button>}
                </header>
                <div className="cmp-verdict">
                  <TrafficLight level={r.level} orientation="horizontal" size="sm" hypothetical />
                  <span>{LOAD_WORD[r.level]}</span>
                </div>
                <div className="cmp-changes">
                  {r.scenario.slot === 'A' ? <span className="xsmall muted">Sin cambios</span> : describeChanges(r.scenario, base.scenario).map((c) => <span key={c} className="chip chip--hyp">{c}</span>)}
                </div>
                <ul className="cmp-recs">
                  {[...r.compat.filter((c) => c.level !== 'info').map((c) => c.title), ...r.recommendations].slice(0, 4).map((t) => <li key={t}>{t}</li>)}
                </ul>
              </article>
            ))}
          </div>

          <div className="cmp-bars">
            {METRICS.filter((m) => m.id !== 'feed' && m.id !== 'turnover').map((m) => <MetricBars key={m.id} m={m} results={all} ranges={ranges} />)}
          </div>

          <div className="cmp-chart">
            <div className="panel-head">
              <h3>Evolución comparada en {horizon} días</h3>
              <Seg label="Parámetro" value={param} onChange={(v) => simStore.set({ compareParam: v })} options={CMP_PARAMS.map((p) => ({ value: p.value, label: p.label }))} />
            </div>
            <div className="legend" style={{ marginBottom: 8 }}>
              {all.map((r) => <span key={r.scenario.id}><i style={{ background: SLOT_COLOR[r.scenario.slot] }} />{r.scenario.slot}, {r.scenario.name}</span>)}
            </div>
            <TimeChart
              rows={[{ id: param, label: cfg.label, unit: cfg.unit, decimals: cfg.dec, band: bandFor(), floor: 0, series: all.map((r) => ({ id: r.scenario.slot, label: `${r.scenario.slot}, ${r.scenario.name}`, color: SLOT_COLOR[r.scenario.slot], points: r.series.map((p) => ({ t: p.day, v: p[cfg.key] as number })) })) }]}
              x={[0, horizon]}
              xMode="days"
              rowHeight={190}
              ariaLabel={`Comparación de ${cfg.label} entre escenarios`}
            />
          </div>
        </>
      )}
    </section>
  );
}

function MetricBars({ m, results, ranges }: { m: MetricDef; results: SimResult[]; ranges: RangeTable }) {
  const vals = results.map((r) => ({ r, v: m.get(r) }));
  const ref = m.ref?.(ranges);
  const max = Math.max(...vals.map((x) => x.v), ref?.v ?? 0) * 1.12 || 1;
  return (
    <figure className="mbars">
      <figcaption>{m.label}</figcaption>
      <div className="mbars-plot">
        {vals.map(({ r, v }, i) => {
          const lvl = m.level?.(v, ranges) ?? 'unknown';
          return (
            <div key={r.scenario.id} className="mbars-row" tabIndex={0} title={`${r.scenario.slot}, ${r.scenario.name}: ${fmtMetric(m, v)}`}>
              <span className="mbars-slot">{r.scenario.slot}</span>
              <span className="mbars-track">
                <i style={{ width: `${Math.max(0.5, (v / max) * 100)}%`, background: SLOT_COLOR[r.scenario.slot] }} />
                {ref && <span className="mbars-ref" style={{ left: `${(ref.v / max) * 100}%` }}>{i === 0 && <em>{ref.label}</em>}</span>}
              </span>
              <span className="mbars-val num">{fmtMetric(m, v)}{lvl === 'warn' || lvl === 'crit' ? <Icon name={`status-${lvl}`} size={13} className={`mbars-st mbars-st--${lvl}`} /> : null}</span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

function ModelPanel({ model, sources, gaps, onRefreshBase }: { model: ModelParams; sources: Record<string, string | undefined>; gaps: string[]; onRefreshBase: () => void }) {
  const [open, setOpen] = useState(false);
  const groups = [...new Set(MODEL_META.map((m) => m.group))];
  const changed = MODEL_META.filter((m) => model[m.key] !== DEFAULT_MODEL[m.key]).length;
  const SRC_LABEL: Record<string, string> = { temperature: 'Temperatura', ph: 'pH', kh: 'KH', no3: 'Nitrato', no2: 'Nitrito', ammonia: 'Amonio', dims: 'Dimensiones', dissolvedO2: 'Oxígeno' };
  return (
    <section className="panel sim-model" aria-labelledby="model-h">
      <div className="panel-head">
        <div>
          <h2 id="model-h">Supuestos y parámetros del modelo</h2>
          <p className="sub">Distingue lo medido, lo estimado y lo hipotético. {changed ? `${changed} parámetros modificados.` : 'Valores por defecto.'}</p>
        </div>
        <button className="btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Icon name={open ? 'chev-down' : 'chev-right'} size={16} />{open ? 'Ocultar detalles' : 'Ver y ajustar'}
        </button>
      </div>
      <div className="model-summary">
        <div>
          <h3>Punto de partida (día 0)</h3>
          <dl className="kv">
            {Object.entries(sources).map(([k, v]) => (
              <Fragment key={k}><dt>{SRC_LABEL[k] ?? k}</dt><dd>{v}</dd></Fragment>
            ))}
          </dl>
          <button className="linkish" onClick={onRefreshBase}>Actualizar con las últimas mediciones</button>
        </div>
        <div>
          <h3>Datos faltantes o supuestos</h3>
          {gaps.length ? <ul className="sim-gaps">{gaps.map((g) => <li key={g}>{g}</li>)}</ul> : <p className="small muted">No se detectaron datos faltantes.</p>}
        </div>
      </div>
      {open && (
        <div className="model-detail">
          <div>
            <h3>Supuestos</h3>
            <ol className="sim-assumptions">{ASSUMPTIONS.map((a) => <li key={a}>{a}</li>)}</ol>
          </div>
          <div>
            <div className="model-params-head">
              <h3>Parámetros configurables</h3>
              <button className="btn btn--sm" onClick={() => setModel({ ...DEFAULT_MODEL })} disabled={!changed}><Icon name="reset" size={14} />Restaurar valores por defecto</button>
            </div>
            <p className="xsmall faint">Estos parámetros también alimentan las estimaciones de Carga biológica, siempre marcadas como estimadas.</p>
            {groups.map((g) => (
              <fieldset key={g} className="model-group">
                <legend>{g}</legend>
                {MODEL_META.filter((m) => m.group === g).map((m) => (
                  <label key={m.key} className="model-param" title={m.help}>
                    <span>{m.label}{model[m.key] !== DEFAULT_MODEL[m.key] && <i className="model-changed" aria-label="modificado" />}</span>
                    <div className="unit-input">
                      <input className="input" type="number" min={m.min} max={m.max} step={m.step} value={model[m.key]}
                        onChange={(e) => { const v = +e.target.value; if (Number.isFinite(v)) setModel({ ...model, [m.key]: Math.min(m.max, Math.max(m.min, v)) }); }} />
                      <em>{m.unit}</em>
                    </div>
                    {m.help && <small>{m.help}</small>}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </div>
      )}
      <p className="xsmall faint" style={{ marginTop: 12 }}>Los datos de especies y los coeficientes son orientativos. Ajústalos cuando el equipo cuente con mediciones propias.</p>
    </section>
  );
}
