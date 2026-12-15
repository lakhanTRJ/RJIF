import { lazy, Suspense } from 'react';
const ProviderPortal = lazy(() => import('./pages/ProviderPortal.jsx'));
import ForumVisibility from './components/ForumVisibility.jsx';
import { Navigate, Route, Routes } from 'react-router-dom';
const PublicPage = lazy(() => import('./pages/PublicPage.jsx'));
import AdminLogin from './pages/AdminLogin.jsx';
const AdminPanel = lazy(() => import('./pages/AdminPanel.jsx'));
import MetaPixel from './components/MetaPixel.jsx';
import GoogleAnalytics from './components/GoogleAnalytics.jsx';

export default function App() {
  return (
    <ForumVisibility>
      <MetaPixel />
      <GoogleAnalytics />
      <Suspense
        fallback={
          <p className="status" role="status">
            Loading…
          </p>
        }
      >
        <Routes>
          <Route
            path="/provider/*"
            element={
              <Suspense fallback={<p>Loading provider portal…</p>}>
                <ProviderPortal />
              </Suspense>
            }
          />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin" element={<Navigate to="/admin/home" replace />} />
          <Route path="/admin/*" element={<AdminPanel />} />
          <Route path="/404" element={<PublicPage forced404 />} />
          <Route path="*" element={<PublicPage />} />
        </Routes>
      </Suspense>
    </ForumVisibility>
  );
}
