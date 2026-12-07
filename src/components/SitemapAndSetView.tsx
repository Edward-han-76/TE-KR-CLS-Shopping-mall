import {
  ArrowRight,
  BookOpen,
  Droplets,
  ExternalLink,
  FileText,
  Layers,
  PackageCheck,
  ShoppingBag,
  ShoppingCart,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMember } from '../context/MemberContext';
import { CPC_CATALOG_PDF_URL } from '../data/cpcProducts';
import { CPC_GENERAL_OVERVIEW, CPC_SERIES_GUIDES } from '../data/cpcSeriesGuide';
import { PRODUCT_CATEGORIES, type Product, type ProductCategory } from '../types';
import {
  assembleMatingSet,
  buildCatalogSitemap,
  getProductPositions,
  getProductShellSize,
  isProductWaterproof,
} from '../utils/catalogHelpers';
import { formatKrw, getAppliedUnitPrice } from '../utils/pricing';
import { CheckoutModal, type CheckoutBundleItem } from './CheckoutModal';
import { ProductImage } from './ProductImage';

export interface CatalogFilterPreset {
  family?: string;
  series?: string;
  waterproof?: 'ALL' | 'YES' | 'NO';
  positions?: number | 'ALL';
  shellSize?: string;
}

interface SitemapAndSetViewProps {
  products: Product[];
  cpcOnly?: boolean;
  onSelectProduct: (partNumber: string) => void;
  onBrowseFiltered: (category: 'ALL' | ProductCategory, filter: CatalogFilterPreset) => void;
}

export function SitemapAndSetView({
  products,
  cpcOnly = false,
  onSelectProduct,
  onBrowseFiltered,
}: SitemapAndSetViewProps) {
  const { addManyToCart } = useMember();
  const configuratorRef = useRef<HTMLElement | null>(null);
  const [addingSetToCart, setAddingSetToCart] = useState(false);

  // Build available series that have primary connector housings (Plug/Cap/PCB)
  const housingProducts = useMemo(
    () => products.filter((p) => p.category !== '액서서리' && getProductPositions(p) > 0),
    [products]
  );

  const availableSeries = useMemo(() => {
    const set = new Set<string>();
    housingProducts.forEach((p) => set.add(p.series));
    return Array.from(set).sort((a, b) => {
      const aCpc = a.startsWith('CPC');
      const bCpc = b.startsWith('CPC');
      if (aCpc && !bCpc) return -1;
      if (!aCpc && bCpc) return 1;
      return a.localeCompare(b, 'ko');
    });
  }, [housingProducts]);

  const [selectedSeries, setSelectedSeries] = useState<string>(
    () => (availableSeries.includes('CPC Series 1') ? 'CPC Series 1' : availableSeries[0] ?? '')
  );

  useEffect(() => {
    if (availableSeries.length > 0 && !availableSeries.includes(selectedSeries)) {
      setSelectedSeries(
        availableSeries.includes('CPC Series 1') ? 'CPC Series 1' : availableSeries[0]
      );
    }
  }, [availableSeries, selectedSeries]);

  // Available waterproof options for the currently selected series
  const waterproofStates = useMemo(() => {
    const inSeries = housingProducts.filter((p) => p.series === selectedSeries);
    return {
      hasUnsealed: inSeries.some((p) => !isProductWaterproof(p)),
      hasWaterproof: inSeries.some((p) => isProductWaterproof(p)),
    };
  }, [housingProducts, selectedSeries]);

  const [selectedWaterproof, setSelectedWaterproof] = useState<boolean>(false);

  // Sync waterproof toggle if selected series only supports one mode
  useEffect(() => {
    if (selectedWaterproof && !waterproofStates.hasWaterproof && waterproofStates.hasUnsealed) {
      setSelectedWaterproof(false);
    } else if (!selectedWaterproof && !waterproofStates.hasUnsealed && waterproofStates.hasWaterproof) {
      setSelectedWaterproof(true);
    }
  }, [selectedWaterproof, waterproofStates]);

  // Available pin counts for selected series + waterproof
  const availablePins = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of housingProducts) {
      if (p.series === selectedSeries && isProductWaterproof(p) === selectedWaterproof) {
        const pos = getProductPositions(p);
        if (pos > 0 && !map.has(pos)) {
          map.set(pos, getProductShellSize(p));
        }
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([positions, shellSize]) => ({ positions, shellSize }));
  }, [housingProducts, selectedSeries, selectedWaterproof]);

  const [selectedPositions, setSelectedPositions] = useState<number>(4);

  useEffect(() => {
    if (availablePins.length > 0 && !availablePins.some((p) => p.positions === selectedPositions)) {
      setSelectedPositions(availablePins[0].positions);
    }
  }, [availablePins, selectedPositions]);

  const [setCount, setSetCount] = useState<number>(10);

  // Assemble compatible mating set automatically
  const setCandidates = useMemo(
    () =>
      assembleMatingSet(products, {
        series: selectedSeries,
        positions: selectedPositions,
        waterproof: selectedWaterproof,
      }),
    [products, selectedSeries, selectedPositions, selectedWaterproof]
  );

  const [includedMap, setIncludedMap] = useState<Record<string, boolean>>({});
  const [customQtys, setCustomQtys] = useState<Record<string, number>>({});
  const [bundleCheckoutOpen, setBundleCheckoutOpen] = useState(false);

  // Reset included selections & quantities whenever set configuration or set count changes
  useEffect(() => {
    const nextInc: Record<string, boolean> = {};
    const nextQty: Record<string, number> = {};
    for (const item of setCandidates) {
      nextInc[item.product.partNumber] = item.defaultSelected;
      const needed = Math.max(1, setCount) * item.perSetMultiplier;
      nextQty[item.product.partNumber] = Math.max(item.product.moq, needed);
    }
    setIncludedMap(nextInc);
    setCustomQtys(nextQty);
  }, [setCandidates, setCount]);

  // Compute live bundle summary
  const selectedBundleItems: CheckoutBundleItem[] = useMemo(() => {
    return setCandidates
      .filter((item) => includedMap[item.product.partNumber])
      .map((item) => ({
        product: item.product,
        quantity: Math.max(
          item.product.moq,
          customQtys[item.product.partNumber] ?? Math.max(item.product.moq, setCount * item.perSetMultiplier)
        ),
        roleLabel: item.roleLabel,
      }));
  }, [setCandidates, includedMap, customQtys, setCount]);

  const bundleSupply = selectedBundleItems.reduce((sum, item) => {
    const unit = getAppliedUnitPrice(item.product, item.quantity);
    return sum + unit * item.quantity;
  }, 0);
  const bundleVat = Math.round(bundleSupply * 0.1);
  const bundleShipping = bundleSupply >= 100000 ? 0 : selectedBundleItems.length > 0 ? 3000 : 0;
  const bundleTotal = bundleSupply + bundleVat + bundleShipping;

  const activeShellSize =
    availablePins.find((p) => p.positions === selectedPositions)?.shellSize || '';
  const bundleLabel = `${selectedSeries} ${selectedPositions}핀 ${
    selectedWaterproof ? '방수(IP67)' : '비방수'
  }${activeShellSize ? ` · ${activeShellSize}` : ''} (${setCount}셋트)`;

  const activeSeriesGuide = CPC_SERIES_GUIDES[selectedSeries] ?? null;
  const seriesScopedProducts = useMemo(
    () => (selectedSeries ? products.filter((p) => p.series === selectedSeries) : products),
    [products, selectedSeries]
  );
  const sitemapFamilies = useMemo(
    () => buildCatalogSitemap(seriesScopedProducts),
    [seriesScopedProducts]
  );

  function handleLoadIntoConfigurator(series: string, positions: number, waterproof: boolean) {
    setSelectedSeries(series);
    setSelectedWaterproof(waterproof);
    setSelectedPositions(positions);
    configuratorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8 space-y-8">
      {/* ==================== SECTION 1: OPTION SELECTOR & CPC SERIES GUIDE ==================== */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E95B1C]">
              <PackageCheck className="w-4 h-4" />
              <span>
                {cpcOnly
                  ? 'TE Connectivity CPC 원형 커넥터 전용 옵션별 셋트 구성기'
                  : 'TE Connectivity CPC · 산업용 커넥터 옵션별 셋트 구성기'}
              </span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900">
              {cpcOnly
                ? 'CPC 전용 · 시리즈 · 방수유무 · 핀수로 셋트 한꺼번에 검색 및 구매'
                : '시리즈 · 방수유무 · 핀수로 호환 셋트 한꺼번에 검색 및 구매'}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {cpcOnly
                ? 'CPC 이외 타 커넥터 제품군을 제외하고 Standard CPC · Sealed CPC(방수형) · Metal/Mini/MIL-C-5015 CPC 품목만 선택해 Plug · Cap · 클램프 · 단자 셋트를 구성할 수 있습니다.'
                : '원하는 시리즈명, 방수 유무, 핀수를 선택하면 호환되는 Plug · Cap(리셉터클) · PCB 헤더 · 쉘 케이블 클램프 · 콘택트 단자가 자동으로 매칭되어 한 번에 구매 요청하실 수 있습니다.'}
            </p>
          </div>

          <a
            href={CPC_CATALOG_PDF_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-4 h-4 text-[#E95B1C]" />
            <span>TE CPC 공식 카달로그 PDF 열기</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
          </a>
        </div>

        {/* Option Selector Bar */}
        <div className="p-6 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5">
          {/* 1. Series */}
          <div className="lg:col-span-4 space-y-1.5">
            <label htmlFor="set-series-select" className="block text-xs font-semibold text-slate-700">
              1. 시리즈명 선택
            </label>
            <select
              id="set-series-select"
              value={selectedSeries}
              onChange={(e) => setSelectedSeries(e.target.value)}
              className="w-full px-3 py-2.5 text-sm font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
            >
              {availableSeries.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Waterproof */}
          <div className="lg:col-span-3 space-y-1.5">
            <div className="text-xs font-semibold text-slate-700">2. 방수 유무</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!waterproofStates.hasUnsealed}
                onClick={() => setSelectedWaterproof(false)}
                className={`px-3 py-2.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  !selectedWaterproof
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                비방수 (일반)
              </button>
              <button
                type="button"
                disabled={!waterproofStates.hasWaterproof}
                onClick={() => setSelectedWaterproof(true)}
                className={`inline-flex items-center justify-center gap-1 px-3 py-2.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  selectedWaterproof
                    ? 'bg-[#E95B1C] text-white border-[#E95B1C]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                <Droplets className="w-3.5 h-3.5" />
                <span>방수 (IP67)</span>
              </button>
            </div>
          </div>

          {/* 3. Pin Count */}
          <div className="lg:col-span-3 space-y-1.5">
            <div className="text-xs font-semibold text-slate-700">3. 핀수 (극수)</div>
            <div className="flex flex-wrap gap-1.5">
              {availablePins.map((opt) => {
                const isSelected = selectedPositions === opt.positions;
                return (
                  <button
                    key={opt.positions}
                    type="button"
                    onClick={() => setSelectedPositions(opt.positions)}
                    className={`px-3 py-2 text-xs font-mono font-semibold rounded-md border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#E95B1C] text-white border-[#E95B1C]'
                        : 'bg-white text-slate-800 border-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {opt.positions}핀
                    {opt.shellSize ? ` (${opt.shellSize.replace('Shell ', 'S')})` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Set Count */}
          <div className="lg:col-span-2 space-y-1.5">
            <label htmlFor="set-count-input" className="block text-xs font-semibold text-slate-700">
              4. 구매 셋트 수량
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="set-count-input"
                type="number"
                min={1}
                max={10000}
                value={setCount}
                onChange={(e) => setSetCount(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                className="w-full px-3 py-2 text-sm font-mono font-semibold text-right tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
              <span className="text-xs font-medium text-slate-600 shrink-0">셋트</span>
            </div>
            <div className="flex items-center gap-1">
              {[5, 10, 20, 50].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSetCount(preset)}
                  className={`flex-1 py-1 text-[11px] font-mono rounded border cursor-pointer transition-colors ${
                    setCount === preset
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* CPC Catalog General Overview & Selected Series Guide */}
        {(cpcOnly || activeSeriesGuide) && (
          <div className="px-6 py-5 bg-white grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: General CPC Product Overview from TE Catalog */}
            <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-md p-4 flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <BookOpen className="w-3.5 h-3.5 text-[#E95B1C]" />
                    <span>{CPC_GENERAL_OVERVIEW.title}</span>
                  </div>
                  <a
                    href={`${CPC_CATALOG_PDF_URL}#page=${CPC_GENERAL_OVERVIEW.catalogPage}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-medium text-slate-500 hover:text-[#E95B1C] transition-colors whitespace-nowrap"
                  >
                    카달로그 p.{CPC_GENERAL_OVERVIEW.catalogPage}
                  </a>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {CPC_GENERAL_OVERVIEW.description}
                </p>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2 pt-2.5 border-t border-slate-200/80 text-[11px]">
                {CPC_GENERAL_OVERVIEW.specs.map((spec) => (
                  <div key={spec.label} className="space-y-0.5">
                    <dt className="text-slate-500 font-medium">{spec.label}</dt>
                    <dd className="text-slate-800 font-semibold leading-snug">{spec.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Right: Dynamically Updated Selected CPC Series Description */}
            {activeSeriesGuide && (
              <div className="lg:col-span-7 bg-orange-50/40 border border-orange-200/80 rounded-md p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
                      <span className="text-sm font-bold text-slate-900">
                        {activeSeriesGuide.series}
                      </span>
                      <span className="text-xs font-semibold text-[#E95B1C]">
                        {activeSeriesGuide.subtitle}
                      </span>
                    </div>
                    <a
                      href={`${CPC_CATALOG_PDF_URL}#page=${activeSeriesGuide.catalogPage}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E95B1C] hover:underline whitespace-nowrap"
                    >
                      <span>카달로그 p.{activeSeriesGuide.catalogPage} 보기</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {activeSeriesGuide.summary}
                  </p>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 pt-2.5 border-t border-orange-200/70 text-[11px]">
                  <div className="space-y-0.5">
                    <dt className="text-slate-500 font-medium">적용 콘택트 단자</dt>
                    <dd className="text-slate-900 font-semibold leading-snug">
                      {activeSeriesGuide.contactType}
                    </dd>
                  </div>
                  <div className="space-y-0.5">
                    <dt className="text-slate-500 font-medium">정격 전류 / 전압</dt>
                    <dd className="text-slate-900 font-semibold font-mono leading-snug">
                      {activeSeriesGuide.electricalRating}
                    </dd>
                  </div>
                  <div className="space-y-0.5">
                    <dt className="text-slate-500 font-medium">지원 핀수 / 쉘 사이즈</dt>
                    <dd className="text-slate-900 font-semibold leading-snug">
                      {activeSeriesGuide.positionsAndShells}
                    </dd>
                  </div>
                  <div className="space-y-0.5">
                    <dt className="text-slate-500 font-medium">방수 및 주요 특징</dt>
                    <dd className="text-slate-900 font-semibold leading-snug">
                      {activeSeriesGuide.sealingAndFeature}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </div>
        )}
      </section>

      {/* ==================== SECTION 2: EXCEL-DRIVEN INTERACTIVE SITEMAP ==================== */}
      <section className="space-y-5">
        <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Layers className="w-4 h-4 text-[#E95B1C]" />
              <span>
                {selectedSeries
                  ? `선택 시리즈 전용 사이트맵 · ${selectedSeries}`
                  : cpcOnly
                    ? 'CPC 전용 분류 사이트맵 (Standard · Sealed · Metal/Mini/5015)'
                    : '엑셀 분류 연동 제품 사이트맵 (TE Product Sitemap)'}
              </span>
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              {cpcOnly
                ? 'CPC 제품군 · 시리즈 · 방수유무 · 핀수 · 분류별 사이트맵'
                : '제품군 · 시리즈 · 방수유무 · 핀수 · 분류별 전체 사이트맵'}
              {selectedSeries && (
                <span className="ml-2 text-base font-semibold text-[#E95B1C]">
                  ({selectedSeries})
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {selectedSeries
                ? `상단에서 선택한 ${selectedSeries} 품번(${seriesScopedProducts.length}종)의 방수유무·핀수·분류별 세부 사양만 표시됩니다. 핀수별 일반 셋트·방수 셋트 버튼을 누르면 맨 아래 자동 매칭 셋트 구성에 즉시 반영됩니다.`
                : `등록·분류된 품번(${seriesScopedProducts.length}종)을 기준으로 자동 생성됩니다. 원하는 제품군, 시리즈, 핀수 또는 분류(PCB/Plug/Cap/액서서리)를 클릭해 즉시 제품을 찾거나 셋트로 구성하세요.`}
            </p>
          </div>
          <div className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
            <span className="font-semibold text-slate-900">{selectedSeries || '전체'}</span> ·{' '}
            <span className="font-semibold text-slate-900">{sitemapFamilies.length}</span>개 제품군 ·{' '}
            <span className="font-semibold text-slate-900">{seriesScopedProducts.length}</span>개 품번
          </div>
        </div>

        <div
          className={`grid grid-cols-1 gap-6 ${
            sitemapFamilies.length > 1 ? 'lg:grid-cols-2' : ''
          }`}
        >
          {sitemapFamilies.map((fam) => (
            <div
              key={fam.family}
              className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col"
            >
              {/* Family Header */}
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      onBrowseFiltered('ALL', {
                        family: fam.family,
                        series: selectedSeries || undefined,
                      })
                    }
                    className="text-base font-bold text-slate-900 hover:text-[#E95B1C] transition-colors text-left cursor-pointer"
                  >
                    {fam.family}
                  </button>
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    전체 {fam.count}종 ·{' '}
                    {fam.waterproofCount > 0 && `방수(IP67) ${fam.waterproofCount}종`}
                    {fam.waterproofCount > 0 && fam.unsealedCount > 0 && ' · '}
                    {fam.unsealedCount > 0 && `비방수 ${fam.unsealedCount}종`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onBrowseFiltered('ALL', {
                      family: fam.family,
                      series: selectedSeries || undefined,
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:border-[#E95B1C] hover:text-[#E95B1C] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>전체 보기</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Series Tree List */}
              <div className="divide-y divide-slate-200 flex-1">
                {fam.seriesList.map((ser) => (
                  <div key={ser.series} className="p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onBrowseFiltered('ALL', { series: ser.series })}
                          className="text-sm font-bold text-slate-900 hover:text-[#E95B1C] cursor-pointer"
                        >
                          {ser.series}
                        </button>
                        <span className="text-xs font-mono text-slate-500">({ser.count}종)</span>
                        {ser.shellSizes.length > 0 && (
                          <span className="text-[11px] text-slate-500">
                            · {ser.shellSizes.join(', ')}
                          </span>
                        )}
                      </div>

                      {/* Waterproof quick filters */}
                      <div className="flex items-center gap-2 text-[11px]">
                        {ser.unsealedCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onBrowseFiltered('ALL', { series: ser.series, waterproof: 'NO' })
                            }
                            className="text-slate-600 hover:text-[#E95B1C] underline underline-offset-2 cursor-pointer"
                          >
                            비방수 ({ser.unsealedCount})
                          </button>
                        )}
                        {ser.waterproofCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onBrowseFiltered('ALL', { series: ser.series, waterproof: 'YES' })
                            }
                            className="text-[#E95B1C] font-semibold hover:underline underline-offset-2 cursor-pointer"
                          >
                            방수 IP67 ({ser.waterproofCount})
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 4-Category Quick Row */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {PRODUCT_CATEGORIES.filter((cat) => ser.categories[cat] > 0).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => onBrowseFiltered(cat, { series: ser.series })}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                        >
                          {cat} <span className="font-mono text-slate-500">{ser.categories[cat]}</span>
                        </button>
                      ))}
                    </div>

                    {/* Pin Count Matrix with Direct Set Trigger */}
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-medium text-slate-500">
                        핀수별 바로가기 / 셋트 구성
                      </div>
                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 gap-2 ${
                          sitemapFamilies.length === 1 ? 'lg:grid-cols-3' : ''
                        }`}
                      >
                        {ser.pins.map((pin) => (
                          <div
                            key={pin.positions}
                            className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-xs"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                onBrowseFiltered(pin.positions === 0 ? '액서서리' : 'ALL', {
                                  series: ser.series,
                                  positions: pin.positions > 0 ? pin.positions : 'ALL',
                                })
                              }
                              className="text-left hover:text-[#E95B1C] transition-colors cursor-pointer min-w-0"
                            >
                              <div className="font-semibold text-slate-900 truncate">
                                {pin.label}{' '}
                                <span className="font-mono font-normal text-slate-500">
                                  ({pin.count}종)
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {pin.categories.join(' · ')}
                              </div>
                            </button>

                            {pin.positions > 0 && (
                              <div className="flex items-center gap-1 shrink-0">
                                {pin.unsealedCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleLoadIntoConfigurator(ser.series, pin.positions, false)
                                    }
                                    className="px-2 py-1 text-[11px] font-medium text-slate-800 bg-white border border-slate-300 hover:border-[#E95B1C] hover:text-[#E95B1C] rounded cursor-pointer whitespace-nowrap"
                                  >
                                    일반 셋트
                                  </button>
                                )}
                                {pin.waterproofCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleLoadIntoConfigurator(ser.series, pin.positions, true)
                                    }
                                    className="px-2 py-1 text-[11px] font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] rounded cursor-pointer whitespace-nowrap"
                                  >
                                    방수 셋트
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ==================== SECTION 3: AUTO-MATCHED MATING SET (BOTTOM) ==================== */}
      <section
        ref={configuratorRef}
        className="scroll-mt-20 bg-white border border-slate-200 rounded-lg overflow-hidden"
      >
        {/* Matched Mating Set Component Table */}
        <div className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                자동 매칭 셋트 구성: <span className="text-[#E95B1C]">{bundleLabel}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                필요한 구성품만 체크하거나 품목별 수량을 자유롭게 수정할 수 있습니다. (단자 수량은 셋트수 × 핀수 기준으로 자동 산출되며 최소 구매 수량 이상으로 자동 보정됩니다)
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onBrowseFiltered('ALL', {
                  series: selectedSeries,
                  waterproof: selectedWaterproof ? 'YES' : 'NO',
                  positions: selectedPositions,
                })
              }
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#E95B1C] transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              <span>이 옵션의 단품 목록 보기</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {setCandidates.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-md">
              선택하신 조건에 해당하는 커넥터 셋트 구성이 없습니다. 다른 시리즈나 핀수를 선택해 주세요.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-3 py-3 font-medium w-10 text-center">포함</th>
                    <th className="px-3 py-3 font-medium">구성 역할 / 품번 (P/N)</th>
                    <th className="px-3 py-3 font-medium">제품명</th>
                    <th className="px-3 py-3 font-medium text-right">수량 (MOQ 준수)</th>
                    <th className="px-3 py-3 font-medium text-right">적용 단가</th>
                    <th className="px-3 py-3 font-medium text-right">공급가액</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums">
                  {setCandidates.map((item) => {
                    const checked = Boolean(includedMap[item.product.partNumber]);
                    const rawQty =
                      customQtys[item.product.partNumber] ??
                      Math.max(item.product.moq, setCount * item.perSetMultiplier);
                    const effQty = Math.max(item.product.moq, rawQty);
                    const unitPrice = getAppliedUnitPrice(item.product, effQty);
                    const lineSupply = unitPrice * effQty;
                    const recommendedQty = setCount * item.perSetMultiplier;

                    return (
                      <tr
                        key={item.product.partNumber}
                        className={checked ? 'bg-white' : 'bg-slate-50/70 opacity-60'}
                      >
                        <td className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setIncludedMap((prev) => ({
                                ...prev,
                                [item.product.partNumber]: e.target.checked,
                              }))
                            }
                            aria-label={`${item.product.partNumber} 셋트 포함`}
                            className="w-4 h-4 rounded border-slate-300 accent-[#E95B1C] cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => onSelectProduct(item.product.partNumber)}
                              className="w-12 h-12 rounded border border-slate-200 bg-white overflow-hidden shrink-0 cursor-pointer"
                              title="제품 상세 보기"
                            >
                              <ProductImage
                                src={item.product.imageUrl}
                                alt={item.product.name}
                                partNumber={item.product.partNumber}
                                className="p-1"
                              />
                            </button>
                            <div>
                              <div className="text-[11px] font-semibold text-[#E95B1C]">
                                {item.roleLabel}
                              </div>
                              <button
                                type="button"
                                onClick={() => onSelectProduct(item.product.partNumber)}
                                className="font-mono text-xs font-bold text-slate-900 hover:text-[#E95B1C] cursor-pointer"
                              >
                                {item.product.partNumber}
                              </button>
                              <div className="text-[11px] text-slate-500">
                                {item.product.category} · MOQ {item.product.moq}EA
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => onSelectProduct(item.product.partNumber)}
                            className="text-xs font-medium text-slate-900 hover:text-[#E95B1C] text-left cursor-pointer line-clamp-2 max-w-xs"
                          >
                            {item.product.name}
                          </button>
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={item.product.moq}
                              disabled={!checked}
                              value={rawQty}
                              onChange={(e) =>
                                setCustomQtys((prev) => ({
                                  ...prev,
                                  [item.product.partNumber]: Math.max(
                                    item.product.moq,
                                    Math.floor(Number(e.target.value) || item.product.moq)
                                  ),
                                }))
                              }
                              aria-label={`${item.product.partNumber} 구매 수량`}
                              className="w-20 px-2 py-1 text-right font-mono text-xs bg-white border border-slate-300 rounded disabled:bg-slate-100 focus:outline-none focus:border-[#E95B1C]"
                            />
                            <span className="text-xs text-slate-500">개</span>
                          </div>
                          {recommendedQty < item.product.moq && (
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              MOQ {item.product.moq}개 적용
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-right text-slate-700 whitespace-nowrap">
                          {formatKrw(unitPrice)}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-right font-semibold text-slate-900 whitespace-nowrap">
                          {checked ? formatKrw(lineSupply) : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Contiguous Set Checkout Action Strip */}
          <div className="p-5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 tabular-nums">
              <div className="text-xs text-slate-600">
                선택 품목 <span className="font-semibold text-slate-900">{selectedBundleItems.length}종</span> · 공급가액{' '}
                <span className="font-mono font-semibold text-slate-900">{formatKrw(bundleSupply)}</span> + 부가세{' '}
                <span className="font-mono">{formatKrw(bundleVat)}</span> + 배송비{' '}
                <span className="font-mono">
                  {bundleShipping === 0 ? '무료' : formatKrw(bundleShipping)}
                </span>
              </div>
              <div className="text-lg font-bold text-slate-900">
                셋트 예상 합계 (VAT 포함):{' '}
                <span className="font-mono text-[#E95B1C]">{formatKrw(bundleTotal)}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                disabled={selectedBundleItems.length === 0 || addingSetToCart}
                onClick={async () => {
                  setAddingSetToCart(true);
                  try {
                    await addManyToCart(
                      selectedBundleItems.map((it) => ({
                        product: it.product,
                        quantity: it.quantity,
                        roleLabel: it.roleLabel,
                      }))
                    );
                  } finally {
                    setAddingSetToCart(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-slate-900 bg-white border border-slate-300 hover:border-slate-500 disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <ShoppingCart className="w-4 h-4 text-[#E95B1C]" />
                <span>
                  {addingSetToCart
                    ? '장바구니 저장 중...'
                    : `선택 셋트 (${selectedBundleItems.length}종) 장바구니 담기`}
                </span>
              </button>
              <button
                type="button"
                disabled={selectedBundleItems.length === 0}
                onClick={() => setBundleCheckoutOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>선택 셋트 ({selectedBundleItems.length}종) 바로 구매하기</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {bundleCheckoutOpen && selectedBundleItems.length > 0 && (
        <CheckoutModal
          bundleItems={selectedBundleItems}
          bundleLabel={bundleLabel}
          onClose={() => setBundleCheckoutOpen(false)}
        />
      )}
    </div>
  );
}
