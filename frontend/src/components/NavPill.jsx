import { useNavigate, useLocation } from 'react-router-dom';
import { useNavigationGuardCheck } from '../context/NavigationGuard';

const NAV_ITEMS = [
  { label: 'Inicio',      to: '/' },
  { label: 'Análisis',    to: '/modo' },
  { label: 'Resultados',  to: '/dashboard' },
  { label: 'Mis datos',   to: '/guia' },
  { label: 'Proyecto',    to: '/acerca' },
];

export default function NavPill() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const verificarGuard = useNavigationGuardCheck();

  function handleNav(to) {
    if (pathname === to) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    if (verificarGuard()) return;         // bloqueado — guard mostró el dialog
    window.scrollTo({ top: 0, behavior: 'instant' });
    navigate(to);
  }

  return (
    <nav className="nav anim-fadeup-1" aria-label="Principal">
      <div className="nav-pill">
        {NAV_ITEMS.map(({ label, to }) => (
          <button
            key={to}
            aria-current={pathname === to ? 'page' : undefined}
            className={`nav-item${pathname === to ? ' active' : ''}`}
            onClick={() => handleNav(to)}
          >
            {to === '/' && <img src="/llm-integrity.svg" alt="" width="30" height="32" />}
            <span>{label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
