import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ItemPicker, resolveRef } from '../../components/ItemPicker';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';
import {
  addLogEntry,
  importFoodNutrients,
  logsBetween,
  parseNutrientImport,
  removeLogEntry,
  setFoodNutrients,
  setTargets,
} from '../../data/repositories/nutrition';
import { useDb } from '../../db-context';
import { toLocalDate } from '../../domain/dates';
import { coverageText, NUTRIENTS, snapshotFor, totalsOf, type NutrientKey, type NutrientsPer100 } from '../../domain/nutrition';
import { addDays, formatDay, weekDates, weekStart } from '../../domain/planning';
import type { FoodLog } from '../../domain/schemas';
import { UNITS } from '../../domain/units';
import { useFoods } from '../../hooks/useFoods';
import { useItemName } from '../../hooks/useItemName';
import { useNutrientsOf } from '../../hooks/useNutrientsOf';
import { useSettings } from '../../hooks/useSettings';

const fmt = (v: number | null | undefined, digits = 1): string =>
  v === null || v === undefined ? 'inconnu' : v.toLocaleString('fr-FR', { maximumFractionDigits: digits });
const meta = (key: NutrientKey) => NUTRIENTS.find((n) => n.key === key) as (typeof NUTRIENTS)[number];

export function NutritionPage() {
  const db = useDb();
  const settings = useSettings();
  const today = toLocalDate(new Date());
  const [date, setDate] = useState(today);
  const [view, setView] = useState<'jour' | 'semaine'>('jour');
  const [chartKey, setChartKey] = useState<NutrientKey>('proteinG');
  const start = weekStart(date);
  const days = useMemo(() => weekDates(start), [start]);
  const dayLogs = useLiveQuery(() => logsBetween(db, date, date), [db, date]);
  const weekLogs = useLiveQuery(() => logsBetween(db, start, days[6] as string), [db, start, days]);
  const nameOf = useItemName();
  const targets = settings?.targets;

  const shown = view === 'jour' ? dayLogs : weekLogs;
  const totals = useMemo(() => totalsOf(shown ?? []), [shown]);

  return (
    <>
      <PageHeader title="Nutrition" subtitle="Ton journal, à ton rythme" pose="succes" />
      <p className="muted">
        Ces valeurs sont informatives et locales. Elles ne remplacent pas l’avis d’un professionnel de santé, et l’application ne donne ni conseil ni recommandation de supplément.
      </p>

      <div className="week-nav">
        <button type="button" className="btn btn--icon" aria-label={view === 'jour' ? 'Jour précédent' : 'Semaine précédente'} onClick={() => setDate(addDays(date, view === 'jour' ? -1 : -7))}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <span className="week-nav__label" aria-live="polite">
          {view === 'jour' ? formatDay(date) : `${formatDay(start)} au ${formatDay(days[6] as string)}`}
        </span>
        <button type="button" className="btn btn--icon" aria-label={view === 'jour' ? 'Jour suivant' : 'Semaine suivante'} onClick={() => setDate(addDays(date, view === 'jour' ? 1 : 7))}>
          <ChevronRight aria-hidden="true" />
        </button>
        {date !== today ? (
          <button type="button" className="btn" onClick={() => setDate(today)}>
            Aujourd’hui
          </button>
        ) : null}
      </div>
      <div className="chips" role="group" aria-label="Affichage">
        {(['jour', 'semaine'] as const).map((v) => (
          <button key={v} type="button" className="chip chip--button" aria-pressed={view === v} onClick={() => setView(v)}>
            {v === 'jour' ? 'Jour' : 'Semaine'}
          </button>
        ))}
      </div>

      {shown === undefined ? (
        <StateView kind="loading" title="Chargement du journal…" pose={null} />
      ) : (
        <section className="card" aria-labelledby="totaux">
          <h2 id="totaux">{view === 'jour' ? 'Total du jour' : 'Total de la semaine'}</h2>
          <ul className="stack">
            {NUTRIENTS.map((n) => {
              const target = targets?.[n.key];
              return (
                <li key={n.key} className="ing-line">
                  <span>
                    <strong>{n.label}</strong> : {totals.value[n.key] === null ? 'inconnu' : `${fmt(totals.value[n.key])} ${n.unit}`}
                    {target !== undefined && view === 'jour' ? <span className="muted"> · objectif que tu as fixé : {fmt(target)} {n.unit}</span> : null}
                  </span>
                  <span className="muted">{totals.known[n.key]} / {totals.entries} connu{totals.known[n.key] > 1 ? 's' : ''}</span>
                </li>
              );
            })}
          </ul>
          <p className="muted">{coverageText(Math.max(...NUTRIENTS.map((n) => totals.known[n.key])), totals.entries)}</p>
          <p className="muted small">Un total n’additionne que les valeurs connues : « inconnu » ne veut jamais dire zéro.</p>
        </section>
      )}

      {view === 'semaine' ? (
        <WeekChart days={days} logs={weekLogs ?? []} chartKey={chartKey} onKey={setChartKey} />
      ) : (
        <DayJournal date={date} logs={dayLogs ?? []} nameOf={nameOf} />
      )}

      <FoodValues />
      <Targets />
    </>
  );
}

function WeekChart({ days, logs, chartKey, onKey }: { days: string[]; logs: { localDate: string; nutrientSnapshot: Partial<Record<NutrientKey, number | null>> }[]; chartKey: NutrientKey; onKey: (k: NutrientKey) => void }) {
  const n = meta(chartKey);
  const perDay = days.map((d) => {
    const t = totalsOf(logs.filter((l) => l.localDate === d));
    return { date: d, value: t.value[chartKey], known: t.known[chartKey], entries: t.entries };
  });
  const max = Math.max(1, ...perDay.map((p) => p.value ?? 0));
  const summary = perDay.map((p) => `${formatDay(p.date)} : ${p.value === null ? 'inconnu' : `${fmt(p.value)} ${n.unit}`}`).join(' ; ');
  return (
    <section className="card" aria-labelledby="graphique">
      <h2 id="graphique">{n.label} de la semaine</h2>
      <div className="chips" role="group" aria-label="Nutriment affiché">
        {NUTRIENTS.map((x) => (
          <button key={x.key} type="button" className="chip chip--button" aria-pressed={chartKey === x.key} onClick={() => onKey(x.key)}>
            {x.label}
          </button>
        ))}
      </div>
      <svg className="chart" viewBox="0 0 280 120" role="img" aria-label={`Graphique en barres. ${summary}`}>
        {perDay.map((p, i) => {
          const x = 8 + i * 38;
          const h = p.value === null ? 0 : Math.max(2, (p.value / max) * 90);
          return (
            <g key={p.date}>
              {p.value === null ? (
                <rect x={x} y={20} width={28} height={90} rx={4} className="chart__unknown" />
              ) : (
                <rect x={x} y={110 - h} width={28} height={h} rx={4} className="chart__bar" />
              )}
              <text x={x + 14} y={p.value === null ? 70 : 104 - h} textAnchor="middle" className="chart__label">
                {p.value === null ? '?' : fmt(p.value, 0)}
              </text>
            </g>
          );
        })}
      </svg>
      <table className="table">
        <caption className="visually-hidden">{n.label} par jour (valeurs connues seulement)</caption>
        <thead>
          <tr>
            <th scope="col">Jour</th>
            <th scope="col">{n.label}</th>
            <th scope="col">Couverture</th>
          </tr>
        </thead>
        <tbody>
          {perDay.map((p) => (
            <tr key={p.date}>
              <th scope="row">{formatDay(p.date)}</th>
              <td>{p.value === null ? 'inconnu' : `${fmt(p.value)} ${n.unit}`}</td>
              <td>{p.entries === 0 ? 'rien noté' : `${p.known} / ${p.entries}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">Les barres hachurées « ? » indiquent des jours sans valeur connue, pas des jours à zéro.</p>
    </section>
  );
}

function DayJournal({ date, logs, nameOf }: { date: string; logs: FoodLog[]; nameOf: ReturnType<typeof useItemName> }) {
  const db = useDb();
  const foods = useFoods();
  const nutrientsOf = useNutrientsOf();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState('g');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const ref = resolveRef(name, foods ?? []);
    const q = Number(amount.replace(',', '.'));
    if (!ref) return setError('Indique un aliment.');
    if (!Number.isFinite(q) || q <= 0) return setError('La quantité doit être un nombre supérieur à zéro.');
    await addLogEntry(db, { localDate: date, ref, amount: q, unit, nutrientSnapshot: snapshotFor(q, unit, nutrientsOf(ref)) });
    setName('');
    setAmount('');
  }

  return (
    <section className="card stack" aria-labelledby="journal">
      <h2 id="journal">Journal du jour</h2>
      {logs.length === 0 ? <p className="muted">Rien de noté ce jour-là.</p> : null}
      <ul className="stack">
        {logs.map((l) => (
          <li key={l.id} className="ing-line">
            <span>
              <strong>{nameOf(l.ref)}</strong> · {fmt(l.amount, 2)} {UNITS.find((u) => u.id === l.unit)?.label ?? l.unit}
              <span className="muted">
                {' '}
                · {NUTRIENTS.map((n) => `${n.label} ${l.nutrientSnapshot[n.key] === null || l.nutrientSnapshot[n.key] === undefined ? 'inconnu' : `${fmt(l.nutrientSnapshot[n.key])} ${n.unit}`}`).join(' · ')}
              </span>
            </span>
            <button type="button" className="btn btn--icon" aria-label={`Retirer ${nameOf(l.ref)} du journal`} onClick={() => void removeLogEntry(db, l.id)}>
              <Trash2 aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <form className="stack" onSubmit={(e) => void submit(e)} noValidate aria-label="Noter un aliment">
        <ItemPicker label="Aliment mangé" value={name} onChange={setName} foods={foods ?? []} />
        <div className="qty-row">
          <label className="field">
            <span>Quantité</span>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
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
        {error ? <p className="notice notice--error" role="alert">{error}</p> : null}
        <button type="submit" className="btn btn--primary">Noter dans le journal</button>
      </form>
    </section>
  );
}
function FoodValues() {
  const db = useDb();
  const foods = useFoods();
  const settings = useSettings();
  const nameOf = useItemName();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [per, setPer] = useState<NutrientsPer100['per']>('100g');
  const [vals, setVals] = useState<Record<NutrientKey, string>>({ proteinG: '', ironMg: '', b12Ug: '' });
  const [source, setSource] = useState('');
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const saved = Object.entries(settings?.foodNutrients ?? {});

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ref = resolveRef(name, foods ?? []);
    if (!ref?.foodId) return setMessage({ kind: 'error', text: 'Choisis un aliment du catalogue dans la liste.' });
    const values: Partial<Record<NutrientKey, number | null>> = {};
    for (const n of NUTRIENTS) {
      const t = vals[n.key].trim().replace(',', '.');
      if (t === '') {
        values[n.key] = null;
        continue;
      }
      const v = Number(t);
      if (!Number.isFinite(v) || v < 0) return setMessage({ kind: 'error', text: `${n.label} : saisis un nombre positif ou laisse vide (inconnu).` });
      values[n.key] = v;
    }
    await setFoodNutrients(db, ref.foodId, { per, values, source: source.trim() || 'Saisie personnelle' });
    setMessage({ kind: 'ok', text: 'Valeurs enregistrées. Les champs vides restent « inconnus ».' });
    setName('');
    setVals({ proteinG: '', ironMg: '', b12Ug: '' });
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const result = parseNutrientImport(await file.text(), new Set((foods ?? []).map((f) => f.id)));
    if (!result.ok) return setMessage({ kind: 'error', text: result.error });
    const n = await importFoodNutrients(db, result.entries);
    setMessage({ kind: 'ok', text: `${n} aliment${n > 1 ? 's' : ''} importé${n > 1 ? 's' : ''}${result.ignored > 0 ? ` (${result.ignored} ligne(s) ignorée(s))` : ''}.` });
  }

  return (
    <details className="card">
      <summary>Valeurs nutritionnelles de mes aliments</summary>
      <p className="muted">
        Aucune table nutritionnelle n’est embarquée : tant qu’un aliment n’a pas de valeurs, il est « inconnu » (jamais zéro). Les produits scannés reprennent les valeurs d’Open Food Facts quand elles existent. Tu peux saisir les valeurs de l’étiquette ou d’une table officielle (pour 100 g ou 100 ml), ou importer un fichier.
      </p>
      {message ? <p className={`notice notice--${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>{message.text}</p> : null}
      <form className="stack" onSubmit={(e) => void submit(e)} noValidate aria-label="Valeurs d’un aliment">
        <ItemPicker label="Aliment du catalogue" value={name} onChange={setName} foods={foods ?? []} />
        <label className="field">
          <span>Valeurs pour</span>
          <select value={per} onChange={(e) => setPer(e.target.value as NutrientsPer100['per'])}>
            <option value="100g">100 g</option>
            <option value="100ml">100 ml</option>
          </select>
        </label>
        {NUTRIENTS.map((n) => (
          <label key={n.key} className="field">
            <span>{n.label} ({n.unit})</span>
            <input inputMode="decimal" value={vals[n.key]} onChange={(e) => setVals((v) => ({ ...v, [n.key]: e.target.value }))} />
          </label>
        ))}
        <label className="field">
          <span>Source (facultative)</span>
          <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="Étiquette, table officielle…" autoComplete="off" />
        </label>
        <button type="submit" className="btn btn--primary">Enregistrer les valeurs</button>
      </form>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>Importer un fichier de valeurs</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden aria-label="Fichier de valeurs nutritionnelles" onChange={(e) => void onPick(e)} />
      </div>
      {saved.length > 0 ? (
        <ul className="stack">
          {saved.map(([foodId, n]) => (
            <li key={foodId} className="ing-line">
              <span>
                <strong>{nameOf({ foodId })}</strong>
                <span className="muted"> · pour {n.per === '100g' ? '100 g' : '100 ml'} · {NUTRIENTS.map((x) => `${x.label} ${fmt(n.values[x.key])}`).join(' · ')} · {n.source}</span>
              </span>
              <button type="button" className="btn btn--icon" aria-label={`Retirer les valeurs de ${nameOf({ foodId })}`} onClick={() => void setFoodNutrients(db, foodId, null)}>
                <Trash2 aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </details>
  );
}

function Targets() {
  const db = useDb();
  const settings = useSettings();
  const [draft, setDraft] = useState<Partial<Record<NutrientKey, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const current = settings?.targets ?? {};

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: Partial<Record<NutrientKey, number>> = {};
    for (const n of NUTRIENTS) {
      const t = (draft[n.key] ?? (current[n.key] !== undefined ? String(current[n.key]) : '')).trim().replace(',', '.');
      if (t === '') continue;
      const v = Number(t);
      if (!Number.isFinite(v) || v < 0) return setMessage(`${n.label} : saisis un nombre positif ou laisse vide.`);
      next[n.key] = v;
    }
    await setTargets(db, next);
    setDraft({});
    setMessage('Objectifs enregistrés.');
  }

  return (
    <details className="card">
      <summary>Mes objectifs (facultatifs)</summary>
      <p className="muted">C’est toi qui fixes ces repères, pour ton propre suivi. L’application ne juge pas et ne propose aucune valeur.</p>
      <form className="stack" onSubmit={(e) => void submit(e)} noValidate aria-label="Mes objectifs">
        {NUTRIENTS.map((n) => (
          <label key={n.key} className="field">
            <span>Objectif {n.label.toLowerCase()} par jour ({n.unit})</span>
            <input
              inputMode="decimal"
              value={draft[n.key] ?? (current[n.key] !== undefined ? String(current[n.key]) : '')}
              onChange={(e) => setDraft((d) => ({ ...d, [n.key]: e.target.value }))}
            />
          </label>
        ))}
        {message ? <p className="notice notice--ok" role="status">{message}</p> : null}
        <button type="submit" className="btn btn--primary">Enregistrer mes objectifs</button>
      </form>
    </details>
  );
}
