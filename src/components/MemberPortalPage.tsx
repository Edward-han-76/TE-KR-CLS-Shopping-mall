import {
  ChevronDown,
  ChevronUp,
  ClipboardList,
  LogOut,
  Minus,
  Plus,
  RotateCcw,
  Save,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  User,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  MEMBER_ORDER_STATUSES,
  useMember,
  type MemberOrderRecord,
  type MemberOrderStatus,
} from '../context/MemberContext';
import type { Product } from '../types';
import {
  formatBusinessNumber,
  formatKrw,
  formatPhoneNumber,
  getAppliedUnitPrice,
} from '../utils/pricing';
import { CheckoutModal, type CheckoutBundleItem } from './CheckoutModal';
import { MemberRegistrationForm } from './MemberAuthModal';
import { ProductImage } from './ProductImage';

export type MemberPortalTab = 'cart' | 'orders' | 'profile';

interface MemberPortalPageProps {
  products: Product[];
  initialTab?: MemberPortalTab;
  onSelectProduct: (partNumber: string) => void;
  onBrowseCatalog: () => void;
}

const STATUS_STYLE: Record<MemberOrderStatus, string> = {
  접수완료: 'text-[#E95B1C] font-semibold',
  확인중: 'text-blue-700 font-semibold',
  출고완료: 'text-emerald-700 font-semibold',
  취소요청: 'text-amber-700 font-semibold',
  취소완료: 'text-slate-500 font-medium line-through',
};

export function MemberPortalPage({
  products,
  initialTab = 'cart',
  onSelectProduct,
  onBrowseCatalog,
}: MemberPortalPageProps) {
  const {
    authReady,
    firebaseUser,
    isEmailVerified,
    memberProfile,
    memberLoading,
    cartItems,
    memberOrders,
    signOutMember,
    updateMemberProfile,
    updateCartItemQty,
    removeCartItem,
    removeCartItems,
    clearCart,
    addManyToCart,
    requestCancelMemberOrder,
  } = useMember();

  const [activeTab, setActiveTab] = useState<MemberPortalTab>(initialTab);
  const [selectedCartPns, setSelectedCartPns] = useState<Record<string, boolean>>({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [confirmClearCart, setConfirmClearCart] = useState(false);

  // Order history state
  const [statusFilter, setStatusFilter] = useState<'ALL' | MemberOrderStatus>('ALL');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancelingId, setCancelingId] = useState<string | null>(null);

  // Profile form state
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profCompany, setProfCompany] = useState('');
  const [profBizNum, setProfBizNum] = useState('');
  const [profCeo, setProfCeo] = useState('');
  const [profBizType, setProfBizType] = useState('');
  const [profBizItem, setProfBizItem] = useState('');
  const [profTaxEmail, setProfTaxEmail] = useState('');
  const [profPostal, setProfPostal] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profAddressDetail, setProfAddressDetail] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Sync profile form when memberProfile loads
  useEffect(() => {
    if (!memberProfile) return;
    setProfName(memberProfile.name);
    setProfPhone(memberProfile.phone);
    setProfCompany(memberProfile.companyName);
    setProfBizNum(memberProfile.businessNumber);
    setProfCeo(memberProfile.ceoName);
    setProfBizType(memberProfile.businessType);
    setProfBizItem(memberProfile.businessItem);
    setProfTaxEmail(memberProfile.taxEmail);
    setProfPostal(memberProfile.postalCode);
    setProfAddress(memberProfile.address);
    setProfAddressDetail(memberProfile.addressDetail);
  }, [memberProfile]);

  // Default all cart items to selected when cartItems change
  useEffect(() => {
    setSelectedCartPns((prev) => {
      const next: Record<string, boolean> = {};
      for (const item of cartItems) {
        next[item.partNumber] = prev[item.partNumber] ?? true;
      }
      return next;
    });
  }, [cartItems]);

  const productByPn = useMemo(
    () => new Map(products.map((p) => [p.partNumber, p])),
    [products]
  );

  const enrichedCart = useMemo(() => {
    return cartItems.map((item) => {
      const catalogProduct = productByPn.get(item.partNumber);
      const effectiveMoq = catalogProduct?.moq ?? item.moq;
      const effectiveQty = Math.max(item.quantity, effectiveMoq);
      const liveUnitPrice = catalogProduct
        ? getAppliedUnitPrice(catalogProduct, effectiveQty)
        : item.unitPrice;
      const supplyAmount = liveUnitPrice * effectiveQty;
      return {
        ...item,
        catalogProduct,
        effectiveMoq,
        effectiveQty,
        liveUnitPrice,
        supplyAmount,
      };
    });
  }, [cartItems, productByPn]);

  const selectedCartLines = useMemo(
    () => enrichedCart.filter((item) => selectedCartPns[item.partNumber]),
    [enrichedCart, selectedCartPns]
  );

  const cartBundleItems: CheckoutBundleItem[] = useMemo(() => {
    return selectedCartLines
      .filter((line) => Boolean(line.catalogProduct))
      .map((line) => ({
        product: line.catalogProduct!,
        quantity: line.effectiveQty,
        roleLabel: line.roleLabel || undefined,
      }));
  }, [selectedCartLines]);

  const cartSupply = selectedCartLines.reduce((sum, l) => sum + l.supplyAmount, 0);
  const cartVat = Math.round(cartSupply * 0.1);
  const cartShipping =
    selectedCartLines.length === 0 ? 0 : cartSupply >= 100000 ? 0 : 3000;
  const cartTotal = cartSupply + cartVat + cartShipping;

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'ALL') return memberOrders;
    return memberOrders.filter((o) => o.status === statusFilter);
  }, [memberOrders, statusFilter]);

  async function handleReorderToCart(order: MemberOrderRecord) {
    const requests = order.items
      .map((it) => {
        const prod = productByPn.get(it.partNumber);
        if (!prod) return null;
        return {
          product: prod,
          quantity: Math.max(prod.moq, it.quantity),
          roleLabel: it.roleLabel,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (requests.length > 0) {
      await addManyToCart(requests);
      setActiveTab('cart');
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!profName.trim() || !profPhone.trim()) return;
    setSavingProfile(true);
    try {
      await updateMemberProfile({
        name: profName.trim(),
        phone: profPhone.trim(),
        companyName: profCompany.trim(),
        businessNumber: profBizNum.trim(),
        ceoName: profCeo.trim(),
        businessType: profBizType.trim(),
        businessItem: profBizItem.trim(),
        taxEmail: profTaxEmail.trim(),
        postalCode: profPostal.trim(),
        address: profAddress.trim(),
        addressDetail: profAddressDetail.trim(),
      });
    } finally {
      setSavingProfile(false);
    }
  }

  if (!authReady || memberLoading) {
    return (
      <div className="max-w-[1280px] mx-auto px-6 py-20 text-center text-sm text-slate-500">
        회원 정보를 확인하고 있습니다...
      </div>
    );
  }

  // Gate: Not signed in OR unverified email OR not yet registered in /members/{uid}
  if (!firebaseUser || !isEmailVerified || !memberProfile) {
    return (
      <div className="max-w-xl mx-auto px-6 py-12">
        <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-slate-900">
              {!firebaseUser
                ? 'TE-PARTS 회원 가입 · 로그인'
                : !isEmailVerified
                ? '이메일 인증 대기 중'
                : '간편 회원 정보 입력 (마지막 단계)'}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              이메일 또는 Google 계정으로 간편하게 가입하시면 주문할 TE 품번을 장바구니에 저장하고, 주문 이력과 진행 상태를 언제든지 관리하실 수 있습니다.
            </p>
          </div>
          <MemberRegistrationForm />
        </div>
      </div>
    );
  }

  // Gate: Account suspended by admin
  if (memberProfile.status === 'suspended') {
    return (
      <div className="max-w-lg mx-auto px-6 py-16">
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h1 className="text-lg font-bold text-slate-900">계정 이용이 일시 제한되었습니다</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            관리자에 의해 회원 계정이 일시 정지 상태입니다. 이용 문의는{' '}
            <span className="font-mono text-slate-900">neomeno@gmail.com</span> 으로 연락해 주세요.
          </p>
          <button
            type="button"
            onClick={() => void signOutMember()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>로그아웃</span>
          </button>
        </div>
      </div>
    );
  }

  const allSelected =
    enrichedCart.length > 0 && enrichedCart.every((item) => Boolean(selectedCartPns[item.partNumber]));

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8 space-y-6">
      {/* Member Summary Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500 flex items-center flex-wrap gap-x-2 gap-y-0.5">
            <span className="font-mono">{memberProfile.email}</span>
            {memberProfile.companyName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-slate-700 font-medium">{memberProfile.companyName}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>장바구니 {cartItems.length}종</span>
            <span aria-hidden="true">·</span>
            <span>주문 이력 {memberOrders.length}건</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            {memberProfile.name}님 장바구니 · 주문 관리
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void signOutMember()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer self-start sm:self-auto"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>로그아웃</span>
        </button>
      </div>

      {/* Main 3-Tab Container */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex items-center border-b border-slate-200 bg-slate-50 overflow-x-auto">
          {(
            [
              {
                id: 'cart',
                label: `장바구니 (${cartItems.length})`,
                icon: ShoppingCart,
              },
              {
                id: 'orders',
                label: `주문 이력 (${memberOrders.length})`,
                icon: ClipboardList,
              },
              {
                id: 'profile',
                label: '가입 정보 · 세금계산서 기본값',
                icon: User,
              },
            ] as { id: MemberPortalTab; label: string; icon: typeof ShoppingCart }[]
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-6 py-4 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-white text-slate-900 border-[#E95B1C]'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-6">
          {/* ==================== TAB 1: SHOPPING CART ==================== */}
          {activeTab === 'cart' && (
            <div className="space-y-5">
              {enrichedCart.length === 0 ? (
                <div className="py-16 text-center space-y-4 border border-dashed border-slate-200 rounded-lg">
                  <ShoppingCart className="w-10 h-10 text-slate-300 mx-auto" />
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-slate-900">
                      장바구니에 담긴 품번이 없습니다
                    </div>
                    <p className="text-xs text-slate-500">
                      제품 상세 페이지나 CPC 셋트 구성기에서 필요한 품번을 장바구니에 담아 한 번에 주문해 보세요.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onBrowseCatalog}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] rounded-md transition-colors cursor-pointer"
                  >
                    <span>제품 카달로그 보러가기</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          const next: Record<string, boolean> = {};
                          for (const item of enrichedCart) {
                            next[item.partNumber] = checked;
                          }
                          setSelectedCartPns(next);
                        }}
                        className="w-4 h-4 rounded border-slate-300 accent-[#E95B1C]"
                      />
                      <span>
                        전체 선택 ({selectedCartLines.length} / {enrichedCart.length}종)
                      </span>
                    </label>

                    <div className="flex items-center gap-2">
                      {confirmClearCart ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmClearCart(false);
                              void clearCart();
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                          >
                            전체 비우기 확인
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearCart(false)}
                            className="px-3 py-1.5 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                          >
                            취소
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmClearCart(true)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs text-slate-600 hover:text-red-600 bg-slate-100 hover:bg-red-50 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>장바구니 비우기</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-md">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                        <tr>
                          <th className="px-3 py-3 w-10 text-center">선택</th>
                          <th className="px-3 py-3 font-medium">품번 / 제품명</th>
                          <th className="px-3 py-3 font-medium text-right">수량 (MOQ)</th>
                          <th className="px-3 py-3 font-medium text-right">적용 단가</th>
                          <th className="px-3 py-3 font-medium text-right">공급가액</th>
                          <th className="px-3 py-3 w-12 text-center">삭제</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 tabular-nums">
                        {enrichedCart.map((line) => {
                          const checked = Boolean(selectedCartPns[line.partNumber]);
                          return (
                            <tr
                              key={line.partNumber}
                              className={checked ? 'bg-white' : 'bg-slate-50/70 opacity-60'}
                            >
                              <td className="px-3 py-3 text-center">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setSelectedCartPns((prev) => ({
                                      ...prev,
                                      [line.partNumber]: e.target.checked,
                                    }))
                                  }
                                  aria-label={`${line.partNumber} 선택`}
                                  className="w-4 h-4 rounded border-slate-300 accent-[#E95B1C] cursor-pointer"
                                />
                              </td>
                              <td className="px-3 py-3">
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => onSelectProduct(line.partNumber)}
                                    className="w-12 h-12 rounded border border-slate-200 bg-white overflow-hidden shrink-0 cursor-pointer"
                                  >
                                    <ProductImage
                                      src={line.catalogProduct?.imageUrl || line.imageUrl}
                                      alt={line.productName}
                                      partNumber={line.partNumber}
                                      className="p-1"
                                    />
                                  </button>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 text-xs">
                                      <span className="font-semibold text-[#E95B1C]">
                                        {line.category}
                                      </span>
                                      <span aria-hidden="true" className="text-slate-300">
                                        ·
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => onSelectProduct(line.partNumber)}
                                        className="font-mono font-bold text-slate-900 hover:text-[#E95B1C] cursor-pointer"
                                      >
                                        {line.partNumber}
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onSelectProduct(line.partNumber)}
                                      className="text-xs text-slate-700 hover:text-slate-900 text-left line-clamp-1 cursor-pointer mt-0.5"
                                    >
                                      {line.catalogProduct?.name || line.productName}
                                    </button>
                                    <div className="text-[11px] text-slate-500">
                                      {line.series}
                                      {line.roleLabel ? ` · ${line.roleLabel}` : ''}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={line.effectiveQty <= line.effectiveMoq}
                                    onClick={() => {
                                      const nextQty = Math.max(
                                        line.effectiveMoq,
                                        line.effectiveQty - line.effectiveMoq
                                      );
                                      const nextPrice = line.catalogProduct
                                        ? getAppliedUnitPrice(line.catalogProduct, nextQty)
                                        : line.liveUnitPrice;
                                      void updateCartItemQty(line.partNumber, nextQty, nextPrice);
                                    }}
                                    aria-label="수량 감소"
                                    className="w-7 h-7 flex items-center justify-center bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <input
                                    type="number"
                                    min={line.effectiveMoq}
                                    defaultValue={line.effectiveQty}
                                    key={`${line.partNumber}-${line.effectiveQty}`}
                                    onBlur={(e) => {
                                      const parsed = Math.max(
                                        line.effectiveMoq,
                                        Math.floor(Number(e.target.value) || line.effectiveMoq)
                                      );
                                      if (parsed !== line.effectiveQty) {
                                        const nextPrice = line.catalogProduct
                                          ? getAppliedUnitPrice(line.catalogProduct, parsed)
                                          : line.liveUnitPrice;
                                        void updateCartItemQty(line.partNumber, parsed, nextPrice);
                                      }
                                    }}
                                    aria-label={`${line.partNumber} 수량`}
                                    className="w-20 h-7 px-2 text-right font-mono text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#E95B1C]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextQty = line.effectiveQty + line.effectiveMoq;
                                      const nextPrice = line.catalogProduct
                                        ? getAppliedUnitPrice(line.catalogProduct, nextQty)
                                        : line.liveUnitPrice;
                                      void updateCartItemQty(line.partNumber, nextQty, nextPrice);
                                    }}
                                    aria-label="수량 증가"
                                    className="w-7 h-7 flex items-center justify-center bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-100 cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                  최소 {line.effectiveMoq.toLocaleString('ko-KR')} EA
                                </div>
                              </td>
                              <td className="px-3 py-3 font-mono text-xs text-right text-slate-700 whitespace-nowrap">
                                {formatKrw(line.liveUnitPrice)}
                              </td>
                              <td className="px-3 py-3 font-mono text-xs text-right font-semibold text-slate-900 whitespace-nowrap">
                                {formatKrw(line.supplyAmount)}
                              </td>
                              <td className="px-3 py-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => void removeCartItem(line.partNumber)}
                                  aria-label={`${line.partNumber} 삭제`}
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Contiguous Checkout Action Strip */}
                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1 tabular-nums">
                      <div className="text-xs text-slate-600">
                        선택 품목 <span className="font-semibold text-slate-900">{selectedCartLines.length}종</span> · 공급가액{' '}
                        <span className="font-mono font-semibold text-slate-900">
                          {formatKrw(cartSupply)}
                        </span>{' '}
                        + 부가세 <span className="font-mono">{formatKrw(cartVat)}</span> + 배송비{' '}
                        <span className="font-mono">
                          {cartShipping === 0 ? '무료' : formatKrw(cartShipping)}
                        </span>
                      </div>
                      <div className="text-lg font-bold text-slate-900">
                        총 주문 예상 합계 (VAT 포함):{' '}
                        <span className="font-mono text-[#E95B1C]">{formatKrw(cartTotal)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={cartBundleItems.length === 0}
                      onClick={() => setCheckoutOpen(true)}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] disabled:opacity-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>선택 품목 ({cartBundleItems.length}종) 일괄 주문하기</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ==================== TAB 2: ORDER HISTORY ==================== */}
          {activeTab === 'orders' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center flex-wrap gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setStatusFilter('ALL')}
                    className={`px-3 py-1.5 rounded border cursor-pointer transition-colors ${
                      statusFilter === 'ALL'
                        ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    전체 ({memberOrders.length})
                  </button>
                  {MEMBER_ORDER_STATUSES.map((st) => {
                    const count = memberOrders.filter((o) => o.status === st).length;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-3 py-1.5 rounded border cursor-pointer transition-colors ${
                          statusFilter === st
                            ? 'bg-[#E95B1C] text-white border-[#E95B1C] font-semibold'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {st} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="py-16 text-center space-y-3 border border-dashed border-slate-200 rounded-lg">
                  <ClipboardList className="w-10 h-10 text-slate-300 mx-auto" />
                  <div className="text-sm font-semibold text-slate-900">
                    {statusFilter === 'ALL'
                      ? '아직 접수된 주문 이력이 없습니다'
                      : `'${statusFilter}' 상태의 주문 내역이 없습니다`}
                  </div>
                  <p className="text-xs text-slate-500">
                    주문을 완료하시면 이곳에서 주문 품번, 금액, 진행 상태를 실시간으로 확인하실 수 있습니다.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredOrders.map((order) => {
                    const isExpanded = expandedOrderId === order.orderId;
                    return (
                      <div
                        key={order.orderId}
                        className="border border-slate-200 rounded-lg overflow-hidden bg-white"
                      >
                        <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center flex-wrap gap-2 text-xs text-slate-500">
                              <span className="font-mono font-bold text-slate-900">
                                {order.orderId}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {new Date(order.createdAtMs).toLocaleString('ko-KR')}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className={STATUS_STYLE[order.status]}>{order.status}</span>
                            </div>
                            <div className="text-sm font-semibold text-slate-900">
                              {order.summaryText}
                            </div>
                            <div className="text-xs text-slate-600 tabular-nums">
                              합계{' '}
                              <span className="font-mono font-semibold text-slate-900">
                                {formatKrw(order.totalAmount)}
                              </span>{' '}
                              (VAT 포함) · 배송지: {order.address} {order.addressDetail}
                              {order.issueTaxInvoice && order.companyName
                                ? ` · 세금계산서: ${order.companyName}`
                                : ''}
                            </div>
                          </div>

                          <div className="flex items-center flex-wrap gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleReorderToCart(order)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>같은 품목 장바구니 담기</span>
                            </button>

                            {order.status === '접수완료' &&
                              (confirmCancelId === order.orderId ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={cancelingId === order.orderId}
                                    onClick={async () => {
                                      setCancelingId(order.orderId);
                                      try {
                                        await requestCancelMemberOrder(order.orderId);
                                        setConfirmCancelId(null);
                                      } finally {
                                        setCancelingId(null);
                                      }
                                    }}
                                    className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                                  >
                                    취소 요청 확인
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelId(null)}
                                    className="px-2.5 py-1.5 text-xs text-slate-600 bg-slate-100 rounded cursor-pointer"
                                  >
                                    닫기
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelId(order.orderId)}
                                  className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md cursor-pointer whitespace-nowrap"
                                >
                                  취소 요청
                                </button>
                              ))}

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedOrderId(isExpanded ? null : order.orderId)
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
                            >
                              <span>{isExpanded ? '상세 닫기' : '주문 품목 보기'}</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="px-4 pb-4 pt-3 border-t border-slate-200 bg-slate-50 space-y-3">
                            <div className="overflow-x-auto bg-white border border-slate-200 rounded-md">
                              <table className="w-full text-xs text-left">
                                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                  <tr>
                                    <th className="px-3 py-2 font-medium">분류</th>
                                    <th className="px-3 py-2 font-medium">TE 품번</th>
                                    <th className="px-3 py-2 font-medium">제품명</th>
                                    <th className="px-3 py-2 font-medium text-right">수량</th>
                                    <th className="px-3 py-2 font-medium text-right">단가</th>
                                    <th className="px-3 py-2 font-medium text-right">공급가액</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 tabular-nums">
                                  {order.items.map((it) => (
                                    <tr key={`${order.orderId}-${it.partNumber}`}>
                                      <td className="px-3 py-2 text-[#E95B1C] font-medium">
                                        {it.category}
                                      </td>
                                      <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                                        <button
                                          type="button"
                                          onClick={() => onSelectProduct(it.partNumber)}
                                          className="hover:text-[#E95B1C] hover:underline cursor-pointer"
                                        >
                                          {it.partNumber}
                                        </button>
                                      </td>
                                      <td className="px-3 py-2 text-slate-700">
                                        {it.productName}
                                      </td>
                                      <td className="px-3 py-2 font-mono text-right">
                                        {it.quantity.toLocaleString('ko-KR')} EA
                                      </td>
                                      <td className="px-3 py-2 font-mono text-right text-slate-600">
                                        {formatKrw(it.unitPrice)}
                                      </td>
                                      <td className="px-3 py-2 font-mono text-right font-semibold text-slate-900">
                                        {formatKrw(it.supplyAmount)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                              <div>
                                주문자: {order.buyerName} ({order.phone})
                                {order.deliveryMemo ? ` · 요청사항: ${order.deliveryMemo}` : ''}
                              </div>
                              <div className="font-mono">
                                공급가액 {formatKrw(order.supplyAmount)} + VAT{' '}
                                {formatKrw(order.vatAmount)} + 배송비{' '}
                                {order.shippingFee === 0 ? '무료' : formatKrw(order.shippingFee)}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 3: MEMBER PROFILE ==================== */}
          {activeTab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="max-w-3xl space-y-6">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900">
                  가입 정보 및 기본 배송지 · 세금계산서 설정
                </h2>
                <p className="text-xs text-slate-500">
                  저장된 정보는 다음 구매 신청 시 자동으로 입력되며, 관리자 화면에서도 원활한 B2B 응대에 활용됩니다.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 mb-1">
                    성함 / 담당자명 *
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    maxLength={80}
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                  />
                </div>
                <div>
                  <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    연락처 *
                  </label>
                  <input
                    id="prof-phone"
                    type="tel"
                    required
                    maxLength={40}
                    value={profPhone}
                    onChange={(e) => setProfPhone(formatPhoneNumber(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-200">
                <div>
                  <label htmlFor="prof-postal" className="block text-xs font-medium text-slate-700 mb-1">
                    우편번호
                  </label>
                  <input
                    id="prof-postal"
                    type="text"
                    maxLength={20}
                    value={profPostal}
                    onChange={(e) => setProfPostal(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="prof-addr" className="block text-xs font-medium text-slate-700 mb-1">
                    기본 배송지 주소
                  </label>
                  <input
                    id="prof-addr"
                    type="text"
                    maxLength={240}
                    value={profAddress}
                    onChange={(e) => setProfAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label htmlFor="prof-detail" className="block text-xs font-medium text-slate-700 mb-1">
                    상세 주소
                  </label>
                  <input
                    id="prof-detail"
                    type="text"
                    maxLength={160}
                    value={profAddressDetail}
                    onChange={(e) => setProfAddressDetail(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-200">
                <div>
                  <label htmlFor="prof-company" className="block text-xs font-medium text-slate-700 mb-1">
                    상호 (법인명)
                  </label>
                  <input
                    id="prof-company"
                    type="text"
                    maxLength={120}
                    value={profCompany}
                    onChange={(e) => setProfCompany(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                  />
                </div>
                <div>
                  <label htmlFor="prof-biznum" className="block text-xs font-medium text-slate-700 mb-1">
                    사업자등록번호
                  </label>
                  <input
                    id="prof-biznum"
                    type="text"
                    maxLength={30}
                    value={profBizNum}
                    onChange={(e) => setProfBizNum(formatBusinessNumber(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                  />
                </div>
                <div>
                  <label htmlFor="prof-ceo" className="block text-xs font-medium text-slate-700 mb-1">
                    대표자명
                  </label>
                  <input
                    id="prof-ceo"
                    type="text"
                    maxLength={60}
                    value={profCeo}
                    onChange={(e) => setProfCeo(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                  />
                </div>
                <div>
                  <label htmlFor="prof-biztype" className="block text-xs font-medium text-slate-700 mb-1">
                    업태
                  </label>
                  <input
                    id="prof-biztype"
                    type="text"
                    maxLength={80}
                    value={profBizType}
                    onChange={(e) => setProfBizType(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                  />
                </div>
                <div>
                  <label htmlFor="prof-bizitem" className="block text-xs font-medium text-slate-700 mb-1">
                    종목
                  </label>
                  <input
                    id="prof-bizitem"
                    type="text"
                    maxLength={80}
                    value={profBizItem}
                    onChange={(e) => setProfBizItem(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                  />
                </div>
                <div>
                  <label htmlFor="prof-taxemail" className="block text-xs font-medium text-slate-700 mb-1">
                    세금계산서 수신 이메일
                  </label>
                  <input
                    id="prof-taxemail"
                    type="email"
                    maxLength={160}
                    value={profTaxEmail}
                    onChange={(e) => setProfTaxEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingProfile ? '저장 중...' : '가입 정보 저장'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {checkoutOpen && cartBundleItems.length > 0 && (
        <CheckoutModal
          bundleItems={cartBundleItems}
          bundleLabel={`장바구니 선택 품목 (${cartBundleItems.length}종)`}
          onOrderSuccess={() => {
            const orderedPns = cartBundleItems.map((it) => it.product.partNumber);
            void removeCartItems(orderedPns);
          }}
          onClose={() => {
            setCheckoutOpen(false);
          }}
        />
      )}
    </div>
  );
}
