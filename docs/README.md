# 📱 Documentazione Ufficiale — Kuro Mobile

Benvenuto nella documentazione tecnica ufficiale di **Kuro Mobile**, l'applicazione Android touch-first concepita per lo streaming anime ad altissime prestazioni, con consumi minimi sui display AMOLED e un'esperienza utente moderna e reattiva.

---

## 🗺️ Mappa della Documentazione

| Documento | Descrizione |
|---|---|
| [**Architettura del Progetto**](./ARCHITECTURE.md) | Struttura modulare del codebase, Expo Router v58, data fetching con TanStack Query v5, MMKV storage sincrono, scraper Hermes-safe, sistema download SAF con visione offline e sincronizzazione self-hosted KuroSync con TV pairing. |
| [**Video Player Mobile**](./VIDEO_PLAYER.md) | Gesture touch avanzate, OSD immersivo, PiP senza zombie playback, anteprima live dei frame video reali a 60 FPS, carosello puntate FlashList, commenti in-player con Mini-PiP trascinabile/ridimensionabile e AniSkip. |
| [**Temi & Design System**](./THEMES_AND_STYLING.md) | Filosofia OLED `#000000`, Galleria Temi Unificata (4 core + 12 preset sempre visibili), Custom Theme Studio a 19 token con pad SV/Hue/Alpha, JSON compatibile Desktop, anteprima sticky WCAG, contrasto YIQ e regole touch target $\ge 44$dp. |
| [**Integrazione MyAnimeList**](./MAL.md) | Client ufficiale MAL API v2 con OAuth 2.0 PKCE, liste *Watching* / *Plan to Watch* / *Completed*, auto-sync configurabile (`off` / `episodes` / `completed_only`), soglia *Watching* (`1–24`), isolamento per profilo KuroSync e sincronizzazione auth-only (`malAuth`). |
| [**Pipeline di Release & OTA**](./OTA_AND_RELEASES.md) | Architettura Cloudflare Worker, storage R2, manifest `/mobile/manifest.json`, updater automatico in-app e backup cifrati AES-256. |
| [**Regole & Standard (AGENTS.md)**](../AGENTS.md) | Standard architetturali tassativi, divieti TV/D-Pad, convenzioni touch native e checklist di verifica pre-commit. |

---

## 🚀 Guida Rapida di Sviluppo

### Prerequisiti
- **Node.js**: versione $\ge 20$ (testato con successo su Node v26)
- **Expo CLI**: Expo SDK 58
- **Android SDK**: Build-Tools e Platform-Tools per test su dispositivo o emulatore

### Comandi Principali

```bash
# Avvio ambiente di sviluppo con Metro bundler
npm run start

# Esecuzione completa dei test principali (`tsc` + 44 stadi + Extra)
npm test

# Suite dedicate
node --experimental-strip-types --loader ./tests/test-loader.mjs tests/custom-theme-studio.test.ts
node --experimental-strip-types --loader ./tests/test-loader.mjs tests/comments-verification.test.ts
node --experimental-strip-types --loader ./tests/test-loader.mjs tests/notifications-verification.test.ts
node --experimental-strip-types --loader ./tests/test-loader.mjs tests/r2-cleanup-verification.test.ts
node --experimental-strip-types --loader ./tests/test-loader.mjs tests/mal-verification.test.ts

# Controllo tipi TypeScript
npm run typecheck

# Esportazione bundle Android di produzione (verifica Hermes)
npx expo export --platform android

# Compilazione ed esecuzione su dispositivo Android collegato
npm run android
```

---

## 🎯 Punti Chiave del Progetto

1. **Zero Scorie TV**: Nessun pacchetto di spatial navigation (`react-tv-space-navigation`, `@bam.tech/lrud`) o listener remoti; il layout è progettato esclusivamente per schermi touch da $5.5''$ a $7''$.
2. **Virtualizzazione Obbligatoria**: Tutte le liste (Home, Esplora, Dettaglio Episodi, Preferiti, Cronologia) impiegano `@shopify/flash-list` per garantire 60/120 FPS costanti.
3. **Nero Assoluto OLED**: Background `#000000` nativo su tutti i componenti per massimizzare il risparmio energetico sui display OLED/AMOLED.
4. **Hermes Runtime Safe**: Parsing HTML basato su `cheerio/slim` con `htmlparser2`, privo di dipendenze dalla libreria standard di Node (`node:stream`, `node:buffer`).
