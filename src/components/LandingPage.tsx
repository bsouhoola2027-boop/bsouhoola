import React, { useState } from 'react';
import { Users, Wrench } from 'lucide-react';
import type { ServiceCategory, UserRole } from '../types';

interface LandingPageProps {
  services: ServiceCategory[];
  onStartAuth: (preferredRole?: UserRole) => void;
  onGoToDashboard?: () => void;
  isSignedIn: boolean;
  userDisplayName?: string;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onStartAuth,
  onGoToDashboard,
  isSignedIn,
  userDisplayName,
}) => {
  const [providerImgErr, setProviderImgErr] = useState(false);
  const [clientImgErr, setClientImgErr] = useState(false);
  const [skylineErr, setSkylineErr] = useState(false);

  const handleSelectRole = (role: UserRole) => {
    if (isSignedIn && onGoToDashboard) {
      onGoToDashboard();
      return;
    }
    onStartAuth(role);
  };

  return (
    <div
      dir="rtl"
      className="relative min-h-[100dvh] w-full overflow-x-hidden bg-gradient-to-b from-[#EFF7FF] via-[#FFFFFF] to-[#F4F9FF] flex flex-col justify-between"
    >
      {/* Subtle Top Curved Background Accents (matching reference visual) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 420"
        preserveAspectRatio="none"
        className="pointer-events-none absolute top-0 inset-x-0 w-full h-[38vh] max-h-[380px] z-0"
      >
        <defs>
          <linearGradient id="bgWaveLeft" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0066E8" />
            <stop offset="100%" stopColor="#43A4FF" stopOpacity="0.18" />
          </linearGradient>
          <linearGradient id="bgWaveSoft" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#D7ECFF" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M0,0 L1440,0 L1440,180 C1220,290 980,140 720,210 C420,290 190,140 0,250 Z"
          fill="url(#bgWaveSoft)"
        />
        <path
          d="M0,0 L340,0 C220,85 110,165 0,260 Z"
          fill="url(#bgWaveLeft)"
          opacity="0.92"
        />
        <path
          d="M1440,0 L1180,0 C1270,70 1365,120 1440,175 Z"
          fill="#CBE5FF"
          opacity="0.65"
        />
      </svg>

      {/* Main Centered Interactive Content */}
      <main className="relative z-10 flex-1 w-full max-w-5xl mx-auto px-4 sm:px-8 pt-7 sm:pt-10 pb-4 flex flex-col items-center justify-center">
        {/* Brand Logo Lockup: Roof + B.souHoolA + الصعب بقى بسهولة + Golden Arc */}
        <div className="flex flex-col items-center text-center mb-5 sm:mb-7">
          <svg
            width="160"
            height="68"
            viewBox="0 0 180 76"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="w-[132px] h-auto sm:w-[168px] mb-1"
          >
            {/* House roof */}
            <path
              d="M18 52L90 8L162 52"
              stroke="#004DB3"
              strokeWidth="10"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Chimney */}
            <path d="M126 16H140V38" stroke="#004DB3" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            {/* 4-pane golden window */}
            <rect x="75" y="29" width="12.5" height="12.5" rx="1.8" fill="#FBBF24" />
            <rect x="92.5" y="29" width="12.5" height="12.5" rx="1.8" fill="#FBBF24" />
            <rect x="75" y="45.5" width="12.5" height="12.5" rx="1.8" fill="#FBBF24" />
            <rect x="92.5" y="45.5" width="12.5" height="12.5" rx="1.8" fill="#FBBF24" />
            {/* Subtle yellow swoosh under roof */}
            <path
              d="M26 65C64 53 116 53 154 65"
              stroke="#FBBF24"
              strokeWidth="6"
              strokeLinecap="round"
            />
          </svg>

          <h1
            dir="ltr"
            className="font-display font-extrabold text-[2.35rem] sm:text-[3.35rem] leading-[1.05] tracking-tight text-[#073486]"
          >
            B.souHoolA
          </h1>
          <p className="font-display font-extrabold text-[1.6rem] sm:text-[2.2rem] leading-tight text-[#0B8F20] mt-0.5">
            الصعب بقى بسهولة
          </p>

          {/* Golden Underline Brush Arc */}
          <svg
            width="240"
            height="18"
            viewBox="0 0 240 18"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="w-[195px] sm:w-[250px] mt-1"
          >
            <path
              d="M12 12C68 3 172 3 228 12"
              stroke="#FBBF24"
              strokeWidth="7"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Heading & Subtitle */}
        <div className="text-center mb-6 sm:mb-8">
          <h2 className="font-display font-extrabold text-[1.75rem] sm:text-[2.35rem] text-[#08245B] leading-snug">
            اختر نوع المستخدم
          </h2>
          <p className="font-body font-bold text-[1rem] sm:text-[1.2rem] text-[#142D5C] mt-1">
            من فضلك اختر نوع حسابك للمتابعة
          </p>
          {isSignedIn && onGoToDashboard && (
            <button
              type="button"
              onClick={onGoToDashboard}
              className="mt-3 text-sm font-bold text-[#004DB3] underline underline-offset-4 hover:text-[#073486] cursor-pointer"
            >
              {userDisplayName ? `متابعة إلى لوحة التحكم (${userDisplayName})` : 'متابعة إلى لوحة التحكم'}
            </button>
          )}
        </div>

        {/* Two Interactive Role Selection Cards (RTL: Right = عميل, Left = مقدم خدمة) */}
        <div className="w-full max-w-[760px] grid grid-cols-2 gap-3.5 sm:gap-7 items-stretch">
          {/* Card 1 (Right in RTL): عميل */}
          <button
            type="button"
            data-testid="select-client-role"
            onClick={() => handleSelectRole('client')}
            aria-label="اختيار عميل - أطلب الخدمة بكل سهولة"
            className="group relative flex flex-col w-full rounded-[24px] sm:rounded-[30px] bg-white p-[3px] border-[3px] border-[#0C9E28] shadow-[0_14px_30px_-10px_rgba(12,158,40,0.38)] hover:shadow-[0_18px_38px_-10px_rgba(12,158,40,0.52)] hover:-translate-y-1 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0C9E28]/40 transition-all duration-200 cursor-pointer overflow-hidden text-center"
          >
            <div className="relative flex-1 flex flex-col rounded-[19px] sm:rounded-[25px] overflow-hidden bg-[#DCF0FF]">
              {/* Family Photo */}
              <div className="relative w-full aspect-[4/4.05] overflow-hidden bg-gradient-to-b from-[#D4ECFF] to-[#EAF5FF]">
                {!clientImgErr ? (
                  <img
                    src="/assets/welcome/client_photo.png"
                    alt="أسرة سعيدة تختار خدمة عبر منصة بسهولة"
                    referrerPolicy="no-referrer"
                    onError={() => setClientImgErr(true)}
                    className="w-full h-full object-cover object-top scale-[1.03] group-hover:scale-[1.06] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Users className="w-16 h-16 text-[#0C9E28]" />
                  </div>
                )}
              </div>

              {/* Curved Green Bottom Action Section */}
              <div className="relative -mt-6 sm:-mt-8 pt-6 sm:pt-8 pb-4 sm:pb-6 px-2.5 sm:px-5 bg-gradient-to-b from-[#13B12E] via-[#0B9423] to-[#06771A] text-white flex flex-col items-center justify-center flex-1">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 400 44"
                  preserveAspectRatio="none"
                  className="absolute -top-[22px] sm:-top-[30px] inset-x-0 w-full h-[24px] sm:h-[32px]"
                >
                  <path
                    d="M0,44 C115,-8 285,-8 400,44 L400,44 L0,44 Z"
                    fill="#13B12E"
                  />
                </svg>

                <div className="relative z-10 -mt-3 sm:-mt-4 mb-1.5 sm:mb-2 w-10 h-10 sm:w-12 sm:h-12 flex items-center justify-center">
                  <Users className="w-8 h-8 sm:w-10 sm:h-10 text-white stroke-[2.2]" />
                </div>

                <span className="font-display font-extrabold text-[1.45rem] sm:text-[2.1rem] leading-tight">
                  عميل
                </span>
                <span className="font-body font-bold text-[0.78rem] sm:text-[1.05rem] text-white/95 mt-0.5 sm:mt-1 leading-snug">
                  أطلب الخدمة بكل سهولة
                </span>
              </div>
            </div>
          </button>

          {/* Card 2 (Left in RTL): مقدم خدمة */}
          <button
            type="button"
            data-testid="select-provider-role"
            onClick={() => handleSelectRole('provider')}
            aria-label="اختيار مقدم خدمة - أقدم خدماتك مع بسهولة"
            className="group relative flex flex-col w-full rounded-[24px] sm:rounded-[30px] bg-white p-[3px] border-[3px] border-[#0073E6] shadow-[0_14px_30px_-10px_rgba(0,95,214,0.38)] hover:shadow-[0_18px_38px_-10px_rgba(0,95,214,0.52)] hover:-translate-y-1 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0073E6]/40 transition-all duration-200 cursor-pointer overflow-hidden text-center"
          >
            <div className="relative flex-1 flex flex-col rounded-[19px] sm:rounded-[25px] overflow-hidden bg-[#DCF0FF]">
              {/* Technician Photo */}
              <div className="relative w-full aspect-[4/4.05] overflow-hidden bg-gradient-to-b from-[#D4ECFF] to-[#EAF5FF]">
                {!providerImgErr ? (
                  <img
                    src="/assets/welcome/provider_photo.png"
                    alt="فني صيانة محترف من منصة بسهولة"
                    referrerPolicy="no-referrer"
                    onError={() => setProviderImgErr(true)}
                    className="w-full h-full object-cover object-top scale-[1.03] group-hover:scale-[1.06] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Wrench className="w-16 h-16 text-[#0073E6]" />
                  </div>
                )}
              </div>

              {/* Curved Blue Bottom Action Section */}
              <div className="relative -mt-6 sm:-mt-8 pt-6 sm:pt-8 pb-4 sm:pb-6 px-2.5 sm:px-5 bg-gradient-to-b from-[#0A7AF0] via-[#0361CF] to-[#0045A8] text-white flex flex-col items-center justify-center flex-1">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 400 44"
                  preserveAspectRatio="none"
                  className="absolute -top-[22px] sm:-top-[30px] inset-x-0 w-full h-[24px] sm:h-[32px]"
                >
                  <path
                    d="M0,44 C115,-8 285,-8 400,44 L400,44 L0,44 Z"
                    fill="#0A7AF0"
                  />
                </svg>

                <div className="relative z-10 -mt-3 sm:-mt-4 mb-1.5 sm:mb-2 w-10 h-10 sm:w-12 sm:h-12 flex items-center justify-center">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    className="w-8 h-8 sm:w-10 sm:h-10 text-white"
                    aria-hidden="true"
                  >
                    <path
                      d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"
                      fill="currentColor"
                    />
                    <path
                      d="M4.5 4.5L9.5 9.5M14.5 14.5L19.5 19.5"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                <span className="font-display font-extrabold text-[1.45rem] sm:text-[2.1rem] leading-tight whitespace-nowrap">
                  مقدم خدمة
                </span>
                <span className="font-body font-bold text-[0.78rem] sm:text-[1.05rem] text-white/95 mt-0.5 sm:mt-1 leading-snug">
                  أقدم خدماتك مع بسهولة
                </span>
              </div>
            </div>
          </button>
        </div>
      </main>

      {/* Bottom Skyline & Curved Yellow/Blue Footer Wave */}
      <footer className="relative z-0 w-full mt-2 sm:mt-4 overflow-hidden">
        {!skylineErr && (
          <div className="w-full max-w-6xl mx-auto px-0 sm:px-4 -mb-3 sm:-mb-5">
            <img
              src="/assets/welcome/city_skyline.png"
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setSkylineErr(true)}
              className="w-full h-[90px] sm:h-[140px] md:h-[165px] object-cover object-bottom select-none pointer-events-none"
            />
          </div>
        )}

        <div className="relative w-full h-[54px] sm:h-[68px]">
          <svg
            aria-hidden="true"
            viewBox="0 0 1440 120"
            preserveAspectRatio="none"
            className="w-full h-full block"
          >
            <path
              d="M0,20 C420,98 1020,98 1440,18 L1440,120 L0,120 Z"
              fill="#FBBF24"
            />
            <path
              d="M0,38 C430,112 1010,112 1440,36 L1440,120 L0,120 Z"
              fill="#0060DF"
            />
          </svg>
          <div className="absolute inset-x-0 bottom-2 sm:bottom-2.5 flex flex-wrap items-center justify-center gap-3 sm:gap-4 text-[11px] sm:text-xs font-medium text-white/90 px-2">
            <button
              type="button"
              onClick={() => handleSelectRole('parts_shop')}
              className="hover:text-white underline underline-offset-2 cursor-pointer"
            >
              تسجيل محل قطع غيار
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              data-testid="landing-admin-login"
              onClick={() => handleSelectRole('admin')}
              className="hover:text-white underline underline-offset-2 cursor-pointer"
            >
              دخول الإدارة
            </button>
            <span aria-hidden="true">·</span>
            <span>B.souHoolA – بسهولة</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
