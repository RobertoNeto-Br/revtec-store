import { Link } from 'react-router-dom';
import { ShoppingCart, Eye, Sparkles, Heart } from 'lucide-react';
import { calcDiscountPercent, formatBRL, getEffectivePrice } from '../lib/format';
import { useFavorites } from '../hooks/useFavorites';
import { useToast } from '../contexts/ToastContext';
import type { Product } from '../types/database';

interface ProductCardProps {
  product: Product;
  onAddToCart: (product: Product) => void;
}

export function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const { isFavorite, toggleFavorite } = useFavorites();
  const { showToast } = useToast();
  const favorited = isFavorite(product.id);

  const effectivePrice = getEffectivePrice(
    product.sale_price,
    product.promo_price,
    product.is_promo
  );
  const discountPct = product.is_promo
    ? calcDiscountPercent(product.sale_price, product.promo_price)
    : 0;
  const isOutOfStock = product.stock_status === 'out_of_stock';
  const detailUrl = `/produto/${product.id}`;
  const hoverImage = (product.gallery_urls ?? []).find(
    (u) => typeof u === 'string' && u.trim() !== '' && u.trim() !== product.image_url
  );

  const handleToggleFavorite = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const added = toggleFavorite(product.id);
    showToast(
      added ? 'Adicionado aos favoritos!' : 'Removido dos favoritos.',
      added ? 'success' : 'info'
    );
  };

  return (
    <div className="group bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs hover:-translate-y-1.5 hover:shadow-[0_14px_32px_-10px_rgba(2,132,199,0.22)] hover:border-cyan-300/80 transition-all duration-300 flex flex-col">
      <Link
        to={detailUrl}
        className="relative aspect-[4/3] bg-white p-4 flex items-center justify-center border-b border-slate-100 overflow-hidden"
      >
        <img
          src={product.image_url}
          alt={product.title}
          className={`w-full h-full object-contain transition-all duration-500 ${
            hoverImage ? 'group-hover:opacity-0' : 'group-hover:scale-105'
          }`}
          loading="lazy"
        />
        {hoverImage && (
          <img
            src={hoverImage}
            alt={product.title}
            className="absolute inset-4 w-[calc(100%-2rem)] h-[calc(100%-2rem)] object-contain opacity-0 group-hover:opacity-100 group-hover:scale-105 transition-all duration-500"
            loading="lazy"
          />
        )}

        {/* Badges */}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 z-10">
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

        {/* Favorito */}
        <button
          type="button"
          onClick={handleToggleFavorite}
          aria-label={favorited ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
          title={favorited ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
          className={`absolute top-3 right-3 z-10 w-8 h-8 rounded-full flex items-center justify-center border transition-all duration-200 ${
            favorited
              ? 'bg-rose-50 border-rose-200 text-rose-500 scale-105 shadow-xs'
              : 'bg-white/90 border-slate-200 text-slate-400 hover:text-rose-500 hover:border-rose-200'
          }`}
        >
          <Heart className={`w-4 h-4 ${favorited ? 'fill-rose-500' : ''}`} />
        </button>

        {product.stock_status === 'low_stock' && (
          <span className="absolute bottom-2.5 left-3 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-950/80 text-amber-200 backdrop-blur-xs">
            Últimas unidades
          </span>
        )}
        {isOutOfStock && (
          <div className="absolute inset-0 bg-slate-900/55 flex items-center justify-center z-20">
            <span className="px-3 py-1 rounded-full bg-white text-slate-900 text-xs font-bold">
              Indisponível
            </span>
          </div>
        )}
      </Link>

      <div className="p-4 flex-1 flex flex-col">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
          {product.category}
        </span>

        <Link
          to={detailUrl}
          className="mt-1 font-display font-bold text-slate-900 text-base leading-snug line-clamp-2 hover:text-indigo-600 transition-colors"
        >
          {product.title}
        </Link>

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

          <div className="mt-0.5 flex items-center justify-between gap-2">
            <span className="text-xl font-extrabold text-slate-900">
              {formatBRL(effectivePrice)}
            </span>
            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
              Frete Grátis
            </span>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={() => onAddToCart(product)}
              disabled={isOutOfStock}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#0284C7] to-[#06B6D4] hover:from-[#0369A1] hover:to-[#0891B2] active:scale-[0.98] disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 text-white text-xs font-bold shadow-xs transition-all"
            >
              <ShoppingCart className="w-4 h-4" />
              {isOutOfStock ? 'Esgotado' : 'Comprar'}
            </button>
            <Link
              to={detailUrl}
              className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors"
              aria-label="Ver página do produto"
              title="Ver página do produto"
            >
              <Eye className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
