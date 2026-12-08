import React, { useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Image as ImageIcon,
  Layers,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AdminBrandOverview, BrandAssetSlot, BrandConceptItem } from '../../types';

interface AdminBrandStudioPanelProps {
  adminToken: string;
  brandOverview: AdminBrandOverview;
  onUpdated: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

const SLOT_META: Array<{ slot: BrandAssetSlot; code: string; label: string; accept: string }> = [
  { slot: 'logo', code: '01-logo', label: 'Wordmark Logo', accept: '.svg,.png,.jpg,.jpeg,.webp' },
  { slot: 'icon', code: '02-icon', label: 'Brand Icon', accept: '.svg,.png,.jpg,.jpeg,.webp' },
  { slot: 'app-icon', code: '03-app-icon', label: 'App & TV Icon', accept: '.svg,.png,.jpg,.jpeg,.webp' },
  { slot: 'favicon', code: '04-favicon', label: 'Favicon', accept: '.svg,.ico,.png' },
  { slot: 'social', code: '05-social', label: 'Social Cover', accept: '.svg,.png,.jpg,.jpeg,.webp' },
];

export const AdminBrandStudioPanel: React.FC<AdminBrandStudioPanelProps> = ({
  adminToken,
  brandOverview,
  onUpdated,
  onNotice,
  onError,
}) => {
  const [busy, setBusy] = useState(false);
  const [editingConceptId, setEditingConceptId] = useState<string | null>(null);
  const [intervalDays, setIntervalDays] = useState<number>(brandOverview.rotationIntervalDays || 7);

  // New brand concept form state
  const [newName, setNewName] = useState('');
  const [newTagline, setNewTagline] = useState('');
  const [newPrimaryDark, setNewPrimaryDark] = useState('#F43F5E');
  const [newPrimaryLight, setNewPrimaryLight] = useState('#BE123C');
  const [newSecondary, setNewSecondary] = useState('#F59E0B');
  const [newWeekOrder, setNewWeekOrder] = useState<number>((brandOverview.concepts?.length || 5) + 1);
  const [activateOnCreate, setActivateOnCreate] = useState(false);

  const authHeaders = {
    Authorization: `Bearer ${adminToken}`,
  };

  const applyWholeConcept = async (concept: BrandConceptItem) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/brands/${encodeURIComponent(concept.id)}/apply`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearOverrides: true }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to apply brand identity');
      await onUpdated();
      onNotice(`Applied entire "${concept.name}" brand identity (logo, icon, app icon, favicon, social & colors).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to apply brand');
    } finally {
      setBusy(false);
    }
  };

  const updateRotation = async (patch: {
    rotationMode?: 'manual' | 'weekly';
    rotationIntervalDays?: number;
    resetAnchorToNow?: boolean;
    clearSlotOverrides?: boolean;
  }) => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/brands/rotation', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to update schedule');
      await onUpdated();
      onNotice('Brand rotation schedule updated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const updateConceptMeta = async (
    conceptId: string,
    patch: {
      name?: string;
      tagline?: string;
      weekOrder?: number;
      enabledInRotation?: boolean;
      palette?: Partial<BrandConceptItem['palette']>;
    }
  ) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/brands/${encodeURIComponent(conceptId)}`, {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to update concept');
      await onUpdated();
      onNotice('Brand concept settings saved.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const uploadAssetFile = async (
    conceptId: string | '__global__',
    slot: BrandAssetSlot,
    file: File,
    applyNow = false
  ) => {
    setBusy(true);
    try {
      const extMatch = file.name.match(/\.[a-z0-9]+$/i);
      const extHeader = extMatch ? extMatch[0].toLowerCase() : '';
      const buf = await file.arrayBuffer();
      const res = await fetch(
        `/api/admin/brands/${encodeURIComponent(conceptId)}/assets/${encodeURIComponent(slot)}${
          applyNow ? '?apply=true' : ''
        }`,
        {
          method: 'POST',
          headers: {
            ...authHeaders,
            'Content-Type': file.type || 'application/octet-stream',
            'x-file-ext': extHeader,
          },
          body: buf,
        }
      );
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Asset upload failed');
      await onUpdated();
      onNotice(`Uploaded ${slot} image (${file.name}).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  const removeAssetOverrideOrFile = async (conceptId: string | '__global__', slot: BrandAssetSlot) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/brands/${encodeURIComponent(conceptId)}/assets/${encodeURIComponent(slot)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to reset slot');
      await onUpdated();
      onNotice(`Reset ${slot} to concept default.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setBusy(false);
    }
  };

  const pickConceptForSlotOverride = async (slot: BrandAssetSlot, sourceConceptId: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/brands/override/slot', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ slot, sourceConceptId: sourceConceptId || null }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to assign individual asset');
      await onUpdated();
      onNotice(`Updated active ${slot} individually.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateConcept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/brands', {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          tagline: newTagline,
          primaryDark: newPrimaryDark,
          primaryLight: newPrimaryLight,
          secondaryAccent: newSecondary,
          weekOrder: newWeekOrder,
          enabledInRotation: true,
          activateNow: activateOnCreate,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to create brand concept');
      setNewName('');
      setNewTagline('');
      setNewWeekOrder((brandOverview.concepts?.length || 5) + 2);
      await onUpdated();
      onNotice(`Created new brand concept "${newName.trim()}". Upload its logo/favicon files below or click Apply.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Create failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteConcept = async (concept: BrandConceptItem) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/brands/${encodeURIComponent(concept.id)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Delete failed');
      await onUpdated();
      onNotice(`Deleted custom concept "${concept.name}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  const active = brandOverview.activeConcept;
  const scheduledQueue = brandOverview.concepts
    .filter((c) => c.enabledInRotation)
    .sort((a, b) => a.weekOrder - b.weekOrder);

  return (
    <div className="space-y-6">
      {/* Top Status: Current Active Brand Identity & Weekly Rotation Mode */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="bento-tile space-y-4 border-primary/35 p-5 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-primary">
                <Sparkles className="h-4 w-4" />
                <span>Live Active Brand Identity</span>
              </div>
              <h2 className="mt-1 font-heading text-xl font-extrabold">
                {active.name} <span className="font-mono text-xs text-muted-foreground">({active.id})</span>
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">{active.tagline}</p>
            </div>
            <span className="rounded-lg border border-primary/40 bg-primary/15 px-3 py-1 font-heading text-xs font-extrabold text-primary">
              {brandOverview.rotationMode === 'weekly'
                ? `Auto Weekly · Week #${brandOverview.currentWeekNumber}`
                : 'Pinned Active Brand'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {SLOT_META.map((item) => (
              <div key={item.slot} className="rounded-xl border border-border/70 bg-surface-2 p-2.5 text-center">
                <div className="mb-1.5 flex h-14 items-center justify-center overflow-hidden rounded-lg bg-background p-1.5">
                  <img
                    src={brandOverview.activeAssets[item.slot]}
                    alt={`${active.name} ${item.label}`}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="truncate font-heading text-[11px] font-bold">{item.label}</div>
                <div className="truncate font-mono text-[10px] text-muted-foreground">{item.code}</div>
              </div>
            ))}
          </div>

          {brandOverview.hasIndividualOverrides && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-amber-200">
                Individual asset overrides are currently active on top of {active.name}.
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void updateRotation({ clearSlotOverrides: true })}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 font-bold text-amber-200 hover:bg-amber-500/30"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Overrides
              </button>
            </div>
          )}
        </div>

        {/* Weekly Auto-Rotation Controls */}
        <div className="bento-tile space-y-4 p-5 lg:col-span-5">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-primary" />
            <h2 className="font-heading text-base font-extrabold">Weekly Brand Rotation Scheduler</h2>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void updateRotation({ rotationMode: 'manual' })}
              className={`min-h-[42px] rounded-xl border px-3 font-heading text-xs font-extrabold transition ${
                brandOverview.rotationMode === 'manual'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-surface-2 text-muted-foreground hover:text-foreground'
              }`}
            >
              Fixed Selected Brand
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void updateRotation({ rotationMode: 'weekly' })}
              className={`min-h-[42px] rounded-xl border px-3 font-heading text-xs font-extrabold transition ${
                brandOverview.rotationMode === 'weekly'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-surface-2 text-muted-foreground hover:text-foreground'
              }`}
            >
              Auto Rotate Weekly
            </button>
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                Rotation Interval (Days)
              </label>
              <input
                type="number"
                min={1}
                max={90}
                value={intervalDays}
                onChange={(e) => setIntervalDays(Number(e.target.value) || 7)}
                className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs tabular-nums focus:border-primary focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void updateRotation({ rotationIntervalDays: intervalDays })}
              className="min-h-[40px] rounded-xl bg-surface-2 px-4 font-heading text-xs font-bold hover:text-primary"
            >
              Save Days
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void updateRotation({ resetAnchorToNow: true })}
              title="Restart weekly countdown from Week 1 today"
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-border bg-background px-3 text-xs font-semibold hover:border-primary/50"
            >
              <RefreshCw className="h-3.5 w-3.5 text-primary" />
              Start Week 1
            </button>
          </div>

          <div className="rounded-xl border border-border/70 bg-surface-2 p-3 text-xs">
            <div className="flex items-center justify-between font-bold">
              <span>Rotation Queue ({scheduledQueue.length} active)</span>
              <span className="text-primary">Next: {brandOverview.nextScheduledConcept.name}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {scheduledQueue.map((c, idx) => (
                <span
                  key={c.id}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    c.id === active.id ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground'
                  }`}
                >
                  W{idx + 1}: {c.name}
                </span>
              ))}
            </div>
            <div className="mt-2 text-[11px] text-muted-foreground">
              Next automatic switch: {new Date(brandOverview.nextRotationAt).toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {/* Individual Asset Controls (Change single Logo, Icon, App Icon, Favicon, or Social Cover independently) */}
      <div className="bento-tile space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-base font-extrabold">
              Individual Asset Controls (Change Logo, Favicon, App Icon or Social One-by-One)
            </h2>
            <p className="text-xs text-muted-foreground">
              Replace just one brand slot independently without switching the whole theme, or upload your exact SVG/PNG/ICO file right onto the live site.
            </p>
          </div>
          {brandOverview.hasIndividualOverrides && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void updateRotation({ clearSlotOverrides: true })}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3 text-xs font-bold hover:border-primary/50"
            >
              <RotateCcw className="h-3.5 w-3.5 text-primary" />
              Clear All Individual Overrides
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {SLOT_META.map((item) => {
            const overrideVal = brandOverview.slotOverrides?.[item.slot];
            const selectedConceptVal = overrideVal?.startsWith('concept:')
              ? overrideVal.slice('concept:'.length)
              : '';
            return (
              <div key={item.slot} className="rounded-xl border border-border/70 bg-surface-2 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>{item.label}</span>
                  {overrideVal && <span className="text-[10px] text-primary">Custom</span>}
                </div>
                <div className="flex h-16 items-center justify-center overflow-hidden rounded-lg bg-background p-2">
                  <img
                    src={brandOverview.activeAssets[item.slot]}
                    alt={item.label}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <select
                  value={selectedConceptVal}
                  onChange={(e) => void pickConceptForSlotOverride(item.slot, e.target.value)}
                  className="min-h-[34px] w-full rounded-lg border border-border bg-background px-2 text-[11px] font-semibold focus:border-primary focus:outline-none"
                >
                  <option value="">Follow Active ({active.name})</option>
                  {brandOverview.concepts.map((c) => (
                    <option key={c.id} value={c.id}>
                      Use {c.name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1.5">
                  <label className="flex min-h-[34px] flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-primary/15 px-2 text-[11px] font-bold text-primary hover:bg-primary hover:text-primary-foreground">
                    <Upload className="h-3 w-3" />
                    <span>Upload</span>
                    <input
                      type="file"
                      accept={item.accept}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void uploadAssetFile('__global__', item.slot, f, true);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                  {overrideVal && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void removeAssetOverrideOrFile('__global__', item.slot)}
                      title="Reset to active brand"
                      className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-destructive"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* All 5+ Brand Concepts Library (Whole Branding Switch + Per-Concept File Uploads) */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-primary" />
          <h2 className="font-heading text-base font-extrabold">
            Brand Identity Library ({brandOverview.concepts.length} Concepts · Switch Whole Site Branding or Customize Assets)
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {brandOverview.concepts.map((concept) => {
            const isActive = concept.id === active.id;
            const isEditing = editingConceptId === concept.id;
            return (
              <div
                key={concept.id}
                className={`bento-tile space-y-3.5 p-4 ${isActive ? 'border-primary/60' : ''}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-background p-1.5">
                      <img
                        src={concept.assets.icon}
                        alt={concept.name}
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-heading text-sm font-extrabold">{concept.name}</h3>
                        <span className="font-mono text-[10px] text-muted-foreground">Week #{concept.weekOrder}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">{concept.tagline}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isActive ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-primary/15 px-2.5 py-1 text-[11px] font-extrabold text-primary">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Current
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void applyWholeConcept(concept)}
                        className="min-h-[34px] rounded-lg bg-primary px-3 font-heading text-[11px] font-extrabold text-primary-foreground"
                      >
                        Apply Whole Brand
                      </button>
                    )}
                  </div>
                </div>

                {/* Color swatches + 5-asset preview strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-surface-2 px-3 py-2 text-[11px]">
                  <div className="flex items-center gap-2">
                    <Palette className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="font-mono">{concept.palette.primaryDark}</span>
                    <span className="text-muted-foreground">·</span>
                    <span className="font-mono">{concept.palette.primaryLight}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex cursor-pointer items-center gap-1.5 font-semibold">
                      <input
                        type="checkbox"
                        checked={concept.enabledInRotation}
                        onChange={(e) =>
                          void updateConceptMeta(concept.id, { enabledInRotation: e.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-lime-400"
                      />
                      <span>Weekly Queue</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setEditingConceptId(isEditing ? null : concept.id)}
                      className="rounded-md bg-background px-2 py-1 font-bold text-primary hover:bg-primary/10"
                    >
                      {isEditing ? 'Close Files' : 'Upload / Edit'}
                    </button>
                    {!concept.isBuiltIn && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteConcept(concept)}
                        title="Delete custom brand concept"
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Expandable Per-Concept Asset Uploader & Palette Editor */}
                {isEditing && (
                  <div className="space-y-3 rounded-xl border border-border bg-background/70 p-3 text-xs">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[10px] font-semibold text-muted-foreground">
                          Dark Accent Hex
                        </label>
                        <input
                          type="text"
                          defaultValue={concept.palette.primaryDark}
                          onBlur={(e) => {
                            if (e.target.value !== concept.palette.primaryDark) {
                              void updateConceptMeta(concept.id, { palette: { primaryDark: e.target.value } });
                            }
                          }}
                          className="min-h-[34px] w-full rounded-lg border border-border bg-surface px-2 font-mono text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-semibold text-muted-foreground">
                          Light Accent Hex
                        </label>
                        <input
                          type="text"
                          defaultValue={concept.palette.primaryLight}
                          onBlur={(e) => {
                            if (e.target.value !== concept.palette.primaryLight) {
                              void updateConceptMeta(concept.id, { palette: { primaryLight: e.target.value } });
                            }
                          }}
                          className="min-h-[34px] w-full rounded-lg border border-border bg-surface px-2 font-mono text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-semibold text-muted-foreground">
                          Week Order #
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={99}
                          defaultValue={concept.weekOrder}
                          onBlur={(e) => {
                            const val = Number(e.target.value);
                            if (val && val !== concept.weekOrder) {
                              void updateConceptMeta(concept.id, { weekOrder: val });
                            }
                          }}
                          className="min-h-[34px] w-full rounded-lg border border-border bg-surface px-2 font-mono text-[11px]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                      {SLOT_META.map((item) => {
                        const hasCustom = Boolean(concept.uploadedAssets?.[item.slot]);
                        const url =
                          item.slot === 'app-icon'
                            ? concept.assets.appIcon
                            : concept.assets[item.slot];
                        return (
                          <div key={item.slot} className="rounded-lg border border-border/70 bg-surface-2 p-2 text-center">
                            <div className="mb-1 flex h-10 items-center justify-center rounded bg-background p-1">
                              <img src={url} alt={item.code} className="max-h-full max-w-full object-contain" />
                            </div>
                            <div className="truncate text-[10px] font-bold">{item.code}</div>
                            <div className="mt-1 flex gap-1">
                              <label className="flex min-h-[28px] flex-1 cursor-pointer items-center justify-center rounded bg-primary/15 px-1.5 text-[10px] font-bold text-primary hover:bg-primary hover:text-primary-foreground">
                                Upload
                                <input
                                  type="file"
                                  accept={item.accept}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) void uploadAssetFile(concept.id, item.slot, f, false);
                                    e.target.value = '';
                                  }}
                                  className="hidden"
                                />
                              </label>
                              {hasCustom && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void removeAssetOverrideOrFile(concept.id, item.slot)}
                                  title="Restore default graphic"
                                  className="inline-flex h-[28px] w-[26px] items-center justify-center rounded border border-border bg-background text-muted-foreground hover:text-destructive"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Add New Custom Brand Design Concept */}
      <form onSubmit={handleCreateConcept} className="bento-tile space-y-4 p-5">
        <div className="flex items-center gap-2">
          <Plus className="h-4 w-4 text-primary" />
          <h2 className="font-heading text-base font-extrabold">Add New Brand Design Concept</h2>
        </div>
        <p className="text-xs text-muted-foreground">
          Create a new seasonal, tournament, or weekly brand package here. After creating, upload custom 01-logo, 02-icon, 03-app-icon, 04-favicon &amp; 05-social files directly into it.
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">Concept Name</label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Champions Gold Edition"
              className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">Tagline</label>
            <input
              type="text"
              value={newTagline}
              onChange={(e) => setNewTagline(e.target.value)}
              placeholder="Matchday European Finals Theme"
              className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">Dark Accent</label>
            <input
              type="text"
              value={newPrimaryDark}
              onChange={(e) => setNewPrimaryDark(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs focus:border-primary focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">Light Accent</label>
            <input
              type="text"
              value={newPrimaryLight}
              onChange={(e) => setNewPrimaryLight(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs focus:border-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
            <label className="flex items-center gap-2">
              <span className="text-muted-foreground">Week #</span>
              <input
                type="number"
                min={1}
                max={99}
                value={newWeekOrder}
                onChange={(e) => setNewWeekOrder(Number(e.target.value) || 6)}
                className="min-h-[36px] w-16 rounded-lg border border-border bg-background px-2 text-center font-mono text-xs"
              />
            </label>
            <label className="flex items-center gap-2">
              <span className="text-muted-foreground">Secondary</span>
              <input
                type="text"
                value={newSecondary}
                onChange={(e) => setNewSecondary(e.target.value)}
                className="min-h-[36px] w-24 rounded-lg border border-border bg-background px-2 font-mono text-xs"
              />
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={activateOnCreate}
                onChange={(e) => setActivateOnCreate(e.target.checked)}
                className="h-4 w-4 accent-lime-400"
              />
              <span>Activate immediately after creating</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-primary px-5 font-heading text-xs font-extrabold text-primary-foreground"
          >
            <ImageIcon className="h-4 w-4" />
            Create Brand Concept
          </button>
        </div>
      </form>
    </div>
  );
};
