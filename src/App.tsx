import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { AuthPage } from '@/components/auth/AuthPage';
import { AppShell } from '@/components/layout/AppShell';
import { Skeleton } from '@/components/ui/Primitives';
import { CommandCenterPage } from '@/pages/CommandCenterPage';
import { NexusIntelligencePage } from '@/pages/NexusIntelligencePage';
import { MemoryVaultPage } from '@/pages/MemoryVaultPage';
import { FinancePage } from '@/pages/FinancePage';
import { StudioManagerPage } from '@/pages/StudioManagerPage';
import { ProjectLabPage } from '@/pages/ProjectLabPage';
import { PlannerPage } from '@/pages/PlannerPage';
import { KnowledgeGraphPage } from '@/pages/KnowledgeGraphPage';
import { SmartScannerPage } from '@/pages/SmartScannerPage';
import { DeviceHubPage } from '@/pages/DeviceHubPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { SettingsBackupPage } from '@/pages/SettingsBackupPage';

function ProtectedRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--nx-bg)] p-8 space-y-4">
        <Skeleton className="h-12 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<CommandCenterPage />} />
        <Route path="/intelligence" element={<NexusIntelligencePage />} />
        <Route path="/memories" element={<MemoryVaultPage />} />
        <Route path="/finance" element={<FinancePage />} />
        <Route path="/studio" element={<StudioManagerPage />} />
        <Route path="/projects" element={<ProjectLabPage />} />
        <Route path="/planner" element={<PlannerPage />} />
        <Route path="/graph" element={<KnowledgeGraphPage />} />
        <Route path="/scanner" element={<SmartScannerPage />} />
        <Route path="/devices" element={<DeviceHubPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/settings" element={<SettingsBackupPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ProtectedRoutes />
        <Toaster
          theme="dark"
          position="top-right"
          toastOptions={{
            style: {
              background: '#17171D',
              border: '1px solid #292932',
              color: '#F5F5F5',
            },
          }}
        />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
