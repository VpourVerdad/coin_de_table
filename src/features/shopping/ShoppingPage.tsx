import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ItemPicker, resolveRef } from '../../components/ItemPicker';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';
import {
  addShoppingItem,
  completeShoppingList,
  getOrCreateActiveList,
  moveItem,
  removeShoppingItem,
  setItemChecked,
  type Purchase,
} from '../../data/repositories/shopping';
import { useDb } from '../../db-context';
import type { ShoppingItem, ShoppingList, StockLot } from '../../domain/schemas';
import { progress } from '../../domain/shopping';
import { formatQuantity, UNITS } from '../../domain/units';
import { useFoodIndex, useFoods } from '../../hooks/useFoods';
import { useItemName } from '../../hooks/useItemName';

const ORIGIN_LABELS: Record<string, string> = { manuel: 'ajout manuel', saison: 'saison', 'stock-faible': 'stock faible', scan: 'scan', recette: 'recette', planning: 'planning' };

export function ShoppingPage() {
  const db = useDb();
  const foods = useFoods();
  const index = useFoodIndex();
  const nameOf = useItemName();
  const aisles = useLiveQuery(() => db.aisles.orderBy('order').toArray(), [db]);
  // Lecture seule : `null` = pas de liste active (la création se fait hors requête réactive).
  const list = useLiveQuery(async () => (await db.shoppingLists.where('status').equals('active').first()) ?? null, [db]);
  useEffect(() => {
    if (list === null) {
      getOrCreateActiveList(db).catch((e: unknown) => {
        // Base fermée pendant la création (changement d'écran, tests) : sans importance.
        if (!(e instanceof Error && e.name === 'DatabaseClosedError')) console.error(e);
      });
    }
  }, [db, list]);
  const items = useLiveQuery(
    async () => (list ? db.shoppingItems.where('listId').equals(list.id).toArray() : []),
    [db, list?.id],
  );
  const archives = useLiveQuery(() => db.shoppingLists.where('status').equals('completed').reverse().sortBy('completedAt'), [db]);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('g');
  const [aisleId, setAisleId] = useState('auto');
  const [error, setError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const byAisle = new Map<string, ShoppingItem[]>();
    for (const i of items ?? []) byAisle.set(i.aisleId, [...(byAisle.get(i.aisleId) ?? []), i]);
    for (const arr of byAisle.values()) arr.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    return byAisle;
  }, [items]);
  const stats = progress(items ?? []);

  async function add(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const ref = resolveRef(name, foods ?? []);
    if (!ref) return setError('Indique un article.');
    const q = quantity.trim() === '' ? undefined : Number(quantity.replace(',', '.'));
    if (q !== undefined && (!Number.isFinite(q) || q < 0)) return setError('La quantité doit être un nombre positif.');
    const aisle = aisleId !== 'auto' ? aisleId : ref.foodId ? (index.get(ref.foodId)?.aisleId ?? 'autres') : 'autres';
    await addShoppingItem(db, { ...ref, ...(q !== undefined ? { quantity: q } : {}), unit: q !== undefined ? unit : '', aisleId: aisle, origin: 'manuel' });
    setName('');
    setQuantity('');
  }

  return (
    <>
      <PageHeader title="Courses" subtitle="Ta liste, rayon par rayon" pose="courses" />
      <form onSubmit={(e) => void add(e)} className="card stack">
        <ItemPicker label="Article" value={name} onChange={setName} foods={foods ?? []} />
        <div className="qty-row">
          <label className="field">
            <span>Quantité (facultative)</span>
            <input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </label>
          <label className="field">
            <span>Unité</span>
            <select value={unit} onChange={(e) => setUnit(e.target.value)} disabled={quantity.trim() === ''}>
              {UNITS.map((u) => (
                <option key={u.id} value={u.id}>{u.label}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Rayon</span>
          <select value={aisleId} onChange={(e) => setAisleId(e.target.value)}>
            <option value="auto">Automatique</option>
            {(aisles ?? []).map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </label>
        {error ? <p className="notice notice--error" role="alert">{error}</p> : null}
        <button type="submit" className="btn btn--primary">Ajouter à la liste</button>
      </form>

      {result ? <p className="notice notice--ok" role="status">{result}</p> : null}

      {items === undefined || aisles === undefined ? (
        <StateView kind="loading" title="Chargement de la liste…" />
      ) : items.length === 0 ? (
        <StateView kind="empty" title="Liste vide" message="Ajoute un article ci-dessus, depuis la saison ou depuis « À racheter » du garde-manger." />
      ) : (
        <>
          <p role="status" aria-live="polite">
            <progress max={stats.total} value={stats.done} aria-label="Progression des courses" /> {stats.done} / {stats.total} article{stats.total > 1 ? 's' : ''}
          </p>
          {aisles
            .filter((a) => grouped.has(a.id))
            .map((a) => (
              <section key={a.id} aria-labelledby={`rayon-${a.id}`}>
                <h2 id={`rayon-${a.id}`}>{a.name}</h2>
                <ul className="stack">
                  {(grouped.get(a.id) ?? []).map((it, i, arr) => (
                    <li key={it.id} className="shop-item">
                      <label className="shop-item__check">
                        <input type="checkbox" checked={it.checked} onChange={(e) => void setItemChecked(db, it.id, e.target.checked)} />
                        <span className={it.checked ? 'shop-item__done' : undefined}>
                          <strong>{nameOf(it)}</strong>
                          {it.quantity !== undefined ? ` · ${formatQuantity(it.quantity, it.unit)}` : ''}
                          <span className="muted small shop-item__meta">
                            {it.origins.map((o) => ORIGIN_LABELS[o] ?? o).join(', ')}
                            {it.note ? ` · ${it.note}` : ''}
                          </span>
                        </span>
                      </label>
                      <div className="shop-item__actions">
                        <button type="button" className="btn btn--icon" aria-label={`Monter ${nameOf(it)}`} disabled={i === 0} onClick={() => void moveItem(db, it.id, -1)}>
                          <ArrowUp aria-hidden="true" />
                        </button>
                        <button type="button" className="btn btn--icon" aria-label={`Descendre ${nameOf(it)}`} disabled={i === arr.length - 1} onClick={() => void moveItem(db, it.id, 1)}>
                          <ArrowDown aria-hidden="true" />
                        </button>
                        <button type="button" className="btn btn--icon" aria-label={`Supprimer ${nameOf(it)}`} onClick={() => void removeShoppingItem(db, it.id)}>
                          <Trash2 aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={() => setFinishing(true)} disabled={stats.done === 0}>
              Terminer les courses
            </button>
          </div>
        </>
      )}

      {finishing && list && items ? (
        <FinishPanel
          listId={list.id}
          items={items}
          nameOf={nameOf}
          onCancel={() => setFinishing(false)}
          onDone={(msg) => {
            setFinishing(false);
            setResult(msg);
          }}
        />
      ) : null}

      {archives && archives.length > 0 ? (
        <section aria-labelledby="archives">
          <h2 id="archives">Courses terminées</h2>
          <ul className="stack">
            {archives.map((l) => (
              <ArchiveRow key={l.id} list={l} nameOf={nameOf} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function ArchiveRow({ list, nameOf }: { list: ShoppingList; nameOf: (ref: ShoppingItem) => string }) {
  const db = useDb();
  const items = useLiveQuery(() => db.shoppingItems.where('listId').equals(list.id).toArray(), [db, list.id]);
  const bought = (items ?? []).filter((i) => i.checked);
  const date = list.completedAt
    ? new Date(list.completedAt).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full' })
    : 'Date inconnue';
  return (
    <li>
      <details className="card">
        <summary>
          {date} · {bought.length} article{bought.length > 1 ? 's' : ''} acheté{bought.length > 1 ? 's' : ''}
        </summary>
        {bought.length === 0 ? (
          <p className="muted">Aucun article coché.</p>
        ) : (
          <ul>
            {bought.map((i) => (
              <li key={i.id}>
                {nameOf(i)}
                {i.quantity !== undefined ? ` · ${formatQuantity(i.quantity, i.unit)}` : ''}
              </li>
            ))}
          </ul>
        )}
      </details>
    </li>
  );
}

interface FinishProps {
  listId: string;
  items: ShoppingItem[];
  nameOf: (ref: ShoppingItem) => string;
  onCancel: () => void;
  onDone: (message: string) => void;
}

function FinishPanel({ listId, items, nameOf, onCancel, onDone }: FinishProps) {
  const db = useDb();
  const checked = items.filter((i) => i.checked);
  const rest = items.length - checked.length;
  // Un identifiant par ouverture du panneau : un double clic ne peut pas transférer deux fois.
  const operationId = useRef(crypto.randomUUID());
  const [rows, setRows] = useState(() =>
    Object.fromEntries(
      checked.map((i) => [
        i.id,
        {
          quantity: i.quantity !== undefined ? String(i.quantity) : '',
          unit: i.unit || 'g',
          location: (i.aisleId === 'frais' || i.aisleId === 'fruits-legumes' ? 'frigo' : i.aisleId === 'surgeles' ? 'congelateur' : 'placard') as StockLot['location'],
        },
      ]),
    ),
  );
  const [carryOver, setCarryOver] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setError(null);
    const purchases: Purchase[] = [];
    for (const it of checked) {
      const r = rows[it.id];
      if (!r) continue;
      const q = r.quantity.trim() === '' ? null : Number(r.quantity.replace(',', '.'));
      if (q !== null && (!Number.isFinite(q) || q < 0)) return setError(`Quantité invalide pour ${nameOf(it)}.`);
      purchases.push({ itemId: it.id, quantity: q, unit: r.unit, location: r.location });
    }
    setBusy(true);
    const res = await completeShoppingList(db, listId, purchases, { operationId: operationId.current, carryOver });
    onDone(
      res.alreadyApplied
        ? 'Ces courses étaient déjà terminées : rien n’a été ajouté une seconde fois.'
        : `${res.transferred} article${res.transferred > 1 ? 's' : ''} ajouté${res.transferred > 1 ? 's' : ''} au garde-manger.`,
    );
  }

  return (
    <section className="card" role="dialog" aria-labelledby="fin-courses" aria-modal="false">
      <h2 id="fin-courses">Terminer les courses</h2>
      <p className="muted">Vérifie les quantités réellement achetées avant de les ranger dans le garde-manger.</p>
      <ul className="stack">
        {checked.map((it) => {
          const r = rows[it.id];
          if (!r) return null;
          const set = (patch: Partial<typeof r>) => setRows((all) => ({ ...all, [it.id]: { ...r, ...patch } }));
          return (
            <li key={it.id} className="stack">
              <strong>{nameOf(it)}</strong>
              <div className="qty-row">
                <label className="field">
                  <span>Quantité achetée (vide = présent)</span>
                  <input inputMode="decimal" value={r.quantity} onChange={(e) => set({ quantity: e.target.value })} />
                </label>
                <label className="field">
                  <span>Unité</span>
                  <select value={r.unit} onChange={(e) => set({ unit: e.target.value })}>
                    {UNITS.map((u) => (
                      <option key={u.id} value={u.id}>{u.label}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="field">
                <span>Emplacement</span>
                <select value={r.location} onChange={(e) => set({ location: e.target.value as StockLot['location'] })}>
                  <option value="placard">Placard</option>
                  <option value="frigo">Frigo</option>
                  <option value="congelateur">Congélateur</option>
                  <option value="autres">Autres</option>
                </select>
              </label>
            </li>
          );
        })}
      </ul>
      {rest > 0 ? (
        <label className="choice">
          <input type="checkbox" checked={carryOver} onChange={(e) => setCarryOver(e.target.checked)} />
          <span>Reporter les {rest} article{rest > 1 ? 's' : ''} non coché{rest > 1 ? 's' : ''} sur la prochaine liste (sinon ils sont abandonnés)</span>
        </label>
      ) : null}
      {error ? <p className="notice notice--error" role="alert">{error}</p> : null}
      <div className="btn-row">
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void confirm()}>
          Ranger dans le garde-manger
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>Annuler</button>
      </div>
    </section>
  );
}
