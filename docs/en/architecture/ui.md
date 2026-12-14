# UI Architecture

The JMFM UI layer lives in `src/web` (React DOM + CSS) inside the Capacitor WebView, fully separated from the business core `src/core`. The UI consumes business capabilities through three entry points only: `ApiClient`, `DownloadService` and `Settings`. It never touches networking, crypto or file logic directly.

## Layering

```mermaid
flowchart TB
    subgraph ui [UI Layer src/web]
        app["App (tab switching)"]
        screens["Screens"]
        stores["Stores (zustand)"]
        components["Components"]
        styles["Styles (CSS)"]
        assets["Assets"]
        app --> screens
        screens --> stores
        screens --> components
        screens --> styles
        components --> styles
        components --> assets
    end

    subgraph core [Business Core src/core]
        api["ApiClient"]
        dl["DownloadService"]
        settings["data/settings"]
    end

    stores --> settings
    screens --> api
    screens --> dl
    stores --> api
```

- **App**: lightweight state-based tab switching hosting the 4 main screens (no routing library).
- **Screens**: page-level components in `src/web/features/<feature>/index.tsx`, responsible only for composition and event dispatch, with no business implementation.
- **Stores**: zustand stores for UI state, bridging the core services.
- **Components**: primitives live in `src/web/ui/` (each directory has `index.tsx` + a matching `.module.css`); anything shared by ≥2 features moves up to `src/web/shared/`.
- **Styles**: component styles are colocated `*.module.css` files; the only global CSS is `styles/fonts.css` and `styles/shell.css` (25 contract classes + tabbar).
- **Assets**: icons (Iconify SVG) and fonts (Alimama / BebasNeue) are stored centrally.
- **i18n**: every user-visible string goes through `t(key)`; the dictionary is `src/web/i18n/zh-CN.ts`.

## Navigation

```mermaid
flowchart LR
    root["App"]
    root --> home["Home Daily"]
    root --> lib["Library"]
    root --> tasks["Tasks"]
    root --> settings["Settings"]
    lib -.-> reader["Reader"]
```

### Page table

| Name | Component | Description |
| --- | --- | --- |
| `Home` | `HomeScreen` | daily recommendation feed |
| `Library` | `LibraryScreen` | local library + search + category filters (all / favorite / downloaded / recent) |
| `Tasks` | `TasksScreen` | download queue and progress (serialized) |
| `Settings` | `SettingsScreen` | app settings |
| `Reader` | `ReaderScreen` | reader: direct image reading |

## Screen responsibilities

- **Home**: sections top to bottom are topbar (brand + search) → hero (weekly spotlight) → continue reading → daily grid → popularity Top 8 → recent updates (relative time) → category chips. Everything derives from existing stores, no new endpoints: the hero is the highest `likesCount` pick, the ranking reuses `useBrowseStore.hot`, and updates are `useDailyStore.albums` sorted by `updateAt`. Picks still come from `buildRecommendations` (whitelist → favorite tags → time-tiered fill) and stay cached per day with dismiss / refresh.
- **Library**: lists downloaded albums with search and four category filters (all / favorite / downloaded / recent); supports favorite, delete and open. Delete uses `ConfirmDialog`. Search uses `shared/SearchBar` (capsule) and is geometry-identical to the tasks ID field, sitting `--space-3` below the header.
- **Tasks**: tasks render in status groups — active, paused/failed, and completed (last group collapsed by default). Each card is a 44×58 cover thumbnail, title, status pill, percentage, progress track and `n/m pages · c/t chapters · speed/ETA`; the primary button follows state (pause / resume / retry), while details, copy-ID and delete live behind a "more" `ui/Sheet`. Speed is an EMA (0.35 weight) over `updateProgress` timestamps and decays to zero after 4s, so the readout does not jitter per page. Concurrency is driven into `queue.ts` by the `autoDownloadBudget()` device tier; "resume all" calls `resumeAllTasks()` so tasks genuinely re-enqueue, "pause all" clears the pending queue and drops the foreground-service notification; done tasks collapse away after 3s via a Web Animations height animation. The list persists to `jmf.download.tasks` (a `STORAGE_VERSION` envelope) and `running`/`pending` are downgraded to `paused` on startup.
- **Reader**: direct image reading (`image-reader.tsx` + `image-loader.ts`): scroll window ±1/+3, horizontal three-slide track; `is-ready` class writes are batched inside `requestAnimationFrame` so a scroll that lands several pages at once does not interleave with layout. `ReaderScreen` is lazy-loaded via `React.lazy`.
- **Settings**: six `ui/ListGroup` cards (`01` display / `02` download / `03` network / `04` background / `05` content filter / `06` general) with a sticky chip index bar that anchor-scrolls to each card via the `ListGroup` `id` prop. **04 Background** holds the background-download toggle and the battery-optimization exemption entry; **06 General → Repair files** scans and backfills missing pages and covers with an always-visible progress bar and queue hint (survives tab switches); **Check for updates** download progress lives in `useUpdateStore`, so it stays visible after leaving and returning.

## Tab keep-alive

- Every visited tab stays mounted (`useTabKeepAlive`); the first visit is pre-mounted during idle time via `requestIdleCallback`, moving the mount cost out of the switch animation.
- Inactive panes use `hidden` + `inert` + `visibility:hidden` and remain in the render tree — **never `display:none`**, which makes the WebView drop decoded cover bitmaps and re-decode the whole screen (the white flash) on the next switch.
- Scroll offsets are recorded per pane and restored when the tab becomes active again.

## Cover preload

```mermaid
flowchart LR
    app[App mount] --> sub[subscribe library/daily/browse]
    sub --> preload[preloadCovers]
    preload --> uri[resolveCoverSrc cache]
    uri --> decode[Image decode]
    decode --> hook[useCoverSrc peek]
    hook --> card[AlbumCard]
```

- `src/web/library/coverCache.ts`: local SAF/Documents URI cache + inflight dedupe + `preloadCovers`.
- Remote covers (`https://cdn.../media/albums/{id}_3x4.jpg`) go straight to `<img>`: the CDN returns `max-age: 1y`, so the browser HTTP cache is already sufficient and a blob layer would only add a second first-load fetch.
- App start warms the first 8 covers of library / daily / hot, plus one more pass when the library tab activates (a cache hit costs nothing). Remote covers therefore skip `<img loading="lazy">` — artwork inside a kept-alive pane must stay hot.

## Library repair

```mermaid
flowchart TD
    scan[scanLibraryRepair] --> c1{metadata ok}
    c1 -->|no| need[needsRepair]
    c1 -->|yes| c2{pages count and format}
    c2 -->|no| need
    c2 -->|yes| c3{cover on disk}
    c3 -->|no| need
    c3 -->|yes| ok[compliant]
    need --> del[delete dirs]
    del --> queue[re-queue download]
```

## State management

| Store | Responsibility |
| --- | --- |
| `useSettingsStore` | wraps `data/settings` load and persistence (Capacitor Preferences / localStorage) |
| `useDownloadStore` | download task set and progress (pending / running / paused / done / error) |
| `useLibraryStore` | locally downloaded albums (`LibraryItem`, with `pagesDir` / `coverPath`), favorite / recent / delete |
| `useDailyStore` | today's recommendation pool, dismiss, refresh; fetching lives in `library/dailyFetch.ts` |
| `useBrowseStore` | category tree plus weekly hot (`hot` / `loadHot`), shared by Home and Discover |
| `useBrowseFeedStore` | Discover paginated cache keyed by `category\|order`, merged via `library/pagedFeed.ts` |
| `useSearchStore` | search result pagination, reusing the same `pagedFeed` slice shape |

### Paging and skeletons

- Page merging (append / dedupe / end / LRU cache) is centralized in `src/web/library/pagedFeed.ts`; `browseFeed` and `search` keep only their API differences.
- **Stale-while-revalidate**: switching category/order with no cache for the new key keeps rendering the previous list and shows a thin progress bar (`.nav-scroll.is-switching`) instead of flashing `EmptyState`.
- **Infinite-scroll gating**: `useInfiniteScroll` fires once per visibility and re-arms only after the request settles (`disabled` back to false), so it cannot pile up pages while loading.
- **Skeletons**: `src/web/shared/Skeletons.tsx` + `skeletons.module.css` provide six-card grid, list row, hot rail, and category tile placeholders. They replace `app-empty` while loading, and `app-empty--fixed` reserves 240px so the page never collapses.

## Interaction constraints

- `ListTile` renders a `<div role="group">` root when `isInput`, `isToggle`, or `trailing` is a ReactNode; only fully clickable rows use `<button>`. This prevents `<button>` inside `<button>`.
- Store selectors that return arrays or objects need `useShallow` (or a boolean projection); otherwise React 19 treats `getSnapshot` as unstable and loops forever.
- **Tab keep-alive**: `useTabKeepAlive` mounts a tab on first visit and keeps it; inactive panes are `hidden` and restore their `.app-screen` `scrollTop` on return. Library still mounts lazily to avoid an eager disk scan.
- **Edge swipe back**: `useEdgeSwipeBack` arms only while an overlay exists; a touch starting within 28px of the left edge that travels past 64px horizontally pops the stack. Drag writes `.nav-layer` transform directly and releases into `is-closing`.
- **Hide-on-scroll**: `useHideOnScroll` listens in the capture phase for `.app-screen` scrolls and hides the tabbar plus home topbar after 24px downward (`.chrome-hidden`), restoring on upward scroll or when back at the top.
- **Pull-to-refresh**: `usePullToRefresh` runs only for coarse pointers, requires the scroller at the top and an 80px pull; Home refreshes picks plus the hot rail. Only non-`.sticky-chrome` children of `.app-screen` are translated (`--pull-y`), so the search bar stays sticky; `touchmove` writes are rAF-coalesced and go non-passive only while a pull is tracked to suppress native overscroll.

## Style system

`src/web/theme/index.css` has two layers: **primitives** (`--c-ink-*` graphite ramp, `--c-ember-*`, `--c-jade/amber/rose`, `--c-tint-*`) and **semantic** roles (`--surface-*`, `--ink-*`, `--accent-*`, `--cover-*`, `--color-edge(-strong)`, `--hairline`, `--scrim(-weak)`, `--radius-*`, `--shadow-1/2/3`, `--grad-hairline`, `--dur-*`, `--ease-*`).

- **Dark first**: `:root` is the dark semantic set; `[data-theme='light']` only rebinds primitives/aliases, component selectors never change. `src/data/settings.ts` defaults to `theme: 'dark'`.
- Component CSS references semantic tokens only; no raw hex or `rgba()`. Covers use `--cover-tint-1..6` with `--cover-scrim` / `--cover-scrim-full` gradients.
- Component styles live in `*.module.css` next to the component, enforced by `scripts/check-tokens.ts`: raw colors, non-token `padding/margin/gap`, and `calc(var(--z-*) ± N)` fail the build; `/* token-ignore: reason */` allowlists an exception.
- The only global CSS is `styles/fonts.css` (`@font-face`) and `styles/shell.css`; the latter may only contain classes touched by JS: `.app`, `.app-content`, `.app-screen`, `.app-tabbar`, `.app-empty(-fixed)`, `.sticky-chrome`, `.tab-pane(-inner)`, `.tab-item`, `.tab-icon`, `.tab-label`, `.nav-layer`, `.nav-screen`, `.nav-scroll`, `.chrome-hidden`, `.is-pulling`, `.is-search-locked`, `.keyboard-open`, `.is-active`, `.is-covered`, `.is-closing`, `.is-search`, `.is-switching`, `.nav-open`, validated by `scripts/check-ui.ts`.
- `--ease-emphasized` plus the `--dur-*` steps drive nav, tab and card motion; `prefers-reduced-motion` collapses every `--dur-*` to `1ms` so new motion inherits it automatically.

### Motion language

One rule: **travel is `transform`, fade is `opacity`/color**. Do not animate `width`/`height`/`top`/`left` (the only exceptions are the ProgressBar fill and the Segmented indicator width — both are absolutely positioned single boxes). All timing comes from tokens.

| Interaction | Motion | Tokens |
| --- | --- | --- |
| Tab switch (pane enter) | 6px up + fade; `data-enter` only on the newly active pane, never on cold start | `--dur-base` / `--ease-out` |
| In-screen content swap | 4px up + fade; remount via `ContentSwap` / status key | `--dur-quick` / `--ease-out` |
| Nav push/pop | Full-screen slide; key by entry so detail→detail replays | `--dur-slow` / `--dur-snappy` |
| Segmented indicator | Shared pill `translate3d`; no slide-from-zero on mount | `--dur-pop` / `--ease-emphasized` |
| Switch / Checkbox / Radio | Knob `transform`; tick/dot `tick-in` | `--dur-base`·`--dur-fast` |
| Button / IconButton / Fab press | Edge/fill + light scale; tab buttons stay flat | `--dur-fast` |

Deliberately not animated: tab-button scale, per-card grid stagger, pull-to-refresh path, scroll-path shadows/filters.

### Forge design language

The UI follows the industrial dark language of the [Uiverse Forge UI Kit](https://uiverse.io/ui-kits/forge); every token and primitive appearance was rewritten. Five rules: **graphite ground, ember ignition, hard edges, right angles, monospace labels.**

| Aspect | Rule |
| --- | --- |
| Canvas | `--c-ink-850 #0b0b0c` canvas, `--c-ink-800 #1b1b1e` cards, `--c-ink-550 #2f2f34` strong edge |
| Accent | `--c-ember-500 #f65a1a` only for emphasis and active states; `--c-ember-halo rgba(246,90,26,.24)` fills the focus ring |
| Radii | `--radius-sm 2px` (checkbox/badge), `--radius-md 4px` (button/input/card), `--radius-lg 6px` (overlays); `--radius-pill` is avatar and red dot only |
| Edges | 1px `--color-edge`; depth comes from `--shadow-1/2/3` as `inset 0 1px 0 rgba(255,255,255,.03)` plus a very light drop, not soft shadows |
| Labels | `--font-label` (mono) + `--text-label 11px` + `--tracking-label .12em` + uppercase for section headers, component meta and status pills |
| Indexing | `01` / `02` as layout index: `Card` spec header, `SectionHeader.index`, `ListGroup.index`, home hero bar |
| Focus | `--focus-ring: 0 0 0 2px var(--c-ember-halo)`; pressed states swap edge/fill only, never `scale()` |
| Contrast | Raw ember reads only 3.0:1 on the light canvas, so `--accent-text` (`#b83c0a` in light) carries ember text; anything sitting on an ember fill uses `--accent-contrast` (dark ink, 5.6:1) instead of flipping to white; cover chrome uses `--scrim-chrome` + `--ink-on-cover` rather than the 35% `--scrim-weak` |
| Touch | Cover corners render at 32px and checkboxes at 18px, both padded to a 44px hit area with `::after`, so visual scale stays on spec |

**Mapping the 8 Forge prototypes onto components**

| Prototype | Implementation |
| --- | --- |
| Forge Primary Action Button | `ui/Button`: 40px tall, uppercase, `primary` ember fill / `secondary` transparent with 1px edge / `danger` ember-red edge |
| Pipeline Input Field | `ui/Input` + `ui/Select`: slate fill with 1px edge, focus flips to ember edge plus halo |
| Ember Checkbox | `ui/Checkbox`: 18px, 2px radius, `clip-path` tick; `ui/Radio` squares its indicator to match |
| Auto-Build Toggle | `ui/Switch`: 40×22 capsule, ember track when on, ink thumb |
| Spec Panel Card | `ui/Card`: optional `index` / `title` / `status`, hairline header bar with an index chip |
| Console Tab Row | `ui/Tabs` (`underline`) + `ui/Segmented` + bottom tabbar: mono uppercase with a 2px ember underline |
| Ember Pulse Loader | `ui/Spinner`: five staggered vertical bars, static under `prefers-reduced-motion` |
| Mono Pagination | 22–28px square chips (`ui/Chip` / `ui/Badge`), ember fill when active |

The light theme is a second value set for the same token names (`#f7f6f4` canvas, `#ffffff` cards, `#e2e0dc` edges) with ember unchanged, so no component selector needed a fork.

### UI kit `src/web/ui/`

33 primitives, each directory `index.tsx` + matching `.module.css`, all re-exported from `src/web/ui/index.ts`. Components never read stores and size themselves with `--control-*`.

| Group | Components |
| --- | --- |
| Actions | `Button` (primary / secondary / ghost / danger × sm / md / lg), `IconButton` (`label` required), `Fab` |
| Inputs | `Input` (default / capsule / flat / borderless), `Switch`, `Checkbox`, `RadioGroup`, `Slider`, `Select`, `DatePicker` |
| Display | `Card` (optional spec header `index`/`title`/`status`), `ListGroup` (optional `index`), `ListTile` (card / plain), `SectionHeader` (optional `index`), `Chip` + `ChipRow`, `Segmented`, `Tabs` + `AnimatedTabs` (`TabItem.index`), `Badge` + `RedDot`, `Avatar`, `Divider`, `Spinner` (Ember Pulse), `ProgressBar` (2px track), `Skeleton` + `SkeletonText`, `EmptyState`, `AutoWidthText`, `ReadMoreText` |
| Overlays | `NavBar`, `Sheet`, `Dialog`, `ConfirmDialog`, `ToastHost` + `showToast`, `Tooltip`, `ImagePreview` |

### Settings groups

Settings use one grouped-card pattern: `ui/ListGroup` renders a `--surface-card` card (`--radius-md`, `--shadow-1`, `overflow: hidden`) whose adjacent children pick up a `1px` hairline separator (`.card > * + *`). The caption is `--text-xs` / `--ink-tertiary` and an optional `hint` sits under the card.

- Rows inside a card are always `ListTile variant="plain"`: no own surface or shadow, and the pressed state uses `--surface-sunken` instead of a scale transform.
- Work blocks such as `.progress` are direct children too, so they inherit the separator and the `--space-4` inset.
- Groups: display / download / network / content filter / general, each numbered (`01`–`05`) via `ListGroup.index`. `ConfirmDialog` renders outside `ListGroup` (same fragment) so `overflow: hidden` cannot clip it.
- Download group holds the download path and a read-only "albums at once" readout. The number comes from the `autoDownloadBudget()` device tier and is not user-editable, so a low-end phone cannot be pushed into 3 parallel albums.

### Single input source

`ui/Input` is the only field base; all four variants share the Forge field look (`--surface-card` fill, 1px `--color-edge`, `--radius-md`, ember edge + halo on focus): `default`, `capsule` (legacy name, now shaped like `default`), `flat` (`--surface-sunken`, `--control-xl` tall, used by nav bars and the home top bar) and `borderless`.

- `shared/SearchBar` no longer owns input metrics; it composes `ui/Input` — `default` maps to `capsule`, `nav` / `home` map to `flat` — and only supplies host layout plus the home expanded outline.
- The library search field and the tasks ID field are therefore identical (same `--control-2xl` height, 4px radius, `--space-4` inset), and both sit `--space-3` below their section header (`SectionHeader`'s `--space-2` bottom plus the page container's `--space-3` top).
- `Input` forwards its ref to the native `<input>`; `focusRing={false}` lets a caller draw its own focus affordance.

### Release notes rendering

Both the `version.json` `notes` field and the GitHub release body are author-written Markdown; dumping them into a dialog shows `##`, `-` and `**` as literal text.

- `parseNotes` in `features/update/notes.ts` flattens the text into `heading` / `bullet` / `text` blocks: heading hashes, list markers, inline emphasis and link syntax are stripped, code fences are skipped, and blockquotes plus indented sub-bullets collapse to the same level (GitHub's nested lists stay readable).
- `features/update/ReleaseNotes.tsx` renders them: a `--surface-sunken` panel with an "update notes" caption, `--ink-primary` heading blocks and dotted bullet rows; the panel caps at `32vh` with its own scroll and `overscroll-behavior: contain`.
- `UpdatePrompt` and the settings "check for updates" `ConfirmDialog` share the component, so `ConfirmDialog`'s `message` is now a `ReactNode` and no longer forces `white-space: pre-wrap`.
- The version line keeps only "current vA → latest vB"; package size, cache notice and mirror switching collapse into one metadata row instead of mixing with the notes.

### Card system

`Poster` (`shared/Poster.tsx` + `poster.module.css`) is the single cover base: `useCoverSrc` lookup, fade-in, title-fragment fallback, `--cover-tint-*` backdrop, optional scrim and badge layer.

| Variant | Component | Shape |
| --- | --- | --- |
| `AlbumCard` | grid card | 3:4 cover, scrim tags, corner actions, two-line title |
| `AlbumRow` | list row | 3:4 thumb, title/author/`meta`/stats, optional download or chevron |
| `HomeHero` | home spotlight | full-bleed crop, bottom gradient, title and meta |
| `RankItem` | popularity list | rank number, 1:1 thumb, title/author, likes |
| `ContinueCard` | resume rail | thumb, title, progress bar |

### Icons

- Source: [Iconify Material Symbols](https://icon-sets.iconify.design/material-symbols/), stored as SVG files in `src/web/assets/icons/`.
- **Uniqueness**: one file per semantic, no copy-and-rename, no duplicate `path d`; grep for references before deleting.
- `scripts/gen-icons.ts` generates `src/web/generated/icons.ts` (an SVG string map); `scripts/check-icons.ts` enforces naming, duplicate paths, generated drift, unknown and unused references.
- The `Icon` component renders them inline with `dangerouslySetInnerHTML`; icons use `currentColor`, so the color comes from surrounding CSS.
- Tab icons: `home`, `auto-stories`, `download`, `settings`.

### Fonts

| File | fontFamily | Usage |
| --- | --- | --- |
| `AlimamaShuHeiTi-Bold.woff2` | `Alimama ShuHeiTi` | Chinese titles, branding |
| `Nagino.woff2` | `Nagino` | Japanese titles |
| `BebasNeue.woff2` | `Bebas Neue` | Latin and numerals, display type |

- Source fonts live in `src/web/assets/fonts/` (all woff2, converted/slimmed from otf/ttf).
- Display faces are subsetted: `bun run fonts:subset` (needs `pyftsubset`) trims `nagino` to ASCII + punctuation + kana + JIS X 0208 level 1 and `Alimama` to ASCII + punctuation + GB2312 level 1; the untouched originals stay in `fonts/source/` (unreferenced) and missing glyphs fall back to `--font-body`.
- `src/web/styles/fonts.css` registers them via `@font-face`; Bun build bundles them automatically.

## Directory layout

```
src/web/
  assets/
    fonts/                # Alimama / BebasNeue / Nagino (woff2)
    icons/                # Iconify SVG
  features/
    home/                 # HomeScreen / HomeHero / HomeSearch / ContinueReading / RankList / UpdateList
    library/              # LibraryScreen + module.css
    tasks/                # TasksScreen + module.css
    settings/             # index.tsx + sections/{General,Download,Filter,Maintenance}Section + useLibraryRepair
    detail/               # DetailHero / DetailMeta / DetailSections
    discover/             # DiscoverScreen
    search/               # SearchScreen
    reader/               # ReaderScreen / ReaderToolbar / ReaderStatus
    update/               # UpdatePrompt / ReleaseNotes / notes (release-note parser)
    errors/               # AppErrorBoundary (render errors + unhandled rejections)
  shared/                 # Icon / Poster / AlbumCard / AlbumRow / AlbumListSection / SearchBar / Skeletons / ListFooter
  ui/                     # 33 primitives, index.tsx + matching module.css
  download/               # createDownloadRuntime / safRuntime / taskCleanup
  generated/              # icons.ts (generated)
  hooks/                  # useAppUpdate / useDownloadTask / useCoverSrc / useKeyboardVisibility / ...
  i18n/                   # zh-CN.ts dictionary + t(key, params)
  library/                # saveToLibrary / coverCache / repairLibrary / discoverLibrary / daily / tags / uid
  reader/                 # image-doc / image-loader / image-reader (+ engine.css)
  stores/                 # zustand stores (incl. storage-version.ts)
  styles/                 # fonts.css / shell.css
  theme/                  # Forge tokens (CSS variables)
  util/                   # cacheRegistry (cache invalidation registry)
  App.tsx                 # tab switching + cover warm + lazy Reader + UpdatePrompt
  main.tsx                # createRoot entry, wrapped in AppErrorBoundary
  index.html              # WebView host page
```

## Build & run

```bash
bun run build            # bun build → dist/
bunx cap sync android    # sync web assets into the native project
bunx cap run android     # build and run on a connected device
bash scripts/dev-android.sh   # one shot: build → sync → run (device first)
bun run apk              # one shot debug APK → dist-apk/
```
