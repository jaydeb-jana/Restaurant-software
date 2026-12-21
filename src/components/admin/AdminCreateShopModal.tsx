import { useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Upload, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { INDIAN_STATE_ENTRIES } from '../../lib/indian-states';
import { compressShopLogoFile } from '../../lib/image-upload';
import { ModalDialog } from '../ui/Primitives';
import { CustomSelect } from '../ui/CustomSelect';
import { AdminToggleSwitch } from './adminTypes';

const BUSINESS_HOUR_SLOTS: Array<{ value: string; label: string }> = (() => {
  const slots: Array<{ value: string; label: string }> = [];
  for (let h = 0; h < 24; h++) {
    for (const m of [0, 30]) {
      const hour12 = h % 12 === 0 ? 12 : h % 12;
      const ampm = h < 12 ? 'AM' : 'PM';
      const label = `${hour12}:${m === 0 ? '00' : '30'} ${ampm}`;
      slots.push({ value: label, label });
    }
  }
  return slots;
})();

export function AdminCreateShopModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Owner Account (no OTP required from Admin)
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Business Details (strictly separate from owner contact)
  const [logoUrl, setLogoUrl] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState('');
  const [name, setName] = useState('');
  const [businessPhone, setBusinessPhone] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [selectedState, setSelectedState] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [openTime, setOpenTime] = useState('11:00 AM');
  const [closeTime, setCloseTime] = useState('11:30 PM');
  const [isOpen24Hours, setIsOpen24Hours] = useState(false);
  const [description, setDescription] = useState('');

  // Tax & Payment
  const [taxRatePercent, setTaxRatePercent] = useState('5');
  const [taxInclusive, setTaxInclusive] = useState(true);
  const [gstin, setGstin] = useState('');
  const [upiId, setUpiId] = useState('');

  const [formError, setFormError] = useState('');

  const stateOptions = useMemo(
    () =>
      INDIAN_STATE_ENTRIES.map((st) => ({
        value: st.name,
        label: st.name,
        description: `${st.kind} · GST Code ${st.gstCode}`,
      })),
    []
  );

  function resetForm() {
    setOwnerName('');
    setOwnerEmail('');
    setOwnerPhone('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setLogoUrl('');
    setLogoError('');
    setName('');
    setBusinessPhone('');
    setBusinessEmail('');
    setSelectedState('');
    setCity('');
    setAddress('');
    setOpenTime('11:00 AM');
    setCloseTime('11:30 PM');
    setIsOpen24Hours(false);
    setDescription('');
    setTaxRatePercent('5');
    setTaxInclusive(true);
    setGstin('');
    setUpiId('');
    setFormError('');
  }

  async function handleLogoFile(file: File | undefined) {
    if (!file) return;
    setLogoError('');
    setUploadingLogo(true);
    try {
      const dataUrl = await compressShopLogoFile(file);
      setLogoUrl(dataUrl);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Unable to upload logo image.');
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  }

  const createMutation = useMutation({
    mutationFn: () => {
      const formattedHours = isOpen24Hours ? 'Open 24 Hours' : `${openTime} – ${closeTime}`;
      const safeTax = Number(taxRatePercent);
      return apiFetch('/api/super-admin/tenants', {
        method: 'POST',
        body: JSON.stringify({
          ownerName: ownerName.trim(),
          ownerEmail: ownerEmail.trim(),
          ownerPhone: ownerPhone.trim(),
          password,
          confirmPassword,
          name: name.trim(),
          businessPhone: businessPhone.trim(),
          businessEmail: businessEmail.trim(),
          state: selectedState,
          city: city.trim(),
          address: address.trim(),
          businessHours: formattedHours,
          description: description.trim(),
          logoUrl,
          taxRatePercent: Number.isFinite(safeTax) ? safeTax : 5,
          taxInclusive,
          gstin: gstin.trim().toUpperCase(),
          upiId: upiId.trim().toLowerCase(),
        }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-users'] });
      resetForm();
      onClose();
      addToast({ type: 'success', title: 'Shop and owner account created' });
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');

    if (ownerName.trim().length < 2) return setFormError('Enter owner full name.');
    if (!ownerEmail.trim()) return setFormError('Enter owner email address.');
    if (ownerPhone.replace(/\D/g, '').length < 10)
      return setFormError('Enter a valid 10-digit owner mobile number.');
    if (password.length < 8) return setFormError('Password must be at least 8 characters.');
    if (password !== confirmPassword) return setFormError('Passwords do not match.');
    if (name.trim().length < 2) return setFormError('Enter the restaurant or shop name.');
    if (businessPhone.replace(/\D/g, '').length < 10)
      return setFormError('Enter a valid 10-digit business public mobile number.');
    if (!selectedState) return setFormError('Select the business state.');
    if (address.trim().length < 5) return setFormError('Enter the complete business address.');

    createMutation.mutate();
  }

  const inputClass =
    'w-full h-9 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500';
  const labelClass = 'block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1';

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        setFormError('');
        onClose();
      }}
      title="Add Shop"
      subtitle="All signup details except mobile OTP verification"
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        {formError && (
          <div
            role="alert"
            className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
          >
            {formError}
          </div>
        )}

        {/* Section 1: Owner Account */}
        <section className="space-y-3">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Owner Account
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className={labelClass}>Owner Full Name *</label>
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Rajesh Sharma"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Owner Email *</label>
              <input
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="owner@example.com"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Owner Mobile Number *</label>
              <input
                type="tel"
                value={ownerPhone}
                onChange={(e) => setOwnerPhone(e.target.value)}
                placeholder="+91 9876543210"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Password (min 8 chars) *</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create password"
                  className={`${inputClass} pr-9`}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            <div>
              <label className={labelClass}>Confirm Password *</label>
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className={inputClass}
              />
            </div>
          </div>
        </section>

        {/* Section 2: Business & Shop Profile */}
        <section className="space-y-3">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Business Details
            </h3>
          </div>

          {/* Shop Logo */}
          <div className="flex items-center gap-3">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt="Shop logo preview"
                className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-[10px] font-medium text-slate-400 shrink-0">
                Logo
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleLogoFile(e.target.files?.[0])}
              />
              <button
                type="button"
                disabled={uploadingLogo}
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingLogo ? 'Uploading...' : logoUrl ? 'Change Logo' : 'Upload Logo'}</span>
              </button>
              {logoUrl && (
                <button
                  type="button"
                  onClick={() => setLogoUrl('')}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              )}
              {logoError && <span className="text-[11px] text-red-600">{logoError}</span>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className={labelClass}>Restaurant / Shop Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Spice House"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Business Public Mobile *</label>
              <input
                type="tel"
                value={businessPhone}
                onChange={(e) => setBusinessPhone(e.target.value)}
                placeholder="+91 9876543210"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Business Public Email</label>
              <input
                type="email"
                value={businessEmail}
                onChange={(e) => setBusinessEmail(e.target.value)}
                placeholder="hello@spicehouse.in"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>State *</label>
              <CustomSelect
                ariaLabel="Business state"
                value={selectedState}
                onChange={setSelectedState}
                placeholder="Select state"
                options={stateOptions}
              />
            </div>
            <div>
              <label className={labelClass}>City / Area</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Kolkata"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Complete Business Address *</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Shop 12, Park Street Main Road"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Opening Hours
                </label>
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <span>Open 24 Hours</span>
                  <AdminToggleSwitch
                    checked={isOpen24Hours}
                    onChange={setIsOpen24Hours}
                    label="Open 24 Hours"
                  />
                </div>
              </div>
              {!isOpen24Hours && (
                <div className="grid grid-cols-2 gap-3">
                  <CustomSelect
                    ariaLabel="Opening time"
                    size="sm"
                    value={openTime}
                    onChange={setOpenTime}
                    options={BUSINESS_HOUR_SLOTS}
                  />
                  <CustomSelect
                    ariaLabel="Closing time"
                    size="sm"
                    value={closeTime}
                    onChange={setCloseTime}
                    options={BUSINESS_HOUR_SLOTS}
                  />
                </div>
              )}
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Business Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short description shown on the shop website"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500"
              />
            </div>
          </div>
        </section>

        {/* Section 3: Tax & Payment */}
        <section className="space-y-3">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Tax & Payment
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>GST Tax Rate (%)</label>
              <input
                type="number"
                min={0}
                max={28}
                step="0.5"
                value={taxRatePercent}
                onChange={(e) => setTaxRatePercent(e.target.value)}
                className={`${inputClass} font-mono-num`}
              />
            </div>
            <div>
              <label className={labelClass}>GSTIN (Optional)</label>
              <input
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="19ABCDE1234F1Z5"
                className={`${inputClass} font-mono-num`}
              />
            </div>
            <div className="sm:col-span-2 flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Prices are Tax Inclusive
              </span>
              <AdminToggleSwitch
                checked={taxInclusive}
                onChange={setTaxInclusive}
                label="Prices are tax inclusive"
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>UPI ID (Optional)</label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="spicehouse@okaxis"
                className={`${inputClass} font-mono-num`}
              />
            </div>
          </div>
        </section>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setFormError('');
              onClose();
            }}
            className="h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="h-10 px-5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60 transition-colors"
          >
            {createMutation.isPending ? 'Creating...' : 'Create Shop & Owner'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
