import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CUSTOM_THEME_PRESETS,
  QUICK_SWATCH_COLORS,
  THEME_PALETTES,
  THEME_TOKEN_GROUPS,
  THEME_TOKEN_KEYS,
  THEME_TOKEN_META,
  UnistylesRuntime,
  applyThemeFamily,
  colorToOpaqueHex,
  compositeRgba,
  customTheme,
  deriveAccentTokens,
  formatRgba,
  getContrastBadge,
  getContrastRatio,
  getContrastTextColor,
  getCustomThemePresetById,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  initThemeFromStorage,
  mixRgb,
  normalizeColorInput,
  normalizeHexColor,
  oledTheme,
  parseColorToRgba,
  resolveTheme,
  rgbToHex,
  rgbaToHex8,
  sanitizeCustomThemeColors,
} from '../src/theme/index';
import { AppStorage, StorageKeys } from '../src/services/storage/index';

console.log('=== KuroTV Mobile: Custom Theme Studio Verification ===');

// 1. Color Math & Format Conversion
{
  assert.deepStrictEqual(hexToRgb('#E50914'), { r: 229, g: 9, b: 20 });
  assert.strictEqual(rgbToHex({ r: 229, g: 9, b: 20 }), '#E50914');
  assert.deepStrictEqual(hexToRgb('#0F8'), { r: 0, g: 255, b: 136 });
  assert.strictEqual(hexToRgb('invalid'), null);

  const hsv = hexToHsv('#3B82F6');
  assert(hsv.h > 210 && hsv.h < 225, `Hue attesa tra 210 e 225, ottenuta: ${hsv.h}`);
  const rtRgb = hexToRgb(hsvToHex(hsv))!;
  const origRgb = hexToRgb('#3B82F6')!;
  assert(Math.abs(rtRgb.r - origRgb.r) <= 2);
  assert(Math.abs(rtRgb.g - origRgb.g) <= 2);
  assert(Math.abs(rtRgb.b - origRgb.b) <= 2);

  assert.deepStrictEqual(parseColorToRgba('transparent'), { r: 0, g: 0, b: 0, a: 0 });
  assert.deepStrictEqual(parseColorToRgba('rgba(10, 20, 30, 0.5)'), { r: 10, g: 20, b: 30, a: 0.5 });
  assert.strictEqual(formatRgba({ r: 10, g: 20, b: 30, a: 0.5 }), 'rgba(10, 20, 30, 0.5)');
  assert.strictEqual(rgbaToHex8({ r: 255, g: 0, b: 0, a: 1 }), '#FF0000FF');
  assert.strictEqual(colorToOpaqueHex('rgba(255, 16, 32, 0.4)'), '#FF1020');

  assert.strictEqual(normalizeColorInput('abc', { allowAlpha: false }), '#AABBCC');
  assert.strictEqual(
    normalizeColorInput('rgba(255, 0, 0, 0.25)', { allowAlpha: true }),
    'rgba(255, 0, 0, 0.25)'
  );
  assert.strictEqual(
    normalizeColorInput('not-a-color', { fallback: '#112233' }),
    '#112233'
  );
  assert.strictEqual(normalizeHexColor('ff00aa'), '#FF00AA');

  const mixed = mixRgb({ r: 0, g: 0, b: 0 }, { r: 100, g: 200, b: 50 }, 0.5);
  assert.deepStrictEqual(mixed, { r: 50, g: 100, b: 25 });
  const comp = compositeRgba({ r: 255, g: 255, b: 255, a: 0.5 }, { r: 0, g: 0, b: 0 });
  assert.deepStrictEqual(comp, { r: 128, g: 128, b: 128 });
  console.log('✓ Color math & format conversions OK');
}

// 2. WCAG Contrast & Accent Derivation
{
  const maxContrast = getContrastRatio('#FFFFFF', '#000000');
  assert(maxContrast >= 20.9 && maxContrast <= 21.1, `Expected ~21:1, got ${maxContrast}`);
  assert.strictEqual(getContrastBadge(maxContrast).level, 'AAA');

  const lowContrast = getContrastRatio('#333333', '#111111');
  assert(lowContrast < 3);
  assert.strictEqual(getContrastBadge(lowContrast).level, 'BASSO');
  assert.strictEqual(getContrastBadge(5.0).level, 'AA');
  assert.strictEqual(getContrastBadge(3.4).level, 'AA*');

  const dark = deriveAccentTokens('#10B981', 'dark');
  assert.strictEqual(dark.primary, '#10B981');
  assert.strictEqual(dark.accent, '#10B981');
  assert(dark.focusGlow.includes('rgba('));
  assert(/^#[0-9A-F]{6}$/.test(dark.focusCard));

  const light = deriveAccentTokens('#3B82F6', 'light');
  assert.strictEqual(light.primary, '#3B82F6');
  assert.notStrictEqual(light.primaryHover, dark.primaryHover);

  assert.strictEqual(getContrastTextColor('#FAD61D'), '#000000');
  assert.strictEqual(getContrastTextColor('#E50914'), '#FFFFFF');
  console.log('✓ WCAG contrast & accent derivation OK');
}

// 3. Token Metadata & Preset Integrity
{
  assert.strictEqual(THEME_TOKEN_META.length, 19, 'Devono esserci esattamente 19 token');
  assert.strictEqual(THEME_TOKEN_KEYS.length, 19);
  assert.strictEqual(THEME_TOKEN_GROUPS.length, 4);
  assert.strictEqual(THEME_PALETTES.length, 5);
  assert.strictEqual(QUICK_SWATCH_COLORS.length, 16);

  const darkPresets = CUSTOM_THEME_PRESETS.filter((p) => p.mode === 'dark');
  const lightPresets = CUSTOM_THEME_PRESETS.filter((p) => p.mode === 'light');
  assert.strictEqual(darkPresets.length, 8, 'Devono esserci 8 preset dark');
  assert.strictEqual(lightPresets.length, 4, 'Devono esserci 4 preset light');

  for (const preset of CUSTOM_THEME_PRESETS) {
    assert.strictEqual(getCustomThemePresetById(preset.id)?.id, preset.id);
    for (const key of THEME_TOKEN_KEYS) {
      assert(typeof preset.colors[key] === 'string' && preset.colors[key].length > 0);
    }
    if (preset.pairedPresetId) {
      const pair = getCustomThemePresetById(preset.pairedPresetId);
      assert(pair, `Paired preset mancante per ${preset.id}: ${preset.pairedPresetId}`);
      assert.notStrictEqual(pair.mode, preset.mode, `Pair di ${preset.id} deve avere mode opposta`);
      assert.strictEqual(pair.pairedPresetId, preset.id, `Pair non simmetrica per ${preset.id}`);
    }
  }

  // Verify tokenPath exists for mobile UI
  for (const meta of THEME_TOKEN_META) {
    assert.strictEqual(meta.tokenPath, `theme.colors.${meta.key}`);
  }
  console.log('✓ Token metadata & 12 preset integrity OK');
}

// 4. Sanitization & Alpha Rules
{
  const cleaned = sanitizeCustomThemeColors({
    primary: '#ff00aa',
    background: 'rgba(0, 0, 0, 0.5)', // opaque token rejects alpha
    overlay: 'rgba(0, 0, 0, 0.5)', // allowed
    focusGlow: 'transparent', // allowed
    unknownKey: '#FFFFFF',
    text: 'url(evil)',
  });
  assert.deepStrictEqual(cleaned, {
    primary: '#FF00AA',
    overlay: 'rgba(0, 0, 0, 0.5)',
    focusGlow: 'transparent',
  });
  console.log('✓ Sanitization & alpha validation OK');
}

// 5. Dual-Mode Storage Isolation, Legacy Migration & Zero KuroSync Leakage
{
  AppStorage.resetCustomColors('custom');
  AppStorage.remove(StorageKeys.THEME_PRESET_ID);
  AppStorage.remove(StorageKeys.SYNC_PENDING_MUTATIONS);

  // Legacy migration fallback (dark only)
  AppStorage.setObject(StorageKeys.CUSTOM_COLORS_CUSTOM, { primary: '#FF5500' });
  assert.deepStrictEqual(AppStorage.getCustomThemePalette('dark'), { primary: '#FF5500' });
  assert.deepStrictEqual(AppStorage.getCustomThemePalette('light'), {});

  // Isolated dark vs light palettes
  AppStorage.setCustomThemePalette('light', { background: '#FAF6EE', primary: '#B45309' });
  assert.deepStrictEqual(AppStorage.getCustomThemePalette('dark'), { primary: '#FF5500' });
  assert.deepStrictEqual(AppStorage.getCustomThemePalette('light'), {
    background: '#FAF6EE',
    primary: '#B45309',
  });

  // Resetting dark does not wipe light
  AppStorage.resetCustomThemePalette('dark');
  assert.deepStrictEqual(AppStorage.getCustomThemePalette('dark'), {});
  assert.deepStrictEqual(AppStorage.getCustomThemePalette('light'), {
    background: '#FAF6EE',
    primary: '#B45309',
  });

  // Preset persistence & clearing
  AppStorage.setThemePresetId('tokyo-night');
  assert.strictEqual(AppStorage.getThemePresetId(), 'tokyo-night');
  AppStorage.setThemePresetId(null);
  assert.strictEqual(AppStorage.getThemePresetId(), undefined);

  // Theme keys must stay local (no KuroSync sharedSettings mutation)
  AppStorage.saveSettings({
    themeFamily: 'custom',
    themePresetId: 'tokyo-night',
    customMode: 'light',
  });
  const pending = AppStorage.getString(StorageKeys.SYNC_PENDING_MUTATIONS);
  assert(!pending || !pending.includes('theme'), 'I temi non devono essere inviati a KuroSync');
  console.log('✓ Dual-mode storage isolation & local-only persistence OK');
}

// 6. Desktop <-> Mobile JSON Compatibility & Runtime Mode Resolution
{
  const tokyo = getCustomThemePresetById('tokyo-night')!;
  const desktopJson = JSON.stringify({
    version: 1,
    mode: tokyo.mode,
    colors: tokyo.colors,
  });
  const parsed = JSON.parse(desktopJson);
  const sanitized = sanitizeCustomThemeColors(parsed.colors);
  assert.strictEqual(Object.keys(sanitized).length, 19);

  const resolvedCustomLight = resolveTheme('custom', 'light', {
    background: '#FFF7FA',
    primary: '#C2185B',
  });
  assert.strictEqual(resolvedCustomLight.colors.background, '#FFF7FA');
  assert.strictEqual(resolvedCustomLight.colors.primary, '#C2185B');

  applyThemeFamily('custom', 'light', {
    background: '#FFF7FA',
    primary: '#C2185B',
  });
  assert.strictEqual(UnistylesRuntime.themeName, 'custom');
  assert.strictEqual(UnistylesRuntime.colorScheme, 'light');
  assert.strictEqual(customTheme.colors.background, '#FFF7FA');
  assert.strictEqual(customTheme.colors.primary, '#C2185B');

  // Persist preset and verify initThemeFromStorage restores exact preset colors
  AppStorage.saveSettings({ themeFamily: 'default', themePresetId: 'nord-dark' });
  initThemeFromStorage(AppStorage);
  assert.strictEqual(UnistylesRuntime.themeName, 'oled');
  assert.strictEqual(UnistylesRuntime.colorScheme, 'dark');
  assert.strictEqual(oledTheme.colors.primary, '#88C0D0');
  assert.strictEqual(oledTheme.colors.background, '#12161D');

  // Persist custom light palette and verify initThemeFromStorage restores custom light
  AppStorage.setCustomThemePalette('light', { background: '#FFF7FA', primary: '#C2185B' });
  AppStorage.saveSettings({ themeFamily: 'custom', themePresetId: '', customMode: 'light' });
  initThemeFromStorage(AppStorage);
  assert.strictEqual(UnistylesRuntime.themeName, 'custom');
  assert.strictEqual(UnistylesRuntime.colorScheme, 'light');
  assert.strictEqual(customTheme.colors.background, '#FFF7FA');
  assert.strictEqual(customTheme.colors.primary, '#C2185B');

  // Cleanup back to pure OLED dark
  AppStorage.resetCustomColors('custom');
  AppStorage.setThemePresetId(null);
  AppStorage.saveSettings({ themeFamily: 'default', themeMode: 'oled', customMode: 'dark' });
  applyThemeFamily('default', 'dark');
  console.log('✓ Desktop JSON compatibility & custom light colorScheme OK');
}

// 7. Always-Visible Unified Gallery & No Reset-to-Default on Single-Mode Presets
{
  const pairedKeys = new Set<string>();
  let darkOnlyCount = 0;
  let lightOnlyCount = 0;
  for (const preset of CUSTOM_THEME_PRESETS) {
    if (preset.pairedPresetId) {
      pairedKeys.add([preset.id, preset.pairedPresetId].sort().join('::'));
    } else if (preset.mode === 'dark') {
      darkOnlyCount++;
    } else {
      lightOnlyCount++;
    }
  }
  const coreCount = THEME_PALETTES.filter((p) => p.id !== 'custom').length;
  assert.strictEqual(coreCount, 4);
  assert.strictEqual(pairedKeys.size, 2);
  assert.strictEqual(darkOnlyCount, 6);
  assert.strictEqual(lightOnlyCount, 2);
  assert.strictEqual(coreCount + pairedKeys.size + darkOnlyCount + lightOnlyCount, 14);

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const unistylesSrc = fs.readFileSync(path.resolve(__dirname, '../src/theme/unistyles.ts'), 'utf-8');
  assert(
    !unistylesSrc.includes('switch cleanly to base OLED theme in target mode'),
    'setThemeMode non deve mai fare fallback al tema default OLED sui preset single-mode'
  );
  assert(
    unistylesSrc.includes('if (preset.pairedPresetId)'),
    'selectPresetTheme deve invertire modalità solo se il preset ha una variante accoppiata'
  );

  const cardSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/components/settings/ThemeSettingsCard.tsx'),
    'utf-8'
  );
  assert(
    !cardSrc.includes('TEMI IN MODALITÀ DARK'),
    'ThemeSettingsCard non deve nascondere preset dietro placeholder'
  );
  assert(
    cardSrc.includes('isAlreadyActive && !preset.pairedPresetId'),
    'ThemeSettingsCard deve rendere no-op il secondo tap sui preset senza variante alternativa'
  );
  console.log('✓ Always-visible 14-card gallery & single-mode preset guard OK');
}

console.log('\n🎉 TUTTI I TEST CUSTOM THEME STUDIO SUPERATI!\n');
