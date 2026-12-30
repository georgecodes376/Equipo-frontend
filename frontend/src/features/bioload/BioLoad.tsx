import { Icon } from '../../components/Icon';
import { TrafficLight, LOAD_WORD, LOAD_MEANING } from '../../components/TrafficLight';
import { Disclaimer, Prov, StatusMark, useNow } from '../../components/ui';
import type { Factor } from '../../domain/bioload';
import { useApp, useModel } from '../../state/app-store';
import { navigate } from '../../state/hooks';
import { SPECIES_BY_ID } from '../../simulation/species';
import { populationStats } from '../../simulation/engine';
import { ago, clamp, fmt } from '../../lib/util';
import './bioload.css';

const CONF_TEXT = {
  alta: 'Datos de laboratorio recientes y sensores en línea.',
  media: 'Algunos datos están desactualizados o se estimaron con el modelo.',
  baja: 'Faltan datos clave (nitrógeno, pH) o la última prueba de tiras es antigua.',
  'hipotética': '',
} as const;

export function BioLoad() {
  const load = useApp((s) => s.load);
  const aquarium = useApp((s) => s.aquarium);
  const estimates = useApp((s) => s.estimates);
  const strips = useApp((s) => s.strips);
  const model = useModel();
  const now = useNow(30_000);
  const level = load?.level ?? 'unknown';
  const stats = aquarium ? populationStats(aquarium.population, model.feedRatePct) : null;
  const known = load?.factors.filter((f) => f.level !== 'unknown') ?? [];
  const unknown = load?.factors.filter((f) => f.level === 'unknown') ?? [];

  return (
    <div className="bl">
      <header className="page-head">
        <div>
          <h1>Carga biológica</h1>
          <p>Clasificación por reglas a partir de mediciones, estimaciones y la configuración del acuario.</p>
        </div>
        <button className="btn" onClick={() => navigate('simulator')}><Icon name="simulator" size={16} />Simular cambios en la carga</button>
      </header>

      <section className={`bl-hero bl-hero--${level}`} aria-labelledby="bl-verdict">
        <TrafficLight level={level} />
        <div className="bl-verdict">
          <span className="bl-k">Clasificación actual</span>
          <h2 id="bl-verdict">{LOAD_WORD[level]}<span>{LOAD_MEANING[level]}</span></h2>
          {load && (
            <ul className="bl-reasons">
              {load.reasons.slice(0, 4).map((r) => <li key={r}>{r}</li>)}
            </ul>
          )}
          <div className="bl-meta">
            <div>
              <span className="bl-k">Índice heurístico</span>
              <b className="bl-index">{load ? Math.min(load.index, 160) : '—'}<small>/100</small></b>
            </div>
            <div>
              <span className="bl-k">Confianza</span>
              <b>{load?.confidence ?? '—'}</b>
              <small className="muted">{load ? CONF_TEXT[load.confidence] : ''}{strips[0] ? ` Última tira ${ago(strips[0].takenAt, now)}.` : ''}</small>
            </div>
          </div>
          <Disclaimer>
            Esta clasificación no es un diagnóstico biológico ni una medición directa. Combina reglas configurables sobre los
            datos disponibles; todavía no existe un algoritmo validado experimentalmente para este acuario.
          </Disclaimer>
        </div>
      </section>

      <div className="grid-main-side">
        <section className="panel" aria-labelledby="bl-factors">
          <div className="panel-head">
            <div>
              <h2 id="bl-factors">Parámetros que influyen</h2>
              <p className="sub">La barra indica la presión de cada factor: la marca vertical es el límite entre atención y crítico.</p>
            </div>
          </div>
          <ul className="bl-factors">
            {known.sort((a, b) => b.pressure * b.weight - a.pressure * a.weight).map((f) => <FactorRow key={f.id} f={f} />)}
          </ul>
          {unknown.length > 0 && (
            <div className="bl-missing">
              <h3>Sin datos para evaluar</h3>
              <ul>{load?.missing.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          )}
        </section>

        <aside className="stack">
          <section className="panel">
            <div className="panel-head"><h2>Datos del acuario usados</h2><Prov p="configurado" /></div>
            {aquarium && stats && estimates ? (
              <dl className="kv">
                <dt>Volumen neto</dt><dd>{aquarium.volumeL} L</dd>
                <dt>Peces</dt><dd>{stats.count} ({fmt(stats.biomass, 0)} g estimados como adultos)</dd>
                <dt>Alimento diario</dt><dd>{fmt(estimates.feed, 2)} g</dd>
                <dt>Amonio producido</dt><dd>≈ {fmt(estimates.tanProd * 1000, 0)} mg N/día</dd>
                <dt>Capacidad del filtro</dt><dd>≈ {fmt(estimates.capacity * 1000, 0)} mg N/día</dd>
                <dt>Recambio del filtro</dt><dd>{fmt(estimates.turnover, 1)} veces/h</dd>
              </dl>
            ) : <p className="muted small">Configura el acuario en Ajustes para estimar la capacidad del filtro.</p>}
            {aquarium && (
              <ul className="bl-pop">
                {aquarium.population.map((p) => {
                  const sp = SPECIES_BY_ID[p.speciesId];
                  return sp ? <li key={p.speciesId}><b className="num">{p.count}</b> {sp.common} <span className="latin faint">{sp.scientific}</span></li> : null;
                })}
              </ul>
            )}
            <a className="small" href="#config">Editar población y filtro</a>
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Cómo se clasifica</h2></div>
            <ol className="bl-method">
              <li>Cada factor se compara con su rango normal y crítico (editables en Ajustes).</li>
              <li>El estado general es el peor de los factores con datos: basta uno crítico para marcar rojo.</li>
              <li>El índice combina el factor más alto (60 %) con el promedio ponderado (40 %). Sirve para comparar, no es una medida.</li>
              <li>La confianza baja cuando los datos de laboratorio envejecen o se sustituyen por estimaciones.</li>
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}

function FactorRow({ f }: { f: Factor }) {
  const w = clamp(f.pressure / 1.6, 0, 1) * 100;
  const limit = (1 / 1.6) * 100;
  return (
    <li className={`bf bf--${f.level}`}>
      <div className="bf-head">
        <StatusMark level={f.level} label="" size={16} />
        <span className="bf-name">{f.label}</span>
        <b className="bf-val">{f.display}</b>
        {f.value && <Prov p={f.value.prov} title={f.value.from} />}
      </div>
      <div className="bf-bar" aria-hidden="true">
        <i style={{ width: `${w}%` }} />
        <span style={{ left: `${limit}%` }} />
      </div>
      <p className="bf-note">{f.reason}. <span className="faint">{f.value?.from ? `Fuente: ${f.value.from}. ` : ''}{f.thresholds}.</span></p>
    </li>
  );
}
