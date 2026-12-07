import { ShoppingCart, User } from 'lucide-react';
import { useMember } from '../context/MemberContext';
import { PRODUCT_CATEGORIES, type ProductCategory } from '../types';
import type { MemberPortalTab } from './MemberPortalPage';
import type { CatalogFilterPreset } from './SitemapAndSetView';

export type ActiveRoute =
  | { view: 'catalog'; category: 'ALL' | ProductCategory; filter?: CatalogFilterPreset }
  | {
      view: 'cpc';
      tab: 'sitemap' | 'catalog';
      category: 'ALL' | ProductCategory;
      filter?: CatalogFilterPreset;
    }
  | { view: 'product'; partNumber: string; category: 'ALL' | ProductCategory; fromCpc?: boolean }
  | { view: 'member'; tab?: MemberPortalTab }
  | { view: 'admin' };

interface HeaderProps {
  route: ActiveRoute;
  onSelectAll: () => void;
  onOpenCpc: () => void;
  onSelectCategory: (category: ProductCategory) => void;
  onOpenMember: (tab?: MemberPortalTab) => void;
  onOpenAdmin: () => void;
}

export function Header({
  route,
  onSelectAll,
  onOpenCpc,
  onSelectCategory,
  onOpenMember,
  onOpenAdmin,
}: HeaderProps) {
  const { memberProfile, cartCount } = useMember();
  const isAllActive = route.view === 'catalog' && route.category === 'ALL';
  const isCpcActive = route.view === 'cpc' || (route.view === 'product' && Boolean(route.fromCpc));
  const isMemberActive = route.view === 'member';
  const activeCategory =
    route.view === 'catalog' || (route.view === 'product' && !route.fromCpc)
      ? route.category
      : null;

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-slate-200">
      <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={onSelectAll}
          className="text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E95B1C]"
        >
          TE-PARTS
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="제품 분류 탐색"
          className="flex items-center gap-6 overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            onClick={onSelectAll}
            className={`py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E95B1C] ${
              isAllActive
                ? 'text-slate-900 border-[#E95B1C]'
                : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            전체상품
          </button>
          <button
            type="button"
            onClick={onOpenCpc}
            className={`py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E95B1C] ${
              isCpcActive
                ? 'text-slate-900 border-[#E95B1C]'
                : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            CPC
          </button>
          {PRODUCT_CATEGORIES.map((category) => {
            const isActive = activeCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => onSelectCategory(category)}
                className={`py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E95B1C] ${
                  isActive
                    ? 'text-slate-900 border-[#E95B1C]'
                    : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {category}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Member Cart/Orders & Admin entry */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenMember('cart')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E95B1C] ${
              isMemberActive
                ? 'bg-[#E95B1C] text-white'
                : 'bg-slate-100 text-slate-900 hover:bg-slate-200'
            }`}
          >
            {memberProfile ? (
              <>
                <ShoppingCart className="w-4 h-4" />
                <span>장바구니</span>
                {cartCount > 0 && (
                  <span
                    className={`font-mono text-xs font-bold ${
                      isMemberActive ? 'text-white' : 'text-[#E95B1C]'
                    }`}
                  >
                    ({cartCount})
                  </span>
                )}
              </>
            ) : (
              <>
                <User className="w-4 h-4" />
                <span>가입 · 주문관리</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={route.view === 'admin' ? onSelectAll : onOpenAdmin}
            className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E95B1C] ${
              route.view === 'admin'
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {route.view === 'admin' ? '쇼핑몰' : '관리자'}
          </button>
        </div>
      </div>
    </header>
  );
}
