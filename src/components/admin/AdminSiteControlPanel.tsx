import React, { useEffect, useState } from 'react';
import { Globe, Monitor, Save, Sparkles } from 'lucide-react';
import type { PublicSiteSettings } from '../../types';
import { useApp } from '../../context/AppContext';

interface TimezonePresetItem {
  countryCode: string;
  countryName: string;
  timeZone: string;
  utcOffsetLabel: string;
}

interface AdminSiteControlPanelProps {
  adminToken: string;
  settings: PublicSiteSettings;
  onSaved: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export const AdminSiteControlPanel: React.FC<AdminSiteControlPanelProps> = ({
  adminToken,
  settings,
  onSaved,
  onNotice,
  onError,
}) => {
  const [siteName, setSiteName] = useState(settings.siteName);
  const [tagline, setTagline] = useState(settings.tagline);
  const [announcementEnabled, setAnnouncementEnabled] = useState(settings.announcementEnabled);
  const [announcementText, setAnnouncementText] = useState(settings.announcementText);
  const [announcementLink, setAnnouncementLink] = useState(settings.announcementLink);
  const [defaultTheme, setDefaultTheme] = useState<'dark' | 'light'>(settings.defaultTheme);
  const [enableLiveTv, setEnableLiveTv] = useState(settings.enableLiveTv);
  const [enable3dHero, setEnable3dHero] = useState(settings.enable3dHero);
  const [enableMatchTicker, setEnableMatchTicker] = useState(settings.enableMatchTicker);
  const [enableStandingsWidget, setEnableStandingsWidget] = useState(settings.enableStandingsWidget);
  const [maintenanceMode, setMaintenanceMode] = useState(settings.maintenanceMode);
  const { refreshTimezoneResolution } = useApp();
  const [maintenanceMessage, setMaintenanceMessage] = useState(settings.maintenanceMessage);
  const [saving, setSaving] = useState(false);

  // Country & Timezone policy state
  const [tzMode, setTzMode] = useState<'auto' | 'fixed'>('auto');
  const [defaultTimezone, setDefaultTimezone] = useState('Asia/Dhaka');
  const [fixedTimezone, setFixedTimezone] = useState('Asia/Dhaka');
  const [fixedCountry, setFixedCountry] = useState('Bangladesh');
  const [allowVisitorOverride, setAllowVisitorOverride] = useState(true);
  const [tzPresets, setTzPresets] = useState<TimezonePresetItem[]>([]);
  const [savingTz, setSavingTz] = useState(false);

  useEffect(() => {
    setSiteName(settings.siteName);
    setTagline(settings.tagline);
    setAnnouncementEnabled(settings.announcementEnabled);
    setAnnouncementText(settings.announcementText);
    setAnnouncementLink(settings.announcementLink);
    setDefaultTheme(settings.defaultTheme);
    setEnableLiveTv(settings.enableLiveTv);
    setEnable3dHero(settings.enable3dHero);
    setEnableMatchTicker(settings.enableMatchTicker);
    setEnableStandingsWidget(settings.enableStandingsWidget);
    setMaintenanceMode(settings.maintenanceMode);
    setMaintenanceMessage(settings.maintenanceMessage);
  }, [settings]);

  useEffect(() => {
    if (!adminToken) return;
    fetch('/api/admin/timezone', {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.config) return;
        setTzMode(d.config.mode === 'fixed' ? 'fixed' : 'auto');
        if (d.config.defaultTimezone) setDefaultTimezone(d.config.defaultTimezone);
        if (d.config.fixedTimezone) setFixedTimezone(d.config.fixedTimezone);
        if (d.config.fixedCountry) setFixedCountry(d.config.fixedCountry);
        setAllowVisitorOverride(d.config.allowVisitorOverride !== false);
        if (Array.isArray(d.presets)) setTzPresets(d.presets);
      })
      .catch(() => {});
  }, [adminToken]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/site-settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          siteName,
          tagline,
          announcementEnabled,
          announcementText,
          announcementLink,
          defaultTheme,
          enableLiveTv,
          enable3dHero,
          enableMatchTicker,
          enableStandingsWidget,
          maintenanceMode,
          maintenanceMessage,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to save site settings');
      await onSaved();
      onNotice('Branding, feature visibility & multi-device display defaults updated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTimezone = async () => {
    setSavingTz(true);
    try {
      const res = await fetch('/api/admin/timezone', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          mode: tzMode,
          defaultTimezone,
          fixedTimezone,
          fixedCountry,
          allowVisitorOverride,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to save timezone policy');
      await refreshTimezoneResolution();
      onNotice('Country & Timezone schedule policy saved cleanly.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save timezone settings');
    } finally {
      setSavingTz(false);
    }
  };

  const previewTimeZone = tzMode === 'fixed' ? fixedTimezone : defaultTimezone;
  let previewFormatted = '';
  try {
    previewFormatted = new Intl.DateTimeFormat('en-US', {
      timeZone: previewTimeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date());
  } catch {
    previewFormatted = 'Invalid IANA timezone';
  }

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Branding & Announcements */}
        <div className="bento-tile space-y-4 p-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <h2 className="font-heading text-base font-extrabold">Site Branding &amp; Announcements</h2>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">Site / App Brand Name</label>
              <input
                type="text"
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                required
                maxLength={48}
                className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">Tagline &amp; Footer Summary</label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                maxLength={140}
                className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-border/70 bg-surface-2 p-3.5 space-y-2.5">
              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-bold">
                <span>Top Announcement Banner</span>
                <input
                  type="checkbox"
                  checked={announcementEnabled}
                  onChange={(e) => setAnnouncementEnabled(e.target.checked)}
                  className="h-4 w-4 accent-lime-400"
                />
              </label>
              <input
                type="text"
                value={announcementText}
                onChange={(e) => setAnnouncementText(e.target.value)}
                placeholder="Matchday announcement text (e.g. Champions League Final Live in 4K)"
                className="min-h-[38px] w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
              <input
                type="text"
                value={announcementLink}
                onChange={(e) => setAnnouncementLink(e.target.value)}
                placeholder="Optional link (/tv or https://...)"
                className="min-h-[38px] w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-2.5">
              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-bold">
                <span>Maintenance Notice Banner</span>
                <input
                  type="checkbox"
                  checked={maintenanceMode}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                  className="h-4 w-4 accent-amber-400"
                />
              </label>
              <input
                type="text"
                value={maintenanceMessage}
                onChange={(e) => setMaintenanceMessage(e.target.value)}
                placeholder="Maintenance notice displayed to visitors"
                className="min-h-[38px] w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Cross-Device Defaults & Feature Flags */}
        <div className="bento-tile space-y-4 p-5">
          <div className="flex items-center gap-2">
            <Monitor className="h-4 w-4 text-primary" />
            <h2 className="font-heading text-base font-extrabold">Modules &amp; Multi-Device Defaults</h2>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">Default Theme</label>
            <select
              value={defaultTheme}
              onChange={(e) => setDefaultTheme(e.target.value as 'dark' | 'light')}
              className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs font-semibold focus:border-primary focus:outline-none"
            >
              <option value="dark">Dark Stadium</option>
              <option value="light">Light Clean</option>
            </select>
          </div>

          <div className="space-y-2.5 rounded-xl border border-border/70 bg-surface-2 p-3.5">
            {[
              {
                label: 'Enable Live TV & Sports IPTV Hub',
                checked: enableLiveTv,
                set: setEnableLiveTv,
              },
              {
                label: 'Enable 3D Stadium Backdrop on Home Hero',
                checked: enable3dHero,
                set: setEnable3dHero,
              },
              {
                label: 'Enable Top Live Matchday Ticker Rail',
                checked: enableMatchTicker,
                set: setEnableMatchTicker,
              },
              {
                label: 'Enable League Standings Widget on Home',
                checked: enableStandingsWidget,
                set: setEnableStandingsWidget,
              },
            ].map((item) => (
              <label key={item.label} className="flex cursor-pointer items-center justify-between gap-3 text-xs font-semibold">
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.set(e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-lime-400"
                />
              </label>
            ))}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-primary font-heading text-xs font-extrabold text-primary-foreground"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving Changes...' : 'Save Site & Device Settings'}
          </button>
        </div>
      </div>

      {/* Country & Timezone Date Control */}
      <div className="bento-tile space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-primary" />
            <h2 className="font-heading text-base font-extrabold">Country &amp; Timezone Schedule Control</h2>
          </div>
          <span className="rounded-lg border border-border/70 bg-surface-2 px-2.5 py-1 font-mono text-[11px] font-semibold text-foreground">
            Preview ({previewTimeZone}): {previewFormatted}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-2.5 rounded-xl border border-border/70 bg-surface-2 p-3.5">
            <label className="block text-xs font-bold text-muted-foreground">Timezone Mode</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTzMode('auto')}
                className={`min-h-[38px] rounded-xl border px-3 text-xs font-bold transition ${
                  tzMode === 'auto'
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                }`}
              >
                Auto (Visitor Country)
              </button>
              <button
                type="button"
                onClick={() => setTzMode('fixed')}
                className={`min-h-[38px] rounded-xl border px-3 text-xs font-bold transition ${
                  tzMode === 'fixed'
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                }`}
              >
                Fixed Global Timezone
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {tzMode === 'auto'
                ? 'Automatically uses each visitor’s detected country/browser timezone, falling back to your Default Timezone.'
                : 'Forces all visitors worldwide to follow the selected Fixed Global Country/Timezone.'}
            </p>
          </div>

          <div className="space-y-3 rounded-xl border border-border/70 bg-surface-2 p-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                {tzMode === 'fixed' ? 'Fixed Country / Timezone Preset' : 'Fallback Default Country / Timezone'}
              </label>
              <select
                value={tzMode === 'fixed' ? fixedTimezone : defaultTimezone}
                onChange={(e) => {
                  const chosenTz = e.target.value;
                  const preset = tzPresets.find((p) => p.timeZone === chosenTz);
                  if (tzMode === 'fixed') {
                    setFixedTimezone(chosenTz);
                    if (preset) setFixedCountry(preset.countryName);
                  } else {
                    setDefaultTimezone(chosenTz);
                  }
                }}
                className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs font-semibold focus:border-primary focus:outline-none"
              >
                {tzPresets.map((p) => (
                  <option key={`${p.countryCode}-${p.timeZone}`} value={p.timeZone}>
                    {p.countryName} — {p.timeZone} ({p.utcOffsetLabel})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">Custom IANA Timezone</label>
                <input
                  type="text"
                  value={tzMode === 'fixed' ? fixedTimezone : defaultTimezone}
                  onChange={(e) => (tzMode === 'fixed' ? setFixedTimezone(e.target.value) : setDefaultTimezone(e.target.value))}
                  placeholder="e.g. Asia/Dhaka"
                  className="min-h-[36px] w-full rounded-lg border border-border bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
                />
              </div>
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border/60 bg-background px-3 py-2 text-xs font-semibold sm:mt-4">
                <span>Allow Visitor Override</span>
                <input
                  type="checkbox"
                  checked={allowVisitorOverride}
                  onChange={(e) => setAllowVisitorOverride(e.target.checked)}
                  className="h-4 w-4 accent-lime-400"
                />
              </label>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleSaveTimezone()}
          disabled={savingTz}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-primary/50 bg-primary/15 px-4 font-heading text-xs font-extrabold text-primary hover:bg-primary hover:text-primary-foreground"
        >
          <Globe className="h-4 w-4" />
          {savingTz ? 'Saving Timezone Policy...' : 'Save Timezone & Country Policy'}
        </button>
      </div>
    </form>
  );
};
