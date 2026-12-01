import { useLiveQuery } from 'dexie-react-hooks';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { ItemPicker, resolveRef } from '../../components/ItemPicker';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';
import { addLowStockToList } from '../../data/repositories/shopping';
import {
  addLot,
  adjustLot,
  consumeLot,
  deleteLot,
  discardLot,
  lotHistory,
  setLotPresence,
  setLotQuantity,
} from '../../data/repositories/stock';
import { useDb } from '../../db-context';
import { toLocalDate } from '../../domain/dates';
import type { StockLot } from '../../domain/schemas';
import { normalizeText } from '../../domain/season';
import { groupLots, isExpiringSoon, levelOf, needsRebuy, StockError, type StockGroup, type StockLevel } from '../../domain/stock';
import { formatQuantity, unitDef, UNITS } from '../../domain/units';
import { useFoodIndex, useFoods } from '../../hooks/useFoods';
import { useItemName } from '../../hooks/useItemName';

const LOCATIONS: { id: StockLot['location'] | 'all'; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'placard', label: 'Placard' },
  { id: 'frigo', label: 'Frigo' },
  { id: 'congelateur', label: 'Congélateur' },
  { id: 'autres', label: 'Autres' },
];
const LEVEL_LABELS: Record<StockLevel, string> = { available: 'Disponible', low: 'Faible', empty: 'Épuisé' };
type View = 'inventaire' | 'racheter';
type LevelFilter = 'all' | StockLevel | 'expiring';

export function StockPage() {
  const db = useDb();
  const foods = useFoods();
  const index = useFoodIndex();
  const nameOf = useItemName();
  const lots = useLiveQuery(() => db.stockLots.toArray(), [db]);
  const [view, setView] = useState<View>('inventaire');
  const [location, setLocation] = useState<StockLot['location'] | 'all'>('all');
  const [level, setLevel] = useState<LevelFilter>('all');
  const [text, setText] = useState('');
  const [sort, setSort] = useState<'nom' | 'date'>('nom');
  const [message, setMessage] = useState<string | null>(null);
  const today = toLocalDate(new Date());

  const groups = useMemo(() => {
    if (!lots) return [];
    const needle = normalizeText(text);
    const inLocation = lots.filter((l) => location === 'all' || l.location === location);
    return groupLots(inLocation)
      .map((g) => ({ g, name: nameOf(g.lots[0] ?? {}) }))
      .filter(({ g, name }) => {
        if (needle && !normalizeText(name).includes(needle)) return false;
        if (view === 'racheter') return needsRebuy(g);
        if (level === 'expiring') return g.lots.some((l) => l.present && isExpiringSoon(l, today));
        return level === 'all' || levelOf(g) === level;
      })
      .sort((a, b) => {
        if (sort === 'date') {
          const da = a.g.lots.map((l) => l.expiryDate).filter(Boolean).sort()[0] ?? '9999';
          const db2 = b.g.lots.map((l) => l.expiryDate).filter(Boolean).sort()[0] ?? '9999';
          if (da !== db2) return da.localeCompare(db2);
        }
        return a.name.localeCompare(b.name, 'fr');
      });
    // nameOf dépend de l'index des aliments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lots, index, text, location, level, view, sort, today]);

  async function addToShopping() {
    const result = await addLowStockToList(db, (ref) => (ref.foodId ? (index.get(ref.foodId)?.aisleId ?? 'autres') : 'autres'));
    setMessage(
      result.added === 0 && result.skipped === 0
        ? 'Rien à racheter.'
        : `${result.added} ajouté${result.added > 1 ? 's' : ''} aux courses, ${result.skipped} déjà sur la liste.`,
    );
  }

  return (
    <>
      <PageHeader title="Garde-manger" subtitle="Ce qu’il y a chez toi" pose="courses" />
      <div className="tabs" role="group" aria-label="Vue">
        <button type="button" className="chip chip--button" aria-pressed={view === 'inventaire'} onClick={() => setView('inventaire')}>
          Inventaire
        </button>
        <button type="button" className="chip chip--button" aria-pressed={view === 'racheter'} onClick={() => setView('racheter')}>
          À racheter
        </button>
      </div>

      <AddLotForm foods={foods ?? []} onAdded={(n) => setMessage(`${n} ajouté au garde-manger.`)} />
      {message ? <p className="notice notice--ok" role="status">{message}</p> : null}

      <label className="field">
        <span>Rechercher</span>
        <input type="search" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="chips" role="group" aria-label="Zone">
        {LOCATIONS.map((l) => (
          <button key={l.id} type="button" className="chip chip--button" aria-pressed={location === l.id} onClick={() => setLocation(l.id)}>
            {l.label}
          </button>
        ))}
      </div>
      {view === 'inventaire' ? (
        <div className="qty-row">
          <label className="field">
            <span>Filtre</span>
            <select value={level} onChange={(e) => setLevel(e.target.value as LevelFilter)}>
              <option value="all">Tous</option>
              <option value="available">Disponible</option>
              <option value="low">Faible</option>
              <option value="empty">Épuisé</option>
              <option value="expiring">Date proche</option>
            </select>
          </label>
          <label className="field">
            <span>Tri</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as 'nom' | 'date')}>
              <option value="nom">Nom</option>
              <option value="date">Date proche</option>
            </select>
          </label>
        </div>
      ) : (
        <div className="btn-row">
          <button type="button" className="btn btn--primary" onClick={() => void addToShopping()}>
            Ajouter aux courses
          </button>
        </div>
      )}

      {lots === undefined ? (
        <StateView kind="loading" title="Chargement du garde-manger…" />
      ) : groups.length === 0 ? (
        <StateView
          kind="empty"
          pose={null}
          title={view === 'racheter' ? 'Rien à racheter' : 'Garde-manger vide'}
          message={
            view === 'racheter'
              ? 'Aucun produit n’est absent ou sous son seuil.'
              : 'Ajoute un premier produit avec le formulaire ci-dessus, depuis la saison ou à la fin de tes courses.'
          }
        />
      ) : (
        <ul className="stack">
          {groups.map(({ g, name }) => (
            <GroupCard key={g.key} group={g} name={name} today={today} />
          ))}
        </ul>
      )}
      <p className="muted small">
        DLC et DDM sont indicatives : elles ne garantissent pas qu’un produit soit encore consommable.
      </p>
    </>
  );
}

function AddLotForm({ foods, onAdded }: { foods: Parameters<typeof resolveRef>[1]; onAdded: (name: string) => void }) {
  const db = useDb();
  const [name, setName] = useState('');
  const [simple, setSimple] = useState(false);
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('g');
  const [location, setLocation] = useState<StockLot['location']>('placard');
  const [threshold, setThreshold] = useState('');
  const [expiry, setExpiry] = useState('');
  const [expiryType, setExpiryType] = useState<'DLC' | 'DDM'>('DLC');
  const [error, setError] = useState<string | null>(null);

  const parse = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(',', '.')));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const ref = resolveRef(name, foods);
    if (!ref) return setError('Indique un produit.');
    const q = simple ? null : parse(quantity);
    if (q === undefined) return setError('Indique une quantité, ou coche « présent / absent ».');
    const t = parse(threshold);
    if ((q !== null && (!Number.isFinite(q) || q < 0)) || (t !== undefined && (!Number.isFinite(t) || t < 0))) {
      return setError('Les quantités doivent être des nombres positifs.');
    }
    await addLot(db, {
      ...ref,
      location,
      quantity: q,
      unit: q === null ? '' : unit,
      ...(t !== undefined && q !== null ? { threshold: t } : {}),
      ...(expiry ? { expiryDate: expiry, expiryType } : {}),
      acquiredAt: toLocalDate(new Date()),
    });
    onAdded(name.trim());
    setName('');
    setQuantity('');
    setThreshold('');
    setExpiry('');
  }

  return (
    <details className="card">
      <summary>Ajouter un produit</summary>
      <form onSubmit={(e) => void submit(e)} className="stack">
        <ItemPicker label="Produit" value={name} onChange={setName} foods={foods} />
        <label className="choice">
          <input type="checkbox" checked={simple} onChange={(e) => setSimple(e.target.checked)} />
          <span>Je ne connais pas la quantité (présent / absent)</span>
        </label>
        {simple ? null : (
          <div className="qty-row">
            <label className="field">
              <span>Quantité</span>
              <input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </label>
            <label className="field">
              <span>Unité</span>
              <select value={unit} onChange={(e) => setUnit(e.target.value)}>
                {UNITS.map((u) => (
                  <option key={u.id} value={u.id}>{u.label}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        <label className="field">
          <span>Emplacement</span>
          <select value={location} onChange={(e) => setLocation(e.target.value as StockLot['location'])}>
            <option value="placard">Placard</option>
            <option value="frigo">Frigo</option>
            <option value="congelateur">Congélateur</option>
            <option value="autres">Autres</option>
          </select>
        </label>
        {simple ? null : (
          <label className="field">
            <span>Seuil de réapprovisionnement (facultatif, même unité)</span>
            <input inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </label>
        )}
        <div className="qty-row">
          <label className="field">
            <span>Date limite (facultative)</span>
            <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </label>
          <label className="field">
            <span>Type</span>
            <select value={expiryType} onChange={(e) => setExpiryType(e.target.value as 'DLC' | 'DDM')} disabled={!expiry}>
              <option value="DLC">DLC (à consommer jusqu’au)</option>
              <option value="DDM">DDM (à consommer de préférence avant)</option>
            </select>
          </label>
        </div>
        {error ? <p className="notice notice--error" role="alert">{error}</p> : null}
        <button type="submit" className="btn btn--primary">Ajouter</button>
      </form>
    </details>
  );
}

function GroupCard({ group, name, today }: { group: StockGroup; name: string; today: string }) {
  const lvl = levelOf(group);
  const total = group.dimension === 'none' ? null : formatQuantity(group.quantity, group.unit);
  return (
    <li className="card stock-card">
      <div className="stock-card__head">
        <h2>{name}</h2>
        <span className={`badge badge--level-${lvl}`}>{LEVEL_LABELS[lvl]}</span>
      </div>
      <p className="muted">
        {group.hasUnknownPresent ? 'Présent, quantité inconnue' : total ?? ''}
        {group.hasUnknownPresent && group.quantity > 0 ? ` + ${total}` : ''}
        {group.threshold !== undefined ? ` · seuil ${formatQuantity(group.threshold, group.unit)}` : ''}
      </p>
      <ul className="stack">
        {group.lots.map((lot) => (
          <LotRow key={lot.id} lot={lot} today={today} />
        ))}
      </ul>
    </li>
  );
}

const PLACES: Record<StockLot['location'], string> = { placard: 'Placard', frigo: 'Frigo', congelateur: 'Congélateur', autres: 'Autres' };

function LotRow({ lot, today }: { lot: StockLot; today: string }) {
  const db = useDb();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [value, setValue] = useState('');
  const [history, setHistory] = useState<Awaited<ReturnType<typeof lotHistory>> | null>(null);
  const unknown = lot.quantity === null;
  const step = unitDef(lot.unit).step;

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof StockError ? e.message : 'Action impossible.');
    }
  }

  return (
    <li className="lot">
      <div className="lot__line">
        <span>
          <strong>{unknown ? (lot.present ? 'Présent' : 'Absent') : formatQuantity(lot.quantity ?? 0, lot.unit)}</strong>
          {' · '}
          {PLACES[lot.location]}
          {lot.expiryDate ? (
            <>
              {' · '}
              {lot.expiryType ?? 'Date'} {lot.expiryDate}
              {lot.present && isExpiringSoon(lot, today) ? <span className="badge badge--warn"> proche</span> : null}
            </>
          ) : null}
        </span>
      </div>
      <div className="btn-row">
        {unknown ? (
          <button type="button" className="btn" onClick={() => void run(() => setLotPresence(db, lot.id, !lot.present))}>
            {lot.present ? 'Marquer absent' : 'Marquer présent'}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="btn btn--icon"
              aria-label={`Retirer ${step} ${lot.unit}`}
              onClick={() => void run(() => adjustLot(db, lot.id, -step, 'retrait'))}
            >
              <Minus aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn btn--icon"
              aria-label={`Ajouter ${step} ${lot.unit}`}
              onClick={() => void run(() => adjustLot(db, lot.id, step, 'ajout'))}
            >
              <Plus aria-hidden="true" />
            </button>
          </>
        )}
        <button type="button" className="btn" onClick={() => void run(() => consumeLot(db, lot.id))} disabled={!lot.present}>
          Consommé
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const reason = window.prompt('Raison (facultative) ?') ?? undefined;
            void run(() => discardLot(db, lot.id, reason?.trim() || undefined));
          }}
          disabled={!lot.present}
        >
          Jeter
        </button>
        {!unknown ? (
          <button type="button" className="btn" onClick={() => { setEditing((v) => !v); setValue(String(lot.quantity ?? 0)); }}>
            Corriger
          </button>
        ) : null}
        <button type="button" className="btn" onClick={() => setConfirmDelete((v) => !v)} aria-expanded={confirmDelete}>
          <Trash2 size={16} aria-hidden="true" /> Supprimer
        </button>
        <button
          type="button"
          className="btn"
          aria-expanded={history !== null}
          onClick={async () => setHistory(history ? null : await lotHistory(db, lot.id))}
        >
          Historique
        </button>
      </div>
      {confirmDelete ? (
        <div className="notice notice--confirm" role="group" aria-label="Confirmer la suppression">
          <p>Supprimer ce lot et son historique ? Cette action est définitive.</p>
          <div className="btn-row">
            <button type="button" className="btn btn--danger" onClick={() => void run(() => deleteLot(db, lot.id))}>
              Oui, supprimer
            </button>
            <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>
              Annuler
            </button>
          </div>
        </div>
      ) : null}
      {editing ? (
        <form
          className="qty-row"
          onSubmit={(e) => {
            e.preventDefault();
            const q = Number(value.replace(',', '.'));
            void run(async () => {
              await setLotQuantity(db, lot.id, q);
              setEditing(false);
            });
          }}
        >
          <label className="field">
            <span>Quantité réelle ({unitDef(lot.unit).label})</span>
            <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
          <button type="submit" className="btn btn--primary">Enregistrer</button>
        </form>
      ) : null}
      {error ? <p className="notice notice--error" role="alert">{error}</p> : null}
      {history ? (
        <ol className="history" aria-label="Historique des mouvements">
          {history.length === 0 ? <li>Aucun mouvement.</li> : null}
          {history.map((m) => (
            <li key={m.id}>
              {new Date(m.createdAt).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })} : {m.reason}
              {m.delta !== undefined ? ` (${m.delta > 0 ? '+' : ''}${m.delta} ${unitDef(lot.unit).label})` : ''}
            </li>
          ))}
        </ol>
      ) : null}
    </li>
  );
}

