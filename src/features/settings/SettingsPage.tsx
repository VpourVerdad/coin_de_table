import { useEffect, useState, type ChangeEvent } from 'react';
import { PageHeader } from '../../components/PageHeader';
import { updateSettings } from '../../data/repositories/settings';
import { useDb } from '../../db-context';
import { DEFAULT_SETTINGS, type Settings } from '../../domain/schemas';
import { useSettings } from '../../hooks/useSettings';
import {
  backupFileName,
  exportBackup,
  parseBackup,
  previewBackup,
  restoreBackup,
  serializeBackup,
  type BackupFile,
  type BackupPreview,
} from '../../services/backup';
import { downloadTextFile } from '../../services/backup/download';
import { persistState, requestPersist, type PersistState } from '../../services/storage';

type Message = { kind: 'ok' | 'error'; text: string; details?: string[] };
interface Pending {
  backup: BackupFile;
  preview: BackupPreview;
}

const DIET_CHOICES: { value: Settings['dietPreference']; label: string }[] = [
  { value: 'vegetarian', label: 'Végétarien' },
  { value: 'vegan', label: 'Vegan' },
];

const MOTION_CHOICES: { value: Settings['motion']; label: string }[] = [
  { value: 'system', label: "Suivre le réglage de l'appareil" },
  { value: 'reduce', label: 'Réduire les animations' },
  { value: 'full', label: 'Garder les animations' },
];

export function SettingsPage() {
  const db = useDb();
  // Les réglages s'affichent tout de suite avec les valeurs par défaut ; la base les remplace dès qu'elle répond.
  const settings = useSettings() ?? DEFAULT_SETTINGS;
  const [message, setMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [persist, setPersist] = useState<PersistState | null>(null);
  useEffect(() => {
    void persistState().then(setPersist);
  }, []);
  // Valeur affichée tout de suite pendant l'écriture : pas de décalage visible sur les boutons radio.
  const [draft, setDraft] = useState<Partial<Settings>>({});

  const current: Settings = { ...settings, ...draft };

  async function change(patch: Partial<Omit<Settings, 'id' | 'locale'>>) {
    setDraft(patch);
    try {
      await updateSettings(db, patch);
    } catch {
      setMessage({ kind: 'error', text: "Petit couac ! Ce réglage n'a pas pu être enregistré." });
    } finally {
      setDraft({});
    }
  }

  async function onExport() {
    setBusy(true);
    try {
      const backup = await exportBackup(db);
      downloadTextFile(backupFileName(), serializeBackup(backup));
      setMessage({ kind: 'ok', text: 'Sauvegarde téléchargée. Garde-la hors de ton téléphone si tu peux.' });
    } catch {
      setMessage({ kind: 'error', text: "Petit couac ! L'export a échoué. On réessaie ?" });
    } finally {
      setBusy(false);
    }
  }

  async function onPickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    setPending(null);
    setMessage(null);
    if (!file) return;
    const result = parseBackup(await file.text());
    if (!result.ok) {
      setMessage({ kind: 'error', text: "Ce fichier ne peut pas être importé. Tes données n'ont pas changé.", details: result.errors });
      return;
    }
    setPending({ backup: result.backup, preview: await previewBackup(db, result.backup) });
  }

  async function onRestore() {
    if (!pending) return;
    setBusy(true);
    try {
      await restoreBackup(db, pending.backup, {
        // Sauvegarde préalable : l'état actuel est téléchargé avant tout remplacement.
        saveSnapshot: (snapshot) => {
          downloadTextFile(backupFileName(new Date(), 'coin-de-table-avant-restauration'), serializeBackup(snapshot));
        },
      });
      setPending(null);
      setMessage({ kind: 'ok', text: "Sauvegarde restaurée. Une copie de tes données d'avant a été téléchargée." });
    } catch {
      setMessage({ kind: 'error', text: "La restauration a échoué. Tes données n'ont pas changé." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Paramètres" subtitle="Tout reste sur ton appareil" pose="accueil" />

      <section className="card" aria-labelledby="h-diet">
        <h2 id="h-diet">Ma préférence</h2>
        <p className="muted">C'est un filtre d'affichage : elle ne modifie jamais le statut d'un produit.</p>
        <fieldset className="field">
          <legend className="muted">Régime</legend>
          {DIET_CHOICES.map((c) => (
            <label className="choice" key={c.value}>
              <input
                type="radio"
                name="diet"
                checked={current.dietPreference === c.value}
                onChange={() => void change({ dietPreference: c.value })}
              />
              {c.label}
            </label>
          ))}
        </fieldset>
      </section>

      <section className="card" aria-labelledby="h-motion">
        <h2 id="h-motion">Animations</h2>
        <fieldset className="field">
          <legend className="muted">Mouvement</legend>
          {MOTION_CHOICES.map((c) => (
            <label className="choice" key={c.value}>
              <input
                type="radio"
                name="motion"
                checked={current.motion === c.value}
                onChange={() => void change({ motion: c.value })}
              />
              {c.label}
            </label>
          ))}
        </fieldset>
      </section>

      <section className="card" aria-labelledby="h-backup">
        <h2 id="h-backup">Sauvegarde</h2>
        <p className="muted">
          Tes données sont stockées dans ce navigateur. Si tu effaces les données du site, elles disparaissent :
          exporte une sauvegarde de temps en temps.
        </p>
        <p className="muted">
          {persist === 'persisted'
            ? 'Stockage protégé : le navigateur ne devrait pas effacer tes données de lui-même.'
            : persist === 'not-persisted'
              ? "Stockage non protégé : le navigateur peut l'effacer s'il manque de place. Tu peux demander une protection, mais il peut refuser."
              : persist === 'unsupported'
                ? 'Ce navigateur ne permet pas de savoir si le stockage est protégé : fais des sauvegardes régulières.'
                : 'Vérification du stockage…'}
        </p>
        {persist === 'not-persisted' ? (
          <button type="button" className="btn" onClick={() => void requestPersist().then(setPersist)}>
            Protéger le stockage
          </button>
        ) : null}
        <div className="btn-row">
          <button type="button" className="btn btn--primary" onClick={() => void onExport()} disabled={busy}>
            Exporter mes données
          </button>
          <label className="btn">
            Importer une sauvegarde
            <input type="file" accept="application/json,.json" onChange={(e) => void onPickFile(e)} hidden />
          </label>
        </div>

        {message ? (
          <div className={`notice notice--${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>
            {message.text}
            {message.details ? (
              <ul>
                {message.details.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {pending ? (
          <div role="region" aria-label="Aperçu de la sauvegarde">
            <h3>Aperçu avant restauration</h3>
            <p className="muted">
              Sauvegarde du {new Date(pending.preview.exportedAt).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}.
              Elle remplacera toutes tes données actuelles. Une copie de l'état actuel sera téléchargée d'abord.
            </p>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Données</th>
                  <th scope="col">Dans le fichier</th>
                  <th scope="col">Actuellement</th>
                </tr>
              </thead>
              <tbody>
                {pending.preview.rows.map((r) => (
                  <tr key={r.table}>
                    <th scope="row">{r.label}</th>
                    <td>{r.incoming}</td>
                    <td>{r.current}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn--danger" onClick={() => void onRestore()} disabled={busy}>
                Remplacer mes données
              </button>
              <button type="button" className="btn" onClick={() => setPending(null)} disabled={busy}>
                Annuler
              </button>
            </div>
          </div>
        ) : null}
      </section>
      <p className="muted small">
        Version construite le {typeof __APP_BUILD__ === 'string' ? __APP_BUILD__ : 'développement'}. Si une correction n'apparaît pas, ferme complètement l'application puis rouvre-la.
      </p>
    </>
  );
}
