import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const EXPECTED_EXPO_VIDEO_MAJOR = 58;
const EXPECTED_EXPO_VIDEO_MINOR = 0;

export function checkExpoVideoCompatibility(baseDir = process.cwd()) {
  const pkgPath = path.resolve(baseDir, 'node_modules/expo-video/package.json');
  if (!fs.existsSync(pkgPath)) {
    return { status: 'missing', version: null };
  }

  let version = null;
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    version = typeof pkg?.version === 'string' ? pkg.version.trim() : null;
  } catch (err) {
    return {
      status: 'error',
      version: null,
      reason: `Failed to parse ${pkgPath}: ${err?.message || String(err)}`,
    };
  }

  const match = version ? version.match(/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/) : null;
  if (!match) {
    return {
      status: 'mismatch',
      version,
      reason: `Unrecognized expo-video version "${version ?? 'unknown'}"; expected ${EXPECTED_EXPO_VIDEO_MAJOR}.${EXPECTED_EXPO_VIDEO_MINOR}.x`,
    };
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  if (major !== EXPECTED_EXPO_VIDEO_MAJOR || minor !== EXPECTED_EXPO_VIDEO_MINOR) {
    return {
      status: 'mismatch',
      version,
      reason: `Installed expo-video@${version} does not match expected ${EXPECTED_EXPO_VIDEO_MAJOR}.${EXPECTED_EXPO_VIDEO_MINOR}.x. Refusing to overwrite Kotlin files; review and re-verify scripts/patches/expo-video/*.kt before updating.`,
    };
  }

  return { status: 'ok', version };
}

const patches = [
  {
    src: 'scripts/patches/expo-video/ExpoVideoPlaybackService.kt',
    dest: 'node_modules/expo-video/android/src/main/java/expo/modules/video/playbackService/ExpoVideoPlaybackService.kt',
  },
  {
    src: 'scripts/patches/expo-video/VideoMediaSessionCallback.kt',
    dest: 'node_modules/expo-video/android/src/main/java/expo/modules/video/playbackService/VideoMediaSessionCallback.kt',
  },
  {
    src: 'scripts/patches/expo-video/DataSourceUtils.kt',
    dest: 'node_modules/expo-video/android/src/main/java/expo/modules/video/utils/DataSourceUtils.kt',
  },
  {
    src: 'scripts/patches/expo-video/VideoManager.kt',
    dest: 'node_modules/expo-video/android/src/main/java/expo/modules/video/managers/VideoManager.kt',
  },
  {
    src: 'scripts/patches/expo-video/PictureInPictureManager.kt',
    dest: 'node_modules/expo-video/android/src/main/java/expo/modules/video/managers/PictureInPictureManager.kt',
  },
  {
    src: 'scripts/patches/expo-video/MediaSessionUtils.kt',
    dest: 'node_modules/expo-video/android/src/main/java/expo/modules/video/utils/MediaSessionUtils.kt',
  },
  {
    src: 'scripts/patches/MainActivity.kt',
    dest: 'android/app/src/main/java/com/kurotv/mobile/MainActivity.kt',
  },
];

function runPatches() {
  const compat = checkExpoVideoCompatibility(process.cwd());
  let allowExpoVideoPatches = true;

  if (compat.status === 'ok') {
    console.log(
      `[Patch] Verified expo-video@${compat.version} matches ${EXPECTED_EXPO_VIDEO_MAJOR}.${EXPECTED_EXPO_VIDEO_MINOR}.x`
    );
  } else if (compat.status === 'missing') {
    allowExpoVideoPatches = false;
    console.warn('[Patch] node_modules/expo-video/package.json not found; skipping expo-video patches.');
  } else {
    allowExpoVideoPatches = false;
    console.error(`[Patch] ERROR: ${compat.reason}`);
    process.exitCode = 1;
  }

  for (const patch of patches) {
    const isExpoVideoPatch = patch.src.startsWith('scripts/patches/expo-video/');
    if (!allowExpoVideoPatches && isExpoVideoPatch) {
      console.warn(`[Patch] Skipping ${patch.src} due to expo-video version guard.`);
      continue;
    }
    const srcPath = path.resolve(process.cwd(), patch.src);
    const destPath = path.resolve(process.cwd(), patch.dest);
    if (!fs.existsSync(srcPath)) {
      if (isExpoVideoPatch) {
        console.error(`[Patch] ERROR: Missing patch source ${patch.src}`);
        process.exitCode = 1;
      }
      continue;
    }
    if (!fs.existsSync(path.dirname(destPath))) {
      if (isExpoVideoPatch) {
        console.error(
          `[Patch] ERROR: Expected destination directory missing for ${patch.dest} (layout drift in expo-video@${compat.version}?)`
        );
        process.exitCode = 1;
      }
      continue;
    }
    fs.copyFileSync(srcPath, destPath);
    console.log(`[Patch] Applied ${patch.src} -> ${patch.dest}`);
  }
}

const isEntryScript =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntryScript) {
  runPatches();
}
