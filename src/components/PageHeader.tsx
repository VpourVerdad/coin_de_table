import { Mascot, type MascotPose } from './Mascot';

interface Props {
  title: string;
  subtitle?: string;
  pose?: MascotPose;
}

export function PageHeader({ title, subtitle, pose }: Props) {
  return (
    <header className="page-header">
      <div className="page-header__text">
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {pose ? <Mascot pose={pose} height={84} /> : null}
    </header>
  );
}
