import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { Company, License, Profile, PublicPlatformConfig } from '../types/database';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  company: Company | null;
  license: License | null;
  platformConfig: PublicPlatformConfig;
  serverTimeOffsetMs: number;
  isLicenseActive: boolean;
  isTrialNearEnd: boolean;
  trialRemainingFormatted: string;
  loading: boolean;
  refreshAuthData: () => Promise<void>;
  signOut: () => Promise<void>;
}

const defaultPlatformConfig: PublicPlatformConfig = {
  app_name: 'AgendaPro',
  activation_price: 69.90,
  trial_hours: 12,
  currency: 'BRL',
  activation_message:
    'Seu período de teste gratuito chegou ao fim! Gostou do AgendaPro? Ative agora seu acesso vitalício e continue utilizando todas as funcionalidades sem mensalidades e sem cobranças recorrentes. Pagamento único. Acesso para sempre.',
  support_email: 'suporte@agendapro.com.br',
  support_whatsapp: '',
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [license, setLicense] = useState<License | null>(null);
  const [platformConfig, setPlatformConfig] = useState<PublicPlatformConfig>(defaultPlatformConfig);
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [loading, setLoading] = useState(true);

  const loadPlatformAndServerTime = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const [{ data: cfg }, { data: srvTime }] = await Promise.all([
        supabase.rpc('get_public_platform_config'),
        supabase.rpc('get_server_time'),
      ]);
      if (cfg) setPlatformConfig(cfg as PublicPlatformConfig);
      if (srvTime) {
        const offset = new Date(srvTime as string).getTime() - Date.now();
        setServerTimeOffsetMs(offset);
      }
    } catch {
      // Fallback to defaults if RPC not yet deployed
    }
  }, []);

  const loadUserData = useCallback(async (currentUser: User | null) => {
    if (!currentUser || !isSupabaseConfigured) {
      setProfile(null);
      setCompany(null);
      setLicense(null);
      setLoading(false);
      return;
    }

    try {
      const { data: prof } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', currentUser.id)
        .maybeSingle();

      setProfile(prof as Profile | null);

      if (prof?.role !== 'superadmin') {
        const { data: member } = await supabase
          .from('company_members')
          .select('company_id')
          .eq('user_id', currentUser.id)
          .limit(1)
          .maybeSingle();

        if (member?.company_id) {
          const [{ data: comp }, { data: lic }] = await Promise.all([
            supabase.from('companies').select('*').eq('id', member.company_id).single(),
            supabase.from('subscriptions_or_licenses').select('*').eq('company_id', member.company_id).single(),
          ]);
          setCompany(comp as Company | null);
          setLicense(lic as License | null);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshAuthData = useCallback(async () => {
    setLoading(true);
    await loadPlatformAndServerTime();
    const { data: { user: freshUser } } = await supabase.auth.getUser();
    if (freshUser) {
      await loadUserData(freshUser);
    } else {
      setLoading(false);
    }
  }, [loadPlatformAndServerTime, loadUserData]);

  useEffect(() => {
    loadPlatformAndServerTime();

    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      setUser(s?.user ?? null);
      loadUserData(s?.user ?? null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setUser(s?.user ?? null);
      loadUserData(s?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, [loadPlatformAndServerTime, loadUserData]);

  // Update clock every 15 seconds for accurate trial countdown
  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(interval);
  }, []);

  const serverNowMs = nowMs + serverTimeOffsetMs;
  const trialEndsMs = license?.trial_ends_at ? new Date(license.trial_ends_at).getTime() : 0;
  const remainingMs = Math.max(0, trialEndsMs - serverNowMs);

  const isLicenseActive = Boolean(
    profile?.role === 'superadmin' ||
    (license && !company?.is_deleted && (
      license.status === 'active_lifetime' ||
      (license.status === 'trial' && remainingMs > 0)
    ))
  );

  const isTrialNearEnd = Boolean(
    license?.status === 'trial' && remainingMs > 0 && remainingMs <= 2 * 60 * 60 * 1000
  );

  const hours = Math.floor(remainingMs / (1000 * 60 * 60));
  const minutes = Math.floor((remainingMs % (1000 * 60 * 60)) / (1000 * 60));
  const trialRemainingFormatted = `${hours}h ${String(minutes).padStart(2, '0')}min`;

  const signOut = async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setCompany(null);
    setLicense(null);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        company,
        license,
        platformConfig,
        serverTimeOffsetMs,
        isLicenseActive,
        isTrialNearEnd,
        trialRemainingFormatted,
        loading,
        refreshAuthData,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
