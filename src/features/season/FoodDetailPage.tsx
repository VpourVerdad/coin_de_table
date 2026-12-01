import { Heart, ShoppingBasket, Package } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FoodImage } from '../../components/FoodImage';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';
import { toggleFavorite } from '../../data/repositories/catalogue';
import { addShoppingItem } from '../../data/repositories/shopping';
import { addLot } from '../../data/repositories/stock';
import { useDb } from '../../db-context';
import { localMonth } from '../../domain/dates';
import { MONTH_NAMES, statusIn, STATUS_LABELS } from '../../domain/season';
import { UNITS } from '../../domain/units';
import { useFavoriteIds, useFoodIndex, useFoods } from '../../hooks/useFoods';

export function FoodDetailPage() {
  const { foodId = '' } = useParams();
  const db = useDb();
  const foods = useFoods();
  const index = useFoodIndex();
  const favoriteIds = useFavoriteIds();
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('g');
  const [message, setMessage] = useState<string | null>(null);

  if (foods === undefined) return <StateView kind="loading" title="Chargement…" />;
  const food = index.get(foodId);
  if (!food) {
    return (
      <StateView
        kind="error"
        title="Aliment introuvable"
        message="Cet aliment n’est pas dans le catalogue."
        action={<Link className="btn" to="/saison">Retour à la saison</Link>}
      />
    );
  }

  const month = localMonth(new Date());
  const current = statusIn(food, month);
  const qty = quantity.trim() === '' ? undefined : Number(quantity.replace(',', '.'));
  const invalid = qty !== undefined && (!Number.isFinite(qty) || qty < 0);
  const fav = favoriteIds.has(food.id);

  async function toShopping() {
    if (invalid) return;
    await addShoppingItem(db, {
      foodId: food!.id,
      ...(qty !== undefined ? { quantity: qty } : {}),
      unit: qty !== undefined ? unit : '',
      aisleId: food!.aisleId,
      origin: 'saison',
    });
    setMessage(`${food!.name} ajouté aux courses.`);
  }

  async function toStock() {
    if (invalid) return;
    await addLot(db, {
      foodId: food!.id,
      location: food!.aisleId === 'frais' || food!.aisleId === 'fruits-legumes' ? 'frigo' : 'placard',
      quantity: qty ?? null,
      unit: qty !== undefined ? unit : '',
    });
    setMessage(`${food!.name} ajouté au garde-manger.`);
  }

  return (
    <>
      <PageHeader title={food.name} subtitle={`${STATUS_LABELS[current]} en ${MONTH_NAMES[month - 1]}`} />
      <div className="food-hero">
        <FoodImage imageKey={food.imageKey} category={food.category} size={160} />
        <button
          type="button"
          className="btn"
          aria-pressed={fav}
          onClick={() => void toggleFavorite(db, food.id)}
        >
          <Heart size={18} fill={fav ? 'currentColor' : 'none'} aria-hidden="true" />
          {fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
        </button>
      </div>

      <section className="card" aria-labelledby="calendrier">
        <h2 id="calendrier">Calendrier</h2>
        <ol className="months">
          {MONTH_NAMES.map((name, i) => {
            const status = statusIn(food, i + 1);
            return (
              <li key={name} className={`months__item badge--${status}`} aria-current={i + 1 === month ? 'date' : undefined}>
                <span>{name.slice(0, 3)}.</span>
                <span className="visually-hidden">
                  {name} : {STATUS_LABELS[status]}
                </span>
              </li>
            );
          })}
        </ol>
        {food.seasonNote ? <p className="muted small">{food.seasonNote}</p> : null}
        {food.seasonSource ? <p className="muted small">Source : {food.seasonSource}</p> : null}
      </section>

      <section className="card" aria-labelledby="ajout">
        <h2 id="ajout">Ajouter</h2>
        <div className="qty-row">
          <label className="field">
            <span>Quantité (facultative)</span>
            <input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="ex. 500" />
          </label>
          <label className="field">
            <span>Unité</span>
            <select value={unit} onChange={(e) => setUnit(e.target.value)} disabled={qty === undefined}>
              {UNITS.map((u) => (
                <option key={u.id} value={u.id}>{u.label}</option>
              ))}
            </select>
          </label>
        </div>
        {invalid ? <p className="notice notice--error" role="alert">La quantité doit être un nombre positif.</p> : null}
        <div className="btn-row">
          <button type="button" className="btn btn--primary" onClick={() => void toShopping()} disabled={invalid}>
            <ShoppingBasket size={18} aria-hidden="true" /> Aux courses
          </button>
          <button type="button" className="btn" onClick={() => void toStock()} disabled={invalid}>
            <Package size={18} aria-hidden="true" /> Au garde-manger
          </button>
        </div>
        {message ? <p className="notice notice--ok" role="status">{message}</p> : null}
      </section>
      <Link className="btn" to="/saison">Retour à la saison</Link>
    </>
  );
}
