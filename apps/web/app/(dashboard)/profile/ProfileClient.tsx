'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { createClient } from '@/lib/supabase/client';
import UserAvatar from '@/components/UserAvatar';
import { Field, inputClass } from '@/components/ui/Field';
import { ErrorSummary } from '@/components/ui/ErrorSummary';
import { Button, buttonClass } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Feedback';
import type { FieldErrors } from '@/lib/forms/fieldErrors';
import { normalizePhone, PHONE_HINT } from '@/lib/forms/phone';

const DICEBEAR_PRESETS = [
  'https://api.dicebear.com/9.x/thumbs/svg?seed=Orion&backgroundColor=b6e3f4',
  'https://api.dicebear.com/9.x/thumbs/svg?seed=Mira&backgroundColor=d1d4f9',
  'https://api.dicebear.com/9.x/thumbs/svg?seed=Zephyr&backgroundColor=c0aede',
  'https://api.dicebear.com/9.x/thumbs/svg?seed=Kai&backgroundColor=ffd5dc',
  'https://api.dicebear.com/9.x/thumbs/svg?seed=Nova&backgroundColor=ffdfbf',
  'https://api.dicebear.com/9.x/thumbs/svg?seed=River&backgroundColor=c1f4c5',
  'https://api.dicebear.com/9.x/thumbs/svg?seed=Sage&backgroundColor=b6e3f4',
  'https://api.dicebear.com/9.x/thumbs/svg?seed=Atlas&backgroundColor=ffd5dc',
];

// `sms: true` marks the only notification type SMS and WhatsApp apply to so
// far — a deliberately narrow, code-level allowlist (not just "whatever the
// DB preference says"), matching NotificationsService's own
// SMS_ELIGIBLE_TYPES / WHATSAPP_ELIGIBLE_TYPES.
const NOTIF_TYPES: { key: string; label: string; desc: string; roles: string[]; sms?: boolean }[] = [
  { key: 'ABSENT_STUDENT',   label: 'Student absence',    desc: 'When your child is marked absent',         roles: ['PARENT'], sms: true },
  { key: 'NEW_ANNOUNCEMENT', label: 'Announcements',      desc: 'When the school posts an announcement',    roles: ['PARENT', 'TEACHER', 'STUDENT', 'ADMIN'] },
  { key: 'HOMEWORK_ASSIGNED',label: 'Homework alerts',    desc: 'When new homework is assigned',            roles: ['PARENT', 'STUDENT'] },
  { key: 'NEW_MESSAGE',      label: 'Messages',           desc: 'When you receive a new message',           roles: ['PARENT', 'TEACHER'] },
];

const MIN_PASSWORD = 8;
const PROFILE_LABELS = { fullName: 'Full name', phone: 'Phone' };
const PROFILE_IDS = { fullName: 'profile-name', phone: 'profile-phone' };
const PW_LABELS = { newPassword: 'New password', confirmPassword: 'Confirm new password' };
const PW_IDS = { newPassword: 'profile-new-password', confirmPassword: 'profile-confirm-password' };

function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 items-center rounded-full shrink-0 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${on ? 'bg-slate-900' : 'bg-slate-300'}`}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  );
}

export default function ProfileClient({
  fullName: initialFullName,
  email,
  phone: initialPhone,
  role,
  avatarUrl: initialAvatarUrl,
  notifPrefs: initialNotifPrefs,
}: {
  fullName: string;
  email: string;
  phone: string;
  role: string;
  avatarUrl: string | null;
  notifPrefs: { notification_type: string; email_enabled: boolean; sms_enabled: boolean; whatsapp_enabled: boolean }[];
}) {
  const router = useRouter();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Avatar state
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatarUrl);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [showPresets, setShowPresets] = useState(false);

  // Profile info form. `savedName` is the name as last saved: the avatar
  // save has to send a name, and it used to send whatever was typed in the
  // box, silently saving an edit the user had not saved.
  const [savedName, setSavedName] = useState(initialFullName);
  const [fullName, setFullName] = useState(initialFullName);
  const [phone, setPhone] = useState(initialPhone);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileErrors, setProfileErrors] = useState<FieldErrors>({});
  const [profileError, setProfileError] = useState<string | null>(null);

  // Notification preferences
  const [notifPrefs, setNotifPrefs] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const t of NOTIF_TYPES) map[t.key] = true; // default on
    for (const p of initialNotifPrefs) map[p.notification_type] = p.email_enabled;
    return map;
  });
  // SMS defaults to off (opt-in), matching notification_preferences.sms_enabled's own DB default.
  const [smsPrefs, setSmsPrefs] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const t of NOTIF_TYPES) map[t.key] = false;
    for (const p of initialNotifPrefs) map[p.notification_type] = p.sms_enabled;
    return map;
  });
  // WhatsApp is opt-in too: Meta requires the recipient's consent, and this toggle is it.
  const [waPrefs, setWaPrefs] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const t of NOTIF_TYPES) map[t.key] = false;
    for (const p of initialNotifPrefs) map[p.notification_type] = p.whatsapp_enabled ?? false;
    return map;
  });
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsError, setPrefsError] = useState('');

  // Password form
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [pwErrors, setPwErrors] = useState<FieldErrors>({});
  const [pwError, setPwError] = useState<string | null>(null);

  async function saveAvatar(url: string) {
    setAvatarSaving(true);
    setAvatarError('');
    try {
      await apiFetch('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: savedName.trim() || 'User', avatarUrl: url }),
      });
      setAvatarUrl(url);
      setShowPresets(false);
      toast.success('Profile picture updated');
      router.refresh();
    } catch (err) {
      // Was followed by "run migration … in Supabase SQL editor": not
      // something a parent or teacher can act on.
      console.error('avatar save failed', err);
      setAvatarError('Could not save your picture. Please try again later, or tell your school admin if it keeps happening.');
    } finally {
      setAvatarSaving(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setAvatarError('Choose a JPG, PNG or WebP photo.');
      e.target.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError(`That photo is ${(file.size / 1024 / 1024).toFixed(1)} MB. Choose one under 2 MB.`);
      e.target.value = '';
      return;
    }

    setAvatarSaving(true);
    setAvatarError('');
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      const mimeToExt: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
      const ext = mimeToExt[file.type] ?? 'jpg';
      // Always overwrite the same slot so old files don't accumulate
      const path = `${user.id}/avatar.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, file, { upsert: true, contentType: file.type || 'image/jpeg' });
      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(path);
      // Bust cache so the browser fetches the new image
      await saveAvatar(`${publicUrl}?t=${Date.now()}`);
    } catch (err) {
      console.error('avatar upload failed', err);
      setAvatarError('Could not upload your photo. Check your connection and try again.');
      setAvatarSaving(false);
    }
    // reset file input so the same file can be re-selected
    e.target.value = '';
  }

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);
    const name = fullName.trim();
    const normalized = normalizePhone(phone);
    const errs: FieldErrors = {};
    if (name.length < 2) errs.fullName = 'Enter your full name';
    if (normalized && !/^\+\d{7,15}$/.test(normalized)) errs.phone = `Enter a valid phone number, ${PHONE_HINT}`;
    setProfileErrors(errs);
    if (Object.keys(errs).length) return;

    setSavingProfile(true);
    try {
      await apiFetch('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: name, phone: normalized || undefined }),
      });
      setSavedName(name);
      setPhone(normalized);
      toast.success('Your details are saved');
      router.refresh();
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not save your details. Please try again.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setPwError(null);
    const errs: FieldErrors = {};
    if (newPassword.length < MIN_PASSWORD) errs.newPassword = `Use at least ${MIN_PASSWORD} characters`;
    if (!confirmPassword) errs.confirmPassword = 'Type the new password again';
    else if (newPassword !== confirmPassword) errs.confirmPassword = 'The two passwords don’t match';
    setPwErrors(errs);
    if (Object.keys(errs).length) return;

    setSavingPassword(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password changed');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Could not change your password. Please try again.');
    } finally {
      setSavingPassword(false);
    }
  }

  async function savePrefs() {
    setSavingPrefs(true);
    setPrefsError('');
    try {
      await apiFetch('/users/me/notification-preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          prefs: Object.entries(notifPrefs).map(([type, emailEnabled]) => ({
            type,
            emailEnabled,
            smsEnabled: smsPrefs[type] ?? false,
            whatsappEnabled: waPrefs[type] ?? false,
          })),
        }),
      });
      toast.success('Notification preferences saved');
    } catch (err) {
      // Was `catch { /* ignore */ }`: a failed save looked like a saved one.
      setPrefsError(err instanceof Error ? err.message : 'Could not save your preferences. Please try again.');
    } finally {
      setSavingPrefs(false);
    }
  }

  const nameDirty = fullName.trim() !== savedName.trim() || normalizePhone(phone) !== normalizePhone(initialPhone);
  const visibleTypes = NOTIF_TYPES.filter((t) => t.roles.includes(role.toUpperCase()));

  return (
    <div className="space-y-6">
      {/* Avatar section */}
      <section aria-labelledby="avatar-heading" className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 id="avatar-heading" className="text-base font-semibold text-slate-800">Profile picture</h2>

        <div className="flex flex-wrap items-center gap-4">
          <UserAvatar name={savedName || 'U'} avatarUrl={avatarUrl} size={72} />
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-800">{savedName || 'Your name'}</p>
            {role && (
              <span className="text-xs font-medium bg-slate-100 text-slate-600 px-2 py-0.5 rounded capitalize">
                {role.toLowerCase()}
              </span>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="secondary" size="sm" aria-expanded={showPresets} onClick={() => setShowPresets((v) => !v)} disabled={avatarSaving}>
                {showPresets ? 'Hide pictures' : 'Choose a picture'}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()} loading={avatarSaving} loadingText="Saving…">
                Upload a photo
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                aria-label="Upload a photo"
                onChange={handleFileUpload}
              />
            </div>
          </div>
        </div>

        {showPresets && (
          <div role="group" aria-label="Pictures to choose from" className="grid grid-cols-4 sm:grid-cols-8 gap-2">
            {DICEBEAR_PRESETS.map((url, i) => (
              <button
                key={url}
                type="button"
                onClick={() => saveAvatar(url)}
                disabled={avatarSaving}
                aria-pressed={avatarUrl === url}
                aria-label={`Picture ${i + 1} of ${DICEBEAR_PRESETS.length}`}
                className={`justify-self-center rounded-full overflow-hidden border-2 transition-transform hover:scale-110 motion-reduce:hover:scale-100 ${
                  avatarUrl === url ? 'border-slate-800' : 'border-transparent'
                }`}
              >
                <img src={url} alt="" className="w-11 h-11" />
              </button>
            ))}
          </div>
        )}

        {avatarError && <p role="alert" className="text-sm text-rose-700">{avatarError}</p>}
      </section>

      {/* Profile info */}
      <form onSubmit={handleProfileSave} noValidate aria-labelledby="details-heading" className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 id="details-heading" className="text-base font-semibold text-slate-800">Personal information</h2>
        <ErrorSummary errors={profileErrors} labels={PROFILE_LABELS} ids={PROFILE_IDS} message={profileError} />

        <Field id={PROFILE_IDS.fullName} label={PROFILE_LABELS.fullName} error={profileErrors.fullName} required>
          {(p) => <input {...p} value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={100} autoComplete="name" className={inputClass} />}
        </Field>

        <Field id="profile-email" label="Email" hint="Ask your school admin if your email needs changing.">
          {(p) => <input {...p} value={email} readOnly className={`${inputClass} bg-slate-50 text-slate-600`} />}
        </Field>

        <Field id={PROFILE_IDS.phone} label={`${PROFILE_LABELS.phone} (optional)`} hint={PHONE_HINT} error={profileErrors.phone}>
          {(p) => <input {...p} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} autoComplete="tel" className={inputClass} />}
        </Field>

        <Button type="submit" loading={savingProfile} loadingText="Saving…">Save changes</Button>
        {nameDirty && !savingProfile && <span className="ml-3 text-sm text-slate-600">You have unsaved changes.</span>}
      </form>

      {/* Password */}
      <form onSubmit={handlePasswordChange} noValidate aria-labelledby="password-heading" className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 id="password-heading" className="text-base font-semibold text-slate-800">Change password</h2>
        <ErrorSummary errors={pwErrors} labels={PW_LABELS} ids={PW_IDS} message={pwError} />
        {/* Lets password managers tie the new password to this account. */}
        <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />

        <Field id={PW_IDS.newPassword} label={PW_LABELS.newPassword} hint={`At least ${MIN_PASSWORD} characters.`} error={pwErrors.newPassword} required>
          {(p) => <input {...p} type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputClass} />}
        </Field>
        <Field id={PW_IDS.confirmPassword} label={PW_LABELS.confirmPassword} error={pwErrors.confirmPassword} required>
          {(p) => <input {...p} type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={inputClass} />}
        </Field>

        <Button type="submit" loading={savingPassword} loadingText="Changing…">Change password</Button>
      </form>

      {/* Notification preferences */}
      <section aria-labelledby="prefs-heading" className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 id="prefs-heading" className="text-base font-semibold text-slate-800">Notification preferences</h2>
          <p className="text-sm text-slate-600 mt-0.5">Choose what you also get by email (and, for absences, SMS or WhatsApp). You always see notifications in the app.</p>
        </div>

        <ul className="divide-y divide-slate-100">
          {visibleTypes.map((t) => (
            <li key={t.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800">{t.label}</p>
                <p className="text-sm text-slate-600">{t.desc}</p>
              </div>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  Email
                  <Switch on={notifPrefs[t.key] ?? true} label={`${t.label} by email`}
                    onChange={() => setNotifPrefs((p) => ({ ...p, [t.key]: !(p[t.key] ?? true) }))} />
                </label>
                {t.sms ? (
                  <>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      SMS
                      <Switch on={smsPrefs[t.key] ?? false} label={`${t.label} by SMS`}
                        onChange={() => setSmsPrefs((p) => ({ ...p, [t.key]: !(p[t.key] ?? false) }))} />
                    </label>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      WhatsApp
                      <Switch on={waPrefs[t.key] ?? false} label={`${t.label} by WhatsApp`}
                        onChange={() => setWaPrefs((p) => ({ ...p, [t.key]: !(p[t.key] ?? false) }))} />
                    </label>
                  </>
                ) : (
                  <span className="text-xs text-slate-500">Email only</span>
                )}
              </div>
            </li>
          ))}
        </ul>

        {prefsError && <p role="alert" className="text-sm text-rose-700">{prefsError}</p>}
        <Button onClick={savePrefs} loading={savingPrefs} loadingText="Saving…">Save preferences</Button>
      </section>

      {/* Data & privacy */}
      <section aria-labelledby="privacy-heading" className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h2 id="privacy-heading" className="text-base font-semibold text-slate-800">Data &amp; privacy</h2>
        <p className="text-sm text-slate-600">Download a copy of the information the school holds about you.</p>
        <a href="/api/export" download className={buttonClass('secondary')}>Download my data (JSON)</a>
      </section>
    </div>
  );
}
