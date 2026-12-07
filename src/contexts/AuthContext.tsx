import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { Address, Profile } from '../types/database';

const PENDING_ADDRESS_KEY = 'revtec_pending_address_v1';

export interface SignUpAddressInput {
  label: string;
  recipient_name: string;
  recipient_phone: string;
  zip_code: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
}

export interface SignUpData {
  full_name: string;
  email: string;
  phone: string;
  cpf: string;
  password: string;
  address: SignUpAddressInput;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  addresses: Address[];
  isAdmin: boolean;
  isStaff: boolean;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUpWithAddress: (
    data: SignUpData
  ) => Promise<{ error: string | null; requiresEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshAddresses: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchUserData = useCallback(async (currentUser: User | null) => {
    if (!currentUser) {
      setProfile(null);
      setAddresses([]);
      return;
    }

    // Sincronizar endereço pendente de cadastro caso o usuário tenha acabado de confirmar o e-mail
    const pendingRaw = localStorage.getItem(PENDING_ADDRESS_KEY);
    if (pendingRaw) {
      try {
        const parsed = JSON.parse(pendingRaw) as { email?: string; address?: SignUpAddressInput };
        if (parsed?.address && parsed.email?.toLowerCase() === currentUser.email?.toLowerCase()) {
          const { count } = await supabase
            .from('addresses')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', currentUser.id);
          if ((count ?? 0) === 0) {
            await supabase.from('addresses').insert({
              user_id: currentUser.id,
              ...parsed.address,
              complement: parsed.address.complement || null,
              is_default: true,
            });
          }
          localStorage.removeItem(PENDING_ADDRESS_KEY);
        }
      } catch {
        localStorage.removeItem(PENDING_ADDRESS_KEY);
      }
    }

    const [{ data: profileData }, { data: addressData }] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', currentUser.id).maybeSingle(),
      supabase
        .from('addresses')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false }),
    ]);

    if (profileData) {
      setProfile(profileData as Profile);
    }
    setAddresses((addressData as Address[]) ?? []);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (data) setProfile(data as Profile);
  }, [user]);

  const refreshAddresses = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('addresses')
      .select('*')
      .eq('user_id', user.id)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false });
    setAddresses((data as Address[]) ?? []);
  }, [user]);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      await fetchUserData(data.session?.user ?? null);
      if (active) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setUser(newSession?.user ?? null);
      fetchUserData(newSession?.user ?? null).finally(() => {
        if (active) setLoading(false);
      });
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [fetchUserData]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    return { error: error ? error.message : null };
  }, []);

  const signUpWithAddress = useCallback(
    async (data: SignUpData) => {
      localStorage.setItem(
        PENDING_ADDRESS_KEY,
        JSON.stringify({ email: data.email.trim(), address: data.address })
      );

      const { data: signUpRes, error } = await supabase.auth.signUp({
        email: data.email.trim(),
        password: data.password,
        options: {
          emailRedirectTo: `${window.location.origin}/conta`,
          data: {
            full_name: data.full_name.trim(),
            phone: data.phone.trim(),
            cpf: data.cpf.trim(),
          },
        },
      });

      if (error) {
        localStorage.removeItem(PENDING_ADDRESS_KEY);
        return { error: error.message, requiresEmailConfirmation: false };
      }

      const createdUser = signUpRes.user;
      const createdSession = signUpRes.session;

      if (createdUser && createdSession) {
        const { error: addrErr } = await supabase.from('addresses').insert({
          user_id: createdUser.id,
          label: data.address.label || 'Principal',
          recipient_name: data.address.recipient_name || data.full_name,
          recipient_phone: data.address.recipient_phone || data.phone,
          zip_code: data.address.zip_code,
          street: data.address.street,
          number: data.address.number,
          complement: data.address.complement || null,
          neighborhood: data.address.neighborhood,
          city: data.address.city,
          state: data.address.state.toUpperCase(),
          is_default: true,
        });

        if (!addrErr) {
          localStorage.removeItem(PENDING_ADDRESS_KEY);
        }
        await fetchUserData(createdUser);
        return { error: null, requiresEmailConfirmation: false };
      }

      return { error: null, requiresEmailConfirmation: true };
    },
    [fetchUserData]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setAddresses([]);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        addresses,
        isAdmin: profile?.role === 'admin',
        isStaff: profile?.role === 'admin' || profile?.role === 'operator',
        loading,
        signIn,
        signUpWithAddress,
        signOut,
        refreshProfile,
        refreshAddresses,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  }
  return ctx;
}
