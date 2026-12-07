import {
  CheckCircle2,
  ClipboardList,
  LogIn,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  MEMBER_ORDER_STATUSES,
  useMember,
  type MemberOrderRecord,
  type MemberOrderStatus,
  type MemberProfile,
  type MemberStatus,
} from '../context/MemberContext';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { formatKrw } from '../utils/pricing';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'seconds' in val) {
    const sec = Number((val as { seconds: unknown }).seconds);
    if (Number.isFinite(sec)) return sec * 1000;
  }
  return Date.now();
}

export function AdminMembersPanel() {
  const { firebaseUser, isAdminUser, signInWithGoogle, signOutMember } = useMember();

  const [subTab, setSubTab] = useState<'members' | 'memberOrders'>('members');
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [orders, setOrders] = useState<MemberOrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadBoundedData = useCallback(async () => {
    if (!isAdminUser) return;
    setLoading(true);
    setStatusFeedback(null);
    try {
      const [membersSnap, ordersSnap] = await Promise.all([
        getDocs(query(collection(db, 'members'), limit(100))).catch((err) =>
          handleFirestoreError(err, OperationType.LIST, 'members')
        ),
        getDocs(query(collection(db, 'memberOrders'), limit(100))).catch((err) =>
          handleFirestoreError(err, OperationType.LIST, 'memberOrders')
        ),
      ]);

      const loadedMembers: MemberProfile[] = membersSnap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            uid: String(d.uid ?? docSnap.id),
            email: String(d.email ?? ''),
            name: String(d.name ?? ''),
            phone: String(d.phone ?? ''),
            companyName: String(d.companyName ?? ''),
            businessNumber: String(d.businessNumber ?? ''),
            ceoName: String(d.ceoName ?? ''),
            businessType: String(d.businessType ?? ''),
            businessItem: String(d.businessItem ?? ''),
            taxEmail: String(d.taxEmail ?? ''),
            postalCode: String(d.postalCode ?? ''),
            address: String(d.address ?? ''),
            addressDetail: String(d.addressDetail ?? ''),
            status: (d.status === 'suspended' ? 'suspended' : 'active') as MemberStatus,
            createdAtMs: toMillis(d.createdAt),
            updatedAtMs: toMillis(d.updatedAt),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);

      const loadedOrders: MemberOrderRecord[] = ordersSnap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          const rawItems = Array.isArray(d.items) ? d.items : [];
          return {
            orderId: String(d.orderId ?? docSnap.id),
            uid: String(d.uid ?? ''),
            memberEmail: String(d.memberEmail ?? ''),
            buyerName: String(d.buyerName ?? ''),
            phone: String(d.phone ?? ''),
            companyName: String(d.companyName ?? ''),
            postalCode: String(d.postalCode ?? ''),
            address: String(d.address ?? ''),
            addressDetail: String(d.addressDetail ?? ''),
            deliveryMemo: String(d.deliveryMemo ?? ''),
            issueTaxInvoice: Boolean(d.issueTaxInvoice),
            businessNumber: String(d.businessNumber ?? ''),
            taxEmail: String(d.taxEmail ?? ''),
            bundleLabel: String(d.bundleLabel ?? ''),
            itemCount: Number(d.itemCount ?? rawItems.length),
            totalQuantity: Number(d.totalQuantity ?? 0),
            summaryText: String(d.summaryText ?? ''),
            items: rawItems.map((it: Record<string, unknown>) => ({
              partNumber: String(it.partNumber ?? ''),
              productName: String(it.productName ?? ''),
              category: String(it.category ?? ''),
              quantity: Number(it.quantity ?? 1),
              unitPrice: Number(it.unitPrice ?? 0),
              supplyAmount: Number(it.supplyAmount ?? 0),
              roleLabel: typeof it.roleLabel === 'string' ? it.roleLabel : undefined,
            })),
            supplyAmount: Number(d.supplyAmount ?? 0),
            vatAmount: Number(d.vatAmount ?? 0),
            shippingFee: Number(d.shippingFee ?? 0),
            totalAmount: Number(d.totalAmount ?? 0),
            emailSubject: String(d.emailSubject ?? ''),
            emailRecipient: String(d.emailRecipient ?? 'neomeno@gmail.com'),
            status: (MEMBER_ORDER_STATUSES.includes(d.status as MemberOrderStatus)
              ? d.status
              : '접수완료') as MemberOrderStatus,
            createdAtMs: toMillis(d.createdAt),
            updatedAtMs: toMillis(d.updatedAt),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);

      setMembers(loadedMembers);
      setOrders(loadedOrders);
    } finally {
      setLoading(false);
    }
  }, [isAdminUser]);

  useEffect(() => {
    if (isAdminUser) {
      void loadBoundedData();
    }
  }, [isAdminUser, loadBoundedData]);

  async function handleToggleMemberStatus(member: MemberProfile) {
    const nextStatus: MemberStatus = member.status === 'active' ? 'suspended' : 'active';
    setUpdatingId(member.uid);
    try {
      await updateDoc(doc(db, 'members', member.uid), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setMembers((prev) =>
        prev.map((m) => (m.uid === member.uid ? { ...m, status: nextStatus } : m))
      );
      setStatusFeedback(
        `${member.name} (${member.email}) 회원 상태가 '${
          nextStatus === 'active' ? '정상' : '정지'
        }'(으)로 변경되었습니다.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `members/${member.uid}`);
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleChangeOrderStatus(orderId: string, nextStatus: MemberOrderStatus) {
    setUpdatingId(orderId);
    try {
      await updateDoc(doc(db, 'memberOrders', orderId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setOrders((prev) =>
        prev.map((o) => (o.orderId === orderId ? { ...o, status: nextStatus } : o))
      );
      setStatusFeedback(`주문번호 ${orderId} 상태가 '${nextStatus}'(으)로 업데이트되었습니다.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `memberOrders/${orderId}`);
    } finally {
      setUpdatingId(null);
    }
  }

  const orderCountByUid = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of orders) {
      counts.set(o.uid, (counts.get(o.uid) ?? 0) + 1);
    }
    return counts;
  }, [orders]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.companyName.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q)
    );
  }, [members, searchQuery]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.orderId.toLowerCase().includes(q) ||
        o.buyerName.toLowerCase().includes(q) ||
        o.companyName.toLowerCase().includes(q) ||
        o.memberEmail.toLowerCase().includes(q) ||
        o.summaryText.toLowerCase().includes(q)
    );
  }, [orders, searchQuery]);

  if (!firebaseUser || !isAdminUser) {
    return (
      <div className="max-w-lg mx-auto py-10 space-y-4 text-center">
        <div className="w-11 h-11 rounded-md bg-slate-100 flex items-center justify-center text-slate-700 mx-auto">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-base font-bold text-slate-900">
            가입자 · 회원 주문 DB 관리자 인증
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            개인정보가 포함된 가입자 목록과 회원 주문 이력은 보안 규칙에 따라 인증된 관리자 Google 계정(
            <span className="font-mono text-slate-800">{ADMIN_BOOTSTRAP_EMAIL}</span>)으로 연결 후 조회 및 관리할 수 있습니다.
          </p>
        </div>
        {firebaseUser && !isAdminUser && (
          <div className="p-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md">
            현재 연결된 계정(<span className="font-mono">{firebaseUser.email}</span>)에는 관리자 권한이 없습니다. 관리자 계정으로 변경해 주세요.
          </div>
        )}
        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>관리자 Google 계정 연결</span>
          </button>
          {firebaseUser && (
            <button
              type="button"
              onClick={() => void signOutMember()}
              className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
            >
              로그아웃
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('members')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              subTab === 'members'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>가입자 목록 ({members.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('memberOrders')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              subTab === 'memberOrders'
                ? 'bg-[#E95B1C] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>회원 주문 이력 관리 ({orders.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 md:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                subTab === 'members'
                  ? '이름, 회사명, 이메일 검색'
                  : '주문번호, 주문자, 품번 검색'
              }
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
            />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadBoundedData()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>새로고침</span>
          </button>
        </div>
      </div>

      {statusFeedback && (
        <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusFeedback}</span>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">
          가입자 및 회원 주문 데이터를 불러오는 중입니다...
        </div>
      ) : subTab === 'members' ? (
        filteredMembers.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
            조회된 가입자가 없습니다.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">가입일</th>
                  <th className="px-4 py-3 font-medium">담당자 / 이메일</th>
                  <th className="px-4 py-3 font-medium">연락처</th>
                  <th className="px-4 py-3 font-medium">회사명 / 사업자번호</th>
                  <th className="px-4 py-3 font-medium">기본 배송지</th>
                  <th className="px-4 py-3 font-medium text-right">주문건수</th>
                  <th className="px-4 py-3 font-medium text-right">계정 상태</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums">
                {filteredMembers.map((m) => (
                  <tr key={m.uid} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {new Date(m.createdAtMs).toLocaleDateString('ko-KR')}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{m.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{m.email}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                      {m.phone}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{m.companyName || '-'}</div>
                      {m.businessNumber && (
                        <div className="font-mono text-[11px] text-slate-500">
                          {m.businessNumber}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-[220px] truncate">
                      {m.address ? `${m.address} ${m.addressDetail}`.trim() : '-'}
                    </td>
                    <td className="px-4 py-3 font-mono text-right font-semibold text-slate-900">
                      {orderCountByUid.get(m.uid) ?? 0}건
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={updatingId === m.uid}
                        onClick={() => void handleToggleMemberStatus(m)}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer transition-colors ${
                          m.status === 'active'
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                            : 'text-red-700 bg-red-50 border-red-200 hover:bg-red-100'
                        }`}
                      >
                        {m.status === 'active' ? '정상 (정지 전환)' : '정지 (정상 복구)'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : filteredOrders.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
          조회된 회원 주문 이력이 없습니다.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">주문번호 / 일시</th>
                <th className="px-4 py-3 font-medium">회원 / 주문자</th>
                <th className="px-4 py-3 font-medium">주문 품목 요약</th>
                <th className="px-4 py-3 font-medium text-right">총 금액</th>
                <th className="px-4 py-3 font-medium text-right">진행 상태 변경</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 tabular-nums">
              {filteredOrders.map((order) => (
                <tr key={order.orderId} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="font-mono font-semibold text-slate-900">{order.orderId}</div>
                    <div className="text-[11px] text-slate-500">
                      {new Date(order.createdAtMs).toLocaleString('ko-KR')}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">
                      {order.buyerName} {order.companyName ? `(${order.companyName})` : ''}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {order.memberEmail} · {order.phone}
                    </div>
                  </td>
                  <td className="px-4 py-3 max-w-sm">
                    <div className="font-medium text-slate-900">{order.summaryText}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {order.address} {order.addressDetail}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-right font-semibold text-slate-900 whitespace-nowrap">
                    {formatKrw(order.totalAmount)}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <select
                      aria-label={`${order.orderId} 주문 상태`}
                      disabled={updatingId === order.orderId}
                      value={order.status}
                      onChange={(e) =>
                        void handleChangeOrderStatus(
                          order.orderId,
                          e.target.value as MemberOrderStatus
                        )
                      }
                      className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded focus:outline-none focus:border-[#E95B1C]"
                    >
                      {MEMBER_ORDER_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
