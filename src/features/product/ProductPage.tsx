import { useLiveQuery } from 'dexie-react-hooks';
import { Heart, Package, RefreshCw, ShoppingBasket } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DietBadge } from '../../components/DietBadge';
import { FoodImage } from '../../components/FoodImage';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';
import {
  clearOverride,
  createLocalProduct,
  loadProduct,
  setOverride,
  toggleFavoriteProduct,
  type LoadResult,
} from '../../data/repositories/products';
import { addShoppingItem } from '../../data/repositories/shopping';
import { addLot } from '../../data/repositories/stock';
import { useDb } from '../../db-context';
import { compatibilityWith, effectiveAssessment } from '../../domain/diet/analyze';
import { validateGtin } from '../../domain/gtin';
import type { DietOverride, Product, StockLot, Ternary } from '../../domain/schemas';
import { UNITS } from '../../domain/units';
import { useSettings } from '../../hooks/useSettings';
import { resizeImage } from '../../services/image/resize';
import { useOffClient } from '../../services/off/context';

const dateFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long' });
const TERNARY: { id: Ternary; label: string }[] = [
  { id: 'YES', label: 'Oui' },
  { id: 'NO', label: 'Non' },
  { id: 'UNKNOWN', label: 'Je ne sais pas' },
];
const SOURCES: { id: DietOverride['sourceKind']; label: string }[] = [
  { id: 'label', label: 'Étiquette' },
  { id: 'manufacturer', label: 'Fabricant' },
  { id: 'certification', label: 'Certification' },
  { id: 'personal', label: 'Avis personnel' },
];

export function ProductPage() {
  const { gtin: raw = '' } = useParams();
  const valid = validateGtin(raw);
  if (!valid.ok) {
    return (
      <StateView
        kind="error"
        title="Code-barres invalide"
        message={valid.reason}
        action={<Link className="btn" to="/scanner">Retour au scanner</Link>}
      />
    );
  }
  return <ProductLoader key={valid.gtin} gtin={valid.gtin} />;
}

function ProductLoader({ gtin }: { gtin: string }) {
  const db = useDb();
  const client = useOffClient();
  const [result, setResult] = useState<LoadResult | 'loading'>('loading');
  const [refreshing, setRefreshing] = useState(false);

  const toResult = useCallback(
    (promise: Promise<LoadResult>, signal?: AbortSignal) =>
      promise
        .then((r) => {
          if (!signal?.aborted) setResult(r);
        })
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === 'AbortError') return;
          if (!signal?.aborted) setResult({ status: 'error', reason: 'network', message: 'Chargement impossible.' });
        }),
    [],
  );
  const load = useCallback((force: boolean) => toResult(loadProduct(db, client, gtin, { force })), [db, client, gtin, toResult]);

  useEffect(() => {
    const controller = new AbortController();
    void toResult(loadProduct(db, client, gtin, { signal: controller.signal }), controller.signal);
    return () => controller.abort();
  }, [db, client, gtin, toResult]);

  if (result === 'loading') return <StateView kind="loading" title="Recherche du produit…" message="Ouverture de la fiche et interrogation d’Open Food Facts." />;
  if (result.status === 'not_found') return <UnknownProduct gtin={gtin} onCreated={() => void load(false)} />;
  if (result.status === 'error') {
    return (
      <StateView
        kind={result.reason === 'network' ? 'offline' : 'error'}
        title="Produit indisponible"
        message={`${result.message} Tu peux réessayer, ou créer la fiche toi-même.`}
        action={
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={() => { setResult('loading'); void load(false); }}>Réessayer</button>
            <Link className="btn" to="/scanner">Retour</Link>
          </div>
        }
      />
    );
  }
  const notice = result.status === 'stale' ? result.message : null;
  return (
    <ProductView
      product={result.product}
      notice={notice}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load(true);
        setRefreshing(false);
      }}
    />
  );
}

function UnknownProduct({ gtin, onCreated }: { gtin: string; onCreated: () => void }) {
  const db = useDb();
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [ingredients, setIngredients] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Donne un nom au produit.');
    let imageId: string | undefined;
    if (photo) {
      const blob = await resizeImage(photo);
      if (blob) {
        imageId = crypto.randomUUID();
        await db.media.put({ id: imageId, blob, mime: blob.type || 'image/jpeg', attribution: 'Photo personnelle' });
      }
    }
    await createLocalProduct(db, { gtin, name, brand, ingredientsText: ingredients, ...(imageId ? { imageId } : {}) });
    onCreated();
  }

  return (
    <>
      <PageHeader title="Produit inconnu" subtitle={`Code ${gtin}`} pose="vigilance" />
      <p>Ce code n’est pas dans Open Food Facts. Tu peux créer la fiche sur ton appareil ; son statut reste « à vérifier » tant que tu ne le précises pas.</p>
      <form className="card stack" onSubmit={(e) => void submit(e)} noValidate>
        <label className="field">
          <span>Nom du produit</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Marque (facultative)</span>
          <input value={brand} onChange={(e) => setBrand(e.target.value)} />
        </label>
        <label className="field">
          <span>Ingrédients (facultatif, recopiés de l’étiquette)</span>
          <textarea rows={4} value={ingredients} onChange={(e) => setIngredients(e.target.value)} />
        </label>
        <label className="field">
          <span>Photo (facultative, gardée sur l’appareil)</span>
          <input type="file" accept="image/*" capture="environment" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
        </label>
        {error ? <p className="notice notice--error" role="alert">{error}</p> : null}
        <button type="submit" className="btn btn--primary">Créer la fiche</button>
      </form>
      <Link className="btn" to="/scanner">Retour au scanner</Link>
    </>
  );
}

function LocalImage({ imageId }: { imageId: string }) {
  const db = useDb();
  const media = useLiveQuery(() => db.media.get(imageId), [db, imageId]);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!media?.blob) return;
    // Petite image locale : URL de données (pas d'URL d'objet à libérer).
    const reader = new FileReader();
    reader.onload = () => setUrl(typeof reader.result === 'string' ? reader.result : null);
    reader.readAsDataURL(media.blob);
    return () => {
      reader.onload = null;
    };
  }, [media]);
  return url ? <img className="product-image" src={url} alt="Photo du produit" width={160} height={160} /> : null;
}

function ProductView({ product, notice, refreshing, onRefresh }: { product: Product; notice: string | null; refreshing: boolean; onRefresh: () => Promise<void> }) {
  const db = useDb();
  const settings = useSettings();
  const override = useLiveQuery(() => db.dietOverrides.get(product.gtin), [db, product.gtin]);
  const [imageFailed, setImageFailed] = useState(false);
  const effective = effectiveAssessment(product.analysis, override);
  const pref = settings?.dietPreference ?? 'vegetarian';
  const compat = compatibilityWith(effective.assessment, pref);
  const prefLabel = pref === 'vegan' ? 'vegan' : 'végétarienne';
  const favorite = (settings?.favoriteGtins ?? []).includes(product.gtin);

  return (
    <>
      <PageHeader title={product.name} subtitle={[product.brand, product.quantity].filter(Boolean).join(' · ') || `Code ${product.gtin}`} />
      {notice ? <p className="notice" role="status">Données conservées sur l’appareil{product.fetchedAt ? ` (${dateFmt.format(new Date(product.fetchedAt))})` : ''} : {notice}</p> : null}

      <section className="card" aria-labelledby="statut-titre">
        <div className="product-top">
          {product.imageId ? (
            <LocalImage imageId={product.imageId} />
          ) : product.imageUrl && !imageFailed ? (
            <img className="product-image" src={product.imageUrl} alt="" width={160} height={160} referrerPolicy="no-referrer" onError={() => setImageFailed(true)} />
          ) : (
            <FoodImage category="autres" size={120} />
          )}
          <div className="stack">
            <h2 id="statut-titre">{effective.usesOverride ? 'Votre classification' : 'Statut'}</h2>
            <DietBadge assessment={effective.assessment} large />
            <p className={`compat compat--${compat}`} role="status">
              {compat === 'yes' ? `Compatible avec ta préférence ${prefLabel}.` : compat === 'no' ? `Non compatible avec ta préférence ${prefLabel}.` : `À vérifier pour ta préférence ${prefLabel}.`}
            </p>
          </div>
        </div>
        {effective.usesOverride && override ? (
          <div className="stack">
            <p className="small">
              Motif : {override.reason} · Source : {SOURCES.find((s) => s.id === override.sourceKind)?.label} · {dateFmt.format(new Date(override.updatedAt))}
              {override.note ? ` · ${override.note}` : ''}
            </p>
            <p className="small">Analyse automatique : <DietBadge assessment={product.analysis} /></p>
            {effective.warning ? <p className="notice notice--error" role="alert">{effective.warning}</p> : null}
            <button type="button" className="btn" onClick={() => void clearOverride(db, product.gtin)}>Réinitialiser ma classification</button>
          </div>
        ) : null}
      </section>

      <section className="card" aria-labelledby="pourquoi">
        <h2 id="pourquoi">Pourquoi ce statut ?</h2>
        {product.analysis.evidence.length === 0 ? (
          <p className="muted">Rien de particulier n’a été repéré. Ce n’est pas une preuve : vérifie l’étiquette.</p>
        ) : (
          <ul className="evidence">
            {product.analysis.evidence.map((e, i) => (
              <li key={i} className={`evidence--${e.kind}`}>{e.text}</li>
            ))}
          </ul>
        )}
        <p className="muted small">
          {product.analysis.source}, le {dateFmt.format(new Date(product.analysis.assessedAt))}. Règles {product.rulesVersion}, non exhaustives : un statut n’est pas une certification.
        </p>
      </section>

      <section className="card" aria-labelledby="ingredients">
        <h2 id="ingredients">Ingrédients</h2>
        <p>{product.ingredientsText ?? 'Liste non renseignée.'}</p>
      </section>

      <section className="card" aria-labelledby="allergenes">
        <h2 id="allergenes">Traces et allergènes</h2>
        <p className="small">Distincts du statut végétarien / vegan. Indications de l’étiquette, sans promesse de sécurité allergique.</p>
        <p><strong>Allergènes :</strong> {product.allergens && product.allergens.length > 0 ? product.allergens.map(tag).join(', ') : 'aucun signalé'}</p>
        <p><strong>Traces possibles :</strong> {product.traces && product.traces.length > 0 ? product.traces.map(tag).join(', ') : 'aucune signalée'}</p>
      </section>

      <div className="btn-row">
        <button type="button" className="btn" aria-pressed={favorite} onClick={() => void toggleFavoriteProduct(db, product.gtin)}>
          <Heart size={18} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true" /> {favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
        </button>
        {product.local ? null : (
          <button type="button" className="btn" onClick={() => void onRefresh()} disabled={refreshing}>
            <RefreshCw size={18} aria-hidden="true" /> {refreshing ? 'Actualisation…' : 'Actualiser'}
          </button>
        )}
      </div>

      <OverrideForm product={product} current={override} />
      <AddForm product={product} />

      <p className="muted small">
        {product.local ? 'Fiche créée sur cet appareil.' : (
          <>
            Données : Open Food Facts (base sous licence ODbL, contenus sous licence DbCL, images sous licence CC BY-SA), mises à jour {product.fetchedAt ? `le ${dateFmt.format(new Date(product.fetchedAt))}` : ''}.{' '}
            <a href={`https://world.openfoodfacts.org/product/${product.gtin}`} target="_blank" rel="noreferrer">Voir la fiche d’origine</a>
          </>
        )}
      </p>
    </>
  );
}

const tag = (t: string) => t.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ');

function OverrideForm({ product, current }: { product: Product; current: DietOverride | undefined }) {
  const db = useDb();
  const [vegetarian, setVegetarian] = useState<Ternary>(current?.assessment.vegetarian ?? product.analysis.vegetarian);
  const [vegan, setVegan] = useState<Ternary>(current?.assessment.vegan ?? product.analysis.vegan);
  const [reason, setReason] = useState(current?.reason ?? '');
  const [sourceKind, setSourceKind] = useState<DietOverride['sourceKind']>(current?.sourceKind ?? 'label');
  const [note, setNote] = useState(current?.note ?? '');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return setError('Indique le motif de ta correction.');
    if (vegetarian === 'NO' && vegan !== 'NO') return setError('Un produit non végétarien est forcément non vegan.');
    if (vegan === 'YES' && vegetarian !== 'YES') return setError('Un produit vegan est forcément végétarien.');
    setError(null);
    await setOverride(db, product.gtin, { vegetarian, vegan, reason, sourceKind, ...(note.trim() ? { note } : {}) });
  }

  return (
    <details className="card">
      <summary>Corriger la classification</summary>
      <form className="stack" onSubmit={(e) => void submit(e)} noValidate>
        <p className="muted small">Ta correction est enregistrée à part sur cet appareil : l’analyse automatique n’est pas modifiée et rien n’est envoyé à Open Food Facts.</p>
        <fieldset className="field">
          <legend>Végétarien ?</legend>
          {TERNARY.map((t) => (
            <label key={t.id} className="choice"><input type="radio" name="veg" checked={vegetarian === t.id} onChange={() => setVegetarian(t.id)} /><span>{t.label}</span></label>
          ))}
        </fieldset>
        <fieldset className="field">
          <legend>Vegan ?</legend>
          {TERNARY.map((t) => (
            <label key={t.id} className="choice"><input type="radio" name="vegan" checked={vegan === t.id} onChange={() => setVegan(t.id)} /><span>{t.label}</span></label>
          ))}
        </fieldset>
        <label className="field">
          <span>Motif</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <label className="field">
          <span>Source</span>
          <select value={sourceKind} onChange={(e) => setSourceKind(e.target.value as DietOverride['sourceKind'])}>
            {SOURCES.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Note (facultative)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {error ? <p className="notice notice--error" role="alert">{error}</p> : null}
        <button type="submit" className="btn btn--primary">Enregistrer ma classification</button>
      </form>
    </details>
  );
}

function AddForm({ product }: { product: Product }) {
  const db = useDb();
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('g');
  const [location, setLocation] = useState<StockLot['location']>('placard');
  const [message, setMessage] = useState<string | null>(null);
  const qty = quantity.trim() === '' ? undefined : Number(quantity.replace(',', '.'));
  const invalid = qty !== undefined && (!Number.isFinite(qty) || qty < 0);

  async function toStock() {
    if (invalid) return;
    await addLot(db, { gtin: product.gtin, location, quantity: qty ?? null, unit: qty !== undefined ? unit : '' });
    setMessage('Ajouté au garde-manger.');
  }
  async function toShopping() {
    if (invalid) return;
    await addShoppingItem(db, { gtin: product.gtin, ...(qty !== undefined ? { quantity: qty } : {}), unit: qty !== undefined ? unit : '', aisleId: 'epicerie', origin: 'scan' });
    setMessage('Ajouté aux courses.');
  }

  return (
    <section className="card" aria-labelledby="ajouter-produit">
      <h2 id="ajouter-produit">Ajouter</h2>
      <div className="qty-row">
        <label className="field">
          <span>Quantité (facultative)</span>
          <input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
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
      <label className="field">
        <span>Emplacement</span>
        <select value={location} onChange={(e) => setLocation(e.target.value as StockLot['location'])}>
          <option value="placard">Placard</option>
          <option value="frigo">Frigo</option>
          <option value="congelateur">Congélateur</option>
          <option value="autres">Autres</option>
        </select>
      </label>
      {invalid ? <p className="notice notice--error" role="alert">La quantité doit être un nombre positif.</p> : null}
      <div className="btn-row">
        <button type="button" className="btn btn--primary" onClick={() => void toStock()} disabled={invalid}>
          <Package size={18} aria-hidden="true" /> Au garde-manger
        </button>
        <button type="button" className="btn" onClick={() => void toShopping()} disabled={invalid}>
          <ShoppingBasket size={18} aria-hidden="true" /> Aux courses
        </button>
      </div>
      {message ? <p className="notice notice--ok" role="status">{message}</p> : null}
    </section>
  );
}
