import React, { useState } from 'react';
import { MessageSquare, Power, Store } from 'lucide-react';
import { createTicket, updatePartsShopProfile } from '../lib/db';
import { formatFirestoreErrorAr } from '../lib/firebase';
import { EGYPT_PHONE_ERROR, normalizeEgyptianMobile, toLocalEgyptianDisplay } from '../lib/phone';
import {
  PROVIDER_STATUS_LABELS_AR,
  type PartsShop,
  type ServiceCategory,
  type UserProfile,
} from '../types';

interface PartsShopDashboardProps {
  profile: UserProfile;
  shop: PartsShop;
  services: ServiceCategory[];
}

export const PartsShopDashboard: React.FC<PartsShopDashboardProps> = ({
  profile,
  shop,
  services,
}) => {
  const [shopName, setShopName] = useState(shop.shopName);
  const [specialtyId, setSpecialtyId] = useState(shop.specialtyId);
  const [businessPhone, setBusinessPhone] = useState(
    toLocalEgyptianDisplay(shop.businessPhone || profile.phone),
  );
  const [partsSummary, setPartsSummary] = useState(shop.partsSummary || '');

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    let normalizedPhone = '';
    if (businessPhone.trim()) {
      const validPhone = normalizeEgyptianMobile(businessPhone);
      if (!validPhone) {
        setError(EGYPT_PHONE_ERROR);
        return;
      }
      normalizedPhone = validPhone;
    }
    setBusy(true);
    try {
      const svc = services.find((s) => s.id === specialtyId);
      await updatePartsShopProfile(shop.uid, {
        shopName: shopName.trim(),
        specialtyId: svc?.id || specialtyId,
        specialtyName: svc?.nameAr || shop.specialtyName,
        businessPhone: normalizedPhone,
        partsSummary: partsSummary.trim(),
      });
      setNotice('تم تحديث بيانات محل قطع الغيار بنجاح.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleOpen = async () => {
    try {
      await updatePartsShopProfile(shop.uid, { isOpen: !shop.isOpen });
      setNotice(!shop.isOpen ? 'تم تغيير حالة المحل إلى مفتوح.' : 'تم تغيير حالة المحل إلى مغلق.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    }
  };

  const handleContactAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await createTicket({
        user: profile,
        type: 'parts_contact',
        subject,
        message,
      });
      setSubject('');
      setMessage('');
      setNotice('تم إرسال رسالتك للإدارة بنجاح.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-xl bg-[#EAE4D8] text-[#2A2D2F] flex items-center justify-center shrink-0">
            <Store className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-[#6E6D68]">
              كود المحل: <span className="font-mono-tabular font-bold">{shop.userCode}</span> ·{' '}
              {PROVIDER_STATUS_LABELS_AR[shop.status]}
            </p>
            <h1 className="font-display text-2xl font-extrabold text-[#1D1F21]">{shop.shopName}</h1>
            <p className="text-sm text-[#50514E]">
              {shop.specialtyName}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleToggleOpen}
          className={`inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl text-sm font-bold cursor-pointer ${
            shop.isOpen ? 'bg-[#2A2D2F] text-[#FAF6EE]' : 'bg-[#EAE4D8] text-[#26292B]'
          }`}
        >
          <Power className="w-4 h-4" />
          {shop.isOpen ? 'الحالة: مفتوح' : 'الحالة: مغلق'}
        </button>
      </div>

      {error && <div className="p-4 rounded-xl bg-[#FDF2F2] border border-[#E6B8B8] text-[#8B2626] text-sm">{error}</div>}
      {notice && <div className="p-4 rounded-xl bg-[#F2F6F0] border border-[#C5D6BF] text-[#2F5227] text-sm">{notice}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-6">
          <h2 className="font-display text-xl font-bold text-[#1D1F21] mb-4">بيانات المحل وقطع الغيار</h2>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-[#3A3D3F] mb-1">اسم المحل</label>
                <input
                  type="text"
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#3A3D3F] mb-1">التخصص</label>
                <select
                  value={specialtyId}
                  onChange={(e) => setSpecialtyId(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                >
                  {(services.length > 0 ? services : [{ id: 'plumbing', nameAr: 'السباكة' }]).map((s) => (
                    <option key={s.id} value={s.id}>{s.nameAr}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-[#3A3D3F] mb-1">رقم تواصل المحل</label>
              <input
                type="tel"
                dir="ltr"
                inputMode="tel"
                value={businessPhone}
                onChange={(e) => setBusinessPhone(e.target.value)}
                placeholder="01012345678"
                className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm font-mono-tabular text-right"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#3A3D3F] mb-1">الأصناف وقطع الغيار المتوفرة</label>
              <textarea
                rows={4}
                value={partsSummary}
                onChange={(e) => setPartsSummary(e.target.value)}
                placeholder="مثال: خلاطات، محابس، مواسير PPR، مستلزمات سخانات..."
                className="w-full px-4 py-3 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[48px] px-8 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold cursor-pointer"
            >
              {busy ? 'جاري الحفظ...' : 'حفظ التعديلات'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-6">
            <h2 className="font-display text-lg font-bold text-[#1D1F21] mb-3 flex items-center gap-2">
              <MessageSquare className="w-5 h-5" />
              التواصل مع الإدارة
            </h2>
            <form onSubmit={handleContactAdmin} className="space-y-3">
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="عنوان الرسالة"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
              />
              <textarea
                rows={3}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="اكتب رسالتك للإدارة..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold cursor-pointer"
              >
                إرسال للإدارة
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
