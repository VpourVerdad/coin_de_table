export type MascotPose = 'accueil' | 'scan' | 'succes' | 'vigilance' | 'cuisine' | 'courses';

/** Largeur/hauteur des images WebP rognées (public/assets/gustave). */
const SIZES: Record<MascotPose, [number, number]> = {
  accueil: [358, 480],
  scan: [362, 480],
  succes: [364, 480],
  vigilance: [348, 480],
  cuisine: [381, 480],
  courses: [361, 480],
};

/** Gustave est décoratif : alt vide, le sens est porté par le texte autour. */
export function Mascot({ pose, height }: { pose: MascotPose; height: number }) {
  const [w, h] = SIZES[pose];
  return (
    <img
      className="mascot"
      src={`${import.meta.env.BASE_URL}assets/gustave/${pose}.webp`}
      alt=""
      width={Math.round((height * w) / h)}
      height={height}
    />
  );
}
