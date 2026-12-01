import { Link } from 'react-router-dom';
import { StateView } from '../components/StateView';

export function NotFoundPage() {
  return (
    <StateView
      kind="error"
      title="Petit couac !"
      message="Cette page n'existe pas."
      action={
        <Link className="btn btn--primary" to="/">
          Retour à l'accueil
        </Link>
      }
    />
  );
}
