import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AuthProvider } from '@/contexts/AuthContext';
import { AuthPage } from '@/components/auth/AuthPage';
import { isSupabaseConfigured } from '@/lib/supabase';

describe('AuthPage', () => {
  it('renders NEXUS OS branding and appropriate cloud status', () => {
    render(
      <AuthProvider>
        <AuthPage />
      </AuthProvider>
    );
    expect(screen.getByText('NEXUS OS')).toBeInTheDocument();
    if (isSupabaseConfigured()) {
      expect(screen.getByText(/Cloud Connected/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Sign In to NEXUS/i })).toBeInTheDocument();
    } else {
      expect(screen.getByText(/Cloud Unconfigured/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Enter Local Dev Workspace/i })).toBeInTheDocument();
    }
  });
});
