import { useNavigate, useLocation } from 'react-router-dom';
import { useNavigationGuardCheck } from '../context/NavigationGuard';

const NAV_ITEMS = [
  { label: 'Inicio',      to: '/' },
  { label: 'Pipeline',    to: '/modo' },
  { label: 'Resultados',  to: '/dashboard' },
  { label: 'Mi Dataset',  to: '/guia' },
  { label: 'Acerca de',   to: '/acerca' },
];

export default function NavPill() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const verificarGuard = useNavigationGuardCheck();

  function handleNav(to) {
    if (pathname === to) return;          // ya estamos aquí
    if (verificarGuard()) return;         // bloqueado — guard mostró el dialog
    navigate(to);
  }

  return (
    <nav className="nav anim-fadeup-1">
      <div className="nav-pill">
        <button
          className="nav-logo"
          title="Integridad-Tecnica-LLMs"
          onClick={() => handleNav('/')}
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="5.5" />
            <path d="M8 2.5 L8 13.5 M2.5 8 L13.5 8" strokeLinecap="round" />
          </svg>
        </button>
        {NAV_ITEMS.map(({ label, to }) => (
          <button
            key={to}
            className={`nav-item${pathname === to ? ' active' : ''}`}
            onClick={() => handleNav(to)}
            style={{ background: 'none', border: 'none', cursor: 'pointer' }}
          >
            {label}
          </button>
        ))}
      </div>
    </nav>
  );
}
