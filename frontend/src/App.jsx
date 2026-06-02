import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { NavigationGuardProvider } from './context/NavigationGuard';
import NavPill from './components/NavPill';
import About from './pages/About';
import Dashboard from './pages/Dashboard';
import DatasetGuide from './pages/DatasetGuide';
import DemoSetup from './pages/DemoSetup';
import DiffView from './pages/DiffView';
import Landing from './pages/Landing';
import ModeSelector from './pages/ModeSelector';
import PipelineRun from './pages/PipelineRun';

/**
 * La Landing tiene NavPill integrado en el hero (sobre el video).
 * Las páginas interiores reciben el NavPill como layout compartido.
 */
function InnerLayout({ children }) {
  return (
    <>
      <NavPill />
      {children}
    </>
  );
}

function Routes_() {
  const { pathname } = useLocation();
  const isLanding = pathname === '/';

  return (
    <>
      {!isLanding && <NavPill />}
      <Routes>
        <Route path="/"                  element={<Landing />} />
        <Route path="/modo"              element={<ModeSelector />} />
        <Route path="/demo"              element={<DemoSetup />} />
        <Route path="/guia"              element={<DatasetGuide />} />
        <Route path="/pipeline/:nombre"  element={<PipelineRun />} />
        <Route path="/diff/:nombre"      element={<DiffView />} />
        <Route path="/dashboard"         element={<Dashboard />} />
        <Route path="/acerca"            element={<About />} />
        <Route path="*"                  element={<Landing />} />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <>
      {/* Fondo fijo — persiste en todo el scroll y todas las rutas */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed', inset: 0, zIndex: -1,
          backgroundImage: 'url(/frames/Fondo.png)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          filter: 'grayscale(0.60) brightness(0.32) contrast(1.12)',
          pointerEvents: 'none',
        }}
      />
      <BrowserRouter>
        <NavigationGuardProvider>
          <Routes_ />
        </NavigationGuardProvider>
      </BrowserRouter>
    </>
  );
}
