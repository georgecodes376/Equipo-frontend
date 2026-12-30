import { useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Prov, Seg, Stepper } from '../../components/ui';
import type { PopulationEntry } from '../../services/api/contracts';
import { checkCompatibility } from '../../simulation/compat';
import { populationStats, tankGeometry, type InitialSources, type Scenario } from '../../simulation/engine';
import type { ModelParams } from '../../simulation/model';
import { setDraft } from '../../simulation/sim-store';
import { SPECIES, SPECIES_BY_ID, adultMass, type Species } from '../../simulation/species';
import type { AquariumConfig } from '../../services/api/contracts';
import { clamp, fmt } from '../../lib/util';

type Tab = 'fish' | 'feed' | 'filter' | 'temp' | 'light' | 'water' | 'event';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'fish', label: 'Peces' },
  { id: 'feed', label: 'Alimento' },
  { id: 'filter', label: 'Filtro' },
  { id: 'temp', label: 'Temperatura' },
  { id: 'light', label: 'Luz' },
  { id: 'water', label: 'Agua' },
  { id: 'event', label: 'Carga orgánica' },
];

const TEMPERAMENT = { pacifico: 'Pacífico', semiagresivo: 'Semiagresivo', agresivo: 'Agresivo' } as const;
const LEVEL = { superficie: 'Superficie', medio: 'Zona media', fondo: 'Fondo', todos: 'Todo el acuario' } as const;

interface Props {
  draft: Scenario;
  base: Scenario;
  sources: InitialSources;
  aquarium: AquariumConfig;
  model: ModelParams;
}

export function Builder({ draft, base, sources, aquarium, model }: Props) {
  const [tab, setTab] = useState<Tab>('fish');
  return (
    <section className="panel sb" aria-labelledby="sb-h">
      <div className="panel-head">
        <div>
          <h2 id="sb-h">Construir escenario</h2>
          <p className="sub">Parte del acuario actual. Cada cambio recalcula el resultado al instante.</p>
        </div>
      </div>
      <div className="sb-tabs" role="tablist" aria-label="Variables del escenario">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className="sb-tab" onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="sb-body" role="tabpanel">
        {tab === 'fish' && <FishTab draft={draft} base={base} aquarium={aquarium} model={model} />}
        {tab === 'feed' && <FeedTab draft={draft} model={model} />}
        {tab === 'filter' && <FilterTab draft={draft} aquarium={aquarium} />}
        {tab === 'temp' && <TempTab draft={draft} base={base} source={sources.temperature} />}
        {tab === 'light' && <LightTab draft={draft} />}
        {tab === 'water' && <WaterTab draft={draft} sources={sources} />}
        {tab === 'event' && <EventTab draft={draft} />}
      </div>
    </section>
  );
}

function FishTab({ draft, base, aquarium, model }: { draft: Scenario; base: Scenario; aquarium: AquariumConfig; model: ModelParams }) {
  const [query, setQuery] = useState('');
  const [pick, setPick] = useState<string>('angelfish');
  const [qty, setQty] = useState(1);
  const sp = SPECIES_BY_ID[pick];
  const list = SPECIES.filter((s) => `${s.common} ${s.scientific}`.toLowerCase().includes(query.toLowerCase()));
  const setCount = (id: string, n: number) =>
    setDraft((d) => {
      const pop = d.population.some((p) => p.speciesId === id) ? d.population.map((p) => (p.speciesId === id ? { ...p, count: n } : p)) : [...d.population, { speciesId: id, count: n }];
      return { ...d, population: pop.filter((p) => p.count > 0 || base.population.some((b) => b.speciesId === p.speciesId)) };
    });
  const add = () => {
    const cur = draft.population.find((p) => p.speciesId === pick)?.count ?? 0;
    setCount(pick, cur + qty);
  };
  const geo = tankGeometry(aquarium);
  const preview: PopulationEntry[] = useMemo(() => {
    const cur = draft.population.find((p) => p.speciesId === pick)?.count ?? 0;
    return [...draft.population.filter((p) => p.speciesId !== pick), { speciesId: pick, count: cur + qty }];
  }, [draft.population, pick, qty]);
  const issues = checkCompatibility(preview, { volumeL: aquarium.volumeL, lengthCm: geo.lengthCm, heightCm: geo.heightCm }, { tempC: draft.temperatureC, ph: draft.water.ph })
    .filter((i) => i.species.includes(pick) && i.level !== 'info');

  return (
    <div className="sb-fish">
      <h3 className="sb-h3">Población del escenario</h3>
      <ul className="sb-pop">
        {draft.population.map((p) => {
          const s = SPECIES_BY_ID[p.speciesId];
          const b = base.population.find((x) => x.speciesId === p.speciesId)?.count ?? 0;
          const d = p.count - b;
          return s ? (
            <li key={p.speciesId}>
              <div>
                <b>{s.common}</b>
                <span className="latin faint xsmall">{s.scientific}</span>
              </div>
              {d !== 0 && <span className="sb-delta">{d > 0 ? `+${d}` : `−${-d}`} hipotético{Math.abs(d) > 1 ? 's' : ''}</span>}
              <Stepper value={p.count} onChange={(n) => setCount(p.speciesId, n)} label={s.common} />
            </li>
          ) : null;
        })}
      </ul>

      <h3 className="sb-h3">Agregar especie</h3>
      <input className="input" placeholder="Buscar por nombre común o científico" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar especie" />
      <div className="sb-species" role="listbox" aria-label="Especies">
        {list.map((s) => (
          <button key={s.id} role="option" aria-selected={s.id === pick} className="sb-sp" onClick={() => setPick(s.id)}>
            <span><b>{s.common}</b><i className="faint">{s.scientific}</i></span>
            <span className="num faint">{s.adultCm} cm</span>
          </button>
        ))}
      </div>
      {sp && <SpeciesCard s={sp} model={model} aquarium={aquarium} turnover={aquarium.filter.flowLph / aquarium.volumeL} />}
      {issues.length > 0 && (
        <ul className="sb-issues">
          {issues.map((i) => (
            <li key={i.title} className={`sb-issue sb-issue--${i.level}`}><Icon name={i.level === 'crit' ? 'status-crit' : 'status-warn'} size={15} /><span><b>{i.title}.</b> {i.detail}</span></li>
          ))}
        </ul>
      )}
      <div className="sb-add">
        <Stepper value={qty} onChange={(n) => setQty(clamp(n, 1, 30))} min={1} max={30} label="Cantidad a agregar" />
        <button className="btn btn--primary" onClick={add}><Icon name="plus" size={16} />Agregar {qty} al escenario</button>
      </div>
    </div>
  );
}

function SpeciesCard({ s, model, aquarium, turnover }: { s: Species; model: ModelParams; aquarium: AquariumConfig; turnover: number }) {
  const mass = adultMass(s);
  const food = (mass * s.metab * model.feedRatePct) / 100;
  return (
    <article className="sp-card" aria-label={`Ficha de ${s.common}`}>
      <header>
        <b>{s.common}</b>
        <i>{s.scientific}</i>
      </header>
      <dl className="sp-grid">
        <div><dt>Tamaño adulto</dt><dd>{s.adultCm} cm, ≈ {fmt(mass, mass < 10 ? 1 : 0)} g</dd></div>
        <div><dt>Temperatura</dt><dd>{s.tempC[0]}–{s.tempC[1]} °C</dd></div>
        <div><dt>pH</dt><dd>{s.ph[0]}–{s.ph[1]}</dd></div>
        <div><dt>Grupo mínimo</dt><dd>{s.minGroup > 1 ? `${s.minGroup} ejemplares` : 'puede vivir solo'}</dd></div>
        <div><dt>Comportamiento</dt><dd>{TEMPERAMENT[s.temperament]}, {LEVEL[s.level].toLowerCase()}</dd></div>
        <div><dt>Acuario mínimo</dt><dd>{s.minTankL} L, {s.minLengthCm} cm de largo{s.minHeightCm ? `, ${s.minHeightCm} cm de alto` : ''}</dd></div>
        <div><dt>Alimentación</dt><dd>≈ {fmt(food * 1000, 0)} mg/día por pez</dd></div>
        <div><dt>Filtración</dt><dd>{s.turnover[0]}–{s.turnover[1]} vol/h <span className={turnover < s.turnover[0] ? 'sp-bad' : turnover > s.turnover[1] * 1.25 ? 'sp-warn' : 'sp-ok'}>(tu filtro: {fmt(turnover, 1)})</span></dd></div>
      </dl>
      <p className="xsmall muted">{s.notes}</p>
      {aquarium.volumeL < s.minTankL && <p className="xsmall sp-bad">Tu acuario ({aquarium.volumeL} L) es menor al mínimo recomendado para esta especie.</p>}
      <p className="xsmall faint">Valores orientativos de referencia general; verifica con bibliografía especializada.</p>
    </article>
  );
}

function FeedTab({ draft, model }: { draft: Scenario; model: ModelParams }) {
  const req = populationStats(draft.population, model.feedRatePct).feedRequired;
  const actual = draft.feed.mode === 'auto' ? req * draft.feed.factor : draft.feed.gPerDay;
  return (
    <div className="sb-form">
      <Seg label="Cómo se calcula la ración" value={draft.feed.mode} onChange={(mode) => setDraft((d) => ({ ...d, feed: { ...d.feed, mode, gPerDay: actual } }))} options={[{ value: 'auto', label: 'Proporcional a la población' }, { value: 'fixed', label: 'Cantidad fija' }]} />
      {draft.feed.mode === 'auto' ? (
        <label className="field">
          <span>Ración respecto a lo que necesita la población: ×{fmt(draft.feed.factor, 2)}</span>
          <input className="range" type="range" min={0.3} max={3} step={0.05} value={draft.feed.factor} onChange={(e) => setDraft((d) => ({ ...d, feed: { ...d.feed, factor: +e.target.value } }))} />
          <small>1.0 = ración de mantenimiento ({model.feedRatePct} % de la biomasa al día). Por encima de ×{model.overfeedTolerance} el sobrante no se come.</small>
        </label>
      ) : (
        <label className="field">
          <span>Alimento por día</span>
          <div className="unit-input"><input className="input" type="number" min={0} step={0.05} value={draft.feed.gPerDay} onChange={(e) => setDraft((d) => ({ ...d, feed: { ...d.feed, gPerDay: Math.max(0, +e.target.value) } }))} /><em>g/día</em></div>
          <small>Si agregas peces con cantidad fija, la ración por pez disminuye.</small>
        </label>
      )}
      <dl className="kv">
        <dt>Necesidad estimada de la población</dt><dd>{fmt(req, 2)} g/día</dd>
        <dt>Ración del escenario</dt><dd>{fmt(actual, 2)} g/día</dd>
      </dl>
      <div className="sb-quick">
        <button className="btn btn--sm" onClick={() => setDraft((d) => ({ ...d, feed: { ...d.feed, mode: 'auto', factor: 2 } }))}>Sobrealimentar ×2</button>
        <button className="btn btn--sm" onClick={() => setDraft((d) => ({ ...d, feed: { ...d.feed, mode: 'auto', factor: 0.5 } }))}>Reducir a la mitad</button>
        <button className="btn btn--sm" onClick={() => setDraft((d) => ({ ...d, feed: { ...d.feed, mode: 'fixed', gPerDay: 0 } }))}>Ayuno</button>
      </div>
    </div>
  );
}

function FilterTab({ draft, aquarium }: { draft: Scenario; aquarium: AquariumConfig }) {
  const op = draft.filter.operationPct;
  return (
    <div className="sb-form">
      <label className="field">
        <span>Funcionamiento del filtro: {op} %</span>
        <input className="range" type="range" min={0} max={100} step={5} value={op} onChange={(e) => setDraft((d) => ({ ...d, filter: { ...d.filter, operationPct: +e.target.value } }))} />
        <small>Escala el caudal ({aquarium.filter.flowLph} L/h configurados) y la actividad del material biológico ({aquarium.filter.mediaL} L).</small>
      </label>
      <label className="field">
        <span>Corte temporal (falla eléctrica o mantenimiento)</span>
        <div className="sb-row">
          <Stepper value={draft.filter.outageHours} onChange={(n) => setDraft((d) => ({ ...d, filter: { ...d.filter, outageHours: clamp(n, 0, 96) } }))} max={96} label="Horas de corte" />
          <span className="small muted">horas, a partir del día 1</span>
        </div>
      </label>
      <div className="sb-quick">
        <button className="btn btn--sm" onClick={() => setDraft((d) => ({ ...d, filter: { ...d.filter, operationPct: 0 } }))}>Apagar el filtro</button>
        <button className="btn btn--sm" onClick={() => setDraft((d) => ({ ...d, filter: { ...d.filter, operationPct: 50 } }))}>Reducir al 50 %</button>
        <button className="btn btn--sm" onClick={() => setDraft((d) => ({ ...d, filter: { operationPct: 100, outageHours: 12 } }))}>Corte de 12 h</button>
      </div>
    </div>
  );
}

function TempTab({ draft, base, source }: { draft: Scenario; base: Scenario; source?: string }) {
  const present = draft.population.filter((p) => p.count > 0).map((p) => SPECIES_BY_ID[p.speciesId]).filter(Boolean);
  const lo = Math.max(...present.map((s) => s.tempC[0]), 0);
  const hi = Math.min(...present.map((s) => s.tempC[1]), 40);
  const min = 14, max = 34;
  const x = (v: number) => ((clamp(v, min, max) - min) / (max - min)) * 100;
  return (
    <div className="sb-form">
      <label className="field">
        <span>Temperatura del escenario: {fmt(draft.temperatureC, 1)} °C</span>
        <div className="sb-temp">
          {lo <= hi ? <i className="sb-temp-ok" style={{ left: `${x(lo)}%`, width: `${x(hi) - x(lo)}%` }} /> : null}
          <input className="range" type="range" min={min} max={max} step={0.5} value={draft.temperatureC} onChange={(e) => setDraft({ temperatureC: +e.target.value })} />
        </div>
        <small>{lo <= hi ? `Banda verde: ${lo}–${hi} °C, rango común de las especies del escenario.` : 'Las especies del escenario no comparten un rango de temperatura.'} Valor de partida {fmt(base.temperatureC, 1)} °C ({source}).</small>
      </label>
      <div className="sb-quick">
        <button className="btn btn--sm" onClick={() => setDraft({ temperatureC: 31 })}>Ola de calor (31 °C)</button>
        <button className="btn btn--sm" onClick={() => setDraft({ temperatureC: 20 })}>Falla del calentador (20 °C)</button>
        <button className="btn btn--sm" onClick={() => setDraft({ temperatureC: base.temperatureC })}>Volver a la actual</button>
      </div>
    </div>
  );
}

function LightTab({ draft }: { draft: Scenario }) {
  return (
    <div className="sb-form">
      <label className="field">
        <span>Fotoperiodo: {draft.lightHours} h de luz al día</span>
        <input className="range" type="range" min={0} max={16} step={1} value={draft.lightHours} onChange={(e) => setDraft({ lightHours: +e.target.value })} />
        <small>En el modelo, la luz solo modifica la absorción de nitrógeno por las plantas y el índice cualitativo de riesgo de algas.</small>
      </label>
    </div>
  );
}

function WaterTab({ draft, sources }: { draft: Scenario; sources: InitialSources }) {
  const w = draft.water;
  const set = (k: keyof Scenario['water'], v: number) => setDraft((d) => ({ ...d, water: { ...d.water, [k]: v } }));
  const num = (k: keyof Scenario['water'], label: string, unit: string, step: number, src?: string) => (
    <label className="field">
      <span>{label}</span>
      <div className="unit-input"><input className="input" type="number" step={step} min={0} value={w[k]} onChange={(e) => set(k, Math.max(0, +e.target.value))} /><em>{unit}</em></div>
      {src && <small>Inicial: {src}</small>}
    </label>
  );
  return (
    <div className="sb-form">
      <div className="sb-2">
        {num('changePct', 'Cambio de agua', '%', 5)}
        {num('changeEveryDays', 'Cada', 'días', 1)}
      </div>
      <div className="sb-quick">
        <button className="btn btn--sm" onClick={() => setDraft((d) => ({ ...d, water: { ...d.water, changePct: 0 } }))}>Sin cambios de agua</button>
        <button className="btn btn--sm" onClick={() => setDraft((d) => ({ ...d, water: { ...d.water, changePct: 30, changeEveryDays: 7 } }))}>30 % semanal</button>
      </div>
      <h3 className="sb-h3">Condiciones iniciales</h3>
      <div className="sb-2">
        {num('ph', 'pH', '', 0.1, sources.ph)}
        {num('kh', 'KH', '°dKH', 1, sources.kh)}
        {num('no3', 'Nitrato', 'mg/L', 5, sources.no3)}
        {num('no2', 'Nitrito', 'mg/L', 0.25, sources.no2)}
        {num('ammonia', 'Amonio total', 'mg/L', 0.25, sources.ammonia)}
      </div>
      <p className="xsmall faint"><Prov p="hipotetico" /> Modificar estos valores no cambia las mediciones reales.</p>
    </div>
  );
}

function EventTab({ draft }: { draft: Scenario }) {
  const [sp, setSp] = useState('platy');
  return (
    <div className="sb-form">
      <label className="field">
        <span>Materia orgánica en descomposición al inicio: {fmt(draft.organicLoadG, 1)} g</span>
        <input className="range" type="range" min={0} max={40} step={0.5} value={draft.organicLoadG} onChange={(e) => setDraft({ organicLoadG: +e.target.value })} />
        <small>Restos de alimento, plantas en descomposición o un pez muerto no retirado. Aporta amonio y consume oxígeno.</small>
      </label>
      <div className="sb-row">
        <select className="select" value={sp} onChange={(e) => setSp(e.target.value)} aria-label="Especie del pez muerto">
          {SPECIES.map((s) => <option key={s.id} value={s.id}>{s.common}</option>)}
        </select>
        <button className="btn btn--sm" onClick={() => setDraft((d) => ({ ...d, organicLoadG: +(d.organicLoadG + adultMass(SPECIES_BY_ID[sp])).toFixed(1) }))}>Pez muerto no retirado</button>
      </div>
    </div>
  );
}
