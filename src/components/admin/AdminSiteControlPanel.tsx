import React, { useEffect, useState } from 'react';
import { Monitor, Save, Sparkles } from 'lucide-react';
import type { PublicSiteSettings } from '../../types';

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
  const [maintenanceMessage, setMaintenanceMessage] = useState(settings.maintenanceMessage);
  const [saving, setSaving] = useState(false);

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
    </form>
  );
};
