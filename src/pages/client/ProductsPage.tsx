import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Sparkles, SlidersHorizontal, Loader2, Tag, ShieldCheck, Truck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getEffectivePrice } from '../../lib/format';
import { useCart } from '../../contexts/CartContext';
import { useToast } from '../../contexts/ToastContext';
import { ProductCard } from '../../components/ProductCard';
import type { Product } from '../../types/database';

type SortOption = 'newest' | 'price_asc' | 'price_desc' | 'promo_first';

export function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const { addItem, openCart } = useCart();
  const { showToast } = useToast();

  useEffect(() => {
    const loadProducts = async () => {
      setLoading(true);
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error) {
        showToast('Erro ao carregar catálogo de produtos.', 'error');
      } else {
        setProducts((data as Product[]) ?? []);
      }
      setLoading(false);
    };

    loadProducts();
  }, [showToast]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category))).sort();
    return ['Todas', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = products.filter((p) => {
      const matchesCategory = selectedCategory === 'Todas' || p.category === selectedCategory;
      const matchesSearch =
        !query ||
        p.title.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query) ||
        p.category.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });

    list.sort((a, b) => {
      if (sortBy === 'price_asc') {
        return (
          getEffectivePrice(a.sale_price, a.promo_price, a.is_promo) -
          getEffectivePrice(b.sale_price, b.promo_price, b.is_promo)
        );
      }
      if (sortBy === 'price_desc') {
        return (
          getEffectivePrice(b.sale_price, b.promo_price, b.is_promo) -
          getEffectivePrice(a.sale_price, a.promo_price, a.is_promo)
        );
      }
      if (sortBy === 'promo_first') {
        if (a.is_promo !== b.is_promo) return a.is_promo ? -1 : 1;
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

    return list;
  }, [products, search, selectedCategory, sortBy]);

  const handleAdd = (product: Product) => {
    addItem(product, 1);
    showToast(`"${product.title}" adicionado ao carrinho!`);
    openCart();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B1936] via-[#0C4A6E] to-[#065F46] text-white p-6 sm:p-10 shadow-md">
        <div className="flex items-center justify-between gap-6 relative z-10">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/15 text-cyan-100 backdrop-blur-xs">
              <Sparkles className="w-3.5 h-3.5 text-[#00E676]" />
              Curadoria Oficial RevTec
            </span>
            <h1 className="mt-3 font-display font-extrabold text-3xl sm:text-4xl leading-tight">
              Tecnologia selecionada com entrega direto no seu endereço
            </h1>
            <p className="mt-2.5 text-sm sm:text-base text-cyan-100/90">
              Compre com segurança, pague via Pix ou Cartão e acompanhe cada etapa do seu pedido em tempo real na aba A Caminho.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link
                to="/promocoes"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#00E676] to-[#06B6D4] hover:brightness-105 text-[#0B1936] font-extrabold text-sm transition-all"
              >
                <Tag className="w-4 h-4" />
                Ver Promoções
              </Link>
              <div className="flex items-center gap-4 text-xs text-cyan-100">
                <span className="inline-flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-[#00E676]" />
                  Frete grátis em todo o site
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#00E676]" />
                  Pagamento Protegido
                </span>
              </div>
            </div>
          </div>

          <div className="hidden md:flex items-center justify-center shrink-0">
            <img
              src="/logo-icon.png"
              alt="RevTec"
              className="w-32 h-32 object-contain drop-shadow-[0_0_24px_rgba(0,230,118,0.35)]"
            />
          </div>
        </div>
      </div>

      {/* Filtros e Busca */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar produtos, marcas ou categorias..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <SlidersHorizontal className="w-4 h-4 text-slate-400" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="newest">Mais recentes</option>
              <option value="promo_first">Em promoção primeiro</option>
              <option value="price_asc">Menor preço</option>
              <option value="price_desc">Maior preço</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                selectedCategory === cat
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Grid de Produtos */}
      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <p className="font-semibold text-slate-800">Nenhum produto encontrado</p>
          <p className="text-sm text-slate-500 mt-1">
            Tente outro termo de busca ou limpe o filtro de categoria.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onAddToCart={handleAdd}
            />
          ))}
        </div>
      )}
    </div>
  );
}
