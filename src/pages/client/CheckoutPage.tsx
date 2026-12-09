import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  MapPin,
  CreditCard,
  QrCode,
  FileText,
  ShieldCheck,
  Clock,
  Loader2,
  Plus,
  Search,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { useToast } from '../../contexts/ToastContext';
import { supabase } from '../../lib/supabase';
import { fetchAddressByCep } from '../../lib/viacep';
import {
  copyToClipboard,
  formatBRL,
  formatCep,
  formatCpf,
  formatPhone,
  getEffectivePrice,
} from '../../lib/format';

export function CheckoutPage() {
  const { user, profile, addresses, refreshAddresses } = useAuth();
  const { items, subtotal, discountTotal, shippingCost, total, clearCart } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);
  const [showNewAddr, setShowNewAddr] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);
  const [savingAddr, setSavingAddr] = useState(false);

  const [newAddr, setNewAddr] = useState({
    label: 'Casa',
    recipient_name: profile?.full_name || '',
    recipient_phone: profile?.phone || '',
    zip_code: '',
    street: '',
    number: '',
    complement: '',
    neighborhood: '',
    city: '',
    state: '',
  });

  const [paymentTab, setPaymentTab] = useState<'pix' | 'card'>('pix');
  const [payerEmail, setPayerEmail] = useState(profile?.email || user?.email || '');
  const [payerCpf, setPayerCpf] = useState(profile?.cpf ? formatCpf(profile.cpf) : '');
  const [showPayerEditor, setShowPayerEditor] = useState(false);
  const [processingPayment, setProcessingPayment] = useState(false);
  const [pixOrder, setPixOrder] = useState<{
    order_id: number;
    order_code: string;
    total_amount: number;
    qr_code: string | null;
    qr_code_base64: string | null;
    ticket_url: string | null;
  } | null>(null);
  const [checkingPix, setCheckingPix] = useState(false);
  const [brickLoading, setBrickLoading] = useState(false);
  const [brickError, setBrickError] = useState<string | null>(null);
  const [sandboxOrder, setSandboxOrder] = useState<{
    order_id: number;
    order_code: string;
    total_amount: number;
    message?: string;
  } | null>(null);
  const [sandboxMethod, setSandboxMethod] = useState<'pix' | 'credit_card' | 'boleto'>('pix');
  const [confirmingSandbox, setConfirmingSandbox] = useState(false);
  const mpPublicKey = import.meta.env.VITE_MERCADOPAGO_PUBLIC_KEY as string | undefined;

  useEffect(() => {
    if (!payerEmail && (profile?.email || user?.email)) {
      setPayerEmail(profile?.email || user?.email || '');
    }
    if (!payerCpf && profile?.cpf) {
      setPayerCpf(formatCpf(profile.cpf));
    }
  }, [profile?.email, profile?.cpf, user?.email, payerEmail, payerCpf]);

  useEffect(() => {
    if (addresses.length > 0 && selectedAddressId === null) {
      const def = addresses.find((a) => a.is_default) ?? addresses[0];
      setSelectedAddressId(def.id);
    }
  }, [addresses, selectedAddressId]);

  const handleCepLookup = async (cep: string) => {
    const clean = cep.replace(/\D/g, '');
    if (clean.length !== 8) return;
    setCepLoading(true);
    try {
      const data = await fetchAddressByCep(clean);
      if (data) {
        setNewAddr((p) => ({
          ...p,
          zip_code: formatCep(clean),
          street: data.logradouro || p.street,
          neighborhood: data.bairro || p.neighborhood,
          city: data.localidade || p.city,
          state: data.uf || p.state,
        }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'CEP não encontrado.', 'error');
    } finally {
      setCepLoading(false);
    }
  };

  const handleSaveNewAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingAddr(true);
    const { data, error } = await supabase
      .from('addresses')
      .insert({
        user_id: user.id,
        label: newAddr.label || 'Entrega',
        recipient_name: newAddr.recipient_name || profile?.full_name || 'Cliente',
        recipient_phone: newAddr.recipient_phone || profile?.phone || '',
        zip_code: newAddr.zip_code,
        street: newAddr.street,
        number: newAddr.number,
        complement: newAddr.complement || null,
        neighborhood: newAddr.neighborhood,
        city: newAddr.city,
        state: newAddr.state.toUpperCase(),
        is_default: addresses.length === 0,
      })
      .select('id')
      .single();

    setSavingAddr(false);
    if (error || !data) {
      showToast('Erro ao salvar endereço: ' + (error?.message ?? ''), 'error');
      return;
    }

    await refreshAddresses();
    setSelectedAddressId(data.id);
    setShowNewAddr(false);
    showToast('Endereço cadastrado e selecionado!');
  };

  const handleStartPixCheckout = async () => {
    if (!selectedAddressId) {
      showToast('Selecione ou cadastre um endereço de entrega antes de pagar.', 'error');
      return;
    }
    if (items.length === 0) {
      showToast('Seu carrinho está vazio.', 'error');
      return;
    }

    setProcessingPayment(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-payment-checkout', {
        body: {
          items: items.map((i) => ({ product_id: i.product.id, quantity: i.quantity })),
          address_id: selectedAddressId,
          payment_method: 'pix',
          payer_email: payerEmail.trim(),
          payer_cpf: payerCpf,
          device_id: window.MP_DEVICE_SESSION_ID || undefined,
        },
      });

      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);

      if (data?.mode === 'mercadopago_pix') {
        setPixOrder({
          order_id: data.order_id,
          order_code: data.order_code,
          total_amount: data.total_amount,
          qr_code: data.qr_code,
          qr_code_base64: data.qr_code_base64,
          ticket_url: data.ticket_url,
        });
        showToast('QR Code Pix gerado! Escaneie ou copie o código.');
        return;
      }

      if (data?.mode === 'sandbox_local') {
        setSandboxOrder({
          order_id: data.order_id,
          order_code: data.order_code,
          total_amount: data.total_amount,
          message: data.message,
        });
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Não foi possível iniciar o pagamento.',
        'error'
      );
    } finally {
      setProcessingPayment(false);
    }
  };

  const handleCheckPixStatus = async (silent = false) => {
    if (!pixOrder) return;
    if (!silent) setCheckingPix(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-payment-checkout', {
        body: { action: 'check_status', order_id: pixOrder.order_id },
      });
      if (error || data?.error) {
        if (!silent) showToast(data?.error || error?.message || 'Erro ao verificar Pix.', 'error');
        return;
      }
      if (data?.paid) {
        clearCart();
        showToast('Pagamento Pix confirmado! Acompanhe em A Caminho.');
        navigate(`/a-caminho?order=${encodeURIComponent(pixOrder.order_code)}`);
      } else if (!silent) {
        showToast('Pagamento ainda pendente. Aguarde alguns segundos após pagar.', 'info');
      }
    } finally {
      if (!silent) setCheckingPix(false);
    }
  };

  useEffect(() => {
    if (!pixOrder) return;

    const channel = supabase
      .channel(`pix-order-${pixOrder.order_id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${pixOrder.order_id}`,
        },
        (payload) => {
          const next = payload.new as { payment_status?: string };
          if (next?.payment_status === 'paid') {
            clearCart();
            showToast('Pagamento Pix confirmado! Acompanhe em A Caminho.');
            navigate(`/a-caminho?order=${encodeURIComponent(pixOrder.order_code)}`);
          }
        }
      )
      .subscribe();

    const interval = window.setInterval(async () => {
      const { data } = await supabase.functions.invoke('create-payment-checkout', {
        body: { action: 'check_status', order_id: pixOrder.order_id },
      });
      if (data?.paid) {
        clearCart();
        showToast('Pagamento Pix confirmado! Acompanhe em A Caminho.');
        navigate(`/a-caminho?order=${encodeURIComponent(pixOrder.order_code)}`);
      }
    }, 5000);

    return () => {
      window.clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [pixOrder, clearCart, navigate, showToast]);

  useEffect(() => {
    if (paymentTab !== 'card' || !mpPublicKey || !selectedAddressId || total <= 0 || pixOrder || sandboxOrder) {
      return;
    }

    let cancelled = false;
    let controller: { unmount: () => Promise<void> | void } | null = null;
    setBrickLoading(true);
    setBrickError(null);

    const mountBrick = async () => {
      for (let i = 0; i < 15; i += 1) {
        if (window.MercadoPago) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      if (cancelled) return;
      if (!window.MercadoPago) {
        setBrickError('Não foi possível carregar o formulário de cartão do Mercado Pago.');
        setBrickLoading(false);
        return;
      }

      const container = document.getElementById('mp-card-brick-container');
      if (container) container.innerHTML = '';

      const mp = new window.MercadoPago(mpPublicKey, { locale: 'pt-BR' });
      const bricks = mp.bricks();

      try {
        controller = await bricks.create('cardPayment', 'mp-card-brick-container', {
          initialization: {
            amount: total,
            payer: {
              email: payerEmail.trim() || undefined,
            },
          },
          customization: {
            visual: { style: { theme: 'default' } },
            paymentMethods: { maxInstallments: 12 },
          },
          callbacks: {
            onReady: () => {
              if (!cancelled) setBrickLoading(false);
            },
            onSubmit: async (cardFormData: unknown) => {
              const { data, error } = await supabase.functions.invoke('create-payment-checkout', {
                body: {
                  items: items.map((i) => ({ product_id: i.product.id, quantity: i.quantity })),
                  address_id: selectedAddressId,
                  payment_method: 'card',
                  card_form_data: cardFormData,
                  payer_email: payerEmail.trim(),
                  payer_cpf: payerCpf,
                  device_id: window.MP_DEVICE_SESSION_ID || undefined,
                },
              });

              if (error || data?.error) {
                const msg = data?.error || error?.message || 'Pagamento recusado.';
                showToast(msg, 'error');
                throw new Error(msg);
              }

              if (data?.mode === 'sandbox_local') {
                setSandboxOrder({
                  order_id: data.order_id,
                  order_code: data.order_code,
                  total_amount: data.total_amount,
                  message: data.message,
                });
                return;
              }

              clearCart();
              if (data?.status === 'approved') {
                showToast('Pagamento aprovado no Cartão!');
              } else {
                showToast('Pagamento recebido e em análise!', 'info');
              }
              navigate(`/a-caminho?order=${encodeURIComponent(data.order_code)}`);
            },
            onError: () => {
              if (!cancelled) {
                setBrickLoading(false);
                setBrickError('Erro ao carregar formulário de cartão.');
              }
            },
          },
        });
      } catch (err) {
        if (!cancelled) {
          setBrickLoading(false);
          setBrickError(err instanceof Error ? err.message : 'Erro no formulário de cartão.');
        }
      }
    };

    mountBrick();

    return () => {
      cancelled = true;
      if (controller) {
        try {
          controller.unmount();
        } catch {
          // ignore
        }
      }
    };
  }, [paymentTab, mpPublicKey, selectedAddressId, total, pixOrder, sandboxOrder, items, payerEmail, payerCpf, clearCart, navigate, showToast]);

  const handleConfirmSandbox = async () => {
    if (!sandboxOrder) return;
    setConfirmingSandbox(true);
    try {
      const { data, error } = await supabase.functions.invoke('confirm-sandbox-payment', {
        body: {
          order_id: sandboxOrder.order_id,
          payment_method: sandboxMethod,
        },
      });

      if (error || data?.error) {
        throw new Error(data?.error || error?.message || 'Erro na confirmação');
      }

      clearCart();
      showToast(`Pedido ${sandboxOrder.order_code} pago! Acompanhe em A Caminho.`);
      navigate(`/a-caminho?order=${encodeURIComponent(sandboxOrder.order_code)}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao confirmar pagamento.', 'error');
    } finally {
      setConfirmingSandbox(false);
    }
  };

  if (items.length === 0 && !sandboxOrder && !pixOrder) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <div className="bg-white rounded-3xl border border-slate-200 p-10">
          <h1 className="font-display font-bold text-2xl text-slate-900">Carrinho vazio</h1>
          <p className="text-sm text-slate-500 mt-2">
            Adicione produtos ao carrinho para concluir seu pedido.
          </p>
          <Link
            to="/produtos"
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
          >
            <ArrowLeft className="w-4 h-4" />
            Explorar Produtos
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6">
        <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900">
          Finalizar Compra
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Confirme o endereço onde você deseja receber seu pedido e escolha a forma de pagamento.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Esquerda: Endereço + Aviso */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-indigo-600" />
                1. Endereço de Entrega
              </h2>
              <button
                type="button"
                onClick={() => setShowNewAddr((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                <Plus className="w-4 h-4" />
                {showNewAddr ? 'Cancelar' : 'Cadastrar Novo'}
              </button>
            </div>

            {showNewAddr ? (
              <form onSubmit={handleSaveNewAddress} className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">CEP *</label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        required
                        value={newAddr.zip_code}
                        onChange={(e) => {
                          const f = formatCep(e.target.value);
                          setNewAddr((p) => ({ ...p, zip_code: f }));
                          if (f.replace(/\D/g, '').length === 8) handleCepLookup(f);
                        }}
                        placeholder="00000-000"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => handleCepLookup(newAddr.zip_code)}
                        className="px-2.5 rounded-xl border border-slate-300 bg-white"
                      >
                        {cepLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Destinatário *</label>
                    <input
                      type="text"
                      required
                      value={newAddr.recipient_name}
                      onChange={(e) => setNewAddr((p) => ({ ...p, recipient_name: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Rua *</label>
                    <input
                      type="text"
                      required
                      value={newAddr.street}
                      onChange={(e) => setNewAddr((p) => ({ ...p, street: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Número *</label>
                    <input
                      type="text"
                      required
                      value={newAddr.number}
                      onChange={(e) => setNewAddr((p) => ({ ...p, number: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Bairro *</label>
                    <input
                      type="text"
                      required
                      value={newAddr.neighborhood}
                      onChange={(e) => setNewAddr((p) => ({ ...p, neighborhood: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Telefone *</label>
                    <input
                      type="tel"
                      required
                      value={newAddr.recipient_phone}
                      onChange={(e) =>
                        setNewAddr((p) => ({ ...p, recipient_phone: formatPhone(e.target.value) }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Cidade *</label>
                    <input
                      type="text"
                      required
                      value={newAddr.city}
                      onChange={(e) => setNewAddr((p) => ({ ...p, city: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">UF *</label>
                    <input
                      type="text"
                      required
                      maxLength={2}
                      value={newAddr.state}
                      onChange={(e) =>
                        setNewAddr((p) => ({ ...p, state: e.target.value.toUpperCase() }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm uppercase"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingAddr}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
                >
                  {savingAddr ? 'Salvando...' : 'Salvar e Usar Este Endereço'}
                </button>
              </form>
            ) : addresses.length === 0 ? (
              <div className="p-6 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
                Você ainda não tem endereço cadastrado. Clique em <strong>Cadastrar Novo</strong> acima para informar onde receberá sua compra.
              </div>
            ) : (
              <div className="space-y-3">
                {addresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
                      selectedAddressId === addr.id
                        ? 'border-indigo-600 bg-indigo-50/50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="shipping_address"
                      checked={selectedAddressId === addr.id}
                      onChange={() => setSelectedAddressId(addr.id)}
                      className="mt-1 text-indigo-600"
                    />
                    <div className="text-sm">
                      <p className="font-semibold text-slate-900">
                        {addr.label} — {addr.recipient_name}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {addr.street}, {addr.number}
                        {addr.complement ? ` - ${addr.complement}` : ''} • {addr.neighborhood}
                      </p>
                      <p className="text-xs text-slate-500">
                        {addr.city} - {addr.state} • CEP {addr.zip_code} • {addr.recipient_phone}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="bg-sky-50 border border-sky-200 rounded-2xl p-5 flex items-start gap-3">
            <Clock className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-sky-950">
              <p className="font-bold">Como funciona a entrega?</p>
              <p className="mt-1 text-sky-800">
                Após a confirmação do pagamento, nossa equipe separa seu pedido e realiza o envio para o seu endereço. Você acompanha cada etapa e o código de rastreio em tempo real na aba <strong>A Caminho</strong>.
              </p>
            </div>
          </div>
        </div>

        {/* Direita: Resumo + Pagamento */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
          <h2 className="font-display font-bold text-lg text-slate-900">Resumo do Pedido</h2>

          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {items.map(({ product, quantity }) => {
              const unit = getEffectivePrice(product.sale_price, product.promo_price, product.is_promo);
              return (
                <div key={product.id} className="flex items-center gap-3 text-sm">
                  <img
                    src={product.image_url}
                    alt={product.title}
                    className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-100 p-0.5 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-slate-900 truncate">{product.title}</p>
                    <p className="text-xs text-slate-500">
                      {quantity}x {formatBRL(unit)}
                    </p>
                  </div>
                  <span className="font-semibold text-slate-900">
                    {formatBRL(unit * quantity)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span>{formatBRL(subtotal)}</span>
            </div>
            {discountTotal > 0 && (
              <div className="flex justify-between text-emerald-600 font-medium">
                <span>Desconto em promoções</span>
                <span>-{formatBRL(discountTotal)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-600">
              <span>Frete</span>
              <span>{shippingCost === 0 ? 'Grátis' : formatBRL(shippingCost)}</span>
            </div>
            <div className="flex justify-between text-lg font-extrabold text-slate-900 pt-2 border-t border-slate-200">
              <span>Total</span>
              <span>{formatBRL(total)}</span>
            </div>
          </div>

          {pixOrder ? (
            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-4 animate-fade-in text-center">
              <div className="flex items-center justify-between text-xs">
                <span className="px-2.5 py-0.5 rounded-full font-bold bg-emerald-600 text-white">
                  Pix QR Code
                </span>
                <span className="font-semibold text-slate-600">Pedido {pixOrder.order_code}</span>
              </div>

              {pixOrder.qr_code_base64 && (
                <img
                  src={`data:image/png;base64,${pixOrder.qr_code_base64}`}
                  alt="QR Code Pix"
                  className="w-56 h-56 mx-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
                />
              )}

              {pixOrder.qr_code && (
                <div className="space-y-2 text-left">
                  <p className="text-[11px] font-semibold text-slate-600">Pix Copia e Cola:</p>
                  <div className="p-2.5 rounded-xl bg-white border border-slate-200 text-[11px] font-mono text-slate-700 break-all max-h-20 overflow-y-auto">
                    {pixOrder.qr_code}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(pixOrder.qr_code!);
                      if (ok) showToast('Código Pix copiado!');
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                  >
                    Copiar Código Pix
                  </button>
                </div>
              )}

              <p className="text-xs text-emerald-900 font-medium">
                Aguardando pagamento... a tela confirma automaticamente em segundos.
              </p>

              <button
                type="button"
                onClick={() => handleCheckPixStatus(false)}
                disabled={checkingPix}
                className="w-full py-2.5 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                {checkingPix && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Já fiz o Pix — verificar agora
              </button>
            </div>
          ) : !sandboxOrder ? (
            <div className="space-y-4">
              {/* Abas Pix / Cartão */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => setPaymentTab('pix')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    paymentTab === 'pix'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                  Pix (QR Code)
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentTab('card')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    paymentTab === 'card'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CreditCard className="w-4 h-4" />
                  Cartão de Crédito
                </button>
              </div>

              {paymentTab === 'pix' ? (
                <div className="space-y-3">
                  {payerEmail.trim() && payerCpf.replace(/\D/g, '').length === 11 && !showPayerEditor ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                      <span className="text-slate-600 truncate">
                        Pagador: <strong className="text-slate-900">{payerEmail}</strong> • CPF{' '}
                        <strong className="text-slate-900">{payerCpf}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPayerEditor(true)}
                        className="text-indigo-600 hover:underline font-semibold shrink-0"
                      >
                        Alterar dados do pagador
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            E-mail do Pagador
                          </label>
                          <input
                            type="email"
                            value={payerEmail}
                            onChange={(e) => setPayerEmail(e.target.value)}
                            placeholder="seu@email.com"
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            CPF do Pagador
                          </label>
                          <input
                            type="text"
                            value={payerCpf}
                            onChange={(e) => setPayerCpf(formatCpf(e.target.value))}
                            placeholder="000.000.000-00"
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                          />
                        </div>
                      </div>
                      {payerEmail.trim() && payerCpf.replace(/\D/g, '').length === 11 && (
                        <button
                          type="button"
                          onClick={() => setShowPayerEditor(false)}
                          className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                        >
                          Ocultar dados do pagador
                        </button>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleStartPixCheckout}
                    disabled={processingPayment || !selectedAddressId}
                    className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2"
                  >
                    {processingPayment ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <QrCode className="w-4 h-4" />
                    )}
                    Gerar QR Code Pix ({formatBRL(total)})
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {!mpPublicKey ? (
                    <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-3">
                      Chave pública do Mercado Pago não configurada.
                    </p>
                  ) : !selectedAddressId ? (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                      Selecione um endereço de entrega para liberar o pagamento por cartão.
                    </p>
                  ) : (
                    <>
                      {brickLoading && (
                        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                          <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                          Carregando formulário seguro do Mercado Pago...
                        </div>
                      )}
                      {brickError && (
                        <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-3">
                          {brickError}
                        </p>
                      )}
                      <div id="mp-card-brick-container" />
                    </>
                  )}
                </div>
              )}

              <p className="text-[11px] text-center text-slate-500 flex items-center justify-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Pagamento processado com segurança direto no site via Mercado Pago.
              </p>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 space-y-4 animate-fade-in">
              <div>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500 text-white">
                  Simulador Local (Token MP não configurado)
                </span>
                <h3 className="mt-2 font-bold text-slate-900 text-sm">
                  Pedido {sandboxOrder.order_code} criado!
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  O segredo <strong>MERCADOPAGO_ACCESS_TOKEN</strong> ainda não foi configurado no Supabase, por isso o QR Code Pix e o Cartão reais não abriram. Use o simulador abaixo para testar o pedido ou configure o token no painel do Supabase:
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setSandboxMethod('pix')}
                  className={`p-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1 ${
                    sandboxMethod === 'pix'
                      ? 'bg-white border-indigo-600 text-indigo-700 shadow-xs'
                      : 'bg-white/60 border-slate-200 text-slate-600'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                  Pix
                </button>
                <button
                  type="button"
                  onClick={() => setSandboxMethod('credit_card')}
                  className={`p-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1 ${
                    sandboxMethod === 'credit_card'
                      ? 'bg-white border-indigo-600 text-indigo-700 shadow-xs'
                      : 'bg-white/60 border-slate-200 text-slate-600'
                  }`}
                >
                  <CreditCard className="w-4 h-4" />
                  Cartão
                </button>
                <button
                  type="button"
                  onClick={() => setSandboxMethod('boleto')}
                  className={`p-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1 ${
                    sandboxMethod === 'boleto'
                      ? 'bg-white border-indigo-600 text-indigo-700 shadow-xs'
                      : 'bg-white/60 border-slate-200 text-slate-600'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  Boleto
                </button>
              </div>

              <button
                type="button"
                onClick={handleConfirmSandbox}
                disabled={confirmingSandbox}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2"
              >
                {confirmingSandbox ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                Confirmar Pagamento ({formatBRL(sandboxOrder.total_amount)})
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
