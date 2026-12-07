import { ShoppingCart, Eye, Sparkles } from 'lucide-react';
import { calcDiscountPercent, formatBRL, getEffectivePrice } from '../lib/format';
import type { Product } from '../types/database';

interface ProductCardProps {
  product: Product;
  onAddToCart: (product: Product) => void;
  onViewDetails: (product: Product) => void;
}

export function ProductCard({ product, onAddToCart, onViewDetails }: ProductCardProps) {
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
    <div className="group bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs hover:shadow-md hover:border-indigo-200 transition-all flex flex-col">
      <div
        className="relative aspect-[4/3] bg-slate-100 overflow-hidden cursor-pointer"
        onClick={() => onViewDetails(product)}
      >
        <img
          src={product.image_url}
          alt={product.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          loading="lazy"
        />

        {/* Badges */}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {discountPct > 0 && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-600 text-white shadow-sm">
              -{discountPct}%
            </span>
          )}
          {product.is_promo && product.promo_badge && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-400 text-slate-950 shadow-sm">
              <Sparkles className="w-3 h-3" />
              {product.promo_badge}
            </span>
          )}
        </div>

        {product.stock_status === 'low_stock' && (
          <span className="absolute bottom-2.5 left-3 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-950/80 text-amber-200 backdrop-blur-xs">
            Últimas unidades
          </span>
        )}
        {isOutOfStock && (
          <div className="absolute inset-0 bg-slate-900/55 flex items-center justify-center">
            <span className="px-3 py-1 rounded-full bg-white text-slate-900 text-xs font-bold">
              Indisponível
            </span>
          </div>
        )}
      </div>

      <div className="p-4 flex-1 flex flex-col">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
          {product.category}
        </span>

        <h3
          onClick={() => onViewDetails(product)}
          className="mt-1 font-display font-bold text-slate-900 text-base leading-snug line-clamp-2 cursor-pointer hover:text-indigo-600 transition-colors"
        >
          {product.title}
        </h3>

        <p className="mt-1.5 text-xs text-slate-500 line-clamp-2 flex-1">
          {product.description}
        </p>

        <div className="mt-4 pt-3 border-t border-slate-100">
          {discountPct > 0 && (
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="line-through">{formatBRL(product.sale_price)}</span>
              <span className="text-emerald-600 font-semibold">
                Economize {formatBRL(product.sale_price - effectivePrice)}
              </span>
            </div>
          )}

          <div className="flex items-baseline justify-between gap-2 mt-0.5">
            <div>
              <span className="text-xl font-extrabold text-slate-900">
                {formatBRL(effectivePrice)}
              </span>
              <span className="block text-[11px] text-slate-500">
                ou em até 12x no cartão
              </span>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={() => onAddToCart(product)}
              disabled={isOutOfStock}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold transition-colors"
            >
              <ShoppingCart className="w-4 h-4" />
              {isOutOfStock ? 'Esgotado' : 'Comprar'}
            </button>
            <button
              onClick={() => onViewDetails(product)}
              className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors"
              aria-label="Ver detalhes"
            >
              <Eye className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
