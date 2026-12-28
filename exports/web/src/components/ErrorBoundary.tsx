import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = 'حدث خطأ غير متوقع في التطبيق.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        if (parsed.error.includes('permission-denied') || parsed.error.includes('Missing or insufficient')) {
          message = 'لا تملك صلاحية للوصول إلى هذه البيانات حالياً.';
        } else if (parsed.error.includes('Quota exceeded')) {
          message = 'تم تجاوز الحصة اليومية المجانية لقاعدة البيانات.';
        } else {
          message = 'تعذّر إتمام الاتصال بقاعدة البيانات. حاول إعادة تحميل الصفحة.';
        }
      }
    } catch {
      if (error.message) {
        message = error.message;
      }
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF6EE] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center">
            <div className="w-12 h-12 rounded-xl bg-[#EAE4D8] text-[#2A2D2F] flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#26292B] mb-2">
              تعذّر عرض هذه الصفحة
            </h2>
            <p className="text-sm text-[#50514E] mb-6 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-medium hover:bg-[#1D1F21] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
