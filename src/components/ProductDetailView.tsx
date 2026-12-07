import {
  ChevronRight,
  ExternalLink,
  FileText,
  Minus,
  Plus,
  Ruler,
  Search,
  ShoppingBag,
  ShoppingCart,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useMember } from '../context/MemberContext';
import type { CatalogDocument, Product, ProductCategory } from '../types';
import {
  calculateOrderTotals,
  formatKrw,
  getAppliedTierIndex,
  getAppliedUnitPrice,
  getBaseUnitPrice,
  getSortedTiers,
  isSafeTeUrl,
} from '../utils/pricing';
import { CheckoutModal } from './CheckoutModal';
import { EngineeringDrawing } from './EngineeringDrawing';
import { ProductImage } from './ProductImage';

type DetailTab = 'info' | 'catalog' | 'drawing' | 'related';

interface ProductDetailViewProps {
  product: Product;
  allProducts: Product[];
  onSelectProduct: (partNumber: string) => void;
  onSelectCategory: (category: ProductCategory) => void;
  onSelectAll: () => void;
}

export function ProductDetailView({
  product,
  allProducts,
  onSelectProduct,
  onSelectCategory,
  onSelectAll,
}: ProductDetailViewProps) {
  const { addToCart } = useMember();
  const [activeTab, setActiveTab] = useState<DetailTab>('info');
  const [mediaMode, setMediaMode] = useState<'photo' | 'drawing'>('photo');
  const [quantity, setQuantity] = useState<number>(product.moq);
  const [qtyWarning, setQtyWarning] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [addingCart, setAddingCart] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<CatalogDocument | null>(
    product.catalogDocs[0] ?? null
  );
  const [quickQuery, setQuickQuery] = useState('');

  // Reset quantity & preview state when product changes
  useEffect(() => {
    setQuantity(product.moq);
    setQtyWarning(null);
    setMediaMode('photo');
    setSelectedDoc(product.catalogDocs[0] ?? null);
  }, [product.partNumber, product.moq, product.catalogDocs]);

  const sortedTiers = getSortedTiers(product.priceTiers);
  const baseUnitPrice = getBaseUnitPrice(product);
  const effectiveQty = Math.max(quantity, product.moq);
  const activeTierIdx = getAppliedTierIndex(sortedTiers, effectiveQty);
  const appliedUnitPrice = getAppliedUnitPrice(product, effectiveQty);
  const totals = calculateOrderTotals(appliedUnitPrice, effectiveQty);

  const relatedProducts = product.relatedPartNumbers
    .map((pn) => allProducts.find((p) => p.partNumber === pn))
    .filter((p): p is Product => Boolean(p));

  const quickSearchMatches =
    quickQuery.trim().length > 0
      ? allProducts
          .filter(
            (p) =>
              p.partNumber.toLowerCase().includes(quickQuery.trim().toLowerCase()) ||
              p.name.toLowerCase().includes(quickQuery.trim().toLowerCase()) ||
              p.series.toLowerCase().includes(quickQuery.trim().toLowerCase())
          )
          .slice(0, 6)
      : [];

  function handleQtyChange(raw: number) {
    if (!Number.isFinite(raw)) return;
    const rounded = Math.floor(raw);
    setQuantity(rounded);
    if (rounded < product.moq) {
      setQtyWarning(`최소 구매 수량은 ${product.moq.toLocaleString('ko-KR')}개입니다.`);
    } else {
      setQtyWarning(null);
    }
  }

  function handleStep(delta: number) {
    const next = Math.max(product.moq, quantity + delta);
    setQuantity(next);
    setQtyWarning(null);
  }

  function handleOpenCheckout() {
    if (quantity < product.moq) {
      setQuantity(product.moq);
      setQtyWarning(`최소 구매 수량(${product.moq.toLocaleString('ko-KR')}개)으로 자동 조정되었습니다.`);
      return;
    }
    setCheckoutOpen(true);
  }

  async function handleAddToCart() {
    if (quantity < product.moq) {
      setQuantity(product.moq);
      setQtyWarning(`최소 구매 수량(${product.moq.toLocaleString('ko-KR')}개)으로 자동 조정되었습니다.`);
      return;
    }
    setAddingCart(true);
    try {
      await addToCart(product, quantity);
    } finally {
      setAddingCart(false);
    }
  }

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-6 space-y-8">
      {/* Top Breadcrumb + Quick Part Number Jump Bar (Zero Ads) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <nav aria-label="현재 위치" className="flex items-center flex-wrap gap-1.5 text-xs text-slate-500">
          <button
            type="button"
            onClick={onSelectAll}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            홈
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <button
            type="button"
            onClick={() => onSelectCategory(product.category)}
            className="hover:text-slate-900 transition-colors cursor-pointer font-medium text-slate-700"
          >
            {product.category}
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span>{product.series}</span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span className="font-mono font-semibold text-slate-900">{product.partNumber}</span>
        </nav>

        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="TE 품번 또는 시리즈 빠른 검색 (예: 350766-1)"
            aria-label="품번 빠른 검색"
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
          />
          {quickSearchMatches.length > 0 && (
            <div className="absolute right-0 left-0 mt-1 bg-white border border-slate-200 rounded-md shadow-lg z-30 divide-y divide-slate-100">
              {quickSearchMatches.map((item) => (
                <button
                  key={item.partNumber}
                  type="button"
                  onClick={() => {
                    onSelectProduct(item.partNumber);
                    setQuickQuery('');
                  }}
                  className="w-full px-3 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-slate-900">
                      {item.partNumber}
                    </div>
                    <div className="text-xs text-slate-500 truncate">{item.name}</div>
                  </div>
                  <span className="text-[11px] text-slate-500 shrink-0">{item.category}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Eleparts-Style 2-Column Product Overview & Contiguous Purchase Module */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Product Gallery & TE Official Quick Reference */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="aspect-[4/3] bg-white overflow-hidden flex items-center justify-center">
              {mediaMode === 'photo' ? (
                <ProductImage
                  src={product.imageUrl}
                  alt={product.name}
                  partNumber={product.partNumber}
                />
              ) : (
                <div className="w-full h-full p-2 bg-white flex items-center justify-center">
                  <EngineeringDrawing product={product} compact />
                </div>
              )}
            </div>
            <div className="px-4 py-3 bg-white border-t border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => setMediaMode('photo')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    mediaMode === 'photo'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  제품 사진
                </button>
                <button
                  type="button"
                  onClick={() => setMediaMode('drawing')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    mediaMode === 'drawing'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  2D 도면 미리보기
                </button>
              </div>
              {isSafeTeUrl(product.teProductUrl) && (
                <a
                  href={product.teProductUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#E95B1C] transition-colors whitespace-nowrap"
                >
                  <span>TE.com 원문</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>

          {/* Technical Summary Strip (Zero-pill clean metadata) */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between text-slate-600">
              <span>제조사 / 브랜드</span>
              <span className="font-medium text-slate-900">{product.manufacturer}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>시리즈명</span>
              <span className="font-medium text-slate-900">{product.series}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>규격 및 인증</span>
              <span className="font-medium text-slate-900">
                {product.rohsStatus} · {product.ulRating}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>도면 번호 / 피치</span>
              <span className="font-mono font-medium text-slate-900">
                {product.drawing.drawingNumber} · {product.drawing.pitchMm.toFixed(2)}mm
              </span>
            </div>
          </div>
        </div>

        {/* Right Column: Eleparts-Style Contiguous Purchase & Volume Pricing Module */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          {/* Header Info */}
          <div className="space-y-2 pb-4 border-b border-slate-200">
            <div className="flex items-center flex-wrap gap-2 text-xs text-slate-500">
              <span className="font-semibold text-[#E95B1C]">{product.category}</span>
              <span aria-hidden="true">·</span>
              <span>{product.manufacturer}</span>
              <span aria-hidden="true">·</span>
              <span>{product.series}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 leading-snug text-balance">
              {product.name}
            </h1>
            <p className="text-xs font-mono text-slate-500">{product.englishName}</p>
            <p className="text-sm text-slate-600 leading-relaxed pt-1">{product.summary}</p>
          </div>

          {/* Core Key-Value Metadata Grid (Eleparts Spec Rows) */}
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm pb-4 border-b border-slate-200">
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">제품 품번 (P/N)</dt>
              <dd className="font-mono font-semibold text-slate-900">{product.partNumber}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">최소 구매 수량 (MOQ)</dt>
              <dd className="font-mono font-semibold text-[#E95B1C] tabular-nums">
                {product.moq.toLocaleString('ko-KR')} EA 이상
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">국내 보유 재고</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums">
                {product.stockQty.toLocaleString('ko-KR')} EA (즉시 출고 가능)
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">포장 / 출고 기준</dt>
              <dd className="text-slate-800">{product.leadTime}</dd>
            </div>
          </dl>

          {/* Volume Tier Pricing Table (수량별 단가표) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                수량별 단가표 (VAT 별도)
              </h2>
              <span className="text-xs text-slate-500">
                구간 클릭 시 해당 수량으로 자동 적용
              </span>
            </div>
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-4 py-2 font-medium">구매 수량 구간</th>
                    <th className="px-4 py-2 font-medium text-right">적용 단가 (개당)</th>
                    <th className="px-4 py-2 font-medium text-right">할인율</th>
                    <th className="px-4 py-2 font-medium text-right">적용 상태</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums">
                  {sortedTiers.map((tier, idx) => {
                    const nextTier = sortedTiers[idx + 1];
                    const rangeLabel = nextTier
                      ? `${tier.minQty.toLocaleString('ko-KR')} ~ ${(nextTier.minQty - 1).toLocaleString('ko-KR')}개`
                      : `${tier.minQty.toLocaleString('ko-KR')}개 이상`;
                    const discountPct =
                      baseUnitPrice > 0
                        ? Math.round(((baseUnitPrice - tier.unitPrice) / baseUnitPrice) * 100)
                        : 0;
                    const isActive = idx === activeTierIdx;

                    return (
                      <tr
                        key={tier.minQty}
                        onClick={() => {
                          setQuantity(Math.max(tier.minQty, product.moq));
                          setQtyWarning(null);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-[#E95B1C]/8 font-semibold text-slate-900'
                            : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-mono text-xs sm:text-sm">{rangeLabel}</td>
                        <td className="px-4 py-2.5 font-mono text-right text-slate-900">
                          {formatKrw(tier.unitPrice)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-right text-xs text-slate-600">
                          {discountPct > 0 ? `-${discountPct}%` : '기준 단가'}
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs">
                          {isActive ? (
                            <span className="font-semibold text-[#E95B1C]">현재 적용</span>
                          ) : (
                            <span className="text-slate-400">선택</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Quantity Stepper + Live Total Calculation */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <label htmlFor="pdp-quantity" className="block text-xs font-medium text-slate-700">
                  구매 수량 선택 (최소 {product.moq.toLocaleString('ko-KR')}개)
                </label>
                {qtyWarning && (
                  <p className="text-xs text-red-600 mt-1" role="alert">
                    {qtyWarning}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleStep(-product.moq)}
                  disabled={quantity <= product.moq}
                  aria-label="수량 감소"
                  className="w-10 h-10 flex items-center justify-center bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-100 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  id="pdp-quantity"
                  type="number"
                  min={product.moq}
                  value={quantity}
                  onChange={(e) => handleQtyChange(Number(e.target.value))}
                  className="w-28 h-10 px-3 text-center font-mono font-semibold text-sm tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                />
                <button
                  type="button"
                  onClick={() => handleStep(product.moq)}
                  aria-label="수량 증가"
                  className="w-10 h-10 flex items-center justify-center bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-1.5 text-sm tabular-nums">
              <div className="flex items-center justify-between text-slate-600">
                <span>
                  공급가액 ({formatKrw(appliedUnitPrice)} × {effectiveQty.toLocaleString('ko-KR')}개)
                </span>
                <span className="font-mono text-slate-900">{formatKrw(totals.supplyAmount)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>부가가치세 (10%)</span>
                <span className="font-mono text-slate-900">{formatKrw(totals.vatAmount)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>배송비 (공급가액 10만원 이상 무료)</span>
                <span className="font-mono text-slate-900">
                  {totals.shippingFee === 0 ? '무료' : formatKrw(totals.shippingFee)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2.5 border-t border-slate-200">
                <span className="font-semibold text-slate-900">총 합계금액 (VAT 포함)</span>
                <span className="text-xl font-bold font-mono text-[#E95B1C]">
                  {formatKrw(totals.totalAmount)}
                </span>
              </div>
            </div>
          </div>

          {/* Primary Purchase & Add to Cart Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              disabled={addingCart}
              onClick={() => void handleAddToCart()}
              className="inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShoppingCart className="w-4 h-4 text-[#E95B1C]" />
              <span>{addingCart ? '담는 중...' : '장바구니 담기'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenCheckout}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>바로 구매하기</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('drawing');
                document.getElementById('pdp-tabs-anchor')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Ruler className="w-4 h-4" />
              <span>도면</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4 Structured Product Detail Tabs: 제품 정보 / 카달로그 / 도면 / 관련 상품 */}
      <section id="pdp-tabs-anchor" className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div
          role="tablist"
          aria-label="제품 상세 정보 탭"
          className="flex items-center border-b border-slate-200 bg-slate-50 overflow-x-auto"
        >
          {(
            [
              { id: 'info', label: '제품 정보' },
              { id: 'catalog', label: `카달로그 (${product.catalogDocs.length})` },
              { id: 'drawing', label: '도면' },
              { id: 'related', label: `관련 상품 (${relatedProducts.length})` },
            ] as { id: DetailTab; label: string }[]
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`px-6 py-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-white text-slate-900 border-[#E95B1C]'
                    : 'text-slate-600 border-transparent hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="p-6">
          {/* TAB 1: 제품 정보 (TE.com Official Technical Specifications) */}
          {activeTab === 'info' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    TE Connectivity 공식 기술 사양 ({product.partNumber})
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    본 사양표는 www.te.com 공식 제품 기술 데이터 기준으로 정리되었습니다.
                  </p>
                </div>
                {isSafeTeUrl(product.teProductUrl) && (
                  <a
                    href={product.teProductUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E95B1C] hover:underline whitespace-nowrap"
                  >
                    <span>www.te.com 공식 페이지에서 확인</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <div className="space-y-6">
                {product.specGroups.map((group) => (
                  <div key={group.groupTitle} className="space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900">{group.groupTitle}</h3>
                    <div className="border border-slate-200 rounded-md overflow-hidden">
                      <table className="w-full text-sm text-left">
                        <tbody className="divide-y divide-slate-200">
                          {group.items.map((item) => (
                            <tr key={item.label} className="hover:bg-slate-50/70">
                              <th className="w-1/3 sm:w-2/5 px-4 py-3 bg-slate-50 font-medium text-slate-600 border-r border-slate-200">
                                {item.label}
                              </th>
                              <td className="px-4 py-3 text-slate-900">{item.value}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: 카달로그 (TE.com Catalog & Specification Documents) */}
          {activeTab === 'catalog' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    공식 카달로그 및 제품 사양서 (TE.com Documents)
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    TE Connectivity에서 배포하는 제품 사양서(Product Spec), 적용 지침서(Application Spec), 종합 카달로그 및 친환경 인증서입니다.
                  </p>
                </div>
                {isSafeTeUrl(product.teProductUrl) && (
                  <a
                    href={`${product.teProductUrl}#pdp-docs-features`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>TE.com 전체 문서함 열기</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Document List */}
                <div className="lg:col-span-7 divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden">
                  {product.catalogDocs.map((doc) => {
                    const isSelected = selectedDoc?.id === doc.id;
                    return (
                      <div
                        key={doc.id}
                        className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                          isSelected ? 'bg-slate-50' : 'bg-white hover:bg-slate-50/70'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedDoc(doc)}
                          className="text-left flex-1 min-w-0 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-[#E95B1C]">
                              {doc.docNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{doc.docType}</span>
                            <span aria-hidden="true">·</span>
                            <span>{doc.revision}</span>
                          </div>
                          <div className="text-sm font-semibold text-slate-900 mt-1">
                            {doc.title}
                          </div>
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                            {doc.summary}
                          </p>
                        </button>
                        {isSafeTeUrl(doc.teUrl) && (
                          <a
                            href={doc.teUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>TE.com PDF</span>
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Selected Datasheet Summary Viewer */}
                <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-md p-5 space-y-4">
                  <div className="pb-3 border-b border-slate-200">
                    <div className="text-xs text-slate-500">선택된 기술 문서 요약</div>
                    <div className="font-mono text-sm font-semibold text-slate-900 mt-1">
                      {selectedDoc?.docNumber} · {selectedDoc?.docType}
                    </div>
                  </div>
                  {selectedDoc ? (
                    <div className="space-y-4 text-sm">
                      <div className="font-semibold text-slate-900">{selectedDoc.title}</div>
                      <p className="text-slate-600 text-xs leading-relaxed">
                        {selectedDoc.summary}
                      </p>
                      <dl className="space-y-2 text-xs pt-2 border-t border-slate-200">
                        <div className="flex justify-between">
                          <dt className="text-slate-500">적용 품번</dt>
                          <dd className="font-mono font-medium text-slate-900">{product.partNumber}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500">시리즈</dt>
                          <dd className="text-slate-900">{product.series}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500">리비전 / 언어</dt>
                          <dd className="text-slate-900">
                            {selectedDoc.revision} · {selectedDoc.language}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-500">친환경 규격</dt>
                          <dd className="text-slate-900">{product.rohsStatus}</dd>
                        </div>
                      </dl>
                      {isSafeTeUrl(selectedDoc.teUrl) && (
                        <a
                          href={selectedDoc.teUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] rounded-md transition-colors"
                        >
                          <span>TE.com 공식 문서 원문 열기</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">좌측 목록에서 문서를 선택해 주세요.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: 도면 (TE.com Customer Drawing & CAD) */}
          {activeTab === 'drawing' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    고객 도면 및 기구 치수 ({product.drawing.drawingNumber})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    TE Connectivity 공식 고객 도면 치수(mm / in) 및 권장 기판(PCB) · 패널 가공 기준입니다.
                  </p>
                </div>
              </div>
              <EngineeringDrawing product={product} />
            </div>
          )}

          {/* TAB 4: 관련 상품 (Mating & Compatible Parts) */}
          {activeTab === 'related' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  호환 결합품 및 관련 액서서리
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {product.partNumber} ({product.series}) 제품과 함께 결합되거나 전용으로 사용되는 TE Connectivity 부품입니다.
                </p>
              </div>

              {relatedProducts.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  연결된 관련 상품이 없습니다.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {relatedProducts.map((rel) => {
                    const relBasePrice = getBaseUnitPrice(rel);
                    return (
                      <button
                        key={rel.partNumber}
                        type="button"
                        onClick={() => {
                          onSelectProduct(rel.partNumber);
                          setActiveTab('info');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="group text-left bg-white border border-slate-200 rounded-lg overflow-hidden hover:border-slate-400 hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col"
                      >
                        <div className="aspect-[4/3] bg-white border-b border-slate-100 overflow-hidden">
                          <ProductImage
                            src={rel.imageUrl}
                            alt={rel.name}
                            partNumber={rel.partNumber}
                            className="group-hover:scale-[1.02] transition-transform duration-200"
                          />
                        </div>
                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                          <div className="space-y-1">
                            <div className="text-xs text-slate-500 flex items-center gap-1.5">
                              <span className="font-semibold text-[#E95B1C]">{rel.category}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-slate-700">{rel.partNumber}</span>
                            </div>
                            <div className="text-sm font-semibold text-slate-900 line-clamp-2 leading-snug">
                              {rel.name}
                            </div>
                          </div>
                          <div className="pt-2 border-t border-slate-100 flex items-baseline justify-between tabular-nums">
                            <span className="text-xs text-slate-500">
                              MOQ {rel.moq.toLocaleString('ko-KR')}개
                            </span>
                            <span className="font-mono text-sm font-bold text-slate-900">
                              {formatKrw(relBasePrice)}~
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {checkoutOpen && (
        <CheckoutModal
          product={product}
          initialQuantity={effectiveQty}
          onClose={() => setCheckoutOpen(false)}
        />
      )}
    </div>
  );
}
