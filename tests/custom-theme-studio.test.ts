import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CUSTOM_THEME_PRESETS,
  CUSTOM_THEME_PRESET_IDS,
  DEFAULT_LIGHT_COLORS,
  DEFAULT_OLED_COLORS,
  DEFAULT_THEME_SETTINGS,
  MAX_CUSTOM_THEMES,
  QUICK_SWATCH_COLORS,
  THEME_PALETTES,
  THEME_TOKEN_GROUPS,
  THEME_TOKEN_KEYS,
  THEME_TOKEN_META,
  UnistylesRuntime,
  applyThemeFamily,
  colorToOpaqueHex,
  compositeRgba,
  createCustomThemeEntry,
  createCustomThemeId,
  createDefaultThemeSettings,
  customTheme,
  deriveAccentTokens,
  formatRgba,
  getContrastBadge,
  getContrastRatio,
  getContrastTextColor,
  getCustomThemePresetById,
  getUserCustomThemeById,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  initThemeFromStorage,
  mixRgb,
  normalizeColorInput,
  normalizeHexColor,
  normalizeThemeSettings,
  oledTheme,
  lightTheme,
  parseColorToRgba,
  parseThemePaletteJson,
  resolveTheme,
  resolveThemeColors,
  rgbToHex,
  rgbaToHex8,
  sanitizeCustomThemeColors,
  sanitizeCustomThemeName,
  sanitizeCustomThemes,
  serializeThemePaletteJson,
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
  assert.strictEqual(CUSTOM_THEME_PRESET_IDS.length, 12);
  assert.strictEqual(MAX_CUSTOM_THEMES, 24);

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

  for (const meta of THEME_TOKEN_META) {
    assert.strictEqual(meta.tokenPath, `theme.colors.${meta.key}`);
  }
  console.log('✓ Token metadata & 12 preset integrity OK');
}

// 4. Sanitization & Alpha Rules (strictly allow alpha ONLY on focusGlow & overlay)
{
  const alphaAllowed = THEME_TOKEN_META.filter((m) => m.allowAlpha).map((m) => m.key).sort();
  assert.deepStrictEqual(alphaAllowed, ['focusGlow', 'overlay']);

  const opaquePayload: Record<string, string> = {};
  for (const meta of THEME_TOKEN_META) {
    if (!meta.allowAlpha) {
      opaquePayload[meta.key] = 'rgba(255, 0, 128, 0.5)';
    }
  }
  assert.deepStrictEqual(sanitizeCustomThemeColors(opaquePayload), {});

  const cleaned = sanitizeCustomThemeColors({
    primary: '#ff00aa',
    background: 'rgba(0, 0, 0, 0.5)', // opaque token rejects rgba alpha
    card: '#00000080', // opaque token rejects hex8 alpha
    surface: '#0008', // opaque token rejects hex4 alpha
    text: 'transparent', // opaque token rejects transparent
    overlay: 'rgba(0, 0, 0, 0.5)', // allowed
    focusGlow: 'transparent', // allowed
    unknownKey: '#FFFFFF',
    accent: 'url(evil)',
  });
  assert.deepStrictEqual(cleaned, {
    primary: '#FF00AA',
    overlay: 'rgba(0, 0, 0, 0.5)',
    focusGlow: 'transparent',
  });
  console.log('✓ Sanitization & strict alpha rules on all 19 tokens OK');
}

// 5. User Custom Themes (`customThemes`) Sanitization, Cap 24, Collisions & Resolution
{
  assert.strictEqual(sanitizeCustomThemeName('  midnight   gold  '), 'MIDNIGHT GOLD');
  assert.strictEqual(sanitizeCustomThemeName('x'.repeat(50)).length, 32);
  assert.strictEqual(sanitizeCustomThemeName('   '), '');

  const generatedId = createCustomThemeId('Midnight Gold', 1700000000000, 'abc1');
  assert.strictEqual(generatedId, 'user-midnight-gold-abc1');

  const created = createCustomThemeEntry({
    name: 'ardesia',
    mode: 'light',
    colors: { primary: '#0f766e', background: 'rgba(0,0,0,0.5)' },
    createdAt: 1000,
  });
  assert.strictEqual(created.name, 'ARDESIA');
  assert.strictEqual(created.mode, 'light');
  assert.strictEqual(created.colors.primary, '#0F766E');
  // Rejected alpha background filled with light default
  assert.strictEqual(created.colors.background, DEFAULT_LIGHT_COLORS.background);
  assert.strictEqual(Object.keys(created.colors).length, 19);

  // Reject collisions with curated preset IDs, invalid IDs, empty names
  const sanitized = sanitizeCustomThemes([
    { id: 'tokyo-night', name: 'HIJACK', mode: 'dark', colors: { primary: '#111111' } },
    { id: 'mint-daylight', name: 'HIJACK2', mode: 'light', colors: {} },
    { id: '-bad-start', name: 'BAD ID', mode: 'dark', colors: {} },
    { id: 'has spaces', name: 'BAD ID 2', mode: 'dark', colors: {} },
    { id: 'valid-empty-name', name: '   ', mode: 'dark', colors: {} },
    {
      id: 'user-dup',
      name: 'OLD',
      mode: 'dark',
      colors: { primary: '#111111' },
      createdAt: 100,
      updatedAt: 200,
    },
    {
      id: 'user-dup',
      name: 'NEW',
      mode: 'light',
      colors: { primary: '#222222' },
      createdAt: 100,
      updatedAt: 500,
    },
    null,
    'invalid',
  ]);
  assert.strictEqual(sanitized.length, 1);
  assert.strictEqual(sanitized[0].id, 'user-dup');
  assert.strictEqual(sanitized[0].name, 'NEW');
  assert.strictEqual(sanitized[0].mode, 'light');
  assert.strictEqual(sanitized[0].colors.primary, '#222222');
  assert.strictEqual(sanitized[0].colors.background, DEFAULT_LIGHT_COLORS.background);
  assert.strictEqual(getUserCustomThemeById(sanitized, 'user-dup')?.name, 'NEW');
  assert.strictEqual(getUserCustomThemeById(sanitized, 'missing'), undefined);

  // Cap at MAX_CUSTOM_THEMES (24)
  const many = Array.from({ length: 30 }, (_, i) => ({
    id: `user-theme-${i}`,
    name: `TEMA ${i}`,
    mode: i % 2 === 0 ? 'dark' : 'light',
    colors: { primary: '#3B82F6' },
    createdAt: i,
    updatedAt: i,
  }));
  const capped = sanitizeCustomThemes(many);
  assert.strictEqual(capped.length, MAX_CUSTOM_THEMES);

  // normalizeThemeSettings rules
  assert.deepStrictEqual(createDefaultThemeSettings(), DEFAULT_THEME_SETTINGS);
  const legacyAlias = normalizeThemeSettings({ family: 'default', mode: 'dark' });
  assert.strictEqual(legacyAlias.family, 'oled');

  const customForcesNullPreset = normalizeThemeSettings({
    family: 'custom',
    presetId: 'tokyo-night',
    mode: 'dark',
    customThemes: [created],
  });
  assert.strictEqual(customForcesNullPreset.family, 'custom');
  assert.strictEqual(customForcesNullPreset.presetId, null);

  const curatedForcesOledAndMode = normalizeThemeSettings({
    family: 'pikachu',
    mode: 'dark',
    presetId: 'sakura-light',
  });
  assert.strictEqual(curatedForcesOledAndMode.family, 'oled');
  assert.strictEqual(curatedForcesOledAndMode.presetId, 'sakura-light');
  assert.strictEqual(curatedForcesOledAndMode.mode, 'light');

  const userThemeForcesOledAndMode = normalizeThemeSettings({
    family: 'rainbow',
    mode: 'dark',
    presetId: created.id,
    customThemes: [created],
  });
  assert.strictEqual(userThemeForcesOledAndMode.family, 'oled');
  assert.strictEqual(userThemeForcesOledAndMode.presetId, created.id);
  assert.strictEqual(userThemeForcesOledAndMode.mode, 'light');
  assert.strictEqual(resolveThemeColors(userThemeForcesOledAndMode).primary, '#0F766E');

  const unknownPresetResets = normalizeThemeSettings({
    family: 'oled',
    mode: 'light',
    presetId: 'does-not-exist',
    customThemes: [],
  });
  assert.strictEqual(unknownPresetResets.presetId, null);
  assert.strictEqual(unknownPresetResets.family, 'oled');
  assert.strictEqual(unknownPresetResets.mode, 'light');
  console.log('✓ customThemes sanitization, collision rejection, cap 24 & normalization OK');
}

// 6. Dual-Mode Storage, Atomic themeSettings Snapshot & KuroSync Mutation Recording
{
  AppStorage.resetCustomColors('custom');
  AppStorage.remove(StorageKeys.CUSTOM_THEMES);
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

  // Local theme changes queue atomic sharedSettings.themeSettings
  AppStorage.clearPendingSyncMutations();
  AppStorage.saveSettings({
    themeFamily: 'custom',
    themePresetId: '',
    customMode: 'light',
  });
  const pendingAfterLocal = AppStorage.getPendingSyncMutations();
  assert(pendingAfterLocal.sharedSettings?.themeSettings, 'saveSettings locale deve accodare themeSettings');
  assert.strictEqual(pendingAfterLocal.sharedSettings.themeSettings.family, 'custom');
  assert.strictEqual(pendingAfterLocal.sharedSettings.themeSettings.mode, 'light');

  // Remote sync apply MUST NOT queue mutations (anti-loop)
  const remoteUserTheme = createCustomThemeEntry({
    id: 'user-remote-gold',
    name: 'REMOTE GOLD',
    mode: 'dark',
    colors: { primary: '#EAB308', background: '#0B0B0D' },
    createdAt: 1000,
    updatedAt: 2000,
  });
  AppStorage.clearPendingSyncMutations();
  AppStorage.applyThemeSettingsSnapshot(
    {
      family: 'oled',
      mode: 'dark',
      presetId: remoteUserTheme.id,
      modes: { oled: 'dark', pikachu: 'dark', orchid: 'dark', rainbow: 'dark', custom: 'light' },
      customPalettes: { dark: {}, light: { primary: '#B45309' } },
      customThemes: [remoteUserTheme],
    },
    true
  );
  assert.deepStrictEqual(AppStorage.getPendingSyncMutations(), {});
  assert.strictEqual(AppStorage.getThemePresetId(), remoteUserTheme.id);
  assert.strictEqual(AppStorage.getCustomThemes().length, 1);
  assert.strictEqual(AppStorage.buildThemeSettingsSnapshot().presetId, remoteUserTheme.id);
  console.log('✓ Dual-mode storage, atomic snapshot & anti-loop mutation recording OK');
}

// 7. JSON Import/Export (Single, Flat, Dual-Mode) & Runtime Resolution
{
  const tokyo = getCustomThemePresetById('tokyo-night')!;
  const singleJson = serializeThemePaletteJson({
    kind: 'single',
    mode: tokyo.mode,
    colors: tokyo.colors,
  });
  const parsedSingle = parseThemePaletteJson(singleJson, 'dark');
  assert.strictEqual(parsedSingle.ok, true);
  if (parsedSingle.ok && parsedSingle.kind === 'single') {
    assert.strictEqual(parsedSingle.mode, 'dark');
    assert.strictEqual(parsedSingle.tokenCount, 19);
  } else {
    assert.fail('Atteso risultato single');
  }

  const parsedFlat = parseThemePaletteJson(
    JSON.stringify({ primary: '#7aa2f7', background: 'rgba(0,0,0,0.4)', overlay: 'rgba(0,0,0,0.7)' }),
    'light'
  );
  assert.strictEqual(parsedFlat.ok, true);
  if (parsedFlat.ok && parsedFlat.kind === 'single') {
    assert.strictEqual(parsedFlat.mode, 'light');
    assert.deepStrictEqual(parsedFlat.colors, {
      primary: '#7AA2F7',
      overlay: 'rgba(0, 0, 0, 0.7)',
    });
    assert.strictEqual(parsedFlat.tokenCount, 2);
  } else {
    assert.fail('Atteso risultato flat single');
  }

  const dualJson = serializeThemePaletteJson({
    kind: 'dual',
    customPalettes: {
      dark: { primary: '#10b981', background: '#000000' },
      light: { primary: '#047857', background: '#f3fbf8' },
    },
  });
  const parsedDual = parseThemePaletteJson(dualJson, 'dark');
  assert.strictEqual(parsedDual.ok, true);
  if (parsedDual.ok && parsedDual.kind === 'dual') {
    assert.strictEqual(parsedDual.darkCount, 2);
    assert.strictEqual(parsedDual.lightCount, 2);
    assert.strictEqual(parsedDual.tokenCount, 4);
    assert.strictEqual(parsedDual.customPalettes.dark.primary, '#10B981');
    assert.strictEqual(parsedDual.customPalettes.light.primary, '#047857');
  } else {
    assert.fail('Atteso risultato dual');
  }

  assert.strictEqual(parseThemePaletteJson('{bad json').ok, false);
  assert.strictEqual(parseThemePaletteJson('[]').ok, false);
  assert.strictEqual(
    parseThemePaletteJson(JSON.stringify({ customPalettes: { dark: {}, light: {} } })).ok,
    false
  );

  // Runtime restoration of user custom theme & removal fallback
  const userLight = createCustomThemeEntry({
    id: 'user-cream-light',
    name: 'CREMA',
    mode: 'light',
    colors: { primary: '#92400E', background: '#FEF3C7' },
    createdAt: 100,
    updatedAt: 100,
  });
  AppStorage.applyThemeSettingsSnapshot(
    {
      family: 'oled',
      mode: 'light',
      presetId: userLight.id,
      customThemes: [userLight],
    },
    true
  );
  initThemeFromStorage(AppStorage);
  assert.strictEqual(UnistylesRuntime.themeName, 'light');
  assert.strictEqual(UnistylesRuntime.colorScheme, 'light');
  assert.strictEqual(lightTheme.colors.primary, '#92400E');
  assert.strictEqual(lightTheme.colors.background, '#FEF3C7');

  // Removing active user theme remotely falls back cleanly to oled/light
  AppStorage.applyThemeSettingsSnapshot(
    {
      family: 'oled',
      mode: 'light',
      presetId: userLight.id,
      customThemes: [],
    },
    true
  );
  initThemeFromStorage(AppStorage);
  assert.strictEqual(UnistylesRuntime.themeName, 'light');
  assert.strictEqual(AppStorage.getThemePresetId(), undefined);
  assert.strictEqual(lightTheme.colors.primary, DEFAULT_LIGHT_COLORS.primary);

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
  AppStorage.saveSettings({ themeFamily: 'default', themePresetId: 'nord-dark' }, true);
  initThemeFromStorage(AppStorage);
  assert.strictEqual(UnistylesRuntime.themeName, 'oled');
  assert.strictEqual(UnistylesRuntime.colorScheme, 'dark');
  assert.strictEqual(oledTheme.colors.primary, '#88C0D0');
  assert.strictEqual(oledTheme.colors.background, '#12161D');

  // Cleanup back to pure OLED dark
  AppStorage.resetCustomColors('custom');
  AppStorage.saveCustomThemes([], true);
  AppStorage.setThemePresetId(null);
  AppStorage.saveSettings({ themeFamily: 'default', themeMode: 'oled', customMode: 'dark' }, true);
  AppStorage.clearPendingSyncMutations();
  applyThemeFamily('default', 'dark');
  console.log('✓ JSON single/flat/dual & customThemes runtime restoration OK');
}

// 8. Always-Visible Gallery, Conditional Studio, Sticky Preview & ConfirmModal Guards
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
  assert(
    unistylesSrc.includes('createCustomTheme') && unistylesSrc.includes('deleteCustomTheme'),
    'ThemeProvider deve esporre CRUD completo per customThemes'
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
  assert(cardSrc.includes('TEMI AGGIUNTIVI CREATI'), 'Sezione temi aggiuntivi mancante');
  assert(cardSrc.includes('+ NUOVO TEMA'), 'Pulsante + NUOVO TEMA mancante');
  assert(cardSrc.includes('ConfirmModal'), 'Eliminazione tema deve usare ConfirmModal');
  assert(!cardSrc.includes('Alert.alert'), 'Vietato Alert.alert in ThemeSettingsCard');

  const studioSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/components/settings/CustomThemeStudio.tsx'),
    'utf-8'
  );
  assert(studioSrc.includes('CHIUDI STUDIO'), 'CustomThemeStudio deve avere pulsante CHIUDI STUDIO');
  assert(!studioSrc.includes('Alert.alert'), 'Vietato Alert.alert in CustomThemeStudio');

  const jsonModalSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/components/settings/JsonPaletteModal.tsx'),
    'utf-8'
  );
  assert(jsonModalSrc.includes('parseThemePaletteJson'), 'JsonPaletteModal deve usare parseThemePaletteJson');
  assert(jsonModalSrc.includes('serializeThemePaletteJson'), 'JsonPaletteModal deve usare serializeThemePaletteJson');
  assert(jsonModalSrc.includes('DUAL-MODE'), 'JsonPaletteModal deve supportare export/import dual-mode');

  const appearanceSrc = fs.readFileSync(
    path.resolve(__dirname, '../app/settings/appearance.tsx'),
    'utf-8'
  );
  assert(appearanceSrc.includes('isStudioVisible'), 'appearance.tsx deve rendere CustomThemeStudio condizionale');
  assert(appearanceSrc.includes('stickyHeaderIndices={[0]}'), 'Preview deve essere sticky su smartphone');
  assert(appearanceSrc.includes('wideStickyPreviewCol'), 'Preview deve restare fissa anche su tablet landscape');
  assert(appearanceSrc.includes('CreateCustomThemeModal'), 'appearance.tsx deve montare CreateCustomThemeModal');
  assert(appearanceSrc.includes('navBarMode'), 'navBarMode locale Android deve restare in appearance.tsx');

  console.log('✓ Gallery, conditional studio, sticky preview & ConfirmModal guards OK');
}

console.log('\n🎉 TUTTI I TEST CUSTOM THEME STUDIO SUPERATI!\n');
