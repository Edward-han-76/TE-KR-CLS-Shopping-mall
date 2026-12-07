import { ArrowRight, Layers, LayoutGrid, List, RotateCcw, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PRODUCT_CATEGORIES, type Product, type ProductCategory } from '../types';
import {
  getProductFamily,
  getProductIpLabel,
  getProductPositions,
  getProductShellSize,
  isProductWaterproof,
} from '../utils/catalogHelpers';
import { formatKrw, getBaseUnitPrice, getLowestUnitPrice } from '../utils/pricing';
import { ProductImage } from './ProductImage';
import type { CatalogFilterPreset } from './SitemapAndSetView';

interface CatalogViewProps {
  products: Product[];
  activeCategory: 'ALL' | ProductCategory;
  initialFilter?: CatalogFilterPreset;
  cpcOnly?: boolean;
  onSelectCategory: (category: 'ALL' | ProductCategory) => void;
  onSelectProduct: (partNumber: string) => void;
  onOpenSitemap?: () => void;
}

const CATEGORY_DESCRIPTIONS: Record<'ALL' | ProductCategory, string> = {
  ALL: 'TE Connectivity 정품 커넥터(CPC 원형 커넥터 · Universal MATE-N-LOK · Dynamic D-3000 · AMPSEAL) 4대 분류 전체 목록입니다. 시리즈명·핀수·방수유무 옵션으로 필터링하거나 상세 사양을 바로 확인하세요.',
  PCB: 'Through-Hole 수직형 PCB 마운트 헤더, CPC 기판형 리셉터클 및 IP67 방수 기판 커넥터 제품군입니다.',
  Plug: 'CPC 원형 플러그 및 와이어-투-보드/와이어-투-와이어 케이블 체결용 플러그 하우징입니다.',
  Cap: 'CPC 패널 마운트/프리행잉 리셉터클 및 패널 마운트 캡 하우징 제품군입니다.',
  액서서리: 'CPC 케이블 클램프, 방수 보호캡, Type III+ 금도금 콘택트 단자, 백쉘 및 씰링 플러그 전용 부속품입니다.',
};

const CPC_CATEGORY_DESCRIPTIONS: Record<'ALL' | ProductCategory, string> = {
  ALL: 'CPC 이외 타 제품군을 제외한 TE Connectivity CPC 원형 커넥터 전용 목록입니다. Standard CPC · Sealed CPC(방수형) · Metal-Shell · Mini · MIL-C-5015 CPC 품목만 옵션별로 선택할 수 있습니다.',
  PCB: 'CPC 원형 커넥터 전용 기판(PCB) 마운트 리셉터클 제품군입니다.',
  Plug: 'CPC Series 1~6, Sealed CPC, Metal-Shell, Mini, MIL-C-5015 전용 원형 플러그 하우징입니다.',
  Cap: 'CPC 전용 패널 마운트 및 프리행잉 리셉터클(Cap) 하우징 제품군입니다.',
  액서서리: 'CPC 전용 케이블 클램프, 방수 보호캡, 와이어 씰 키트 및 Type III+ · Size 20 DF · Type XII · .125 POWERBAND 단자 부속품입니다.',
};

export function CatalogView({
  products,
  activeCategory,
  initialFilter,
  cpcOnly = false,
  onSelectCategory,
  onSelectProduct,
  onOpenSitemap,
}: CatalogViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [layoutMode, setLayoutMode] = useState<'grid' | 'table'>('grid');
  const [familyFilter, setFamilyFilter] = useState<string>('ALL');
  const [seriesFilter, setSeriesFilter] = useState<string>('ALL');
  const [waterproofFilter, setWaterproofFilter] = useState<'ALL' | 'YES' | 'NO'>('ALL');
  const [pinFilter, setPinFilter] = useState<number | 'ALL'>('ALL');
  const [shellFilter, setShellFilter] = useState<string>('ALL');

  // Sync preset filter whenever consumer clicks a node in Sitemap
  useEffect(() => {
    setFamilyFilter(initialFilter?.family ?? 'ALL');
    setSeriesFilter(initialFilter?.series ?? 'ALL');
    setWaterproofFilter(initialFilter?.waterproof ?? 'ALL');
    setPinFilter(initialFilter?.positions ?? 'ALL');
    setShellFilter(initialFilter?.shellSize ?? 'ALL');
  }, [initialFilter]);

  const filterOptions = useMemo(() => {
    const families = Array.from(new Set(products.map(getProductFamily))).sort((a, b) => {
      if (a.includes('CPC') && !b.includes('CPC')) return -1;
      if (!a.includes('CPC') && b.includes('CPC')) return 1;
      return a.localeCompare(b, 'ko');
    });
    const seriesList = Array.from(
      new Set(
        products
          .filter((p) => familyFilter === 'ALL' || getProductFamily(p) === familyFilter)
          .map((p) => p.series)
      )
    ).sort((a, b) => a.localeCompare(b, 'ko'));
    const pinList = Array.from(
      new Set(
        products
          .filter((p) => (seriesFilter === 'ALL' ? true : p.series === seriesFilter))
          .map(getProductPositions)
          .filter((n) => n > 0)
      )
    ).sort((a, b) => a - b);
    const shellList = Array.from(
      new Set(products.map(getProductShellSize).filter(Boolean))
    ).sort();
    return { families, seriesList, pinList, shellList };
  }, [products, familyFilter, seriesFilter]);

  const hasFacetFilters =
    familyFilter !== 'ALL' ||
    seriesFilter !== 'ALL' ||
    waterproofFilter !== 'ALL' ||
    pinFilter !== 'ALL' ||
    shellFilter !== 'ALL' ||
    searchTerm.trim().length > 0;

  function resetAllFilters() {
    setFamilyFilter('ALL');
    setSeriesFilter('ALL');
    setWaterproofFilter('ALL');
    setPinFilter('ALL');
    setShellFilter('ALL');
    setSearchTerm('');
    if (activeCategory !== 'ALL') {
      onSelectCategory('ALL');
    }
  }

  const filtered = products.filter((p) => {
    const matchesCat = activeCategory === 'ALL' || p.category === activeCategory;
    const matchesFamily = familyFilter === 'ALL' || getProductFamily(p) === familyFilter;
    const matchesSeries = seriesFilter === 'ALL' || p.series === seriesFilter;
    const wp = isProductWaterproof(p);
    const matchesWp =
      waterproofFilter === 'ALL' || (waterproofFilter === 'YES' ? wp : !wp);
    const pos = getProductPositions(p);
    const matchesPin = pinFilter === 'ALL' || pos === pinFilter;
    const sh = getProductShellSize(p);
    const matchesShell = shellFilter === 'ALL' || sh === shellFilter;

    const q = searchTerm.trim().toLowerCase();
    const matchesQuery =
      !q ||
      p.partNumber.toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      p.series.toLowerCase().includes(q) ||
      getProductFamily(p).toLowerCase().includes(q) ||
      p.englishName.toLowerCase().includes(q) ||
      sh.toLowerCase().includes(q);

    return (
      matchesCat &&
      matchesFamily &&
      matchesSeries &&
      matchesWp &&
      matchesPin &&
      matchesShell &&
      matchesQuery
    );
  });

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8 space-y-6">
      {/* Clean Industrial Header & Multi-Option Facet Filter Bar (Zero Ads) */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="text-xs font-medium text-slate-500">
              {cpcOnly
                ? 'TE Connectivity CPC 원형 커넥터 전용관 · 타 제품군 제외'
                : 'TE Connectivity 공인 사양 · CPC 카달로그 통합 B2B 커넥터 스토어'}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 text-balance">
              {cpcOnly
                ? activeCategory === 'ALL'
                  ? 'CPC 원형 커넥터 전용 카달로그'
                  : `CPC · ${activeCategory} 제품 목록`
                : activeCategory === 'ALL'
                  ? 'TE 커넥터 전체 제품 카달로그'
                  : `${activeCategory} 제품 목록`}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {cpcOnly
                ? CPC_CATEGORY_DESCRIPTIONS[activeCategory]
                : CATEGORY_DESCRIPTIONS[activeCategory]}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={cpcOnly ? 'CPC 품번(P/N), 시리즈, 쉘사이즈 검색' : '품번(P/N), 시리즈, 쉘사이즈 검색'}
                aria-label="제품 검색"
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
            </div>

            {onOpenSitemap && (
              <button
                type="button"
                onClick={onOpenSitemap}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{cpcOnly ? 'CPC 셋트 구성 · 사이트맵' : 'CPC 셋트 구성'}</span>
              </button>
            )}

            <div className="flex items-center p-1 bg-slate-100 rounded-md shrink-0">
              <button
                type="button"
                onClick={() => setLayoutMode('grid')}
                aria-label="카드 보기"
                className={`p-1.5 rounded transition-colors cursor-pointer ${
                  layoutMode === 'grid'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('table')}
                aria-label="리스트 표 보기"
                className={`p-1.5 rounded transition-colors cursor-pointer ${
                  layoutMode === 'table'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Category Segmented Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
          <div className="flex items-center flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onSelectCategory('ALL')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeCategory === 'ALL'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              전체 ({products.length})
            </button>
            {PRODUCT_CATEGORIES.map((cat) => {
              const count = products.filter((p) => p.category === cat).length;
              const isSelected = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onSelectCategory(cat)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#E95B1C] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            검색 결과 <span className="font-semibold text-slate-900">{filtered.length}</span>개 품목
          </div>
        </div>

        {/* Multi-Option Spec Facets (제품군 / 시리즈명 / 방수유무 / 핀수 / 쉘사이즈) */}
        <div className="pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label htmlFor="filter-family" className="block text-[11px] font-semibold text-slate-600 mb-1">
              제품군
            </label>
            <select
              id="filter-family"
              value={familyFilter}
              onChange={(e) => {
                setFamilyFilter(e.target.value);
                setSeriesFilter('ALL');
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
            >
              <option value="ALL">전체 제품군</option>
              {filterOptions.families.map((fam) => (
                <option key={fam} value={fam}>
                  {fam}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-series" className="block text-[11px] font-semibold text-slate-600 mb-1">
              시리즈명
            </label>
            <select
              id="filter-series"
              value={seriesFilter}
              onChange={(e) => setSeriesFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
            >
              <option value="ALL">전체 시리즈</option>
              {filterOptions.seriesList.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-waterproof" className="block text-[11px] font-semibold text-slate-600 mb-1">
              방수 유무
            </label>
            <select
              id="filter-waterproof"
              value={waterproofFilter}
              onChange={(e) => setWaterproofFilter(e.target.value as 'ALL' | 'YES' | 'NO')}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
            >
              <option value="ALL">방수 / 비방수 전체</option>
              <option value="YES">방수 (IP67 / IP69K)</option>
              <option value="NO">비방수 (일반)</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-pins" className="block text-[11px] font-semibold text-slate-600 mb-1">
              핀수 (극수)
            </label>
            <select
              id="filter-pins"
              value={pinFilter === 'ALL' ? 'ALL' : String(pinFilter)}
              onChange={(e) =>
                setPinFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
              }
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
            >
              <option value="ALL">전체 핀수</option>
              {filterOptions.pinList.map((pin) => (
                <option key={pin} value={pin}>
                  {pin}핀
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-shell" className="block text-[11px] font-semibold text-slate-600 mb-1">
              쉘 사이즈 (CPC)
            </label>
            <select
              id="filter-shell"
              value={shellFilter}
              onChange={(e) => setShellFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
            >
              <option value="ALL">전체 쉘</option>
              {filterOptions.shellList.map((sh) => (
                <option key={sh} value={sh}>
                  {sh}
                </option>
              ))}
            </select>
          </div>

          <div>
            <button
              type="button"
              disabled={!hasFacetFilters && activeCategory === 'ALL'}
              onClick={resetAllFilters}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 rounded-md transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>옵션 초기화</span>
            </button>
          </div>
        </div>
      </div>

      {/* Product Listing */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg py-16 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900">선택하신 옵션 조건에 일치하는 부품이 없습니다.</p>
          <p className="text-xs text-slate-500">
            필터를 초기화하거나 사이트맵에서 등록된 시리즈·핀수 조합을 확인해 주세요.
          </p>
          <div className="pt-1 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
            >
              필터 초기화
            </button>
            {onOpenSitemap && (
              <button
                type="button"
                onClick={onOpenSitemap}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] rounded-md cursor-pointer"
              >
                CPC 셋트 구성 보기
              </button>
            )}
          </div>
        </div>
      ) : layoutMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((product) => {
            const basePrice = getBaseUnitPrice(product);
            const lowestPrice = getLowestUnitPrice(product);
            const pos = getProductPositions(product);
            const wp = isProductWaterproof(product);
            const shell = getProductShellSize(product);

            return (
              <article
                key={product.partNumber}
                onClick={() => onSelectProduct(product.partNumber)}
                className="group bg-white border border-slate-200 rounded-lg overflow-hidden hover:border-slate-400 hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col"
              >
                <div className="aspect-[4/3] bg-white border-b border-slate-100 overflow-hidden">
                  <ProductImage
                    src={product.imageUrl}
                    alt={product.name}
                    partNumber={product.partNumber}
                    className="group-hover:scale-[1.02] transition-transform duration-200"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-[#E95B1C]">{product.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {product.partNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{product.series}</span>
                    </div>
                    <h2 className="text-base font-semibold text-slate-900 leading-snug line-clamp-2">
                      {product.name}
                    </h2>
                    {/* Clean zero-pill technical option line */}
                    <div className="text-[11px] font-medium text-slate-600 flex items-center flex-wrap gap-x-2 gap-y-0.5">
                      {pos > 0 && <span>{pos}핀</span>}
                      {pos > 0 && <span aria-hidden="true">·</span>}
                      <span className={wp ? 'text-[#E95B1C] font-semibold' : ''}>
                        {getProductIpLabel(product)}
                      </span>
                      {shell && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{shell}</span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                      {product.summary}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-end justify-between gap-2 tabular-nums">
                    <div className="text-xs text-slate-500 space-y-0.5">
                      <div>
                        최소 구매{' '}
                        <span className="font-mono font-semibold text-slate-800">
                          {product.moq.toLocaleString('ko-KR')}개
                        </span>
                      </div>
                      <div>재고 {product.stockQty.toLocaleString('ko-KR')} EA</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-base font-bold text-slate-900">
                        {formatKrw(basePrice)}
                      </div>
                      {lowestPrice < basePrice && (
                        <div className="font-mono text-[11px] text-[#E95B1C]">
                          대량 최저 {formatKrw(lowestPrice)}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* High-density Engineer Specification Table View */
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">분류</th>
                  <th className="px-4 py-3 font-medium">제품 품번 (P/N)</th>
                  <th className="px-4 py-3 font-medium">제품명 / 시리즈</th>
                  <th className="px-4 py-3 font-medium">옵션 (핀수 · 방수 · 쉘)</th>
                  <th className="px-4 py-3 font-medium text-right">MOQ</th>
                  <th className="px-4 py-3 font-medium text-right">기준 단가</th>
                  <th className="px-4 py-3 font-medium text-right">대량 최저가</th>
                  <th className="px-4 py-3 font-medium text-right">상세</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums">
                {filtered.map((product) => {
                  const pos = getProductPositions(product);
                  const wp = isProductWaterproof(product);
                  const shell = getProductShellSize(product);
                  return (
                    <tr
                      key={product.partNumber}
                      onClick={() => onSelectProduct(product.partNumber)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3 text-xs font-semibold text-[#E95B1C] whitespace-nowrap">
                        {product.category}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {product.partNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{product.name}</div>
                        <div className="text-xs text-slate-500">{product.series}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                        <span className="font-mono text-slate-800">
                          {pos > 0 ? `${pos}핀` : '공용'}
                        </span>{' '}
                        ·{' '}
                        <span className={wp ? 'text-[#E95B1C] font-semibold' : ''}>
                          {wp ? '방수' : '비방수'}
                        </span>
                        {shell ? ` · ${shell}` : ''}
                      </td>
                      <td className="px-4 py-3 font-mono text-right text-slate-800 whitespace-nowrap">
                        {product.moq.toLocaleString('ko-KR')} EA
                      </td>
                      <td className="px-4 py-3 font-mono text-right font-semibold text-slate-900 whitespace-nowrap">
                        {formatKrw(getBaseUnitPrice(product))}
                      </td>
                      <td className="px-4 py-3 font-mono text-right text-[#E95B1C] whitespace-nowrap">
                        {formatKrw(getLowestUnitPrice(product))}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-[#E95B1C] whitespace-nowrap">
                          <span>상세보기</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
