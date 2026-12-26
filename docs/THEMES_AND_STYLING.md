# 🎨 Temi, Design System & Linee Guida Stilistiche

Kuro Mobile è progettato attorno alla filosofia del **Nero Assoluto OLED (`#000000`)** e su standard visivi coerenti con l'identità dell'ecosistema Kuro.

---

## 🖤 Filosofia OLED Puro (`#000000`)

Sui display moderni OLED, AMOLED e Super AMOLED, i pixel neri (`#000000`) sono fisicamente spenti:
1. **Risparmio Energetico**: Riduzione drastica del consumo di batteria durante la navigazione nei cataloghi e la riproduzione video.
2. **Contrasto Infinito**: I colori primari brillanti risaltano con nitidezza assoluta.
3. **Divieto di Grigi Scuri come Background Base**: Lo sfondo principale dell'app (`colors.background`) deve essere sempre rigorosamente `#000000`. I toni grigi (`#171717`, `#262626`) sono riservati esclusivamente a card, separatori e superfici sopraelevate.

---

## 🌈 Galleria Temi Unificata (4 Core + 12 Preset + Custom)

Il sistema temi ([`src/theme/unistyles.ts`](../src/theme/unistyles.ts), [`src/theme/colorUtils.ts`](../src/theme/colorUtils.ts), [`src/theme/customPresets.ts`](../src/theme/customPresets.ts)) offre **14 card tema sempre visibili** più la card **`PERSONALIZZATO`**:

### Temi Core (dual-mode Dark / Light)
| Tema | ID | Primario Dark | Primario Light | Icona SVG | Note |
|---|---|---|---|---|---|
| **OLED Puro** | `oled` | `#E50914` | `#E50914` | `theme-oled.svg` | Sfondo `#000000` / `#FFFFFF` |
| **Pikachu** | `pikachu` | `#FAD61D` | `#F62D14` | `theme-pikachu.svg` | Ispirato all'estetica Pokémon |
| **Orchidea** | `orchid` | `#E941FB` | `#9334C2` | `theme-orchid.svg` | Toni magenta / viola |
| **Rainbow** | `rainbow` | `#73FEC8` | `#FB6EFF` | `theme-rainbow.svg` | Palette pastello ad alto contrasto |

### Preset Curati (12 varianti)
- **2 Coppie Dual-Mode** (condividono slot nella galleria e si invertono al secondo tap o dal pulsante `MODALITÀ`):
  - **NORD** (`nord-dark`) ↔ **NORD CHIARO** (`nord-light`)
  - **SMERALDO** (`emerald`) ↔ **MENTA CHIARA** (`mint-daylight`)
- **6 Preset Solo Dark**: `TOKYO NIGHT`, `CATPPUCCIN`, `CYBERPUNK`, `DRACULA`, `GRUVBOX`, `TRAMONTO`
- **2 Preset Solo Light**: `CARTA CALDA`, `SAKURA`
- **Regola anti-fallback**: nessun preset viene mai nascosto in base alla modalità attiva. Quando è selezionato un preset single-mode, il secondo tap è un no-op silenzioso e il pulsante `MODALITÀ` mostra `SOLO DARK` / `SOLO LIGHT` disabilitato (nessun ritorno indesiderato al tema default `OLED`).

### Tema Personalizzato (`custom`) & Custom Theme Studio (19 Token)
- **Palette Dual-Mode Isolate**: salvate localmente in MMKV su `settings.customColors.custom.dark` e `settings.customColors.custom.light` (con fallback di migrazione da `settings.customColors.custom` per il solo `dark`, `settings.themePresetId` e `settings.customMode`; non sincronizzate su KuroSync).
- **4 Gruppi di Token (19 totali)**:
  - `ACCENTO` (6): `primary`, `primaryHover`, `accent`, `focusRing`, `focusCard`, `focusGlow` (alpha)
  - `SUPERFICI` (5): `background`, `card`, `surface`, `surfaceSubtle`, `overlay` (alpha)
  - `TESTI` (5): `text`, `textSecondary`, `textMuted`, `border`, `borderActive`
  - `STATI` (3): `success`, `warning`, `error`
- **Editor Colore Touch-Native (`ColorPickerPanel.tsx` / `ColorPickerBottomSheet.tsx`)**: pad 2D Saturation/Value, slider Hue (`0°–360°`) e Alpha (`0%–100%`) resi nativamente con `expo-linear-gradient`, input HEX/RGBA e R/G/B/A% IME-safe (`defaultValue` + `key`), `COPIA`/`INCOLLA` via `expo-clipboard`, 16 quick swatch e fino a 8 colori riutilizzabili dal tema attivo. Su tablet landscape lo Studio passa automaticamente al layout master-detail side-by-side.
- **Azioni Rapide & Portabilità JSON (`JsonPaletteModal.tsx`)**: `AUTO-DERIVA` (`deriveAccentTokens`), export/import JSON compatibile con **KuroTV Desktop** (`{ version: 1, mode, colors }` o mappa piatta) con sanitizzazione `sanitizeCustomThemeColors` e `RESET` protetto da `ConfirmModal` (che consuma live `theme.colors.overlay`).

Le icone SVG ufficiali risiedono in [`assets/icons/`](../assets/icons/) e vengono renderizzate ad alta risoluzione tramite `expo-image`.

---

## 👆 Regola dei Touch Targets Minimi ($\ge 44 \times 44$ dp)

Su smartphone Android con navigazione a gesture touch, elementi interattivi troppo piccoli causano frustrazione ed errori di tocco.

- **Altezza Minima**: Qualsiasi `Pressable`, pulsante o riga di lista deve avere una dimensione minima di **almeno 44 dp**.
- **Utilizzo di `hitSlop`**: Quando l'icona o il testo è graficamente compatto (es. un'icona da $20 \times 20$ dp), è obbligatorio applicare un margine di tocco virtuale:

```tsx
<Pressable
  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
  onPress={handleAction}
>
  <Ionicons name="heart" size={20} color={theme.colors.primary} />
</Pressable>
```

---

## 🔤 Tipografia Monospace & Caps Lock

Kuro Mobile adotta un'estetica hacker-friendly ad alto contrasto con font monospace e testi in stampatello maiuscolo:
1. **Font Monospace di Sistema**: `Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' })`.
2. **Stampatello Maiuscolo (Caps Lock)**: Tutti i titoli, etichette, pulsanti, chip e informazioni sono renderizzati con `textTransform: 'uppercase'`.
3. **Bottom Tabs Solo Icone**: I pulsanti della barra inferiore non mostrano testo (`tabBarShowLabel: false`), lasciando spazio ad icone touch centrate e minimali.

---

## ⚙️ Schermata Impostazioni & Apparenza (`app/settings/appearance.tsx`)

La schermata Impostazioni adotta un'architettura Hub & Spoke a 9 sotto-pagine; il reparto **Apparenza** è strutturato per controllo visivo immediato su smartphone:
- **Anteprima Live Sticky (`ThemeLivePreview.tsx`)**: miniatura dell'UI mobile (barra ricerca, poster card, `RIPRODUCI`, `LISTA`, chip semantici e mini bottom tab bar) + 3 badge di contrasto WCAG (`TESTO / SFONDO`, `TESTO / CARD`, `TESTO / CTA`). Su smartphone e tablet portrait resta fissata in alto (`stickyHeaderIndices={[0]}` in variante `compact`) durante lo scorrimento.
- **Galleria Temi Unificata (`ThemeSettingsCard.tsx`)**: barra `MODALITÀ` + `PERSONALIZZA COPIA` ancorata sopra la griglia responsiva (`2` colonne `< 380dp`, `3` smartphone standard, `4` tablet) con `borderWidth: 2` fisso e card `PERSONALIZZATO` tratteggiata a tutta larghezza.
- **Sincronizzazione Sistema Android**: `app/_layout.tsx` regola `StatusBar` e `NavigationBar` in base a `mode === 'light'` (anche sui temi `custom` chiari) e aggiorna `SystemUI.setBackgroundColorAsync(theme.colors.background)` per eliminare flash visivi.
- **Navbar di Sistema Android**: switch tra `NASCONDI (SWIPE)` e `SEMPRE VISIBILE`.
- **Sorgente**: Selezione immediata del dominio AnimeWorld tramite chip rapidi `.AC`, `.SO`, `.TV` o inserimento di un URL manuale completo.
- **Cronologia & Slider Retention**: Componente interattivo a 5 step (`OFF`, `30gg`, `60gg`, `90gg`, `ON`) per la conservazione dello storico con occultamento dinamico della tab e protezione rotta in `OFF` (`<Tabs.Protected guard={isHistoryEnabled}>`), abbinato al pulsante di svuotamento rapido della cronologia protetto da modale in-app a tema.
- **Informazioni & Changelog Scrollabile**: Dettagli su Nome, Stack, Package, Versione, Build e Architettura, accompagnati da un box del changelog scrollabile (`nestedScrollEnabled`, `maxHeight: 220`) per consultare le novità della versione corrente o in arrivo senza troncamenti.
- **Updater OTA Unificato**: Pulsante integrato in fondo alla sezione per verificare e scaricare gli aggiornamenti direttamente in-app, senza esporre URL di rete o utilizzare finestre di dialogo bloccanti.

---

## ⚡ Come Usare i Temi Dinamici (`useTheme()`)

I componenti React consumano il tema attivo tramite l'hook reattivo [`useTheme()`](../src/theme/unistyles.ts):

### Esempio di Utilizzo Corretto con Contrasto Dinamico

```tsx
import React from 'react';
import { StyleSheet, Text, View, Pressable } from 'react-native';
import { oledTheme, useTheme, getContrastTextColor } from '@/theme';

export const ActionCard = () => {
  // L'hook si aggiorna istantaneamente quando l'utente cambia tema
  const { theme } = useTheme();
  // Calcolo automatico testo chiaro/scuro in base alla luminanza YIQ dell'accento
  const textColor = getContrastTextColor(theme.colors.primary);

  return (
    <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
      <Text style={[styles.title, { color: theme.colors.text }]}>KURO MOBILE</Text>
      
      {/* Applicazione dinamica della tinta primaria con testo sempre leggibile */}
      <Pressable style={[styles.button, { backgroundColor: theme.colors.primary }]}>
        <Text style={[styles.buttonText, { color: textColor }]}>INIZIA LA VISIONE</Text>
      </Pressable>
    </View>
  );
};

// Gli stili statici non dipendenti dal colore primario usano oledTheme
const styles = StyleSheet.create({
  card: {
    backgroundColor: oledTheme.colors.surface,
    borderRadius: oledTheme.radius.md,
    padding: oledTheme.spacing.md,
    borderWidth: 1,
    borderColor: oledTheme.colors.border,
  },
    borderWidth: 1,
    borderColor: oledTheme.colors.border,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'monospace',
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  button: {
    height: oledTheme.spacing.minTouchTarget, // 44dp
    borderRadius: oledTheme.radius.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
    fontFamily: 'monospace',
    textTransform: 'uppercase',
  },
});
```

### Perché Questo Pattern Evita i Problemi di Stagnazione?
In precedenza, valutare i colori direttamente all'interno di `StyleSheet.create({ container: { backgroundColor: oledTheme.colors.primary } })` fissava la proprietà al valore iniziale del modulo senza consentire a React di recepire le modifiche.

Con `useTheme()` associato al clone di riferimento nel `ThemeProvider`, ogni tap sul selettore dei temi scatena il re-render immediato delle parti colorate (bottoni, barre di avanzamento, badge e icone selezionate).

---

## 💀 Linee Guida per Animazioni Skeleton & Stati di Caricamento OLED

Gli stati di caricamento adottano scheletri pulsanti invece di spinner o schermate nere:

1. **Colori & Contrasto per Display AMOLED**:
   - **Base Surface**: `#161616` (grigio scurissimo coordinato con lo sfondo `#000000`).
   - **Bordi Strutturali**: `#262626` (sottile bordo da 1dp per definire le sagome).
2. **Animazione Pulsante a 60/120 FPS**:
   - `Animated.timing` con oscillazione di opacità continua tra $0.35$ e $0.85$ (ciclo di 850ms).
   - Esecuzione vincolata al thread nativo (`useNativeDriver: true`) per non impattare né bloccare il thread JavaScript.
3. **Regola Zero Cumulative Layout Shift (CLS) & Gestione Risorse**:
   - È vietato l'uso di skeleton con dimensioni arbitrarie. Ogni componente skeleton (`AnimeCardSkeleton`, `HomeScreenSkeleton`, `ExploreScreenSkeleton`, `AnimeDetailScreenSkeleton`, `EpisodeItemSkeleton`, `PlayerSkeleton`) deve calcolare ed ereditare le dimensioni, i margini e i border radius identici a quelli della vista effettiva.
   - Tutti i cicli `Animated.loop` devono rilasciare le risorse e arrestare l'animazione allo smontaggio del componente (`useEffect` cleanup) e all'evento `onLoad` delle immagini, per evitare consumo di batteria e cicli CPU in background.
