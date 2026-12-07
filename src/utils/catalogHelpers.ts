import type { ConnectorRole, Product, ProductCategory } from '../types.ts';

export function getProductFamily(product: Product): string {
  if (product.productFamily?.trim()) return product.productFamily.trim();
  const s = product.series.toLowerCase();
  if (s.includes('metal') || s.includes('mini cpc') || s.includes('5015')) {
    return 'Metal · Mini · 5015 CPC';
  }
  if (s.includes('cpc')) {
    return isProductWaterproof(product) || s.includes('series 5') || s.includes('series 6')
      ? 'Sealed CPC (방수형)'
      : 'CPC 일반형 (Standard CPC)';
  }
  if (s.includes('ampseal')) return 'AMPSEAL 방수 커넥터';
  if (s.includes('mate-n-lok')) return 'Universal MATE-N-LOK';
  if (s.includes('dynamic')) return 'Dynamic D-3000';
  return product.series || '기타 TE 커넥터';
}

export function isCpcProduct(product: Product): boolean {
  const family = getProductFamily(product).toLowerCase();
  const series = product.series.toLowerCase();
  return family.includes('cpc') || series.includes('cpc');
}

export function isProductWaterproof(product: Product): boolean {
  if (typeof product.waterproof === 'boolean') return product.waterproof;
  const hay = `${product.name} ${product.englishName} ${product.ulRating} ${product.ipRating ?? ''}`.toLowerCase();
  return /ip6[5789]|sealed|방수|waterproof/.test(hay);
}

export function getProductIpLabel(product: Product): string {
  if (product.ipRating?.trim()) return product.ipRating.trim();
  return isProductWaterproof(product) ? 'IP67 방수' : '비방수 (일반)';
}

export function getProductPositions(product: Product): number {
  if (typeof product.positions === 'number' && Number.isFinite(product.positions)) {
    return product.positions;
  }
  if (product.category === '액서서리' && product.drawing?.positions <= 1) {
    return 0;
  }
  return product.drawing?.positions ?? 0;
}

export function getProductShellSize(product: Product): string {
  if (product.shellSize?.trim()) return product.shellSize.trim();
  const match = `${product.name} ${product.englishName}`.match(/Shell\s*(?:Size\s*)?(\d{1,2})/i);
  return match ? `Shell ${match[1]}` : '';
}

export function inferConnectorRole(product: Product): ConnectorRole {
  if (product.connectorRole) return product.connectorRole;
  const text = `${product.name} ${product.englishName}`.toLowerCase();
  if (product.category === 'PCB') return 'pcb';
  if (product.category === 'Plug') return 'plug';
  if (product.category === 'Cap') return 'cap';
  if (/(clamp|클램프)/.test(text)) return 'clamp';
  if (/(sealing cap|protective cap|보호캡)/.test(text)) return 'sealing-cap';
  if (/(backshell|백쉘|strain relief)/.test(text)) return 'backshell';
  if (/(seal kit|sealing plug|씰 키트|씰링 플러그)/.test(text)) return 'seal-plug';
  if (/(socket|소켓|receptacle contact)/.test(text)) return 'socket-contact';
  return 'pin-contact';
}

export interface SitemapPinNode {
  positions: number;
  label: string;
  count: number;
  waterproofCount: number;
  unsealedCount: number;
  categories: ProductCategory[];
  partNumbers: string[];
}

export interface SitemapSeriesNode {
  series: string;
  count: number;
  waterproofCount: number;
  unsealedCount: number;
  pins: SitemapPinNode[];
  shellSizes: string[];
  categories: Record<ProductCategory, number>;
}

export interface SitemapFamilyNode {
  family: string;
  count: number;
  waterproofCount: number;
  unsealedCount: number;
  seriesList: SitemapSeriesNode[];
}

const FAMILY_SORT_PRIORITY: Record<string, number> = {
  'CPC 일반형 (Standard CPC)': 1,
  'Sealed CPC (방수형)': 2,
  'Metal · Mini · 5015 CPC': 3,
  'Universal MATE-N-LOK': 4,
  'Dynamic D-3000': 5,
  'AMPSEAL 방수 커넥터': 6,
};

export function buildCatalogSitemap(products: Product[]): SitemapFamilyNode[] {
  const familyMap = new Map<string, Product[]>();
  for (const p of products) {
    const fam = getProductFamily(p);
    const list = familyMap.get(fam) ?? [];
    list.push(p);
    familyMap.set(fam, list);
  }

  const families: SitemapFamilyNode[] = [];
  for (const [family, famProducts] of familyMap.entries()) {
    const seriesMap = new Map<string, Product[]>();
    for (const p of famProducts) {
      const s = p.series || family;
      const list = seriesMap.get(s) ?? [];
      list.push(p);
      seriesMap.set(s, list);
    }

    const seriesList: SitemapSeriesNode[] = [];
    for (const [series, sProducts] of seriesMap.entries()) {
      const pinMap = new Map<number, Product[]>();
      const shellSet = new Set<string>();
      const catCounts: Record<ProductCategory, number> = {
        PCB: 0,
        Plug: 0,
        Cap: 0,
        액서서리: 0,
      };

      for (const p of sProducts) {
        catCounts[p.category] = (catCounts[p.category] ?? 0) + 1;
        const pos = getProductPositions(p);
        const list = pinMap.get(pos) ?? [];
        list.push(p);
        pinMap.set(pos, list);
        const sh = getProductShellSize(p);
        if (sh) shellSet.add(sh);
      }

      const pins: SitemapPinNode[] = Array.from(pinMap.entries())
        .sort((a, b) => {
          if (a[0] === 0) return 1;
          if (b[0] === 0) return -1;
          return a[0] - b[0];
        })
        .map(([positions, pList]) => ({
          positions,
          label: positions > 0 ? `${positions}핀` : '공용 액서서리/단자',
          count: pList.length,
          waterproofCount: pList.filter(isProductWaterproof).length,
          unsealedCount: pList.filter((x) => !isProductWaterproof(x)).length,
          categories: Array.from(new Set(pList.map((x) => x.category))),
          partNumbers: pList.map((x) => x.partNumber),
        }));

      seriesList.push({
        series,
        count: sProducts.length,
        waterproofCount: sProducts.filter(isProductWaterproof).length,
        unsealedCount: sProducts.filter((x) => !isProductWaterproof(x)).length,
        pins,
        shellSizes: Array.from(shellSet).sort((a, b) => {
          const na = parseInt(a.replace(/\D/g, ''), 10) || 0;
          const nb = parseInt(b.replace(/\D/g, ''), 10) || 0;
          return na - nb;
        }),
        categories: catCounts,
      });
    }

    seriesList.sort((a, b) => a.series.localeCompare(b.series, 'ko'));
    families.push({
      family,
      count: famProducts.length,
      waterproofCount: famProducts.filter(isProductWaterproof).length,
      unsealedCount: famProducts.filter((x) => !isProductWaterproof(x)).length,
      seriesList,
    });
  }

  families.sort((a, b) => {
    const pa = FAMILY_SORT_PRIORITY[a.family] ?? 50;
    const pb = FAMILY_SORT_PRIORITY[b.family] ?? 50;
    if (pa !== pb) return pa - pb;
    return b.count - a.count;
  });

  return families;
}

export interface SetComponentCandidate {
  product: Product;
  roleLabel: string;
  role: ConnectorRole;
  perSetMultiplier: number; // e.g., 1 for housings/clamps, positions for contacts
  defaultSelected: boolean;
}

export function assembleMatingSet(
  products: Product[],
  options: {
    series: string;
    positions: number;
    waterproof: boolean;
  }
): SetComponentCandidate[] {
  const { series, positions, waterproof } = options;

  // 1. Primary mating housings (Plug, Cap, PCB) matching series + positions + waterproof
  const primaryMatches = products.filter(
    (p) =>
      p.category !== '액서서리' &&
      p.series === series &&
      getProductPositions(p) === positions &&
      isProductWaterproof(p) === waterproof
  );

  const matchedShellSizes = new Set(primaryMatches.map(getProductShellSize).filter(Boolean));
  const byPn = new Map(products.map((p) => [p.partNumber, p]));
  const items: SetComponentCandidate[] = [];
  const addedPns = new Set<string>();

  const pushUnique = (
    product: Product | undefined,
    roleLabel: string,
    perSetMultiplier: number,
    defaultSelected: boolean
  ) => {
    if (!product || addedPns.has(product.partNumber)) return;
    addedPns.add(product.partNumber);
    items.push({
      product,
      roleLabel,
      role: inferConnectorRole(product),
      perSetMultiplier,
      defaultSelected,
    });
  };

  // Order housings cleanly: Plug -> Cap (Receptacle) -> PCB Mount
  const plugs = primaryMatches.filter((p) => p.category === 'Plug');
  const caps = primaryMatches.filter((p) => p.category === 'Cap');
  const pcbs = primaryMatches.filter((p) => p.category === 'PCB');

  // If a series has multiple plugs/caps (e.g. One-Piece & Two-Piece Series 5), default-select the first pair
  plugs.forEach((p, i) => pushUnique(p, i === 0 ? '플러그 하우징 (Plug)' : '플러그 하우징 (대체 옵션)', 1, i === 0));
  caps.forEach((p, i) => pushUnique(p, i === 0 ? '리셉터클 / 캡 하우징 (Cap)' : '리셉터클 / 캡 (대체 옵션)', 1, i === 0));
  pcbs.forEach((p) => pushUnique(p, 'PCB 마운트 헤더 (선택)', 1, caps.length === 0));

  const accessories = products.filter((p) => p.category === '액서서리');
  const isCpcLike = series.toLowerCase().includes('cpc');

  // 2. Shell-matched Cable Clamps, Sealing Caps & Wire Entry Seal Kits
  if (isCpcLike) {
    for (const acc of accessories) {
      const role = inferConnectorRole(acc);
      const accShell = getProductShellSize(acc);
      const accPos = getProductPositions(acc);

      if (role === 'clamp' && accShell && matchedShellSizes.has(accShell)) {
        if (series === 'Mini CPC') continue;
        // Prefer metal clamp for Metal-Shell, plastic clamp for standard/sealed CPC
        const isMetalSeries = series.includes('Metal-Shell');
        const isMetalClamp = acc.series.includes('Metal-Shell');
        if (isMetalSeries === isMetalClamp) {
          pushUnique(acc, `전용 케이블 클램프 (${accShell})`, 1, true);
        }
      } else if (role === 'sealing-cap' && accShell && matchedShellSizes.has(accShell)) {
        if (series === 'Mini CPC') continue;
        const isMetalSeries = series.includes('Metal-Shell');
        const isMetalCap = acc.series.includes('Metal-Shell');
        if (isMetalSeries === isMetalCap) {
          pushUnique(acc, `전용 보호캡 (${accShell} · 선택)`, 1, waterproof);
        }
      } else if (role === 'seal-plug' && acc.series === series && (accPos === 0 || accPos === positions)) {
        pushUnique(acc, '전용 와이어 방수 씰 키트 (Two-Piece용)', 1, true);
      }
    }
    // MIL-C-5015 Style CPC uses standard Shell 17 cable clamp 206070-8 (Catalog p.64)
    if (series === 'MIL-C-5015 Style CPC') {
      pushUnique(byPn.get('206070-8'), 'MIL-C-5015 전용 케이블 클램프 (Standard)', 1, true);
    }
  }

  // 3. Exact Series-Matched Crimp Contacts (Pin + Socket) from TE CPC Catalog
  if (series === 'CPC Series 1' || series === 'Metal-Shell CPC (Series 1)') {
    const cnt = Math.max(1, positions);
    pushUnique(byPn.get('1-66361-4'), `Type III+ 금도금 핀 단자 (셋트당 ${cnt}개)`, cnt, true);
    pushUnique(byPn.get('1-66360-4'), `Type III+ 금도금 소켓 단자 (셋트당 ${cnt}개)`, cnt, true);
  } else if (series === 'CPC Series 2') {
    const cnt = Math.max(1, positions);
    pushUnique(byPn.get('66506-9'), `Size 20 DF 금도금 핀 단자 (셋트당 ${cnt}개)`, cnt, true);
    pushUnique(byPn.get('66504-9'), `Size 20 DF 금도금 소켓 단자 (셋트당 ${cnt}개)`, cnt, true);
  } else if (series === 'CPC Series 3' || series === 'Metal-Shell CPC (Series 3)') {
    const cnt = Math.max(1, positions);
    pushUnique(byPn.get('66261-2'), `Type XII 25A 파워 핀 단자 (셋트당 ${cnt}개)`, cnt, true);
    pushUnique(byPn.get('66740-6'), `Type XII 25A 파워 소켓 단자 (셋트당 ${cnt}개)`, cnt, true);
  } else if (series === 'CPC Series 4') {
    // Shell 23-16M: 4 Power (Type XII) + 12 Signal (Type III+)
    pushUnique(byPn.get('66261-2'), 'Type XII 파워 핀 단자 (셋트당 4개)', 4, true);
    pushUnique(byPn.get('66740-6'), 'Type XII 파워 소켓 단자 (셋트당 4개)', 4, true);
    pushUnique(byPn.get('1-66361-4'), 'Type III+ 신호 핀 단자 (셋트당 12개)', 12, true);
    pushUnique(byPn.get('1-66360-4'), 'Type III+ 신호 소켓 단자 (셋트당 12개)', 12, true);
  } else if (series === 'CPC Series 5') {
    // Series 5 Reverse Mate (Catalog p.48): .125 POWERBAND Contacts (10-8 AWG default, 14-12 AWG optional)
    const cnt = Math.max(1, positions);
    pushUnique(byPn.get('213841-3'), `.125 POWERBAND 핀 단자 10–8 AWG (플러그용 · 셋트당 ${cnt}개)`, cnt, true);
    pushUnique(byPn.get('213843-3'), `.125 POWERBAND 소켓 단자 10–8 AWG (리셉터클용 · 셋트당 ${cnt}개)`, cnt, true);
    pushUnique(byPn.get('213845-3'), `.125 POWERBAND 핀 단자 14–12 AWG (선택 · 셋트당 ${cnt}개)`, cnt, false);
    pushUnique(byPn.get('213847-3'), `.125 POWERBAND 소켓 단자 14–12 AWG (선택 · 셋트당 ${cnt}개)`, cnt, false);
  } else if (series === 'CPC Series 6') {
    // Series 6 Mixed: 2 Power (.125 POWERBAND) + (positions - 2) Signal (Type III+)
    const sigCnt = Math.max(1, positions - 2);
    pushUnique(byPn.get('213841-3'), '.125 POWERBAND 전원 핀 단자 (셋트당 2개)', 2, true);
    pushUnique(byPn.get('213843-3'), '.125 POWERBAND 전원 소켓 단자 (셋트당 2개)', 2, true);
    pushUnique(byPn.get('1-66361-4'), `Type III+ 신호 핀 단자 (셋트당 ${sigCnt}개)`, sigCnt, true);
    pushUnique(byPn.get('1-66360-4'), `Type III+ 신호 소켓 단자 (셋트당 ${sigCnt}개)`, sigCnt, true);
  } else if (series === 'Mini CPC') {
    const cnt = Math.max(1, positions);
    pushUnique(byPn.get('770987-1'), `Mini CPC 전용 핀 단자 (리셉터클용 · 셋트당 ${cnt}개)`, cnt, true);
    pushUnique(byPn.get('770988-1'), `Mini CPC 전용 소켓 단자 (플러그용 · 셋트당 ${cnt}개)`, cnt, true);
  } else if (series === 'MIL-C-5015 Style CPC') {
    const cnt = Math.max(1, positions);
    pushUnique(byPn.get('213603-6'), `MIL-C-5015 연장형 핀 단자 (플러그용 · 셋트당 ${cnt}개)`, cnt, true);
    pushUnique(byPn.get('66601-9'), `Type III+ 소켓 단자 (리셉터클용 · 셋트당 ${cnt}개)`, cnt, true);
  } else {
    // Non-CPC TE series (Universal MATE-N-LOK, Dynamic D-3000, AMPSEAL)
    for (const acc of accessories) {
      if (acc.series !== series) continue;
      const role = inferConnectorRole(acc);
      const accPos = getProductPositions(acc);
      if (role === 'pin-contact' || role === 'socket-contact') {
        const cnt = Math.max(1, positions);
        pushUnique(acc, `전용 크림프 콘택트 단자 (셋트당 ${cnt}개)`, cnt, true);
      } else if (role === 'backshell' && (accPos === 0 || accPos === positions)) {
        pushUnique(acc, '스트레인 릴리프 백쉘 (선택)', 2, false);
      } else if (role === 'seal-plug') {
        pushUnique(acc, '미사용 캐비티 씰링 플러그 (선택)', 2, false);
      }
    }
  }

  return items;
}
