# Sidebar Header Cleanup

Status: Implemented

## Goal

Reduce visual noise in the left sidebar, give the main navigation larger Inspector-style tabs, and keep create actions in context menus and the empty-vault state.

## Current Problem

The sidebar has a second row of six small icon buttons:

- New note
- Today's daily note
- New note from template
- New folder
- Collapse all folders
- Reindex vault

Right-click context menus now cover these actions. A separate Files toolbar is unnecessary, and the top navigation icons are small.

## Layout

### Top Navigation Row

Style the top navigation like the Inspector tab bar:

- Segmented rounded groups with a small gap
- Large icons with clear hover and focus states
- Labels in tooltips and accessible names
- Files, Search, Tags, Tasks on the left
- Calendar and Graph on the right

### Remove the Second Icon Row and Files Toolbar

Remove all six second-row buttons and do not add a **+** or **...** toolbar in the Files header. Create actions live in the context menus and in the empty-vault state.

### Context Menus

#### Folder Right-Click Menu

- Open
- New note here
- New subfolder
- New note from template here
- Collapse or expand
- Rename
- Move to...
- Copy path
- Hide folder
- Move to Trash

#### Empty File-Tree Area Right-Click Menu

- New note
- New folder
- New note from template
- Today's daily note
- Collapse all folders

#### Note Row Menu

Keep the existing note context menu.

### Reindex Vault

**Reindex vault is already in the user/account popup.** Remove the sidebar icon and do not add another copy to any context menu or the vault menu.

## Empty Vault State

When the vault is empty, there is no row to right-click. Show Inspector-style create tiles directly in the empty file-tree area. This keeps the first step visible for new users.

## Why This Works

- Removes six small icon buttons and the extra Files toolbar from the sidebar.
- Large Inspector-style tabs make the main navigation easier to see and tap.
- Context menus keep actions close to the folder row or empty area.
- The empty-vault tiles keep create actions visible for new users.
- No duplicate **Reindex vault** action.

## Accessibility

- Every nav tab, tile, and menu item needs a text label.
- Support keyboard opening of context menus.
- Support Escape to close menus.
- Keep visible focus rings.
- Keep English and Greek strings in sync in `en.json` and `el.json`.

## Out of Scope

- No change to existing note actions.
- No change to the user popup.
- No backend changes.
