import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  LogOut,
  Mail,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import readXlsxFile from 'read-excel-file/browser';
import writeXlsxFile, { type SheetData } from 'write-excel-file/browser';
import {
  PRODUCT_CATEGORIES,
  type BulkExcelRow,
  type OrderRecord,
  type PriceTier,
  type Product,
  type ProductCategory,
} from '../types';
import {
  getProductFamily,
  getProductIpLabel,
  getProductPositions,
  getProductShellSize,
  isProductWaterproof,
} from '../utils/catalogHelpers';
import { formatKrw, getSortedTiers } from '../utils/pricing';
import { AdminAutoAddPanel } from './AdminAutoAddPanel';
import { AdminMembersPanel } from './AdminMembersPanel';

interface AdminPageProps {
  products: Product[];
  adminToken: string | null;
  onAuthTokenChange: (token: string | null) => void;
  onProductsUpdated: (products: Product[]) => void;
  onViewProduct: (partNumber: string) => void;
}

type AdminTab = 'autoadd' | 'excel' | 'manage' | 'orders' | 'members';

function parseCompactTiers(raw: string): PriceTier[] {
  const tiers: PriceTier[] = [];
  const parts = raw
    .split(/[,;/\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const part of parts) {
    const match = part.match(/(\d[\d,]*)\s*(?:개|ea|이상)?\s*[:=\-]\s*(\d[\d,]*)\s*(?:원|krw)?/i);
    if (match) {
      const qty = parseInt(match[1].replace(/,/g, ''), 10);
      const price = parseInt(match[2].replace(/,/g, ''), 10);
      if (qty >= 1 && price > 0) {
        tiers.push({ minQty: qty, unitPrice: price });
      }
    }
  }
  return tiers.sort((a, b) => a.minQty - b.minQty);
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

function inferSheetDefaults(sheetName?: string): {
  family?: string;
  waterproof?: boolean;
  ipRating?: string;
} {
  if (!sheetName) return {};
  const low = sheetName.toLowerCase();
  if (low.includes('sealed') || low.includes('방수')) {
    return { family: 'Sealed CPC (방수형)', waterproof: true, ipRating: 'IP67 방수 (Sealed CPC)' };
  }
  if (low.includes('metal') || low.includes('mini') || low.includes('5015')) {
    return { family: 'Metal · Mini · 5015 CPC' };
  }
  if (low.includes('standard') || low.includes('일반')) {
    return { family: 'CPC 일반형 (Standard CPC)', waterproof: false };
  }
  return {};
}

function findHeaderRowIndex(matrix: unknown[][]): number {
  const limit = Math.min(matrix.length, 6);
  for (let r = 0; r < limit; r++) {
    const joined = matrix[r]
      .map((cell) => String(cell ?? '').replace(/\s+/g, '').toLowerCase())
      .join('|');
    if (/(제품품번|품번|partnumber|part_number|partno|p\/n|\bpn\b)/.test(joined)) {
      return r;
    }
  }
  return 0;
}

function parseExcelWorksheetRows(
  rawRows: Record<string, unknown>[],
  existingProducts: Product[],
  sheetName?: string
): BulkExcelRow[] {
  const parsed: BulkExcelRow[] = [];
  const sheetDefaults = inferSheetDefaults(sheetName);
  const existingByPn = new Map(
    existingProducts.map((p) => [p.partNumber.toLowerCase(), p])
  );

  for (const raw of rawRows) {
    const partNumber = getFieldValue(raw, [
      '제품 품번',
      '제품품번',
      '품번',
      'TE 품번',
      'TE품번',
      'Part Number',
      'Part No',
      'Part No.',
      'partNumber',
      'part_number',
      'P/N',
      'PN',
    ]);
    if (!partNumber || /^(품번|part\s*no|part\s*number|p\/n)$/i.test(partNumber)) continue;

    const existing = existingByPn.get(partNumber.toLowerCase());

    const moqRaw = getFieldValue(raw, [
      '최소 구매 수량',
      '최소구매수량',
      'MOQ',
      'moq',
      '최소수량',
    ]);
    const moq = parseInt(moqRaw.replace(/[^\d]/g, ''), 10);

    const tiers: PriceTier[] = [];

    // Format A: Explicit tier columns (1단계/1구간 수량 · 단가 up to 6 tiers)
    for (let i = 1; i <= 6; i++) {
      const qtyStr = getFieldValue(raw, [
        `${i}단계 수량`,
        `${i}단계수량`,
        `${i}구간 수량`,
        `${i}구간수량`,
        `수량${i}`,
        `tier${i}_qty`,
        `qty${i}`,
      ]);
      const priceStr = getFieldValue(raw, [
        `${i}단계 단가`,
        `${i}단계단가`,
        `${i}단계 금액`,
        `${i}구간 단가`,
        `${i}구간단가`,
        `${i}구간 금액`,
        `단가${i}`,
        `금액${i}`,
        `tier${i}_price`,
        `price${i}`,
      ]);
      const q = parseInt(qtyStr.replace(/[^\d]/g, ''), 10);
      const p = parseInt(priceStr.replace(/[^\d]/g, ''), 10);
      if (Number.isFinite(q) && q >= 1 && Number.isFinite(p) && p > 0) {
        tiers.push({ minQty: q, unitPrice: p });
      }
    }

    // Format B: Compact single column ("수량별 금액" e.g. "10:1200, 50:1050, 100:950")
    if (tiers.length === 0) {
      const compactStr = getFieldValue(raw, [
        '수량별 금액',
        '수량별금액',
        '수량별 단가',
        '수량별단가',
        'priceTiers',
        'price_tiers',
      ]);
      if (compactStr) {
        tiers.push(...parseCompactTiers(compactStr));
      }
    }

    // Format C: Single unit price column ("단가" / "가격")
    if (tiers.length === 0) {
      const singlePriceStr = getFieldValue(raw, ['단가', '기준단가', '가격', 'unitPrice', 'price']);
      const sp = parseInt(singlePriceStr.replace(/[^\d]/g, ''), 10);
      if (Number.isFinite(sp) && sp > 0) {
        const baseQty = Number.isFinite(moq) && moq >= 1 ? moq : existing?.moq ?? 10;
        tiers.push({ minQty: baseQty, unitPrice: sp });
      }
    }

    // Fallback for catalog-classification-only sheets (preserve existing prices or set sensible default)
    let sortedTiers = tiers.sort((a, b) => a.minQty - b.minQty);
    if (sortedTiers.length === 0) {
      if (existing && existing.priceTiers.length > 0) {
        sortedTiers = getSortedTiers(existing.priceTiers);
      } else {
        const baseQty = Number.isFinite(moq) && moq >= 1 ? moq : 10;
        sortedTiers = [
          { minQty: baseQty, unitPrice: 5000 },
          { minQty: baseQty * 5, unitPrice: 4500 },
          { minQty: baseQty * 10, unitPrice: 4000 },
          { minQty: baseQty * 50, unitPrice: 3600 },
        ];
      }
    }

    const resolvedMoq =
      Number.isFinite(moq) && moq >= 1 ? moq : existing?.moq ?? sortedTiers[0]?.minQty ?? 10;

    const name =
      getFieldValue(raw, ['제품명', '제품명(선택)', '상품명', '품명', '설명', 'Description', 'name']) ||
      undefined;
    const catRaw = getFieldValue(raw, [
      '분류',
      '분류(선택)',
      '제품 분류',
      '중분류',
      '구분',
      '타입',
      'Type',
      'category',
    ]);
    let category: ProductCategory | undefined;
    if ((PRODUCT_CATEGORIES as string[]).includes(catRaw)) {
      category = catRaw as ProductCategory;
    } else if (/plug|플러그/i.test(catRaw)) {
      category = 'Plug';
    } else if (/cap|receptacle|리셉터클|캡/i.test(catRaw)) {
      category = 'Cap';
    } else if (/pcb|header|헤더/i.test(catRaw)) {
      category = 'PCB';
    } else if (/contact|clamp|seal|cap|단자|클램프|씰|액서서리|부속|accessory/i.test(catRaw)) {
      category = '액서서리';
    }

    const productFamily =
      getFieldValue(raw, ['제품군', '대분류', '카테고리군', 'productFamily', 'family']) ||
      sheetDefaults.family;
    const series =
      getFieldValue(raw, ['시리즈', '시리즈명', '시리즈(선택)', 'Series', 'series']) || undefined;
    const posRaw = getFieldValue(raw, ['핀수', '극수', 'Positions', 'Pos', 'positions', 'pins', 'pin']);
    const posNum = parseInt(posRaw.replace(/[^\d]/g, ''), 10);
    const positions = Number.isFinite(posNum) && posNum >= 0 ? posNum : undefined;

    const wpRaw = getFieldValue(raw, [
      '방수유무',
      '방수',
      'IP등급',
      '밀폐',
      'Sealing',
      'waterproof',
      'sealed',
      'ipRating',
    ]);
    let waterproof: boolean | undefined = sheetDefaults.waterproof;
    let ipRating: string | undefined = sheetDefaults.ipRating;
    if (wpRaw) {
      const lower = wpRaw.toLowerCase();
      if (/비방수|일반|unsealed|^n$|^no$|^false$|^x$/.test(lower)) {
        waterproof = false;
        ipRating = wpRaw;
      } else if (/방수|ip6|sealed|^y$|^yes$|^true$|^o$/.test(lower)) {
        waterproof = true;
        ipRating = wpRaw.includes('IP') || wpRaw.includes('방수') ? wpRaw : 'IP67 방수';
      }
    }
    const shellSizeRaw = getFieldValue(raw, [
      '쉘사이즈',
      '쉘 사이즈',
      '쉘',
      'Shell Size',
      'Shell',
      'shellSize',
      'shell',
    ]);
    const shellSize =
      shellSizeRaw && shellSizeRaw !== '-'
        ? /^\d+$/.test(shellSizeRaw)
          ? `Shell ${shellSizeRaw}`
          : shellSizeRaw
        : undefined;

    const stockRaw = getFieldValue(raw, [
      '판매 수량',
      '판매수량',
      '재고수량',
      '재고수량(선택)',
      '재고',
      'stockQty',
    ]);
    const stockNum = parseInt(stockRaw.replace(/[^\d]/g, ''), 10);

    parsed.push({
      partNumber,
      moq: resolvedMoq,
      priceTiers: sortedTiers,
      name,
      category,
      productFamily,
      series,
      positions,
      waterproof,
      ipRating,
      shellSize,
      stockQty: Number.isFinite(stockNum) && stockNum >= 0 ? stockNum : undefined,
    });
  }

  return parsed;
}

export function AdminPage({
  products,
  adminToken,
  onAuthTokenChange,
  onProductsUpdated,
  onViewProduct,
}: AdminPageProps) {
  const [authStatus, setAuthStatus] = useState<{
    loading: boolean;
    needsSetup: boolean;
    envConfigured: boolean;
    smtpConfigured: boolean;
  }>({ loading: true, needsSetup: false, envConfigured: false, smtpConfigured: false });

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('autoadd');

  // Excel upload state
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [parsedSheetSummary, setParsedSheetSummary] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<BulkExcelRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [applyingBulk, setApplyingBulk] = useState(false);

  // Inline product edit & delete state
  const [editingPn, setEditingPn] = useState<string | null>(null);
  const [confirmDeletePn, setConfirmDeletePn] = useState<string | null>(null);
  const [editMoq, setEditMoq] = useState<number>(10);
  const [editStock, setEditStock] = useState<number>(100);
  const [editTiers, setEditTiers] = useState<PriceTier[]>([]);
  const [editStatusMsg, setEditStatusMsg] = useState<string | null>(null);
  const [savingInline, setSavingInline] = useState(false);

  // Orders list state
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth/status')
      .then((res) => res.json())
      .then((data: { needsSetup: boolean; envConfigured: boolean; smtpConfigured: boolean }) => {
        if (!active) return;
        setAuthStatus({
          loading: false,
          needsSetup: Boolean(data.needsSetup),
          envConfigured: Boolean(data.envConfigured),
          smtpConfigured: Boolean(data.smtpConfigured),
        });
      })
      .catch(() => {
        if (!active) return;
        setAuthStatus((prev) => ({ ...prev, loading: false }));
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchOrders = useCallback(async () => {
    if (!adminToken) return;
    setLoadingOrders(true);
    try {
      const res = await fetch('/api/admin/orders', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401) {
        onAuthTokenChange(null);
        return;
      }
      const data = (await res.json()) as { orders?: OrderRecord[] };
      if (Array.isArray(data.orders)) {
        setOrders(data.orders);
      }
    } finally {
      setLoadingOrders(false);
    }
  }, [adminToken, onAuthTokenChange]);

  useEffect(() => {
    if (adminToken && activeTab === 'orders') {
      void fetchOrders();
    }
  }, [adminToken, activeTab, fetchOrders]);

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);

    if (authStatus.needsSetup) {
      if (password.length < 6) {
        setAuthError('관리자 비밀번호는 6자 이상으로 입력해 주세요.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('비밀번호 확인이 일치하지 않습니다.');
        return;
      }
    }

    setAuthSubmitting(true);
    try {
      const endpoint = authStatus.needsSetup ? '/api/admin/auth/setup' : '/api/admin/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || '인증에 실패했습니다.');
        return;
      }
      onAuthTokenChange(data.token);
      setAuthStatus((prev) => ({ ...prev, needsSetup: false }));
      setPassword('');
      setConfirmPassword('');
    } catch {
      setAuthError('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleLogout() {
    if (adminToken) {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => undefined);
    }
    onAuthTokenChange(null);
  }

  async function handleDownloadTemplate() {
    const headers = [
      '제품군',
      '시리즈',
      '분류',
      '제품 품번',
      '제품명',
      '핀수',
      '방수유무',
      '쉘사이즈',
      '최소 구매 수량',
      '1구간 수량',
      '1구간 단가',
      '2구간 수량',
      '2구간 단가',
      '3구간 수량',
      '3구간 단가',
      '4구간 수량',
      '4구간 단가',
      '재고수량',
    ];

    const colWidths = [
      { width: 22 },
      { width: 24 },
      { width: 10 },
      { width: 16 },
      { width: 48 },
      { width: 8 },
      { width: 20 },
      { width: 12 },
      { width: 14 },
      { width: 11 },
      { width: 11 },
      { width: 11 },
      { width: 11 },
      { width: 11 },
      { width: 11 },
      { width: 11 },
      { width: 11 },
      { width: 12 },
    ];

    const toSheetData = (list: Product[]): SheetData => [
      headers.map((h) => ({ value: h, fontWeight: 'bold' as const })),
      ...list.map((p) => {
        const tiers = getSortedTiers(p.priceTiers);
        const pos = getProductPositions(p);
        return [
          { value: getProductFamily(p) },
          { value: p.series },
          { value: p.category },
          { value: p.partNumber },
          { value: p.name },
          { value: pos > 0 ? pos : 0 },
          { value: isProductWaterproof(p) ? getProductIpLabel(p) : '비방수' },
          { value: getProductShellSize(p) || '-' },
          { value: p.moq },
          { value: tiers[0]?.minQty ?? null },
          { value: tiers[0]?.unitPrice ?? null },
          { value: tiers[1]?.minQty ?? null },
          { value: tiers[1]?.unitPrice ?? null },
          { value: tiers[2]?.minQty ?? null },
          { value: tiers[2]?.unitPrice ?? null },
          { value: tiers[3]?.minQty ?? null },
          { value: tiers[3]?.unitPrice ?? null },
          { value: p.stockQty },
        ];
      }),
    ];

    const sheet1Standard = products.filter(
      (p) => getProductFamily(p) === 'CPC 일반형 (Standard CPC)'
    );
    const sheet2Sealed = products.filter(
      (p) => getProductFamily(p) === 'Sealed CPC (방수형)'
    );
    const sheet3MetalMini5015 = products.filter(
      (p) => getProductFamily(p) === 'Metal · Mini · 5015 CPC'
    );
    const sheet4Other = products.filter(
      (p) =>
        !['CPC 일반형 (Standard CPC)', 'Sealed CPC (방수형)', 'Metal · Mini · 5015 CPC'].includes(
          getProductFamily(p)
        )
    );

    const sheets = [
      { sheet: '1_Standard_CPC', data: toSheetData(sheet1Standard), columns: colWidths },
      { sheet: '2_Sealed_CPC(방수형)', data: toSheetData(sheet2Sealed), columns: colWidths },
      { sheet: '3_Metal_Mini_5015_CPC', data: toSheetData(sheet3MetalMini5015), columns: colWidths },
      { sheet: '4_기타_TE_커넥터', data: toSheetData(sheet4Other), columns: colWidths },
    ].filter((s) => s.data.length > 1);

    await writeXlsxFile(sheets).toFile('TE-PARTS_전체품번_시트별분류_단가양식.xlsx');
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

  async function handleExcelFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setParseError(null);
    setUploadSuccess(null);
    setParsedSheetSummary(null);
    if (!file) return;

    setUploadedFileName(file.name);
    try {
      const sheetEntries: { sheetName: string; matrix: unknown[][] }[] = [];

      if (file.name.toLowerCase().endsWith('.csv')) {
        const text = await file.text();
        sheetEntries.push({ sheetName: file.name, matrix: parseCsvMatrix(text) });
      } else {
        // Read EVERY sheet in the Excel workbook (e.g. 1_Standard_CPC, 2_Sealed_CPC(방수형), 3_Metal_Mini_5015_CPC)
        const allSheets = await readXlsxFile(file);
        for (const s of allSheets) {
          sheetEntries.push({ sheetName: s.sheet, matrix: s.data });
        }
      }

      const combinedRows: BulkExcelRow[] = [];
      const seenPn = new Set<string>();
      const sheetStats: string[] = [];

      for (const { sheetName, matrix } of sheetEntries) {
        if (matrix.length < 2) continue;
        const headerIdx = findHeaderRowIndex(matrix);
        const headers = matrix[headerIdx].map((cell) => String(cell ?? '').trim());
        const rawJson: Record<string, unknown>[] = matrix.slice(headerIdx + 1).map((row) => {
          const obj: Record<string, unknown> = {};
          headers.forEach((h, idx) => {
            if (h) {
              obj[h] = row[idx] ?? '';
            }
          });
          return obj;
        });

        const sheetRows = parseExcelWorksheetRows(rawJson, products, sheetName);
        if (sheetRows.length > 0) {
          sheetStats.push(`${sheetName} (${sheetRows.length}건)`);
          for (const r of sheetRows) {
            const key = r.partNumber.toLowerCase();
            if (!seenPn.has(key)) {
              seenPn.add(key);
              combinedRows.push(r);
            }
          }
        }
      }

      if (combinedRows.length === 0) {
        setParseError(
          '인식된 유효 행이 없습니다. 각 시트에 "제품 품번(또는 품번/P/N)" 열이 올바르게 입력되어 있는지 확인해 주세요.'
        );
        setParsedRows([]);
        return;
      }
      setParsedSheetSummary(
        sheetStats.length > 0 ? `인식된 시트 (${sheetStats.length}개): ${sheetStats.join(' · ')}` : null
      );
      setParsedRows(combinedRows);
    } catch {
      setParseError('엑셀 파일을 읽는 중 오류가 발생했습니다. 표준 .xlsx 또는 .csv 파일인지 확인해 주세요.');
      setParsedRows([]);
    }
    e.target.value = '';
  }

  async function handleApplyBulkUpload() {
    if (!adminToken || parsedRows.length === 0) return;
    setApplyingBulk(true);
    setParseError(null);
    setUploadSuccess(null);

    try {
      const res = await fetch('/api/admin/products/bulk-upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ rows: parsedRows }),
      });

      if (res.status === 401) {
        onAuthTokenChange(null);
        return;
      }

      const data = (await res.json()) as {
        updatedCount?: number;
        createdCount?: number;
        products?: Product[];
        error?: string;
      };

      if (!res.ok || !data.products) {
        setParseError(data.error || '일괄 업데이트 반영에 실패했습니다.');
        return;
      }

      onProductsUpdated(data.products);
      setUploadSuccess(
        `쇼핑몰에 즉시 반영되었습니다. (기존 상품 수정 ${data.updatedCount ?? 0}건, 신규 등록 ${data.createdCount ?? 0}건)`
      );
      setParsedRows([]);
      setUploadedFileName(null);
    } catch {
      setParseError('서버와 통신하지 못했습니다.');
    } finally {
      setApplyingBulk(false);
    }
  }

  function startInlineEdit(product: Product) {
    setEditingPn(product.partNumber);
    setEditMoq(product.moq);
    setEditStock(product.stockQty);
    setEditTiers(getSortedTiers(product.priceTiers).map((t) => ({ ...t })));
    setEditStatusMsg(null);
  }

  async function handleSaveInline(partNumber: string) {
    if (!adminToken) return;
    setSavingInline(true);
    setEditStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(partNumber)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          moq: editMoq,
          stockQty: editStock,
          priceTiers: editTiers,
        }),
      });
      if (res.status === 401) {
        onAuthTokenChange(null);
        return;
      }
      const data = (await res.json()) as { products?: Product[]; error?: string };
      if (!res.ok || !data.products) {
        setEditStatusMsg(data.error || '저장에 실패했습니다.');
        return;
      }
      onProductsUpdated(data.products);
      setEditingPn(null);
      setEditStatusMsg(`${partNumber} 품목의 MOQ 및 수량별 단가가 즉시 반영되었습니다.`);
    } finally {
      setSavingInline(false);
    }
  }

  async function handleDeleteProduct(partNumber: string) {
    if (!adminToken) return;
    setSavingInline(true);
    setEditStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(partNumber)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401) {
        onAuthTokenChange(null);
        return;
      }
      const data = (await res.json()) as { products?: Product[]; error?: string };
      if (!res.ok || !data.products) {
        setEditStatusMsg(data.error || '삭제에 실패했습니다.');
        return;
      }
      onProductsUpdated(data.products);
      setConfirmDeletePn(null);
      setEditStatusMsg(`${partNumber} 품목이 카달로그에서 삭제되었습니다.`);
    } finally {
      setSavingInline(false);
    }
  }

  // ---------- Auth Gate Screen ----------
  if (authStatus.loading) {
    return (
      <div className="max-w-md mx-auto px-6 py-20 text-center text-sm text-slate-500">
        관리자 인증 상태를 확인하고 있습니다...
      </div>
    );
  }

  if (!adminToken) {
    return (
      <div className="max-w-md mx-auto px-6 py-16">
        <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-md bg-slate-100 flex items-center justify-center text-slate-800">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              {authStatus.needsSetup ? '관리자 초기 비밀번호 설정' : 'TE-PARTS 관리자 로그인'}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {authStatus.needsSetup
                ? '최초 접속 시 사용할 관리자 비밀번호를 설정해 주세요. 설정된 비밀번호는 서버에 안전하게 암호화되어 저장되며, 엑셀 단가 업로드 및 주문 내역 조회에 사용됩니다.'
                : '제품 품번·최소 구매 수량(MOQ)·수량별 단가 엑셀 일괄 업로드 및 주문 관리를 위해 관리자 비밀번호를 입력해 주세요.'}
            </p>
          </div>

          {authError && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                {authStatus.needsSetup ? '새 관리자 비밀번호 (6자 이상)' : '관리자 비밀번호'}
              </label>
              <input
                id="admin-password"
                type="password"
                required
                minLength={authStatus.needsSetup ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호 입력"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
            </div>

            {authStatus.needsSetup && (
              <div>
                <label htmlFor="admin-password-confirm" className="block text-xs font-medium text-slate-700 mb-1.5">
                  비밀번호 확인
                </label>
                <input
                  id="admin-password-confirm"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="비밀번호 재입력"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
            >
              {authSubmitting
                ? '처리 중...'
                : authStatus.needsSetup
                ? '관리자 비밀번호 등록 및 입장'
                : '관리자 로그인'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ---------- Authenticated Admin Console ----------
  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8 space-y-6">
      {/* Admin Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500">
            등록 상품 {products.length}건 · 주문 수신 메일 neomeno@gmail.com ·{' '}
            {authStatus.smtpConfigured ? 'SMTP 자동 발송 연동됨' : 'SMTP 미설정 (환경변수 등록 시 자동 발송)'}
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">관리자 페이지</h1>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>로그아웃</span>
        </button>
      </div>

      {/* Admin Sub-Navigation Tabs */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex items-center border-b border-slate-200 bg-slate-50 overflow-x-auto">
          {(
            [
              { id: 'autoadd', label: '신규 제품 자동 추가 (4단계 양식)' },
              { id: 'excel', label: '엑셀 일괄 업데이트' },
              { id: 'manage', label: `상품 MOQ · 단가 직접 관리 (${products.length})` },
              { id: 'orders', label: '접수된 구매요청 / 이메일 내역' },
              { id: 'members', label: '가입자 · 회원주문 관리' },
            ] as { id: AdminTab; label: string }[]
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-6 py-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-white text-slate-900 border-[#E95B1C]'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="p-6">
          {/* TAB 0: Dedicated 4-Stage Form Auto-Add */}
          {activeTab === 'autoadd' && (
            <AdminAutoAddPanel
              products={products}
              adminToken={adminToken}
              onUnauthorized={() => onAuthTokenChange(null)}
              onProductsUpdated={onProductsUpdated}
              onViewProduct={onViewProduct}
            />
          )}

          {/* TAB 1: Excel Bulk Upload */}
          {activeTab === 'excel' && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-900">
                    엑셀로 TE 품번 · 분류(제품군/시리즈/핀수/방수) · 수량별 단가 일괄 반영
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    현재 등록된 전체 TE 품번({products.length}건, CPC 카달로그 포함)이 분류별로 정리된 엑셀(.xlsx)을 다운로드할 수 있습니다.{' '}
                    <strong>제품군 · 시리즈 · 분류 · 핀수 · 방수유무 · 쉘사이즈</strong> 및 단가를 수정·추가하여 업로드하면 소비자 <strong>사이트맵 · 셋트 구성</strong>에도 즉시 연동됩니다.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>전체 TE 품번·분류 엑셀 다운로드 ({products.length}건)</span>
                </button>
              </div>

              {/* File Drop / Picker */}
              <label className="block border-2 border-dashed border-slate-300 hover:border-[#E95B1C] bg-slate-50/70 rounded-lg p-8 text-center cursor-pointer transition-colors">
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleExcelFileChange}
                  className="sr-only"
                />
                <FileSpreadsheet className="w-10 h-10 text-slate-400 mx-auto mb-3" />
                <div className="text-sm font-semibold text-slate-900">
                  엑셀 파일 선택 (.xlsx, .xls, .csv)
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {uploadedFileName
                    ? `선택된 파일: ${uploadedFileName}`
                    : '클릭하여 업로드할 엑셀 파일을 선택하면 변경 내역을 먼저 미리보기로 확인합니다.'}
                </p>
              </label>

              {parseError && (
                <div className="p-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md">
                  {parseError}
                </div>
              )}

              {uploadSuccess && (
                <div className="p-4 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{uploadSuccess}</span>
                </div>
              )}

              {/* Preview Diff Table before Applying */}
              {parsedRows.length > 0 && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        업로드 미리보기 ({parsedRows.length}건 파싱 완료)
                      </h3>
                      {parsedSheetSummary && (
                        <p className="text-xs font-medium text-[#E95B1C] mt-0.5">
                          {parsedSheetSummary}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 mt-0.5">
                        모든 시트의 분류와 단가를 확인하신 후 &ldquo;쇼핑몰에 즉시 반영하기&rdquo; 버튼을 클릭하세요.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={applyingBulk}
                      onClick={handleApplyBulkUpload}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-4 h-4" />
                      <span>{applyingBulk ? '반영 중...' : '쇼핑몰에 즉시 반영하기'}</span>
                    </button>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-md">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">처리 구분</th>
                          <th className="px-4 py-2.5 font-medium">제품 품번</th>
                          <th className="px-4 py-2.5 font-medium">사이트맵 분류 (제품군 · 시리즈 · 옵션)</th>
                          <th className="px-4 py-2.5 font-medium text-right">최소 수량</th>
                          <th className="px-4 py-2.5 font-medium">반영될 수량별 단가표</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 tabular-nums">
                        {parsedRows.map((row) => {
                          const existing = products.find(
                            (p) => p.partNumber.toLowerCase() === row.partNumber.toLowerCase()
                          );
                          return (
                            <tr key={row.partNumber} className="hover:bg-slate-50/70">
                              <td className="px-4 py-2.5 whitespace-nowrap font-medium">
                                {existing ? (
                                  <span className="text-slate-700">기존 업데이트</span>
                                ) : (
                                  <span className="text-[#E95B1C]">신규 상품 등록</span>
                                )}
                              </td>
                              <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                                {row.partNumber}
                              </td>
                              <td className="px-4 py-2.5 text-slate-700">
                                <div className="font-medium text-slate-900">
                                  {[row.productFamily, row.series, row.category]
                                    .filter(Boolean)
                                    .join(' · ') || '자동 분류'}
                                </div>
                                {(row.positions || row.waterproof !== undefined || row.shellSize) && (
                                  <div className="text-[11px] text-slate-500">
                                    {[
                                      row.positions ? `${row.positions}핀` : null,
                                      row.waterproof !== undefined
                                        ? row.waterproof
                                          ? row.ipRating || '방수'
                                          : '비방수'
                                        : null,
                                      row.shellSize,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-right whitespace-nowrap">
                                {existing && existing.moq !== row.moq ? (
                                  <span>
                                    <span className="line-through text-slate-400 mr-1.5">
                                      {existing.moq}
                                    </span>
                                    <span className="font-semibold text-[#E95B1C]">
                                      {row.moq} EA
                                    </span>
                                  </span>
                                ) : (
                                  <span>{row.moq} EA</span>
                                )}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-slate-800">
                                {row.priceTiers
                                  .map(
                                    (t) =>
                                      `${t.minQty.toLocaleString('ko-KR')}개+: ${formatKrw(t.unitPrice)}`
                                  )
                                  .join(' · ')}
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
          )}

          {/* TAB 2: Direct Inline MOQ & Tier Price Editor */}
          {activeTab === 'manage' && (
            <div className="space-y-4">
              {editStatusMsg && (
                <div className="p-3.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
                  {editStatusMsg}
                </div>
              )}
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-medium">분류</th>
                      <th className="px-4 py-3 font-medium">제품 품번</th>
                      <th className="px-4 py-3 font-medium">제품명</th>
                      <th className="px-4 py-3 font-medium text-right">MOQ</th>
                      <th className="px-4 py-3 font-medium text-right">재고</th>
                      <th className="px-4 py-3 font-medium">수량별 단가 (VAT 별도)</th>
                      <th className="px-4 py-3 font-medium text-right">관리</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 tabular-nums">
                    {products.map((product) => {
                      const isEditing = editingPn === product.partNumber;
                      return (
                        <tr key={product.partNumber} className="align-top hover:bg-slate-50/50">
                          <td className="px-4 py-3 text-xs font-semibold text-[#E95B1C] whitespace-nowrap">
                            {product.category}
                          </td>
                          <td className="px-4 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {product.partNumber}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700 max-w-xs">
                            {product.name}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="number"
                                min={1}
                                value={editMoq}
                                onChange={(e) => setEditMoq(Math.max(1, Number(e.target.value)))}
                                className="w-20 px-2 py-1 text-right font-mono text-xs border border-slate-300 rounded"
                              />
                            ) : (
                              <span className="font-mono text-xs font-semibold">
                                {product.moq.toLocaleString('ko-KR')} EA
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="number"
                                min={0}
                                value={editStock}
                                onChange={(e) => setEditStock(Math.max(0, Number(e.target.value)))}
                                className="w-24 px-2 py-1 text-right font-mono text-xs border border-slate-300 rounded"
                              />
                            ) : (
                              <span className="font-mono text-xs text-slate-600">
                                {product.stockQty.toLocaleString('ko-KR')}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {isEditing ? (
                              <div className="space-y-2">
                                {editTiers.map((tier, idx) => (
                                  <div key={idx} className="flex items-center gap-2">
                                    <input
                                      type="number"
                                      min={1}
                                      value={tier.minQty}
                                      onChange={(e) => {
                                        const next = [...editTiers];
                                        next[idx] = { ...next[idx], minQty: Number(e.target.value) };
                                        setEditTiers(next);
                                      }}
                                      aria-label="수량 구간"
                                      className="w-20 px-2 py-1 font-mono text-xs border border-slate-300 rounded"
                                    />
                                    <span className="text-xs text-slate-500">개+:</span>
                                    <input
                                      type="number"
                                      min={1}
                                      value={tier.unitPrice}
                                      onChange={(e) => {
                                        const next = [...editTiers];
                                        next[idx] = { ...next[idx], unitPrice: Number(e.target.value) };
                                        setEditTiers(next);
                                      }}
                                      aria-label="구간 단가"
                                      className="w-24 px-2 py-1 font-mono text-xs border border-slate-300 rounded"
                                    />
                                    <span className="text-xs text-slate-500">원</span>
                                    {editTiers.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditTiers(editTiers.filter((_, i) => i !== idx))
                                        }
                                        aria-label="구간 삭제"
                                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                ))}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditTiers([
                                      ...editTiers,
                                      {
                                        minQty: (editTiers[editTiers.length - 1]?.minQty ?? 10) * 2,
                                        unitPrice: Math.max(
                                          10,
                                          Math.round((editTiers[editTiers.length - 1]?.unitPrice ?? 1000) * 0.9)
                                        ),
                                      },
                                    ])
                                  }
                                  className="inline-flex items-center gap-1 text-xs text-[#E95B1C] hover:underline cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>구간 추가</span>
                                </button>
                              </div>
                            ) : (
                              <div className="font-mono text-xs text-slate-700 space-y-0.5">
                                {getSortedTiers(product.priceTiers).map((t) => (
                                  <div key={t.minQty}>
                                    {t.minQty.toLocaleString('ko-KR')}개+: {formatKrw(t.unitPrice)}
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {isEditing ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={savingInline}
                                  onClick={() => handleSaveInline(product.partNumber)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] rounded cursor-pointer"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  <span>저장</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPn(null)}
                                  className="px-2.5 py-1.5 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                                >
                                  취소
                                </button>
                              </div>
                            ) : confirmDeletePn === product.partNumber ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={savingInline}
                                  onClick={() => handleDeleteProduct(product.partNumber)}
                                  className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                                >
                                  삭제 확인
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePn(null)}
                                  className="px-2.5 py-1.5 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                                >
                                  취소
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startInlineEdit(product)}
                                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                                >
                                  수정
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePn(product.partNumber)}
                                  aria-label="상품 삭제"
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: Submitted Orders & neomeno@gmail.com Email Log */}
          {activeTab === 'orders' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    구매 요청 및 neomeno@gmail.com 이메일 접수 내역
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    쇼핑몰에서 접수된 구매 수량, 배송지, 연락처 및 전자세금계산서 발행 요청 내역입니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchOrders()}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  새로고침
                </button>
              </div>

              {loadingOrders ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  주문 내역을 불러오는 중입니다...
                </div>
              ) : orders.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  아직 접수된 구매 요청 내역이 없습니다.
                </div>
              ) : (
                <div className="space-y-3">
                  {orders.map((order) => {
                    const isExpanded = expandedOrderId === order.orderId;
                    return (
                      <div
                        key={order.orderId}
                        className="border border-slate-200 rounded-lg overflow-hidden bg-white"
                      >
                        <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center flex-wrap gap-2 text-xs text-slate-500">
                              <span className="font-mono font-semibold text-slate-900">
                                {order.orderId}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {new Date(order.createdAt).toLocaleString('ko-KR')}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  order.emailDispatchStatus === 'sent'
                                    ? 'text-emerald-700 font-medium'
                                    : 'text-amber-700 font-medium'
                                }
                              >
                                {order.emailDispatchStatus === 'sent'
                                  ? '이메일 발송 완료'
                                  : '접수 완료 (SMTP 대기)'}
                              </span>
                            </div>
                            <div className="text-sm font-semibold text-slate-900">
                              {order.emailSubject}
                            </div>
                            <div className="text-xs text-slate-600">
                              주문자 {order.buyerName} ({order.phone}) · 합계{' '}
                              <span className="font-mono font-semibold text-slate-900">
                                {formatKrw(order.totalAmount)}
                              </span>
                              {order.taxInvoice.issueTaxInvoice &&
                                ` · 세금계산서: ${order.taxInvoice.companyName} (${order.taxInvoice.businessNumber})`}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <a
                              href={`mailto:${order.emailRecipient}?subject=${encodeURIComponent(
                                order.emailSubject
                              )}&body=${encodeURIComponent(order.emailBody)}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>메일 재발송</span>
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedOrderId(isExpanded ? null : order.orderId)
                              }
                              className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
                            >
                              {isExpanded ? '본문 닫기' : '이메일 전문 보기'}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="px-4 pb-4 pt-2 border-t border-slate-200 bg-slate-50">
                            <pre className="p-4 bg-white border border-slate-200 rounded text-xs font-mono text-slate-800 whitespace-pre-wrap overflow-x-auto leading-relaxed">
                              {order.emailBody}
                            </pre>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Firestore Subscribers & Member Order Status Management */}
          {activeTab === 'members' && <AdminMembersPanel />}
        </div>
      </div>
    </div>
  );
}
