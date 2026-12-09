import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { assertSafePublicHttpUrl } from './security.ts';

const execFileAsync = promisify(execFile);

export interface AppReleaseConfig {
  version: string;
  buildNumber: string;
  apkMirrorUrl: string;
  uploadedApkFile: string;
  uploadedApkSize: number;
  uploadedApkSha256: string;
  uploadedAt: string | null;
  releaseNotes: string;
  showMobileApkBanner: boolean;
  appDisplayName: string;
  supportEmail: string;
  updatedAt: string;
}

export interface PublicReleaseInfo {
  version: string;
  buildNumber: string;
  releaseNotes: string;
  showMobileApkBanner: boolean;
  appDisplayName: string;
  supportEmail: string;
  hasDirectApk: boolean;
  apkSourceType: 'hosted' | 'mirror' | 'source-kit';
  apkFileSize: number;
  apkSha256: string;
  uploadedAt: string | null;
  directApkUrl: string | null;
  androidKitZipUrl: string;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'server/data');
const UPLOAD_DIR = path.resolve(process.cwd(), 'server/uploads');
const CONFIG_PATH = path.join(DATA_DIR, 'app-release.json');
const APK_FILENAME = 'GoalLive.apk';
const APK_PATH = path.join(UPLOAD_DIR, APK_FILENAME);
const KIT_ZIP_PATH = '/tmp/goallive-android-apk-kit.zip';

const DEFAULT_CONFIG: AppReleaseConfig = {
  version: '1.0.0',
  buildNumber: '100',
  apkMirrorUrl: '',
  uploadedApkFile: '',
  uploadedApkSize: 0,
  uploadedApkSha256: '',
  uploadedAt: null,
  releaseNotes: 'GoalLive Mobile Android App — Live football scores, 50+ leagues, 3D stadium hero, and 4,690+ Live TV & Sports IPTV channels.',
  showMobileApkBanner: true,
  appDisplayName: 'GoalLive',
  supportEmail: 'support@goallive.app',
  updatedAt: new Date().toISOString(),
};

class AppReleaseService {
  private config: AppReleaseConfig;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    this.config = this.loadConfig();
  }

  private loadConfig(): AppReleaseConfig {
    let loaded: AppReleaseConfig = { ...DEFAULT_CONFIG };
    try {
      if (fs.existsSync(CONFIG_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
        loaded = { ...DEFAULT_CONFIG, ...parsed };
      }
    } catch {
      loaded = { ...DEFAULT_CONFIG };
    }

    // Auto-sync compiled/hosted GoalLive.apk if present on disk
    if (fs.existsSync(APK_PATH)) {
      try {
        const stat = fs.statSync(APK_PATH);
        if (stat.size >= 1024 && (loaded.uploadedApkFile !== APK_FILENAME || loaded.uploadedApkSize !== stat.size || !loaded.uploadedApkSha256)) {
          const buf = fs.readFileSync(APK_PATH);
          if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
            const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
            loaded = {
              ...loaded,
              uploadedApkFile: APK_FILENAME,
              uploadedApkSize: buf.length,
              uploadedApkSha256: sha256,
              uploadedAt: loaded.uploadedAt || new Date(stat.mtimeMs).toISOString(),
              updatedAt: new Date().toISOString(),
            };
          }
        }
      } catch {
        // Non-fatal
      }
    }

    this.saveConfigFile(loaded);
    return loaded;
  }

  private saveConfigFile(next: AppReleaseConfig): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), 'utf8');
  }

  getRawConfig(): AppReleaseConfig {
    return { ...this.config };
  }

  getPublicReleaseInfo(): PublicReleaseInfo {
    const hasUploaded = Boolean(this.config.uploadedApkFile && fs.existsSync(APK_PATH));
    const hasMirror = Boolean(this.config.apkMirrorUrl.trim());
    const hasDirectApk = hasUploaded || hasMirror;
    const apkSourceType: PublicReleaseInfo['apkSourceType'] = hasUploaded
      ? 'hosted'
      : hasMirror
      ? 'mirror'
      : 'source-kit';

    return {
      version: this.config.version,
      buildNumber: this.config.buildNumber,
      releaseNotes: this.config.releaseNotes,
      showMobileApkBanner: this.config.showMobileApkBanner,
      appDisplayName: this.config.appDisplayName,
      supportEmail: this.config.supportEmail,
      hasDirectApk,
      apkSourceType,
      apkFileSize: hasUploaded ? this.config.uploadedApkSize : 0,
      apkSha256: hasUploaded ? this.config.uploadedApkSha256 : '',
      uploadedAt: this.config.uploadedAt,
      directApkUrl: hasDirectApk ? '/api/app/download/goallive.apk' : null,
      androidKitZipUrl: '/api/app/download/android-apk-kit.zip',
      updatedAt: this.config.updatedAt,
    };
  }

  getHostedApkPath(): string | null {
    if (this.config.uploadedApkFile && fs.existsSync(APK_PATH)) {
      return APK_PATH;
    }
    return null;
  }

  async updateConfig(input: Partial<AppReleaseConfig>): Promise<AppReleaseConfig> {
    let cleanMirror = this.config.apkMirrorUrl;
    if (typeof input.apkMirrorUrl === 'string') {
      const trimmed = input.apkMirrorUrl.trim();
      if (!trimmed) {
        cleanMirror = '';
      } else {
        const safe = await assertSafePublicHttpUrl(trimmed);
        cleanMirror = safe.toString();
      }
    }

    const next: AppReleaseConfig = {
      ...this.config,
      version: typeof input.version === 'string' && input.version.trim() ? input.version.trim().slice(0, 32) : this.config.version,
      buildNumber:
        typeof input.buildNumber === 'string' && input.buildNumber.trim()
          ? input.buildNumber.trim().slice(0, 16)
          : this.config.buildNumber,
      apkMirrorUrl: cleanMirror,
      releaseNotes:
        typeof input.releaseNotes === 'string'
          ? input.releaseNotes.trim().slice(0, 1000)
          : this.config.releaseNotes,
      showMobileApkBanner:
        typeof input.showMobileApkBanner === 'boolean' ? input.showMobileApkBanner : this.config.showMobileApkBanner,
      appDisplayName:
        typeof input.appDisplayName === 'string' && input.appDisplayName.trim()
          ? input.appDisplayName.trim().slice(0, 60)
          : this.config.appDisplayName,
      supportEmail:
        typeof input.supportEmail === 'string' && input.supportEmail.trim()
          ? input.supportEmail.trim().slice(0, 120)
          : this.config.supportEmail,
      updatedAt: new Date().toISOString(),
    };

    this.config = next;
    this.saveConfigFile(next);
    return this.getRawConfig();
  }

  saveUploadedApk(buffer: Buffer): AppReleaseConfig {
    if (!buffer || buffer.length < 1024) {
      throw new Error('Uploaded APK file is empty or too small');
    }
    if (buffer.length > 150 * 1024 * 1024) {
      throw new Error('APK exceeds 150 MB upload limit');
    }
    // Validate ZIP/APK local file header magic bytes (PK\x03\x04)
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
      throw new Error('Invalid Android APK archive (missing PK zip header)');
    }

    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    fs.writeFileSync(APK_PATH, buffer);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    const next: AppReleaseConfig = {
      ...this.config,
      uploadedApkFile: APK_FILENAME,
      uploadedApkSize: buffer.length,
      uploadedApkSha256: sha256,
      uploadedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.config = next;
    this.saveConfigFile(next);
    return this.getRawConfig();
  }

  removeUploadedApk(): AppReleaseConfig {
    if (fs.existsSync(APK_PATH)) {
      fs.unlinkSync(APK_PATH);
    }
    const next: AppReleaseConfig = {
      ...this.config,
      uploadedApkFile: '',
      uploadedApkSize: 0,
      uploadedApkSha256: '',
      uploadedAt: null,
      updatedAt: new Date().toISOString(),
    };
    this.config = next;
    this.saveConfigFile(next);
    return this.getRawConfig();
  }

  async buildAndroidKitZip(): Promise<string> {
    const buildGuide = `# GoalLive Universal Android APK Build Guide (v${this.config.version})

Package ID: com.goallive.app
Target Android SDK: 35 (Min SDK 21 — Android 5.0+ Universal)
CPU ABIs: armeabi-v7a, arm64-v8a, x86, x86_64 (works on all Android phones & tablets)

## Option A — One-Click Cloud Build via GitHub Actions (No Android Studio Needed)
1. Extract this zip into your GitHub repository (keep .github/workflows/build-android-apk.yml).
2. Push to main/master or trigger "Build GoalLive Universal Android APK" manually in the Actions tab.
3. Download the compiled GoalLive-Universal-APK artifact (.apk) and upload it in GoalLive /admin -> Mobile APK & Store Release.

## Option B — Local Build (Android Studio / Gradle)
1. Install dependencies in project root:
   npm install @capacitor/core @capacitor/cli @capacitor/android
2. Build web bundle & sync Android:
   npm run build
   npx cap sync android
3. Build universal APK with Gradle (or open android/ in Android Studio):
   cd android && ./gradlew assembleDebug assembleRelease bundleRelease

Universal APK outputs:
  android/app/build/outputs/apk/debug/app-debug.apk
  android/app/build/outputs/apk/release/app-release.apk
Play Store Bundle output:
  android/app/build/outputs/bundle/release/app-release.aab
`;

    const script = `
import os, zipfile

out_path = ${JSON.stringify(KIT_ZIP_PATH)}
root = os.getcwd()
with zipfile.ZipFile(out_path, 'w', zipfile.ZIP_DEFLATED) as zf:
    zf.writestr('BUILD_APK.md', ${JSON.stringify(buildGuide)})
    for rel in [
        'capacitor.config.ts',
        '.github/workflows/build-android-apk.yml',
        'store-kits/play-store-metadata.json',
        'public/pwa-512x512.png',
        'public/pwa-maskable-512x512.png',
    ]:
        full = os.path.join(root, rel)
        if os.path.isfile(full):
            zf.write(full, rel)
    android_dir = os.path.join(root, 'android')
    if os.path.isdir(android_dir):
        for dirpath, _, filenames in os.walk(android_dir):
            for fn in filenames:
                full = os.path.join(dirpath, fn)
                arc = os.path.relpath(full, root)
                zf.write(full, arc)
`;
    await execFileAsync('python3', ['-c', script], { cwd: process.cwd(), timeout: 15000 });
    return KIT_ZIP_PATH;
  }
}

export const appReleaseService = new AppReleaseService();
