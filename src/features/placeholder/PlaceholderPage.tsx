import type { MascotPose } from '../../components/Mascot';
import { PageHeader } from '../../components/PageHeader';
import { StateView } from '../../components/StateView';

interface Props {
  title: string;
  subtitle?: string;
  pose: MascotPose;
  /** Lot de SPEC.md qui livre cet écran. */
  lot: number;
  description: string;
}

/** Écran pas encore livré : un état vide honnête, jamais de fausses données. */
export function PlaceholderPage({ title, subtitle, pose, lot, description }: Props) {
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <StateView kind="empty" pose={pose} title={`Bientôt, au lot ${lot}`} message={description} />
    </>
  );
}
