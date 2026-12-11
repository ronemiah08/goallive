import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Megaphone,
  Monitor,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient';
import { invalidatePublicAdsCache, type AdSlotId } from '../DesktopAdSlot';

interface AdItem {
  id: string;
  slot: AdSlotId;
  title: string;
  description: string;
  imageUrl: string;
  linkUrl: string;
  ctaText: string;
  badge: string;
  sponsorName: string;
  accentColor: string;
  enabled: boolean;
  order: number;
  updatedAt: string;
}

interface AdSlotMeta {
  id: AdSlotId;
  label: string;
  placement: string;
  format: 'banner' | 'long';
  recommendedSize: string;
}

interface AdminAdsResponse {
  slotEnabled: Record<AdSlotId, boolean>;
  ads: AdItem[];
  updatedAt: string;
  slotMeta: Record<AdSlotId, AdSlotMeta>;
}

const SLOT_ORDER: AdSlotId[] = [
  'home_banner',
  'home_long',
  'match_detail_banner',
  'match_detail_long',
];

const EMPTY_FORM: {
  id?: string;
  slot: AdSlotId;
  title: string;
  description: string;
  imageUrl: string;
  linkUrl: string;
  ctaText: string;
  badge: string;
  sponsorName: string;
  accentColor: string;
  enabled: boolean;
  order: number;
} = {
  slot: 'home_banner',
  title: '',
  description: '',
  imageUrl: '',
  linkUrl: '/app-download',
  ctaText: 'Learn More',
  badge: 'Sponsored',
  sponsorName: 'GoalLive Partner',
  accentColor: '#22C55E',
  enabled: true,
  order: 1,
};

export const AdminAdsPanel: React.FC<{ adminToken: string }> = ({ adminToken }) => {
  const [data, setData] = useState<AdminAdsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filterSlot, setFilterSlot] = useState<'all' | AdSlotId>('all');
  const [form, setForm] = useState(EMPTY_FORM);

  const loadAds = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/ads', { token: adminToken });
      if (!res.ok) throw new Error('Failed to load desktop ad placements');
      const d = (await res.json()) as AdminAdsResponse;
      setData(d);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void loadAds();
  }, [loadAds]);

  const toggleSlotMaster = async (slot: AdSlotId, nextVal: boolean) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/admin/ads/config', {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [slot]: nextVal }),
      });
      if (!res.ok) throw new Error('Failed to update slot visibility');
      invalidatePublicAdsCache();
      await loadAds();
      setNotice(`${data?.slotMeta?.[slot]?.label || slot} is now ${nextVal ? 'Enabled' : 'Disabled'} on desktop.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleAdEnabled = async (ad: AdItem) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/admin/ads/${encodeURIComponent(ad.id)}`, {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !ad.enabled }),
      });
      if (!res.ok) throw new Error('Failed to toggle ad');
      invalidatePublicAdsCache();
      await loadAds();
      setNotice(`Ad "${ad.title}" ${!ad.enabled ? 'activated' : 'paused'}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (ad: AdItem) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/admin/ads/${encodeURIComponent(ad.id)}`, {
        method: 'DELETE',
        token: adminToken,
      });
      if (!res.ok) throw new Error('Failed to delete ad');
      if (form.id === ad.id) setForm(EMPTY_FORM);
      invalidatePublicAdsCache();
      await loadAds();
      setNotice(`Removed ad "${ad.title}".`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const isEdit = Boolean(form.id);
      const endpoint = isEdit ? `/api/admin/ads/${encodeURIComponent(form.id!)}` : '/api/admin/ads';
      const method = isEdit ? 'PATCH' : 'POST';
      const res = await apiFetch(endpoint, {
        method,
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload?.error || 'Could not save ad placement');
      invalidatePublicAdsCache();
      await loadAds();
      setForm(EMPTY_FORM);
      setNotice(isEdit ? 'Updated desktop ad placement.' : 'Published new desktop ad placement.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const visibleAds = (data?.ads || []).filter((a) => filterSlot === 'all' || a.slot === filterSlot);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-surface p-4">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
            <Megaphone className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-heading text-base font-extrabold">Desktop Ads &amp; Partner Placements</h2>
            <p className="text-xs text-muted-foreground">
              Manage the 4 desktop placements (Home 20% Right Column &amp; Match Detail 30% Right Column). Mobile viewports render zero ads.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadAds()}
          disabled={loading || busy}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 text-xs font-bold hover:border-primary/50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-primary' : ''}`} />
          Reload
        </button>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs font-semibold text-destructive">
          {error}
        </div>
      )}

      {/* 4 Master Slot Visibility Toggles */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {SLOT_ORDER.map((slotId) => {
          const meta = data?.slotMeta?.[slotId];
          const enabled = data?.slotEnabled?.[slotId] ?? true;
          const count = (data?.ads || []).filter((a) => a.slot === slotId && a.enabled).length;
          return (
            <div key={slotId} className="rounded-xl border border-border/80 bg-surface p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-primary">
                  <Monitor className="h-3.5 w-3.5" />
                  {meta?.format === 'long' ? 'Long Vertical' : 'Small Banner'}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void toggleSlotMaster(slotId, !enabled)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    enabled
                      ? 'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
                      : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {enabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  {enabled ? 'Active' : 'Hidden'}
                </button>
              </div>
              <div>
                <div className="font-heading text-xs font-extrabold">{meta?.label || slotId}</div>
                <div className="text-[10px] text-muted-foreground">{meta?.placement}</div>
              </div>
              <div className="flex items-center justify-between border-t border-border/50 pt-2 text-[10px] text-muted-foreground">
                <span>{meta?.recommendedSize}</span>
                <span className="font-mono font-bold text-foreground tabular-nums">{count} live</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Existing Ads List */}
        <div className="space-y-3 rounded-xl border border-border/80 bg-surface p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-heading text-sm font-extrabold">Configured Ads ({visibleAds.length})</h3>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setFilterSlot('all')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  filterSlot === 'all' ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
                }`}
              >
                All
              </button>
              {SLOT_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilterSlot(id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    filterSlot === id ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
                  }`}
                >
                  {data?.slotMeta?.[id]?.label || id}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {visibleAds.map((ad) => (
              <div
                key={ad.id}
                className="flex flex-col gap-3 rounded-xl border border-border/70 bg-surface-2/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div
                    className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-border/70 bg-background font-heading text-xs font-extrabold"
                    style={{ borderColor: `${ad.accentColor}55`, color: ad.accentColor }}
                  >
                    {ad.imageUrl ? (
                      <img src={ad.imageUrl} alt={ad.title} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                    ) : (
                      <span>{ad.slot.endsWith('_long') ? '300x600' : '320x140'}</span>
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="rounded bg-primary/15 px-1.5 py-0.5 font-bold text-primary">
                        {data?.slotMeta?.[ad.slot]?.label || ad.slot}
                      </span>
                      <span className="font-semibold text-muted-foreground">#{ad.order}</span>
                      {ad.sponsorName && <span className="text-muted-foreground">· {ad.sponsorName}</span>}
                    </div>
                    <div className="truncate font-heading text-xs font-extrabold">{ad.title}</div>
                    {ad.description && (
                      <p className="line-clamp-1 text-[11px] text-muted-foreground">{ad.description}</p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void toggleAdEnabled(ad)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                      ad.enabled ? 'bg-emerald-500/15 text-emerald-400' : 'bg-background text-muted-foreground'
                    }`}
                  >
                    {ad.enabled ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        id: ad.id,
                        slot: ad.slot,
                        title: ad.title,
                        description: ad.description,
                        imageUrl: ad.imageUrl,
                        linkUrl: ad.linkUrl,
                        ctaText: ad.ctaText,
                        badge: ad.badge,
                        sponsorName: ad.sponsorName,
                        accentColor: ad.accentColor,
                        enabled: ad.enabled,
                        order: ad.order,
                      })
                    }
                    className="rounded-lg border border-border bg-background p-1.5 text-muted-foreground hover:text-primary"
                    title="Edit Ad"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete(ad)}
                    className="rounded-lg border border-border bg-background p-1.5 text-muted-foreground hover:text-destructive"
                    title="Delete Ad"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {visibleAds.length === 0 && (
              <div className="rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                No ads configured for this filter yet. Create one using the form.
              </div>
            )}
          </div>
        </div>

        {/* Create / Edit Ad Form */}
        <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-border/80 bg-surface p-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 font-heading text-sm font-extrabold">
              <Plus className="h-4 w-4 text-primary" />
              {form.id ? 'Edit Desktop Ad' : 'Create Desktop Ad'}
            </h3>
            {form.id && (
              <button
                type="button"
                onClick={() => setForm(EMPTY_FORM)}
                className="text-[11px] font-bold text-primary hover:underline"
              >
                New Ad Instead
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">Placement Slot</label>
              <select
                value={form.slot}
                onChange={(e) => setForm((f) => ({ ...f, slot: e.target.value as AdSlotId }))}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
              >
                {SLOT_ORDER.map((id) => (
                  <option key={id} value={id}>
                    {data?.slotMeta?.[id]?.label || id}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">Order Priority</label>
              <input
                type="number"
                min={1}
                max={99}
                value={form.order}
                onChange={(e) => setForm((f) => ({ ...f, order: Number(e.target.value) || 1 }))}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 font-mono text-xs focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">Headline / Title</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Matchday HD Streaming Pass"
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">Description Copy</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Short pitch displayed in desktop ad slot..."
              className="w-full rounded-lg border border-border bg-background p-2.5 text-xs focus:border-primary focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">Sponsor Name</label>
              <input
                type="text"
                value={form.sponsorName}
                onChange={(e) => setForm((f) => ({ ...f, sponsorName: e.target.value }))}
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">Badge Label</label>
              <input
                type="text"
                value={form.badge}
                onChange={(e) => setForm((f) => ({ ...f, badge: e.target.value }))}
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">
              Creative Image URL (optional, https://)
            </label>
            <input
              type="text"
              value={form.imageUrl}
              onChange={(e) => setForm((f) => ({ ...f, imageUrl: e.target.value }))}
              placeholder="https://.../banner.jpg or leave empty for styled card"
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">Destination URL</label>
              <input
                type="text"
                value={form.linkUrl}
                onChange={(e) => setForm((f) => ({ ...f, linkUrl: e.target.value }))}
                placeholder="/app-download or https://..."
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">CTA Button Text</label>
              <input
                type="text"
                value={form.ctaText}
                onChange={(e) => setForm((f) => ({ ...f, ctaText: e.target.value }))}
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="color"
                value={form.accentColor}
                onChange={(e) => setForm((f) => ({ ...f, accentColor: e.target.value }))}
                className="h-7 w-9 cursor-pointer rounded border border-border bg-transparent"
              />
              Accent Color
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
                className="h-4 w-4 accent-primary"
              />
              Published
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="h-10 w-full rounded-xl bg-primary font-heading text-xs font-extrabold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
          >
            {busy ? 'Saving...' : form.id ? 'Update Ad Placement' : 'Publish Ad Placement'}
          </button>
        </form>
      </div>
    </div>
  );
};
