import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { ExternalLink } from 'lucide-react';
import { sanitizeAdUrl } from '../lib/db';
import { db } from '../lib/firebase';
import type { Advertisement } from '../types';

export const DynamicAdBanner: React.FC = () => {
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const q = query(
      collection(db, 'advertisements'),
      where('isActive', '==', true),
      limit(30),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Advertisement, 'id'>) }))
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        setAds(list);
        setActiveIndex((prev) => (list.length === 0 ? 0 : prev % list.length));
      },
      (err) => {
        console.warn('Advertisements listener:', err);
        setAds([]);
      },
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (ads.length <= 1 || paused) return;
    const current = ads[activeIndex] || ads[0];
    const durationMs = Math.min(30, Math.max(2, Number(current?.durationSec) || 4)) * 1000;
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % ads.length);
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [ads, activeIndex, paused]);

  // Fallback when no active advertisements exist in Firestore
  if (ads.length === 0) {
    return (
      <div
        data-testid="ad-banner-fallback"
        className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-[#0054CC] via-[#0B73ED] to-[#CBE5FF] border border-[#96C8FF] shadow-[0_6px_18px_-10px_rgba(0,80,200,0.45)] min-h-[118px] sm:min-h-[132px] sm:flex-[1.08] flex items-stretch"
      >
        {/* Right side brand logo + slogan text in RTL */}
        <div className="relative z-10 w-[56%] py-2.5 pr-3 pl-1 flex flex-col items-center justify-center text-center">
          <div className="flex items-center gap-1.5 mb-0.5">
            <img
              src="/assets/brand/splash_b_icon.png"
              alt="B.souHooLA"
              className="w-5 h-5 sm:w-6 sm:h-6 rounded-md bg-white object-contain p-0.5 shadow-sm shrink-0"
            />
            <span dir="ltr" className="font-display font-extrabold text-[10px] sm:text-xs text-white/95 tracking-tight">
              B.souHooLA
            </span>
          </div>
          <h1 className="font-display font-extrabold text-[1.1rem] sm:text-[1.28rem] text-white leading-[1.2] drop-shadow-sm">
            الصعب بقى بسهولة
          </h1>
          <p className="mt-0.5 font-display font-extrabold text-[0.98rem] sm:text-[1.12rem] text-[#FFDA1A] leading-tight">
            - خليها علينا
          </p>
          <span className="mt-1 w-24 h-1 rounded-full bg-[#FFC107]" />
        </div>

        {/* Left side technician photo */}
        <div className="relative w-[44%] overflow-hidden">
          <img
            src="/assets/client_home/hero_technician.png"
            alt="فني منصة بسهولة"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top"
          />
          <div className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[#0B73ED] to-transparent" />
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="ad-banner-dynamic"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-[#0054CC] via-[#0B73ED] to-[#0044AA] border border-[#96C8FF] shadow-[0_6px_18px_-10px_rgba(0,80,200,0.45)] min-h-[118px] sm:min-h-[132px] sm:flex-[1.08]"
    >
      {ads.map((ad, idx) => {
        const isCurrent = idx === activeIndex;
        const safeImg = ad.imageUrl && !failedImages[ad.id] ? sanitizeAdUrl(ad.imageUrl) : '';
        const safeLink = sanitizeAdUrl(ad.linkUrl);

        const slideInner = (
          <div className="relative w-full h-full min-h-[118px] sm:min-h-[132px] flex items-stretch overflow-hidden">
            {safeImg && (
              <>
                <img
                  src={safeImg}
                  alt={ad.title}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages((prev) => ({ ...prev, [ad.id]: true }))
                  }
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#003488]/90 via-[#0046B5]/65 to-[#002866]/25" />
              </>
            )}

            <div className={`relative z-10 flex flex-col justify-center py-3 px-4 sm:px-5 text-right ${safeImg ? 'w-full' : 'w-full items-center text-center'}`}>
              <h2 className="font-display font-extrabold text-[1.08rem] sm:text-[1.28rem] text-white leading-[1.25] drop-shadow line-clamp-2">
                {ad.title}
              </h2>
              {ad.subtitle && (
                <p className="mt-1 text-[11px] sm:text-[13px] font-bold text-[#FFE875] leading-snug drop-shadow line-clamp-2">
                  {ad.subtitle}
                </p>
              )}
              {(ad.ctaText || safeLink) && (
                <div className="mt-1.5 inline-flex items-center gap-1 self-start rounded-full bg-white/95 text-[#004CC2] px-3 py-0.5 text-[10.5px] sm:text-xs font-extrabold shadow-sm">
                  <span>{ad.ctaText || 'اطلع على العرض'}</span>
                  {safeLink && <ExternalLink className="w-3 h-3" />}
                </div>
              )}
            </div>
          </div>
        );

        return (
          <div
            key={ad.id}
            aria-hidden={!isCurrent}
            className={`absolute inset-0 transition-all duration-700 ease-in-out ${
              isCurrent
                ? 'opacity-100 translate-x-0 scale-100 z-10 pointer-events-auto'
                : 'opacity-0 translate-x-3 scale-[1.02] z-0 pointer-events-none'
            }`}
          >
            {safeLink ? (
              <a
                href={safeLink}
                target={safeLink.startsWith('http') ? '_blank' : undefined}
                rel={safeLink.startsWith('http') ? 'noopener noreferrer' : undefined}
                className="block w-full h-full focus:outline-none"
                tabIndex={isCurrent ? 0 : -1}
              >
                {slideInner}
              </a>
            ) : (
              slideInner
            )}
          </div>
        );
      })}

      {/* Slide indicator dots */}
      {ads.length > 1 && (
        <div
          className="absolute bottom-1.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/25 backdrop-blur-sm"
          role="tablist"
          aria-label="شرائح الإعلانات"
        >
          {ads.map((ad, idx) => (
            <button
              key={ad.id}
              type="button"
              role="tab"
              aria-selected={idx === activeIndex}
              aria-label={`إعلان ${idx + 1}`}
              onClick={() => setActiveIndex(idx)}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === activeIndex ? 'w-5 bg-[#FFDA1A]' : 'w-1.5 bg-white/70 hover:bg-white'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
};
