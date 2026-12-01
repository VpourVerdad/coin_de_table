import { useLiveQuery } from 'dexie-react-hooks';
import { ChefHat, Copy, Download, Heart, Minus, Pencil, Plus, ShoppingBasket, Trash2, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DietBadge } from '../../components/DietBadge';
import { MediaImage } from '../../components/MediaImage';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';
import {
  cookRecipe,
  deleteRecipe,
  duplicateRecipe,
  exportRecipesJson,
  recentCookings,
  RecipeInUseError,
  toggleFavoriteRecipe,
  undoCook,
  type CookUse,
  type Shortage,
} from '../../data/repositories/recipes';
import { addShoppingItem } from '../../data/repositories/shopping';
import { useDb } from '../../db-context';
import {
  checkAvailability,
  effectiveRecipeDiet,
  formatMinutes,
  recipeDiet,
  scaleIngredients,
  shoppingSuggestions,
  totalMinutes,
  type Availability,
} from '../../domain/recipes';
import type { Recipe } from '../../domain/schemas';
import { StockError } from '../../domain/stock';
import { formatQuantity, unitDef } from '../../domain/units';
import { useFoodIndex } from '../../hooks/useFoods';
import { useItemName } from '../../hooks/useItemName';
import { downloadTextFile } from '../../services/backup/download';
import { toLocalDate } from '../../domain/dates';
import { logDraftsFor } from '../../domain/nutrition';
import { useNutrientsOf } from '../../hooks/useNutrientsOf';
import { useIngredientDiet } from './useIngredientDiet';

type Ingredient = Recipe['ingredients'][number];

function availabilityLabel(a: Availability): { text: string; tone: 'ok' | 'warn' | 'muted' } {
  switch (a.kind) {
    case 'enough':
      return { text: 'En stock', tone: 'ok' };
    case 'partial':
      return { text: `Il manque ${formatQuantity(a.missing, a.unit)}`, tone: 'warn' };
    case 'missing':
      return { text: `À acheter : ${formatQuantity(a.missing, a.unit)}`, tone: 'warn' };
    case 'unknown':
      return { text: 'En stock, quantité inconnue', tone: 'muted' };
    case 'incompatible':
      return { text: 'Stock dans une autre unité : à vérifier', tone: 'muted' };
    case 'unspecified-have':
      return { text: 'En stock', tone: 'ok' };
    case 'unspecified-missing':
      return { text: 'Pas en stock', tone: 'warn' };
    case 'optional':
      return { text: 'Facultatif', tone: 'muted' };
  }
}

function quantityText(i: Ingredient): string {
  return i.quantity === undefined ? '' : i.unit ? formatQuantity(i.quantity, i.unit) : String(i.quantity);
}

export function RecipePage() {
  const { id = '' } = useParams();
  const db = useDb();
  const recipe = useLiveQuery(async () => (await db.recipes.get(id)) ?? null, [db, id]);
  if (recipe === undefined) return <StateView kind="loading" title="Chargement de la recette…" pose={null} />;
  if (recipe === null) {
    return (
      <>
        <PageHeader title="Recette" />
        <StateView
          kind="error"
          title="Recette introuvable"
          message="Elle a peut-être été supprimée."
          pose={null}
          action={
            <Link to="/recettes" className="btn">
              Toutes les recettes
            </Link>
          }
        />
      </>
    );
  }
  return <RecipeView key={recipe.id} recipe={recipe} />;
}

function RecipeView({ recipe }: { recipe: Recipe }) {
  const db = useDb();
  const navigate = useNavigate();
  const foodIndex = useFoodIndex();
  const nameOf = useItemName();
  const resolveDiet = useIngredientDiet();
  const lots = useLiveQuery(() => db.stockLots.toArray(), [db]);
  const cookings = useLiveQuery(() => recentCookings(db, recipe.id), [db, recipe.id, lots]);
  const [servings, setServings] = useState(recipe.servings);
  const [panel, setPanel] = useState<'none' | 'shopping' | 'cook' | 'delete'>('none');
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const scaled = useMemo(() => scaleIngredients(recipe, servings), [recipe, servings]);
  const statuses = useMemo(() => checkAvailability(scaled, lots ?? []), [scaled, lots]);
  const computed = recipeDiet(recipe, resolveDiet);
  const effective = effectiveRecipeDiet(computed, recipe.declaredDiet);
  const suggestions = useMemo(() => shoppingSuggestions(statuses), [statuses]);

  return (
    <>
      <PageHeader title={recipe.title} subtitle={`${formatMinutes(totalMinutes(recipe))} · ${recipe.difficulty ?? 'difficulté non précisée'}`} />
      {recipe.imageId ? <MediaImage imageId={recipe.imageId} alt={`Photo de ${recipe.title}`} className="recipe-photo" /> : null}
      {message ? (
        <p className={`notice notice--${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>
          {message.text}
        </p>
      ) : null}

      <section className="card" aria-labelledby="statut-recette">
        <h2 id="statut-recette">Statut</h2>
        <DietBadge assessment={effective} large />
        {recipe.declaredDiet ? (
          <p className="muted">
            Déclaré par toi. Calculé à partir des ingrédients : <DietBadge assessment={computed} />
          </p>
        ) : (
          <p className="muted">Calculé à partir des ingrédients (les facultatifs comptent aussi).</p>
        )}
        {computed.uncertain.length > 0 ? <p className="muted">À vérifier : {computed.uncertain.join(', ')}.</p> : null}
      </section>

      <div className="btn-row">
        <Link to={`/recettes/${recipe.id}/modifier`} className="btn">
          <Pencil size={16} aria-hidden="true" /> Modifier
        </Link>
        <button
          type="button"
          className="btn"
          onClick={async () => {
            const copy = await duplicateRecipe(db, recipe.id);
            void navigate(`/recettes/${copy.id}/modifier`);
          }}
        >
          <Copy size={16} aria-hidden="true" /> Dupliquer
        </button>
        <button
          type="button"
          className="btn"
          aria-pressed={recipe.favorite}
          onClick={() => void toggleFavoriteRecipe(db, recipe.id)}
        >
          <Heart size={16} fill={recipe.favorite ? 'currentColor' : 'none'} aria-hidden="true" />
          {recipe.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            downloadTextFile(`recette-${recipe.id.slice(0, 8)}.json`, exportRecipesJson([recipe]));
            setMessage({ kind: 'ok', text: 'Recette exportée (sans la photo).' });
          }}
        >
          <Download size={16} aria-hidden="true" /> Exporter
        </button>
      </div>

      <section className="card" aria-labelledby="ingredients-recette">
        <h2 id="ingredients-recette">Ingrédients</h2>
        <div className="servings" role="group" aria-label="Portions">
          <button type="button" className="btn btn--icon" aria-label="Moins de portions" disabled={servings <= 1} onClick={() => setServings((s) => Math.max(1, s - 1))}>
            <Minus aria-hidden="true" />
          </button>
          <output aria-live="polite">
            {servings} portion{servings > 1 ? 's' : ''}
          </output>
          <button type="button" className="btn btn--icon" aria-label="Plus de portions" disabled={servings >= 99} onClick={() => setServings((s) => Math.min(99, s + 1))}>
            <Plus aria-hidden="true" />
          </button>
          {servings !== recipe.servings ? (
            <button type="button" className="btn" onClick={() => setServings(recipe.servings)}>
              Revenir à {recipe.servings}
            </button>
          ) : null}
        </div>
        <ul className="stack">
          {statuses.map(({ ingredient: i, availability }) => {
            const label = availabilityLabel(availability);
            return (
              <li key={i.id} className="ing-line">
                <span>
                  <strong>{nameOf(i)}</strong>
                  {quantityText(i) ? ` · ${quantityText(i)}` : ''}
                  {i.note ? <span className="muted"> ({i.note})</span> : null}
                </span>
                <span className={`badge badge--${label.tone}`}>{label.text}</span>
              </li>
            );
          })}
        </ul>
        <div className="btn-row">
          <button type="button" className="btn" onClick={() => setPanel(panel === 'shopping' ? 'none' : 'shopping')} aria-expanded={panel === 'shopping'}>
            <ShoppingBasket size={16} aria-hidden="true" /> Ajouter les manquants aux courses
          </button>
          <button type="button" className="btn btn--primary" onClick={() => setPanel(panel === 'cook' ? 'none' : 'cook')} aria-expanded={panel === 'cook'}>
            <ChefHat size={16} aria-hidden="true" /> J’ai cuisiné
          </button>
        </div>
      </section>

      {panel === 'shopping' ? (
        <ShoppingPreview
          suggestions={suggestions}
          title={recipe.title}
          onDone={(text) => {
            setMessage({ kind: 'ok', text });
            setPanel('none');
          }}
          onCancel={() => setPanel('none')}
          aisleOf={(i) => (i.foodId ? (foodIndex.get(i.foodId)?.aisleId ?? 'autres') : 'autres')}
        />
      ) : null}
      {panel === 'cook' ? (
        <CookPanel
          recipe={recipe}
          servings={servings}
          scaled={scaled}
          onDone={(text) => {
            setMessage({ kind: 'ok', text });
            setPanel('none');
          }}
          onCancel={() => setPanel('none')}
        />
      ) : null}

      <section className="card" aria-labelledby="etapes-recette">
        <h2 id="etapes-recette">Étapes</h2>
        <ol className="steps">
          {recipe.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      </section>

      {recipe.notes ? (
        <section className="card" aria-labelledby="notes-recette">
          <h2 id="notes-recette">Notes</h2>
          <p>{recipe.notes}</p>
        </section>
      ) : null}

      {cookings && cookings.length > 0 ? (
        <section className="card" aria-labelledby="cuissons">
          <h2 id="cuissons">Dernières cuissons</h2>
          <ul className="stack">
            {cookings.map((c) => (
              <li key={c.operationId} className="ing-line">
                <span>
                  {new Date(c.createdAt).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' })}
                  {c.undone ? ' · annulée' : ''}
                </span>
                {!c.undone ? (
                  <button
                    type="button"
                    className="btn"
                    onClick={async () => {
                      try {
                        await undoCook(db, c.operationId);
                        setMessage({ kind: 'ok', text: 'Cuisson annulée : le stock est restauré.' });
                      } catch (e) {
                        setMessage({ kind: 'error', text: e instanceof StockError ? e.message : 'L’annulation a échoué.' });
                      }
                    }}
                  >
                    <Undo2 size={16} aria-hidden="true" /> Annuler cette cuisson
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="muted small">
        {recipe.tags.length > 0 ? `Étiquettes : ${recipe.tags.join(', ')}. ` : ''}Source : {recipe.source}.
      </p>

      <div className="btn-row">
        <button type="button" className="btn" onClick={() => setPanel(panel === 'delete' ? 'none' : 'delete')} aria-expanded={panel === 'delete'}>
          <Trash2 size={16} aria-hidden="true" /> Supprimer la recette
        </button>
      </div>
      {panel === 'delete' ? (
        <DeletePanel
          recipe={recipe}
          onDeleted={() => void navigate('/recettes')}
          onCancel={() => setPanel('none')}
        />
      ) : null}
    </>
  );
}

function DeletePanel({ recipe, onDeleted, onCancel }: { recipe: Recipe; onDeleted: () => void; onCancel: () => void }) {
  const db = useDb();
  const [inUse, setInUse] = useState<string | null>(null);
  async function run(confirmInUse: boolean) {
    try {
      await deleteRecipe(db, recipe.id, { confirmInUse });
      onDeleted();
    } catch (e) {
      if (e instanceof RecipeInUseError) setInUse(e.message);
    }
  }
  return (
    <div className="notice notice--confirm" role="group" aria-label="Confirmer la suppression">
      <p>
        {inUse
          ? `${inUse} Si tu la supprimes, les repas planifiés gardent leur titre mais perdent le lien avec la recette.`
          : `Supprimer « ${recipe.title} » ? Cette action est définitive.`}
      </p>
      <div className="btn-row">
        <button type="button" className="btn btn--danger" onClick={() => void run(inUse !== null)}>
          {inUse ? 'Supprimer quand même' : 'Oui, supprimer'}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </div>
  );
}

function ShoppingPreview({
  suggestions,
  title,
  aisleOf,
  onDone,
  onCancel,
}: {
  suggestions: ReturnType<typeof shoppingSuggestions>;
  title: string;
  aisleOf: (i: Ingredient) => string;
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const db = useDb();
  const nameOf = useItemName();
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(
    () => new Set(suggestions.filter((s) => !s.suggested).map((s) => s.ingredient.id)),
  );
  const [error, setError] = useState<string | null>(null);
  const chosen = suggestions.filter((s) => !unchecked.has(s.ingredient.id));

  async function confirm() {
    try {
      for (const s of chosen) {
        const i = s.ingredient;
        await addShoppingItem(db, {
          ...(i.foodId ? { foodId: i.foodId } : {}),
          ...(i.gtin ? { gtin: i.gtin } : {}),
          ...(i.customName ? { customName: i.customName } : {}),
          ...(s.quantity !== undefined ? { quantity: s.quantity } : {}),
          unit: s.unit,
          aisleId: aisleOf(i),
          origin: 'recette',
          note: title,
        });
      }
      onDone(`${chosen.length} article${chosen.length > 1 ? 's' : ''} ajouté${chosen.length > 1 ? 's' : ''} aux courses (fusionnés avec la liste existante).`);
    } catch {
      setError('Petit couac ! L’ajout aux courses a échoué.');
    }
  }

  return (
    <section className="card" aria-labelledby="apercu-courses">
      <h2 id="apercu-courses">Ajouter aux courses</h2>
      {suggestions.length === 0 ? (
        <p>Rien à acheter : tout est en stock pour ces portions.</p>
      ) : (
        <>
          <p className="muted">Décoche ce que tu ne veux pas ajouter. Les lignes incertaines (quantité de stock inconnue ou unité différente) sont décochées par défaut.</p>
          <ul className="stack">
            {suggestions.map((s) => {
              const i = s.ingredient;
              return (
                <li key={i.id}>
                  <label className="choice">
                    <input
                      type="checkbox"
                      checked={!unchecked.has(i.id)}
                      onChange={(e) =>
                        setUnchecked((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.delete(i.id);
                          else next.add(i.id);
                          return next;
                        })
                      }
                    />
                    <span>
                      {nameOf(i)}
                      {s.quantity !== undefined ? ` · ${formatQuantity(s.quantity, s.unit)}` : ''}
                      {!s.suggested ? ' (à vérifier)' : ''}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {error ? <p className="notice notice--error" role="alert">{error}</p> : null}
      <div className="btn-row">
        {suggestions.length > 0 ? (
          <button type="button" className="btn btn--primary" disabled={chosen.length === 0} onClick={() => void confirm()}>
            Confirmer l’ajout ({chosen.length})
          </button>
        ) : null}
        <button type="button" className="btn" onClick={onCancel}>
          {suggestions.length > 0 ? 'Annuler' : 'Fermer'}
        </button>
      </div>
    </section>
  );
}

interface CookRow {
  ingredient: Ingredient;
  used: boolean;
  quantity: string;
}

function CookPanel({
  recipe,
  servings,
  scaled,
  onDone,
  onCancel,
}: {
  recipe: Recipe;
  servings: number;
  scaled: Ingredient[];
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const db = useDb();
  const nameOf = useItemName();
  // Seuls les ingrédients avec quantité se déduisent ; les facultatifs sont décochés par défaut.
  const [rows, setRows] = useState<CookRow[]>(() =>
    scaled
      .filter((i) => i.quantity !== undefined)
      .map((i) => ({ ingredient: i, used: !i.optional, quantity: String(i.quantity) })),
  );
  const [log, setLog] = useState(false);
  const [eaten, setEaten] = useState(String(servings));
  const nutrientsOf = useNutrientsOf();
  const [shortages, setShortages] = useState<Shortage[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  function buildUses(): CookUse[] | null {
    const uses: CookUse[] = [];
    for (const r of rows) {
      if (!r.used) continue;
      const q = Number(r.quantity.replace(',', '.'));
      if (!Number.isFinite(q) || q < 0) {
        setError(`Quantité invalide pour « ${nameOf(r.ingredient)} ».`);
        return null;
      }
      const { foodId, gtin, customName } = r.ingredient;
      uses.push({ ref: { ...(foodId ? { foodId } : {}), ...(gtin ? { gtin } : {}), ...(customName ? { customName } : {}) }, quantity: q, unit: r.ingredient.unit });
    }
    return uses;
  }

  async function run(allowPartial: boolean) {
    setError(null);
    const uses = buildUses();
    if (!uses) return;
    try {
      let logEntries: ReturnType<typeof logDraftsFor> = [];
      if (log) {
        const n = Number(eaten.replace(',', '.'));
        if (!Number.isFinite(n) || n <= 0) {
          setError('Indique un nombre de portions mangées supérieur à zéro.');
          return;
        }
        logEntries = logDraftsFor(scaleIngredients(recipe, n), nutrientsOf, toLocalDate(new Date()));
      }
      const res = await cookRecipe(db, recipe, uses, { servings, allowPartial, logEntries });
      if (res.status === 'insufficient') {
        setShortages(res.shortages);
        return;
      }
      const parts = ['Bon appétit ! Le stock a été mis à jour.'];
      if (res.shortages.length > 0) parts.push(`Stock insuffisant pour ${res.shortages.length} ingrédient(s) : seul le stock existant a été déduit.`);
      if (res.unknownRefs.length > 0) parts.push('Les stocks de quantité inconnue n’ont pas été modifiés.');
      onDone(parts.join(' '));
    } catch (e) {
      setError(e instanceof StockError ? e.message : 'Petit couac ! La cuisson n’a pas pu être enregistrée.');
    }
  }

  return (
    <section className="card" aria-labelledby="cuisine-titre">
      <h2 id="cuisine-titre">J’ai cuisiné</h2>
      <p className="muted">Pour {servings} portion{servings > 1 ? 's' : ''}. Corrige les quantités réellement utilisées : elles seront retirées du garde-manger (date la plus proche d’abord). Rien n’est inventé pour les stocks de quantité inconnue.</p>
      {rows.length === 0 ? <p>Aucun ingrédient avec quantité à déduire.</p> : null}
      <ul className="stack">
        {rows.map((r, n) => (
          <li key={r.ingredient.id} className="cook-row">
            <label className="choice">
              <input
                type="checkbox"
                checked={r.used}
                onChange={(e) => setRows((rs) => rs.map((x, j) => (j === n ? { ...x, used: e.target.checked } : x)))}
              />
              <span>{nameOf(r.ingredient)}</span>
            </label>
            <label className="field">
              <span>Quantité utilisée ({unitDef(r.ingredient.unit).label || 'sans unité'}) pour {nameOf(r.ingredient)}</span>
              <input
                inputMode="decimal"
                value={r.quantity}
                disabled={!r.used}
                onChange={(e) => setRows((rs) => rs.map((x, j) => (j === n ? { ...x, quantity: e.target.value } : x)))}
              />
            </label>
          </li>
        ))}
      </ul>
      <label className="choice">
        <input type="checkbox" checked={log} onChange={(e) => setLog(e.target.checked)} />
        <span>Noter dans mon journal de nutrition</span>
      </label>
      {log ? (
        <label className="field">
          <span>Portions réellement mangées</span>
          <input inputMode="decimal" value={eaten} onChange={(e) => setEaten(e.target.value)} />
        </label>
      ) : null}
      {shortages ? (
        <div className="notice notice--error" role="alert">
          <p>Stock insuffisant, rien n’a été modifié :</p>
          <ul>
            {shortages.map((s, i) => (
              <li key={i}>
                {nameOf(s.ref)} : il manque {formatQuantity(s.missing, s.unit)}
              </li>
            ))}
          </ul>
          <button type="button" className="btn" onClick={() => void run(true)}>
            Déduire seulement ce qui existe
          </button>
        </div>
      ) : null}
      {error ? <p className="notice notice--error" role="alert">{error}</p> : null}
      <div className="btn-row">
        <button type="button" className="btn btn--primary" onClick={() => void run(false)}>
          Valider la cuisson
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </section>
  );
}
