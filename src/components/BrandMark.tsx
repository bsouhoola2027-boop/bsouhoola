import React from 'react';

interface BrandMarkProps {
  compact?: boolean;
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ compact = false, className = '' }) => {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width={compact ? 28 : 34}
        height={compact ? 24 : 30}
        viewBox="0 0 36 30"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M3 15L18 3L33 15"
          stroke="#2A2D2F"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="13.5" y="12.5" width="4" height="4" rx="0.8" fill="#8C8371" />
        <rect x="18.5" y="12.5" width="4" height="4" rx="0.8" fill="#8C8371" />
        <rect x="13.5" y="17.5" width="4" height="4" rx="0.8" fill="#8C8371" />
        <rect x="18.5" y="17.5" width="4" height="4" rx="0.8" fill="#8C8371" />
        <path
          d="M7 25.5C13.5 23 22.5 23 29 25.5"
          stroke="#B5AA93"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
      <span dir="ltr" className={`font-display font-extrabold tracking-tight text-[#26292B] ${compact ? 'text-lg' : 'text-xl'}`}>
        B.souHoolA
      </span>
    </span>
  );
};
