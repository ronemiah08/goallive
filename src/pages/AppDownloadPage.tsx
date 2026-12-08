import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Laptop,
  Monitor,
  Settings,
  ShieldCheck,
  Smartphone,
  TabletSmartphone,
  Tv,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const AppDownloadPage: React.FC = () => {
  const { appRelease, siteSettings, brandState } = useApp();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'android' | 'ios' | 'tv' | 'pwa'>('android');

  const copyText = (key: string, txt: string) => {
    void navigator.clipboard.writeText(txt);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const androidCommands = `npm install @capacitor/core @capacitor/cli @capacitor/android\nnpm run build\nnpx cap sync android\ncd android && ./gradlew assembleRelease bundleRelease`;
  const iosCommands = `npm install @capacitor/core @capacitor/cli @capacitor/ios\nnpm run build\nnpx cap add ios && npx cap sync ios\nnpx cap open ios`;

  const downloads = [
    { name: 'play-store-metadata.json', label: 'Google Play Store Metadata' },
    { name: 'AndroidManifest.xml', label: 'Android & Android TV Manifest' },
    { name: 'apple-app-store-metadata.json', label: 'Apple App Store Metadata' },
    { name: 'Info.plist', label: 'iOS / iPadOS Info.plist' },
    { name: 'PrivacyInfo.xcprivacy', label: 'Apple Privacy Manifest' },
    { name: 'capacitor.config.ts', label: 'Capacitor Native Config' },
  ];

  const brandName = siteSettings?.siteName || appRelease?.appDisplayName || 'GoalLive';
  const version = appRelease?.version || '1.0.0';
  const appIconUrl = brandState?.activeAssets?.['app-icon'] || '/pwa-192x192.png';
  const activeConceptName = brandState?.activeConcept?.name || 'Torii Goal';

  return (
    <div className="space-y-6">
      <div className="bento-tile flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div className="flex items-center gap-4">
          <img
            src={appIconUrl}
            alt={`${brandName} (${activeConceptName}) App Icon`}
            className="h-14 w-14 rounded-2xl border border-primary/30 object-cover shadow-lg sm:h-16 sm:w-16"
          />
          <div>
            <h1 className="font-heading text-xl font-extrabold sm:text-2xl">
              {brandName} Multi-Device Apps · TV, PC, Tablet, Mobile &amp; Apple
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Version <strong className="text-foreground">v{version}</strong> (Build {appRelease?.buildNumber || '100'}) · Brand{' '}
              <strong className="text-foreground">{activeConceptName}</strong> · Package{' '}
              <span className="font-mono text-primary">com.goallive.app</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground"
            >
              <Download className="h-4 w-4" />
              Install Web App
            </button>
          )}

          <Link
            to="/privacy"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-4 text-xs font-semibold hover:border-primary/50"
          >
            <ShieldCheck className="h-4 w-4 text-primary" />
            Privacy
          </Link>
        </div>
      </div>

      {/* Platform Quick Cards (Android/APK, iPhone/Apple, Smart TV, Desktop/Tablet) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {/* Android Phone / Tablet / APK */}
        <div className="bento-tile flex flex-col justify-between gap-4 border-primary/30 p-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-primary">
              <Smartphone className="h-4 w-4" />
              <span>Android Phone &amp; Tablet</span>
            </div>
            <h2 className="font-heading text-lg font-extrabold">Android APK (v{version})</h2>
            <p className="text-xs text-muted-foreground">
              Universal Android 5.0+ build (ARMv7, ARM64, x86) with hardware-accelerated Live TV playback.
            </p>
          </div>
          <div className="space-y-2">
            {appRelease?.hasDirectApk && appRelease.directApkUrl ? (
              <a
                href={appRelease.directApkUrl}
                download={`GoalLive-v${version}.apk`}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground"
              >
                <Download className="h-4 w-4" />
                Download APK {appRelease.apkFileSize ? `(${formatBytes(appRelease.apkFileSize)})` : ''}
              </a>
            ) : (
              <Link
                to="/admin"
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-primary/50 bg-primary/15 px-3 font-heading text-xs font-bold text-primary hover:bg-primary hover:text-primary-foreground"
              >
                <Settings className="h-4 w-4" />
                Admin: Upload Signed APK
              </Link>
            )}
            {siteSettings?.androidPlayStoreUrl && (
              <a
                href={siteSettings.androidPlayStoreUrl}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3 text-xs font-bold hover:border-primary/50"
              >
                <span>Open Google Play Store</span>
                <ExternalLink className="h-3.5 w-3.5 text-primary" />
              </a>
            )}
            <a
              href={appRelease?.androidKitZipUrl || '/api/app/download/android-apk-kit.zip'}
              download={`GoalLive-Android-APK-Kit-v${version}.zip`}
              className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold hover:border-primary/50"
            >
              <Download className="h-3.5 w-3.5 text-primary" />
              APK Build Kit (.zip)
            </a>
          </div>
        </div>

        {/* Apple iPhone / iPad / iOS */}
        <div className="bento-tile flex flex-col justify-between gap-4 p-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-primary">
              <TabletSmartphone className="h-4 w-4" />
              <span>iPhone, iPad &amp; Apple App</span>
            </div>
            <h2 className="font-heading text-lg font-extrabold">iOS &amp; iPadOS App</h2>
            <p className="text-xs text-muted-foreground">
              Safe-area notch layout, native Safari HLS, AirPlay TV casting, and full iPad split grids.
            </p>
          </div>
          <div className="space-y-2">
            {siteSettings?.iosAppStoreUrl ? (
              <a
                href={siteSettings.iosAppStoreUrl}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground"
              >
                <span>Download on App Store</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            ) : siteSettings?.iosTestFlightUrl ? (
              <a
                href={siteSettings.iosTestFlightUrl}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground"
              >
                <span>Join Apple TestFlight</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('ios')}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-primary/50 bg-primary/15 px-3 font-heading text-xs font-bold text-primary hover:bg-primary hover:text-primary-foreground"
              >
                View Apple Xcode &amp; Safari Install
              </button>
            )}
            <div className="rounded-xl border border-border/70 bg-surface-2 px-3 py-2 text-[11px] text-muted-foreground">
              {isIOS
                ? 'Safari iPhone/iPad: Tap Share → Add to Home Screen.'
                : 'Open on iPhone/iPad Safari → Share → Add to Home Screen.'}
            </div>
          </div>
        </div>

        {/* Smart TV / Android TV */}
        <div className="bento-tile flex flex-col justify-between gap-4 p-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-primary">
              <Tv className="h-4 w-4" />
              <span>Smart TV &amp; Android TV</span>
            </div>
            <h2 className="font-heading text-lg font-extrabold">10-Foot TV Experience</h2>
            <p className="text-xs text-muted-foreground">
              Leanback launcher declared in AndroidManifest with high-visibility D-pad remote focus rings &amp; 16:9 TV player.
            </p>
          </div>
          <div className="space-y-2">
            {siteSettings?.androidTvApkUrl && (
              <a
                href={siteSettings.androidTvApkUrl}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground"
              >
                <Download className="h-4 w-4" />
                Android TV APK
              </a>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('tv')}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-3 font-heading text-xs font-bold hover:border-primary/50"
            >
              <Monitor className="h-4 w-4 text-primary" />
              <span>View Smart TV &amp; Android TV Guide</span>
            </button>
          </div>
        </div>

        {/* Desktop PC, Laptop & Tablet */}
        <div className="bento-tile flex flex-col justify-between gap-4 p-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-primary">
              <Laptop className="h-4 w-4" />
              <span>PC, Laptop &amp; Tablet</span>
            </div>
            <h2 className="font-heading text-lg font-extrabold">Desktop &amp; Web App</h2>
            <p className="text-xs text-muted-foreground">
              Install directly on Windows, macOS, Linux, or Chromebook with offline score caching and multi-column grids.
            </p>
          </div>
          <div className="space-y-2">
            {!isInstalled && isInstallable ? (
              <button
                type="button"
                onClick={() => void install()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground"
              >
                <Download className="h-4 w-4" />
                Install Desktop App
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('pwa')}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-3 font-heading text-xs font-bold hover:border-primary/50"
              >
                <FileCode2 className="h-4 w-4 text-primary" />
                {isInstalled ? 'Installed Standalone' : 'PWA & Browser Install'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* One-Click Store File Downloads */}
      <div className="bento-tile p-5">
        <h2 className="mb-3 font-heading text-base font-extrabold">Download Store &amp; Native Packaging Files</h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {downloads.map((d) => (
            <a
              key={d.name}
              href={`/api/store-kit/download/${encodeURIComponent(d.name)}`}
              download={d.name}
              className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-border bg-surface-2 px-3.5 py-2 text-xs font-semibold transition hover:border-primary/60"
            >
              <span className="truncate">{d.label}</span>
              <Download className="h-4 w-4 shrink-0 text-primary" />
            </a>
          ))}
        </div>
      </div>

      {/* Platform Switcher */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {[
          { key: 'android', label: 'Android APK & Google Play', icon: Smartphone },
          { key: 'ios', label: 'Apple iOS & App Store', icon: TabletSmartphone },
          { key: 'tv', label: 'Smart TV & Android TV', icon: Tv },
          { key: 'pwa', label: 'PWA & Deep Links', icon: FileCode2 },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key as 'android' | 'ios' | 'tv' | 'pwa')}
            className={`inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl px-4 font-heading text-xs font-bold transition ${
              activeTab === t.key ? 'bg-primary text-primary-foreground' : 'bento-tile text-muted-foreground hover:text-foreground'
            }`}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'android' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="bento-tile space-y-4 p-5 lg:col-span-7">
            <h2 className="font-heading text-lg font-extrabold">Universal Android APK / Play Store `.aab` Build Pipeline</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Universal Android 5.0+ (Min SDK 21, Target SDK 35) supporting ARMv7, ARM64, x86 &amp; x86_64 phones, tablets &amp; Android TV, hardware-accelerated IPTV video playback, and a pre-configured GitHub Actions cloud APK workflow.
            </p>
            <div className="relative rounded-xl border border-border bg-background p-4 font-mono text-xs text-foreground">
              <pre className="overflow-x-auto">{androidCommands}</pre>
              <button
                type="button"
                onClick={() => copyText('android-cmd', androidCommands)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-surface-2 px-3 py-1.5 font-sans text-xs font-semibold hover:text-primary"
              >
                {copiedKey === 'android-cmd' ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'android-cmd' ? 'Copied' : 'Copy Build Commands'}
              </button>
            </div>
          </div>

          <div className="bento-tile space-y-3 p-5 lg:col-span-5">
            <h3 className="font-heading text-base font-extrabold">Universal Compatibility &amp; Play Console</h3>
            <ul className="space-y-2 text-xs text-muted-foreground">
              <li>• Android Compatibility: <strong className="text-foreground">Android 5.0+ (Min SDK 21 · All ABIs)</strong></li>
              <li>• Application ID: <strong className="text-foreground">com.goallive.app</strong></li>
              <li>• Android TV Support: <strong className="text-foreground">Leanback Launcher Included</strong></li>
              <li>• Digital Asset Links: <a href="/.well-known/assetlinks.json" target="_blank" rel="noreferrer" className="text-primary hover:underline">/.well-known/assetlinks.json</a></li>
              <li>• Privacy Policy Route: <Link to="/privacy" className="text-primary hover:underline">/privacy</Link></li>
            </ul>
          </div>
        </div>
      )}

      {activeTab === 'ios' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="bento-tile space-y-4 p-5 lg:col-span-7">
            <h2 className="font-heading text-lg font-extrabold">Apple iOS, iPadOS &amp; App Store Connect Build Guide</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Configured with Podfile, <code>Info.plist</code> (AirPlay background audio &amp; media transport), <code>PrivacyInfo.xcprivacy</code>, safe-area inset layouts for Dynamic Island iPhones, and Universal Links.
            </p>
            <div className="relative rounded-xl border border-border bg-background p-4 font-mono text-xs text-foreground">
              <pre className="overflow-x-auto">{iosCommands}</pre>
              <button
                type="button"
                onClick={() => copyText('ios-cmd', iosCommands)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-surface-2 px-3 py-1.5 font-sans text-xs font-semibold hover:text-primary"
              >
                {copiedKey === 'ios-cmd' ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'ios-cmd' ? 'Copied' : 'Copy Xcode Steps'}
              </button>
            </div>
          </div>

          <div className="bento-tile space-y-3 p-5 lg:col-span-5">
            <h3 className="font-heading text-base font-extrabold">Apple Device Support</h3>
            <ul className="space-y-2 text-xs text-muted-foreground">
              <li>• Bundle ID: <strong className="text-foreground">com.goallive.app</strong></li>
              <li>• Supported Devices: <strong className="text-foreground">iPhone, iPad &amp; Mac Apple Silicon</strong></li>
              <li>• AirPlay &amp; HLS: <strong className="text-foreground">Native Safari &amp; Background Audio</strong></li>
              <li>• Universal Links: <a href="/.well-known/apple-app-site-association" target="_blank" rel="noreferrer" className="text-primary hover:underline">/.well-known/apple-app-site-association</a></li>
            </ul>
          </div>
        </div>
      )}

      {activeTab === 'tv' && (
        <div className="bento-tile space-y-3 p-5">
          <h2 className="font-heading text-lg font-extrabold">Smart TV, Android TV &amp; 4K Living Room Setup</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            GoalLive adapts automatically on large TV screens (1920×1080 &amp; 4K) with expanded multi-column channel grids, high-contrast D-pad focus rings, keyboard/remote navigation, and an optional <strong>TV View</strong> toggle in the top header.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-xl border border-border bg-surface-2 p-3">
              <div className="font-bold text-foreground">Android TV / Google TV</div>
              <div className="mt-1 text-muted-foreground">Includes Leanback intent category in AndroidManifest.xml.</div>
            </div>
            <div className="rounded-xl border border-border bg-surface-2 p-3">
              <div className="font-bold text-foreground">Apple TV AirPlay</div>
              <div className="mt-1 text-muted-foreground">Stream any Live TV channel wirelessly from iPhone or iPad via AirPlay.</div>
            </div>
            <div className="rounded-xl border border-border bg-surface-2 p-3">
              <div className="font-bold text-foreground">Smart TV Browser</div>
              <div className="mt-1 text-muted-foreground">Open GoalLive directly in Samsung Tizen, LG webOS, or Chrome TV browsers.</div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'pwa' && (
        <div className="bento-tile space-y-4 p-5">
          <h2 className="font-heading text-lg font-extrabold">Live PWA &amp; Domain Verification Endpoints</h2>
          <p className="text-xs text-muted-foreground">
            {isInstalled
              ? 'GoalLive is currently running in standalone installed mode.'
              : isIOS
              ? 'On iPhone/iPad Safari, tap Share → Add to Home Screen.'
              : 'Supported browsers can install GoalLive directly to home screen, tablet dock, or desktop.'}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { label: 'Web App Manifest', href: '/manifest.webmanifest' },
              { label: 'Android Asset Links', href: '/.well-known/assetlinks.json' },
              { label: 'Apple App Site Association', href: '/.well-known/apple-app-site-association' },
            ].map((ep) => (
              <a
                key={ep.href}
                href={ep.href}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-xl border border-border bg-surface-2 px-4 py-3 text-xs font-semibold hover:border-primary/50"
              >
                <span>{ep.label}</span>
                <ExternalLink className="h-3.5 w-3.5 text-primary" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
