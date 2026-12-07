import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import { createServer as createViteServer } from 'vite';
import { SEED_PRODUCTS } from './src/data/seedProducts.ts';
import type {
  AutoAddProductInput,
  AutoAddResultItem,
  BulkExcelRow,
  OrderLineItemInput,
  OrderLineItemRecord,
  OrderRecord,
  OrderSubmissionPayload,
  PriceTier,
  Product,
  ProductCategory,
} from './src/types.ts';

dotenv.config();

const PORT = 3000;
const ORDER_RECIPIENT_EMAIL = 'neomeno@gmail.com';
const VALID_CATEGORIES = new Set<ProductCategory>(['PCB', 'Plug', 'Cap', '액서서리']);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

interface StoreData {
  products: Product[];
  orders: OrderRecord[];
  adminHash: string | null;
  adminSalt: string | null;
}

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      if (Array.isArray(parsed.products) && parsed.products.length > 0) {
        const seedByPn = new Map(
          SEED_PRODUCTS.map((p) => [p.partNumber.toLowerCase(), p])
        );
        const categoryFallbackImg: Record<ProductCategory, string> = {
          PCB: '/src/assets/images/te/350789-1.jpg',
          Plug: '/src/assets/images/te/350766-1.jpg',
          Cap: '/src/assets/images/te/350767-1.jpg',
          액서서리: '/src/assets/images/te/350547-1.jpg',
        };
        let migrated = false;
        const products = parsed.products.map((prod) => {
          const seed = seedByPn.get(prod.partNumber.toLowerCase());
          let next = prod;
          if (seed) {
            const patch: Partial<Product> = {};
            if (seed.imageUrl && prod.imageUrl !== seed.imageUrl) {
              patch.imageUrl = seed.imageUrl;
            }
            if (
              seed.productFamily &&
              (!prod.productFamily || prod.productFamily === 'CPC 원형 커넥터')
            ) {
              patch.productFamily = seed.productFamily;
            }
            if (typeof prod.positions !== 'number' && typeof seed.positions === 'number') {
              patch.positions = seed.positions;
            }
            if (typeof prod.waterproof !== 'boolean' && typeof seed.waterproof === 'boolean') {
              patch.waterproof = seed.waterproof;
            }
            if (!prod.ipRating && seed.ipRating) {
              patch.ipRating = seed.ipRating;
            }
            if (!prod.shellSize && seed.shellSize) {
              patch.shellSize = seed.shellSize;
            }
            if (!prod.connectorRole && seed.connectorRole) {
              patch.connectorRole = seed.connectorRole;
            }
            if (Object.keys(patch).length > 0) {
              migrated = true;
              next = { ...prod, ...patch };
            }
          } else if (prod.imageUrl?.startsWith('/src/assets/images/te_')) {
            migrated = true;
            next = {
              ...prod,
              imageUrl: categoryFallbackImg[prod.category] ?? '/src/assets/images/te/350789-1.jpg',
            };
          }
          return next;
        });

        // Merge any newly added SEED_PRODUCTS (e.g., TE CPC Catalog lineup) without overwriting existing user prices
        const existingPnSet = new Set(products.map((p) => p.partNumber.toLowerCase()));
        for (const seedProd of SEED_PRODUCTS) {
          if (!existingPnSet.has(seedProd.partNumber.toLowerCase())) {
            products.push(structuredClone(seedProd));
            existingPnSet.add(seedProd.partNumber.toLowerCase());
            migrated = true;
          }
        }

        const loaded: StoreData = {
          products,
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          adminHash: typeof parsed.adminHash === 'string' ? parsed.adminHash : null,
          adminSalt: typeof parsed.adminSalt === 'string' ? parsed.adminSalt : null,
        };
        if (migrated) {
          saveStore(loaded);
        }
        return loaded;
      }
    }
  } catch (err) {
    console.error('Failed to read store.json, using seed data:', err);
  }
  const initial: StoreData = {
    products: structuredClone(SEED_PRODUCTS),
    orders: [],
    adminHash: null,
    adminSalt: null,
  };
  saveStore(initial);
  return initial;
}

function saveStore(data: StoreData): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist store.json:', err);
  }
}

const store = loadStore();

// Active admin Bearer tokens held strictly in server memory
const activeAdminTokens = new Map<string, number>();
const TOKEN_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getEnvAdminPassword(): string | null {
  const val = process.env.ADMIN_PASSWORD?.trim();
  return val && val.length > 0 ? val : null;
}

function verifyAdminPassword(candidate: string): boolean {
  const envPass = getEnvAdminPassword();
  if (envPass) {
    return timingSafeCompare(candidate, envPass);
  }
  if (!store.adminHash || !store.adminSalt) {
    return false;
  }
  const derived = hashPassword(candidate, store.adminSalt);
  return timingSafeCompare(derived, store.adminHash);
}

function issueAdminToken(): string {
  const token = crypto.randomBytes(32).toString('hex');
  activeAdminTokens.set(token, Date.now() + TOKEN_TTL_MS);
  return token;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    res.status(401).json({ error: '관리자 인증이 필요합니다.' });
    return;
  }
  const token = auth.slice(7).trim();
  const expiresAt = activeAdminTokens.get(token);
  if (!expiresAt || Date.now() > expiresAt) {
    activeAdminTokens.delete(token);
    res.status(401).json({ error: '관리자 세션이 만료되었습니다. 다시 로그인해 주세요.' });
    return;
  }
  next();
}

function sanitizeHeaderLine(input: string): string {
  return input.replace(/[\r\n]+/g, ' ').trim();
}

function sanitizeText(input: unknown, maxLength = 300): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLength);
}

function normalizePriceTiers(tiers: PriceTier[]): PriceTier[] {
  const map = new Map<number, number>();
  for (const t of tiers) {
    const qty = Math.floor(Number(t.minQty));
    const price = Math.round(Number(t.unitPrice));
    if (Number.isFinite(qty) && qty >= 1 && Number.isFinite(price) && price > 0) {
      map.set(qty, price);
    }
  }
  return Array.from(map.entries())
    .map(([minQty, unitPrice]) => ({ minQty, unitPrice }))
    .sort((a, b) => a.minQty - b.minQty);
}

function getAppliedUnitPrice(product: Product, quantity: number): number {
  const sorted = [...product.priceTiers].sort((a, b) => a.minQty - b.minQty);
  if (sorted.length === 0) return 0;
  let applied = sorted[0].unitPrice;
  for (const tier of sorted) {
    if (quantity >= tier.minQty) {
      applied = tier.unitPrice;
    }
  }
  return applied;
}

function formatKrw(amount: number): string {
  return `${Math.round(amount).toLocaleString('ko-KR')}원`;
}

function buildOrderEmail(order: Omit<OrderRecord, 'emailSubject' | 'emailBody' | 'emailDispatchStatus' | 'emailDispatchMessage'>): {
  subject: string;
  text: string;
} {
  const requesterLabel = order.taxInvoice.issueTaxInvoice && order.taxInvoice.companyName
    ? order.taxInvoice.companyName
    : order.buyerName;

  const isBundle = Array.isArray(order.items) && order.items.length > 1;
  const subject = isBundle
    ? sanitizeHeaderLine(
        `[TE-PARTS 셋트구매요청] ${order.bundleLabel || order.partNumber} (총 ${order.items!.length}종 / ${order.quantity.toLocaleString('ko-KR')}개) - ${requesterLabel} [${order.orderId}]`
      )
    : sanitizeHeaderLine(
        `[TE-PARTS 구매요청] ${order.partNumber} (${order.quantity.toLocaleString('ko-KR')}개) - ${requesterLabel} [${order.orderId}]`
      );

  const taxLines = order.taxInvoice.issueTaxInvoice
    ? [
        `• 발행 여부: 발행 요청`,
        `• 상호(법인명): ${order.taxInvoice.companyName}`,
        `• 사업자등록번호: ${order.taxInvoice.businessNumber}`,
        `• 대표자명: ${order.taxInvoice.ceoName}`,
        `• 업태 / 종목: ${order.taxInvoice.businessType || '-'} / ${order.taxInvoice.businessItem || '-'}`,
        `• 사업장 주소: ${order.taxInvoice.businessAddress}`,
        `• 세금계산서 수신 이메일: ${order.taxInvoice.taxEmail}`,
      ]
    : [`• 발행 여부: 미발행 (일반 주문)`];

  const productSectionLines = isBundle
    ? [
        `[1. 셋트 일괄 구매 품목 및 금액 내역]`,
        ...(order.bundleLabel ? [`• 선택 셋트 구성: ${order.bundleLabel}`] : []),
        `• 총 구성 품목 수: ${order.items!.length}종 (총 ${order.quantity.toLocaleString('ko-KR')}개)`,
        ``,
        ...order.items!.map(
          (item, idx) =>
            `  ${idx + 1}) [${item.category}] ${item.partNumber} | ${item.productName}\n` +
            `     수량: ${item.quantity.toLocaleString('ko-KR')}개 × 단가 ${formatKrw(item.appliedUnitPrice)} = 공급가액 ${formatKrw(item.supplyAmount)}`
        ),
        ``,
        `• 총 공급가액: ${formatKrw(order.supplyAmount)}`,
        `• 부가세 (10%): ${formatKrw(order.vatAmount)}`,
        `• 배송비: ${order.shippingFee === 0 ? '무료배송 (10만원 이상)' : formatKrw(order.shippingFee)}`,
        `• 총 합계금액 (VAT 포함): ${formatKrw(order.totalAmount)}`,
      ]
    : [
        `[1. 주문 제품 및 금액 내역]`,
        `• 제품 품번 (P/N): ${order.partNumber}`,
        `• 제품명: ${order.productName}`,
        `• 제품 분류: ${order.category}`,
        `• 구매 수량: ${order.quantity.toLocaleString('ko-KR')} 개`,
        `• 적용 단가 (VAT 별도): ${formatKrw(order.appliedUnitPrice)}`,
        `• 공급가액: ${formatKrw(order.supplyAmount)}`,
        `• 부가세 (10%): ${formatKrw(order.vatAmount)}`,
        `• 배송비: ${order.shippingFee === 0 ? '무료배송 (10만원 이상)' : formatKrw(order.shippingFee)}`,
        `• 총 합계금액 (VAT 포함): ${formatKrw(order.totalAmount)}`,
      ];

  const text = [
    `============================================================`,
    `TE-PARTS 전자부품 구매 요청서`,
    `============================================================`,
    `주문번호: ${order.orderId}`,
    `접수일시: ${new Date(order.createdAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`,
    ``,
    ...productSectionLines,
    ``,
    `[2. 배송 및 연락처 정보]`,
    `• 주문자 / 담당자명: ${order.buyerName}`,
    `• 연락처: ${order.phone}`,
    `• 배송 주소: (${order.postalCode || '-'}) ${order.address} ${order.addressDetail}`.trim(),
    `• 배송 요청사항: ${order.deliveryMemo || '없음'}`,
    ``,
    `[3. 전자세금계산서 발행 정보]`,
    ...taxLines,
    `============================================================`,
    `본 메일은 TE-PARTS 온라인 부품몰 구매 신청을 통해 자동 정리되었습니다.`,
  ].join('\n');

  return { subject, text };
}

async function dispatchOrderEmail(
  recipient: string,
  subject: string,
  text: string
): Promise<{ status: OrderRecord['emailDispatchStatus']; message: string }> {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || '587');
  const secure = process.env.SMTP_SECURE === 'true';
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.SMTP_FROM?.trim() || user || 'noreply@te-parts.local';

  if (!host || !user || !pass) {
    return {
      status: 'queued_no_smtp',
      message:
        '주문서가 안전하게 접수되었습니다. 서버 SMTP 설정(SMTP_HOST/SMTP_USER/SMTP_PASS) 등록 시 neomeno@gmail.com으로 자동 발송되며, 지금 바로 아래 이메일 발송 버튼으로도 전송하실 수 있습니다.',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port: Number.isFinite(port) ? port : 587,
      secure,
      auth: { user, pass },
    });

    await transporter.sendMail({
      from,
      to: recipient,
      subject,
      text,
    });

    return {
      status: 'sent',
      message: `${recipient} 주소로 정해진 양식의 구매요청 이메일이 정상 발송되었습니다.`,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'SMTP 발송 오류';
    console.error('SMTP email dispatch error:', errMsg);
    return {
      status: 'failed',
      message: `주문서는 접수되었으나 SMTP 자동 발송 중 오류가 발생했습니다. 아래 이메일 발송 버튼을 이용해 주세요.`,
    };
  }
}

function createNewProductFromExcel(row: BulkExcelRow): Product {
  const category: ProductCategory =
    row.category && VALID_CATEGORIES.has(row.category) ? row.category : 'PCB';
  const defaultImgMap: Record<ProductCategory, string> = {
    PCB: '/src/assets/images/te/350789-1.jpg',
    Plug: '/src/assets/images/te/350766-1.jpg',
    Cap: '/src/assets/images/te/350767-1.jpg',
    액서서리: '/src/assets/images/te/350547-1.jpg',
  };
  const encodedPn = encodeURIComponent(row.partNumber);
  const teUrl = `https://www.te.com/usa-en/product-${encodedPn}.html`;

  return {
    partNumber: row.partNumber,
    teInternalNumber: row.partNumber,
    name: row.name || `TE Connectivity ${row.partNumber} (${category})`,
    englishName: `TE Connectivity Part Number ${row.partNumber}`,
    category,
    manufacturer: 'TE Connectivity (AMP)',
    series: row.series || 'TE Industrial Series',
    summary: `관리자 엑셀 일괄 등록으로 반영된 TE Connectivity ${row.partNumber} (${category}) 부품입니다. 상세 기술 문서는 TE.com 공식 페이지를 참조하십시오.`,
    imageUrl: defaultImgMap[category],
    teProductUrl: teUrl,
    moq: row.moq,
    packUnit: 'EA',
    stockQty: typeof row.stockQty === 'number' && row.stockQty >= 0 ? row.stockQty : 1000,
    leadTime: '당일 출고 (평일 오후 4시 이전 주문)',
    rohsStatus: 'EU RoHS 준수',
    ulRating: 'UL 94V-0',
    priceTiers: row.priceTiers,
    specGroups: [
      {
        groupTitle: '기본 제품 사양 (TE.com 기준)',
        items: [
          { label: 'TE 내부 품번 (TE Internal #)', value: row.partNumber },
          { label: '제품 분류', value: category },
          { label: '시리즈', value: row.series || 'TE Connectivity Standard' },
          { label: '최소 구매 수량 (MOQ)', value: `${row.moq} EA` },
        ],
      },
    ],
    catalogDocs: [
      {
        id: `doc-${row.partNumber}`,
        docType: 'Catalog',
        docNumber: `TE-${row.partNumber}`,
        title: `${row.partNumber} Official TE.com Technical Documentation`,
        language: 'English',
        revision: 'Latest',
        summary: 'TE Connectivity 공식 웹사이트에서 최신 제품 사양서 및 카달로그를 확인하실 수 있습니다.',
        teUrl: `${teUrl}#pdp-docs-features`,
      },
    ],
    drawing: {
      drawingNumber: `C-${row.partNumber}`,
      revision: 'Latest',
      projection: 'Third Angle (제3각법)',
      scale: '2 : 1',
      positions: 3,
      rows: 1,
      pitchMm: 5.08,
      lengthMm: 20.0,
      widthMm: 8.0,
      heightMm: 14.0,
      schematicType:
        category === 'PCB'
          ? 'pcb-header'
          : category === 'Plug'
          ? 'plug-housing'
          : category === 'Cap'
          ? 'cap-housing'
          : 'accessory-contact',
      dimensions: [
        { code: 'A', label: '전체 길이 (표준 참조)', mm: '20.00 mm', inch: '0.787 in', tolerance: '±0.25 mm' },
        { code: 'B', label: '피치 (표준 참조)', mm: '5.08 mm', inch: '0.200 in', tolerance: '±0.13 mm' },
      ],
      cadFormats: ['3D STEP (.stp)', '2D DXF (.dxf)', 'Customer Drawing PDF'],
      teCadUrl: `${teUrl}#pdp-docs-features`,
    },
    relatedPartNumbers: ['350789-1', '350766-1', '350767-1'],
    updatedAt: new Date().toISOString(),
  };
}

const PART_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{1,49}$/;
const ALLOWED_IMAGE_HOSTS = new Set([
  'media.rs-online.com',
  'mm.digikey.com',
  'kr.element14.com',
]);

interface InferredTeMetadata {
  productFamily: string;
  series: string;
  category: ProductCategory;
  waterproof: boolean;
  ipRating: string;
  nameKo: string;
  englishName: string;
  summary: string;
  pitchMm: number;
  voltage: string;
  current: string;
  tempRange: string;
  docNumber: string;
  docTitle: string;
}

function inferTeMetadataFromPattern(
  partNumber: string,
  requestedCategory?: ProductCategory | 'AUTO',
  fetchedDescription?: string
): InferredTeMetadata {
  const pn = partNumber.toUpperCase();
  const desc = (fetchedDescription || '').toLowerCase();

  let productFamily = 'TE 산업용 커넥터';
  let series = 'TE Industrial Connector';
  let waterproof = false;
  let ipRating = '비방수 (일반)';
  let pitchMm = 5.08;
  let voltage = '250 VAC';
  let current = '15 A';
  let tempRange = '-40°C ~ +105°C';
  let docNumber = '108-1031';
  let docTitle = 'TE Connectivity Connector Product Specification';
  let inferredCategory: ProductCategory = 'PCB';

  // Detect TE series by part number prefix/family
  if (/^(?:\d-)?1445\d{3}|^(?:\d-)?77098[5-8]|^(?:\d-)?77090[1-4]/.test(pn)) {
    productFamily = 'Metal · Mini · 5015 CPC';
    series = 'Mini CPC';
    waterproof = true;
    ipRating = 'IP67 방수 (Mini CPC)';
    pitchMm = 2.5;
    voltage = '250 VAC / VDC';
    current = '7.5 A';
    tempRange = '-55°C ~ +105°C';
    docNumber = '108-10024';
    docTitle = 'TE Connectivity Mini CPC Sealed Connector Specification';
    if (/77098|77090/.test(pn)) {
      inferredCategory = '액서서리';
    } else if (/1445421|1445816|1445537|1445538|144582[1-4]/.test(pn)) {
      inferredCategory = 'Cap';
    } else {
      inferredCategory = 'Plug';
    }
  } else if (/^(?:\d-)?208[479]\d{2}|^(?:\d-)?21190[34]/.test(pn)) {
    productFamily = 'Metal · Mini · 5015 CPC';
    series = /20849[67]|20848[45]/.test(pn)
      ? 'Metal-Shell CPC (Series 3)'
      : 'Metal-Shell CPC (Series 1)';
    waterproof = false;
    ipRating = '메탈 쉘 (비방수)';
    pitchMm = 3.81;
    voltage = '600 VAC / VDC';
    current = '13 A';
    tempRange = '-55°C ~ +105°C';
    docNumber = '108-10040';
    docTitle = 'TE Connectivity Metal-Shell CPC Connector Specification';
    if (/208945|21190/.test(pn)) {
      inferredCategory = '액서서리';
    } else if (/208715|208489|208497|208471|208479/.test(pn)) {
      inferredCategory = 'Cap';
    } else {
      inferredCategory = 'Plug';
    }
  } else if (/^(?:\d-)?213[56]\d{2}|^66601/.test(pn)) {
    productFamily = 'Metal · Mini · 5015 CPC';
    series = 'MIL-C-5015 Style CPC';
    waterproof = false;
    ipRating = 'MIL-C-5015 호환 (비방수)';
    pitchMm = 3.81;
    voltage = '600 VAC / VDC';
    current = '13 A';
    tempRange = '-55°C ~ +105°C';
    docNumber = '108-10024';
    docTitle = 'TE Connectivity MIL-C-5015 Style CPC Specification';
    if (/213603|213605|66601|66598/.test(pn)) {
      inferredCategory = '액서서리';
    } else if (/213570|213667|213650|213668/.test(pn)) {
      inferredCategory = 'Cap';
    } else {
      inferredCategory = 'Plug';
    }
  } else if (
    /^(?:\d-)?20[5678]\d{3}|^(?:\d-)?788\d{3}|^(?:\d-)?796\d{3}|^(?:\d-)?213[89]\d{2}|^(?:\d-)?66[2357]\d{2}/.test(
      pn
    )
  ) {
    waterproof = /^(?:\d-)?788\d{3}|^(?:\d-)?796\d{3}|^(?:\d-)?213[89]\d{2}/.test(pn);
    productFamily = waterproof ? 'Sealed CPC (방수형)' : 'CPC 일반형 (Standard CPC)';
    series = /^(?:\d-)?78818[89]|^(?:\d-)?21384[1-7]|^(?:\d-)?213889|^(?:\d-)?213890|^(?:\d-)?213905/.test(pn)
      ? 'CPC Series 5'
      : /^(?:\d-)?796203|^(?:\d-)?796466|^(?:\d-)?213893|^(?:\d-)?213906|^(?:\d-)?213900/.test(pn)
      ? 'CPC Series 6'
      : /^(?:\d-)?2058\d{2}|^(?:\d-)?6650[46]/.test(pn)
      ? 'CPC Series 2'
      : /^(?:\d-)?20603[67]-2|^(?:\d-)?66261|^(?:\d-)?66740/.test(pn)
      ? 'CPC Series 3'
      : /^(?:\d-)?20748[56]/.test(pn)
      ? 'CPC Series 4'
      : 'CPC Series 1';
    ipRating = waterproof ? 'IP67 방수 (Sealed CPC)' : '비방수 (일반)';
    pitchMm = 3.81;
    voltage = '600 VAC / VDC';
    current = series === 'CPC Series 5' ? '50 A' : '17 A';
    tempRange = '-55°C ~ +105°C';
    docNumber = '108-10024';
    docTitle = 'TE Connectivity CPC Circular Plastic Connectors Specification';
    if (/66[2357]\d{2}|21384[1-7]|213899|213900|206062|206966|206070|206138|206903|207445/.test(pn)) {
      inferredCategory = '액서서리';
    } else if (/208223|207303|206934/.test(pn)) {
      inferredCategory = 'PCB';
    } else if (
      /206061|206705|206036|206151|796095|788158|796275|205841|207486|788189|213889|213890|796466|213893/.test(
        pn
      )
    ) {
      inferredCategory = 'Cap';
    } else {
      inferredCategory = 'Plug';
    }
  } else if (/^(?:\d-)?350\d{3}/.test(pn) || /^(?:\d-)?640\d{3}/.test(pn) || /^(?:\d-)?480\d{3}/.test(pn)) {
    productFamily = 'Universal MATE-N-LOK';
    series = 'Universal MATE-N-LOK';
    pitchMm = 6.35;
    voltage = '600 VAC';
    current = '19 A';
    tempRange = '-55°C ~ +105°C';
    docNumber = '108-1031';
    docTitle = 'Universal MATE-N-LOK Connectors Product Specification';
    if (/3505\d{2}|3506\d{2}|3509\d{2}/.test(pn)) {
      inferredCategory = '액서서리';
    } else if (/350789|35079|3504\d{2}|3508\d{2}|6405\d{2}/.test(pn)) {
      inferredCategory = 'PCB';
    } else if (/350767|350780|350778|350782|350784|480701|480703/.test(pn)) {
      inferredCategory = 'Cap';
    } else {
      inferredCategory = 'Plug';
    }
  } else if (/^(?:\d-)?178\d{3}|^(?:\d-)?175\d{3}|^(?:\d-)?179\d{3}|^(?:\d-)?177\d{3}/.test(pn)) {
    series = 'Dynamic D-3000';
    pitchMm = 3.81;
    voltage = '250 VAC / 600 VAC';
    current = '15 A';
    tempRange = '-55°C ~ +105°C';
    docNumber = '108-5349';
    docTitle = 'Dynamic D-3000 Series Connector Product Specification';
    if (/175\d{3}/.test(pn)) {
      inferredCategory = '액서서리';
    } else if (/1783\d{2}|1784\d{2}|1789\d{2}/.test(pn)) {
      inferredCategory = 'PCB';
    } else if (/1781\d{2}/.test(pn)) {
      inferredCategory = 'Cap';
    } else {
      inferredCategory = 'Plug';
    }
  } else if (/^(?:\d-)?770\d{3}|^(?:\d-)?776\d{3}|^(?:\d-)?2138\d{3}/.test(pn)) {
    series = 'AMPSEAL';
    pitchMm = 4.0;
    voltage = '250 VAC';
    current = '17 A';
    tempRange = '-40°C ~ +125°C';
    docNumber = '108-1329';
    docTitle = 'AMPSEAL Sealed Connector Product Specification';
    if (/2138\d{3}|770678|770520|77646[34]/.test(pn)) {
      inferredCategory = '액서서리';
    } else if (/7762\d{2}|7761\d{2}|7760\d{2}/.test(pn)) {
      inferredCategory = 'PCB';
    } else {
      inferredCategory = 'Plug';
    }
  } else if (/^(?:\d-)?172\d{3}|^(?:\d-)?794\d{3}/.test(pn)) {
    series = 'Mini-Universal MATE-N-LOK';
    pitchMm = 4.14;
    voltage = '600 VAC';
    current = '9.5 A';
    tempRange = '-55°C ~ +105°C';
    docNumber = '108-1542';
    docTitle = 'Mini-Universal MATE-N-LOK Product Specification';
    inferredCategory = /1721\d{2}/.test(pn) ? 'Plug' : 'PCB';
  } else if (/^(?:\d-)?282\d{3}/.test(pn)) {
    series = 'AMP SUPERSEAL 1.5';
    pitchMm = 6.0;
    voltage = '24 VDC';
    current = '14 A';
    tempRange = '-40°C ~ +125°C';
    docNumber = '108-20090';
    docTitle = 'AMP SUPERSEAL 1.5 Series Product Specification';
    inferredCategory = /28208\d|28210\d/.test(pn) ? 'Plug' : 'Cap';
  } else if (/^DT0[46]|^DTM0[46]|^DTP0[46]|^W\d[PS]/.test(pn)) {
    series = 'DEUTSCH DT Series';
    pitchMm = 4.45;
    voltage = '250 VAC / VDC';
    current = '13 A';
    tempRange = '-55°C ~ +125°C';
    docNumber = '0425-205-0000';
    docTitle = 'DEUTSCH DT Industrial Sealed Connector Specification';
    if (/^W\d/.test(pn)) {
      inferredCategory = '액서서리';
    } else if (/06/.test(pn)) {
      inferredCategory = 'Plug';
    } else {
      inferredCategory = 'Cap';
    }
  }

  // Refine category from fetched distributor description if available
  if (desc) {
    if (/(contact|terminal|crimp|seal|plug seal|backshell|strain relief|wedge|boot|tool)/.test(desc)) {
      inferredCategory = '액서서리';
    } else if (/(pcb|header|pin header|board mount|vertical header|right angle header)/.test(desc)) {
      inferredCategory = 'PCB';
    } else if (/(cap housing|panel mount cap|\bcap\b)/.test(desc)) {
      inferredCategory = 'Cap';
    } else if (/(plug|receptacle|housing)/.test(desc)) {
      inferredCategory = 'Plug';
    }
  }

  const finalCategory: ProductCategory =
    requestedCategory && requestedCategory !== 'AUTO' && VALID_CATEGORIES.has(requestedCategory)
      ? requestedCategory
      : inferredCategory;

  const categoryKoLabel: Record<ProductCategory, string> = {
    PCB: 'PCB 마운트 헤더',
    Plug: '플러그 하우징',
    Cap: '캡 하우징',
    액서서리: '전용 액서서리 / 콘택트',
  };

  const englishName =
    fetchedDescription && fetchedDescription.length >= 6
      ? fetchedDescription
      : `${series} ${finalCategory} Component (${partNumber})`;

  const nameKo = `${series} ${partNumber} ${categoryKoLabel[finalCategory]}`;
  const summary = `TE Connectivity ${series} 시리즈 ${partNumber} (${finalCategory}) 정품 부품입니다. 상세 기술 사양, 공식 카달로그 및 고객 도면은 TE.com 공식 페이지와 연동되어 제공됩니다.`;

  if (series === 'Dynamic D-3000') productFamily = 'Dynamic D-3000';
  if (series === 'AMPSEAL') {
    productFamily = 'AMPSEAL 방수 커넥터';
    waterproof = true;
    ipRating = 'IP67 / IP69K 방수';
  }
  if (series === 'AMP SUPERSEAL 1.5' || series === 'DEUTSCH DT Series') {
    productFamily = series;
    waterproof = true;
    ipRating = 'IP67 방수';
  }
  if (series === 'Mini-Universal MATE-N-LOK') {
    productFamily = 'Universal MATE-N-LOK';
  }

  return {
    productFamily,
    series,
    category: finalCategory,
    waterproof,
    ipRating,
    nameKo,
    englishName,
    summary,
    pitchMm,
    voltage,
    current,
    tempRange,
    docNumber,
    docTitle,
  };
}

function isValidImageBuffer(buf: Buffer): boolean {
  if (buf.length < 2200 || buf.length > 2 * 1024 * 1024) return false;
  // JPEG magic bytes FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // PNG magic bytes 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  // WEBP magic bytes RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  return false;
}

async function fetchOfficialTePhotoAndDesc(partNumber: string): Promise<{
  imageUrl: string | null;
  description: string | null;
}> {
  if (!PART_NUMBER_PATTERN.test(partNumber)) {
    return { imageUrl: null, description: null };
  }

  const safeFileBase = partNumber.replace(/[^A-Za-z0-9._-]/g, '_');
  const teImagesDir = path.resolve(process.cwd(), 'src/assets/images/te');
  const localFilePath = path.resolve(teImagesDir, `${safeFileBase}.jpg`);
  const publicUrl = `/src/assets/images/te/${safeFileBase}.jpg`;

  // Reuse already downloaded verified local photo if present
  if (fs.existsSync(localFilePath)) {
    return { imageUrl: publicUrl, description: null };
  }

  try {
    const searchUrl = `https://www.eleparts.co.kr/goods/search?search_text=${encodeURIComponent(partNumber)}`;
    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'text/html',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) {
      return { imageUrl: null, description: null };
    }
    const html = await res.text();

    // Extract candidate official TE distributor photo URLs (strictly allowlisted hosts)
    const rsMatches = [
      ...html.matchAll(/https:\/\/media\.rs-online\.com\/t_large\/[A-Za-z0-9_-]+\.jpg/g),
    ].map((m) => m[0]);
    const e14Matches = [
      ...html.matchAll(/https:\/\/kr\.element14\.com\/productimages\/standard\/[A-Za-z0-9_/-]+\.jpg/g),
    ].map((m) => m[0]);
    const dkMatches = [
      ...html.matchAll(
        /https:\/\/mm\.digikey\.com\/Volume0\/opasdata\/d220001\/medias\/images\/[A-Za-z0-9_./-]+\.(?:jpg|png)/g
      ),
    ].map((m) => m[0]);

    // Extract optional subtitle text near TE Connectivity match
    let description: string | null = null;
    const subMatch = html.match(/<li class="subtitle">\s*([^<]{6,140})\s*<\/li>/i);
    if (subMatch?.[1]) {
      description = subMatch[1].replace(/\s+/g, ' ').trim();
    }

    const candidates = [...new Set([...rsMatches, ...e14Matches, ...dkMatches])].slice(0, 4);
    for (const candidateUrl of candidates) {
      try {
        const parsedUrl = new URL(candidateUrl);
        if (parsedUrl.protocol !== 'https:' || !ALLOWED_IMAGE_HOSTS.has(parsedUrl.hostname)) {
          continue;
        }
        const imgRes = await fetch(parsedUrl.toString(), {
          headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'image/*' },
          signal: AbortSignal.timeout(4000),
        });
        if (!imgRes.ok) continue;
        const buf = Buffer.from(await imgRes.arrayBuffer());
        if (!isValidImageBuffer(buf)) continue;

        if (!fs.existsSync(teImagesDir)) {
          fs.mkdirSync(teImagesDir, { recursive: true });
        }
        fs.writeFileSync(localFilePath, buf);

        // Also mirror into dist/src/assets/images/te if production dist exists
        const distTeDir = path.resolve(process.cwd(), 'dist/src/assets/images/te');
        if (fs.existsSync(distTeDir)) {
          fs.writeFileSync(path.resolve(distTeDir, `${safeFileBase}.jpg`), buf);
        }

        return { imageUrl: publicUrl, description };
      } catch {
        // Try next candidate
      }
    }

    return { imageUrl: null, description };
  } catch {
    return { imageUrl: null, description: null };
  }
}

async function createAutoEnrichedProduct(
  input: {
    partNumber: string;
    salesQty: number;
    moq: number;
    priceTiers: PriceTier[];
    category?: ProductCategory | 'AUTO';
    productFamily?: string;
    series?: string;
    positions?: number;
    waterproof?: boolean;
    ipRating?: string;
    shellSize?: string;
    name?: string;
  },
  existingProducts: Product[]
): Promise<{ product: Product; photoFetched: boolean }> {
  const defaultImgMap: Record<ProductCategory, string> = {
    PCB: '/src/assets/images/te/350789-1.jpg',
    Plug: '/src/assets/images/te/350766-1.jpg',
    Cap: '/src/assets/images/te/350767-1.jpg',
    액서서리: '/src/assets/images/te/350547-1.jpg',
  };

  const lookup = await fetchOfficialTePhotoAndDesc(input.partNumber);
  const meta = inferTeMetadataFromPattern(
    input.partNumber,
    input.category,
    lookup.description || undefined
  );

  const finalSeries = input.series?.trim() || meta.series;
  const finalFamily = input.productFamily?.trim() || meta.productFamily;
  const finalWaterproof =
    typeof input.waterproof === 'boolean' ? input.waterproof : meta.waterproof;
  const finalIpRating =
    input.ipRating?.trim() || (finalWaterproof ? 'IP67 방수' : meta.ipRating);
  const finalPositions =
    typeof input.positions === 'number' && Number.isFinite(input.positions) && input.positions >= 0
      ? Math.floor(input.positions)
      : undefined;
  const finalShellSize = input.shellSize?.trim() || undefined;

  const encodedPn = encodeURIComponent(input.partNumber);
  const teUrl = `https://www.te.com/usa-en/product-${encodedPn}.html`;

  // Link compatible related parts from same series or category
  const related = existingProducts
    .filter(
      (p) =>
        p.partNumber.toLowerCase() !== input.partNumber.toLowerCase() &&
        (p.series === finalSeries || p.category === meta.category)
    )
    .slice(0, 4)
    .map((p) => p.partNumber);

  const product: Product = {
    partNumber: input.partNumber,
    teInternalNumber: input.partNumber,
    name: input.name?.trim() || meta.nameKo,
    englishName: meta.englishName,
    category: meta.category,
    manufacturer: 'TE Connectivity (AMP)',
    productFamily: finalFamily,
    series: finalSeries,
    positions: finalPositions,
    waterproof: finalWaterproof,
    ipRating: finalIpRating,
    shellSize: finalShellSize,
    summary: meta.summary,
    imageUrl: lookup.imageUrl ?? defaultImgMap[meta.category],
    teProductUrl: teUrl,
    moq: input.moq,
    packUnit: 'EA',
    stockQty: input.salesQty,
    leadTime: '당일 출고 (평일 오후 4시 이전 주문)',
    rohsStatus: 'EU RoHS / ELV 준수',
    ulRating: finalWaterproof ? `${finalIpRating} · UL 94V-0` : 'UL 94V-0 / CSA 인증',
    priceTiers: input.priceTiers,
    specGroups: [
      {
        groupTitle: '제품 유형 및 구성 (Product Type & Configuration)',
        items: [
          { label: 'TE 내부 품번 (TE Internal #)', value: input.partNumber },
          { label: '제품군 / 시리즈', value: `${finalFamily} · ${finalSeries}` },
          { label: '제품 분류', value: meta.category },
          ...(finalPositions && finalPositions > 0
            ? [{ label: '핀수 (Positions)', value: `${finalPositions}핀` }]
            : []),
          { label: '방수 등급', value: finalIpRating },
          ...(finalShellSize ? [{ label: '쉘 사이즈', value: finalShellSize }] : []),
          { label: '피치 (Centerline)', value: `${meta.pitchMm.toFixed(2)} mm` },
          { label: '최소 구매 수량 (MOQ)', value: `${input.moq.toLocaleString('ko-KR')} EA` },
        ],
      },
      {
        groupTitle: '전기적 및 환경 사양 (Electrical & Environment)',
        items: [
          { label: '정격 전압', value: meta.voltage },
          { label: '정격 전류', value: meta.current },
          { label: '작동 온도 범위', value: meta.tempRange },
          { label: '친환경 규격', value: 'EU RoHS / REACH 준수' },
        ],
      },
    ],
    catalogDocs: [
      {
        id: `doc-${input.partNumber}-ps`,
        docType: 'Product Specification',
        docNumber: meta.docNumber,
        title: meta.docTitle,
        language: 'English',
        revision: 'Latest',
        summary: `TE Connectivity ${input.partNumber} 공식 제품 사양서 및 전기적·기계적 시험 기준서입니다.`,
        teUrl: `${teUrl}#pdp-docs-features`,
      },
      {
        id: `doc-${input.partNumber}-cat`,
        docType: 'Catalog',
        docNumber: `TE-${input.partNumber}`,
        title: `${meta.series} Official TE.com Catalog & Datasheet`,
        language: 'English',
        revision: 'Latest',
        summary: 'TE Connectivity 공식 웹사이트에서 최신 제품 카달로그 및 호환 부품 정보를 확인하실 수 있습니다.',
        teUrl: `${teUrl}#pdp-docs-features`,
      },
    ],
    drawing: {
      drawingNumber: `C-${input.partNumber}`,
      revision: 'Latest',
      projection: 'Third Angle (제3각법)',
      scale: '2 : 1',
      positions: 3,
      rows: 1,
      pitchMm: meta.pitchMm,
      lengthMm: 20.32,
      widthMm: 8.4,
      heightMm: 14.2,
      schematicType:
        meta.category === 'PCB'
          ? 'pcb-header'
          : meta.category === 'Plug'
          ? 'plug-housing'
          : meta.category === 'Cap'
          ? 'cap-housing'
          : 'accessory-contact',
      dimensions: [
        { code: 'A', label: '전체 길이 (표준 참조)', mm: '20.32 mm', inch: '0.800 in', tolerance: '±0.25 mm' },
        {
          code: 'B',
          label: '핀 피치 (Centerline)',
          mm: `${meta.pitchMm.toFixed(2)} mm`,
          inch: `${(meta.pitchMm / 25.4).toFixed(3)} in`,
          tolerance: '±0.13 mm',
        },
        { code: 'C', label: '하우징 높이 (Height)', mm: '14.20 mm', inch: '0.559 in', tolerance: '±0.25 mm' },
      ],
      cadFormats: ['3D STEP (.stp)', '3D IGES (.igs)', '2D DXF (.dxf)', 'Customer Drawing PDF'],
      teCadUrl: `${teUrl}#pdp-docs-features`,
    },
    relatedPartNumbers: related.length > 0 ? related : ['350789-1', '350766-1', '350767-1'],
    updatedAt: new Date().toISOString(),
  };

  return { product, photoFetched: Boolean(lookup.imageUrl) };
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // ---------- Public Storefront API ----------

  app.get('/api/products', (req: Request, res: Response) => {
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let list = store.products;
    if (category && VALID_CATEGORIES.has(category as ProductCategory)) {
      list = list.filter((p) => p.category === category);
    }
    if (q) {
      list = list.filter(
        (p) =>
          p.partNumber.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.series.toLowerCase().includes(q) ||
          p.englishName.toLowerCase().includes(q)
      );
    }
    res.json({ products: list });
  });

  app.get('/api/products/:partNumber', (req: Request, res: Response) => {
    const pn = sanitizeText(req.params.partNumber, 80);
    const product = store.products.find((p) => p.partNumber.toLowerCase() === pn.toLowerCase());
    if (!product) {
      res.status(404).json({ error: '해당 품번의 제품을 찾을 수 없습니다.' });
      return;
    }
    res.json({ product });
  });

  app.post('/api/orders', async (req: Request, res: Response) => {
    const body = req.body as Partial<OrderSubmissionPayload>;
    const buyerName = sanitizeText(body.buyerName, 80);
    const phone = sanitizeText(body.phone, 40);
    const postalCode = sanitizeText(body.postalCode, 16);
    const address = sanitizeText(body.address, 200);
    const addressDetail = sanitizeText(body.addressDetail, 120);
    const deliveryMemo = sanitizeText(body.deliveryMemo, 300);
    const bundleLabel = sanitizeText(body.bundleLabel, 140) || undefined;

    if (!buyerName || !phone || !address) {
      res.status(400).json({ error: '담당자명, 연락처, 배송 주소를 모두 입력해 주세요.' });
      return;
    }

    // Build normalized line items (supports single-product OR multi-item Set Bundle orders)
    const rawInputs: OrderLineItemInput[] =
      Array.isArray(body.items) && body.items.length > 0
        ? body.items.slice(0, 50)
        : [
            {
              partNumber: sanitizeText(body.partNumber, 80),
              quantity: Math.floor(Number(body.quantity)),
            },
          ];

    const lineItems: OrderLineItemRecord[] = [];
    for (const item of rawInputs) {
      const pn = sanitizeText(item?.partNumber, 80);
      const qty = Math.floor(Number(item?.quantity));
      const product = store.products.find((p) => p.partNumber === pn);
      if (!product) {
        res.status(400).json({ error: `유효하지 않은 제품 품번입니다: ${pn || '(미입력)'}` });
        return;
      }
      if (!Number.isFinite(qty) || qty < product.moq || qty > 10_000_000) {
        res.status(400).json({
          error: `${product.partNumber}의 최소 구매 수량(${product.moq.toLocaleString('ko-KR')}개) 이상으로 입력해 주세요.`,
        });
        return;
      }
      const appliedUnitPrice = getAppliedUnitPrice(product, qty);
      lineItems.push({
        partNumber: product.partNumber,
        productName: product.name,
        category: product.category,
        series: product.series,
        quantity: qty,
        appliedUnitPrice,
        supplyAmount: appliedUnitPrice * qty,
      });
    }

    if (lineItems.length === 0) {
      res.status(400).json({ error: '주문할 제품을 1건 이상 선택해 주세요.' });
      return;
    }

    const rawTax = body.taxInvoice ?? {
      issueTaxInvoice: false,
      companyName: '',
      businessNumber: '',
      ceoName: '',
      businessType: '',
      businessItem: '',
      businessAddress: '',
      taxEmail: '',
    };

    const taxInvoice = {
      issueTaxInvoice: Boolean(rawTax.issueTaxInvoice),
      companyName: sanitizeText(rawTax.companyName, 100),
      businessNumber: sanitizeText(rawTax.businessNumber, 20),
      ceoName: sanitizeText(rawTax.ceoName, 60),
      businessType: sanitizeText(rawTax.businessType, 60),
      businessItem: sanitizeText(rawTax.businessItem, 60),
      businessAddress: sanitizeText(rawTax.businessAddress, 240),
      taxEmail: sanitizeText(rawTax.taxEmail, 120),
    };

    if (taxInvoice.issueTaxInvoice) {
      const digitsOnly = taxInvoice.businessNumber.replace(/\D/g, '');
      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(taxInvoice.taxEmail);
      if (!taxInvoice.companyName || digitsOnly.length !== 10 || !taxInvoice.ceoName || !emailOk) {
        res.status(400).json({
          error: '전자세금계산서 발행을 위해 상호, 사업자등록번호(10자리), 대표자명, 수신 이메일을 정확히 입력해 주세요.',
        });
        return;
      }
      taxInvoice.businessNumber = `${digitsOnly.slice(0, 3)}-${digitsOnly.slice(3, 5)}-${digitsOnly.slice(5)}`;
    }

    const supplyAmount = lineItems.reduce((sum, item) => sum + item.supplyAmount, 0);
    const vatAmount = Math.round(supplyAmount * 0.1);
    const shippingFee = supplyAmount >= 100000 ? 0 : 3000;
    const totalAmount = supplyAmount + vatAmount + shippingFee;
    const totalQuantity = lineItems.reduce((sum, item) => sum + item.quantity, 0);

    const primaryItem = lineItems[0];
    const now = new Date();
    const datePart = now.toISOString().slice(0, 10).replace(/-/g, '');
    const randPart = crypto.randomInt(1000, 9999);
    const orderId = `TE-${datePart}-${randPart}`;

    const baseOrder = {
      orderId,
      createdAt: now.toISOString(),
      partNumber:
        lineItems.length > 1
          ? `${primaryItem.partNumber} 외 ${lineItems.length - 1}종`
          : primaryItem.partNumber,
      productName:
        lineItems.length > 1
          ? bundleLabel || `${primaryItem.series} 셋트 (${lineItems.length}종)`
          : primaryItem.productName,
      category: primaryItem.category,
      quantity: totalQuantity,
      appliedUnitPrice: primaryItem.appliedUnitPrice,
      items: lineItems,
      bundleLabel,
      supplyAmount,
      vatAmount,
      shippingFee,
      totalAmount,
      buyerName,
      phone,
      postalCode,
      address,
      addressDetail,
      deliveryMemo,
      taxInvoice,
      emailRecipient: ORDER_RECIPIENT_EMAIL,
    };

    const { subject, text } = buildOrderEmail(baseOrder);
    const dispatch = await dispatchOrderEmail(ORDER_RECIPIENT_EMAIL, subject, text);

    const record: OrderRecord = {
      ...baseOrder,
      emailSubject: subject,
      emailBody: text,
      emailDispatchStatus: dispatch.status,
      emailDispatchMessage: dispatch.message,
    };

    store.orders.unshift(record);
    saveStore(store);

    res.status(201).json({ order: record });
  });

  // ---------- Admin Auth API ----------

  app.get('/api/admin/auth/status', (_req: Request, res: Response) => {
    const envConfigured = Boolean(getEnvAdminPassword());
    const needsSetup = !envConfigured && !store.adminHash;
    res.json({
      needsSetup,
      envConfigured,
      smtpConfigured: Boolean(
        process.env.SMTP_HOST?.trim() &&
          process.env.SMTP_USER?.trim() &&
          process.env.SMTP_PASS?.trim()
      ),
    });
  });

  app.post('/api/admin/auth/setup', (req: Request, res: Response) => {
    if (getEnvAdminPassword() || store.adminHash) {
      res.status(409).json({ error: '관리자 비밀번호가 이미 설정되어 있습니다.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: '관리자 비밀번호는 6자 이상으로 설정해 주세요.' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    store.adminSalt = salt;
    store.adminHash = hashPassword(password, salt);
    saveStore(store);

    const token = issueAdminToken();
    res.status(201).json({ token });
  });

  app.post('/api/admin/auth/login', (req: Request, res: Response) => {
    if (!getEnvAdminPassword() && !store.adminHash) {
      res.status(400).json({ error: '최초 관리자 비밀번호 설정이 필요합니다.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!verifyAdminPassword(password)) {
      res.status(401).json({ error: '관리자 비밀번호가 올바르지 않습니다.' });
      return;
    }
    const token = issueAdminToken();
    res.json({ token });
  });

  app.post('/api/admin/auth/logout', (req: Request, res: Response) => {
    const auth = req.headers.authorization;
    if (auth && auth.startsWith('Bearer ')) {
      activeAdminTokens.delete(auth.slice(7).trim());
    }
    res.json({ ok: true });
  });

  // ---------- Protected Admin API ----------

  app.post('/api/admin/products/bulk-upload', requireAdmin, async (req: Request, res: Response) => {
    const rows = Array.isArray(req.body?.rows) ? (req.body.rows as BulkExcelRow[]) : null;
    if (!rows || rows.length === 0 || rows.length > 1000) {
      res.status(400).json({ error: '업로드할 유효한 상품 행이 없습니다 (1~1,000건).' });
      return;
    }

    let updatedCount = 0;
    let createdCount = 0;
    const nowIso = new Date().toISOString();

    for (const rawRow of rows) {
      const partNumber = sanitizeText(rawRow.partNumber, 80);
      const moq = Math.floor(Number(rawRow.moq));
      const priceTiers = normalizePriceTiers(Array.isArray(rawRow.priceTiers) ? rawRow.priceTiers : []);

      if (!partNumber || !Number.isFinite(moq) || moq < 1 || priceTiers.length === 0) {
        continue;
      }

      const existing = store.products.find(
        (p) => p.partNumber.toLowerCase() === partNumber.toLowerCase()
      );

      if (existing) {
        existing.moq = moq;
        existing.priceTiers = priceTiers;
        if (rawRow.name && sanitizeText(rawRow.name, 140)) {
          existing.name = sanitizeText(rawRow.name, 140);
        }
        if (rawRow.category && VALID_CATEGORIES.has(rawRow.category)) {
          existing.category = rawRow.category;
        }
        if (rawRow.productFamily && sanitizeText(rawRow.productFamily, 80)) {
          existing.productFamily = sanitizeText(rawRow.productFamily, 80);
        }
        if (rawRow.series && sanitizeText(rawRow.series, 80)) {
          existing.series = sanitizeText(rawRow.series, 80);
        }
        if (typeof rawRow.positions === 'number' && Number.isFinite(rawRow.positions) && rawRow.positions >= 0) {
          existing.positions = Math.floor(rawRow.positions);
        }
        if (typeof rawRow.waterproof === 'boolean') {
          existing.waterproof = rawRow.waterproof;
        }
        if (rawRow.ipRating && sanitizeText(rawRow.ipRating, 60)) {
          existing.ipRating = sanitizeText(rawRow.ipRating, 60);
        }
        if (rawRow.shellSize && sanitizeText(rawRow.shellSize, 40)) {
          existing.shellSize = sanitizeText(rawRow.shellSize, 40);
        }
        if (typeof rawRow.stockQty === 'number' && Number.isFinite(rawRow.stockQty) && rawRow.stockQty >= 0) {
          existing.stockQty = Math.floor(rawRow.stockQty);
        }
        existing.updatedAt = nowIso;
        updatedCount++;
      } else {
        const salesQty =
          typeof rawRow.stockQty === 'number' && Number.isFinite(rawRow.stockQty) && rawRow.stockQty >= 0
            ? Math.floor(rawRow.stockQty)
            : 1000;
        const { product } = await createAutoEnrichedProduct(
          {
            partNumber,
            salesQty,
            moq,
            priceTiers,
            category: rawRow.category ?? 'AUTO',
            productFamily: sanitizeText(rawRow.productFamily, 80) || undefined,
            series: sanitizeText(rawRow.series, 80) || undefined,
            positions: typeof rawRow.positions === 'number' ? rawRow.positions : undefined,
            waterproof: typeof rawRow.waterproof === 'boolean' ? rawRow.waterproof : undefined,
            ipRating: sanitizeText(rawRow.ipRating, 60) || undefined,
            shellSize: sanitizeText(rawRow.shellSize, 40) || undefined,
            name: sanitizeText(rawRow.name, 140) || undefined,
          },
          store.products
        );
        store.products.unshift(product);
        createdCount++;
      }
    }

    if (updatedCount === 0 && createdCount === 0) {
      res.status(400).json({ error: '반영할 수 있는 유효한 품번/MOQ/단가 데이터가 없습니다.' });
      return;
    }

    saveStore(store);
    res.json({
      updatedCount,
      createdCount,
      products: store.products,
    });
  });

  app.put('/api/admin/products/:partNumber', requireAdmin, (req: Request, res: Response) => {
    const pn = sanitizeText(req.params.partNumber, 80);
    const existing = store.products.find((p) => p.partNumber.toLowerCase() === pn.toLowerCase());
    if (!existing) {
      res.status(404).json({ error: '제품을 찾을 수 없습니다.' });
      return;
    }

    const moq = Math.floor(Number(req.body?.moq));
    const stockQty = Math.floor(Number(req.body?.stockQty ?? existing.stockQty));
    const priceTiers = normalizePriceTiers(
      Array.isArray(req.body?.priceTiers) ? (req.body.priceTiers as PriceTier[]) : []
    );

    if (!Number.isFinite(moq) || moq < 1 || priceTiers.length === 0) {
      res.status(400).json({ error: '최소 구매 수량(1 이상)과 1개 이상의 수량별 단가를 입력해 주세요.' });
      return;
    }

    existing.moq = moq;
    existing.priceTiers = priceTiers;
    if (Number.isFinite(stockQty) && stockQty >= 0) {
      existing.stockQty = stockQty;
    }
    if (req.body?.category && VALID_CATEGORIES.has(req.body.category)) {
      existing.category = req.body.category;
    }
    existing.updatedAt = new Date().toISOString();
    saveStore(store);

    res.json({ product: existing, products: store.products });
  });

  app.post('/api/admin/products/auto-add', requireAdmin, async (req: Request, res: Response) => {
    const rawItems = Array.isArray(req.body?.items) ? (req.body.items as AutoAddProductInput[]) : null;
    if (!rawItems || rawItems.length === 0 || rawItems.length > 200) {
      res.status(400).json({ error: '자동 추가할 품목을 1~200건 범위로 입력해 주세요.' });
      return;
    }

    const results: AutoAddResultItem[] = [];
    let createdCount = 0;
    let updatedCount = 0;
    const nowIso = new Date().toISOString();

    for (const rawItem of rawItems) {
      const partNumber = sanitizeText(rawItem?.partNumber, 50);
      if (!partNumber || !PART_NUMBER_PATTERN.test(partNumber)) {
        continue;
      }

      const salesQtyRaw = Math.floor(Number(rawItem?.salesQty));
      const salesQty = Number.isFinite(salesQtyRaw) && salesQtyRaw >= 0 ? salesQtyRaw : 0;
      const priceTiers = normalizePriceTiers(
        Array.isArray(rawItem?.priceTiers) ? rawItem.priceTiers : []
      );
      if (priceTiers.length === 0) {
        continue;
      }

      const moq = priceTiers[0].minQty;
      const requestedCategory = rawItem?.category;
      const customName = sanitizeText(rawItem?.name, 140) || undefined;
      const customFamily = sanitizeText(rawItem?.productFamily, 80) || undefined;
      const customSeries = sanitizeText(rawItem?.series, 80) || undefined;
      const customPositions =
        typeof rawItem?.positions === 'number' && Number.isFinite(rawItem.positions) && rawItem.positions >= 0
          ? Math.floor(rawItem.positions)
          : undefined;
      const customWaterproof = typeof rawItem?.waterproof === 'boolean' ? rawItem.waterproof : undefined;
      const customShellSize = sanitizeText(rawItem?.shellSize, 40) || undefined;

      const existing = store.products.find(
        (p) => p.partNumber.toLowerCase() === partNumber.toLowerCase()
      );

      if (existing) {
        existing.moq = moq;
        existing.stockQty = salesQty;
        existing.priceTiers = priceTiers;
        if (
          requestedCategory &&
          requestedCategory !== 'AUTO' &&
          VALID_CATEGORIES.has(requestedCategory)
        ) {
          existing.category = requestedCategory;
        }
        if (customName) existing.name = customName;
        if (customFamily) existing.productFamily = customFamily;
        if (customSeries) existing.series = customSeries;
        if (typeof customPositions === 'number') existing.positions = customPositions;
        if (typeof customWaterproof === 'boolean') existing.waterproof = customWaterproof;
        if (customShellSize) existing.shellSize = customShellSize;
        existing.updatedAt = nowIso;
        updatedCount++;
        results.push({
          partNumber: existing.partNumber,
          action: 'updated',
          category: existing.category,
          name: existing.name,
          series: existing.series,
          imageUrl: existing.imageUrl,
          photoFetched: true,
          moq: existing.moq,
          stockQty: existing.stockQty,
          priceTiers: existing.priceTiers,
        });
      } else {
        const { product, photoFetched } = await createAutoEnrichedProduct(
          {
            partNumber,
            salesQty,
            moq,
            priceTiers,
            category: requestedCategory,
            productFamily: customFamily,
            series: customSeries,
            positions: customPositions,
            waterproof: customWaterproof,
            shellSize: customShellSize,
            name: customName,
          },
          store.products
        );
        store.products.unshift(product);
        createdCount++;
        results.push({
          partNumber: product.partNumber,
          action: 'created',
          category: product.category,
          name: product.name,
          series: product.series,
          imageUrl: product.imageUrl,
          photoFetched,
          moq: product.moq,
          stockQty: product.stockQty,
          priceTiers: product.priceTiers,
        });
      }
    }

    if (results.length === 0) {
      res.status(400).json({
        error:
          '유효한 품번(영문·숫자·하이픈)과 최소 1단계 이상의 수량별 단가를 입력해 주세요.',
      });
      return;
    }

    saveStore(store);
    res.status(201).json({
      results,
      createdCount,
      updatedCount,
      products: store.products,
    });
  });

  app.delete('/api/admin/products/:partNumber', requireAdmin, (req: Request, res: Response) => {
    const pn = sanitizeText(req.params.partNumber, 80);
    const idx = store.products.findIndex((p) => p.partNumber.toLowerCase() === pn.toLowerCase());
    if (idx === -1) {
      res.status(404).json({ error: '삭제할 제품을 찾을 수 없습니다.' });
      return;
    }
    store.products.splice(idx, 1);
    saveStore(store);
    res.json({ deletedPartNumber: pn, products: store.products });
  });

  app.get('/api/admin/orders', requireAdmin, (_req: Request, res: Response) => {
    res.json({ orders: store.orders });
  });

  // ---------- Vite Dev / Production Static Serving ----------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TE-PARTS server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
