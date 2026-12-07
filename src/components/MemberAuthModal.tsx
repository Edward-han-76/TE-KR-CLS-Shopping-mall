import { CheckCircle2, KeyRound, LogIn, Mail, RefreshCw, UserPlus, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useMember } from '../context/MemberContext';
import { formatBusinessNumber, formatPhoneNumber } from '../utils/pricing';

interface MemberRegistrationFormProps {
  compact?: boolean;
  submitLabel?: string;
  onCompleted?: () => void;
}

type AuthMode = 'login' | 'signup' | 'reset';

function mapAuthErrorMessage(error: unknown, fallback: string): string {
  const code = (error as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Firebase 콘솔에서 "이메일/비밀번호" 로그인 방식이 아직 활성화되지 않았습니다. Firebase Console → Authentication → Sign-in method에서 이메일/비밀번호를 사용 설정해 주세요.';
    case 'auth/email-already-in-use':
      return '이미 가입된 이메일 주소입니다. "이메일 로그인" 탭에서 로그인해 주세요.';
    case 'auth/invalid-email':
      return '올바른 이메일 주소를 입력해 주세요.';
    case 'auth/weak-password':
      return '비밀번호는 6자 이상으로 입력해 주세요.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return '이메일 또는 비밀번호가 올바르지 않습니다.';
    case 'auth/too-many-requests':
      return '요청이 잠시 너무 많습니다. 잠시 후 다시 시도해 주세요.';
    default:
      return fallback;
  }
}

export function MemberRegistrationForm({
  compact = false,
  submitLabel = '간편 가입 완료',
  onCompleted,
}: MemberRegistrationFormProps) {
  const {
    firebaseUser,
    isEmailVerified,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resendVerificationEmail,
    refreshEmailVerification,
    requestPasswordReset,
    registerMember,
    signOutMember,
  } = useMember();

  const [authMode, setAuthMode] = useState<AuthMode>('login');

  // Email/Password credentials
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Member profile fields
  const [name, setName] = useState(firebaseUser?.displayName ?? '');
  const [phone, setPhone] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [businessNumber, setBusinessNumber] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [address, setAddress] = useState('');
  const [addressDetail, setAddressDetail] = useState('');
  const [taxEmail, setTaxEmail] = useState(firebaseUser?.email ?? '');
  const [showOptional, setShowOptional] = useState(!compact);

  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (firebaseUser) {
      setName((prev) => prev || firebaseUser.displayName || '');
      setTaxEmail((prev) => prev || firebaseUser.email || '');
    }
  }, [firebaseUser]);

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setInfoMsg(null);
    setSigningInGoogle(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(
        mapAuthErrorMessage(
          err,
          'Google 로그인 중 오류가 발생했습니다. 팝업 차단 설정을 확인해 주세요.'
        )
      );
    } finally {
      setSigningInGoogle(false);
    }
  }

  async function handleEmailLogin(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg('이메일과 비밀번호를 입력해 주세요.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setErrorMsg(mapAuthErrorMessage(err, '로그인 중 오류가 발생했습니다.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEmailSignUp(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg('이메일과 비밀번호를 입력해 주세요.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('비밀번호는 6자 이상으로 입력해 주세요.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('비밀번호 확인이 일치하지 않습니다.');
      return;
    }
    if (!name.trim() || !phone.trim()) {
      setErrorMsg('담당자명과 연락처를 모두 입력해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      await signUpWithEmail(email, password, {
        name: name.trim(),
        phone: phone.trim(),
        companyName: companyName.trim(),
        businessNumber: businessNumber.trim(),
        postalCode: postalCode.trim(),
        address: address.trim(),
        addressDetail: addressDetail.trim(),
        taxEmail: taxEmail.trim() || email.trim(),
      });
    } catch (err) {
      setErrorMsg(mapAuthErrorMessage(err, '이메일 회원 가입 중 오류가 발생했습니다.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePasswordReset(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      setErrorMsg('비밀번호를 재설정할 이메일 주소를 입력해 주세요.');
      return;
    }
    setSubmitting(true);
    try {
      await requestPasswordReset(email);
      setInfoMsg(
        '입력하신 이메일로 비밀번호 재설정 링크를 발송했습니다. 메일함을 확인해 주세요.'
      );
      setAuthMode('login');
    } catch (err) {
      setErrorMsg(mapAuthErrorMessage(err, '재설정 메일 발송에 실패했습니다.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckVerification() {
    setErrorMsg(null);
    setInfoMsg(null);
    setCheckingVerify(true);
    try {
      const verified = await refreshEmailVerification();
      if (verified) {
        onCompleted?.();
      } else {
        setErrorMsg(
          '아직 이메일 인증이 완료되지 않았습니다. 받은 편지함(또는 스팸함)에서 인증 링크를 먼저 클릭해 주세요.'
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : '인증 상태를 확인하는 중 오류가 발생했습니다.'
      );
    } finally {
      setCheckingVerify(false);
    }
  }

  async function handleResendVerification() {
    setErrorMsg(null);
    setInfoMsg(null);
    setResendingVerify(true);
    try {
      await resendVerificationEmail();
      setInfoMsg('인증 메일을 다시 발송했습니다. 메일함을 확인해 주세요.');
    } catch (err) {
      setErrorMsg(mapAuthErrorMessage(err, '인증 메일 재발송에 실패했습니다.'));
    } finally {
      setResendingVerify(false);
    }
  }

  async function handleSaveMemberProfile(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!name.trim() || !phone.trim()) {
      setErrorMsg('담당자명과 연락처를 모두 입력해 주세요.');
      return;
    }
    setSubmitting(true);
    try {
      await registerMember({
        name: name.trim(),
        phone: phone.trim(),
        companyName: companyName.trim(),
        businessNumber: businessNumber.trim(),
        postalCode: postalCode.trim(),
        address: address.trim(),
        addressDetail: addressDetail.trim(),
        taxEmail: taxEmail.trim(),
      });
      onCompleted?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : '가입 정보를 저장하는 중 오류가 발생했습니다.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  // ==================== STATE 1: NOT SIGNED IN ====================
  if (!firebaseUser) {
    return (
      <div className="space-y-5">
        {/* Mode Switcher Tabs: Email Login vs Email Sign-Up */}
        <div className="grid grid-cols-2 border border-slate-200 rounded-md overflow-hidden bg-slate-50 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setAuthMode('login');
              setErrorMsg(null);
              setInfoMsg(null);
            }}
            className={`py-2.5 transition-colors cursor-pointer ${
              authMode === 'login' || authMode === 'reset'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            이메일 로그인
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('signup');
              setErrorMsg(null);
              setInfoMsg(null);
            }}
            className={`py-2.5 transition-colors cursor-pointer ${
              authMode === 'signup'
                ? 'bg-[#E95B1C] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            이메일 간편 가입
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md leading-relaxed">
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md leading-relaxed">
            {infoMsg}
          </div>
        )}

        {/* Mode A: Email & Password Sign-In */}
        {authMode === 'login' && (
          <form onSubmit={handleEmailLogin} className="space-y-3.5">
            <div>
              <label htmlFor="auth-login-email" className="block text-xs font-medium text-slate-700 mb-1">
                이메일 주소
              </label>
              <input
                id="auth-login-email"
                type="email"
                required
                autoComplete="email"
                placeholder="name@company.co.kr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="auth-login-pw" className="block text-xs font-medium text-slate-700">
                  비밀번호
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('reset');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="text-[11px] text-slate-500 hover:text-[#E95B1C] underline cursor-pointer"
                >
                  비밀번호 재설정
                </button>
              </div>
              <input
                id="auth-login-pw"
                type="password"
                required
                autoComplete="current-password"
                placeholder="비밀번호 입력"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{submitting ? '로그인 중...' : '이메일로 로그인'}</span>
            </button>
          </form>
        )}

        {/* Mode B: Password Reset */}
        {authMode === 'reset' && (
          <form onSubmit={handlePasswordReset} className="space-y-3.5">
            <div className="text-xs text-slate-600 leading-relaxed">
              가입하신 이메일 주소를 입력하시면 비밀번호 재설정 링크를 보내드립니다.
            </div>
            <div>
              <label htmlFor="auth-reset-email" className="block text-xs font-medium text-slate-700 mb-1">
                가입 이메일 주소
              </label>
              <input
                id="auth-reset-email"
                type="email"
                required
                placeholder="name@company.co.kr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              >
                돌아가기
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] disabled:opacity-60 rounded-md cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{submitting ? '발송 중...' : '재설정 메일 보내기'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Mode C: Email & Password Sign-Up (Single-step with Name & Phone) */}
        {authMode === 'signup' && (
          <form onSubmit={handleEmailSignUp} className="space-y-3.5">
            <div>
              <label htmlFor="auth-signup-email" className="block text-xs font-medium text-slate-700 mb-1">
                이메일 주소 *
              </label>
              <input
                id="auth-signup-email"
                type="email"
                required
                maxLength={160}
                autoComplete="email"
                placeholder="name@company.co.kr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="auth-signup-pw" className="block text-xs font-medium text-slate-700 mb-1">
                  비밀번호 (6자 이상) *
                </label>
                <input
                  id="auth-signup-pw"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  placeholder="6자 이상 입력"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                />
              </div>
              <div>
                <label htmlFor="auth-signup-pw2" className="block text-xs font-medium text-slate-700 mb-1">
                  비밀번호 확인 *
                </label>
                <input
                  id="auth-signup-pw2"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  placeholder="비밀번호 재입력"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="auth-signup-name" className="block text-xs font-medium text-slate-700 mb-1">
                  성함 / 담당자명 *
                </label>
                <input
                  id="auth-signup-name"
                  type="text"
                  required
                  maxLength={80}
                  placeholder="홍길동"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                />
              </div>
              <div>
                <label htmlFor="auth-signup-phone" className="block text-xs font-medium text-slate-700 mb-1">
                  연락처 *
                </label>
                <input
                  id="auth-signup-phone"
                  type="tel"
                  required
                  maxLength={40}
                  placeholder="010-1234-5678"
                  value={phone}
                  onChange={(e) => setPhone(formatPhoneNumber(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                />
              </div>
            </div>

            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => setShowOptional((prev) => !prev)}
                className="text-xs font-medium text-slate-600 hover:text-[#E95B1C] underline underline-offset-2 cursor-pointer"
              >
                {showOptional
                  ? '회사 · 배송지 선택 항목 접기'
                  : '+ 회사명 · 사업자번호 · 기본 배송지 미리 입력 (선택)'}
              </button>
            </div>

            {showOptional && (
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="signup-company" className="block text-xs font-medium text-slate-700 mb-1">
                      상호 (회사명)
                    </label>
                    <input
                      id="signup-company"
                      type="text"
                      maxLength={120}
                      placeholder="(주)한국테크놀로지"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                    />
                  </div>
                  <div>
                    <label htmlFor="signup-biznum" className="block text-xs font-medium text-slate-700 mb-1">
                      사업자등록번호
                    </label>
                    <input
                      id="signup-biznum"
                      type="text"
                      maxLength={30}
                      placeholder="123-45-67890"
                      value={businessNumber}
                      onChange={(e) => setBusinessNumber(formatBusinessNumber(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="signup-addr" className="block text-xs font-medium text-slate-700 mb-1">
                    기본 배송지 주소
                  </label>
                  <input
                    id="signup-addr"
                    type="text"
                    maxLength={240}
                    placeholder="서울특별시 금천구 가산디지털1로 123"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{submitting ? '가입 처리 중...' : '이메일로 가입하고 인증 메일 받기'}</span>
            </button>
          </form>
        )}

        {/* Divider + Google Sign-In Option */}
        <div className="relative py-1">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-slate-200" />
          </div>
          <div className="relative flex justify-center">
            <span className="bg-white px-3 text-[11px] text-slate-400">또는 소셜 계정으로 바로 시작</span>
          </div>
        </div>

        <button
          type="button"
          disabled={signingInGoogle}
          onClick={handleGoogleLogin}
          className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
        >
          <LogIn className="w-4 h-4 text-[#E95B1C]" />
          <span>{signingInGoogle ? 'Google 계정 연결 중...' : 'Google 계정으로 간편 시작하기'}</span>
        </button>
      </div>
    );
  }

  // ==================== STATE 2: SIGNED IN VIA EMAIL, WAITING FOR EMAIL VERIFICATION ====================
  if (!isEmailVerified) {
    return (
      <div className="space-y-4">
        <div className="p-4 bg-orange-50/70 border border-orange-200 rounded-md space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Mail className="w-4 h-4 text-[#E95B1C] shrink-0" />
            <span>이메일 인증을 완료해 주세요</span>
          </div>
          <p className="text-xs text-slate-700 leading-relaxed">
            <span className="font-mono font-semibold text-slate-900">{firebaseUser.email}</span> 으로 인증 링크를 보냈습니다. 메일함(스팸함 포함)에서 링크를 클릭하신 후 아래{' '}
            <strong>이메일 인증 완료 확인</strong> 버튼을 눌러 주시면 즉시 가입이 완료됩니다.
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md leading-relaxed">
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md leading-relaxed">
            {infoMsg}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            disabled={checkingVerify}
            onClick={() => void handleCheckVerification()}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${checkingVerify ? 'animate-spin' : ''}`} />
            <span>{checkingVerify ? '인증 확인 중...' : '이메일 인증 완료 확인'}</span>
          </button>
          <button
            type="button"
            disabled={resendingVerify}
            onClick={() => void handleResendVerification()}
            className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            {resendingVerify ? '발송 중...' : '인증 메일 재발송'}
          </button>
        </div>

        <div className="text-right">
          <button
            type="button"
            onClick={() => void signOutMember()}
            className="text-xs text-slate-500 hover:text-slate-900 underline cursor-pointer"
          >
            다른 계정으로 로그인 / 로그아웃
          </button>
        </div>
      </div>
    );
  }

  // ==================== STATE 3: VERIFIED USER, COMPLETING MEMBER PROFILE ====================
  return (
    <form onSubmit={handleSaveMemberProfile} className="space-y-4">
      <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <div className="min-w-0">
            <div className="text-slate-500">인증 완료된 계정</div>
            <div className="font-mono font-semibold text-slate-900 truncate">
              {firebaseUser.email}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void signOutMember()}
          className="text-slate-500 hover:text-slate-900 underline shrink-0 cursor-pointer"
        >
          계정 변경
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label htmlFor="member-reg-name" className="block text-xs font-medium text-slate-700 mb-1">
            성함 / 담당자명 *
          </label>
          <input
            id="member-reg-name"
            type="text"
            required
            maxLength={80}
            placeholder="홍길동"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
          />
        </div>
        <div>
          <label htmlFor="member-reg-phone" className="block text-xs font-medium text-slate-700 mb-1">
            연락처 *
          </label>
          <input
            id="member-reg-phone"
            type="tel"
            required
            maxLength={40}
            placeholder="010-1234-5678"
            value={phone}
            onChange={(e) => setPhone(formatPhoneNumber(e.target.value))}
            className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
          />
        </div>
      </div>

      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowOptional((prev) => !prev)}
          className="text-xs font-medium text-slate-600 hover:text-[#E95B1C] underline underline-offset-2 cursor-pointer"
        >
          {showOptional
            ? '회사 · 배송지 선택 항목 접기'
            : '+ 회사명 · 사업자번호 · 기본 배송지 미리 입력하기 (선택)'}
        </button>
      </div>

      {showOptional && (
        <div className="space-y-3.5 pt-2 border-t border-slate-200">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="member-reg-company"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                상호 (회사명 · 선택)
              </label>
              <input
                id="member-reg-company"
                type="text"
                maxLength={120}
                placeholder="(주)한국테크놀로지"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
            </div>
            <div>
              <label
                htmlFor="member-reg-biznum"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                사업자등록번호 (선택)
              </label>
              <input
                id="member-reg-biznum"
                type="text"
                maxLength={30}
                placeholder="123-45-67890"
                value={businessNumber}
                onChange={(e) => setBusinessNumber(formatBusinessNumber(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label
                htmlFor="member-reg-postal"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                우편번호
              </label>
              <input
                id="member-reg-postal"
                type="text"
                maxLength={20}
                placeholder="08504"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="member-reg-addr"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                기본 배송지 주소 (선택)
              </label>
              <input
                id="member-reg-addr"
                type="text"
                maxLength={240}
                placeholder="서울특별시 금천구 가산디지털1로 123"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="member-reg-detail"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                상세 주소
              </label>
              <input
                id="member-reg-detail"
                type="text"
                maxLength={160}
                placeholder="에이스테크노타워 501호"
                value={addressDetail}
                onChange={(e) => setAddressDetail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
            </div>
            <div>
              <label
                htmlFor="member-reg-taxemail"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                세금계산서 수신 이메일
              </label>
              <input
                id="member-reg-taxemail"
                type="email"
                maxLength={160}
                placeholder="tax@company.co.kr"
                value={taxEmail}
                onChange={(e) => setTaxEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#E95B1C]"
              />
            </div>
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#E95B1C] hover:bg-[#D14A10] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
      >
        <UserPlus className="w-4 h-4" />
        <span>{submitting ? '가입 정보 저장 중...' : submitLabel}</span>
      </button>
    </form>
  );
}

export function MemberAuthModal() {
  const { authModalOpen, authModalReason, closeAuthModal, isRegisteredActiveMember } = useMember();

  useEffect(() => {
    if (authModalOpen && isRegisteredActiveMember) {
      closeAuthModal();
    }
  }, [authModalOpen, isRegisteredActiveMember, closeAuthModal]);

  if (!authModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="member-auth-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="member-auth-modal-title" className="text-base font-bold text-slate-900">
              TE-PARTS 회원 가입 · 로그인
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {authModalReason || '이메일 또는 Google 계정으로 가입 후 장바구니 및 주문 이력을 이용하세요.'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="창 닫기"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto">
          <MemberRegistrationForm onCompleted={closeAuthModal} />
        </div>
      </div>
    </div>
  );
}
