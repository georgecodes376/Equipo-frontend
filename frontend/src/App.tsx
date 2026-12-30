import { useEffect, useState } from 'react';
import { Shell } from './features/shell/Shell';
import { BootScreen } from './features/boot/BootScreen';
import { Overview } from './features/overview/Overview';
import { WaterAnalysis } from './features/water/WaterAnalysis';
import { BioLoad } from './features/bioload/BioLoad';
import { Sensors } from './features/sensors/Sensors';
import { AlertCenter } from './features/alerts/AlertCenter';
import { Simulator } from './features/simulator/Simulator';
import { SettingsPage } from './features/settings/SettingsPage';
import { Toasts } from './components/ui';
import { useRoute } from './state/hooks';
import { useSettings } from './state/settings';

function useMotionOk(pref: 'system' | 'reduced' | 'full') {
  const [sysReduced, setSys] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setSys(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return pref === 'full' ? true : pref === 'reduced' ? false : !sysReduced;
}

export function App() {
  const s = useSettings();
  const [route] = useRoute();
  const [boot, setBoot] = useState(s.bootScreen);
  const motionOk = useMotionOk(s.appearance.motion);

  useEffect(() => {
    document.title = `AQUA OS — ${{ overview: 'Vista general', water: 'Análisis del agua', bioload: 'Carga biológica', sensors: 'Sensores', alerts: 'Alertas', simulator: 'Simulador', config: 'Ajustes' }[route]}`;
    document.getElementById('contenido')?.scrollTo?.(0, 0);
    window.scrollTo(0, 0);
  }, [route]);

  return (
    <>
      {boot && <BootScreen onDone={() => setBoot(false)} />}
      <Shell route={route}>
        <div className="page-enter" key={route}>
          {route === 'overview' && <Overview motionOk={motionOk && !boot} />}
          {route === 'water' && <WaterAnalysis />}
          {route === 'bioload' && <BioLoad />}
          {route === 'sensors' && <Sensors />}
          {route === 'alerts' && <AlertCenter />}
          {route === 'simulator' && <Simulator motionOk={motionOk} />}
          {route === 'config' && <SettingsPage />}
        </div>
      </Shell>
      <Toasts />
    </>
  );
}
