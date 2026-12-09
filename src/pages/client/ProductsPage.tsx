import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Sparkles,
  SlidersHorizontal,
  Tag,
  ShieldCheck,
  Truck,
  Zap,
  Heart,
  Clock,
  ArrowRight,
  ChevronDown,
  PackageCheck,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { calcDiscountPercent, formatBRL, getEffectivePrice } from '../../lib/format';
import { useCart } from '../../contexts/CartContext';
import { useToast } from '../../contexts/ToastContext';
import { useFavorites } from '../../hooks/useFavorites';
import { ProductCard } from '../../components/ProductCard';
import type { Product } from '../../types/database';

type SortOption = 'newest' | 'price_asc' | 'price_desc' | 'promo_first';

const FAQ_ITEMS = [
  {
    q: 'O pagamento via Pix ou Cartão é seguro?',
    a: 'Sim! Todo pagamento é processado diretamente dentro do site pelo Mercado Pago com criptografia e proteção ao comprador.',
  },
  {
    q: 'Como acompanho onde está meu pedido?',
    a: 'Assim que o pagamento é aprovado na hora, seu pedido aparece na aba A Caminho com atualização de etapa em tempo real e código de rastreio.',
  },
  {
    q: 'O frete é realmente grátis?',
    a: 'Sim! Todos os produtos do catálogo contam com Frete Grátis nacional sem valor mínimo de compra.',
  },
  {
    q: 'Posso parcelar no Cartão de Crédito?',
    a: 'Sim, no checkout você pode pagar via Pix com aprovação instantânea ou parcelar no Cartão de Crédito em até 12x.',
  },
];

function getTimeLeftToday(): string {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(23, 59, 59, 999);
  const diff = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 1000));
  const h = String(Math.floor(diff / 3600)).padStart(2, '0');
  const m = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
  const s = String(diff % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [timeLeft, setTimeLeft] = useState(getTimeLeftToday);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const { addItem, openCart } = useCart();
  const { showToast } = useToast();
  const { favorites, isFavorite } = useFavorites();

  useEffect(() => {
    const timer = window.setInterval(() => setTimeLeft(getTimeLeftToday()), 1000);
    return () => window.clearInterval(timer);
  }, []);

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

  const promoProducts = useMemo(() => products.filter((p) => p.is_promo), [products]);

  const featuredProduct = useMemo(() => {
    if (promoProducts.length > 0) return promoProducts[0];
    return products[0] ?? null;
  }, [promoProducts, products]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = products.filter((p) => {
      const matchesCategory = selectedCategory === 'Todas' || p.category === selectedCategory;
      const matchesFav = !onlyFavorites || isFavorite(p.id);
      const matchesSearch =
        !query ||
        p.title.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query) ||
        p.category.toLowerCase().includes(query);
      return matchesCategory && matchesFav && matchesSearch;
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
  }, [products, search, selectedCategory, onlyFavorites, sortBy, isFavorite]);

  const hasActiveFilters =
    search.trim() !== '' || selectedCategory !== 'Todas' || onlyFavorites;

  const handleAdd = (product: Product) => {
    addItem(product, 1);
    showToast(`"${product.title}" adicionado ao carrinho!`);
    openCart();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
      {/* Hero Banner com Aurora + Card Flutuante */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B1936] via-[#0C4A6E] to-[#065F46] text-white p-6 sm:p-10 shadow-lg">
        <div className="absolute inset-0 bg-tech-grid opacity-35 pointer-events-none" />
        <div className="absolute -top-20 -right-16 w-72 h-72 rounded-full bg-[#00E676]/20 blur-3xl animate-aurora pointer-events-none" />
        <div className="absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-[#06B6D4]/25 blur-3xl animate-aurora pointer-events-none" />

        <div className="flex flex-col md:flex-row items-center justify-between gap-8 relative z-10">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/15 text-cyan-100 backdrop-blur-xs border border-white/10">
              <Sparkles className="w-3.5 h-3.5 text-[#00E676]" />
              Curadoria Oficial RevTec
            </span>
            <h1 className="mt-4 font-display font-extrabold text-3xl sm:text-4xl lg:text-5xl leading-tight">
              Tecnologia selecionada com{' '}
              <span className="bg-gradient-to-r from-[#00E676] to-[#22D3EE] bg-clip-text text-transparent">
                entrega rastreada
              </span>{' '}
              no seu endereço
            </h1>
            <p className="mt-3 text-sm sm:text-base text-cyan-100/90 max-w-xl">
              Compre sem sair do site via Pix ou Cartão de Crédito e acompanhe cada etapa em tempo real na aba A Caminho.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to="/promocoes"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-[#00E676] to-[#06B6D4] hover:brightness-105 text-[#0B1936] font-extrabold text-sm shadow-md transition-all"
              >
                <Tag className="w-4 h-4" />
                Ver Promoções
              </Link>
              <a
                href="#catalogo"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold text-sm backdrop-blur-xs transition-all"
              >
                Explorar Catálogo
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </div>

          {/* Destaque Flutuante */}
          {featuredProduct ? (
            <Link
              to={`/produto/${featuredProduct.id}`}
              className="hidden md:flex flex-col w-64 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 p-4 shadow-2xl animate-float-slow hover:bg-white/15 transition-colors shrink-0"
            >
              <div className="flex items-center justify-between text-[11px] font-bold mb-2">
                <span className="px-2 py-0.5 rounded-full bg-[#00E676] text-[#0B1936]">
                  Destaque do Dia
                </span>
                {featuredProduct.is_promo &&
                  calcDiscountPercent(featuredProduct.sale_price, featuredProduct.promo_price) > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white">
                      -{calcDiscountPercent(featuredProduct.sale_price, featuredProduct.promo_price)}%
                    </span>
                  )}
              </div>
              <div className="bg-white rounded-xl p-3 h-36 flex items-center justify-center">
                <img
                  src={featuredProduct.image_url}
                  alt={featuredProduct.title}
                  className="w-full h-full object-contain"
                />
              </div>
              <p className="mt-3 font-display font-bold text-sm text-white line-clamp-2">
                {featuredProduct.title}
              </p>
              <div className="mt-1.5 flex items-baseline justify-between">
                <span className="text-lg font-extrabold text-[#00E676]">
                  {formatBRL(
                    getEffectivePrice(
                      featuredProduct.sale_price,
                      featuredProduct.promo_price,
                      featuredProduct.is_promo
                    )
                  )}
                </span>
                <span className="text-[11px] text-cyan-200 font-semibold">Ver oferta →</span>
              </div>
            </Link>
          ) : (
            <div className="hidden md:flex items-center justify-center shrink-0">
              <img
                src="/logo-icon.png"
                alt="RevTec"
                className="w-36 h-36 object-contain animate-float-slow drop-shadow-[0_0_24px_rgba(0,230,118,0.35)]"
              />
            </div>
          )}
        </div>
      </div>

      {/* 4 Diferenciais */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            icon: Zap,
            title: 'Pix Instantâneo',
            desc: 'QR Code na tela com aprovação na hora',
            color: 'text-emerald-600 bg-emerald-50',
          },
          {
            icon: Truck,
            title: 'Frete Grátis',
            desc: 'Entrega nacional sem valor mínimo',
            color: 'text-indigo-600 bg-indigo-50',
          },
          {
            icon: PackageCheck,
            title: 'Rastreio Ao Vivo',
            desc: 'Acompanhe cada etapa em A Caminho',
            color: 'text-sky-600 bg-sky-50',
          },
          {
            icon: ShieldCheck,
            title: 'Compra Protegida',
            desc: 'Checkout seguro via Mercado Pago',
            color: 'text-slate-800 bg-slate-100',
          },
        ].map((item) => (
          <div
            key={item.title}
            className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:shadow-sm hover:border-cyan-200 transition-all flex items-start gap-3"
          >
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.color}`}>
              <item.icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-display font-bold text-xs sm:text-sm text-slate-900">
                {item.title}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{item.desc}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Ofertas do Dia com Cronômetro */}
      {promoProducts.length > 0 && (
        <div className="rounded-2xl bg-[#0B1936] text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#00E676] to-[#06B6D4] text-[#0B1936] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display font-bold text-sm sm:text-base flex items-center gap-2">
                Ofertas do Dia
                <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-[#00E676] text-[#0B1936]">
                  {promoProducts.length} ativo(s)
                </span>
              </p>
              <p className="text-xs text-cyan-200">
                Preços promocionais válidos hoje • Termina em{' '}
                <strong className="font-mono text-white">{timeLeft}</strong>
              </p>
            </div>
          </div>

          <Link
            to="/promocoes"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors shrink-0"
          >
            Ver todas as ofertas
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Filtros e Busca */}
      <div id="catalogo" className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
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

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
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

            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                onlyFavorites
                  ? 'bg-rose-600 text-white'
                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-white' : 'fill-rose-500'}`} />
              Favoritos ({favorites.length})
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>{filteredProducts.length} produto(s)</span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSelectedCategory('Todas');
                  setOnlyFavorites(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
              >
                <X className="w-3 h-3" />
                Limpar filtros
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Grid de Produtos */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl border border-slate-200 overflow-hidden p-4 space-y-4"
            >
              <div className="aspect-[4/3] rounded-xl skeleton-shimmer" />
              <div className="h-3 w-20 rounded skeleton-shimmer" />
              <div className="h-5 w-3/4 rounded skeleton-shimmer" />
              <div className="h-8 w-1/2 rounded skeleton-shimmer" />
            </div>
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <p className="font-semibold text-slate-800">Nenhum produto encontrado</p>
          <p className="text-sm text-slate-500 mt-1">
            Tente outro termo de busca ou limpe os filtros ativos.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProducts.map((product, idx) => (
            <div
              key={product.id}
              className="animate-fade-up"
              style={{ animationDelay: `${Math.min(idx * 45, 360)}ms` }}
            >
              <ProductCard product={product} onAddToCart={handleAdd} />
            </div>
          ))}
        </div>
      )}

      {/* Como Funciona + FAQ */}
      <div className="grid lg:grid-cols-12 gap-6 pt-4">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <h2 className="font-display font-extrabold text-lg text-slate-900">
            Como funciona comprar na RevTec
          </h2>
          <div className="space-y-3">
            {[
              {
                num: '01',
                title: 'Escolha e pague direto no site',
                desc: 'Pix com QR Code na hora ou Cartão de Crédito sem sair da página.',
              },
              {
                num: '02',
                title: 'Separação expressa',
                desc: 'Nossa equipe confirma seu pedido imediatamente após o pagamento.',
              },
              {
                num: '03',
                title: 'Acompanhe em tempo real',
                desc: 'Veja cada atualização e o código de rastreio na aba A Caminho.',
              },
            ].map((step) => (
              <div key={step.num} className="flex items-start gap-3 p-3 rounded-xl bg-slate-50">
                <span className="w-8 h-8 rounded-lg bg-[#0B1936] text-[#00E676] font-display font-extrabold text-xs flex items-center justify-center shrink-0">
                  {step.num}
                </span>
                <div>
                  <p className="font-bold text-sm text-slate-900">{step.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
          <h2 className="font-display font-extrabold text-lg text-slate-900">
            Dúvidas Frequentes
          </h2>
          <div className="divide-y divide-slate-100">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="py-3">
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-3 text-left text-sm font-bold text-slate-800 hover:text-indigo-600"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-indigo-600' : 'text-slate-400'
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2 text-xs text-slate-600 leading-relaxed">{item.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
