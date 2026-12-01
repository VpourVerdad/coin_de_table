import { Link } from 'react-router-dom';
import { Leaf } from 'lucide-react';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';
import { formatLongDate } from '../../domain/dates';
import { useSettings } from '../../hooks/useSettings';

const SHORTCUTS = [
  { to: '/scanner', label: 'Scanner un produit' },
  { to: '/stock', label: 'Garde-manger' },
  { to: '/planning', label: 'Planning' },
  { to: '/nutrition', label: 'Nutrition' },
  { to: '/parametres', label: 'Paramètres' },
];

export function HomePage() {
  const settings = useSettings();
  const date = formatLongDate(new Date());
  const preference = settings?.dietPreference === 'vegan' ? 'Vegan' : 'Végétarien';

  return (
    <>
      <PageHeader title="On mange quoi ?" subtitle={date} pose="accueil" />
      {settings ? (
        <span className="chip">
          <Leaf size={16} aria-hidden="true" />
          Préférence : {preference}
        </span>
      ) : null}
      <StateView
        kind="empty"
        pose={null}
        title="Ton panier de saison arrive"
        message="Le calendrier de saison, le repas prévu et les produits à racheter s'afficheront ici dès les prochains lots."
      />
      <ul className="shortcuts">
        {SHORTCUTS.map((s) => (
          <li key={s.to}>
            <Link className="btn" to={s.to}>
              {s.label}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
