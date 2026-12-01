import { Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { HomePage } from './features/home/HomePage';
import { NotFoundPage } from './features/NotFoundPage';
import { RecipeFormPage } from './features/recipes/RecipeFormPage';
import { RecipePage } from './features/recipes/RecipePage';
import { RecipesPage } from './features/recipes/RecipesPage';
import { NutritionPage } from './features/nutrition/NutritionPage';
import { PlanningPage } from './features/planning/PlanningPage';
import { ProductPage } from './features/product/ProductPage';
import { ScannerPage } from './features/scanner/ScannerPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { FoodDetailPage } from './features/season/FoodDetailPage';
import { SeasonPage } from './features/season/SeasonPage';
import { ShoppingPage } from './features/shopping/ShoppingPage';
import { StockPage } from './features/stock/StockPage';

/** Routes de SPEC.md. Les écrans des lots suivants sont des états vides explicites. */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="saison" element={<SeasonPage />} />
        <Route path="saison/:foodId" element={<FoodDetailPage />} />
        <Route path="scanner" element={<ScannerPage />} />
        <Route path="produits/:gtin" element={<ProductPage />} />
        <Route path="recettes" element={<RecipesPage />} />
        <Route path="recettes/nouvelle" element={<RecipeFormPage />} />
        <Route path="recettes/:id/modifier" element={<RecipeFormPage />} />
        <Route path="recettes/:id" element={<RecipePage />} />
        <Route path="courses" element={<ShoppingPage />} />
        <Route path="stock" element={<StockPage />} />
        <Route path="planning" element={<PlanningPage />} />
        <Route path="nutrition" element={<NutritionPage />} />
        <Route path="parametres" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
