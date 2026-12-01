import type { ReactNode } from 'react';
import { Mascot, type MascotPose } from './Mascot';

export type StateKind = 'empty' | 'loading' | 'error' | 'offline';

interface Props {
  kind: StateKind;
  title: string;
  message?: string;
  /** Pose de Gustave ; `null` pour n'en afficher aucune. Par défaut, une pose adaptée à l'état. */
  pose?: MascotPose | null;
  action?: ReactNode;
}

const POSES: Record<StateKind, MascotPose | null> = {
  empty: 'accueil',
  loading: null,
  error: 'vigilance',
  offline: 'vigilance',
};

/** État vide, de chargement, d'erreur ou hors ligne : un composant pour tous les écrans. */
export function StateView({ kind, title, message, pose, action }: Props) {
  const mascot = pose === undefined ? POSES[kind] : pose;
  return (
    <section
      className={`state-view state-view--${kind}`}
      role={kind === 'error' ? 'alert' : 'status'}
      aria-busy={kind === 'loading' ? true : undefined}
    >
      {kind === 'loading' ? <div className="spinner" aria-hidden="true" /> : mascot ? <Mascot pose={mascot} height={96} /> : null}
      <h2>{title}</h2>
      {message ? <p>{message}</p> : null}
      {action}
    </section>
  );
}
