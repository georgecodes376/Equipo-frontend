import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Prov, Seg, Stepper, Switch, toast, useNow } from '../../components/ui';
import { PARAMS, type ParamId, type RangeSpec } from '../../domain/parameters';
import { rangeText } from '../../domain/status';
import type { AquariumConfig } from '../../services/api/contracts';
import { HttpSource } from '../../services/api/http-source';
import { resetDemoStorage } from '../../services/demo/demo-source';
import { useApp } from '../../state/app-store';
import { retryNow, saveAquarium, setDemoDisconnect } from '../../state/runtime';
import { DEFAULT_SETTINGS, resetSettings, updateSettings, useRuntime, useSettings } from '../../state/settings';
import { SPECIES, SPECIES_BY_ID } from '../../simulation/species';
import { duration, fmtDateTime } from '../../lib/util';
import './settings.css';

type Section = 'connection' | 'aquarium' | 'sensors' | 'units' | 'ranges' | 'appearance' | 'demo' | 'about';
const SECTIONS: Array<{ id: Section; label: string; hint: string }> = [
  { id: 'connection', label: 'Conexión y dispositivo', hint: 'Fuente de datos, API local, kiosk' },
  { id: 'aquarium', label: 'Acuario', hint: 'Volumen, filtro, población' },
  { id: 'sensors', label: 'Sensores', hint: 'Canales y umbrales de cambio' },
  { id: 'units', label: 'Unidades', hint: 'Temperatura y sólidos' },
  { id: 'ranges', label: 'Rangos de referencia', hint: 'Normal, atención y crítico' },
  { id: 'appearance', label: 'Apariencia', hint: 'Movimiento y densidad' },
  { id: 'demo', label: 'Demostración', hint: 'Probar desconexiones' },
  { id: 'about', label: 'Acerca de', hint: 'Versión y restablecer' },
];

export function SettingsPage() {
  const [sec, setSec] = useState<Section>('connection');
  const src = useApp((s) => s.connection.source);
  const list = SECTIONS.filter((x) => x.id !== 'demo' || src === 'demo');
  return (
    <div className="st">
      <header className="page-head">
        <div>
          <h1>Ajustes del sistema</h1>
          <p>Los cambios se aplican al instante y se guardan en este equipo.</p>
        </div>
      </header>
      <div className="st-layout">
        <nav className="st-nav" aria-label="Secciones de ajustes">
          {list.map((x) => (
            <button key={x.id} aria-current={sec === x.id ? 'true' : undefined} onClick={() => setSec(x.id)}>
              <b>{x.label}</b>
              <span>{x.hint}</span>
            </button>
          ))}
        </nav>
        <div className="st-body">
          {sec === 'connection' && <Connection />}
          {sec === 'aquarium' && <Aquarium />}
          {sec === 'sensors' && <SensorsSettings />}
          {sec === 'units' && <Units />}
          {sec === 'ranges' && <Ranges />}
          {sec === 'appearance' && <Appearance />}
          {sec === 'demo' && <Demo />}
          {sec === 'about' && <About />}
        </div>
      </div>
    </div>
  );
}

function Connection() {
  const s = useSettings();
  const runtime = useRuntime();
  const conn = useApp((x) => x.connection);
  const system = useApp((x) => x.system);
  const now = useNow(10_000);
  const [url, setUrl] = useState(s.apiBaseUrl);
  const [test, setTest] = useState<string | null>(null);
  const probe = async () => {
    setTest('Probando…');
    const h = await new HttpSource(url).health();
    setTest(h.ok ? `Respuesta correcta en ${h.latencyMs} ms${h.version ? `, versión ${h.version}` : ''}.` : `Sin respuesta: ${h.error}`);
  };
  return (
    <section className="panel st-sec">
      <h2>Fuente de datos</h2>
      <Seg label="Fuente de datos" value={s.dataSource} onChange={(v) => { updateSettings({ dataSource: v }); toast(v === 'demo' ? 'Usando datos DEMO del navegador' : 'Conectando con la API local…', 'info'); }}
        options={[{ value: 'demo', label: 'DEMO en el navegador' }, { value: 'api', label: 'API local del backend' }]} />
      <p className="small muted">DEMO genera datos simulados claramente marcados. API local usa el contrato <code>/api/v1</code> que implementa el equipo de backend.</p>
      <div className="st-grid">
        <label className="field"><span>URL base de la API</span><input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="/api/v1 o http://127.0.0.1:8080/api/v1" /></label>
        <label className="field"><span>Ruta del flujo en vivo (SSE)</span><input className="input" value={s.streamPath} onChange={(e) => updateSettings({ streamPath: e.target.value })} /></label>
        <label className="field"><span>Sondeo de respaldo</span><div className="unit-input"><input className="input" type="number" min={2000} step={1000} value={s.pollIntervalMs} onChange={(e) => updateSettings({ pollIntervalMs: Math.max(2000, +e.target.value) })} /><em>ms</em></div><small>Se usa solo si el flujo en vivo no está disponible.</small></label>
      </div>
      <div className="st-actions">
        <button className="btn" onClick={probe}><Icon name="link" size={16} />Probar conexión</button>
        <button className="btn btn--primary" disabled={url === s.apiBaseUrl} onClick={() => { updateSettings({ apiBaseUrl: url }); toast('URL guardada'); }}>Guardar URL</button>
        <button className="btn btn--ghost" onClick={retryNow}><Icon name="refresh" size={16} />Reiniciar conexión</button>
        {test && <span className="small" role="status">{test}</span>}
      </div>
      <dl className="kv st-kv">
        <dt>Estado</dt><dd>{conn.status === 'online' ? 'En línea' : conn.status === 'degraded' ? 'En línea, sin flujo en vivo' : conn.status === 'offline' ? 'Sin conexión' : 'Conectando'}</dd>
        <dt>Fuente activa</dt><dd>{conn.label}</dd>
        <dt>config.json</dt><dd>fuente “{runtime.dataSource}”, API “{runtime.apiBaseUrl}”</dd>
      </dl>

      <h2 className="st-h2">Dispositivo y kiosk</h2>
      <label className="field"><span>Nombre del dispositivo</span><input className="input" value={s.deviceLabel} onChange={(e) => updateSettings({ deviceLabel: e.target.value })} /></label>
      <div className="st-switches">
        <Switch checked={s.kiosk} onChange={(v) => updateSettings({ kiosk: v })}>Modo kiosk: oculta el cursor inactivo y bloquea el menú contextual</Switch>
        <Switch checked={s.bootScreen} onChange={(v) => updateSettings({ bootScreen: v })}>Mostrar la pantalla de arranque al iniciar</Switch>
      </div>
      <p className="small muted">Para el arranque automático en pantalla completa usa el servicio de systemd descrito en <code>docs/LINUX.md</code>. Atajos: teclas 1 a 7 para cambiar de sección.</p>
      {system && (
        <dl className="kv st-kv">
          <dt>Equipo</dt><dd>{system.hostname}</dd>
          <dt>Sistema operativo</dt><dd>{system.os.name}{system.os.kernel && system.os.kernel !== '—' ? `, kernel ${system.os.kernel}` : ''}</dd>
          <dt>Activo desde</dt><dd>{fmtDateTime(system.bootTime)} ({duration(now - system.bootTime)})</dd>
          {system.network?.ip && (<><dt>Dirección IP</dt><dd>{system.network.ip}</dd></>)}
          {system.cpuTempC !== undefined && (<><dt>Temperatura de CPU</dt><dd>{system.cpuTempC} °C</dd></>)}
        </dl>
      )}
    </section>
  );
}

function Aquarium() {
  const aq = useApp((s) => s.aquarium);
  const src = useApp((s) => s.aquariumSource);
  const [draft, setDraft] = useState<AquariumConfig | null>(aq);
  const [add, setAdd] = useState(SPECIES[0].id);
  useEffect(() => setDraft(aq), [aq]);
  if (!draft) return <section className="panel st-sec"><p className="muted">Cargando configuración…</p></section>;
  const set = (patch: Partial<AquariumConfig>) => setDraft({ ...draft, ...patch });
  const n = (label: string, value: number | undefined, unit: string, on: (v: number) => void, step = 1, hint?: string) => (
    <label className="field"><span>{label}</span><div className="unit-input"><input className="input" type="number" min={0} step={step} value={value ?? ''} onChange={(e) => on(+e.target.value)} /><em>{unit}</em></div>{hint && <small>{hint}</small>}</label>
  );
  const save = async () => {
    const where = await saveAquarium(draft);
    toast(where === 'api' ? 'Configuración guardada en el backend' : 'Configuración guardada en este equipo');
  };
  return (
    <section className="panel st-sec">
      <div className="st-head">
        <h2>Acuario</h2>
        <Prov p={src === 'demo' ? 'demo' : 'configurado'} title={src === 'api' ? 'Leída del backend' : 'Guardada en este equipo'} />
      </div>
      <p className="small muted">Estos datos los capturas tú: no son mediciones. Alimentan las estimaciones de carga biológica y el simulador.</p>
      <div className="st-grid">
        <label className="field st-wide"><span>Nombre</span><input className="input" value={draft.name} onChange={(e) => set({ name: e.target.value })} /></label>
        {n('Volumen neto de agua', draft.volumeL, 'L', (v) => set({ volumeL: Math.max(1, v) }), 1, 'Descuenta sustrato y decoración (≈ 80–90 % del bruto).')}
        {n('Largo', draft.lengthCm, 'cm', (v) => set({ lengthCm: v || undefined }))}
        {n('Ancho', draft.widthCm, 'cm', (v) => set({ widthCm: v || undefined }))}
        {n('Alto', draft.heightCm, 'cm', (v) => set({ heightCm: v || undefined }))}
        {n('Caudal del filtro', draft.filter.flowLph, 'L/h', (v) => set({ filter: { ...draft.filter, flowLph: v } }), 10)}
        {n('Material biológico', draft.filter.mediaL, 'L', (v) => set({ filter: { ...draft.filter, mediaL: v } }), 0.1)}
        <label className="field"><span>Tipo de filtro</span><input className="input" value={draft.filter.type ?? ''} onChange={(e) => set({ filter: { ...draft.filter, type: e.target.value } })} /></label>
        <label className="field"><span>Plantas vivas</span>
          <select className="select" value={draft.plants} onChange={(e) => set({ plants: e.target.value as AquariumConfig['plants'] })}>
            <option value="none">Sin plantas</option><option value="few">Pocas</option><option value="many">Abundantes</option>
          </select>
        </label>
        {n('Fotoperiodo', draft.lightHours, 'h/día', (v) => set({ lightHours: Math.min(24, v) }))}
        {n('Alimento diario', draft.feedGPerDay, 'g', (v) => set({ feedGPerDay: v || undefined }), 0.05, 'Déjalo vacío si no lo sabes: se estimará.')}
        {n('Cambio de agua', draft.waterChange.pct, '%', (v) => set({ waterChange: { ...draft.waterChange, pct: v } }), 5)}
        {n('Cada', draft.waterChange.everyDays, 'días', (v) => set({ waterChange: { ...draft.waterChange, everyDays: Math.max(1, v) } }))}
      </div>
      <h2 className="st-h2">Población actual</h2>
      <ul className="st-pop">
        {draft.population.map((p) => {
          const s = SPECIES_BY_ID[p.speciesId];
          return (
            <li key={p.speciesId}>
              <span><b>{s?.common ?? p.speciesId}</b> <i className="faint">{s?.scientific}</i></span>
              <Stepper value={p.count} label={s?.common ?? p.speciesId} onChange={(c) => set({ population: draft.population.map((x) => (x.speciesId === p.speciesId ? { ...x, count: c } : x)).filter((x) => x.count > 0) })} />
            </li>
          );
        })}
      </ul>
      <div className="st-actions">
        <select className="select st-add" value={add} onChange={(e) => setAdd(e.target.value)} aria-label="Especie a agregar">
          {SPECIES.map((s) => <option key={s.id} value={s.id}>{s.common}</option>)}
        </select>
        <button className="btn" onClick={() => set({ population: draft.population.some((p) => p.speciesId === add) ? draft.population.map((p) => (p.speciesId === add ? { ...p, count: p.count + 1 } : p)) : [...draft.population, { speciesId: add, count: 1 }] })}>
          <Icon name="plus" size={16} />Agregar a la población
        </button>
      </div>
      <div className="st-actions st-save">
        <button className="btn btn--primary" onClick={save} disabled={JSON.stringify(draft) === JSON.stringify(aq)}><Icon name="save" size={16} />Guardar acuario</button>
        <button className="btn btn--ghost" onClick={() => setDraft(aq)} disabled={JSON.stringify(draft) === JSON.stringify(aq)}>Descartar cambios</button>
      </div>
    </section>
  );
}

function SensorsSettings() {
  const s = useSettings();
  const sensors = useApp((x) => x.sensors);
  const params: ParamId[] = ['temperature', 'ph', 'tds', 'turbidity', 'dissolved_oxygen'];
  return (
    <section className="panel st-sec">
      <h2>Canales reportados por el backend</h2>
      <table className="table">
        <thead><tr><th>Canal</th><th>Tipo</th><th>Estado</th><th>Muestreo</th><th>Conexión</th></tr></thead>
        <tbody>
          {sensors.map((x) => (
            <tr key={x.id}><td>{x.label} <span className="faint xsmall">{x.id}</span></td><td>{x.kind}</td><td>{x.installed ? x.state : 'no instalado'}</td><td>{x.sampleIntervalS ? `${x.sampleIntervalS} s` : '—'}</td><td>{[x.bus, x.address].filter(Boolean).join(', ') || '—'}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="small muted">La lista la define el backend; el frontend no agrega sensores que no existan. Un canal se considera retrasado tras 3 intervalos sin lectura y desconectado tras 12.</p>
      <h2 className="st-h2">Umbral de cambio brusco (en 30 min)</h2>
      <div className="st-grid">
        {params.map((p) => (
          <label key={p} className="field"><span>{PARAMS[p].label}</span><div className="unit-input"><input className="input" type="number" min={0} step={PARAMS[p].decimals ? 0.1 : 1} value={s.sudden[p] ?? ''} onChange={(e) => updateSettings({ sudden: { ...s.sudden, [p]: +e.target.value } })} /><em>{PARAMS[p].unit || 'u'}</em></div></label>
        ))}
      </div>
    </section>
  );
}

function Units() {
  const s = useSettings();
  return (
    <section className="panel st-sec">
      <h2>Unidades de presentación</h2>
      <p className="small muted">El backend siempre envía unidades base (°C, ppm). Aquí solo cambia cómo se muestran.</p>
      <div className="st-row"><span>Temperatura</span><Seg label="Temperatura" value={s.units.temperature} onChange={(v) => updateSettings({ units: { ...s.units, temperature: v } })} options={[{ value: 'C', label: '°C' }, { value: 'F', label: '°F' }]} /></div>
      <div className="st-row"><span>Sólidos disueltos</span><Seg label="Sólidos" value={s.units.tds} onChange={(v) => updateSettings({ units: { ...s.units, tds: v } })} options={[{ value: 'ppm', label: 'TDS (ppm)' }, { value: 'uScm', label: 'Conductividad (µS/cm)' }]} /></div>
      <label className="field st-narrow"><span>Factor TDS / conductividad</span><input className="input" type="number" min={0.4} max={0.9} step={0.01} value={s.units.ecFactor} onChange={(e) => updateSettings({ units: { ...s.units, ecFactor: +e.target.value } })} /><small>Debe coincidir con el que use el sensor (habitualmente 0.5–0.7).</small></label>
    </section>
  );
}

function Ranges() {
  const s = useSettings();
  const ids: ParamId[] = ['temperature', 'ph', 'tds', 'turbidity', 'dissolved_oxygen', 'nitrate', 'nitrite', 'ammonia', 'nh3_free', 'gh', 'kh', 'chlorine'];
  const setR = (id: ParamId, k: keyof RangeSpec, v: string) => {
    const r = { ...s.ranges[id] };
    if (v === '') delete r[k];
    else r[k] = +v;
    updateSettings({ ranges: { ...s.ranges, [id]: r } });
  };
  return (
    <section className="panel st-sec">
      <div className="st-head">
        <h2>Rangos de referencia</h2>
        <button className="btn btn--sm" onClick={() => updateSettings({ ranges: DEFAULT_SETTINGS.ranges })}><Icon name="reset" size={14} />Valores por defecto</button>
      </div>
      <p className="small muted">Normal: entre mínimo y máximo normal. Fuera de normal pero dentro de atención: amarillo. Fuera de atención: crítico. Deja vacío para no limitar ese lado.</p>
      <div className="table-wrap st-ranges">
        <table className="table">
          <thead><tr><th>Parámetro</th><th>Crítico bajo &lt;</th><th>Normal desde</th><th>Normal hasta</th><th>Crítico alto &gt;</th><th>Resumen</th></tr></thead>
          <tbody>
            {ids.map((id) => {
              const r = s.ranges[id];
              const cell = (k: keyof RangeSpec) => <td><input className="input st-num" type="number" step={PARAMS[id].decimals ? Math.pow(10, -Math.min(2, PARAMS[id].decimals)) : 1} value={r[k] ?? ''} onChange={(e) => setR(id, k, e.target.value)} aria-label={`${PARAMS[id].label}: ${k}`} /></td>;
              return (
                <tr key={id}><td>{PARAMS[id].label} <span className="faint xsmall">{PARAMS[id].unit}</span></td>{cell('warnMin')}{cell('okMin')}{cell('okMax')}{cell('warnMax')}<td className="faint">{rangeText(r, PARAMS[id].unit, 3)}</td></tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <label className="field st-narrow"><span>Intervalo recomendado entre pruebas de tiras</span><div className="unit-input"><input className="input" type="number" min={1} value={s.stripIntervalDays} onChange={(e) => updateSettings({ stripIntervalDays: Math.max(1, +e.target.value) })} /><em>días</em></div></label>
    </section>
  );
}

function Appearance() {
  const s = useSettings();
  const a = s.appearance;
  return (
    <section className="panel st-sec">
      <h2>Apariencia</h2>
      <div className="st-row"><span>Animaciones</span><Seg label="Animaciones" value={a.motion} onChange={(v) => updateSettings({ appearance: { ...a, motion: v } })} options={[{ value: 'system', label: 'Según el sistema' }, { value: 'reduced', label: 'Reducidas' }, { value: 'full', label: 'Completas' }]} /></div>
      <div className="st-row"><span>Densidad</span><Seg label="Densidad" value={a.density} onChange={(v) => updateSettings({ appearance: { ...a, density: v } })} options={[{ value: 'comfortable', label: 'Cómoda' }, { value: 'compact', label: 'Compacta' }]} /></div>
      <div className="st-switches">
        <Switch checked={a.tankAnimation} onChange={(v) => updateSettings({ appearance: { ...a, tankAnimation: v } })}>Animar la vista del acuario (desactívalo en equipos con poca GPU)</Switch>
        <Switch checked={a.hideCursorInKiosk} onChange={(v) => updateSettings({ appearance: { ...a, hideCursorInKiosk: v } })}>Ocultar el cursor tras 4 s de inactividad en modo kiosk</Switch>
      </div>
    </section>
  );
}

function Demo() {
  const sensors = useApp((s) => s.sensors);
  const off = useApp((s) => s.demoDisconnected);
  return (
    <section className="panel st-sec">
      <h2>Demostración</h2>
      <p className="small muted">Herramientas para presentar el proyecto sin hardware. No existen en modo API.</p>
      <div className="st-switches">
        {sensors.filter((x) => x.installed).map((x) => (
          <Switch key={x.id} checked={off.includes(x.id)} onChange={(v) => setDemoDisconnect(x.id, v)}>Desconectar «{x.label}»</Switch>
        ))}
      </div>
      <div className="st-actions">
        <button className="btn btn--danger" onClick={() => { resetDemoStorage(); retryNow(); toast('Datos DEMO restablecidos', 'info'); }}><Icon name="trash" size={16} />Borrar pruebas y cambios hechos en DEMO</button>
      </div>
    </section>
  );
}

function About() {
  const system = useApp((s) => s.system);
  return (
    <section className="panel st-sec">
      <h2>AQUA OS</h2>
      <dl className="kv st-kv">
        <dt>Interfaz</dt><dd>0.9.0</dd>
        <dt>API</dt><dd>{system?.apiVersion ?? 'v1'}</dd>
        <dt>Contrato</dt><dd>docs/API_CONTRACT.md</dd>
        <dt>Modelo de simulación</dt><dd>reglas v1 (docs/SIMULATION_MODEL.md)</dd>
      </dl>
      <p className="small muted">Proyecto universitario: monitoreo, análisis y simulación de un ecosistema acuático sobre Linux.</p>
      <div className="st-actions">
        <button className="btn btn--danger" onClick={() => { resetSettings(); toast('Ajustes restablecidos a config.json', 'info'); }}><Icon name="reset" size={16} />Restablecer ajustes</button>
        <span className="small muted">Vuelve a los valores de config.json. No borra datos del backend.</span>
      </div>
    </section>
  );
}
