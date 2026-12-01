import { useOnlineStatus } from '../hooks/useOnlineStatus';

/** Prévient l'utilisateur sans bloquer : l'appli reste utilisable hors ligne. */
export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div className="offline-banner" role="status">
      Tu es hors ligne : tes données restent disponibles, seules les recherches distantes sont suspendues.
    </div>
  );
}
