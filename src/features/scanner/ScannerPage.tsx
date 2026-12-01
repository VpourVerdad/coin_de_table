import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, CameraOff, Heart, Keyboard } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DietBadge } from '../../components/DietBadge';
import { PageHeader } from '../../components/PageHeader';
import { effectiveAssessment } from '../../domain/diet/analyze';
import { recentScans, recordScan } from '../../data/repositories/products';
import { useDb } from '../../db-context';
import { validateGtin } from '../../domain/gtin';
import type { DietOverride, Product } from '../../domain/schemas';
import { useSettings } from '../../hooks/useSettings';
import { cameraSupport, CAMERA_MESSAGES, CameraError, classifyCameraError, startScan, type ScanSession } from '../../services/barcode/scan';

type CameraState = { kind: 'idle' } | { kind: 'starting' } | { kind: 'active' } | { kind: 'problem'; message: string };

export function ScannerPage() {
  const db = useDb();
  const navigate = useNavigate();
  const settings = useSettings();
  const videoRef = useRef<HTMLVideoElement>(null);
  const sessionRef = useRef<ScanSession | null>(null);
  const lastBad = useRef<string>('');
  const [camera, setCamera] = useState<CameraState>({ kind: 'idle' });
  const [manual, setManual] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [badRead, setBadRead] = useState<string | null>(null);
  const history = useLiveQuery(() => recentScans(db, 12), [db]);
  const products = useLiveQuery(() => db.products.toArray(), [db]);
  const overrides = useLiveQuery(() => db.dietOverrides.toArray(), [db]);

  const stopCamera = useCallback(() => {
    sessionRef.current?.stop();
    sessionRef.current = null;
  }, []);
  // La caméra est toujours libérée en quittant l'écran.
  useEffect(() => stopCamera, [stopCamera]);

  const open = useCallback(
    async (gtin: string) => {
      stopCamera();
      await recordScan(db, gtin);
      navigate(`/produits/${gtin}`);
    },
    [db, navigate, stopCamera],
  );

  async function startCamera() {
    setError(null);
    setBadRead(null);
    const problem = cameraSupport();
    if (problem) return setCamera({ kind: 'problem', message: CAMERA_MESSAGES[problem] });
    setCamera({ kind: 'starting' });
    const video = videoRef.current;
    if (!video) return;
    try {
      sessionRef.current = await startScan(video, (raw) => {
        const v = validateGtin(raw);
        if (v.ok) void open(v.gtin);
        else if (lastBad.current !== raw) {
          lastBad.current = raw;
          setBadRead(`Code lu : ${raw}. Il n’est pas valide, essaie de mieux cadrer ou saisis-le à la main.`);
        }
      });
      setCamera({ kind: 'active' });
    } catch (e) {
      const err = e instanceof CameraError ? e : classifyCameraError(e);
      setCamera({ kind: 'problem', message: err.message });
    }
  }

  function stopAndReset() {
    stopCamera();
    setCamera({ kind: 'idle' });
  }

  async function submitManual(e: FormEvent) {
    e.preventDefault();
    const v = validateGtin(manual);
    if (!v.ok) return setError(v.reason);
    setError(null);
    await open(v.gtin);
  }

  const names = new Map((products ?? []).map((p) => [p.gtin, p]));
  const overridden = new Map((overrides ?? []).map((o) => [o.gtin, o]));
  const favorites = settings?.favoriteGtins ?? [];

  return (
    <>
      <PageHeader title="Scanner" subtitle="Végétarien, vegan ou à vérifier ?" pose="scan" />

      <section className="card" aria-labelledby="camera-titre">
        <h2 id="camera-titre">Caméra</h2>
        <div className={`scanner${camera.kind === 'active' ? ' scanner--on' : ''}`}>
          <video ref={videoRef} muted playsInline aria-label="Aperçu de la caméra" />
        </div>
        {camera.kind === 'problem' ? (
          <p className="notice notice--error" role="alert">
            <CameraOff size={18} aria-hidden="true" /> {camera.message}
          </p>
        ) : null}
        {badRead ? <p className="notice" role="status">{badRead}</p> : null}
        {camera.kind === 'active' ? (
          <button type="button" className="btn" onClick={stopAndReset}>Arrêter la caméra</button>
        ) : (
          <button type="button" className="btn btn--primary" onClick={() => void startCamera()} disabled={camera.kind === 'starting'}>
            <Camera size={18} aria-hidden="true" /> {camera.kind === 'starting' ? 'Démarrage…' : 'Scanner un code-barres'}
          </button>
        )}
        <p className="muted small">La caméra ne s’ouvre que lorsque tu le demandes. Aucune image n’est envoyée.</p>
      </section>

      <form className="card stack" onSubmit={(e) => void submitManual(e)} aria-labelledby="manuel-titre" noValidate>
        <h2 id="manuel-titre"><Keyboard size={18} aria-hidden="true" /> Saisir le code</h2>
        <label className="field">
          <span>Code-barres (8, 12, 13 ou 14 chiffres)</span>
          <input inputMode="numeric" autoComplete="off" value={manual} onChange={(e) => setManual(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? 'gtin-erreur' : undefined} />
        </label>
        {error ? <p id="gtin-erreur" className="notice notice--error" role="alert">{error}</p> : null}
        <button type="submit" className="btn btn--primary">Chercher</button>
      </form>

      {favorites.length > 0 ? (
        <section aria-labelledby="favoris-produits">
          <h2 id="favoris-produits"><Heart size={18} aria-hidden="true" /> Favoris</h2>
          <ul className="stack">
            {favorites.map((g) => (
              <ProductRow key={g} gtin={g} product={names.get(g)} override={overridden.get(g)} />
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="historique-titre">
        <h2 id="historique-titre">Derniers scans</h2>
        {history && history.length > 0 ? (
          <ul className="stack">
            {history.map((h) => (
              <ProductRow key={h.gtin} gtin={h.gtin} product={names.get(h.gtin)} override={overridden.get(h.gtin)} />
            ))}
          </ul>
        ) : (
          <p className="muted">Aucun scan pour le moment.</p>
        )}
      </section>
    </>
  );
}

function ProductRow({ gtin, product, override }: { gtin: string; product: Product | undefined; override: DietOverride | undefined }) {
  const shown = product ? effectiveAssessment(product.analysis, override) : undefined;
  return (
    <li>
      <Link className="card product-row" to={`/produits/${gtin}`}>
        <span>
          <strong>{product?.name ?? `Produit ${gtin}`}</strong>
          <span className="muted small product-row__gtin">{gtin}</span>
        </span>
        {shown ? <DietBadge assessment={shown.assessment} /> : null}
        {shown?.usesOverride ? <span className="muted small">Classification personnelle</span> : null}
      </Link>
    </li>
  );
}
