import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useDb } from '../db-context';

/** Photo locale (table media) : lue en URL de données, rien n'est envoyé ailleurs. */
export function MediaImage({ imageId, alt, className }: { imageId: string; alt: string; className?: string }) {
  const db = useDb();
  const media = useLiveQuery(() => db.media.get(imageId), [db, imageId]);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!media?.blob) return;
    const reader = new FileReader();
    reader.onload = () => setUrl(typeof reader.result === 'string' ? reader.result : null);
    reader.readAsDataURL(media.blob);
    return () => {
      reader.onload = null;
    };
  }, [media]);
  return url ? <img className={className} src={url} alt={alt} /> : null;
}
