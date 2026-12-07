import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Truck,
  Zap,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { calcDiscountPercent, formatBRL, getEffectivePrice } from '../../lib/format';
import { useCart } from '../../contexts/CartContext';
import { useToast } from '../../contexts/ToastContext';
import { ProductCard } from '../../components/ProductCard';
import type { Product } from '../../types/database';

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { addItem, openCart } = useCart();
  const { showToast } = useToast();

  const [product, setProduct] = useState<Product | null>(null);
  const [relatedProducts, setRelatedProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    const productId = Number(id);
    if (!Number.isFinite(productId) || productId <= 0) {
      setLoading(false);
      return;
    }

    const loadProduct = async () => {
      setLoading(true);
      setActiveImageIdx(0);
      setQuantity(1);

      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('id', productId)
        .maybeSingle();

      if (error || !data) {
        setProduct(null);
        setLoading(false);
        return;
      }

      const loaded = data as Product;
      setProduct(loaded);

      const { data: related } = await supabase
        .from('products')
        .select('*')
        .eq('is_active', true)
        .neq('id', loaded.id)
        .order('created_at', { ascending: false })
        .limit(3);

      setRelatedProducts((related as Product[]) ?? []);
      setLoading(false);
    };

    loadProduct();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [id]);

  const gallery = useMemo(() => {
    if (!product) return [];
    const list = [product.image_url, ...(product.gallery_urls ?? [])]
      .map((u) => (typeof u === 'string' ? u.trim() : ''))
      .filter(Boolean);
    return Array.from(new Set(list));
  }, [product]);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <div className="bg-white rounded-3xl border border-slate-200 p-10">
          <h1 className="font-display font-bold text-2xl text-slate-900">
            Produto não encontrado
          </h1>
          <p className="text-sm text-slate-500 mt-2">
            Este item pode ter sido removido ou está temporariamente indisponível.
          </p>
          <Link
            to="/produtos"
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar para Produtos
          </Link>
        </div>
      </div>
    );
  }

  const effectivePrice = getEffectivePrice(
    product.sale_price,
    product.promo_price,
    product.is_promo
  );
  const discountPct = product.is_promo
    ? calcDiscountPercent(product.sale_price, product.promo_price)
    : 0;
  const isOutOfStock = product.stock_status === 'out_of_stock';
  const currentImage = gallery[activeImageIdx] || product.image_url;

  const handleAddToCart = () => {
    addItem(product, quantity);
    showToast(`${quantity}x "${product.title}" adicionado ao carrinho!`);
    openCart();
  };

  const handleBuyNow = () => {
    addItem(product, quantity);
    navigate('/checkout');
  };

  const handlePrevImage = () => {
    setActiveImageIdx((prev) => (prev - 1 + gallery.length) % gallery.length);
  };

  const handleNextImage = () => {
    setActiveImageIdx((prev) => (prev + 1) % gallery.length);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-10">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <Link
          to="/produtos"
          className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Produtos
        </Link>
        <span>/</span>
        <span>{product.category}</span>
        <span>/</span>
        <span className="text-slate-800 font-medium truncate max-w-xs sm:max-w-md">
          {product.title}
        </span>
      </div>

      {/* Container Principal do Produto */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-8 grid lg:grid-cols-12 gap-8">
        {/* Coluna Esquerda: Galeria de Imagens */}
        <div className="lg:col-span-6 space-y-4">
          <div className="relative aspect-square max-h-[480px] w-full rounded-2xl border border-slate-200 bg-white p-6 flex items-center justify-center overflow-hidden">
            <img
              src={currentImage}
              alt={product.title}
              className="w-full h-full object-contain"
            />

            {gallery.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={handlePrevImage}
                  className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 border border-slate-200 text-slate-700 hover:bg-slate-100 shadow-xs"
                  aria-label="Foto anterior"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={handleNextImage}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 border border-slate-200 text-slate-700 hover:bg-slate-100 shadow-xs"
                  aria-label="Próxima foto"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          {/* Miniaturas */}
          {gallery.length > 1 && (
            <div className="flex flex-wrap gap-2.5">
              {gallery.map((imgUrl, idx) => (
                <button
                  key={`${imgUrl}-${idx}`}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`w-20 h-20 rounded-xl border-2 p-1.5 bg-white flex items-center justify-center overflow-hidden transition-all ${
                    idx === activeImageIdx
                      ? 'border-indigo-600 ring-2 ring-indigo-100'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <img
                    src={imgUrl}
                    alt={`${product.title} - foto ${idx + 1}`}
                    className="w-full h-full object-contain"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Coluna Direita: Informações & Compra */}
        <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700">
                {product.category}
              </span>
              {discountPct > 0 && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-rose-600 text-white">
                  <Sparkles className="w-3.5 h-3.5" />
                  -{discountPct}% OFF
                </span>
              )}
              {product.is_promo && product.promo_badge && (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-400 text-slate-950">
                  {product.promo_badge}
                </span>
              )}
              {product.stock_status === 'low_stock' && (
                <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                  Últimas unidades
                </span>
              )}
            </div>

            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 leading-tight">
              {product.title}
            </h1>

            {/* Preço */}
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200">
              {discountPct > 0 && (
                <div className="flex items-center gap-2.5 text-sm text-slate-400 mb-1">
                  <span className="line-through">{formatBRL(product.sale_price)}</span>
                  <span className="text-emerald-600 font-bold">
                    Economize {formatBRL(product.sale_price - effectivePrice)}
                  </span>
                </div>
              )}
              <div className="text-3xl sm:text-4xl font-extrabold text-slate-900">
                {formatBRL(effectivePrice)}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Pagamento via Pix, Cartão ou Boleto pelo Mercado Pago.
              </p>
            </div>

            {/* Quantidade + Botões */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-4">
                <span className="text-xs font-semibold text-slate-700">Quantidade:</span>
                <div className="inline-flex items-center border border-slate-300 rounded-xl bg-white">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="p-2.5 text-slate-600 hover:bg-slate-100 rounded-l-xl"
                    aria-label="Diminuir quantidade"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="px-4 text-sm font-bold text-slate-900">{quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => q + 1)}
                    className="p-2.5 text-slate-600 hover:bg-slate-100 rounded-r-xl"
                    aria-label="Aumentar quantidade"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleBuyNow}
                  disabled={isOutOfStock}
                  className="inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-sm shadow-sm transition-colors"
                >
                  <Zap className="w-4 h-4" />
                  {isOutOfStock ? 'Indisponível' : 'Comprar Agora'}
                </button>
                <button
                  type="button"
                  onClick={handleAddToCart}
                  disabled={isOutOfStock}
                  className="inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 disabled:bg-slate-100 disabled:text-slate-400 text-indigo-700 font-bold text-sm transition-colors"
                >
                  <ShoppingCart className="w-4 h-4" />
                  Adicionar ao Carrinho
                </button>
              </div>
            </div>

            {/* Garantias */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs text-slate-600">
              <div className="flex items-center gap-2.5">
                <Truck className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>
                  Entrega direto no endereço da sua conta com código de rastreio na aba{' '}
                  <strong>A Caminho</strong>.
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Compra protegida com atualização em tempo real do seu pedido.</span>
              </div>
            </div>
          </div>

          {/* Descrição Completa */}
          <div className="pt-5 border-t border-slate-200">
            <h2 className="font-display font-bold text-base text-slate-900 mb-2">
              Descrição do Produto
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {product.description ||
                'Produto selecionado com envio direto para o endereço cadastrado na sua conta.'}
            </p>
          </div>
        </div>
      </div>

      {/* Outros Produtos */}
      {relatedProducts.length > 0 && (
        <div className="space-y-4">
          <h2 className="font-display font-bold text-xl text-slate-900">
            Você também pode gostar
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {relatedProducts.map((rel) => (
              <ProductCard
                key={rel.id}
                product={rel}
                onAddToCart={(p) => {
                  addItem(p, 1);
                  showToast(`"${p.title}" adicionado ao carrinho!`);
                  openCart();
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
