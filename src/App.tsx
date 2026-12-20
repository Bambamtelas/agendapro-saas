import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AuthPage } from './pages/AuthPage';
import { ActivationPaywall } from './pages/ActivationPaywall';
import { SuperadminDashboard } from './pages/admin/SuperadminDashboard';
import { EstablishmentDashboard } from './pages/dashboard/EstablishmentDashboard';
import { PublicBookingPage } from './pages/PublicBookingPage';

const AppRouter: React.FC = () => {
  const { user, profile, isLicenseActive, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-8 h-8 animate-spin text-violet-600" />
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/agendar/:slug" element={<PublicBookingPage />} />
      <Route
        path="/*"
        element={
          !user ? (
            <AuthPage />
          ) : profile?.role === 'superadmin' ? (
            <SuperadminDashboard />
          ) : !isLicenseActive ? (
            <ActivationPaywall />
          ) : (
            <EstablishmentDashboard />
          )
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
