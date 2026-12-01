import { Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { HomePage } from './features/home/HomePage';
import { NotFoundPage } from './features/NotFoundPage';
import { PlaceholderPage } from './features/placeholder/PlaceholderPage';
import { SettingsPage } from './features/settings/SettingsPage';

/** Routes de SPEC.md. Les écrans des lots suivants sont des états vides explicites. */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route
          path="saison"
          element={<PlaceholderPage title="Saison" subtitle="France métropolitaine" pose="accueil" lot={2} description="Le calendrier des fruits, légumes, graines, légumineuses, aromates et champignons de saison arrive au lot 2." />}
        />
        <Route
          path="scanner"
          element={<PlaceholderPage title="Scanner" pose="scan" lot={3} description="Le scan de code-barres et le statut végétarien / vegan arrivent au lot 3." />}
        />
        <Route
          path="produits/:gtin"
          element={<PlaceholderPage title="Produit" pose="scan" lot={3} description="La fiche produit arrive au lot 3." />}
        />
        <Route
          path="recettes"
          element={<PlaceholderPage title="Recettes" pose="cuisine" lot={4} description="Tes recettes et les idées anti-gaspi arrivent au lot 4." />}
        />
        <Route
          path="recettes/nouvelle"
          element={<PlaceholderPage title="Nouvelle recette" pose="cuisine" lot={4} description="L'édition de recettes arrive au lot 4." />}
        />
        <Route
          path="recettes/:id"
          element={<PlaceholderPage title="Recette" pose="cuisine" lot={4} description="La fiche recette arrive au lot 4." />}
        />
        <Route
          path="courses"
          element={<PlaceholderPage title="Courses" pose="courses" lot={2} description="La liste de courses par rayon arrive au lot 2." />}
        />
        <Route
          path="stock"
          element={<PlaceholderPage title="Garde-manger" pose="courses" lot={2} description="Le garde-manger (placard, frigo, congélateur) arrive au lot 2." />}
        />
        <Route
          path="planning"
          element={<PlaceholderPage title="Planning" pose="cuisine" lot={5} description="Le planning de la semaine arrive au lot 5." />}
        />
        <Route
          path="nutrition"
          element={<PlaceholderPage title="Nutrition" pose="succes" lot={5} description="Le journal nutrition arrive au lot 5." />}
        />
        <Route path="parametres" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
