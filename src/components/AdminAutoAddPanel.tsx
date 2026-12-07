import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile, { type SheetData } from 'write-excel-file/browser';
import {
  PRODUCT_CATEGORIES,
  type AutoAddProductInput,
  type AutoAddResultItem,
  type PriceTier,
  type Product,
  type ProductCategory,
} from '../types';
import { formatKrw } from '../utils/pricing';
import { ProductImage } from './ProductImage';

interface AdminAutoAddPanelProps {
  products: Product[];
  adminToken: string;
  onUnauthorized: () => void;
  onProductsUpdated: (products: Product[]) => void;
  onViewProduct: (partNumber: string) => void;
}

interface TierDraft {
  qty: string;
  price: string;
}

interface AutoAddRowDraft {
  id: string;
  partNumber: string;
  salesQty: string;
  category: ProductCategory | 'AUTO';
  tiers: [TierDraft, TierDraft, TierDraft, TierDraft];
}

function createEmptyRow(seedId?: string): AutoAddRowDraft {
  return {
    id: seedId ?? `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    partNumber: '',
    salesQty: '1000',
    category: 'AUTO',
    tiers: [
      { qty: '10', price: '' },
      { qty: '50', price: '' },
      { qty: '100', price: '' },
      { qty: '500', price: '' },
    ],
  };
}

function parseCsvMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;
  const text = csvText.replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }
  return rows.filter((r) => r.some((cell) => cell.length > 0));
}

function getFieldValue(row: Record<string, unknown>, aliases: string[]): string {
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const normalizedAlias = alias.replace(/\s+/g, '').toLowerCase();
    const matchedKey = keys.find(
      (k) => k.replace(/\s+/g, '').toLowerCase() === normalizedAlias
    );
    if (matchedKey !== undefined && row[matchedKey] !== undefined && row[matchedKey] !== null) {
      return String(row[matchedKey]).trim();
    }
  }
  return '';
}

function toNumericString(raw: string): string {
  return raw.replace(/[^\d]/g, '');
}

export function AdminAutoAddPanel({
  products,
  adminToken,
  onUnauthorized,
  onProductsUpdated,
  onViewProduct,
}: AdminAutoAddPanelProps) {
  const [rows, setRows] = useState<AutoAddRowDraft[]>([createEmptyRow('row-initial')]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fileNotice, setFileNotice] = useState<string | null>(null);
  const [results, setResults] = useState<AutoAddResultItem[]>([]);
  const [resultSummary, setResultSummary] = useState<string | null>(null);

  function updateRow(id: string, patch: Partial<AutoAddRowDraft>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function updateTier(id: string, tierIdx: 0 | 1 | 2 | 3, field: 'qty' | 'price', value: string) {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const nextTiers: [TierDraft, TierDraft, TierDraft, TierDraft] = [
          { ...r.tiers[0] },
          { ...r.tiers[1] },
          { ...r.tiers[2] },
          { ...r.tiers[3] },
        ];
        nextTiers[tierIdx] = { ...nextTiers[tierIdx], [field]: value };
        return { ...r, tiers: nextTiers };
      })
    );
  }

  function handleAddRow() {
    setRows((prev) => [...prev, createEmptyRow()]);
  }

  function handleRemoveRow(id: string) {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : [createEmptyRow()]));
  }

  function handleFillSample() {
    setErrorMsg(null);
    setFileNotice('TE Connectivity 실제 품번 2건(350777-1, 776228-1) 예시 데이터를 양식에 채웠습니다.');
    setRows([
      {
        id: `sample-1-${Date.now()}`,
        partNumber: '350777-1',
        salesQty: '3500',
        category: 'AUTO',
        tiers: [
          { qty: '20', price: '420' },
          { qty: '100', price: '360' },
          { qty: '500', price: '310' },
          { qty: '1000', price: '265' },
        ],
      },
      {
        id: `sample-2-${Date.now()}`,
        partNumber: '776228-1',
        salesQty: '800',
        category: 'AUTO',
        tiers: [
          { qty: '5', price: '11800' },
          { qty: '20', price: '10600' },
          { qty: '50', price: '9500' },
          { qty: '200', price: '8400' },
        ],
      },
    ]);
  }

  async function handleDownloadAutoAddTemplate() {
    const headers = [
      '품번',
      '판매 수량',
      '1단계 수량',
      '1단계 단가',
      '2단계 수량',
      '2단계 단가',
      '3단계 수량',
      '3단계 단가',
      '4단계 수량',
      '4단계 단가',
      '분류(선택)',
    ];

    const sheetData: SheetData = [
      headers.map((h) => ({ value: h, fontWeight: 'bold' as const })),
      [
        { value: '350777-1' },
        { value: 3500 },
        { value: 20 },
        { value: 420 },
        { value: 100 },
        { value: 360 },
        { value: 500 },
        { value: 310 },
        { value: 1000 },
        { value: 265 },
        { value: '자동' },
      ],
      [
        { value: '776228-1' },
        { value: 800 },
        { value: 5 },
        { value: 11800 },
        { value: 20 },
        { value: 10600 },
        { value: 50 },
        { value: 9500 },
        { value: 200 },
        { value: 8400 },
        { value: '자동' },
      ],
    ];

    await writeXlsxFile(sheetData, {
      sheet: '신규제품_자동추가',
      columns: [
        { width: 16 },
        { width: 14 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 14 },
      ],
    }).toFile('TE-PARTS_신규제품_자동추가_양식.xlsx');
  }

  async function handleImportDedicatedSheet(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setErrorMsg(null);
    setFileNotice(null);
    if (!file) return;

    try {
      let matrix: unknown[][] = [];
      if (file.name.toLowerCase().endsWith('.csv')) {
        const text = await file.text();
        matrix = parseCsvMatrix(text);
      } else {
        matrix = await readSheet(file);
      }

      if (matrix.length < 2) {
        setErrorMsg('양식 파일에 헤더와 1건 이상의 제품 행이 필요합니다.');
        e.target.value = '';
        return;
      }

      const headers = matrix[0].map((cell) => String(cell ?? '').trim());
      const imported: AutoAddRowDraft[] = [];

      matrix.slice(1).forEach((rawRow, idx) => {
        const obj: Record<string, unknown> = {};
        headers.forEach((h, colIdx) => {
          if (h) obj[h] = rawRow[colIdx] ?? '';
        });

        const partNumber = getFieldValue(obj, [
          '품번',
          '제품 품번',
          '제품품번',
          'P/N',
          'PN',
          'partNumber',
        ]);
        if (!partNumber) return;

        const salesQty =
          toNumericString(
            getFieldValue(obj, [
              '판매 수량',
              '판매수량',
              '보유재고',
              '재고수량',
              '재고',
              'salesQty',
              'stockQty',
            ])
          ) || '1000';

        const catRaw = getFieldValue(obj, ['분류(선택)', '분류', '제품 분류', 'category']);
        const category: ProductCategory | 'AUTO' = (PRODUCT_CATEGORIES as string[]).includes(catRaw)
          ? (catRaw as ProductCategory)
          : 'AUTO';

        const tierDrafts: [TierDraft, TierDraft, TierDraft, TierDraft] = [
          { qty: '', price: '' },
          { qty: '', price: '' },
          { qty: '', price: '' },
          { qty: '', price: '' },
        ];

        for (let step = 1; step <= 4; step++) {
          const q = toNumericString(
            getFieldValue(obj, [
              `${step}단계 수량`,
              `${step}단계수량`,
              `${step}구간 수량`,
              `${step}구간수량`,
              `수량${step}`,
              `qty${step}`,
            ])
          );
          const p = toNumericString(
            getFieldValue(obj, [
              `${step}단계 단가`,
              `${step}단계단가`,
              `${step}단계 금액`,
              `${step}구간 단가`,
              `${step}구간단가`,
              `${step}구간 금액`,
              `단가${step}`,
              `금액${step}`,
              `price${step}`,
            ])
          );
          tierDrafts[step - 1] = { qty: q, price: p };
        }

        imported.push({
          id: `imp-${Date.now()}-${idx}`,
          partNumber,
          salesQty,
          category,
          tiers: tierDrafts,
        });
      });

      if (imported.length === 0) {
        setErrorMsg(
          '유효한 품번 행을 찾지 못했습니다. 전용 양식(품번, 판매 수량, 1~4단계 수량/단가)을 사용해 주세요.'
        );
      } else {
        setRows(imported);
        setFileNotice(
          `${file.name}에서 ${imported.length}개 품목을 불러왔습니다. 내용을 확인한 뒤 "제품 자동 추가 실행"을 눌러 주세요.`
        );
      }
    } catch {
      setErrorMsg('양식 파일을 읽지 못했습니다. .xlsx 또는 .csv 파일인지 확인해 주세요.');
    }

    e.target.value = '';
  }

  function buildPayloadItems(): { items: AutoAddProductInput[]; invalidRows: number } {
    const items: AutoAddProductInput[] = [];
    let invalidRows = 0;

    for (const row of rows) {
      const pn = row.partNumber.trim();
      if (!pn) continue;

      const salesQty = parseInt(row.salesQty.replace(/[^\d]/g, ''), 10);
      const validTiers: PriceTier[] = [];
      for (const tier of row.tiers) {
        const q = parseInt(tier.qty.replace(/[^\d]/g, ''), 10);
        const p = parseInt(tier.price.replace(/[^\d]/g, ''), 10);
        if (Number.isFinite(q) && q >= 1 && Number.isFinite(p) && p > 0) {
          validTiers.push({ minQty: q, unitPrice: p });
        }
      }

      if (!Number.isFinite(salesQty) || salesQty < 0 || validTiers.length === 0) {
        invalidRows++;
        continue;
      }

      items.push({
        partNumber: pn,
        salesQty,
        category: row.category,
        priceTiers: validTiers.sort((a, b) => a.minQty - b.minQty),
      });
    }

    return { items, invalidRows };
  }

  async function handleSubmitAutoAdd() {
    setErrorMsg(null);
    setResultSummary(null);

    const { items, invalidRows } = buildPayloadItems();
    if (items.length === 0) {
      setErrorMsg(
        '최소 1건 이상의 품번, 판매 수량, 그리고 1단계 이상의 수량·단가를 정확히 입력해 주세요.'
      );
      return;
    }
    if (invalidRows > 0) {
      setErrorMsg(
        `입력이 불완전한 행이 ${invalidRows}건 있습니다. 모든 품번 행의 판매 수량과 1단계 이상 수량·단가를 입력해 주세요.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/products/auto-add', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ items }),
      });

      if (res.status === 401) {
        onUnauthorized();
        return;
      }

      const data = (await res.json()) as {
        results?: AutoAddResultItem[];
        createdCount?: number;
        updatedCount?: number;
        products?: Product[];
        error?: string;
      };

      if (!res.ok || !data.products) {
        setErrorMsg(data.error || '제품 자동 추가 처리 중 오류가 발생했습니다.');
        return;
      }

      onProductsUpdated(data.products);
      setResults(data.results ?? []);
      setResultSummary(
        `제품 자동 반영이 완료되었습니다. (신규 자동 등록 ${data.createdCount ?? 0}건, 기존 품번 업데이트 ${data.updatedCount ?? 0}건)`
      );
      setRows([createEmptyRow()]);
      setFileNotice(null);
    } catch {
      setErrorMsg('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  }

  const readyCount = buildPayloadItems().items.length;

  return (
    <div className="space-y-6">
      {/* Section Header + Dedicated Template Download / Import Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-base font-semibold text-slate-900">
            별도 전용 양식으로 신규 제품 자동 추가 (4단계 단가표)
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            <strong>품번</strong>, <strong>판매 수량</strong>,{' '}
            <strong>판매 수량별 단가 (1~4단계)</strong>만 입력하거나 전용 엑셀 양식을 불러오면,
            TE Connectivity 공식 제품 사진·시리즈·분류(PCB/Plug/Cap/액서서리)·TE.com 카달로그 및 도면
            정보를 자동으로 구성하여 쇼핑몰에 즉시 등록합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadAutoAddTemplate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>전용 양식 다운로드 (.xlsx)</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer whitespace-nowrap">
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#E95B1C]" />
            <span>전용 양식 엑셀 불러오기</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleImportDedicatedSheet}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            onClick={handleFillSample}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#E95B1C] bg-[#E95B1C]/8 hover:bg-[#E95B1C]/15 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>예시 품번 채우기</span>
          </button>
        </div>
      </div>

      {fileNotice && (
        <div className="p-3.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md">
          {fileNotice}
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md">
          {errorMsg}
        </div>
      )}

      {/* Interactive 4-Tier Dedicated Entry Cards */}
      <div className="space-y-4">
        {rows.map((row, rowIdx) => {
          const pnTrimmed = row.partNumber.trim();
          const existingMatch = pnTrimmed
            ? products.find((p) => p.partNumber.toLowerCase() === pnTrimmed.toLowerCase())
            : undefined;

          return (
            <div
              key={row.id}
              className="border border-slate-200 rounded-lg bg-slate-50/50 p-4 sm:p-5 space-y-4"
            >
              {/* Row Top Bar: Index + Basic Fields (품번 / 판매 수량 / 분류) */}
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor={`pn-${row.id}`}
                        className="text-xs font-semibold text-slate-800"
                      >
                        #{rowIdx + 1} 품번 (TE P/N) <span className="text-[#E95B1C]">*</span>
                      </label>
                      {pnTrimmed && (
                        <span
                          className={`text-[11px] font-medium ${
                            existingMatch ? 'text-slate-600' : 'text-[#E95B1C]'
                          }`}
                        >
                          {existingMatch ? '기존 품번 업데이트' : '신규 자동 추가'}
                        </span>
                      )}
                    </div>
                    <input
                      id={`pn-${row.id}`}
                      type="text"
                      value={row.partNumber}
                      onChange={(e) => updateRow(row.id, { partNumber: e.target.value })}
                      placeholder="예: 350777-1 또는 776228-1"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`salesqty-${row.id}`}
                      className="block text-xs font-semibold text-slate-800 mb-1"
                    >
                      판매 수량 (보유 재고, EA) <span className="text-[#E95B1C]">*</span>
                    </label>
                    <input
                      id={`salesqty-${row.id}`}
                      type="number"
                      min={0}
                      value={row.salesQty}
                      onChange={(e) => updateRow(row.id, { salesQty: e.target.value })}
                      placeholder="예: 2000"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`cat-${row.id}`}
                      className="block text-xs font-semibold text-slate-800 mb-1"
                    >
                      제품 분류 (기본: 자동 판별)
                    </label>
                    <select
                      id={`cat-${row.id}`}
                      value={row.category}
                      onChange={(e) =>
                        updateRow(row.id, {
                          category: e.target.value as ProductCategory | 'AUTO',
                        })
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                    >
                      <option value="AUTO">자동 판별 (TE 품번 기준)</option>
                      {PRODUCT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveRow(row.id)}
                    aria-label="행 삭제"
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs text-slate-500 hover:text-red-600 bg-white border border-slate-200 rounded-md transition-colors cursor-pointer shrink-0 self-end"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>행 삭제</span>
                  </button>
                )}
              </div>

              {/* 4-Stage Quantity-Based Unit Pricing Grid */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">
                    판매 수량별 단가 (4단계 입력 · VAT 별도)
                  </span>
                  <span>1단계 수량이 최소 구매 수량(MOQ)으로 자동 설정됩니다.</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {([0, 1, 2, 3] as const).map((tierIdx) => (
                    <div
                      key={tierIdx}
                      className="bg-white border border-slate-200 rounded-md p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900">{tierIdx + 1}단계</span>
                        <span className="text-[11px] text-slate-500">
                          {tierIdx === 0 ? '기준(MOQ) *' : '할인 구간'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label
                            htmlFor={`t-qty-${row.id}-${tierIdx}`}
                            className="block text-[11px] text-slate-500 mb-0.5"
                          >
                            수량 (개+)
                          </label>
                          <input
                            id={`t-qty-${row.id}-${tierIdx}`}
                            type="number"
                            min={1}
                            value={row.tiers[tierIdx].qty}
                            onChange={(e) => updateTier(row.id, tierIdx, 'qty', e.target.value)}
                            placeholder={['10', '50', '100', '500'][tierIdx]}
                            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:border-[#E95B1C]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`t-price-${row.id}-${tierIdx}`}
                            className="block text-[11px] text-slate-500 mb-0.5"
                          >
                            단가 (원)
                          </label>
                          <input
                            id={`t-price-${row.id}-${tierIdx}`}
                            type="number"
                            min={1}
                            value={row.tiers[tierIdx].price}
                            onChange={(e) => updateTier(row.id, tierIdx, 'price', e.target.value)}
                            placeholder="원"
                            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:border-[#E95B1C]"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={handleAddRow}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>품목 행 추가 ({rows.length}건 입력 중)</span>
        </button>

        <button
          type="button"
          disabled={submitting || readyCount === 0}
          onClick={handleSubmitAutoAdd}
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>TE 사양·사진 자동 조회 및 등록 중...</span>
            </>
          ) : (
            <>
              <Upload className="w-4 h-4" />
              <span>
                {readyCount > 0 ? `${readyCount}개 제품 자동 추가 실행` : '제품 자동 추가 실행'}
              </span>
            </>
          )}
        </button>
      </div>

      {/* Auto-Add Success Results Panel */}
      {resultSummary && results.length > 0 && (
        <div className="space-y-4 pt-4 border-t border-slate-200">
          <div className="p-4 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{resultSummary}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {results.map((item) => (
              <div
                key={item.partNumber}
                className="bg-white border border-slate-200 rounded-lg p-4 flex items-start gap-4"
              >
                <div className="w-24 h-20 border border-slate-200 rounded-md overflow-hidden bg-white shrink-0">
                  <ProductImage
                    src={item.imageUrl}
                    alt={item.name}
                    partNumber={item.partNumber}
                    className="p-1.5"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-center flex-wrap gap-1.5 text-xs text-slate-500">
                    <span className="font-semibold text-[#E95B1C]">{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {item.partNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.action === 'created' ? '신규 자동 등록' : '기존 업데이트'}</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 truncate">{item.name}</div>
                  <div className="text-xs text-slate-600 font-mono tabular-nums">
                    판매 수량 {item.stockQty.toLocaleString('ko-KR')} EA · MOQ{' '}
                    {item.moq.toLocaleString('ko-KR')} EA
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {item.priceTiers
                      .map((t) => `${t.minQty.toLocaleString('ko-KR')}개+: ${formatKrw(t.unitPrice)}`)
                      .join(' · ')}
                  </div>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => onViewProduct(item.partNumber)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#E95B1C] hover:underline cursor-pointer"
                    >
                      <span>쇼핑몰 상세페이지에서 확인</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
