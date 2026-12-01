import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Minus, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';
import { addMeal, addPlanLinesToShopping, markEaten, mealsBetween, removeMeal, setMealServings, unmarkEaten } from '../../data/repositories/planning';
import { useDb } from '../../db-context';
import { toLocalDate } from '../../domain/dates';
import { logDraftsFor } from '../../domain/nutrition';
import { addDays, formatDay, shoppingPreview, SLOTS, weekDates, weekStart, type ShoppingLine } from '../../domain/planning';
import { scaleIngredients } from '../../domain/recipes';
import type { MealPlan, Recipe } from '../../domain/schemas';
import { formatQuantity } from '../../domain/units';
import { useFoodIndex } from '../../hooks/useFoods';
import { useItemName } from '../../hooks/useItemName';
import { useNutrientsOf } from '../../hooks/useNutrientsOf';

const shortDay = (d: string) => formatDay(d);

export function PlanningPage() {
  const db = useDb();
  const today = toLocalDate(new Date());
  const [start, setStart] = useState(() => weekStart(today));
  const days = useMemo(() => weekDates(start), [start]);
  const end = days[6] as string;
  const recipes = useLiveQuery(() => db.recipes.orderBy('title').toArray(), [db]);
  const meals = useLiveQuery(() => mealsBetween(db, start, end), [db, start, end]);
  const [message, setMessage] = useState<string | null>(null);
  const [formDefaults, setFormDefaults] = useState<{ date: string; slot: MealPlan['slot'] } | null>(null);
  const [shopping, setShopping] = useState(false);

  const recipeById = useMemo(() => new Map((recipes ?? []).map((r) => [r.id, r])), [recipes]);

  if (!recipes || !meals) return (<><PageHeader title="Planning" /><StateView kind="loading" title="Chargement du planning…" pose={null} /></>);

  const label = `${shortDay(start)} au ${shortDay(end)}`;
  return (
    <>
      <PageHeader title="Planning" subtitle="Planifier ne consomme rien dans ton garde-manger" pose="cuisine" />
      <nav className="week-nav" aria-label="Semaine affichée">
        <button type="button" className="btn btn--icon" aria-label="Semaine précédente" onClick={() => setStart(addDays(start, -7))}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <span className="week-nav__label" aria-live="polite">{label}</span>
        <button type="button" className="btn btn--icon" aria-label="Semaine suivante" onClick={() => setStart(addDays(start, 7))}>
          <ChevronRight aria-hidden="true" />
        </button>
        {start !== weekStart(today) ? (
          <button type="button" className="btn" onClick={() => setStart(weekStart(today))}>
            Cette semaine
          </button>
        ) : null}
      </nav>
      {message ? <p className="notice notice--ok" role="status">{message}</p> : null}

      <div className="btn-row">
        <button type="button" className="btn btn--primary" onClick={() => setFormDefaults({ date: days.includes(today) ? today : start, slot: 'dejeuner' })}>
          <Plus size={18} aria-hidden="true" /> Ajouter un repas
        </button>
        <button type="button" className="btn" aria-expanded={shopping} onClick={() => setShopping((v) => !v)}>
          Générer la liste de courses
        </button>
      </div>

      {formDefaults ? (
        <AddMealForm
          key={`${formDefaults.date}-${formDefaults.slot}`}
          days={days}
          defaults={formDefaults}
          recipes={recipes}
          onDone={(text) => {
            setMessage(text);
            setFormDefaults(null);
          }}
          onCancel={() => setFormDefaults(null)}
        />
      ) : null}
      {shopping ? (
        <ShoppingGenerator
          defaultFrom={start}
          defaultTo={end}
          recipeById={recipeById}
          onDone={(text) => {
            setMessage(text);
            setShopping(false);
          }}
          onCancel={() => setShopping(false)}
        />
      ) : null}

      <ul className="stack">
        {days.map((d) => {
          const dayMeals = meals.filter((m) => m.localDate === d);
          return (
            <li key={d}>
              <section className={`card day${d === today ? ' day--today' : ''}`} aria-labelledby={`jour-${d}`}>
                <h2 id={`jour-${d}`}>
                  {shortDay(d)}
                  {d === today ? <span className="badge"> aujourd’hui</span> : null}
                </h2>
                {dayMeals.length === 0 ? <p className="muted">Rien de prévu.</p> : null}
                {SLOTS.map((s) => {
                  const inSlot = dayMeals.filter((m) => m.slot === s.id);
                  if (inSlot.length === 0) return null;
                  return (
                    <div key={s.id} className="slot">
                      <h3>{s.label}</h3>
                      <ul className="stack">
                        {inSlot.map((m) => (
                          <MealRow key={m.id} meal={m} recipe={m.recipeId ? recipeById.get(m.recipeId) : undefined} onMessage={setMessage} />
                        ))}
                      </ul>
                    </div>
                  );
                })}
                <button type="button" className="btn" onClick={() => setFormDefaults({ date: d, slot: 'dejeuner' })}>
                  <Plus size={16} aria-hidden="true" /> Ajouter le {shortDay(d)}
                </button>
              </section>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function MealRow({ meal, recipe, onMessage }: { meal: MealPlan; recipe: Recipe | undefined; onMessage: (t: string) => void }) {
  const db = useDb();
  const nutrientsOf = useNutrientsOf();
  const title = recipe?.title ?? meal.title ?? 'Repas';
  const eaten = Boolean(meal.eatenAt);

  async function eat(withJournal: boolean) {
    const entries = withJournal && recipe ? logDraftsFor(scaleIngredients(recipe, meal.servings), nutrientsOf, meal.localDate) : [];
    await markEaten(db, meal.id, entries);
    onMessage(withJournal ? `« ${title} » marqué mangé et noté dans le journal (${entries.length} aliment${entries.length > 1 ? 's' : ''}).` : `« ${title} » marqué mangé.`);
  }

  return (
    <li className={`meal${eaten ? ' meal--eaten' : ''}`}>
      <div className="meal__head">
        {recipe ? <Link to={`/recettes/${recipe.id}`}><strong>{title}</strong></Link> : <strong>{title}</strong>}
        {meal.recipeId && !recipe ? <span className="badge badge--warn">recette supprimée</span> : null}
        {eaten ? <span className="badge badge--ok">mangé</span> : null}
      </div>
      <div className="servings" role="group" aria-label={`Portions de ${title}`}>
        <button type="button" className="btn btn--icon" aria-label={`Moins de portions pour ${title}`} disabled={meal.servings <= 1 || eaten} onClick={() => void setMealServings(db, meal.id, meal.servings - 1)}>
          <Minus aria-hidden="true" />
        </button>
        <output>{meal.servings} portion{meal.servings > 1 ? 's' : ''}</output>
        <button type="button" className="btn btn--icon" aria-label={`Plus de portions pour ${title}`} disabled={eaten} onClick={() => void setMealServings(db, meal.id, meal.servings + 1)}>
          <Plus aria-hidden="true" />
        </button>
      </div>
      <div className="btn-row">
        {eaten ? (
          <button type="button" className="btn" onClick={() => void unmarkEaten(db, meal.id)}>
            Pas mangé
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={() => void eat(false)}>
              Mangé
            </button>
            {recipe ? (
              <button type="button" className="btn" onClick={() => void eat(true)}>
                Mangé et noter au journal
              </button>
            ) : null}
          </>
        )}
        <button type="button" className="btn btn--icon" aria-label={`Retirer ${title} du planning`} onClick={() => void removeMeal(db, meal.id)}>
          <Trash2 aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

function AddMealForm({
  days,
  defaults,
  recipes,
  onDone,
  onCancel,
}: {
  days: string[];
  defaults: { date: string; slot: MealPlan['slot'] };
  recipes: Recipe[];
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const db = useDb();
  const [date, setDate] = useState(defaults.date);
  const [slot, setSlot] = useState(defaults.slot);
  const [recipeId, setRecipeId] = useState(recipes[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [servings, setServings] = useState('2');
  const [error, setError] = useState<string | null>(null);
  const free = recipeId === '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(servings.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) return setError('Indique un nombre de portions supérieur à zéro.');
    if (free && !title.trim()) return setError('Donne un titre à ce repas libre.');
    try {
      await addMeal(db, { localDate: date, slot, servings: n, ...(free ? { title: title.trim() } : { recipeId }) });
      onDone('Repas ajouté au planning. Ton garde-manger n’a pas été modifié.');
    } catch {
      setError('Petit couac ! Le repas n’a pas pu être ajouté.');
    }
  }

  return (
    <form className="card stack" onSubmit={(e) => void submit(e)} aria-labelledby="ajout-repas" noValidate>
      <h2 id="ajout-repas">Ajouter un repas</h2>
      <div className="qty-row">
        <label className="field">
          <span>Jour</span>
          <select value={date} onChange={(e) => setDate(e.target.value)}>
            {days.map((d) => (
              <option key={d} value={d}>{shortDay(d)}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Moment</span>
          <select value={slot} onChange={(e) => setSlot(e.target.value as MealPlan['slot'])}>
            {SLOTS.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        <span>Recette</span>
        <select value={recipeId} onChange={(e) => setRecipeId(e.target.value)}>
          {recipes.map((r) => (
            <option key={r.id} value={r.id}>{r.title}</option>
          ))}
          <option value="">Repas libre (sans recette)</option>
        </select>
      </label>
      {free ? (
        <label className="field">
          <span>Titre du repas</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
        </label>
      ) : null}
      <label className="field">
        <span>Portions</span>
        <input inputMode="decimal" value={servings} onChange={(e) => setServings(e.target.value)} />
      </label>
      {error ? <p className="notice notice--error" role="alert">{error}</p> : null}
      <div className="btn-row">
        <button type="submit" className="btn btn--primary">Ajouter au planning</button>
        <button type="button" className="btn" onClick={onCancel}>Annuler</button>
      </div>
    </form>
  );
}

function ShoppingGenerator({
  defaultFrom,
  defaultTo,
  recipeById,
  onDone,
  onCancel,
}: {
  defaultFrom: string;
  defaultTo: string;
  recipeById: ReadonlyMap<string, Recipe>;
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const db = useDb();
  const nameOf = useItemName();
  const foodIndex = useFoodIndex();
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set());
  const plans = useLiveQuery(() => (from <= to ? mealsBetween(db, from, to) : []), [db, from, to]);
  const lots = useLiveQuery(() => db.stockLots.toArray(), [db]);
  const listItems = useLiveQuery(async () => {
    const list = await db.shoppingLists.where('status').equals('active').first();
    return list ? db.shoppingItems.where('listId').equals(list.id).toArray() : [];
  }, [db]);

  const lines = useMemo(
    () => (plans && lots && listItems ? shoppingPreview(plans, recipeById, lots, listItems) : []),
    [plans, lots, listItems, recipeById],
  );
  const isOn = (l: ShoppingLine) => (l.suggested ? !unchecked.has(l.key) : unchecked.has(l.key));
  const chosen = lines.filter((l) => !l.covered && isOn(l));

  function flip(key: string) {
    setUnchecked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function confirm() {
    const n = await addPlanLinesToShopping(db, chosen, (ref) => (ref.foodId ? (foodIndex.get(ref.foodId)?.aisleId ?? 'autres') : 'autres'));
    onDone(`${n} article${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''} aux courses. Le garde-manger n’a pas été modifié.`);
  }

  const qtyText = (l: ShoppingLine) => (l.add !== undefined ? formatQuantity(l.add, l.unit) : l.need !== undefined ? formatQuantity(l.need, l.unit) : '');

  return (
    <section className="card stack" aria-labelledby="gen-courses">
      <h2 id="gen-courses">Liste de courses du planning</h2>
      <div className="qty-row">
        <label className="field">
          <span>Du</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="field">
          <span>Au</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      {from > to ? <p className="notice notice--error" role="alert">La date de fin doit être après la date de début.</p> : null}
      <p className="muted">Les repas déjà mangés sont ignorés. Le stock connu est soustrait une seule fois, les quantités inconnues ne sont jamais déduites, et ce qui est déjà sur ta liste n’est pas ajouté deux fois.</p>
      {lines.length === 0 ? (
        <p>Rien à acheter sur cette période.</p>
      ) : (
        <ul className="stack">
          {lines.map((l) => (
            <li key={l.key}>
              <label className="choice">
                <input type="checkbox" checked={!l.covered && isOn(l)} disabled={l.covered} onChange={() => flip(l.key)} />
                <span>
                  {nameOf(l.ref)}
                  {qtyText(l) && !l.covered ? ` · ${qtyText(l)}` : ''}
                  {l.onList > 0 && !l.covered && l.need !== undefined ? ` (déjà ${formatQuantity(l.onList, l.unit)} sur la liste)` : ''}
                  {l.covered ? ' · déjà sur la liste' : ''}
                  {!l.suggested && !l.covered ? ' · à vérifier (stock inconnu ou unité différente)' : ''}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="btn-row">
        {lines.length > 0 ? (
          <button type="button" className="btn btn--primary" disabled={chosen.length === 0} onClick={() => void confirm()}>
            Confirmer l’ajout ({chosen.length})
          </button>
        ) : null}
        <button type="button" className="btn" onClick={onCancel}>Fermer</button>
      </div>
    </section>
  );
}
