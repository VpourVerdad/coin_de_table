import { BookOpen, CalendarDays, House, ScanBarcode, ShoppingBasket, type LucideIcon } from 'lucide-react';
import { NavLink } from 'react-router-dom';

interface Item {
  to: string;
  label: string;
  Icon: LucideIcon;
  scan?: boolean;
}

/** Barre basse : Accueil, Saison, Scanner (action centrale), Recettes, Courses (SPEC.md). */
const ITEMS: Item[] = [
  { to: '/', label: 'Accueil', Icon: House },
  { to: '/saison', label: 'Saison', Icon: CalendarDays },
  { to: '/scanner', label: 'Scanner', Icon: ScanBarcode, scan: true },
  { to: '/recettes', label: 'Recettes', Icon: BookOpen },
  { to: '/courses', label: 'Courses', Icon: ShoppingBasket },
];

export function BottomNav() {
  return (
    <nav className="nav" aria-label="Navigation principale">
      <ul className="nav__list">
        {ITEMS.map(({ to, label, Icon, scan }) => (
          <li key={to}>
            <NavLink to={to} end={to === '/'} className={scan ? 'nav__link nav__link--scan' : 'nav__link'}>
              {scan ? (
                <span className="nav__scan-disc">
                  <Icon size={28} strokeWidth={2} aria-hidden="true" />
                </span>
              ) : (
                <Icon size={24} strokeWidth={2} aria-hidden="true" />
              )}
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
