import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { Leaf } from 'lucide-react';
import { FoodImage } from '../../components/FoodImage';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';
import { useDb } from '../../db-context';
import { formatLongDate, localMonth } from '../../domain/dates';
import { MONTH_NAMES, seasonalBasket } from '../../domain/season';
import { groupLots, needsRebuy } from '../../domain/stock';
import { useFoods } from '../../hooks/useFoods';
import { useSettings } from '../../hooks/useSettings';

const SHORTCUTS = [
  { to: '/scanner', label: 'Scanner un produit' },
  { to: '/stock', label: 'Garde-manger' },
  { to: '/planning', label: 'Planning' },
  { to: '/nutrition', label: 'Nutrition' },
  { to: '/parametres', label: 'Paramètres' },
];

export function HomePage() {
  const db = useDb();
  const settings = useSettings();
  const foods = useFoods();
  const month = localMonth(new Date());
  const basket = seasonalBasket(foods ?? [], month, 6);
  const toRebuy = useLiveQuery(async () => groupLots(await db.stockLots.toArray()).filter(needsRebuy).length, [db]);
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
      {basket.length > 0 ? (
        <section className="card" aria-labelledby="panier">
          <h2 id="panier">Panier de {MONTH_NAMES[month - 1]}</h2>
          <ul className="food-grid">
            {basket.map((f) => (
              <li key={f.id}>
                <Link to={`/saison/${f.id}`} className="food-card__link">
                  <FoodImage imageKey={f.imageKey} category={f.category} size={64} />
                  <span className="food-card__name">{f.name}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link className="btn" to="/saison">Tout voir en saison</Link>
        </section>
      ) : (
        <StateView
          kind="empty"
          pose={null}
          title="Ton panier de saison"
          message={foods === undefined ? 'Chargement du catalogue…' : 'Aucun fruit ni légume de saison trouvé pour ce mois.'}
        />
      )}
      {toRebuy ? (
        <Link className="notice" to="/stock">
          {toRebuy} produit{toRebuy > 1 ? 's' : ''} à racheter
        </Link>
      ) : null}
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
