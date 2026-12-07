import type { PriceTier, Product } from '../types';

export function getSortedTiers(tiers: PriceTier[]): PriceTier[] {
  return [...tiers].sort((a, b) => a.minQty - b.minQty);
}

export function getAppliedTierIndex(tiers: PriceTier[], quantity: number): number {
  const sorted = getSortedTiers(tiers);
  if (sorted.length === 0) return -1;
  let activeIdx = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (quantity >= sorted[i].minQty) {
      activeIdx = i;
    }
  }
  return activeIdx;
}

export function getAppliedUnitPrice(product: Product, quantity: number): number {
  const sorted = getSortedTiers(product.priceTiers);
  if (sorted.length === 0) return 0;
  const idx = getAppliedTierIndex(sorted, quantity);
  return sorted[Math.max(0, idx)].unitPrice;
}

export function getBaseUnitPrice(product: Product): number {
  const sorted = getSortedTiers(product.priceTiers);
  return sorted.length > 0 ? sorted[0].unitPrice : 0;
}

export function getLowestUnitPrice(product: Product): number {
  const sorted = getSortedTiers(product.priceTiers);
  return sorted.length > 0 ? sorted[sorted.length - 1].unitPrice : 0;
}

export function formatKrw(amount: number): string {
  return `${Math.round(amount).toLocaleString('ko-KR')}원`;
}

export function formatBusinessNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
}

export function formatPhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.startsWith('02')) {
    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    if (digits.length <= 9) return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 10)}`;
  }
  if (digits.length <= 3) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
}

export function isSafeTeUrl(url: string): boolean {
  if (
    url.startsWith('/assets/aistudio/') &&
    !url.includes('..') &&
    /^\/assets\/aistudio\/[A-Za-z0-9._/%#=-]+$/.test(url)
  ) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname.endsWith('te.com');
  } catch {
    return false;
  }
}

export function calculateOrderTotals(unitPrice: number, quantity: number) {
  const supplyAmount = unitPrice * quantity;
  const vatAmount = Math.round(supplyAmount * 0.1);
  const shippingFee = supplyAmount >= 100000 ? 0 : 3000;
  const totalAmount = supplyAmount + vatAmount + shippingFee;
  return { supplyAmount, vatAmount, shippingFee, totalAmount };
}
