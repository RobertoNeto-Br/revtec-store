import { useEffect, useState } from 'react';
import { Tag, Loader2, Flame } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useCart } from '../../contexts/CartContext';
import { useToast } from '../../contexts/ToastContext';
import { ProductCard } from '../../components/ProductCard';
import { ProductDetailModal } from '../../components/ProductDetailModal';
import type { Product } from '../../types/database';

export function PromotionsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const { addItem, openCart } = useCart();
  const { showToast } = useToast();

  useEffect(() => {
    const loadPromos = async () => {
      setLoading(true);
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('is_active', true)
        .eq('is_promo', true)
        .order('updated_at', { ascending: false });

      if (error) {
        showToast('Erro ao carregar promoções.', 'error');
      } else {
        setProducts((data as Product[]) ?? []);
      }
      setLoading(false);
    };

    loadPromos();
  }, [showToast]);

  const handleAdd = (product: Product) => {
    addItem(product, 1);
    showToast(`Oferta "${product.title}" adicionada ao carrinho!`);
    openCart();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="rounded-3xl bg-gradient-to-r from-rose-600 via-orange-500 to-amber-500 text-white p-6 sm:p-9 shadow-md">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider bg-white/20 w-fit px-3 py-1 rounded-full">
          <Flame className="w-4 h-4" />
          Ofertas por tempo limitado
        </div>
        <h1 className="mt-3 font-display font-extrabold text-3xl sm:text-4xl">
          Promoções RevTec
        </h1>
        <p className="mt-2 text-sm sm:text-base text-rose-50 max-w-2xl">
          Produtos com descontos especiais aplicados automaticamente no carrinho. Aproveite antes que o estoque acabe!
        </p>
      </div>

      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-rose-600" />
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <Tag className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="font-semibold text-slate-800">Nenhuma promoção ativa no momento</p>
          <p className="text-sm text-slate-500 mt-1">
            Volte em breve ou confira nosso catálogo completo de produtos.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {products.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onAddToCart={handleAdd}
              onViewDetails={setSelectedProduct}
            />
          ))}
        </div>
      )}

      <ProductDetailModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAdd}
      />
    </div>
  );
}
