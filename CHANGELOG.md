# Changelog

All notable updates and improvements to Rhyolite are listed here.

## [0.6.0] - 2027-01-02

### New Features
- **JSON Canvas (`.canvas`) Creator, Viewer & Editor:** Create, view, and edit Obsidian-compatible `.canvas` boards right inside Rhyolite. Supports text cards, Markdown note preview cards (with YAML properties collapsed by default), image cards, links, groups, color presets, directional arrows, drag-to-connect ports, resizing, Undo/Redo, and automatic fit-to-view on open.
- **Right-Click Canvas Context Menu:** Right-click anywhere on a canvas to add a card, note, link, or group directly at the cursor position (replacing the bottom creation dock).
- **Matching Canvas & Graph Control Rails:** Both Canvas and Graph now share the same Obsidian-style vertical top-right control rail (settings gear opening a floating `w-64` drawer, plus zoom in, reset zoom, fit to view, and zoom out). Canvas drawer adds **Snap to grid**, **Snap to objects**, **Read-only** lock, and live counts (**Cards**, **Connections**, **Zoom**).
- **Inline PDF Tabs:** Clicking a `.pdf` file in the File Tree now opens it inline in its own tab with **Open** and **Download** controls.
- **Settings Folder Picker Modal:** Added a searchable **Browse** modal to all 5 folder inputs in Settings (**Daily**, **Templates**, **Attachments**, **Quick capture target**, and **Ignored folders**).

### Improvements & Fixes
- **Auto-hide Inspector on Non-Note Views:** The right Inspector (and its header toggle) now hides automatically on Canvas, Calendar, Graph, and PDF tabs and restores cleanly when switching back to a Markdown note.
- **Local Graph Expand Scope:** Clicking the expand button in the Inspector's **Local Graph** panel now opens Graph View directly in **Local** scope.
- **Active Tree Highlight:** Clicking a `.canvas` or `.pdf` file now highlights that file in the File Tree (and Graph/Calendar clear the stale note highlight).
- **Canvas Note Scrolling & Frontmatter:** Scrolling inside a canvas note card no longer zooms the canvas simultaneously (use `Ctrl` + scroll to zoom). Fixed `parseFrontmatter` to only match YAML frontmatter at the very start of a document so mid-body `---` blocks are never rendered as duplicate Properties panels.
- **URL Sync:** Opening a `.canvas` or `.pdf` tab now updates the browser URL (`?canvas=...`, `?pdf=...`).

## [0.5.0] - 2027-01-02

### New Features
- **Saved Searches & Smarter Filters:** Save frequently used searches per vault under the **Search** tab, toggle **Match case** and **Whole word**, and filter notes by date with `before:YYYY-MM-DD` and `after:YYYY-MM-DD` operators. Backlinks in the Inspector can now expand to show surrounding context lines and line numbers.
- **Global Search & Replace:** Open the **Replace** modal from the Search panel to find and replace text across multiple notes with a per-line diff preview and selectable notes before applying.
- **Tag Rename & Merge:** Click the edit icon on any selected tag in the **Tags** panel to rename or merge `#old` into `#new` across YAML frontmatter and inline body text, with optional subtag updates, deduplication, and a preview before applying.
- **Template Variables & `/template` Picker:** Use `{{date}}`, `{{time}}`, `{{title}}`, `{{folder}}`, and custom `{{prompt:Field}}` placeholders inside templates. Type `/template` in the editor to open a searchable template picker that prompts for variable values before inserting.
- **Calendar Day Navigation:** Added **Previous day**, **Today**, and **Next day** controls to the selected day panel in Calendar view.
- **Inline PDF Viewer:** Embedded PDFs (`![[doc.pdf]]`) now render inline using the browser's built-in PDF viewer inside a framed card with **Expand / Compact** height toggle, **Open**, and **Download** actions (served inline only when requested with `?inline=1`).
- **Quick Capture:** Press `Ctrl+Shift+C` (or click the lightning icon in the top bar) to quickly append a thought or task with an optional timestamp to today's daily note or a custom inbox note configured under **Settings > Notes & Files**.
- **Collapsible Inline Properties:** Click the **Properties** header in Preview or Split view to collapse or expand frontmatter properties (with a count badge when collapsed and preference saved per device).
- **Editor & Attachment Extras:** Added **Typewriter mode** (**Settings > Editor**), collapsible Markdown headings in the editor gutter, clean **HTML-to-Markdown paste** (strips scripts and styles), automatic **SHA-256 attachment deduplication** on upload, and opt-in **PNG-to-WebP compression** for large pasted PNGs (**Settings > Notes & Files**).
- **Batch WebP Image Converter:** Added a **Convert Images to WebP** utility under **Settings > Maintenance** that converts existing `.png`, `.jpg`, and `.jpeg` attachments right in your browser (quality slider, max width option, preview with checkboxes, automatic skip if not smaller), rewrites note image links, and moves originals safely to Trash.
- **Redesigned Appearance Settings:** Split **Appearance** into 3 focused cards (**Color mode** inline with a clean `Contrast` icon, **Background surface** with 8 presets including **Slate**, **Midnight**, and **Plum** plus a custom hex picker, and **Accent color** with a custom hex picker). All custom theme colors are device-local.
- **Reindex Toast Notification:** Running **Reindex vault** now shows a confirmation toast with the indexed note count.

### Fixes
- **Themed CodeMirror Find/Replace Bar:** Styled the editor's built-in Find/Replace panel (`Ctrl+F` / `Ctrl+H`) to match Rhyolite's dark and light themes instead of displaying a bright white bar.

## [0.4.5] - 2027-01-02

### New Features
- **Vault Management Tab:** Upgraded Settings > **Vault** into a dedicated management view for the opened vault, featuring an active vault header card (managed/external badge, quick vault switcher when multiple vaults exist, and Reindex), **Vault Info** moved from Maintenance (with copyable path, folder count, last indexed timestamp, and backup link), **Vault nickname**, and multi-vault lifecycle actions (Rename, Close, Delete, New vault, Open folder).
- **Clearer Settings Scope Split:** Reorganized Settings sidebar groups into **This Device** (`Appearance`, `Shortcuts`), **Vault** with the active vault name pill (`Vault`, `Editor`, `Notes & Files`, `File Tree`, `Trash`, `Backup`, `Maintenance`), and **Access** (`Account & Security`). Moved **Default view mode** into **Appearance** so **Editor** is purely vault-synced, kept **Display name** under **Account & Security**, and made the footer reset button scope-aware (**Reset device defaults** / **Reset vault defaults**) with inline confirmation.
- **Graph View & Calendar Tabs:** Graph View and Calendar now open as first-class tabs alongside your notes, supporting drag-to-reorder, middle-click close, and a streamlined context menu.
- **Graph View Controls & Timelapse:** Replaced the crowded Graph toolbar with a collapsible Obsidian-style settings drawer featuring **Filters** (supports `path:`, `-path:"..."`, `tag:`, `-tag:`, tag picker, orphans, and hide daily notes), **Groups**, **Display** (directional arrows, text fade threshold, node size, link thickness), and live **Forces** sliders. Added **Animate** timelapse playback based on note modified dates, search focus-to-node, and `Ctrl`/`Cmd`-click to open nodes in a background tab.
- **Local Graph Panel:** Added a collapsible **Local Graph** mini-pane docked at the bottom of the right Inspector sidebar with depth (`1` to `3`), incoming/outgoing link toggles, hover tooltips, click-to-open navigation, and an **Open full graph** shortcut.
- **Inline Properties Editor:** Added an Obsidian-style inline **Properties** editor at the top of Preview and Split views with property type icons, clickable URL links, pill tag chips, hover delete buttons, and a `+ Add property` footer (unknown YAML keys stay untouched).
- **Editing Comfort:** Added a callout picker (8 types plus static/open/closed fold state) with collapsible callouts in Preview, Markdown footnotes with `↩` back-link jumps, same-note `[[#Heading]]` and `#heading` scrolling, a **Format Markdown** command in the Quick Switcher (`Ctrl+K`), and opt-in **Outline drag-to-reorder** under **Settings > Editor**.
- **Duplicate Note:** Added a **Duplicate** action to the sidebar note context menu to quickly create a numbered sibling copy and open it.

### Improvements
- **Table Editor Polish:** Replaced the 15-button floating text toolbar in Live Preview with a grouped SVG icon toolbar featuring dividers and dynamic disabled states, fixed wrapped header sort icons so they sit inline, applied column alignment visually inside Live Preview, calmed cell focus styling, and fixed column sort indicator and toggle rebuilds.
- **Translation Cleanup:** Removed 30 unused translation keys across English and Greek locales while maintaining 100% key parity.

## [0.4.4] - 2027-01-01

### New Features
- **Reorganized Settings:** Split the Vault tab into **General** (nickname and starter sample vault), **Notes & Files** (daily notes, templates, attachments), and **File Tree** (folder notes and ignored folders). Added consistent section cards across Appearance, Editor, Notes & Files, File Tree, and General, and marked Default view mode as "This device".
- **Folder Notes:** Optional setting (Settings > Vault) that links a folder to a note with the same name inside it, such as `Projects/Projects.md`. Clicking the folder name opens the note while the chevron expands or collapses. You can hide the folder note from the tree and auto-create one for new folders. The folder context menu gains Open folder note and Create folder note.
- **Open Existing Folder as Vault:** The vault switcher has a new "Open existing folder" action. Type a folder path or browse the server's folders, and the folder is added as a vault in place, with nothing copied or moved. External vaults show a folder icon and their path. Admin only, and it needs `VAULTS_DIR`. Set `VAULT_OPEN_ROOTS` (comma-separated) to limit which locations can be browsed and opened.
- **Close Really Closes:** Closing a vault now removes it from the vault list, frees its index and watcher, and keeps the files on disk. The "Closed" list is gone. Add a folder back with "Open existing folder". Vault state is stored in `.rhyolite-vaults.json` inside the vaults folder, and an existing `.rhyolite-hidden-vaults` file is migrated automatically.
- **Properties Editor & Aliases:** Edit YAML frontmatter properties directly in the Inspector's Info tab. Tags and aliases use list fields, dates use a date picker, true/false values use checkboxes, status uses a select, and other values use text fields. Add or remove properties, including custom keys, while unknown keys stay untouched. Note aliases now resolve in `[[wikilinks]]` and appear in link autocomplete and Quick Switcher.

### Fixes
- **Immediate Default View Mode:** Changing **Default view mode** in Settings now switches the active view right away (when not in read-only mode) instead of waiting for a full page reload.

## [0.4.3] - 2027-01-01

### New Features
- **Interactive Table Editor:** Markdown tables in Live Preview are now editable in place: click a cell to edit, use `Tab` and `Shift+Tab` to move between cells, press `Enter` to add a row, and press `Escape` to leave the table. Hover controls add, delete, or move rows and columns, set column alignment, format the table, or delete it. Click a column header in Live Preview or Preview to sort its rows (numeric-aware, toggling ascending and descending).
- **Paste Spreadsheets & Tabular Data:** Paste CSV or TSV text directly into the editor to create a formatted Markdown table. The first row becomes the header, and pipe characters in cells are escaped.
- **Table Toolbar & Auto-Format:** A table toolbar appears when the cursor is inside a table in source mode, with add row above/below, add column left/right, format table, and delete table actions. Tables are padded and aligned on save by default, and the open editor updates to show the same formatted table while keeping your cursor position and undo history; turn this off with the new **Auto-format tables on save** setting under **Settings > Editor**.
- **Heading Shortcuts & Menu:** Press `Ctrl+Alt+1` through `Ctrl+Alt+6` for headings and `Ctrl+Alt+0` for normal text. The heading menu now includes H5 and H6, shows shortcut hints, and stays visible outside the toolbar.
- **Cleaner Sidebar Header:** The sidebar now uses large Inspector-style tabs for Files, Search, Tags, Tasks, Calendar, and Graph. The second icon row and the Files toolbar are gone: folder and empty-area right-click menus cover new notes, folders, templates, daily notes, and collapsing folders, an empty vault shows create tiles directly, and Reindex vault stays in the account menu.

### Improvements
- **Faster File Moves & Indexing:** Moving notes and folders in the sidebar is faster, and background index refreshes do less repeated work.

### Fixes
- **Editor Rendering Fixes:** Relative images now resolve from the note they are in, PDF/audio/video embeds and note embeds render properly instead of as broken images, standard links and callouts are formatted in Live Preview, clicking a wikilink no longer jumps away when you meant to edit it, and checkboxes inside quotes toggle the right task.
- **Safer Autosave:** Edits are always saved to the note and vault they were typed in, even if you switch notes quickly, and a failed save now retries instead of dropping your latest changes. Notes with unusual image file names (such as `100%.jpg`) no longer break the preview.
- **Live Disk Updates:** Notes created, edited, renamed, moved, or deleted outside Rhyolite (for example in your file manager, Obsidian, or Git) now appear in the app within a few seconds, with no manual reindex or page reload needed.
- **Safer Vault Access:** Per-user vault folders are isolated and validated as a single vault folder under the vaults directory.
- **UI Polish:** The rename dialog now starts with only the item name, and graph connections are easier to see with stronger contrast and thicker lines.

## [0.4.2] - 2027-01-01

### New Features
- **Multi-Select & Move to...:** Ctrl-click (or Cmd-click) notes and folders in the sidebar to select them, or Shift-click for a range. Use the selection bar to move or trash everything together, or press `Ctrl+Shift+M` to open a searchable **Move to...** folder picker with on-the-spot folder creation.
- **Right-Click Menus:** Right-click sidebar rows (or press the Menu key / `Shift+F10` for the open note) for Open, New note here, New subfolder, Rename, Move to..., Copy path, Hide folder, and Move to Trash. Inline hover icons were removed for a cleaner tree. Right-click open note tabs for Close, Close others, Close to the right, Close all, Reopen closed tab, Pin/Unpin, Reveal in sidebar, and Copy path.
- **Smarter Drag & Drop:** Drop sidebar items into the editor to insert `[[links]]` or `![[embeds]]`, drag external `.md` files and images onto sidebar folders to import them, hover over any row inside a folder to highlight the parent target, hover over a collapsed folder briefly to expand it, and use the one-click **Undo** toast or collision choices (**Replace**, **Keep both**, **Rename**) after moves.
- **Tab & Navigation Polish:** Drag tabs to reorder them, press `Ctrl+Shift+T` to reopen the last closed tab, click breadcrumb folder segments to reveal them in the sidebar, see your **Recent notes** first when opening Quick Switcher (`Ctrl+K`), copy note contents or path from the note menu, and use `Ctrl+Shift+F` for distraction-free focus mode.
- **Status Bar & Shortcuts Help:** See an unsaved indicator on the active tab and browser title, last saved time, and vault health counts (broken links and orphans) in the status bar, with a setting to hide the bar. Press `?` or `Ctrl+/` to open the keyboard shortcut help modal.
- **Maintenance & Trash Improvements:** Create missing notes directly from broken links in the consistency scan, and clean up old trash items by age with a preview and one-step confirmation under **Settings > Trash**.

### Fixes
- **Template Orphans:** Notes inside the configured templates folder are no longer counted as orphans in the consistency scan.
- **Correct Trash Deletion Date:** Items moved to the trash now record the day they were deleted rather than the file's last edit time.
- **Complete Translations:** Moved remaining hardcoded UI messages into English and Greek translations.

### Tests
- Added guardrail tests for drag-and-drop moves, rename path checks, zip import overwrite handling, multi-select, Move to picker, context menus, tab actions, and trash retention.

## [0.4.1] - 2026-12-31

### New Features
- **Visual Theme Gallery:** Added a segmented Light / Dark / System switcher and visual preview cards for the six color palettes in Settings.
- **Enhanced Editor Toolbar & Split Scroll Sync:** Added an image picker and hover resize presets (`S` / `M` / `Full`) in Live Preview, plus smooth two-way scroll sync between editor and preview in Split mode.
- **Orphan Attachments Cleanup:** The consistency scan now detects unused attachments and lets you move them to Trash individually or in bulk without waiting for a full reindex.
- **Per-Vault Last Note & Version Badge:** Rhyolite now remembers the last opened note per vault and displays the running version badge on the main screen.

### Improvements & Fixes
- **Visible Editing Cursor & Code Blocks:** Enabled a high-visibility editor cursor and improved code block styling.
- **Reliable Saves:** Serialized background saves to eliminate false conflict banners during rapid editing.
- **Non-Blocking Indexing:** Vault reindexing now runs disk scans outside the lock and coalesces overlapping requests for faster responsiveness.
- **Accessibility & Translations:** Applied WCAG 2.2 AA accessibility fixes (focus trapping, focus rings, skip link, live regions) and completed English/Greek translations including theme palette names.
- **Embeds & Live Preview Polish:** Fixed embed link parsing and added a remove button for embedded images in Live Preview.

## [0.4.0] - 2026-12-31

### New Features
- **Vault Info & Maintenance Tab:** Added **Settings > Maintenance** with live vault metadata (location, note/attachment counts, oldest file date, disk size, and backup link), space usage analyzer, safe cleanup with inline checkbox preview, consistency scanner with clickable note links and safe auto-fix, and filesystem integrity checks.
- **Reorganized Settings & Search:** Larger Settings modal (`max-w-5xl`) with grouped sidebar navigation (**Workspace**, **Vault & Data**, **Access**), a live **Search settings** input, a dedicated **Trash** tab with item count badge, and **Display name** moved into **Account & Security**.
- **Device-Local vs. Vault-Synced Settings Split:** Visual/layout preferences (`theme`, `palette`, `language`, `editorFontSize`, `contentMaxWidth`, `defaultViewMode`, sidebar widths) now stay strictly per device in `localStorage`, while vault preferences sync via `.rhyolite/settings.json`.
- **New Editor & Daily Note Settings:** Added **Editor font** (`sans`/`serif`/`mono`), **Line spacing**, **Indent width** (`2`/`4` spaces), **Line numbers**, **Templates folder**, **Daily note path format** (`YYYY-MM-DD` or `YYYY/MM/YYYY-MM-DD`), and **Daily note template**.

### Fixes
- **Docker Sample Vault Path:** Fixed `DEFAULT_VAULT` resolution in Docker so creating a sample vault copies the full `sample_vault` contents instead of falling back to only `Welcome.md`.
- **Sample Vault Link:** Restored `Reference/Keyboard Shortcuts.md` from `sample_vault/.trash/` so all starter Tour wikilinks resolve cleanly.

## [0.3.9] - 2026-12-31

### New Features
- **Vault Nicknames:** Assign a custom display name to any vault under **Settings > Vault > Vault nickname** without renaming the underlying folder on disk (safe for mounted paths and sync tools).
- **Create Sample Vault in Settings:** Added a **Create sample** button under **Settings > Vault** to spin up a fresh, deletable copy of the starter sample vault anytime.
- **Mount-Point Protection:** Deleting or renaming a bind-mounted vault folder now stops safely with a clear message instead of emptying its files before failing.
- **Ignored Folders:** Exclude sync or clutter folders (such as GoodSync's `_gsdata_`) per vault by folder name or relative path from **Settings > Vault > Ignored folders** or via the one-click **Hide folder** button on folder hover. Ignored folders stay untouched on disk and are hidden from the file tree, search, tags, tasks, graph, attachments, note counts, and `.zip` exports.
- **Expandable Mermaid Diagrams:** Click any rendered Mermaid diagram (or its hover **Expand** button) in Preview or Split mode to open it in a full-screen viewer with smooth zoom (scroll wheel, buttons, or keyboard), drag-to-pan, fit-to-screen, 100% reset, double-click zoom, SVG download, and a toggleable Mermaid source panel with one-click copy.

### Performance
- **Faster Indexing & Tree Refreshes:** Eliminated redundant full-vault disk walks when building the file tree, looking up attachments, counting notes in inactive vaults, and rebuilding link snippets, and precomputed searchable lowercase/clean text during note indexing.
- **Smoother Editing & Smaller Initial Load:** Deferred Markdown preview updates in Split mode, cached rendered Mermaid diagrams by content and theme, split CodeMirror and graph libraries into separate chunks, and lazy-loaded **Graph**, **Calendar**, and **Settings**.

## [0.3.8] - 2026-12-31

### Fixed
- **CI Test & Lint Fixes:** Updated `LoginPage.test.tsx` for the `isNewRegistration` callback argument, updated legacy auth tests (`test_api.py`, `test_rhyolite.py`) for the per-vault ACL model, and fixed 2 `ruff` lint errors (`F401` in `main.py`, `F841` in `vault_import.py`).

## [0.3.7] - 2026-12-31

### Maintenance
- **Pure Docker Repository:** Removed HAOS-specific files (`config.yaml`, `DOCS.md`, `translations/`), stripped `/data/options.json` loading from `run.sh`, and removed HAOS references from `Dockerfile`, `README.md`, and `CONTRIBUTING.md`.

## [0.3.6] - 2026-12-31

### Improvements
- **Redesigned Auth Brand Panel:** Added a floating frosted note preview card with subtle graph nodes, dot-grid texture, refined typography, and grounded feature pills, with full English and Greek translations.
- **Complete Translations:** Translated remaining UI strings in Settings (`Color Palette`, `Editor Font Size` labels, keyboard shortcuts), Vault tab index summary, sample vault onboarding modal, and note title tooltip.
- **Greek Dropdown Layout Fix:** Prevented the **Default access** select box in **Vault permissions** from truncating longer Greek labels.
- **On-Demand Sample Vault:** Removed the `./sample_vault` bind mount from `docker-compose.yml` and auto-seeding from `run.sh` so the Sample vault is only created during onboarding.

## [0.3.5] - 2026-12-31

### Maintenance
- Updated `lucide-react` from `1.97.0` to `1.98.0`.

## [0.3.4] - 2026-12-31

### New Features
- **Per-Vault Permissions:** Admins can now configure each vault under **Settings > Security > Vault permissions** with default access and per-member overrides (`Hidden`, `Read only`, `Read & write`), enforced in the API, middleware, and UI.
- **Per-User Active Vault:** Authenticated users track their active vault independently so switching vaults does not affect other users.
- **Sample Vault Onboarding:** Newly registered users are prompted to create a starter sample vault (`POST /api/vaults/sample`), automatically scoped to their account.

### Improvements
- **Simplified Security Settings:** Removed the inline **Add user** form in favor of self-registration and the registration toggle; cleaned up the **Users** card with shared UI primitives, labels, and a framed inline edit panel.
- **Minimal HAOS Configuration:** Trimmed `config.yaml` and `translations/en.yaml` down to `vaults_dir` and `auth_cookie_secure`, removed stale `auth_username`/`auth_password` references from `DOCS.md`, removed `bashio_stub.sh` and `with-contenv`, and updated `run.sh` to load `/data/options.json` directly via Python.
- **Read-Only Settings Lock:** Disabled Appearance, Editor, and **Reset defaults** controls in **Settings** when a vault is read-only.

## [0.3.3] - 2026-12-31

### Improvements
- **Matching Edge Collapse Handles:** Added the matching floating collapse handle to the **Inspector** sidebar edge, and now hide top-bar sidebar buttons while their sidebars are already open on desktop.
- **Decluttered Left Sidebar:** Removed the **Recent** list and redundant **Quick switch** row (`Ctrl+K` still works everywhere), merged **Files / Search / Tags / Tasks / Calendar / Graph** into one compact icon row, and flattened the Files toolbar to give your folders and notes much more vertical space.
- **Dedicated Backup Tab & Refined Settings Colors:** Moved **Export .zip** and **Import .zip** into their own **Backup** tab in **Settings**, fixed inverted dark-mode surface layering inside the Settings modal, removed raw backticks from helper copy, and improved primary button text contrast in dark mode.
- **Accurate Trash Confirmation Copy:** Deleting a note or folder now says it will be moved to Trash and can be restored from **Settings > Vault** instead of warning that it cannot be undone.

## [0.3.2] - 2026-12-31

### New Features
- **Multi-Language Support (i18n):** Added English and Greek interface translations with browser auto-detection and a **Language** selector in **Settings > Appearance** (synced to your vault).
- **Import `.zip` Backups:** Upload a `.zip` archive directly from **Settings > Vault** to restore or migrate notes into your active vault or create a new vault. Choose how to handle matching filenames (**Overwrite**, **Skip**, or **Keep both**, with an overwrite warning), automatically unwrap single top-level folders, and skip unsafe or hidden files.

### Improvements
- **Cleaner Top Bar & Sidebar Views:** Moved **Calendar** and **Graph** into the left sidebar, switched **Edit / Split / Preview** to compact icon buttons with tooltips, aligned rail headers, and added a compact save status dot on small screens.
- **Settings Modal:** Reverted Settings back to a centered modal dialog so you can adjust preferences without leaving your current note.

## [0.3.1] - 2026-12-31

### Improvements
- **Full-Screen Settings:** Settings now opens as a dedicated full-screen page instead of a popup window, making options easier to browse and manage.
- **Hide Attachments Folder:** Added a toggle in **Settings > Vault** to hide the attachments folder from the **Files** sidebar while keeping images and uploads working normally.
- **Smoother Maintenance & Reliability:** Reorganized the settings screens, sidebar panels, and backend services into smaller, more focused modules to make future updates safer and easier to maintain.

## [0.3.0] - 2026-12-31

### New Features
- **First-Time Account Setup:** On a fresh install, Rhyolite now guides you through creating your admin account right in the browser instead of asking you to put usernames and passwords in add-on configuration.
- **Multiple Users & Roles:** Admins can invite additional users with either **Admin** or **Member** roles directly from **Settings > Security**.
- **Separate Vault Folders per User:** Each user can now have their own isolated vault folder so household members or teammates only see their own notes.
- **Security Controls in Settings:** Admins can turn sign-in on or off anytime (with password confirmation), allow or block new user self-registration on the sign-in screen (blocked by default), change usernames and passwords, and manage user accounts in one place.
- **Ready-to-Use Interactive Sample Vault:** New installations now automatically start with a focused 13-note product tour covering the editor, Live Preview, wikilinks, graph view, tasks, calendar, Mermaid diagrams, KaTeX math, attachments, templates, keyboard shortcuts, and security settings.
- **Improved Calendar View:** Added a daily note preview panel, streak and monthly activity counts, quick month/year jump dropdowns, ISO week numbers, indicators for other notes updated on each day, and keyboard navigation (arrow keys, `Enter`, and `T` for today).
- **Trash & Restore:** Deleting notes or folders now moves them to a recoverable trash folder instead of erasing them immediately. Restore items or empty trash anytime under **Settings > Vault**.
- **One-Click Vault Backup:** Download a complete `.zip` backup of your active vault directly from **Settings > Vault**.
- **Admin User Editing:** Admins can now change another user's role, update their vault subfolder, or reset a forgotten password right inside **Settings > Security**.
- **Pinned & Recent Notes:** Pin your favorite notes and quickly jump back to recently opened notes at the top of the **Files** sidebar.
- **Smarter Search:** Filter searches with quick chips (`tag:#`, `path:`, `has:task`) and navigate results with arrow keys and `Enter`.
- **Grouped Tasks View:** Tasks in the sidebar are now grouped by note with completion counts and a quick filter box.
- **Faster Repeat Loads (PWA):** Added lightweight app-shell caching so Rhyolite opens faster on repeat visits while keeping notes and authentication always fresh.
- **Reproducible Builds & Automated Checks:** Pinned backend dependencies and added continuous integration checks for linting, typechecking, tests, and builds on every push.
- **Jump to Headings (`[[Note#Heading]]`):** Clicking a wikilink with a heading anchor now opens the note and scrolls straight to that heading.
- **Graph View Search:** Find and jump to any note directly from the graph toolbar.

### Changes
- Simplified Home Assistant OS and Docker setup by removing username and password configuration options in favor of in-app account management.

## [0.2.2] - 2026-12-31

### Security & Reliability
- Strengthened protection for your vault folders and internal settings so files outside your vault cannot be accessed or accidentally deleted.
- Added safer file upload limits and blocked potentially unsafe web/script file types, while continuing to support images, PDFs, documents, audio, and video.
- Added stronger protection for downloads and embedded diagrams to keep your browser session safe.
- Added protection against repeated failed sign-in attempts and ensured signing out immediately invalidates your session.
- Ensured **Read-Only Mode** strictly blocks all changes, including switching vaults or triggering reindexes.
- Improved settings validation and kept error messages clean and safe.

### Improvements
- Refreshed the project overview and documentation on the README page.
- Updated license references to AGPL-3.0.

## [0.2.1] - 2026-12-31

### Fixes
- Fixed collapsing and expanding all folders in the sidebar file tree.
- Improved Mermaid diagram rendering stability.

## [0.2.0] - 2026-12-31

### New Features
- **Multi-Vault Support:** Switch between, create, rename, hide/reopen, and delete vaults from the sidebar.
- **Calendar & Daily Notes:** Browse and create daily notes from a built-in monthly calendar, with reusable note templates.
- **Attachments & Image Viewer:** Upload files directly into your notes and open images in a zoomable lightbox.
- **Themes & Personalization:** Added color palettes, light/dark/system themes, and a display name setting.
- **Live Preview & Graph View:** Clean inline formatting while writing and an interactive graph showing how your notes connect.
- **Home Assistant OS Add-on:** Packaged for easy installation and automatic backups on Home Assistant OS.
