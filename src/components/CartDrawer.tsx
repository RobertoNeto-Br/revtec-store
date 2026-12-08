import { useNavigate } from 'react-router-dom';
import { X, Trash2, Plus, Minus, ShoppingBag, Truck, ArrowRight } from 'lucide-react';
import { useCart } from '../contexts/CartContext';
import { formatBRL, getEffectivePrice } from '../lib/format';

export function CartDrawer() {
  const {
    items,
    isOpen,
    closeCart,
    updateQuantity,
    removeItem,
    subtotal,
    discountTotal,
    shippingCost,
    total,
  } = useCart();
  const navigate = useNavigate();

  if (!isOpen) return null;

  const handleCheckout = () => {
    closeCart();
    navigate('/checkout');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={closeCart}
      />

      <aside className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl flex flex-col animate-fade-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-indigo-600" />
            <h2 className="font-display font-bold text-lg text-slate-900">Seu Carrinho</h2>
          </div>
          <button
            onClick={closeCart}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Fechar carrinho"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de frete grátis */}
        {items.length > 0 && (
          <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-100">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
              <Truck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Frete Grátis em todo o pedido</span>
            </div>
          </div>
        )}

        {/* Itens */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                <ShoppingBag className="w-8 h-8" />
              </div>
              <p className="font-semibold text-slate-800">Seu carrinho está vazio</p>
              <p className="text-sm text-slate-500 mt-1 max-w-xs">
                Explore nossos produtos e promoções para começar sua compra.
              </p>
            </div>
          ) : (
            items.map(({ product, quantity }) => {
              const unitPrice = getEffectivePrice(
                product.sale_price,
                product.promo_price,
                product.is_promo
              );
              return (
                <div
                  key={product.id}
                  className="flex gap-3 p-3 rounded-xl border border-slate-200 bg-white"
                >
                  <img
                    src={product.image_url}
                    alt={product.title}
                    className="w-20 h-20 rounded-lg object-contain bg-white border border-slate-100 p-1 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 line-clamp-2">
                      {product.title}
                    </h3>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-sm font-bold text-indigo-600">
                        {formatBRL(unitPrice)}
                      </span>
                      {unitPrice < product.sale_price && (
                        <span className="text-xs text-slate-400 line-through">
                          {formatBRL(product.sale_price)}
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex items-center border border-slate-200 rounded-lg">
                        <button
                          onClick={() => updateQuantity(product.id, quantity - 1)}
                          className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-l-lg"
                          aria-label="Diminuir quantidade"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2.5 text-xs font-semibold text-slate-800">
                          {quantity}
                        </span>
                        <button
                          onClick={() => updateQuantity(product.id, quantity + 1)}
                          className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-r-lg"
                          aria-label="Aumentar quantidade"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        onClick={() => removeItem(product.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors"
                        aria-label="Remover item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Rodapé */}
        {items.length > 0 && (
          <div className="border-t border-slate-200 px-5 py-4 bg-slate-50 space-y-2.5">
            <div className="flex justify-between text-sm text-slate-600">
              <span>Subtotal</span>
              <span>{formatBRL(subtotal)}</span>
            </div>
            {discountTotal > 0 && (
              <div className="flex justify-between text-sm text-emerald-600 font-medium">
                <span>Você economiza</span>
                <span>-{formatBRL(discountTotal)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm text-slate-600">
              <span>Frete</span>
              <span>{shippingCost === 0 ? 'Grátis' : formatBRL(shippingCost)}</span>
            </div>
            <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
              <span>Total</span>
              <span>{formatBRL(total)}</span>
            </div>

            <button
              onClick={handleCheckout}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-sm transition-colors"
            >
              Finalizar Compra
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
