import { ChevronLeft, ChevronRight, Heart, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FoodImage } from '../../components/FoodImage';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';
import { toggleFavorite } from '../../data/repositories/catalogue';
import { useDb } from '../../db-context';
import { localMonth } from '../../domain/dates';
import { MONTH_NAMES, queryFoods, type SeasonStatus, SEASON_FILTERS, statusIn, STATUS_LABELS } from '../../domain/season';
import { useFavoriteIds, useFoods } from '../../hooks/useFoods';

export function SeasonPage() {
  const db = useDb();
  const foods = useFoods();
  const favoriteIds = useFavoriteIds();
  const [month, setMonth] = useState(() => localMonth(new Date()));
  const [text, setText] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [allYear, setAllYear] = useState(false);

  // Une catégorie choisie (graines, légumineuses, aromates…) montre aussi les aliments sans saison propre.
  const statuses = useMemo<SeasonStatus[]>(() => {
    // Les favoris restent visibles hors saison : on les retrouve quel que soit le mois.
    if (favoritesOnly) return ['in_season', 'harvest', 'storage', 'all_year', 'out', 'unknown'];
    if (categories.length > 0) return ['in_season', 'harvest', 'storage', 'all_year', 'unknown'];
    return allYear ? ['in_season', 'harvest', 'storage', 'all_year'] : ['in_season', 'harvest', 'storage'];
  }, [categories, allYear, favoritesOnly]);
  const results = useMemo(
    () => queryFoods(foods ?? [], { month, text, categories, favoritesOnly, favoriteIds, statuses }),
    [foods, month, text, categories, favoritesOnly, favoriteIds, statuses],
  );

  const shift = (d: number) => setMonth((m) => ((m - 1 + d + 12) % 12) + 1);
  const toggleCategory = (id: string) =>
    setCategories((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const monthLabel = MONTH_NAMES[month - 1] ?? '';

  return (
    <>
      <PageHeader title="Saison" subtitle="France métropolitaine, selon l’ADEME" pose="accueil" />

      <div className="month-nav" role="group" aria-label="Mois affiché">
        <button type="button" className="btn btn--icon" onClick={() => shift(-1)} aria-label="Mois précédent">
          <ChevronLeft aria-hidden="true" />
        </button>
        <label className="month-nav__select">
          <span className="visually-hidden">Mois</span>
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={i + 1}>
                {name.charAt(0).toUpperCase() + name.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn--icon" onClick={() => shift(1)} aria-label="Mois suivant">
          <ChevronRight aria-hidden="true" />
        </button>
      </div>

      <label className="field search">
        <span className="visually-hidden">Rechercher un aliment</span>
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Rechercher (ex. epinard, mache)"
          autoComplete="off"
        />
      </label>

      <div className="chips" role="group" aria-label="Catégories">
        {SEASON_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className="chip chip--button"
            aria-pressed={categories.includes(f.id)}
            onClick={() => toggleCategory(f.id)}
          >
            {f.label}
          </button>
        ))}
        <button
          type="button"
          className="chip chip--button"
          aria-pressed={favoritesOnly}
          onClick={() => setFavoritesOnly((v) => !v)}
        >
          <Heart size={14} aria-hidden="true" /> Favoris
        </button>
        <button type="button" className="chip chip--button" aria-pressed={allYear} onClick={() => setAllYear((v) => !v)}>
          Toute l’année
        </button>
      </div>

      {foods === undefined ? (
        <StateView kind="loading" title="Chargement du catalogue…" />
      ) : results.length === 0 ? (
        <StateView
          kind="empty"
          pose={null}
          title="Rien à afficher"
          message={
            text
              ? 'Aucun aliment ne correspond à cette recherche.'
              : `Aucun aliment ne correspond à ces filtres en ${monthLabel}.`
          }
        />
      ) : (
        <>
          <p className="muted" role="status">
            {results.length} aliment{results.length > 1 ? 's' : ''}
            {text || favoritesOnly || categories.length > 0 ? '' : ` de saison en ${monthLabel}`}
          </p>
          <ul className="food-grid">
            {results.map((f) => {
              const status = statusIn(f, month);
              const fav = favoriteIds.has(f.id);
              return (
                <li key={f.id} className="food-card">
                  <Link to={`/saison/${f.id}`} className="food-card__link">
                    <FoodImage imageKey={f.imageKey} category={f.category} />
                    <span className="food-card__name">{f.name}</span>
                    <span className={`badge badge--${status}`}>{STATUS_LABELS[status]}</span>
                  </Link>
                  <button
                    type="button"
                    className="food-card__fav"
                    aria-pressed={fav}
                    aria-label={fav ? `Retirer ${f.name} des favoris` : `Ajouter ${f.name} aux favoris`}
                    onClick={() => void toggleFavorite(db, f.id)}
                  >
                    <Heart size={20} fill={fav ? 'currentColor' : 'none'} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <p className="muted small">
        Calendrier indicatif : ce n’est pas une garantie de disponibilité. Les variations régionales et les importations
        ne sont pas détaillées.
      </p>
    </>
  );
}
