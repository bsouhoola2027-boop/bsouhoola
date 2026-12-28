import React from 'react';
import { Camera, FolderOpen, MapPin, Mic, X } from 'lucide-react';

export type PermissionKind = 'location' | 'camera' | 'microphone' | 'files';

interface PermissionPromptModalProps {
  kind: PermissionKind | null;
  onConfirm: () => void;
  onCancel: () => void;
}

const PERMISSION_COPY: Record<
  PermissionKind,
  {
    title: string;
    description: string;
    confirmLabel: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  location: {
    title: 'السماح بتحديد الموقع الجغرافي',
    description:
      'يحتاج تطبيق بسهولة إلى موقع هاتفك (GPS) لتحديد موقعك الفعلي وعرض مقدمي الخدمات أو الطلبات القريبة منك داخل مصر وحساب المسافة بالكيلومتر. لا يتم عرض أي خرائط ولا يُطلب الموقع إلا عند ضغطك على هذا الزر.',
    confirmLabel: 'السماح وتحديد الموقع',
    Icon: MapPin,
  },
  camera: {
    title: 'السماح باستخدام الكاميرا',
    description:
      'نحتاج إلى إذن الكاميرا فقط عند رغبتك في تصوير صورة أو فيديو يوضح المشكلة أو مستندات التحقق لإرفاقه بطلبك.',
    confirmLabel: 'متابعة واستخدام الكاميرا',
    Icon: Camera,
  },
  microphone: {
    title: 'السماح باستخدام الميكروفون',
    description:
      'نحتاج إلى إذن الميكروفون فقط لتسجيل رسالتك الصوتية ووصف المشكلة لمقدم الخدمة المختص.',
    confirmLabel: 'متابعة وبدء التسجيل',
    Icon: Mic,
  },
  files: {
    title: 'السماح باختيار الصور والملفات',
    description:
      'نحتاج إلى إذن الوصول للصور والملفات فقط عند رغبتك في إرفاق صورة أو ملف من هاتفك مع الطلب أو حسابك.',
    confirmLabel: 'اختيار من الهاتف',
    Icon: FolderOpen,
  },
};

export const PERMISSION_DENIED_GUIDES_AR: Record<
  Exclude<PermissionKind, 'files'>,
  { title: string; summary: string; steps: string[] }
> = {
  location: {
    title: 'تم رفض صلاحية الموقع الجغرافي (GPS)',
    summary:
      'لا يمكن تحديد مقدمي الخدمات أو الطلبات القريبة بدون تفعيل صلاحية الموقع من إعدادات هاتفك أو المتصفح.',
    steps: [
      'على هاتف أندرويد: افتح «إعدادات الهاتف» ← «التطبيقات» ← «بسهولة» ← «الأذونات» ← «الموقع» ← اختر «السماح أثناء استخدام التطبيق».',
      'تأكد من تشغيل خدمة الموقع (GPS) من شريط الإشعارات في الهاتف.',
      'على المتصفح: اضغط على أيقونة القفل أو الإعدادات بجانب رابط الموقع ← «الأذونات» ← «الموقع» ← اختر «سماح»، ثم أعد المحاولة.',
    ],
  },
  camera: {
    title: 'تم رفض صلاحية الكاميرا',
    summary: 'لتصوير صورة أو فيديو للمشكلة، يرجى السماح بصلاحية الكاميرا من الإعدادات.',
    steps: [
      'على هاتف أندرويد: افتح «إعدادات الهاتف» ← «التطبيقات» ← «بسهولة» ← «الأذونات» ← «الكاميرا» ← اختر «السماح أثناء استخدام التطبيق».',
      'على المتصفح: اضغط على أيقونة القفل بجانب رابط الموقع ← «الكاميرا» ← اختر «سماح».',
    ],
  },
  microphone: {
    title: 'تم رفض صلاحية الميكروفون',
    summary: 'لتسجيل رسالة صوتية توضح المشكلة، يرجى السماح بصلاحية الميكروفون أو كتابة المشكلة نصياً.',
    steps: [
      'على هاتف أندرويد: افتح «إعدادات الهاتف» ← «التطبيقات» ← «بسهولة» ← «الأذونات» ← «الميكروفون» ← اختر «السماح أثناء استخدام التطبيق».',
      'على المتصفح: اضغط على أيقونة القفل بجانب رابط الموقع ← «الميكروفون» ← اختر «سماح».',
    ],
  },
};

export const PermissionPromptModal: React.FC<PermissionPromptModalProps> = ({
  kind,
  onConfirm,
  onCancel,
}) => {
  if (!kind) return null;
  const info = PERMISSION_COPY[kind];
  const Icon = info.Icon;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-[#07204D]/55 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white border-2 border-[#7FB9FF] rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#EAF3FF] text-[#0060DF] flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <h3 className="font-display font-extrabold text-base text-[#073486]">
              {info.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="إغلاق"
            className="p-1 text-[#5C7AA3] hover:text-[#073486] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-[#334E7B] leading-relaxed">{info.description}</p>

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            data-testid={`permission-confirm-${kind}`}
            onClick={onConfirm}
            className="flex-1 min-h-[46px] rounded-full bg-gradient-to-b from-[#0A7AF0] to-[#004CC2] text-white text-sm font-bold cursor-pointer hover:brightness-105"
          >
            {info.confirmLabel}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[46px] px-5 rounded-full bg-[#EAF3FF] text-[#073486] text-sm font-bold cursor-pointer hover:bg-[#DCEBFF]"
          >
            لاحقاً
          </button>
        </div>
      </div>
    </div>
  );
};

interface PermissionDeniedModalProps {
  kind: Exclude<PermissionKind, 'files'> | null;
  onRetry?: () => void;
  onClose: () => void;
}

export const PermissionDeniedModal: React.FC<PermissionDeniedModalProps> = ({
  kind,
  onRetry,
  onClose,
}) => {
  if (!kind) return null;
  const guide = PERMISSION_DENIED_GUIDES_AR[kind];
  const Icon = PERMISSION_COPY[kind].Icon;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-[#07204D]/55 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white border-2 border-[#F4B4BB] rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#FFF1F2] text-[#BE123C] flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <h3 className="font-display font-extrabold text-base text-[#881337]">
              {guide.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1 text-[#9F1239] hover:text-[#881337] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-[#4C1D24] leading-relaxed">{guide.summary}</p>

        <div className="rounded-2xl bg-[#FFF8F8] border border-[#FECDD3] p-3.5 space-y-2">
          <p className="text-xs font-extrabold text-[#881337]">طريقة تفعيل الصلاحية:</p>
          <ol className="list-decimal pr-4 space-y-1.5 text-xs text-[#4C1D24] leading-relaxed">
            {guide.steps.map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ol>
        </div>

        <div className="flex gap-2.5 pt-1">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="flex-1 min-h-[44px] rounded-full bg-gradient-to-b from-[#0A7AF0] to-[#004CC2] text-white text-xs font-bold cursor-pointer hover:brightness-105"
            >
              إعادة المحاولة
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`${onRetry ? 'px-5' : 'flex-1'} min-h-[44px] rounded-full bg-[#EAF3FF] text-[#073486] text-xs font-bold cursor-pointer hover:bg-[#DCEBFF]`}
          >
            حسناً
          </button>
        </div>
      </div>
    </div>
  );
};
