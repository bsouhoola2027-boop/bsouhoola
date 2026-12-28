import React, { useState } from 'react';
import { Phone, Search, ShieldCheck, UserCheck } from 'lucide-react';
import { searchUserByCode } from '../lib/db';
import { toLocalEgyptianDisplay } from '../lib/phone';
import {
  ACCOUNT_STATUS_LABELS_AR,
  PROVIDER_STATUS_LABELS_AR,
  ROLE_LABELS_AR,
  type ProviderProfile,
  type UserProfile,
} from '../types';

interface CodeSearchBoxProps {
  title?: string;
  placeholder?: string;
  users?: UserProfile[];
  providers?: ProviderProfile[];
}

interface SearchResultRow {
  uid: string;
  userCode: number;
  displayName: string;
  phone?: string;
  email?: string;
  primaryRole: keyof typeof ROLE_LABELS_AR;
  specialtyName?: string;
  accountStatus: keyof typeof ACCOUNT_STATUS_LABELS_AR;
  providerStatus?: keyof typeof PROVIDER_STATUS_LABELS_AR;
  governorate: string;
  city: string;
  district: string;
}

/**
 * Admin-only comprehensive search by User Code, Name, or Egyptian Phone Number.
 * Access to /userCodes list and /users directory is strictly blocked for non-admins by Firestore rules.
 */
export const CodeSearchBox: React.FC<CodeSearchBoxProps> = ({
  title = 'بحث شامل في المنصة (بكود المستخدم أو الاسم أو رقم الهاتف)',
  placeholder = 'أدخل كود المستخدم أو الاسم أو رقم الموبايل...',
  users = [],
  providers = [],
}) => {
  const [queryText, setQueryText] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResultRow[]>([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = queryText.trim();
    if (!raw) return;

    setLoading(true);
    setError('');
    setSearched(true);
    setResults([]);

    try {
      const normalizedQuery = raw.toLowerCase();
      const digitsOnly = raw.replace(/[^0-9]/g, '');
      const providerMap = new Map(providers.map((p) => [p.uid, p]));

      const matched = new Map<string, SearchResultRow>();

      for (const u of users) {
        const localPhone = toLocalEgyptianDisplay(u.phone || '');
        const matchCode = digitsOnly.length > 0 && String(u.userCode).includes(digitsOnly);
        const matchPhone =
          digitsOnly.length >= 3 &&
          (localPhone.includes(digitsOnly) || (u.phone || '').includes(digitsOnly));
        const matchName = u.displayName.toLowerCase().includes(normalizedQuery);

        if (matchCode || matchPhone || matchName) {
          const p = providerMap.get(u.uid);
          matched.set(u.uid, {
            uid: u.uid,
            userCode: u.userCode,
            displayName: u.displayName,
            phone: localPhone || u.phone,
            email: u.email,
            primaryRole: u.primaryRole,
            specialtyName: p?.specialtyName,
            accountStatus: u.accountStatus,
            providerStatus: p?.status,
            governorate: u.governorate,
            city: u.city,
            district: u.district,
          });
        }
      }

      // Also match provider profiles in case a provider name/code wasn't in the first loaded page of users
      for (const p of providers) {
        if (matched.has(p.uid)) continue;
        const matchCode = digitsOnly.length > 0 && String(p.userCode).includes(digitsOnly);
        const matchName = p.displayName.toLowerCase().includes(normalizedQuery);
        if (matchCode || matchName) {
          matched.set(p.uid, {
            uid: p.uid,
            userCode: p.userCode,
            displayName: p.displayName,
            primaryRole: 'provider',
            specialtyName: p.specialtyName,
            accountStatus: 'active',
            providerStatus: p.status,
            governorate: p.governorate,
            city: p.city,
            district: p.district,
          });
        }
      }

      // Direct Firestore lookup by exact numeric code if no local hit found
      if (digitsOnly.length >= 4 && /^\d+$/.test(raw)) {
        const found = await searchUserByCode(digitsOnly);
        if (found && !matched.has(found.userId)) {
          const p = providerMap.get(found.userId);
          matched.set(found.userId, {
            uid: found.userId,
            userCode: found.userCode,
            displayName: found.displayName,
            primaryRole: found.primaryRole,
            specialtyName: found.specialtyName || p?.specialtyName,
            accountStatus: found.accountStatus,
            providerStatus: p?.status,
            governorate: found.governorate,
            city: found.city,
            district: found.district,
          });
        }
      }

      setResults(Array.from(matched.values()).sort((a, b) => a.userCode - b.userCode));
    } catch {
      setError('تعذّر إتمام البحث الإداري حالياً. تأكد من صلاحيات حساب الإدارة.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      data-testid="admin-user-search"
      className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5"
    >
      <div className="flex items-center gap-2 mb-3">
        <ShieldCheck className="w-4 h-4 text-[#2A2D2F]" />
        <h3 className="font-display text-base font-bold text-[#26292B]">{title}</h3>
      </div>

      <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-[#26292B] text-sm focus:outline-none focus:ring-2 focus:ring-[#2A2D2F]/20 focus:border-[#2A2D2F]"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-medium hover:bg-[#1D1F21] transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Search className="w-4 h-4" />
          {loading ? 'جاري البحث...' : 'بحث'}
        </button>
      </form>

      {error && <p className="mt-3 text-sm text-[#A93226]">{error}</p>}
      {searched && !loading && !error && results.length === 0 && (
        <p className="mt-3 text-sm text-[#6E6D68]">
          لا يوجد حساب مطابق لعبارة البحث ({queryText.trim()}).
        </p>
      )}
      {results.length > 0 && (
        <div className="mt-4 pt-4 border-t border-[#E5E2DC] space-y-3">
          <p className="text-xs font-bold text-[#6E6D68]">نتائج البحث ({results.length})</p>
          {results.map((result) => (
            <div
              key={result.uid}
              className="p-3.5 rounded-xl bg-[#FAF6EE] border border-[#E5E2DC] flex flex-wrap items-start justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#EAE4D8] text-[#2A2D2F] flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-display font-bold text-[#26292B] text-base">
                    {result.displayName}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E6D68] mt-1">
                    <span className="font-mono-tabular font-semibold text-[#2A2D2F]">
                      كود: {result.userCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{ROLE_LABELS_AR[result.primaryRole]}</span>
                    {result.specialtyName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{result.specialtyName}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{ACCOUNT_STATUS_LABELS_AR[result.accountStatus]}</span>
                    {result.providerStatus && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>حالة الفني: {PROVIDER_STATUS_LABELS_AR[result.providerStatus]}</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-[#50514E] mt-1">
                    {result.city === 'GPS' || result.district === 'GPS'
                      ? `${result.governorate || 'مصر'} · موقع محدد عبر GPS`
                      : `${result.governorate} – ${result.city} – ${result.district}`}
                  </p>
                  {(result.phone || result.email) && (
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#26292B] mt-1">
                      {result.phone && (
                        <span className="inline-flex items-center gap-1 font-mono-tabular" dir="ltr">
                          <Phone className="w-3 h-3 text-[#6E6D68]" />
                          {result.phone}
                        </span>
                      )}
                      {result.email && (
                        <span className="text-[#6E6D68]" dir="ltr">
                          {result.email}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
