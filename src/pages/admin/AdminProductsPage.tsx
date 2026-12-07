import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Edit3,
  Trash2,
  ExternalLink,
  Upload,
  Loader2,
  AlertTriangle,
  Sparkles,
  Search,
  Lock,
  Globe,
  Wand2,
  Link2,
  Images,
  X,
  ArrowUpCircle,
} from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { supabase } from '../../lib/supabase';
import { calcMargin, formatBRL } from '../../lib/format';
import type { ProductWithSourcing, StockStatus } from '../../types/database';

interface ProductFormState {
  title: string;
  description: string;
  category: string;
  image_url: string;
  gallery_urls: string[];
  sale_price: string;
  is_promo: boolean;
  promo_price: string;
  promo_badge: string;
  stock_status: StockStatus;
  is_active: boolean;
  // Dados privados do fornecedor (somente ADM)
  supplier_name: string;
  supplier_url: string;
  supplier_sku: string;
  cost_price: string;
  notes: string;
}

const emptyForm: ProductFormState = {
  title: '',
  description: '',
  category: 'Periféricos',
  image_url: '',
  gallery_urls: [],
  sale_price: '',
  is_promo: false,
  promo_price: '',
  promo_badge: 'OFERTA',
  stock_status: 'available',
  is_active: true,
  supplier_name: 'Mercado Livre',
  supplier_url: '',
  supplier_sku: '',
  cost_price: '',
  notes: '',
};

const SUPPLIER_SUGGESTIONS = [
  'Mercado Livre',
  'Amazon Brasil',
  'Shopee Oficial',
  'AliExpress',
  'Kabum',
  'Magalu',
];

export function AdminProductsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [products, setProducts] = useState<ProductWithSourcing[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<ProductFormState>({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [extraImageUrl, setExtraImageUrl] = useState('');
  const [importUrl, setImportUrl] = useState('');
  const [pricingMode, setPricingMode] = useState<'fixed' | 'percent'>('fixed');
  const [fixedMarkup, setFixedMarkup] = useState('20');
  const [desiredMargin, setDesiredMargin] = useState('25');
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('products')
      .select('*, product_sourcing(*)')
      .order('created_at', { ascending: false });

    if (error) {
      showToast('Erro ao carregar produtos: ' + error.message, 'error');
    } else {
      const normalized = ((data as Array<Record<string, unknown>>) ?? []).map((row) => {
        const sourcing = Array.isArray(row.product_sourcing)
          ? row.product_sourcing[0] ?? null
          : row.product_sourcing ?? null;
        return { ...row, product_sourcing: sourcing } as ProductWithSourcing;
      });
      setProducts(normalized);
    }
    setLoading(false);
  }, [showToast]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.product_sourcing?.supplier_name || '').toLowerCase().includes(q)
    );
  }, [products, search]);

  // Cálculos de margem em tempo real
  const marginPreview = useMemo(() => {
    const cost = Number(form.cost_price.replace(',', '.')) || 0;
    const sale = Number(form.sale_price.replace(',', '.')) || 0;
    const promo = Number(form.promo_price.replace(',', '.')) || 0;

    const regular = calcMargin(sale, cost);
    const promotional = form.is_promo && promo > 0 ? calcMargin(promo, cost) : null;
    const hasLossRisk =
      (sale > 0 && sale <= cost) || (form.is_promo && promo > 0 && promo <= cost);

    return { cost, sale, promo, regular, promotional, hasLossRisk };
  }, [form.cost_price, form.sale_price, form.promo_price, form.is_promo]);

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const ext = file.name.split('.').pop() || 'jpg';
      const filePath = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from('product-images')
        .upload(filePath, file, { upsert: true });

      if (uploadErr) throw uploadErr;

      const { data: pubData } = supabase.storage.from('product-images').getPublicUrl(filePath);
      setForm((prev) => ({ ...prev, image_url: pubData.publicUrl }));
      showToast('Imagem enviada para a nuvem!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro no upload da imagem.', 'error');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleUploadGalleryImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setUploadingGallery(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of files) {
        const ext = file.name.split('.').pop() || 'jpg';
        const filePath = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('product-images')
          .upload(filePath, file, { upsert: true });
        if (uploadErr) throw uploadErr;
        const { data: pubData } = supabase.storage.from('product-images').getPublicUrl(filePath);
        uploadedUrls.push(pubData.publicUrl);
      }

      setForm((prev) => ({
        ...prev,
        gallery_urls: Array.from(new Set([...prev.gallery_urls, ...uploadedUrls])),
      }));
      showToast(`${uploadedUrls.length} foto(s) adicionada(s) à galeria!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro no upload das fotos.', 'error');
    } finally {
      setUploadingGallery(false);
      e.target.value = '';
    }
  };

  const handleAddExtraImageUrl = () => {
    const trimmed = extraImageUrl.trim();
    if (!trimmed) return;
    try {
      new URL(trimmed);
    } catch {
      showToast('Informe uma URL de imagem válida.', 'error');
      return;
    }
    setForm((prev) => ({
      ...prev,
      gallery_urls: Array.from(new Set([...prev.gallery_urls, trimmed])),
    }));
    setExtraImageUrl('');
  };

  const handleRemoveGalleryImage = (urlToRemove: string) => {
    setForm((prev) => ({
      ...prev,
      gallery_urls: prev.gallery_urls.filter((u) => u !== urlToRemove),
    }));
  };

  const handlePromoteGalleryImage = (urlToPromote: string) => {
    setForm((prev) => {
      const rest = prev.gallery_urls.filter((u) => u !== urlToPromote);
      if (prev.image_url && prev.image_url !== urlToPromote) {
        rest.unshift(prev.image_url);
      }
      return {
        ...prev,
        image_url: urlToPromote,
        gallery_urls: Array.from(new Set(rest)),
      };
    });
  };

  const openCreateForm = () => {
    setEditingId(null);
    setForm({ ...emptyForm });
    setImportUrl('');
    setImportNotice(null);
    setShowForm(true);
  };

  const openEditForm = (product: ProductWithSourcing) => {
    setEditingId(product.id);
    setImportUrl(product.product_sourcing?.supplier_url || '');
    setImportNotice(null);
    setForm({
      title: product.title,
      description: product.description,
      category: product.category,
      image_url: product.image_url,
      gallery_urls: product.gallery_urls ?? [],
      sale_price: String(product.sale_price),
      is_promo: product.is_promo,
      promo_price: product.promo_price ? String(product.promo_price) : '',
      promo_badge: product.promo_badge || 'OFERTA',
      stock_status: product.stock_status,
      is_active: product.is_active,
      supplier_name: product.product_sourcing?.supplier_name || 'Mercado Livre',
      supplier_url: product.product_sourcing?.supplier_url || '',
      supplier_sku: product.product_sourcing?.supplier_sku || '',
      cost_price: product.product_sourcing ? String(product.product_sourcing.cost_price) : '',
      notes: product.product_sourcing?.notes || '',
    });
    setShowForm(true);
  };

  const roundUpWholePrice = (value: number): number => {
    if (!Number.isFinite(value) || value <= 0) return 0;
    if (value >= 100) return Math.ceil(value / 10) * 10;
    if (value >= 20) return Math.ceil(value / 5) * 5;
    return Math.ceil(value);
  };

  const suggestSalePrice = (cost: number): string => {
    if (!Number.isFinite(cost) || cost <= 0) return '';
    if (pricingMode === 'fixed') {
      const add = Number(fixedMarkup.replace(',', '.'));
      const safeAdd = Number.isFinite(add) && add >= 1 ? add : 20;
      return roundUpWholePrice(cost + safeAdd).toFixed(2);
    }
    const margin = Number(desiredMargin.replace(',', '.'));
    const safeMargin = Number.isFinite(margin) && margin > 0 && margin < 95 ? margin : 25;
    const raw = cost / (1 - safeMargin / 100);
    const rounded = roundUpWholePrice(Math.max(cost + 1, raw));
    return rounded.toFixed(2);
  };

  const handleApplyPricingRule = () => {
    const cost = Number(form.cost_price.replace(',', '.'));
    if (!Number.isFinite(cost) || cost <= 0) {
      showToast('Informe o preço de custo no fornecedor primeiro.', 'error');
      return;
    }
    const suggested = suggestSalePrice(cost);
    if (!suggested) return;
    setForm((prev) => ({ ...prev, sale_price: suggested }));
    showToast(`Preço de venda atualizado para ${formatBRL(Number(suggested))}.`);
  };

  const handleSuggestSafePromo = () => {
    const cost = Number(form.cost_price.replace(',', '.'));
    const sale = Number(form.sale_price.replace(',', '.'));
    if (!Number.isFinite(cost) || cost <= 0 || !Number.isFinite(sale) || sale <= cost + 1) {
      showToast('O preço de venda precisa estar acima do custo para calcular uma promoção segura.', 'error');
      return;
    }
    const markup = sale - cost;
    let promo = Math.ceil(cost + markup / 2);
    if (promo >= sale) promo = Math.floor(sale - 1);
    if (promo <= cost) promo = Number((cost + markup / 2).toFixed(2));
    setForm((prev) => ({ ...prev, promo_price: promo.toFixed(2) }));
    showToast(`Promoção segura sugerida: ${formatBRL(promo)} (lucro de ${formatBRL(promo - cost)}).`);
  };

  const parseImportInput = (
    raw: string
  ): { url: string | null; textPrice: number | null; textTitle: string | null } => {
    const urlMatch = raw.match(/https?:\/\/[^\s<>"]+/i);
    const url = urlMatch ? urlMatch[0].replace(/[.,;!?)\]]+$/, '') : null;

    const priceMatch = raw.match(
      /R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i
    );
    let textPrice: number | null = null;
    if (priceMatch?.[1]) {
      const normalized = priceMatch[1].includes(',')
        ? priceMatch[1].replace(/\./g, '').replace(',', '.')
        : priceMatch[1];
      const parsed = Number(normalized);
      if (Number.isFinite(parsed) && parsed > 0) textPrice = parsed;
    }

    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 4 && !/^https?:\/\//i.test(l) && !/^R\$\s*\d/i.test(l));
    const textTitle = lines[0] ? lines[0].slice(0, 120) : null;

    return { url, textPrice, textTitle };
  };

  const handleRoundUpSalePrice = () => {
    const current = Number(form.sale_price.replace(',', '.'));
    const cost = Number(form.cost_price.replace(',', '.'));
    const base = Number.isFinite(current) && current > 0 ? current : cost;
    if (!Number.isFinite(base) || base <= 0) return;
    setForm((prev) => ({
      ...prev,
      sale_price: roundUpWholePrice(base).toFixed(2),
    }));
  };

  const handleImportFromUrl = async () => {
    const rawInput = importUrl.trim();
    if (!rawInput) {
      showToast('Cole o link do produto ou a mensagem do grupo de promoções primeiro.', 'error');
      return;
    }

    const parsed = parseImportInput(rawInput);
    if (!parsed.url) {
      showToast('Nenhum link (https://...) encontrado no texto colado.', 'error');
      return;
    }

    setImporting(true);
    setImportNotice(null);

    try {
      const { data, error } = await supabase.functions.invoke('import-product-url', {
        body: { url: parsed.url },
      });

      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);

      const siteCost =
        typeof data?.cost_price === 'number' && data.cost_price > 0 ? data.cost_price : null;
      const importedCost = siteCost ?? parsed.textPrice;
      const rescuedFromText = siteCost === null && parsed.textPrice !== null;

      setForm((prev) => ({
        ...prev,
        title: data?.title ? String(data.title) : parsed.textTitle || prev.title,
        description: data?.description ? String(data.description) : prev.description,
        category: data?.category ? String(data.category) : prev.category,
        image_url: data?.image_url ? String(data.image_url) : prev.image_url,
        gallery_urls:
          Array.isArray(data?.gallery_urls) && data.gallery_urls.length > 0
            ? (data.gallery_urls as string[])
            : prev.gallery_urls,
        supplier_name: data?.supplier_name ? String(data.supplier_name) : prev.supplier_name,
        supplier_url: data?.supplier_url ? String(data.supplier_url) : parsed.url!,
        supplier_sku: data?.supplier_sku ? String(data.supplier_sku) : prev.supplier_sku,
        cost_price: importedCost !== null ? importedCost.toFixed(2) : prev.cost_price,
        sale_price: importedCost !== null ? suggestSalePrice(importedCost) : prev.sale_price,
      }));

      if (data?.warning) {
        setImportNotice(
          rescuedFromText
            ? `${String(data.warning)} Preço de custo (${formatBRL(parsed.textPrice!)}) capturado do texto da mensagem.`
            : String(data.warning)
        );
        showToast('Importação parcial — confira os dados preenchidos.', 'info');
      } else {
        setImportNotice(
          `Dados importados de ${data?.supplier_name || 'fornecedor'}!${
            rescuedFromText
              ? ` Preço de custo (${formatBRL(parsed.textPrice!)}) capturado da mensagem do WhatsApp.`
              : ''
          } Revise os campos e o preço sugerido.`
        );
        showToast('Produto importado com sucesso!');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao buscar dados da URL.';
      setImportNotice(msg);
      showToast(msg, 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.image_url.trim()) {
      showToast('Informe a URL da imagem ou envie uma foto do produto.', 'error');
      return;
    }

    const salePrice = Number(form.sale_price.replace(',', '.'));
    const costPrice = Number(form.cost_price.replace(',', '.'));
    const promoPrice =
      form.is_promo && form.promo_price.trim() !== ''
        ? Number(form.promo_price.replace(',', '.'))
        : null;

    if (!Number.isFinite(salePrice) || salePrice <= 0) {
      showToast('Informe um preço de venda válido.', 'error');
      return;
    }
    if (!Number.isFinite(costPrice) || costPrice < 0) {
      showToast('Informe o preço de custo no fornecedor.', 'error');
      return;
    }

    setSaving(true);
    try {
      const productPayload = {
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category.trim() || 'Geral',
        image_url: form.image_url.trim(),
        gallery_urls: form.gallery_urls,
        sale_price: salePrice,
        is_promo: form.is_promo,
        promo_price: promoPrice,
        promo_badge: form.is_promo ? form.promo_badge.trim() || 'OFERTA' : null,
        stock_status: form.stock_status,
        is_active: form.is_active,
        created_by: user?.id ?? null,
      };

      let savedProductId = editingId;

      if (editingId) {
        const { error: updErr } = await supabase
          .from('products')
          .update(productPayload)
          .eq('id', editingId);
        if (updErr) throw updErr;
      } else {
        const { data: inserted, error: insErr } = await supabase
          .from('products')
          .insert(productPayload)
          .select('id')
          .single();
        if (insErr || !inserted) throw insErr;
        savedProductId = inserted.id;
      }

      const sourcingPayload = {
        product_id: savedProductId!,
        supplier_name: form.supplier_name.trim(),
        supplier_url: form.supplier_url.trim(),
        supplier_sku: form.supplier_sku.trim() || null,
        cost_price: costPrice,
        notes: form.notes.trim() || null,
      };

      const { error: srcErr } = await supabase
        .from('product_sourcing')
        .upsert(sourcingPayload, { onConflict: 'product_id' });

      if (srcErr) throw srcErr;

      showToast(editingId ? 'Produto atualizado com sucesso!' : 'Produto cadastrado na loja!');
      setShowForm(false);
      await loadProducts();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar produto.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (product: ProductWithSourcing) => {
    const { error } = await supabase
      .from('products')
      .update({ is_active: !product.is_active })
      .eq('id', product.id);
    if (error) {
      showToast('Erro ao alterar visibilidade.', 'error');
      return;
    }
    await loadProducts();
  };

  const handleDeleteProduct = async (product: ProductWithSourcing) => {
    if (!window.confirm(`Deseja realmente excluir "${product.title}"?`)) return;
    const { error } = await supabase.from('products').delete().eq('id', product.id);
    if (error) {
      showToast('Não foi possível excluir: ' + error.message, 'error');
      return;
    }
    showToast('Produto excluído.');
    await loadProducts();
  };

  return (
    <AdminLayout
      title="Cadastro de Produtos"
      subtitle="Publique itens de outros e-commerces na sua vitrine com cálculo automático de margem e link secreto do fornecedor."
    >
      {/* Barra de ação */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar produto, categoria ou fornecedor..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
          />
        </div>

        <button
          onClick={openCreateForm}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-xs transition-colors"
        >
          <Plus className="w-4 h-4" />
          Cadastrar Novo Produto
        </button>
      </div>

      {/* Formulário Create / Edit */}
      {showForm && (
        <form
          onSubmit={handleSaveProduct}
          className="bg-white rounded-2xl border border-indigo-200 p-6 shadow-sm space-y-6 animate-fade-in"
        >
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <h2 className="font-display font-bold text-lg text-slate-900">
              {editingId ? 'Editar Produto' : 'Novo Produto para Revenda'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Fechar
            </button>
          </div>

          {/* Importador automático por URL ou mensagem do WhatsApp */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-50 via-violet-50 to-sky-50 border border-indigo-200 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
              <Wand2 className="w-4 h-4 text-indigo-600" />
              Importar pela URL ou mensagem do grupo de promoções (WhatsApp)
            </div>
            <div className="flex flex-col gap-2.5">
              <div className="relative">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <textarea
                  rows={2}
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                  placeholder="Cole o link do produto OU a mensagem inteira do grupo de promoções do WhatsApp..."
                  className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-indigo-200 bg-white p-0.5 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setPricingMode('fixed')}
                      className={`px-2.5 py-1.5 rounded-lg transition-colors ${
                        pricingMode === 'fixed'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      + R$ Fixo
                    </button>
                    <button
                      type="button"
                      onClick={() => setPricingMode('percent')}
                      className={`px-2.5 py-1.5 rounded-lg transition-colors ${
                        pricingMode === 'percent'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      % Margem
                    </button>
                  </div>

                  {pricingMode === 'fixed' ? (
                    <input
                      type="number"
                      min={1}
                      step="1"
                      value={fixedMarkup}
                      onChange={(e) => setFixedMarkup(e.target.value)}
                      className="w-20 px-2.5 py-2 rounded-xl border border-indigo-200 bg-white text-sm text-center font-semibold"
                      title="Valor em R$ somado ao custo"
                    />
                  ) : (
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={desiredMargin}
                      onChange={(e) => setDesiredMargin(e.target.value)}
                      className="w-20 px-2.5 py-2 rounded-xl border border-indigo-200 bg-white text-sm text-center font-semibold"
                      title="Margem percentual desejada"
                    />
                  )}

                  <button
                    type="button"
                    onClick={handleApplyPricingRule}
                    className="px-3 py-2 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-bold transition-colors"
                  >
                    Aplicar no Preço
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleImportFromUrl}
                  disabled={importing}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-colors"
                >
                  {importing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Wand2 className="w-4 h-4" />
                  )}
                  {importing ? 'Buscando...' : 'Buscar da URL'}
                </button>
              </div>
            </div>
            {importNotice && (
              <p className="text-xs text-indigo-900 bg-white/80 border border-indigo-100 rounded-xl px-3 py-2">
                {importNotice}
              </p>
            )}
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* Bloco Público: Vitrine */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-700">
                <Globe className="w-4 h-4" />
                Dados da Vitrine (Visível ao Cliente)
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Título do Produto *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Ex: Fone Bluetooth Cancelamento de Ruído"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Descrição
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Principais benefícios, especificações e garantia..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Categoria *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    placeholder="Áudio, Periféricos..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Disponibilidade
                  </label>
                  <select
                    value={form.stock_status}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, stock_status: e.target.value as StockStatus }))
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    <option value="available">Disponível</option>
                    <option value="low_stock">Últimas unidades</option>
                    <option value="out_of_stock">Esgotado</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Imagem do Produto (URL ou Upload) *
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    required
                    value={form.image_url}
                    onChange={(e) => setForm((p) => ({ ...p, image_url: e.target.value }))}
                    placeholder="https://..."
                    className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold cursor-pointer shrink-0">
                    {uploadingImage ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    Upload
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadImage}
                      className="hidden"
                    />
                  </label>
                </div>
                {form.image_url && (
                  <div className="mt-2 flex items-center gap-3 p-2 rounded-xl bg-white border border-slate-200">
                    <img
                      src={form.image_url}
                      alt="Pré-visualização"
                      className="w-14 h-14 rounded-lg object-contain bg-white border border-slate-100 p-1 shrink-0"
                    />
                    <span className="text-[11px] text-slate-500 truncate">
                      Foto principal da vitrine
                    </span>
                  </div>
                )}
              </div>

              {/* Galeria de Fotos Adicionais */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Images className="w-4 h-4 text-indigo-600" />
                    Fotos Adicionais do Produto ({form.gallery_urls.length})
                  </span>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold cursor-pointer">
                    {uploadingGallery ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    Enviar Fotos
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleUploadGalleryImages}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="flex gap-2">
                  <input
                    type="url"
                    value={extraImageUrl}
                    onChange={(e) => setExtraImageUrl(e.target.value)}
                    placeholder="Ou cole a URL de outra foto (https://...)"
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddExtraImageUrl}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0"
                  >
                    + Adicionar
                  </button>
                </div>

                {form.gallery_urls.length > 0 && (
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                    {form.gallery_urls.map((imgUrl, idx) => (
                      <div
                        key={`${imgUrl}-${idx}`}
                        className="relative group aspect-square rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center overflow-hidden"
                      >
                        <img
                          src={imgUrl}
                          alt={`Foto extra ${idx + 1}`}
                          className="w-full h-full object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveGalleryImage(imgUrl)}
                          className="absolute top-1 right-1 p-0.5 rounded-full bg-rose-600 text-white opacity-90 hover:opacity-100"
                          title="Remover foto"
                        >
                          <X className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePromoteGalleryImage(imgUrl)}
                          className="absolute bottom-1 left-1 right-1 py-0.5 rounded bg-slate-900/80 text-white text-[9px] font-semibold opacity-0 group-hover:opacity-100 transition-opacity"
                          title="Definir como foto principal"
                        >
                          Principal
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Preço de Venda (R$) *
                    </label>
                    <button
                      type="button"
                      onClick={handleRoundUpSalePrice}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                      title="Arredondar para valor inteiro acima"
                    >
                      <ArrowUpCircle className="w-3 h-3" />
                      Arredondar
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.sale_price}
                    onChange={(e) => setForm((p) => ({ ...p, sale_price: e.target.value }))}
                    placeholder="900.00"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.is_active}
                      onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    Produto ativo na vitrine
                  </label>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-3">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-rose-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_promo}
                    onChange={(e) => setForm((p) => ({ ...p, is_promo: e.target.checked }))}
                    className="rounded border-slate-300 text-rose-600"
                  />
                  <Sparkles className="w-4 h-4" />
                  Exibir na aba de Promoções
                </label>

                {form.is_promo && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="block text-[11px] font-semibold text-slate-600">
                          Preço Promocional (R$) *
                        </label>
                        <button
                          type="button"
                          onClick={handleSuggestSafePromo}
                          className="text-[11px] font-bold text-rose-600 hover:text-rose-700"
                        >
                          Sugerir Promoção Segura
                        </button>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        required={form.is_promo}
                        value={form.promo_price}
                        onChange={(e) => setForm((p) => ({ ...p, promo_price: e.target.value }))}
                        placeholder="239.90"
                        className="w-full px-3 py-2 rounded-xl border border-rose-300 text-sm font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Selo da Oferta
                      </label>
                      <input
                        type="text"
                        value={form.promo_badge}
                        onChange={(e) => setForm((p) => ({ ...p, promo_badge: e.target.value }))}
                        placeholder="OFERTA RELÂMPAGO"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bloco Privado: Fornecedor */}
            <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                <Lock className="w-4 h-4" />
                Dados do Fornecedor (Privado — Só ADM)
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  E-commerce Fornecedor *
                </label>
                <input
                  type="text"
                  required
                  value={form.supplier_name}
                  onChange={(e) => setForm((p) => ({ ...p, supplier_name: e.target.value }))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-800 text-white text-sm"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {SUPPLIER_SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, supplier_name: s }))}
                      className="px-2 py-0.5 rounded-md text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  Link Direto do Produto no Site Oficial *
                </label>
                <input
                  type="url"
                  required
                  value={form.supplier_url}
                  onChange={(e) => setForm((p) => ({ ...p, supplier_url: e.target.value }))}
                  placeholder="https://www.mercadolivre.com.br/..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-800 text-white text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Preço de Custo no Fornecedor (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={form.cost_price}
                    onChange={(e) => setForm((p) => ({ ...p, cost_price: e.target.value }))}
                    placeholder="165.00"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-800 text-white text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    SKU / Código (opcional)
                  </label>
                  <input
                    type="text"
                    value={form.supplier_sku}
                    onChange={(e) => setForm((p) => ({ ...p, supplier_sku: e.target.value }))}
                    placeholder="ML-001"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-800 text-white text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  Observações para o momento da compra
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Ex: Selecionar voltagem Bivolt, loja oficial..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-800 text-white text-sm"
                />
              </div>

              {/* Calculadora de Margem */}
              <div className="p-4 rounded-xl bg-slate-800/90 border border-slate-700 space-y-2">
                <p className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Calculadora de Margem
                </p>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Lucro no preço normal:</span>
                  <span
                    className={`font-bold ${
                      marginPreview.regular.profit > 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatBRL(marginPreview.regular.profit)} (
                    {marginPreview.regular.marginPct.toFixed(1)}%)
                  </span>
                </div>
                {marginPreview.promotional && (
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Lucro na promoção:</span>
                    <span
                      className={`font-bold ${
                        marginPreview.promotional.profit > 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatBRL(marginPreview.promotional.profit)} (
                      {marginPreview.promotional.marginPct.toFixed(1)}%)
                    </span>
                  </div>
                )}

                {marginPreview.hasLossRisk && (
                  <div className="mt-2 p-2.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Atenção: o preço de venda ou promocional está igual ou abaixo do custo!
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingId ? 'Salvar Alterações' : 'Publicar Produto'}
            </button>
          </div>
        </form>
      )}

      {/* Lista de Produtos */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Produto</th>
                  <th className="text-left px-4 py-3 font-semibold">Fornecedor</th>
                  <th className="text-right px-4 py-3 font-semibold">Custo</th>
                  <th className="text-right px-4 py-3 font-semibold">Venda</th>
                  <th className="text-right px-4 py-3 font-semibold">Margem</th>
                  <th className="text-center px-4 py-3 font-semibold">Status</th>
                  <th className="text-right px-4 py-3 font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const sellPrice =
                    p.is_promo && p.promo_price ? Number(p.promo_price) : Number(p.sale_price);
                  const costPrice = Number(p.product_sourcing?.cost_price ?? 0);
                  const margin = calcMargin(sellPrice, costPrice);

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={p.image_url}
                            alt={p.title}
                            className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-100 p-0.5 shrink-0"
                          />
                          <div>
                            <p className="font-semibold text-slate-900 line-clamp-1">{p.title}</p>
                            <div className="flex items-center gap-2 text-xs text-slate-500">
                              <span>{p.category}</span>
                              {p.is_promo && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold text-[10px]">
                                  PROMO
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="font-medium text-slate-800 block">
                          {p.product_sourcing?.supplier_name || '—'}
                        </span>
                        {p.product_sourcing?.supplier_url && (
                          <a
                            href={p.product_sourcing.supplier_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-600 hover:underline mt-0.5"
                          >
                            Ver original
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-slate-600">
                        {formatBRL(costPrice)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="font-bold text-slate-900 text-xs block">
                          {formatBRL(sellPrice)}
                        </span>
                        {p.is_promo && p.promo_price && (
                          <span className="text-[11px] text-slate-400 line-through">
                            {formatBRL(p.sale_price)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-xs">
                        <span
                          className={`font-bold ${
                            margin.profit > 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {formatBRL(margin.profit)}
                        </span>
                        <span className="block text-[11px] text-slate-400">
                          {margin.marginPct.toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => handleToggleActive(p)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                            p.is_active
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {p.is_active ? 'Ativo' : 'Oculto'}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openEditForm(p)}
                            className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                            title="Editar"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(p)}
                            className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                            title="Excluir"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
