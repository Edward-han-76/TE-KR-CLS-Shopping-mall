import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  auth,
  BLUEPRINT_LIMITS,
  clampInt,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
  sanitizeDocId,
  truncateStr,
} from '../lib/firebase';
import type { OrderRecord, Product } from '../types';
import { getAppliedUnitPrice } from '../utils/pricing';

export type MemberStatus = 'active' | 'suspended';

export interface MemberProfile {
  uid: string;
  email: string;
  name: string;
  phone: string;
  companyName: string;
  businessNumber: string;
  ceoName: string;
  businessType: string;
  businessItem: string;
  taxEmail: string;
  postalCode: string;
  address: string;
  addressDetail: string;
  status: MemberStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MemberProfileInput {
  name: string;
  phone: string;
  companyName?: string;
  businessNumber?: string;
  ceoName?: string;
  businessType?: string;
  businessItem?: string;
  taxEmail?: string;
  postalCode?: string;
  address?: string;
  addressDetail?: string;
}

export interface CartItemRecord {
  uid: string;
  partNumber: string;
  productName: string;
  category: string;
  series: string;
  imageUrl: string;
  quantity: number;
  moq: number;
  unitPrice: number;
  roleLabel: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MemberOrderLineItem {
  partNumber: string;
  productName: string;
  category: string;
  quantity: number;
  unitPrice: number;
  supplyAmount: number;
  roleLabel?: string;
}

export type MemberOrderStatus = '접수완료' | '확인중' | '출고완료' | '취소요청' | '취소완료';

export const MEMBER_ORDER_STATUSES: MemberOrderStatus[] = [
  '접수완료',
  '확인중',
  '출고완료',
  '취소요청',
  '취소완료',
];

export interface MemberOrderRecord {
  orderId: string;
  uid: string;
  memberEmail: string;
  buyerName: string;
  phone: string;
  companyName: string;
  postalCode: string;
  address: string;
  addressDetail: string;
  deliveryMemo: string;
  issueTaxInvoice: boolean;
  businessNumber: string;
  taxEmail: string;
  bundleLabel: string;
  itemCount: number;
  totalQuantity: number;
  summaryText: string;
  items: MemberOrderLineItem[];
  supplyAmount: number;
  vatAmount: number;
  shippingFee: number;
  totalAmount: number;
  emailSubject: string;
  emailRecipient: string;
  status: MemberOrderStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CartAddRequest {
  product: Product;
  quantity: number;
  roleLabel?: string;
}

interface MemberContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  isEmailVerified: boolean;
  memberProfile: MemberProfile | null;
  memberLoading: boolean;
  isRegisteredActiveMember: boolean;
  isAdminUser: boolean;
  cartItems: CartItemRecord[];
  cartCount: number;
  memberOrders: MemberOrderRecord[];
  authModalOpen: boolean;
  authModalReason: string | null;
  toastMessage: string | null;
  openAuthModal: (reason?: string) => void;
  closeAuthModal: () => void;
  showToast: (msg: string) => void;
  dismissToast: () => void;
  signInWithGoogle: () => Promise<User | null>;
  signInWithEmail: (email: string, password: string) => Promise<User>;
  signUpWithEmail: (
    email: string,
    password: string,
    profileDraft: MemberProfileInput
  ) => Promise<User>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerification: () => Promise<boolean>;
  requestPasswordReset: (email: string) => Promise<void>;
  signOutMember: () => Promise<void>;
  registerMember: (input: MemberProfileInput) => Promise<void>;
  updateMemberProfile: (input: MemberProfileInput) => Promise<void>;
  addToCart: (product: Product, quantity: number, roleLabel?: string) => Promise<boolean>;
  addManyToCart: (items: CartAddRequest[]) => Promise<boolean>;
  updateCartItemQty: (partNumber: string, quantity: number, unitPrice: number) => Promise<void>;
  removeCartItem: (partNumber: string) => Promise<void>;
  removeCartItems: (partNumbers: string[]) => Promise<void>;
  clearCart: () => Promise<void>;
  saveMemberOrder: (order: OrderRecord, roleMap?: Record<string, string>) => Promise<void>;
  requestCancelMemberOrder: (orderId: string) => Promise<void>;
}

const MemberContext = createContext<MemberContextValue | null>(null);

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'seconds' in val) {
    const sec = Number((val as { seconds: unknown }).seconds);
    if (Number.isFinite(sec)) return sec * 1000;
  }
  return Date.now();
}

export function MemberProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [memberProfile, setMemberProfile] = useState<MemberProfile | null>(null);
  const [memberLoading, setMemberLoading] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [cartItems, setCartItems] = useState<CartItemRecord[]>([]);
  const [memberOrders, setMemberOrders] = useState<MemberOrderRecord[]>([]);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalReason, setAuthModalReason] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const pendingCartQueueRef = useRef<CartAddRequest[] | null>(null);
  const pendingProfileDraftRef = useRef<MemberProfileInput | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  const dismissToast = useCallback(() => {
    setToastMessage(null);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const openAuthModal = useCallback((reason?: string) => {
    setAuthModalReason(reason ?? null);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthModalReason(null);
    pendingCartQueueRef.current = null;
  }, []);

  // 1. Firebase Auth state subscription
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setIsEmailVerified(Boolean(user?.emailVerified));
      setAuthReady(true);
      if (!user) {
        setMemberProfile(null);
        setCartItems([]);
        setMemberOrders([]);
        setIsAdminUser(false);
        setMemberLoading(false);
        pendingProfileDraftRef.current = null;
      }
    });
    return unsubscribe;
  }, []);

  const uid = firebaseUser?.uid ?? null;
  const emailVerified = isEmailVerified;
  const userEmail = firebaseUser?.email ?? null;

  // 2. Check Admin status once per signed-in user
  useEffect(() => {
    if (!authReady || !uid || !emailVerified) {
      setIsAdminUser(false);
      return;
    }
    if (userEmail === ADMIN_BOOTSTRAP_EMAIL) {
      setIsAdminUser(true);
      return;
    }
    let active = true;
    const adminDocPath = `admins/${uid}`;
    getDoc(doc(db, 'admins', uid))
      .then((snap) => {
        if (active) setIsAdminUser(snap.exists());
      })
      .catch((error) => {
        if (active) setIsAdminUser(false);
        handleFirestoreError(error, OperationType.GET, adminDocPath);
      });
    return () => {
      active = false;
    };
  }, [authReady, uid, emailVerified, userEmail]);

  // 3. Subscribe to Member profile doc (/members/{uid})
  useEffect(() => {
    if (!authReady || !uid || !emailVerified) {
      setMemberProfile(null);
      setMemberLoading(false);
      return;
    }

    setMemberLoading(true);
    const memberPath = `members/${uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'members', uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setMemberProfile({
            uid: String(d.uid ?? uid),
            email: String(d.email ?? userEmail ?? ''),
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
            status: d.status === 'suspended' ? 'suspended' : 'active',
            createdAtMs: toMillis(d.createdAt),
            updatedAtMs: toMillis(d.updatedAt),
          });
        } else {
          setMemberProfile(null);
        }
        setMemberLoading(false);
      },
      (error) => {
        setMemberLoading(false);
        handleFirestoreError(error, OperationType.GET, memberPath);
      }
    );

    return unsubscribe;
  }, [authReady, uid, emailVerified, userEmail]);

  const isRegisteredActiveMember = Boolean(
    firebaseUser && emailVerified && memberProfile && memberProfile.status === 'active'
  );

  // 4. Subscribe to Member Cart Items (/members/{uid}/cartItems)
  useEffect(() => {
    if (!authReady || !uid || !isRegisteredActiveMember) {
      setCartItems([]);
      return;
    }

    const cartPath = `members/${uid}/cartItems`;
    const cartQuery = query(
      collection(db, 'members', uid, 'cartItems'),
      where('uid', '==', uid),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      cartQuery,
      (snapshot) => {
        const items: CartItemRecord[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            uid: String(d.uid ?? uid),
            partNumber: String(d.partNumber ?? docSnap.id),
            productName: String(d.productName ?? ''),
            category: String(d.category ?? ''),
            series: String(d.series ?? ''),
            imageUrl: String(d.imageUrl ?? ''),
            quantity: Number(d.quantity ?? 1),
            moq: Number(d.moq ?? 1),
            unitPrice: Number(d.unitPrice ?? 0),
            roleLabel: String(d.roleLabel ?? ''),
            createdAtMs: toMillis(d.createdAt),
            updatedAtMs: toMillis(d.updatedAt),
          };
        });
        items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setCartItems(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, cartPath);
      }
    );

    return unsubscribe;
  }, [authReady, uid, isRegisteredActiveMember]);

  // 5. Subscribe to Member Order History (/memberOrders where uid == current uid)
  useEffect(() => {
    if (!authReady || !uid || !emailVerified || !memberProfile) {
      setMemberOrders([]);
      return;
    }

    const ordersPath = 'memberOrders';
    const ordersQuery = query(
      collection(db, 'memberOrders'),
      where('uid', '==', uid),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      ordersQuery,
      (snapshot) => {
        const rows: MemberOrderRecord[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const rawItems = Array.isArray(d.items) ? d.items : [];
          return {
            orderId: String(d.orderId ?? docSnap.id),
            uid: String(d.uid ?? uid),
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
        });
        rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setMemberOrders(rows);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, ordersPath);
      }
    );

    return unsubscribe;
  }, [authReady, uid, emailVerified, memberProfile]);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      setIsEmailVerified(Boolean(result.user.emailVerified));
      return result.user;
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return null;
      }
      throw error;
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<User> => {
    const result = await signInWithEmailAndPassword(auth, email.trim(), password);
    setIsEmailVerified(Boolean(result.user.emailVerified));
    return result.user;
  }, []);

  const signUpWithEmail = useCallback(
    async (
      email: string,
      password: string,
      profileDraft: MemberProfileInput
    ): Promise<User> => {
      const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
      pendingProfileDraftRef.current = profileDraft;
      if (profileDraft.name.trim()) {
        await updateProfile(result.user, {
          displayName: truncateStr(profileDraft.name, BLUEPRINT_LIMITS.name),
        }).catch(() => undefined);
      }
      await sendEmailVerification(result.user);
      setIsEmailVerified(Boolean(result.user.emailVerified));
      return result.user;
    },
    []
  );

  const resendVerificationEmail = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) throw new Error('로그인이 필요합니다.');
    await sendEmailVerification(user);
    showToast('인증 이메일을 다시 발송했습니다. 메일함(스팸함 포함)을 확인해 주세요.');
  }, [showToast]);

  const requestPasswordReset = useCallback(
    async (email: string) => {
      await sendPasswordResetEmail(auth, email.trim());
      showToast('비밀번호 재설정 안내 메일을 발송했습니다.');
    },
    [showToast]
  );

  const signOutMember = useCallback(async () => {
    pendingProfileDraftRef.current = null;
    await signOut(auth);
    showToast('로그아웃되었습니다.');
  }, [showToast]);

  const writeCartRequests = useCallback(
    async (targetUid: string, existingCart: CartItemRecord[], requests: CartAddRequest[]) => {
      if (requests.length === 0) return;
      const existingMap = new Map(existingCart.map((c) => [c.partNumber, c]));
      const batch = writeBatch(db);
      const cartBasePath = `members/${targetUid}/cartItems`;

      for (const req of requests.slice(0, 50)) {
        const safePartId = sanitizeDocId(req.product.partNumber, BLUEPRINT_LIMITS.partNumber);
        const existing = existingMap.get(safePartId);
        const nextQty = clampInt(
          existing
            ? existing.quantity + Math.max(1, req.quantity)
            : Math.max(req.product.moq, req.quantity),
          1,
          1000000
        );
        const nextUnitPrice = clampInt(
          getAppliedUnitPrice(req.product, Math.max(nextQty, req.product.moq)),
          0,
          100000000
        );
        const docRef = doc(db, 'members', targetUid, 'cartItems', safePartId);

        if (existing) {
          batch.update(docRef, {
            quantity: nextQty,
            moq: clampInt(req.product.moq, 1, 1000000),
            unitPrice: nextUnitPrice,
            productName: truncateStr(req.product.name, BLUEPRINT_LIMITS.productName) || safePartId,
            category: truncateStr(req.product.category, BLUEPRINT_LIMITS.category) || 'Plug',
            series: truncateStr(req.product.series, BLUEPRINT_LIMITS.series) || 'TE Connectivity',
            imageUrl: truncateStr(req.product.imageUrl, BLUEPRINT_LIMITS.imageUrl),
            roleLabel: truncateStr(req.roleLabel ?? existing.roleLabel, BLUEPRINT_LIMITS.roleLabel),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(docRef, {
            uid: targetUid,
            partNumber: safePartId,
            productName: truncateStr(req.product.name, BLUEPRINT_LIMITS.productName) || safePartId,
            category: truncateStr(req.product.category, BLUEPRINT_LIMITS.category) || 'Plug',
            series: truncateStr(req.product.series, BLUEPRINT_LIMITS.series) || 'TE Connectivity',
            imageUrl: truncateStr(req.product.imageUrl, BLUEPRINT_LIMITS.imageUrl),
            quantity: nextQty,
            moq: clampInt(req.product.moq, 1, 1000000),
            unitPrice: nextUnitPrice,
            roleLabel: truncateStr(req.roleLabel ?? '', BLUEPRINT_LIMITS.roleLabel),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, cartBasePath);
      }
    },
    []
  );

  const registerMember = useCallback(
    async (input: MemberProfileInput) => {
      const user = auth.currentUser;
      if (!user || !user.email) {
        throw new Error('로그인이 필요합니다.');
      }
      const memberPath = `members/${user.uid}`;
      const payload = {
        uid: user.uid,
        email: truncateStr(user.email, BLUEPRINT_LIMITS.email),
        name: truncateStr(input.name, BLUEPRINT_LIMITS.name),
        phone: truncateStr(input.phone, BLUEPRINT_LIMITS.phone),
        companyName: truncateStr(input.companyName, BLUEPRINT_LIMITS.companyName),
        businessNumber: truncateStr(input.businessNumber, BLUEPRINT_LIMITS.businessNumber),
        ceoName: truncateStr(input.ceoName, BLUEPRINT_LIMITS.ceoName),
        businessType: truncateStr(input.businessType, BLUEPRINT_LIMITS.businessType),
        businessItem: truncateStr(input.businessItem, BLUEPRINT_LIMITS.businessItem),
        taxEmail: truncateStr(input.taxEmail || user.email, BLUEPRINT_LIMITS.taxEmail),
        postalCode: truncateStr(input.postalCode, BLUEPRINT_LIMITS.postalCode),
        address: truncateStr(input.address, BLUEPRINT_LIMITS.address),
        addressDetail: truncateStr(input.addressDetail, BLUEPRINT_LIMITS.addressDetail),
        status: 'active' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, 'members', user.uid), payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, memberPath);
      }

      pendingProfileDraftRef.current = null;

      // If user clicked "Add to Cart" before signing up, flush queued cart items immediately
      const queued = pendingCartQueueRef.current;
      pendingCartQueueRef.current = null;
      if (queued && queued.length > 0) {
        await writeCartRequests(user.uid, [], queued);
        showToast(
          queued.length === 1
            ? `가입 완료 · ${queued[0].product.partNumber} 품번이 장바구니에 담겼습니다.`
            : `가입 완료 · ${queued.length}종 품목이 장바구니에 담겼습니다.`
        );
      } else {
        showToast('회원 가입이 완료되었습니다. 장바구니와 주문 이력을 이용하실 수 있습니다.');
      }
    },
    [showToast, writeCartRequests]
  );

  const refreshEmailVerification = useCallback(async (): Promise<boolean> => {
    const user = auth.currentUser;
    if (!user) return false;
    await reload(user);
    await user.getIdToken(true);
    const verified = Boolean(auth.currentUser?.emailVerified);
    setIsEmailVerified(verified);
    setFirebaseUser(auth.currentUser);
    if (verified && pendingProfileDraftRef.current) {
      const draft = pendingProfileDraftRef.current;
      await registerMember(draft);
    }
    return verified;
  }, [registerMember]);

  const updateMemberProfile = useCallback(
    async (input: MemberProfileInput) => {
      const user = auth.currentUser;
      if (!user) throw new Error('로그인이 필요합니다.');
      const memberPath = `members/${user.uid}`;
      try {
        await updateDoc(doc(db, 'members', user.uid), {
          name: truncateStr(input.name, BLUEPRINT_LIMITS.name),
          phone: truncateStr(input.phone, BLUEPRINT_LIMITS.phone),
          companyName: truncateStr(input.companyName, BLUEPRINT_LIMITS.companyName),
          businessNumber: truncateStr(input.businessNumber, BLUEPRINT_LIMITS.businessNumber),
          ceoName: truncateStr(input.ceoName, BLUEPRINT_LIMITS.ceoName),
          businessType: truncateStr(input.businessType, BLUEPRINT_LIMITS.businessType),
          businessItem: truncateStr(input.businessItem, BLUEPRINT_LIMITS.businessItem),
          taxEmail: truncateStr(input.taxEmail, BLUEPRINT_LIMITS.taxEmail),
          postalCode: truncateStr(input.postalCode, BLUEPRINT_LIMITS.postalCode),
          address: truncateStr(input.address, BLUEPRINT_LIMITS.address),
          addressDetail: truncateStr(input.addressDetail, BLUEPRINT_LIMITS.addressDetail),
          updatedAt: serverTimestamp(),
        });
        showToast('가입 정보가 저장되었습니다.');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, memberPath);
      }
    },
    [showToast]
  );

  const addManyToCart = useCallback(
    async (items: CartAddRequest[]): Promise<boolean> => {
      if (items.length === 0) return false;
      if (memberProfile && memberProfile.status !== 'active') {
        showToast('계정이 일시 정지 상태입니다. 관리자에게 문의해 주세요.');
        return false;
      }
      if (!firebaseUser || !isEmailVerified || !memberProfile) {
        pendingCartQueueRef.current = items;
        openAuthModal(
          firebaseUser && !isEmailVerified
            ? '이메일 인증을 완료하시면 장바구니에 품번이 자동 저장됩니다.'
            : '장바구니에 품번을 저장하려면 이메일 또는 Google 계정으로 간편 가입해 주세요.'
        );
        return false;
      }
      await writeCartRequests(firebaseUser.uid, cartItems, items);
      showToast(
        items.length === 1
          ? `${items[0].product.partNumber} (${items[0].quantity.toLocaleString('ko-KR')}개) 장바구니에 담겼습니다.`
          : `선택한 ${items.length}종 품목이 장바구니에 담겼습니다.`
      );
      return true;
    },
    [firebaseUser, isEmailVerified, memberProfile, cartItems, openAuthModal, showToast, writeCartRequests]
  );

  const addToCart = useCallback(
    async (product: Product, quantity: number, roleLabel?: string): Promise<boolean> => {
      return addManyToCart([{ product, quantity, roleLabel }]);
    },
    [addManyToCart]
  );

  const updateCartItemQty = useCallback(
    async (partNumber: string, quantity: number, unitPrice: number) => {
      const user = auth.currentUser;
      if (!user) return;
      const safePartId = sanitizeDocId(partNumber, BLUEPRINT_LIMITS.partNumber);
      const itemPath = `members/${user.uid}/cartItems/${safePartId}`;
      try {
        await updateDoc(doc(db, 'members', user.uid, 'cartItems', safePartId), {
          quantity: clampInt(quantity, 1, 1000000),
          unitPrice: clampInt(unitPrice, 0, 100000000),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, itemPath);
      }
    },
    []
  );

  const removeCartItem = useCallback(
    async (partNumber: string) => {
      const user = auth.currentUser;
      if (!user) return;
      const safePartId = sanitizeDocId(partNumber, BLUEPRINT_LIMITS.partNumber);
      const itemPath = `members/${user.uid}/cartItems/${safePartId}`;
      try {
        await deleteDoc(doc(db, 'members', user.uid, 'cartItems', safePartId));
        showToast(`${partNumber} 품목이 장바구니에서 삭제되었습니다.`);
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, itemPath);
      }
    },
    [showToast]
  );

  const removeCartItems = useCallback(async (partNumbers: string[]) => {
    const user = auth.currentUser;
    if (!user || partNumbers.length === 0) return;
    const cartBasePath = `members/${user.uid}/cartItems`;
    const batch = writeBatch(db);
    for (const pn of partNumbers.slice(0, 50)) {
      const safePartId = sanitizeDocId(pn, BLUEPRINT_LIMITS.partNumber);
      batch.delete(doc(db, 'members', user.uid, 'cartItems', safePartId));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, cartBasePath);
    }
  }, []);

  const clearCart = useCallback(async () => {
    await removeCartItems(cartItems.map((c) => c.partNumber));
    showToast('장바구니를 비웠습니다.');
  }, [cartItems, removeCartItems, showToast]);

  const saveMemberOrder = useCallback(
    async (order: OrderRecord, roleMap?: Record<string, string>) => {
      const user = auth.currentUser;
      if (!user || !user.email) return;

      const safeOrderId = sanitizeDocId(order.orderId, BLUEPRINT_LIMITS.orderId);
      const orderPath = `memberOrders/${safeOrderId}`;

      const normalizedItems: MemberOrderLineItem[] =
        Array.isArray(order.items) && order.items.length > 0
          ? order.items.slice(0, BLUEPRINT_LIMITS.maxOrderItems).map((it) => {
              const role = roleMap?.[it.partNumber];
              const base: MemberOrderLineItem = {
                partNumber: truncateStr(it.partNumber, BLUEPRINT_LIMITS.partNumber) || 'PART',
                productName: truncateStr(it.productName, BLUEPRINT_LIMITS.productName) || it.partNumber,
                category: truncateStr(it.category, BLUEPRINT_LIMITS.category) || 'Plug',
                quantity: clampInt(it.quantity, 1, 1000000),
                unitPrice: clampInt(it.appliedUnitPrice, 0, 100000000),
                supplyAmount: clampInt(it.supplyAmount, 0, 100000000000),
              };
              if (role && role.trim().length > 0) {
                base.roleLabel = truncateStr(role, BLUEPRINT_LIMITS.roleLabel);
              }
              return base;
            })
          : [
              {
                partNumber: truncateStr(order.partNumber, BLUEPRINT_LIMITS.partNumber) || 'PART',
                productName:
                  truncateStr(order.productName, BLUEPRINT_LIMITS.productName) || order.partNumber,
                category: truncateStr(order.category, BLUEPRINT_LIMITS.category) || 'Plug',
                quantity: clampInt(order.quantity, 1, 1000000),
                unitPrice: clampInt(order.appliedUnitPrice, 0, 100000000),
                supplyAmount: clampInt(order.supplyAmount, 0, 100000000000),
              },
            ];

      const totalQuantity = clampInt(
        normalizedItems.reduce((sum, it) => sum + it.quantity, 0),
        1,
        10000000
      );
      const summaryRaw =
        normalizedItems.length === 1
          ? `${normalizedItems[0].partNumber} · ${normalizedItems[0].productName} (${normalizedItems[0].quantity.toLocaleString('ko-KR')}개)`
          : `${normalizedItems[0].partNumber} 외 ${normalizedItems.length - 1}종 (총 ${totalQuantity.toLocaleString('ko-KR')}개)`;

      const payload = {
        orderId: safeOrderId,
        uid: user.uid,
        memberEmail: truncateStr(user.email, BLUEPRINT_LIMITS.email),
        buyerName: truncateStr(order.buyerName, BLUEPRINT_LIMITS.name) || '주문자',
        phone: truncateStr(order.phone, BLUEPRINT_LIMITS.phone) || '-',
        companyName: truncateStr(order.taxInvoice?.companyName, BLUEPRINT_LIMITS.companyName),
        postalCode: truncateStr(order.postalCode, BLUEPRINT_LIMITS.postalCode),
        address: truncateStr(order.address, BLUEPRINT_LIMITS.address) || '-',
        addressDetail: truncateStr(order.addressDetail, BLUEPRINT_LIMITS.addressDetail),
        deliveryMemo: truncateStr(order.deliveryMemo, BLUEPRINT_LIMITS.deliveryMemo),
        issueTaxInvoice: Boolean(order.taxInvoice?.issueTaxInvoice),
        businessNumber: truncateStr(order.taxInvoice?.businessNumber, BLUEPRINT_LIMITS.businessNumber),
        taxEmail: truncateStr(order.taxInvoice?.taxEmail, BLUEPRINT_LIMITS.taxEmail),
        bundleLabel: truncateStr(order.bundleLabel, BLUEPRINT_LIMITS.bundleLabel),
        itemCount: clampInt(normalizedItems.length, 1, BLUEPRINT_LIMITS.maxOrderItems),
        totalQuantity,
        summaryText: truncateStr(summaryRaw, BLUEPRINT_LIMITS.summaryText) || safeOrderId,
        items: normalizedItems,
        supplyAmount: clampInt(order.supplyAmount, 0, 100000000000),
        vatAmount: clampInt(order.vatAmount, 0, 100000000000),
        shippingFee: clampInt(order.shippingFee, 0, 10000000),
        totalAmount: clampInt(order.totalAmount, 0, 100000000000),
        emailSubject:
          truncateStr(order.emailSubject, BLUEPRINT_LIMITS.emailSubject) || `[TE-PARTS] ${safeOrderId}`,
        emailRecipient:
          truncateStr(order.emailRecipient || 'neomeno@gmail.com', BLUEPRINT_LIMITS.email) ||
          'neomeno@gmail.com',
        status: '접수완료' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, 'memberOrders', safeOrderId), payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, orderPath);
      }
    },
    []
  );

  const requestCancelMemberOrder = useCallback(
    async (orderId: string) => {
      const safeOrderId = sanitizeDocId(orderId, BLUEPRINT_LIMITS.orderId);
      const orderPath = `memberOrders/${safeOrderId}`;
      try {
        await updateDoc(doc(db, 'memberOrders', safeOrderId), {
          status: '취소요청',
          updatedAt: serverTimestamp(),
        });
        showToast(`주문번호 ${safeOrderId} 취소 요청이 접수되었습니다.`);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, orderPath);
      }
    },
    [showToast]
  );

  const value = useMemo<MemberContextValue>(
    () => ({
      authReady,
      firebaseUser,
      isEmailVerified,
      memberProfile,
      memberLoading,
      isRegisteredActiveMember,
      isAdminUser,
      cartItems,
      cartCount: cartItems.length,
      memberOrders,
      authModalOpen,
      authModalReason,
      toastMessage,
      openAuthModal,
      closeAuthModal,
      showToast,
      dismissToast,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      resendVerificationEmail,
      refreshEmailVerification,
      requestPasswordReset,
      signOutMember,
      registerMember,
      updateMemberProfile,
      addToCart,
      addManyToCart,
      updateCartItemQty,
      removeCartItem,
      removeCartItems,
      clearCart,
      saveMemberOrder,
      requestCancelMemberOrder,
    }),
    [
      authReady,
      firebaseUser,
      isEmailVerified,
      memberProfile,
      memberLoading,
      isRegisteredActiveMember,
      isAdminUser,
      cartItems,
      memberOrders,
      authModalOpen,
      authModalReason,
      toastMessage,
      openAuthModal,
      closeAuthModal,
      showToast,
      dismissToast,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      resendVerificationEmail,
      refreshEmailVerification,
      requestPasswordReset,
      signOutMember,
      registerMember,
      updateMemberProfile,
      addToCart,
      addManyToCart,
      updateCartItemQty,
      removeCartItem,
      removeCartItems,
      clearCart,
      saveMemberOrder,
      requestCancelMemberOrder,
    ]
  );

  return <MemberContext.Provider value={value}>{children}</MemberContext.Provider>;
}

export function useMember(): MemberContextValue {
  const ctx = useContext(MemberContext);
  if (!ctx) {
    throw new Error('useMember must be used within a MemberProvider');
  }
  return ctx;
}
