import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import type { FirestoreErrorInfo } from '../lib/firebase';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  friendlyMessage: string;
  detailHint: string | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      friendlyMessage: '일시적인 오류가 발생했습니다. 페이지를 새로고침해 주세요.',
      detailHint: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendlyMessage = '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
    let detailHint: string | null = null;

    try {
      const parsed = JSON.parse(error.message) as Partial<FirestoreErrorInfo>;
      if (parsed && typeof parsed.error === 'string' && parsed.operationType) {
        const lower = parsed.error.toLowerCase();
        if (lower.includes('quota')) {
          friendlyMessage =
            '데이터베이스 일일 무료 사용량 한도에 도달했습니다. 다음 날(태평양 표준시 자정) 초기화됩니다.';
        } else if (lower.includes('permission') || lower.includes('insufficient')) {
          friendlyMessage =
            '접근 권한을 확인할 수 없습니다. 로그인 상태 또는 회원 가입 여부를 다시 확인해 주세요.';
        } else {
          friendlyMessage = '데이터 저장 및 조회 중 오류가 발생했습니다. 다시 시도해 주세요.';
        }
        detailHint = `${parsed.operationType.toUpperCase()} · ${parsed.path ?? 'firestore'}`;
      }
    } catch {
      // Non-JSON standard runtime error
    }

    return {
      hasError: true,
      friendlyMessage,
      detailHint,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught error:', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, friendlyMessage: '', detailHint: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-slate-900">
              <AlertTriangle className="w-5 h-5 text-[#E95B1C] shrink-0" />
              <h1 className="text-base font-bold">화면을 불러오는 중 문제가 발생했습니다</h1>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">{this.state.friendlyMessage}</p>
            {this.state.detailHint && (
              <div className="text-xs font-mono text-slate-500 bg-slate-50 border border-slate-200 rounded px-3 py-2">
                {this.state.detailHint}
              </div>
            )}
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>페이지 새로고침</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
