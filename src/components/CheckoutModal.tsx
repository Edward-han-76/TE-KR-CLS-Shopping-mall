import { CheckCircle2, Copy, Mail, Send, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useMember } from '../context/MemberContext';
import type { OrderRecord, Product } from '../types';
import {
  calculateOrderTotals,
  formatBusinessNumber,
  formatKrw,
  formatPhoneNumber,
  getAppliedUnitPrice,
} from '../utils/pricing';
import { MemberRegistrationForm } from './MemberAuthModal';

export interface CheckoutBundleItem {
  product: Product;
  quantity: number;
  roleLabel?: string;
}

interface CheckoutModalProps {
  product?: Product;
  initialQuantity?: number;
  bundleItems?: CheckoutBundleItem[];
  bundleLabel?: string;
  onOrderSuccess?: (order: OrderRecord) => void;
  onClose: () => void;
}

export function CheckoutModal({
  product,
  initialQuantity = 1,
  bundleItems,
  bundleLabel,
  onOrderSuccess,
  onClose,
}: CheckoutModalProps) {
  const {
    authReady,
    memberProfile,
    memberLoading,
    isRegisteredActiveMember,
    saveMemberOrder,
  } = useMember();
  const isBundleMode = Array.isArray(bundleItems) && bundleItems.length > 0;

  const [quantity, setQuantity] = useState<number>(
    product ? Math.max(initialQuantity, product.moq) : 1
  );
  const [lineQtys, setLineQtys] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    if (bundleItems) {
      for (const item of bundleItems) {
        map[item.product.partNumber] = Math.max(item.quantity, item.product.moq);
      }
    }
    return map;
  });

  const [buyerName, setBuyerName] = useState('');
  const [phone, setPhone] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [address, setAddress] = useState('');
  const [addressDetail, setAddressDetail] = useState('');
  const [deliveryMemo, setDeliveryMemo] = useState('');

  const [issueTaxInvoice, setIssueTaxInvoice] = useState(true);
  const [companyName, setCompanyName] = useState('');
  const [businessNumber, setBusinessNumber] = useState('');
  const [ceoName, setCeoName] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [businessItem, setBusinessItem] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [sameAsShipping, setSameAsShipping] = useState(true);
  const [taxEmail, setTaxEmail] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<OrderRecord | null>(null);
  const [copied, setCopied] = useState(false);

  // Auto-fill checkout fields from saved member profile
  useEffect(() => {
    if (!memberProfile) return;
    setBuyerName((prev) => prev || memberProfile.name);
    setPhone((prev) => prev || memberProfile.phone);
    setPostalCode((prev) => prev || memberProfile.postalCode);
    setAddress((prev) => prev || memberProfile.address);
    setAddressDetail((prev) => prev || memberProfile.addressDetail);
    setCompanyName((prev) => prev || memberProfile.companyName);
    setBusinessNumber((prev) => prev || memberProfile.businessNumber);
    setCeoName((prev) => prev || memberProfile.ceoName);
    setBusinessType((prev) => prev || memberProfile.businessType);
    setBusinessItem((prev) => prev || memberProfile.businessItem);
    setTaxEmail((prev) => prev || memberProfile.taxEmail || memberProfile.email);
  }, [memberProfile]);

  // Calculate live totals for single or bundle checkout
  const computedBundleLines = isBundleMode
    ? bundleItems!.map((item) => {
        const rawQty = lineQtys[item.product.partNumber] ?? item.quantity;
        const effectiveQty = Math.max(rawQty, item.product.moq);
        const unitPrice = getAppliedUnitPrice(item.product, effectiveQty);
        return {
          ...item,
          rawQty,
          effectiveQty,
          unitPrice,
          supplyAmount: unitPrice * effectiveQty,
        };
      })
    : [];

  const singleUnitPrice = product
    ? getAppliedUnitPrice(product, Math.max(quantity, product.moq))
    : 0;
  const singleTotals = product
    ? calculateOrderTotals(singleUnitPrice, Math.max(quantity, product.moq))
    : { supplyAmount: 0, vatAmount: 0, shippingFee: 0, totalAmount: 0 };

  const bundleSupply = computedBundleLines.reduce((sum, l) => sum + l.supplyAmount, 0);
  const bundleVat = Math.round(bundleSupply * 0.1);
  const bundleShipping = bundleSupply >= 100000 ? 0 : 3000;
  const bundleTotal = bundleSupply + bundleVat + bundleShipping;
  const bundleTotalQty = computedBundleLines.reduce((sum, l) => sum + l.effectiveQty, 0);

  const totals = isBundleMode
    ? {
        supplyAmount: bundleSupply,
        vatAmount: bundleVat,
        shippingFee: bundleShipping,
        totalAmount: bundleTotal,
      }
    : singleTotals;

  const effectiveBizAddress = sameAsShipping
    ? `${postalCode ? `(${postalCode}) ` : ''}${address} ${addressDetail}`.trim()
    : businessAddress;

  const requesterPreview =
    (issueTaxInvoice && companyName.trim()) || buyerName.trim() || '주문자명';

  const previewSubject = isBundleMode
    ? `[TE-PARTS 셋트구매요청] ${bundleLabel || computedBundleLines[0]?.product.series || '커넥터 셋트'} (총 ${computedBundleLines.length}종 / ${bundleTotalQty.toLocaleString('ko-KR')}개) - ${requesterPreview} [자동부여]`
    : `[TE-PARTS 구매요청] ${product?.partNumber ?? ''} (${Math.max(quantity, product?.moq ?? 1).toLocaleString('ko-KR')}개) - ${requesterPreview} [자동부여]`;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (isBundleMode) {
      for (const line of computedBundleLines) {
        if (line.rawQty < line.product.moq) {
          setErrorMsg(
            `${line.product.partNumber}의 최소 구매 수량(${line.product.moq.toLocaleString('ko-KR')}개) 이상으로 입력해 주세요.`
          );
          return;
        }
      }
    } else if (product && quantity < product.moq) {
      setErrorMsg(
        `최소 구매 수량(${product.moq.toLocaleString('ko-KR')}개) 이상으로 입력해 주세요.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = isBundleMode
        ? {
            partNumber: computedBundleLines[0].product.partNumber,
            quantity: bundleTotalQty,
            bundleLabel,
            items: computedBundleLines.map((l) => ({
              partNumber: l.product.partNumber,
              quantity: l.rawQty,
            })),
            buyerName,
            phone,
            postalCode,
            address,
            addressDetail,
            deliveryMemo,
            taxInvoice: {
              issueTaxInvoice,
              companyName,
              businessNumber,
              ceoName,
              businessType,
              businessItem,
              businessAddress: effectiveBizAddress,
              taxEmail,
            },
          }
        : {
            partNumber: product?.partNumber ?? '',
            quantity,
            buyerName,
            phone,
            postalCode,
            address,
            addressDetail,
            deliveryMemo,
            taxInvoice: {
              issueTaxInvoice,
              companyName,
              businessNumber,
              ceoName,
              businessType,
              businessItem,
              businessAddress: effectiveBizAddress,
              taxEmail,
            },
          };

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { order?: OrderRecord; error?: string };
      if (!res.ok || !data.order) {
        setErrorMsg(data.error || '구매 요청 처리 중 오류가 발생했습니다.');
        return;
      }

      // Persist order history in Firestore for the registered member
      const roleMap: Record<string, string> = {};
      if (bundleItems) {
        for (const item of bundleItems) {
          if (item.roleLabel) {
            roleMap[item.product.partNumber] = item.roleLabel;
          }
        }
      }
      await saveMemberOrder(data.order, roleMap);
      onOrderSuccess?.(data.order);
      setCompletedOrder(data.order);
    } catch {
      setErrorMsg('서버 연결 또는 주문 이력 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyEmail() {
    if (!completedOrder) return;
    const text = `수신: ${completedOrder.emailRecipient}\n제목: ${completedOrder.emailSubject}\n\n${completedOrder.emailBody}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function buildMailtoHref(order: OrderRecord): string {
    const subject = encodeURIComponent(order.emailSubject);
    const body = encodeURIComponent(order.emailBody);
    return `mailto:${order.emailRecipient}?subject=${subject}&body=${body}`;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
          <div>
            <h2 id="checkout-modal-title" className="text-lg font-semibold text-slate-900">
              {completedOrder
                ? '구매 요청 접수 및 이메일 정리 완료'
                : isBundleMode
                ? '커넥터 셋트 일괄 구매 및 전자세금계산서 입력'
                : '구매 신청 및 전자세금계산서 정보 입력'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              구매 버튼 클릭 시 정해진 제목 및 양식으로{' '}
              <span className="font-mono text-slate-700">neomeno@gmail.com</span> 으로 접수됩니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="창 닫기"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="overflow-y-auto p-6">
          {!completedOrder && (!authReady || memberLoading) ? (
            <div className="py-12 text-center text-sm text-slate-500">
              회원 가입 상태를 확인하는 중입니다...
            </div>
          ) : !completedOrder && memberProfile?.status === 'suspended' ? (
            <div className="py-10 text-center space-y-3">
              <div className="text-base font-bold text-slate-900">
                계정이 일시 정지 상태입니다
              </div>
              <p className="text-xs text-slate-600">
                주문을 진행하시려면 관리자에게 문의해 주세요 (neomeno@gmail.com).
              </p>
            </div>
          ) : !completedOrder && !isRegisteredActiveMember ? (
            <div className="space-y-5">
              <div className="p-4 bg-orange-50/70 border border-orange-200 rounded-md space-y-1">
                <div className="text-sm font-bold text-slate-900">
                  간편 회원 가입 후 주문을 진행해 주세요
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  가입 완료 즉시 현재 선택하신 품목의 주문서로 자동 이어지며, 이후 주문 이력과 장바구니를 편리하게 관리하실 수 있습니다.
                </p>
              </div>
              <MemberRegistrationForm compact submitLabel="가입 완료하고 주문서로 이동" />
            </div>
          ) : completedOrder ? (
            <div className="space-y-6">
              <div className="p-5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex items-center gap-2 text-slate-900 font-semibold">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>주문번호 {completedOrder.orderId} 접수 완료</span>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {completedOrder.emailDispatchMessage}
                </p>
                <div className="text-xs text-slate-500 pt-1 flex flex-wrap gap-x-3 gap-y-1">
                  <span>수신 이메일: {completedOrder.emailRecipient}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    발송 상태:{' '}
                    {completedOrder.emailDispatchStatus === 'sent'
                      ? 'SMTP 자동 발송 완료'
                      : completedOrder.emailDispatchStatus === 'queued_no_smtp'
                      ? '접수 완료 (SMTP 미설정 — 아래 버튼으로 즉시 메일 발송 가능)'
                      : '접수 완료 (수동 재발송 필요)'}
                  </span>
                </div>
              </div>

              {/* Exact Formatted Email Subject & Body */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="text-sm font-semibold text-slate-900">발송 이메일 형식 확인</h3>
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copied ? '복사 완료' : '전체 내용 복사'}</span>
                  </button>
                </div>

                <div className="border border-slate-200 rounded-md overflow-hidden text-sm">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                    <span className="text-xs font-medium text-slate-500 w-16 shrink-0">받는 사람</span>
                    <span className="font-mono text-slate-900">{completedOrder.emailRecipient}</span>
                  </div>
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                    <span className="text-xs font-medium text-slate-500 w-16 shrink-0">이메일 제목</span>
                    <span className="font-medium text-slate-900 break-all">
                      {completedOrder.emailSubject}
                    </span>
                  </div>
                  <pre className="p-4 bg-white text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed overflow-x-auto">
                    {completedOrder.emailBody}
                  </pre>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-2 border-t border-slate-200">
                <a
                  href={buildMailtoHref(completedOrder)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                >
                  <Mail className="w-4 h-4" />
                  <span>메일 앱으로 neomeno@gmail.com 발송</span>
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 text-sm font-medium text-white bg-[#E95B1C] hover:bg-[#D14A10] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  확인 및 닫기
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              {errorMsg && (
                <div className="p-3.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md">
                  {errorMsg}
                </div>
              )}

              {/* 1. Order Product(s) & Quantity Summary */}
              {isBundleMode ? (
                <section className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                    <div>
                      <div className="text-xs font-semibold text-[#E95B1C]">셋트 일괄 구매 내역</div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">
                        {bundleLabel || '선택된 커넥터 셋트'} ({computedBundleLines.length}종)
                      </div>
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      총 수량 <span className="font-mono font-semibold text-slate-900">{bundleTotalQty.toLocaleString('ko-KR')} EA</span>
                    </div>
                  </div>

                  <div className="overflow-x-auto bg-white border border-slate-200 rounded-md">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-medium">구성 / 품번</th>
                          <th className="px-3 py-2 font-medium text-right">수량</th>
                          <th className="px-3 py-2 font-medium text-right">적용 단가</th>
                          <th className="px-3 py-2 font-medium text-right">공급가액</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {computedBundleLines.map((line) => (
                          <tr key={line.product.partNumber}>
                            <td className="px-3 py-2">
                              <div className="font-mono font-semibold text-slate-900">
                                {line.product.partNumber}{' '}
                                <span className="font-sans font-normal text-[#E95B1C]">
                                  [{line.product.category}]
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                                {line.roleLabel || line.product.name}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              <input
                                type="number"
                                min={line.product.moq}
                                value={line.rawQty}
                                onChange={(e) =>
                                  setLineQtys((prev) => ({
                                    ...prev,
                                    [line.product.partNumber]: Math.max(0, Number(e.target.value)),
                                  }))
                                }
                                aria-label={`${line.product.partNumber} 수량`}
                                className="w-20 px-2 py-1 text-right font-mono text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#E95B1C]"
                              />
                              <span className="ml-1 text-[11px] text-slate-500">개</span>
                            </td>
                            <td className="px-3 py-2 font-mono text-right text-slate-700 whitespace-nowrap">
                              {formatKrw(line.unitPrice)}
                            </td>
                            <td className="px-3 py-2 font-mono text-right font-semibold text-slate-900 whitespace-nowrap">
                              {formatKrw(line.supplyAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="text-sm space-y-1 text-right tabular-nums pt-1">
                    <div className="text-xs text-slate-600">
                      총 공급가액 {formatKrw(totals.supplyAmount)} + VAT {formatKrw(totals.vatAmount)} + 배송비{' '}
                      {totals.shippingFee === 0 ? '무료' : formatKrw(totals.shippingFee)}
                    </div>
                    <div className="text-base font-bold text-slate-900">
                      셋트 총 합계:{' '}
                      <span className="text-[#E95B1C] font-mono">{formatKrw(totals.totalAmount)}</span>
                    </div>
                  </div>
                </section>
              ) : product ? (
                <section className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
                    <div>
                      <div className="text-xs text-slate-500 font-mono">
                        {product.category} · {product.partNumber}
                      </div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">{product.name}</div>
                    </div>
                    <div className="text-xs text-slate-500 whitespace-nowrap">
                      최소 구매 수량:{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {product.moq.toLocaleString('ko-KR')}개
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                    <div>
                      <label htmlFor="checkout-qty" className="block text-xs font-medium text-slate-700 mb-1.5">
                        구매 수량 (개) *
                      </label>
                      <input
                        id="checkout-qty"
                        type="number"
                        min={product.moq}
                        step={1}
                        required
                        value={quantity}
                        onChange={(e) => setQuantity(Math.max(0, Number(e.target.value)))}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                      />
                    </div>
                    <div className="text-sm space-y-1 text-right tabular-nums">
                      <div className="text-xs text-slate-600">
                        적용 단가:{' '}
                        <span className="font-mono font-semibold text-slate-900">
                          {formatKrw(singleUnitPrice)}
                        </span>{' '}
                        / 개
                      </div>
                      <div className="text-xs text-slate-600">
                        공급가액 {formatKrw(totals.supplyAmount)} + VAT {formatKrw(totals.vatAmount)} + 배송비{' '}
                        {totals.shippingFee === 0 ? '무료' : formatKrw(totals.shippingFee)}
                      </div>
                      <div className="text-base font-bold text-slate-900">
                        총 합계:{' '}
                        <span className="text-[#E95B1C] font-mono">{formatKrw(totals.totalAmount)}</span>
                      </div>
                    </div>
                  </div>
                </section>
              ) : null}

              {/* 2. Shipping & Contact Information */}
              <section className="space-y-4">
                <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
                  배송 및 연락처 정보
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="buyer-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                      주문자 / 담당자명 *
                    </label>
                    <input
                      id="buyer-name"
                      type="text"
                      required
                      placeholder="홍길동"
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                    />
                  </div>
                  <div>
                    <label htmlFor="buyer-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                      연락처 *
                    </label>
                    <input
                      id="buyer-phone"
                      type="tel"
                      required
                      placeholder="010-1234-5678"
                      value={phone}
                      onChange={(e) => setPhone(formatPhoneNumber(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="postal-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                      우편번호
                    </label>
                    <input
                      id="postal-code"
                      type="text"
                      placeholder="08504"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="shipping-address" className="block text-xs font-medium text-slate-700 mb-1.5">
                      배송 기본 주소 *
                    </label>
                    <input
                      id="shipping-address"
                      type="text"
                      required
                      placeholder="서울특별시 금천구 가산디지털1로 123"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="shipping-detail" className="block text-xs font-medium text-slate-700 mb-1.5">
                      상세 주소
                    </label>
                    <input
                      id="shipping-detail"
                      type="text"
                      placeholder="에이스테크노타워 501호"
                      value={addressDetail}
                      onChange={(e) => setAddressDetail(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                    />
                  </div>
                  <div>
                    <label htmlFor="delivery-memo" className="block text-xs font-medium text-slate-700 mb-1.5">
                      배송 및 주문 요청사항
                    </label>
                    <input
                      id="delivery-memo"
                      type="text"
                      placeholder="예: 성적서 동봉 요청, 납기 확인 요망"
                      value={deliveryMemo}
                      onChange={(e) => setDeliveryMemo(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                    />
                  </div>
                </div>
              </section>

              {/* 3. Electronic Tax Invoice Information */}
              <section className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">전자세금계산서 발행 정보</h3>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={issueTaxInvoice}
                      onChange={(e) => setIssueTaxInvoice(e.target.checked)}
                      className="rounded border-slate-300 accent-[#E95B1C]"
                    />
                    <span>전자세금계산서 발행 신청</span>
                  </label>
                </div>

                {issueTaxInvoice && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label htmlFor="tax-company" className="block text-xs font-medium text-slate-700 mb-1.5">
                          상호 (법인명) *
                        </label>
                        <input
                          id="tax-company"
                          type="text"
                          required={issueTaxInvoice}
                          placeholder="(주)한국테크놀로지"
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                        />
                      </div>
                      <div>
                        <label htmlFor="tax-biznum" className="block text-xs font-medium text-slate-700 mb-1.5">
                          사업자등록번호 *
                        </label>
                        <input
                          id="tax-biznum"
                          type="text"
                          required={issueTaxInvoice}
                          placeholder="123-45-67890"
                          value={businessNumber}
                          onChange={(e) => setBusinessNumber(formatBusinessNumber(e.target.value))}
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                        />
                      </div>
                      <div>
                        <label htmlFor="tax-ceo" className="block text-xs font-medium text-slate-700 mb-1.5">
                          대표자명 *
                        </label>
                        <input
                          id="tax-ceo"
                          type="text"
                          required={issueTaxInvoice}
                          placeholder="김철수"
                          value={ceoName}
                          onChange={(e) => setCeoName(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label htmlFor="tax-type" className="block text-xs font-medium text-slate-700 mb-1.5">
                          업태
                        </label>
                        <input
                          id="tax-type"
                          type="text"
                          placeholder="제조업"
                          value={businessType}
                          onChange={(e) => setBusinessType(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                        />
                      </div>
                      <div>
                        <label htmlFor="tax-item" className="block text-xs font-medium text-slate-700 mb-1.5">
                          종목
                        </label>
                        <input
                          id="tax-item"
                          type="text"
                          placeholder="전자부품 제조"
                          value={businessItem}
                          onChange={(e) => setBusinessItem(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                        />
                      </div>
                      <div>
                        <label htmlFor="tax-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                          세금계산서 수신 이메일 *
                        </label>
                        <input
                          id="tax-email"
                          type="email"
                          required={issueTaxInvoice}
                          placeholder="tax@company.co.kr"
                          value={taxEmail}
                          onChange={(e) => setTaxEmail(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="tax-address" className="block text-xs font-medium text-slate-700">
                          사업장 소재지 주소
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={sameAsShipping}
                            onChange={(e) => setSameAsShipping(e.target.checked)}
                            className="rounded border-slate-300 accent-[#E95B1C]"
                          />
                          <span>배송지와 동일</span>
                        </label>
                      </div>
                      <input
                        id="tax-address"
                        type="text"
                        disabled={sameAsShipping}
                        value={effectiveBizAddress}
                        onChange={(e) => setBusinessAddress(e.target.value)}
                        placeholder="사업자등록증 상의 사업장 주소를 입력하세요"
                        className="w-full px-3 py-2 text-sm bg-white disabled:bg-slate-50 disabled:text-slate-500 border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                      />
                    </div>
                  </div>
                )}
              </section>

              {/* Email Format Preview Line */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-600 space-y-1">
                <div className="font-medium text-slate-800">
                  발송 예정 이메일 제목 형식 (수신: neomeno@gmail.com)
                </div>
                <div className="font-mono text-slate-700 break-all">{previewSubject}</div>
              </div>

              {/* Submit Actions */}
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? '구매 요청 발송 중...' : '구매 요청 및 이메일 발송'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
