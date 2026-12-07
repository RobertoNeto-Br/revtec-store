import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  User,
  MapPin,
  LogOut,
  Plus,
  Trash2,
  Star,
  Truck,
  History,
  ShieldCheck,
  Search,
  Loader2,
  CheckCircle2,
  Edit3,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { supabase } from '../../lib/supabase';
import { fetchAddressByCep } from '../../lib/viacep';
import { formatCep, formatCpf, formatPhone } from '../../lib/format';
import type { Address } from '../../types/database';

interface AddressFormState {
  label: string;
  recipient_name: string;
  recipient_phone: string;
  zip_code: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  is_default: boolean;
}

const emptyAddress: AddressFormState = {
  label: 'Casa',
  recipient_name: '',
  recipient_phone: '',
  zip_code: '',
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city: '',
  state: '',
  is_default: true,
};

export function AccountPage() {
  const {
    user,
    profile,
    addresses,
    isAdmin,
    isStaff,
    loading,
    signIn,
    signUpWithAddress,
    signOut,
    refreshProfile,
    refreshAddresses,
  } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTarget = searchParams.get('redirect');

  // Auth tabs (deslogado)
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [emailConfirmationNotice, setEmailConfirmationNotice] = useState(false);

  // Cadastro com endereço obrigatório
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCpf, setRegCpf] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regAddr, setRegAddr] = useState<AddressFormState>({ ...emptyAddress });
  const [cepLoadingReg, setCepLoadingReg] = useState(false);

  // Perfil logado
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCpf, setEditCpf] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // CRUD de endereços logado
  const [showAddrModal, setShowAddrModal] = useState(false);
  const [editingAddrId, setEditingAddrId] = useState<number | null>(null);
  const [addrForm, setAddrForm] = useState<AddressFormState>({ ...emptyAddress });
  const [cepLoadingModal, setCepLoadingModal] = useState(false);
  const [savingAddr, setSavingAddr] = useState(false);

  useEffect(() => {
    if (profile) {
      setEditName(profile.full_name || '');
      setEditPhone(profile.phone || '');
      setEditCpf(profile.cpf || '');
    }
  }, [profile]);

  const handleLookupCep = async (
    cep: string,
    setter: React.Dispatch<React.SetStateAction<AddressFormState>>,
    setLoadingFlag: (v: boolean) => void
  ) => {
    const clean = cep.replace(/\D/g, '');
    if (clean.length !== 8) {
      showToast('Digite um CEP válido com 8 dígitos.', 'error');
      return;
    }
    setLoadingFlag(true);
    try {
      const data = await fetchAddressByCep(clean);
      if (data) {
        setter((prev) => ({
          ...prev,
          zip_code: formatCep(clean),
          street: data.logradouro || prev.street,
          neighborhood: data.bairro || prev.neighborhood,
          city: data.localidade || prev.city,
          state: data.uf || prev.state,
        }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao buscar CEP.', 'error');
    } finally {
      setLoadingFlag(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    const { error } = await signIn(loginEmail, loginPassword);
    setAuthSubmitting(false);

    if (error) {
      setAuthError('E-mail ou senha inválidos. Confira seus dados e tente novamente.');
      return;
    }
    showToast('Bem-vindo de volta!');
    if (redirectTarget) {
      navigate(redirectTarget, { replace: true });
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (regPassword.length < 6) {
      setAuthError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }

    if (!regAddr.zip_code || !regAddr.street || !regAddr.number || !regAddr.neighborhood || !regAddr.city || !regAddr.state) {
      setAuthError('Preencha o endereço de entrega completo para receber seus pedidos.');
      return;
    }

    setAuthSubmitting(true);
    const { error, requiresEmailConfirmation } = await signUpWithAddress({
      full_name: regName,
      email: regEmail,
      phone: regPhone,
      cpf: regCpf,
      password: regPassword,
      address: {
        label: regAddr.label || 'Principal',
        recipient_name: regAddr.recipient_name || regName,
        recipient_phone: regAddr.recipient_phone || regPhone,
        zip_code: regAddr.zip_code,
        street: regAddr.street,
        number: regAddr.number,
        complement: regAddr.complement,
        neighborhood: regAddr.neighborhood,
        city: regAddr.city,
        state: regAddr.state.toUpperCase(),
      },
    });
    setAuthSubmitting(false);

    if (error) {
      setAuthError(error);
      return;
    }

    if (requiresEmailConfirmation) {
      setEmailConfirmationNotice(true);
      showToast('Cadastro criado! Confirme seu e-mail para entrar.', 'info');
    } else {
      showToast('Conta e endereço cadastrados com sucesso!');
      if (redirectTarget) {
        navigate(redirectTarget, { replace: true });
      }
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: editName.trim(),
        phone: editPhone.trim() || null,
        cpf: editCpf.trim() || null,
      })
      .eq('id', user.id);

    setSavingProfile(false);
    if (error) {
      showToast('Erro ao atualizar perfil: ' + error.message, 'error');
      return;
    }
    await refreshProfile();
    showToast('Dados da conta atualizados!');
  };

  const openNewAddressModal = () => {
    setEditingAddrId(null);
    setAddrForm({
      ...emptyAddress,
      recipient_name: profile?.full_name || '',
      recipient_phone: profile?.phone || '',
      is_default: addresses.length === 0,
    });
    setShowAddrModal(true);
  };

  const openEditAddressModal = (addr: Address) => {
    setEditingAddrId(addr.id);
    setAddrForm({
      label: addr.label,
      recipient_name: addr.recipient_name,
      recipient_phone: addr.recipient_phone,
      zip_code: addr.zip_code,
      street: addr.street,
      number: addr.number,
      complement: addr.complement || '',
      neighborhood: addr.neighborhood,
      city: addr.city,
      state: addr.state,
      is_default: addr.is_default,
    });
    setShowAddrModal(true);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingAddr(true);

    try {
      if (addrForm.is_default) {
        await supabase.from('addresses').update({ is_default: false }).eq('user_id', user.id);
      }

      const payload = {
        user_id: user.id,
        label: addrForm.label.trim() || 'Entrega',
        recipient_name: addrForm.recipient_name.trim(),
        recipient_phone: addrForm.recipient_phone.trim(),
        zip_code: addrForm.zip_code.trim(),
        street: addrForm.street.trim(),
        number: addrForm.number.trim(),
        complement: addrForm.complement.trim() || null,
        neighborhood: addrForm.neighborhood.trim(),
        city: addrForm.city.trim(),
        state: addrForm.state.trim().toUpperCase(),
        is_default: addrForm.is_default,
      };

      if (editingAddrId) {
        const { error } = await supabase
          .from('addresses')
          .update(payload)
          .eq('id', editingAddrId)
          .eq('user_id', user.id);
        if (error) throw error;
        showToast('Endereço atualizado!');
      } else {
        const { error } = await supabase.from('addresses').insert(payload);
        if (error) throw error;
        showToast('Endereço adicionado!');
      }

      await refreshAddresses();
      setShowAddrModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar endereço.', 'error');
    } finally {
      setSavingAddr(false);
    }
  };

  const handleSetDefaultAddress = async (addrId: number) => {
    if (!user) return;
    await supabase.from('addresses').update({ is_default: false }).eq('user_id', user.id);
    await supabase
      .from('addresses')
      .update({ is_default: true })
      .eq('id', addrId)
      .eq('user_id', user.id);
    await refreshAddresses();
    showToast('Endereço padrão atualizado!');
  };

  const handleDeleteAddress = async (addrId: number) => {
    if (!user) return;
    const { error } = await supabase
      .from('addresses')
      .delete()
      .eq('id', addrId)
      .eq('user_id', user.id);
    if (error) {
      showToast('Não foi possível remover o endereço.', 'error');
      return;
    }
    await refreshAddresses();
    showToast('Endereço removido.');
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
      </div>
    );
  }

  // =========================================================================
  // ESTADO DESLOGADO -> LOGIN / CADASTRO (COM ENDEREÇO DE ENTREGA)
  // =========================================================================
  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 px-6 py-7 text-white">
            <h1 className="font-display font-extrabold text-2xl">
              {authTab === 'login' ? 'Acesse sua conta RevTec' : 'Crie sua conta com endereço'}
            </h1>
            <p className="text-sm text-indigo-200 mt-1">
              {authTab === 'login'
                ? 'Acompanhe seus pedidos em tempo real, gerencie endereços e finalize compras mais rápido.'
                : 'Cadastre seus dados e o endereço onde deseja receber seus pedidos.'}
            </p>
          </div>

          {/* Abas */}
          <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => {
                setAuthTab('login');
                setAuthError(null);
              }}
              className={`py-3.5 text-sm font-semibold transition-colors ${
                authTab === 'login'
                  ? 'bg-white text-indigo-600 border-b-2 border-indigo-600'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Já tenho conta (Entrar)
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('register');
                setAuthError(null);
              }}
              className={`py-3.5 text-sm font-semibold transition-colors ${
                authTab === 'register'
                  ? 'bg-white text-indigo-600 border-b-2 border-indigo-600'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Criar Conta (Cadastro)
            </button>
          </div>

          <div className="p-6 sm:p-8">
            {emailConfirmationNotice && (
              <div className="mb-6 p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-sm text-emerald-900">
                  <p className="font-semibold">Cadastro realizado!</p>
                  <p className="mt-0.5">
                    Enviamos um link de confirmação para <strong>{regEmail}</strong>. Após confirmar,
                    faça login e seu endereço já será salvo automaticamente.
                  </p>
                </div>
              </div>
            )}

            {authError && (
              <div className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
                {authError}
              </div>
            )}

            {authTab === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-4 max-w-md mx-auto py-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    E-mail
                  </label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="seuemail@exemplo.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Senha
                  </label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2"
                >
                  {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Entrar na Minha Conta
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-6">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
                    <User className="w-4 h-4 text-indigo-600" />
                    1. Dados Pessoais
                  </h2>
                  <div className="grid sm:grid-cols-2 gap-3.5">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nome Completo *
                      </label>
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => {
                          setRegName(e.target.value);
                          setRegAddr((p) => ({ ...p, recipient_name: e.target.value }));
                        }}
                        placeholder="Ex: Maria Oliveira"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        E-mail *
                      </label>
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="seuemail@exemplo.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        WhatsApp / Telefone *
                      </label>
                      <input
                        type="tel"
                        required
                        value={regPhone}
                        onChange={(e) => {
                          const formatted = formatPhone(e.target.value);
                          setRegPhone(formatted);
                          setRegAddr((p) => ({ ...p, recipient_phone: formatted }));
                        }}
                        placeholder="(11) 99999-9999"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        CPF (para emissão da entrega) *
                      </label>
                      <input
                        type="text"
                        required
                        value={regCpf}
                        onChange={(e) => setRegCpf(formatCpf(e.target.value))}
                        placeholder="000.000.000-00"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Senha (mín. 6 dígitos) *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Crie uma senha forte"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
                    <MapPin className="w-4 h-4 text-indigo-600" />
                    2. Endereço de Entrega (Obrigatório para receber pedidos)
                  </h2>
                  <div className="grid sm:grid-cols-6 gap-3.5">
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        CEP *
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          required
                          value={regAddr.zip_code}
                          onChange={(e) => {
                            const formatted = formatCep(e.target.value);
                            setRegAddr((p) => ({ ...p, zip_code: formatted }));
                            if (formatted.replace(/\D/g, '').length === 8) {
                              handleLookupCep(formatted, setRegAddr, setCepLoadingReg);
                            }
                          }}
                          placeholder="00000-000"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleLookupCep(regAddr.zip_code, setRegAddr, setCepLoadingReg)}
                          className="px-3 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700"
                          title="Buscar CEP"
                        >
                          {cepLoadingReg ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Search className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Apelido (ex: Casa, Trabalho)
                      </label>
                      <input
                        type="text"
                        value={regAddr.label}
                        onChange={(e) => setRegAddr((p) => ({ ...p, label: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Rua / Avenida *
                      </label>
                      <input
                        type="text"
                        required
                        value={regAddr.street}
                        onChange={(e) => setRegAddr((p) => ({ ...p, street: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Número *
                      </label>
                      <input
                        type="text"
                        required
                        value={regAddr.number}
                        onChange={(e) => setRegAddr((p) => ({ ...p, number: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Complemento
                      </label>
                      <input
                        type="text"
                        value={regAddr.complement}
                        onChange={(e) => setRegAddr((p) => ({ ...p, complement: e.target.value }))}
                        placeholder="Apto, Bloco, Casa 2"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Bairro *
                      </label>
                      <input
                        type="text"
                        required
                        value={regAddr.neighborhood}
                        onChange={(e) => setRegAddr((p) => ({ ...p, neighborhood: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Cidade *
                      </label>
                      <input
                        type="text"
                        required
                        value={regAddr.city}
                        onChange={(e) => setRegAddr((p) => ({ ...p, city: e.target.value }))}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        UF *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={2}
                        value={regAddr.state}
                        onChange={(e) =>
                          setRegAddr((p) => ({ ...p, state: e.target.value.toUpperCase() }))
                        }
                        placeholder="SP"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2"
                >
                  {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Criar Conta e Salvar Endereço
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // ESTADO LOGADO -> PÁGINA MINHA CONTA
  // =========================================================================
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Cabeçalho da Conta */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-display font-extrabold text-xl">
            {(profile?.full_name || user.email || 'U').charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display font-extrabold text-2xl text-slate-900">
                {profile?.full_name || 'Minha Conta'}
              </h1>
              {isAdmin && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-900 text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Administrador
                </span>
              )}
              {!isAdmin && isStaff && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Operador
                </span>
              )}
            </div>
            <p className="text-sm text-slate-500">{user.email}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/a-caminho"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Truck className="w-4 h-4 text-indigo-600" />
            A Caminho
          </Link>
          <Link
            to="/historico"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <History className="w-4 h-4 text-slate-600" />
            Histórico
          </Link>
          {isStaff && (
            <Link
              to="/adm/compras-fornecedor"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              {isAdmin ? 'Painel ADM' : 'Painel de Operação'}
            </Link>
          )}
          <button
            onClick={signOut}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 text-sm font-semibold"
          >
            <LogOut className="w-4 h-4" />
            Sair
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Dados Pessoais */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2 mb-4">
            <User className="w-5 h-5 text-indigo-600" />
            Dados Pessoais
          </h2>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nome Completo</label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail</label>
              <input
                type="email"
                disabled
                value={user.email || ''}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Telefone</label>
              <input
                type="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(formatPhone(e.target.value))}
                placeholder="(11) 99999-9999"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">CPF</label>
              <input
                type="text"
                value={editCpf}
                onChange={(e) => setEditCpf(formatCpf(e.target.value))}
                placeholder="000.000.000-00"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2"
            >
              {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
              Salvar Dados
            </button>
          </form>
        </div>

        {/* Endereços de Entrega */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-indigo-600" />
                Endereços de Entrega
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Utilizados para envio direto dos seus pedidos.
              </p>
            </div>
            <button
              onClick={openNewAddressModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              Novo Endereço
            </button>
          </div>

          {addresses.length === 0 ? (
            <div className="p-8 rounded-2xl border-2 border-dashed border-slate-200 text-center">
              <MapPin className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-700">Nenhum endereço cadastrado</p>
              <p className="text-xs text-slate-500 mt-1">
                Cadastre pelo menos um endereço para poder finalizar suas compras.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {addresses.map((addr) => (
                <div
                  key={addr.id}
                  className={`p-4 rounded-xl border transition-colors ${
                    addr.is_default
                      ? 'border-indigo-300 bg-indigo-50/40'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900">{addr.label}</span>
                        {addr.is_default && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-600 text-white">
                            Padrão
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-700 font-medium mt-1">
                        {addr.recipient_name} • {addr.recipient_phone}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {addr.street}, {addr.number}
                        {addr.complement ? ` - ${addr.complement}` : ''} • {addr.neighborhood}
                      </p>
                      <p className="text-xs text-slate-500">
                        {addr.city} - {addr.state} • CEP {addr.zip_code}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      {!addr.is_default && (
                        <button
                          onClick={() => handleSetDefaultAddress(addr.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 hover:bg-white"
                          title="Definir como padrão"
                        >
                          <Star className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        onClick={() => openEditAddressModal(addr)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white"
                        title="Editar"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteAddress(addr.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white"
                        title="Excluir"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal Endereço */}
      {showAddrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setShowAddrModal(false)}
          />
          <div className="relative z-10 w-full max-w-lg bg-white rounded-2xl shadow-2xl p-6 max-h-[90vh] overflow-y-auto animate-fade-in">
            <h3 className="font-display font-bold text-lg text-slate-900 mb-4">
              {editingAddrId ? 'Editar Endereço' : 'Novo Endereço de Entrega'}
            </h3>
            <form onSubmit={handleSaveAddress} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Apelido</label>
                  <input
                    type="text"
                    required
                    value={addrForm.label}
                    onChange={(e) => setAddrForm((p) => ({ ...p, label: e.target.value }))}
                    placeholder="Casa, Trabalho..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">CEP *</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={addrForm.zip_code}
                      onChange={(e) => {
                        const formatted = formatCep(e.target.value);
                        setAddrForm((p) => ({ ...p, zip_code: formatted }));
                        if (formatted.replace(/\D/g, '').length === 8) {
                          handleLookupCep(formatted, setAddrForm, setCepLoadingModal);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => handleLookupCep(addrForm.zip_code, setAddrForm, setCepLoadingModal)}
                      className="px-2.5 rounded-xl border border-slate-300 hover:bg-slate-100"
                    >
                      {cepLoadingModal ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Search className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Destinatário *
                  </label>
                  <input
                    type="text"
                    required
                    value={addrForm.recipient_name}
                    onChange={(e) => setAddrForm((p) => ({ ...p, recipient_name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Telefone *
                  </label>
                  <input
                    type="tel"
                    required
                    value={addrForm.recipient_phone}
                    onChange={(e) =>
                      setAddrForm((p) => ({ ...p, recipient_phone: formatPhone(e.target.value) }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Rua *</label>
                  <input
                    type="text"
                    required
                    value={addrForm.street}
                    onChange={(e) => setAddrForm((p) => ({ ...p, street: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Número *</label>
                  <input
                    type="text"
                    required
                    value={addrForm.number}
                    onChange={(e) => setAddrForm((p) => ({ ...p, number: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Complemento
                  </label>
                  <input
                    type="text"
                    value={addrForm.complement}
                    onChange={(e) => setAddrForm((p) => ({ ...p, complement: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Bairro *</label>
                  <input
                    type="text"
                    required
                    value={addrForm.neighborhood}
                    onChange={(e) => setAddrForm((p) => ({ ...p, neighborhood: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cidade *</label>
                  <input
                    type="text"
                    required
                    value={addrForm.city}
                    onChange={(e) => setAddrForm((p) => ({ ...p, city: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">UF *</label>
                  <input
                    type="text"
                    required
                    maxLength={2}
                    value={addrForm.state}
                    onChange={(e) =>
                      setAddrForm((p) => ({ ...p, state: e.target.value.toUpperCase() }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm uppercase"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-1">
                <input
                  type="checkbox"
                  checked={addrForm.is_default}
                  onChange={(e) => setAddrForm((p) => ({ ...p, is_default: e.target.checked }))}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Definir como endereço padrão para entregas
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddrModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAddr}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center gap-2"
                >
                  {savingAddr && <Loader2 className="w-4 h-4 animate-spin" />}
                  Salvar Endereço
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
