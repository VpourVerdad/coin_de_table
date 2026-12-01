import { useLiveQuery } from 'dexie-react-hooks';
import { Heart, Plus, Search } from 'lucide-react';
import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { DietBadge } from '../../components/DietBadge';
import { MediaImage } from '../../components/MediaImage';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';
import {
  exportRecipesJson,
  importRecipes,
  parseRecipesImport,
  toggleFavoriteRecipe,
} from '../../data/repositories/recipes';
import { useDb } from '../../db-context';
import { localMonth, toLocalDate } from '../../domain/dates';
import { effectiveRecipeDiet, formatMinutes, isSeasonalRecipe, recipeDiet, totalMinutes, wasteSuggestions } from '../../domain/recipes';
import type { Recipe } from '../../domain/schemas';
import { normalizeText } from '../../domain/season';
import { refKey } from '../../domain/stock';
import { useFoodIndex } from '../../hooks/useFoods';
import { useItemName } from '../../hooks/useItemName';
import { downloadTextFile } from '../../services/backup/download';
import { useIngredientDiet } from './useIngredientDiet';

type FilterId = 'vegetarian' | 'vegan' | 'season' | 'quick' | 'easy' | 'waste' | 'favorites';
const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'vegetarian', label: 'Végétarien' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'season', label: 'De saison' },
  { id: 'quick', label: '30 min max' },
  { id: 'easy', label: 'Facile' },
  { id: 'waste', label: 'Anti-gaspi' },
  { id: 'favorites', label: 'Favoris' },
];

interface ImportPreview {
  recipes: Recipe[];
  ignored: number;
}

export function RecipesPage() {
  const db = useDb();
  const recipes = useLiveQuery(() => db.recipes.orderBy('title').toArray(), [db]);
  const lots = useLiveQuery(() => db.stockLots.toArray(), [db]);
  const foodIndex = useFoodIndex();
  const nameOf = useItemName();
  const resolveDiet = useIngredientDiet();
  const [text, setText] = useState('');
  const [active, setActive] = useState<ReadonlySet<FilterId>>(new Set());
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const now = new Date();
  const today = toLocalDate(now);
  const month = localMonth(now);

  const waste = useMemo(() => wasteSuggestions(recipes ?? [], lots ?? [], today), [recipes, lots, today]);
  const wasteById = useMemo(() => new Map(waste.map((w) => [w.recipeId, w])), [waste]);

  const rows = useMemo(() => {
    const needle = normalizeText(text);
    return (recipes ?? [])
      .map((r) => {
        const computed = recipeDiet(r, resolveDiet);
        return { recipe: r, diet: effectiveRecipeDiet(computed, r.declaredDiet) };
      })
      .filter(({ recipe: r, diet }) => {
        if (needle && !normalizeText([r.title, ...r.tags].join(' ')).includes(needle)) return false;
        if (active.has('vegetarian') && diet.vegetarian !== 'YES') return false;
        if (active.has('vegan') && diet.vegan !== 'YES') return false;
        if (active.has('season') && !isSeasonalRecipe(r, foodIndex, month)) return false;
        if (active.has('quick') && totalMinutes(r) > 30) return false;
        if (active.has('easy') && r.difficulty !== 'facile') return false;
        if (active.has('waste') && !wasteById.has(r.id)) return false;
        if (active.has('favorites') && !r.favorite) return false;
        return true;
      });
  }, [recipes, text, active, foodIndex, month, wasteById, resolveDiet]);

  function toggle(id: FilterId) {
    setActive((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    setMessage(null);
    setPreview(null);
    if (!file) return;
    const result = parseRecipesImport(await file.text());
    if (!result.ok) setMessage({ kind: 'error', text: result.error });
    else setPreview({ recipes: result.recipes, ignored: result.ignored });
  }

  async function confirmImport() {
    if (!preview) return;
    try {
      const n = await importRecipes(db, preview.recipes);
      setMessage({ kind: 'ok', text: `${n} recette${n > 1 ? 's' : ''} importée${n > 1 ? 's' : ''}.` });
      setPreview(null);
    } catch {
      setMessage({ kind: 'error', text: 'Petit couac ! L’import a échoué.' });
    }
  }

  function onExport() {
    if (!recipes?.length) return;
    downloadTextFile(`coin-de-table-recettes-${today}.json`, exportRecipesJson(recipes));
    setMessage({ kind: 'ok', text: 'Recettes exportées (sans les photos).' });
  }

  const wasteTop = waste.slice(0, 3).flatMap((w) => {
    const r = (recipes ?? []).find((x) => x.id === w.recipeId);
    if (!r) return [];
    const names = w.refs.map((key) => {
      const ing = r.ingredients.find((i) => refKey(i) === key);
      return ing ? nameOf(ing) : '';
    });
    return [{ recipe: r, names: names.filter(Boolean) }];
  });

  return (
    <>
      <PageHeader title="Recettes" subtitle="Tes recettes, portions et anti-gaspi" pose="cuisine" />
      <div className="btn-row">
        <Link to="/recettes/nouvelle" className="btn btn--primary">
          <Plus size={18} aria-hidden="true" /> Nouvelle recette
        </Link>
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
          Importer
        </button>
        <button type="button" className="btn" onClick={onExport} disabled={!recipes?.length}>
          Exporter
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden aria-label="Fichier de recettes à importer" onChange={(e) => void onPick(e)} />
      </div>
      {message ? (
        <p className={`notice notice--${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>
          {message.text}
        </p>
      ) : null}
      {preview ? (
        <section className="card" aria-labelledby="apercu-import">
          <h2 id="apercu-import">Importer {preview.recipes.length} recette{preview.recipes.length > 1 ? 's' : ''} ?</h2>
          <ul>
            {preview.recipes.map((r) => (
              <li key={r.id}>{r.title}</li>
            ))}
          </ul>
          {preview.ignored > 0 ? <p className="muted">{preview.ignored} recette(s) invalide(s) ignorée(s).</p> : null}
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={() => void confirmImport()}>
              Importer
            </button>
            <button type="button" className="btn" onClick={() => setPreview(null)}>
              Annuler
            </button>
          </div>
        </section>
      ) : null}

      {wasteTop.length > 0 ? (
        <section className="card" aria-labelledby="anti-gaspi">
          <h2 id="anti-gaspi">Idées anti-gaspi</h2>
          <p className="muted">Ces recettes utilisent des aliments dont la date approche. Une date n’est pas une garantie : vérifie l’état avant de cuisiner.</p>
          <ul className="stack">
            {wasteTop.map(({ recipe, names }) => (
              <li key={recipe.id}>
                <Link to={`/recettes/${recipe.id}`}>
                  <strong>{recipe.title}</strong>
                </Link>
                <span className="muted"> · utilise {names.join(', ')}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <label className="field search">
        <span className="visually-hidden">Rechercher une recette</span>
        <Search size={18} aria-hidden="true" />
        <input type="search" autoComplete="off" placeholder="Rechercher une recette" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="chips" role="group" aria-label="Filtres">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className="chip chip--button" aria-pressed={active.has(f.id)} onClick={() => toggle(f.id)}>
            {f.label}
          </button>
        ))}
      </div>

      {recipes === undefined ? (
        <StateView kind="loading" title="Chargement des recettes…" pose={null} />
      ) : recipes.length === 0 ? (
        <StateView
          kind="empty"
          title="Aucune recette pour le moment"
          message="Crée ta première recette ou importe un fichier d’export."
          action={
            <Link to="/recettes/nouvelle" className="btn btn--primary">
              Nouvelle recette
            </Link>
          }
        />
      ) : rows.length === 0 ? (
        <StateView kind="empty" title="Aucune recette ne correspond" message="Essaie d’enlever un filtre." />
      ) : (
        <ul className="recipe-list">
          {rows.map(({ recipe: r, diet }) => (
            <li key={r.id} className="recipe-card">
              <Link to={`/recettes/${r.id}`} className="recipe-card__link">
                {r.imageId ? <MediaImage imageId={r.imageId} alt="" className="recipe-card__img" /> : null}
                <span className="recipe-card__title">{r.title}</span>
                <span className="muted">
                  {formatMinutes(totalMinutes(r))} · {r.servings} portion{r.servings > 1 ? 's' : ''}
                  {r.difficulty ? ` · ${r.difficulty}` : ''}
                </span>
                <DietBadge assessment={diet} />
                {wasteById.has(r.id) ? <span className="badge badge--warn">anti-gaspi</span> : null}
              </Link>
              <button
                type="button"
                className="food-card__fav"
                aria-pressed={r.favorite}
                aria-label={r.favorite ? `Retirer ${r.title} des favoris` : `Ajouter ${r.title} aux favoris`}
                onClick={() => void toggleFavoriteRecipe(db, r.id)}
              >
                <Heart size={20} fill={r.favorite ? 'currentColor' : 'none'} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
