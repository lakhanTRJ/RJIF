const ProviderProfileForm = lazy(() => import('./pages/ProviderProfileForm.jsx'));
const DelegateFeedback = lazy(() => import('./pages/DelegateFeedback.jsx'));
const OperationsAccount = lazy(() => import('./pages/OperationsAccount.jsx'));
const OperationsProviderPortal = lazy(() => import('./pages/OperationsProviderPortal.jsx'));
const EventPass = lazy(() => import('./pages/EventPass.jsx'));
const GatePortal = lazy(() => import('./pages/GatePortal.jsx'));
const RelationshipManagerPortal = lazy(() => import('./pages/RelationshipManagerPortal.jsx'));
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
          <Route path="/provider-profile/*" element={<ProviderProfileForm />} />
          <Route path="/provider/operations/*" element={<OperationsProviderPortal />} />
          <Route
            path="/provider/*"
            element={
              <Suspense fallback={<p>Loading provider portal…</p>}>
                <ProviderPortal />
              </Suspense>
            }
          />
          <Route path="/meeting-feedback/*" element={<DelegateFeedback />} />
          <Route path="/activate-account/*" element={<OperationsAccount />} />
          <Route path="/event-pass/*" element={<EventPass />} />
          <Route path="/gate/login" element={<AdminLogin title="Gate staff login" />} />
          <Route
            path="/relationship-manager/login"
            element={<AdminLogin title="Relationship manager login" />}
          />
          <Route path="/gate/*" element={<GatePortal />} />
          <Route path="/relationship-manager/*" element={<RelationshipManagerPortal />} />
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
