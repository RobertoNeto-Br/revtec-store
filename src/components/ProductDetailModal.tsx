import { X, ShoppingCart, ShieldCheck, Truck, Sparkles } from 'lucide-react';
import { calcDiscountPercent, formatBRL, getEffectivePrice } from '../lib/format';
import type { Product } from '../types/database';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product) => void;
}

export function ProductDetailModal({ product, onClose, onAddToCart }: ProductDetailModalProps) {
  if (!product) return null;

  const effectivePrice = getEffectivePrice(
    product.sale_price,
    product.promo_price,
    product.is_promo
  );
  const discountPct = product.is_promo
    ? calcDiscountPercent(product.sale_price, product.promo_price)
    : 0;
  const isOutOfStock = product.stock_status === 'out_of_stock';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={onClose} />

      <div className="relative z-10 w-full max-w-3xl bg-white rounded-2xl shadow-2xl overflow-hidden grid md:grid-cols-2 animate-fade-in">
        <button
          onClick={onClose}
          className="absolute top-3 right-3 z-20 p-2 rounded-full bg-white/90 text-slate-700 hover:bg-white shadow-sm"
          aria-label="Fechar detalhes"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="bg-slate-100 aspect-square md:aspect-auto">
          <img
            src={product.image_url}
            alt={product.title}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="p-6 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700">
                {product.category}
              </span>
              {discountPct > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-600 text-white">
                  <Sparkles className="w-3 h-3" />
                  -{discountPct}% OFF
                </span>
              )}
            </div>

            <h2 className="mt-3 font-display font-bold text-2xl text-slate-900">
              {product.title}
            </h2>

            <p className="mt-3 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {product.description || 'Produto selecionado com envio direto para o endereço cadastrado na sua conta.'}
            </p>

            <div className="mt-5 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>Acompanhe o código de rastreio em tempo real na aba <strong>A Caminho</strong>.</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Compra protegida via Mercado Pago (Pix, Cartão ou Boleto).</span>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200">
            {discountPct > 0 && (
              <div className="flex items-center gap-2 text-sm text-slate-400">
                <span className="line-through">{formatBRL(product.sale_price)}</span>
                <span className="text-emerald-600 font-semibold">
                  Economia de {formatBRL(product.sale_price - effectivePrice)}
                </span>
              </div>
            )}
            <div className="text-3xl font-extrabold text-slate-900 mt-0.5">
              {formatBRL(effectivePrice)}
            </div>

            <button
              onClick={() => {
                onAddToCart(product);
                onClose();
              }}
              disabled={isOutOfStock}
              className="mt-4 w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm transition-colors"
            >
              <ShoppingCart className="w-4 h-4" />
              {isOutOfStock ? 'Produto Esgotado' : 'Adicionar ao Carrinho'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
