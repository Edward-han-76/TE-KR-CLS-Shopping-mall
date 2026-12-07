import { CheckCircle2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AdminPage } from './components/AdminPage';
import { CatalogView } from './components/CatalogView';
import { Header, type ActiveRoute } from './components/Header';
import { MemberAuthModal } from './components/MemberAuthModal';
import { MemberPortalPage, type MemberPortalTab } from './components/MemberPortalPage';
import { ProductDetailView } from './components/ProductDetailView';
import { SitemapAndSetView, type CatalogFilterPreset } from './components/SitemapAndSetView';
import { useMember } from './context/MemberContext';
import { SEED_PRODUCTS } from './data/seedProducts';
import type { Product, ProductCategory } from './types';
import { getProductFamily, isCpcProduct } from './utils/catalogHelpers';

export default function App() {
  const { toastMessage, dismissToast } = useMember();
  const [products, setProducts] = useState<Product[]>(SEED_PRODUCTS);
  const [loading, setLoading] = useState(true);
  const [route, setRoute] = useState<ActiveRoute>({
    view: 'catalog',
    category: 'ALL',
  });
  // Admin Bearer token kept strictly in React memory (never persisted to localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const cpcProducts = useMemo(() => products.filter(isCpcProduct), [products]);

  const cpcFamilyQuickLinks = useMemo(() => {
    const order = [
      'CPC 일반형 (Standard CPC)',
      'Sealed CPC (방수형)',
      'Metal · Mini · 5015 CPC',
    ];
    return order
      .map((family) => ({
        family,
        count: cpcProducts.filter((p) => getProductFamily(p) === family).length,
      }))
      .filter((item) => item.count > 0);
  }, [cpcProducts]);

  useEffect(() => {
    let active = true;
    fetch('/api/products')
      .then((res) => res.json())
      .then((data: { products?: Product[] }) => {
        if (!active) return;
        if (Array.isArray(data.products) && data.products.length > 0) {
          setProducts(data.products);
        }
      })
      .catch(() => {
        // Fallback to seed products if server is initializing
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function handleSelectAll() {
    setRoute({ view: 'catalog', category: 'ALL' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleOpenCpc() {
    setRoute({ view: 'cpc', tab: 'sitemap', category: 'ALL' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleCpcTabChange(tab: 'sitemap' | 'catalog', filter?: CatalogFilterPreset) {
    setRoute({
      view: 'cpc',
      tab,
      category: 'ALL',
      filter,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleSelectCpcCategory(category: 'ALL' | ProductCategory) {
    setRoute((prev) => ({
      view: 'cpc',
      tab: 'catalog',
      category,
      filter: prev.view === 'cpc' ? prev.filter : undefined,
    }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleBrowseCpcFiltered(
    category: 'ALL' | ProductCategory,
    filter: CatalogFilterPreset
  ) {
    setRoute({ view: 'cpc', tab: 'catalog', category, filter });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleSelectCategory(category: 'ALL' | ProductCategory) {
    setRoute({ view: 'catalog', category });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleSelectProduct(partNumber: string, fromCpc = false) {
    const target = products.find((p) => p.partNumber === partNumber);
    setRoute({
      view: 'product',
      partNumber,
      category: target?.category ?? 'ALL',
      fromCpc,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleOpenMember(tab: MemberPortalTab = 'cart') {
    setRoute({ view: 'member', tab });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleOpenAdmin() {
    setRoute({ view: 'admin' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const activeProduct =
    route.view === 'product'
      ? products.find((p) => p.partNumber === route.partNumber) ?? products[0]
      : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FA] text-slate-900">
      <Header
        route={route}
        onSelectAll={handleSelectAll}
        onOpenCpc={handleOpenCpc}
        onSelectCategory={(cat) => handleSelectCategory(cat)}
        onOpenMember={handleOpenMember}
        onOpenAdmin={handleOpenAdmin}
      />

      <main className="flex-1">
        {loading && products.length === 0 ? (
          <div className="max-w-[1280px] mx-auto px-6 py-20 text-center text-sm text-slate-500">
            부품 카달로그를 불러오는 중입니다...
          </div>
        ) : route.view === 'admin' ? (
          <AdminPage
            products={products}
            adminToken={adminToken}
            onAuthTokenChange={setAdminToken}
            onProductsUpdated={setProducts}
            onViewProduct={(pn) => handleSelectProduct(pn, false)}
          />
        ) : route.view === 'member' ? (
          <MemberPortalPage
            products={products}
            initialTab={route.tab}
            onSelectProduct={(pn) => handleSelectProduct(pn, false)}
            onBrowseCatalog={handleSelectAll}
          />
        ) : route.view === 'cpc' ? (
          <div>
            {/* Dedicated CPC Sub-Bar: Strictly CPC-only mode switcher & 3-sheet family quick filter */}
            <div className="bg-white border-b border-slate-200">
              <div className="max-w-[1280px] mx-auto px-6 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCpcTabChange('sitemap')}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      route.tab === 'sitemap'
                        ? 'bg-[#E95B1C] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    CPC 셋트 구성 · 사이트맵
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCpcTabChange('catalog')}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      route.tab === 'catalog'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    CPC 단품 전체 ({cpcProducts.length}종)
                  </button>
                </div>

                <div className="flex items-center flex-wrap gap-1.5 text-xs">
                  <span className="text-slate-500 mr-1">CPC 분류 바로가기:</span>
                  {cpcFamilyQuickLinks.map((item) => {
                    const isSelected =
                      route.tab === 'catalog' && route.filter?.family === item.family;
                    return (
                      <button
                        key={item.family}
                        type="button"
                        onClick={() =>
                          handleBrowseCpcFiltered('ALL', { family: item.family })
                        }
                        className={`px-2.5 py-1 rounded border transition-colors cursor-pointer whitespace-nowrap ${
                          isSelected
                            ? 'border-[#E95B1C] bg-orange-50 text-[#E95B1C] font-semibold'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                        }`}
                      >
                        {item.family}{' '}
                        <span className="font-mono text-slate-500">({item.count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {route.tab === 'sitemap' ? (
              <SitemapAndSetView
                products={cpcProducts}
                cpcOnly
                onSelectProduct={(pn) => handleSelectProduct(pn, true)}
                onBrowseFiltered={handleBrowseCpcFiltered}
              />
            ) : (
              <CatalogView
                products={cpcProducts}
                activeCategory={route.category}
                initialFilter={route.filter}
                cpcOnly
                onSelectCategory={handleSelectCpcCategory}
                onSelectProduct={(pn) => handleSelectProduct(pn, true)}
                onOpenSitemap={() => handleCpcTabChange('sitemap')}
              />
            )}
          </div>
        ) : route.view === 'catalog' ? (
          <CatalogView
            products={products}
            activeCategory={route.category}
            initialFilter={route.filter}
            onSelectCategory={handleSelectCategory}
            onSelectProduct={(pn) => handleSelectProduct(pn, false)}
          />
        ) : activeProduct ? (
          <ProductDetailView
            product={activeProduct}
            allProducts={route.fromCpc ? cpcProducts : products}
            onSelectProduct={(pn) => handleSelectProduct(pn, Boolean(route.fromCpc))}
            onSelectCategory={(cat) =>
              route.fromCpc ? handleSelectCpcCategory(cat) : handleSelectCategory(cat)
            }
            onSelectAll={route.fromCpc ? handleOpenCpc : handleSelectAll}
          />
        ) : null}
      </main>

      {/* Quiet Industrial Footer (Zero ads, zero fake telemetry) */}
      <footer className="mt-12 bg-white border-t border-slate-200">
        <div className="max-w-[1280px] mx-auto px-6 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div className="space-y-1">
            <div className="font-semibold text-slate-800">TE-PARTS 산업용 커넥터 전문몰</div>
            <div>
              TE Connectivity 제품 사양·카달로그·도면 기준 (www.te.com) · 구매 및 세금계산서 접수: neomeno@gmail.com
            </div>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => handleOpenMember('cart')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              장바구니 · 주문이력
            </button>
            <button
              type="button"
              onClick={handleOpenCpc}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              CPC 전용관
            </button>
            <button
              type="button"
              onClick={handleSelectAll}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              전체 카달로그
            </button>
            <button
              type="button"
              onClick={handleOpenAdmin}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              관리자 페이지
            </button>
          </div>
        </div>
      </footer>

      <MemberAuthModal />

      {/* Subtle Toast Feedback Banner */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md bg-slate-900 text-white px-4 py-3 rounded-lg shadow-lg border border-slate-700 flex items-center gap-3 text-xs">
          <CheckCircle2 className="w-4 h-4 text-[#E95B1C] shrink-0" />
          <span className="leading-snug">{toastMessage}</span>
          <button
            type="button"
            onClick={() => {
              dismissToast();
              handleOpenMember('cart');
            }}
            className="text-[#E95B1C] font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            장바구니 보기
          </button>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="알림 닫기"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
