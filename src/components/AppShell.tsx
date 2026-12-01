import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useSettings } from '../hooks/useSettings';
import { BottomNav } from './BottomNav';
import { OfflineBanner } from './OfflineBanner';

/** Applique le réglage « mouvement » sur <html> (en plus de prefers-reduced-motion). */
function useMotionAttribute() {
  const settings = useSettings();
  const motion = settings?.motion ?? 'system';
  useEffect(() => {
    document.documentElement.dataset.motion = motion;
  }, [motion]);
}

export function AppShell() {
  useMotionAttribute();
  const main = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  // Après un changement d'écran, le focus revient au contenu (lecteurs d'écran, retour Android).
  // Pas au tout premier affichage : le lien d'évitement doit rester le premier arrêt de la touche Tab.
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="app">
      <a className="skip-link" href="#contenu">
        Aller au contenu
      </a>
      <OfflineBanner />
      <main id="contenu" className="app__main" ref={main} tabIndex={-1}>
        <Outlet />
      </main>
      <BottomNav />
    </div>
  );
}
