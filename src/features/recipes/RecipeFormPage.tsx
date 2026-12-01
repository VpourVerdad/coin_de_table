import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ItemPicker, resolveRef } from '../../components/ItemPicker';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';
import { saveRecipe } from '../../data/repositories/recipes';
import { useDb } from '../../db-context';
import type { Food, Recipe, Ternary } from '../../domain/schemas';
import { UNITS } from '../../domain/units';
import { useFoods } from '../../hooks/useFoods';
import { useItemName } from '../../hooks/useItemName';
import { resizeImage } from '../../services/image/resize';

interface Row {
  key: string;
  name: string;
  originalName: string;
  gtin?: string;
  quantity: string;
  unit: string;
  optional: boolean;
  note: string;
}

type Declared = 'calc' | 'vegan' | 'vegetarian' | 'none';

const DIFFICULTIES: { value: '' | NonNullable<Recipe['difficulty']>; label: string }[] = [
  { value: '', label: 'Non précisée' },
  { value: 'facile', label: 'Facile' },
  { value: 'moyen', label: 'Moyen' },
  { value: 'difficile', label: 'Difficile' },
];

const DECLARED: Record<Declared, { vegetarian: Ternary; vegan: Ternary } | undefined> = {
  calc: undefined,
  vegan: { vegetarian: 'YES', vegan: 'YES' },
  vegetarian: { vegetarian: 'YES', vegan: 'NO' },
  none: { vegetarian: 'NO', vegan: 'NO' },
};

function declaredOf(r: Recipe | undefined): Declared {
  const d = r?.declaredDiet;
  if (!d) return 'calc';
  if (d.vegan === 'YES') return 'vegan';
  if (d.vegetarian === 'NO') return 'none';
  return d.vegetarian === 'YES' ? 'vegetarian' : 'calc';
}

const newRow = (): Row => ({ key: crypto.randomUUID(), name: '', originalName: '', quantity: '', unit: 'g', optional: false, note: '' });

function parseQuantity(text: string): number | null | undefined {
  const t = text.trim().replace(',', '.');
  if (t === '') return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function RecipeFormPage() {
  const { id } = useParams();
  const db = useDb();
  const existing = useLiveQuery(async () => (id ? ((await db.recipes.get(id)) ?? null) : undefined), [db, id]);
  if (id && existing === undefined) return <StateView kind="loading" title="Chargement de la recette…" pose={null} />;
  if (id && existing === null) {
    return (
      <>
        <PageHeader title="Recette" />
        <StateView kind="error" title="Recette introuvable" message="Elle a peut-être été supprimée." pose={null} />
      </>
    );
  }
  // La clé réinitialise le formulaire quand on change de recette.
  return <RecipeForm key={id ?? 'nouvelle'} recipe={existing ?? undefined} />;
}

function RecipeForm({ recipe }: { recipe: Recipe | undefined }) {
  const db = useDb();
  const navigate = useNavigate();
  const foods = useFoods();
  const nameOf = useItemName();
  const [title, setTitle] = useState(recipe?.title ?? '');
  const [servings, setServings] = useState(String(recipe?.servings ?? 4));
  const [prep, setPrep] = useState(String(recipe?.prepMinutes ?? 15));
  const [cook, setCook] = useState(String(recipe?.cookMinutes ?? 20));
  const [difficulty, setDifficulty] = useState<'' | NonNullable<Recipe['difficulty']>>(recipe?.difficulty ?? '');
  const [tags, setTags] = useState((recipe?.tags ?? []).join(', '));
  const [notes, setNotes] = useState(recipe?.notes ?? '');
  const [declared, setDeclared] = useState<Declared>(declaredOf(recipe));
  const [rows, setRows] = useState<Row[]>(() =>
    recipe && recipe.ingredients.length > 0
      ? recipe.ingredients.map((i) => ({
          key: i.id,
          name: nameOf(i),
          originalName: nameOf(i),
          ...(i.gtin ? { gtin: i.gtin } : {}),
          quantity: i.quantity === undefined ? '' : String(i.quantity),
          unit: i.unit,
          optional: i.optional,
          note: i.note ?? '',
        }))
      : [newRow()],
  );
  const [steps, setSteps] = useState<string[]>(recipe?.steps.length ? recipe.steps : ['']);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const setRow = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const moveStep = (i: number, d: -1 | 1) =>
    setSteps((ss) => {
      const j = i + d;
      if (j < 0 || j >= ss.length) return ss;
      const next = [...ss];
      [next[i], next[j]] = [next[j] as string, next[i] as string];
      return next;
    });

  async function onPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const blob = await resizeImage(file);
    if (!blob) {
      setErrors(['Cette photo n’a pas pu être préparée (trop lourde ou illisible).']);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPhoto({ blob, url: typeof reader.result === 'string' ? reader.result : '' });
      setRemovePhoto(false);
      setErrors([]);
    };
    reader.readAsDataURL(blob);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problems: string[] = [];
    const t = title.trim();
    if (!t) problems.push('Donne un titre à la recette.');
    const nServings = Number(servings);
    if (!Number.isInteger(nServings) || nServings < 1) problems.push('Le nombre de portions doit être un entier d’au moins 1.');
    const nPrep = Number(prep);
    const nCook = Number(cook);
    if (!Number.isFinite(nPrep) || nPrep < 0 || !Number.isFinite(nCook) || nCook < 0) problems.push('Les durées doivent être des nombres positifs ou nuls.');

    const ingredients: Recipe['ingredients'] = [];
    rows.forEach((r, n) => {
      if (!r.name.trim()) return;
      const q = parseQuantity(r.quantity);
      if (q === null) {
        problems.push(`Ingrédient ${n + 1} : la quantité doit être un nombre positif ou vide.`);
        return;
      }
      const ref = r.gtin && r.name === r.originalName ? { gtin: r.gtin } : resolveRef(r.name, (foods ?? []) as Food[]);
      if (!ref) return;
      ingredients.push({
        id: r.key,
        ...ref,
        ...(q !== undefined ? { quantity: q } : {}),
        unit: q !== undefined || r.unit === '' ? r.unit : '',
        optional: r.optional,
        ...(r.note.trim() ? { note: r.note.trim() } : {}),
      });
    });
    if (ingredients.length === 0) problems.push('Ajoute au moins un ingrédient.');
    const cleanSteps = steps.map((s) => s.trim()).filter(Boolean);
    if (cleanSteps.length === 0) problems.push('Ajoute au moins une étape.');
    if (problems.length > 0) {
      setErrors(problems);
      return;
    }

    setSaving(true);
    try {
      let imageId = removePhoto ? undefined : recipe?.imageId;
      if (photo) {
        imageId = crypto.randomUUID();
        await db.media.put({ id: imageId, blob: photo.blob, mime: 'image/jpeg' });
      }
      const declaredDiet = DECLARED[declared];
      const saved = await saveRecipe(db, {
        ...(recipe ? { id: recipe.id } : {}),
        title: t,
        servings: nServings,
        prepMinutes: nPrep,
        cookMinutes: nCook,
        ingredients,
        steps: cleanSteps,
        tags: tags.split(',').map((s) => s.trim()).filter(Boolean),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(difficulty ? { difficulty } : {}),
        ...(declaredDiet ? { declaredDiet } : {}),
        ...(imageId ? { imageId } : {}),
        favorite: recipe?.favorite ?? false,
        source: recipe?.source ?? 'Recette personnelle',
      });
      if (recipe?.imageId && recipe.imageId !== imageId) await db.media.delete(recipe.imageId);
      void navigate(`/recettes/${saved.id}`);
    } catch {
      setErrors(['Petit couac ! La recette n’a pas pu être enregistrée.']);
      setSaving(false);
    }
  }

  const currentPhoto = photo?.url;
  return (
    <>
      <PageHeader title={recipe ? 'Modifier la recette' : 'Nouvelle recette'} pose="cuisine" />
      <form className="stack" onSubmit={(e) => void submit(e)} noValidate>
        {errors.length > 0 ? (
          <div className="notice notice--error" role="alert">
            <ul>
              {errors.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <section className="card stack" aria-labelledby="infos">
          <h2 id="infos">L’essentiel</h2>
          <label className="field">
            <span>Titre</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
          </label>
          <div className="qty-row">
            <label className="field">
              <span>Portions</span>
              <input inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value)} />
            </label>
            <label className="field">
              <span>Difficulté</span>
              <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}>
                {DIFFICULTIES.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="qty-row">
            <label className="field">
              <span>Préparation (min)</span>
              <input inputMode="numeric" value={prep} onChange={(e) => setPrep(e.target.value)} />
            </label>
            <label className="field">
              <span>Cuisson (min)</span>
              <input inputMode="numeric" value={cook} onChange={(e) => setCook(e.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>Étiquettes (séparées par des virgules)</span>
            <input value={tags} onChange={(e) => setTags(e.target.value)} autoComplete="off" />
          </label>
          <div className="field">
            <span>Photo (facultative, reste sur ton appareil)</span>
            {currentPhoto ? <img className="recipe-photo" src={currentPhoto} alt="Aperçu de la photo" /> : null}
            <input type="file" accept="image/*" aria-label="Choisir une photo" onChange={(e) => void onPhoto(e)} />
            {(recipe?.imageId && !removePhoto) || photo ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setPhoto(null);
                  setRemovePhoto(true);
                }}
              >
                Retirer la photo
              </button>
            ) : null}
          </div>
        </section>

        <section className="card stack" aria-labelledby="ingredients">
          <h2 id="ingredients">Ingrédients</h2>
          <ul className="stack">
            {rows.map((r, n) => (
              <li key={r.key} className="ing-row">
                <ItemPicker label={`Ingrédient ${n + 1}`} value={r.name} onChange={(name) => setRow(r.key, { name })} foods={foods ?? []} />
                <div className="qty-row">
                  <label className="field">
                    <span>Quantité</span>
                    <input inputMode="decimal" value={r.quantity} onChange={(e) => setRow(r.key, { quantity: e.target.value })} />
                  </label>
                  <label className="field">
                    <span>Unité</span>
                    <select value={r.unit} onChange={(e) => setRow(r.key, { unit: e.target.value })}>
                      <option value="">Sans unité</option>
                      {UNITS.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="field">
                  <span>Précision (facultative)</span>
                  <input value={r.note} onChange={(e) => setRow(r.key, { note: e.target.value })} autoComplete="off" />
                </label>
                <label className="choice">
                  <input type="checkbox" checked={r.optional} onChange={(e) => setRow(r.key, { optional: e.target.checked })} />
                  <span>Facultatif</span>
                </label>
                <button type="button" className="btn" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [newRow()]))}>
                  <Trash2 size={16} aria-hidden="true" /> Retirer l’ingrédient {n + 1}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="btn" onClick={() => setRows((rs) => [...rs, newRow()])}>
            <Plus size={16} aria-hidden="true" /> Ajouter un ingrédient
          </button>
        </section>

        <section className="card stack" aria-labelledby="etapes">
          <h2 id="etapes">Étapes</h2>
          <ol className="stack steps-edit">
            {steps.map((s, i) => (
              // L'index est la clé : les étapes sont de simples textes réordonnables.
              <li key={i}>
                <label className="field">
                  <span>Étape {i + 1}</span>
                  <textarea rows={3} value={s} onChange={(e) => setSteps((ss) => ss.map((x, j) => (j === i ? e.target.value : x)))} />
                </label>
                <div className="btn-row">
                  <button type="button" className="btn btn--icon" aria-label={`Monter l’étape ${i + 1}`} disabled={i === 0} onClick={() => moveStep(i, -1)}>
                    <ArrowUp aria-hidden="true" />
                  </button>
                  <button type="button" className="btn btn--icon" aria-label={`Descendre l’étape ${i + 1}`} disabled={i === steps.length - 1} onClick={() => moveStep(i, 1)}>
                    <ArrowDown aria-hidden="true" />
                  </button>
                  <button type="button" className="btn btn--icon" aria-label={`Supprimer l’étape ${i + 1}`} onClick={() => setSteps((ss) => (ss.length > 1 ? ss.filter((_, j) => j !== i) : ['']))}>
                    <Trash2 aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <button type="button" className="btn" onClick={() => setSteps((ss) => [...ss, ''])}>
            <Plus size={16} aria-hidden="true" /> Ajouter une étape
          </button>
        </section>

        <section className="card stack" aria-labelledby="regime">
          <h2 id="regime">Notes et régime</h2>
          <label className="field">
            <span>Notes (facultatives)</span>
            <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <fieldset className="field">
            <legend>Statut végétarien / vegan</legend>
            {(
              [
                ['calc', 'Calculé à partir des ingrédients'],
                ['vegan', 'Je déclare : vegan'],
                ['vegetarian', 'Je déclare : végétarien, pas vegan'],
                ['none', 'Je déclare : ni végétarien ni vegan'],
              ] as [Declared, string][]
            ).map(([value, label]) => (
              <label key={value} className="choice">
                <input type="radio" name="declared" checked={declared === value} onChange={() => setDeclared(value)} />
                <span>{label}</span>
              </label>
            ))}
            <p className="muted">Ta déclaration est affichée à part du statut calculé, qui reste toujours visible.</p>
          </fieldset>
        </section>

        <div className="btn-row">
          <button type="submit" className="btn btn--primary" disabled={saving}>
            Enregistrer la recette
          </button>
          <button type="button" className="btn" onClick={() => void navigate(recipe ? `/recettes/${recipe.id}` : '/recettes')}>
            Annuler
          </button>
        </div>
      </form>
    </>
  );
}
