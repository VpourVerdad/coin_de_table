import { Apple, Bean, Carrot, Egg, Leaf, Milk, Nut, Sprout, Soup, Wheat, type LucideIcon } from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  fruits: Apple,
  legumes: Carrot,
  aromates: Leaf,
  champignons: Sprout,
  legumineuses: Bean,
  cereales: Wheat,
  graines: Nut,
  epices: Leaf,
  condiments: Soup,
  'proteines-vegetales': Bean,
  'produits-laitiers-oeufs': Egg,
  autres: Milk,
};

interface Props {
  imageKey?: string | undefined;
  category: string;
  size?: number;
}

/**
 * Illustration d'un aliment. Sans image fiable, un pictogramme de la catégorie :
 * on n'affiche jamais l'image d'un autre aliment (DESIGN.md).
 */
export function FoodImage({ imageKey, category, size = 72 }: Props) {
  if (imageKey) {
    return (
      <img
        className="food-image"
        src={`${import.meta.env.BASE_URL}foods/${imageKey}.webp`}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
      />
    );
  }
  const Icon = ICONS[category] ?? Leaf;
  return (
    <span className="food-image food-image--icon" style={{ width: size, height: size }} aria-hidden="true">
      <Icon size={Math.round(size * 0.5)} />
    </span>
  );
}
