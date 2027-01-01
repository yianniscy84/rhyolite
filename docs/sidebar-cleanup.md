# Sidebar Header Cleanup

Status: Proposal (not implemented)

## Goal

Reduce the number of icons in the left sidebar header while keeping common create actions easy to find. Use Inspector-style large icon tiles for create actions, and use context menus for actions that apply to a specific row or area.

## Current Problem

The sidebar has a second row of six small icon buttons:

- New note
- Today's daily note
- New note from template
- New folder
- Collapse all folders
- Reindex vault

Right-click context menus now cover many of these actions. Keeping every action as a separate icon adds visual noise and repeats commands.

## Proposed Layout

### Top Row

Keep the top row unchanged:

- Files, Search, Tags, Tasks
- Calendar and Graph on the right

### Remove the Second Icon Row

Remove all six second-row buttons:

- New note
- Today's daily note
- New note from template
- New folder
- Collapse all folders
- Reindex vault

### One Create Control

Add one compact **+** button in the Files header.

Clicking **+** opens an Inspector-style panel with large icon-and-label tiles in a 2x2 grid:

- New note
- New folder
- New note from template
- Today's daily note

Style the panel like the Inspector tab bar:

- Rounded border
- Small grid gap
- Icon above a short label
- Clear hover and focus state
- Close on Escape and return focus to the **+** button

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

### Overflow Menu

Add a small **...** button in the Files header for **Collapse all folders**.

This is optional. Collapse all folders can also stay only in the folder and empty-area context menus.

### Reindex Vault

**Reindex vault is already in the user/account popup.** Remove the sidebar icon and do not add another copy to the **...** menu, context menus, or vault menu.

## Empty Vault State

When the vault is empty, there is no row to right-click. Show the same large create tiles directly in the empty file-tree area. This keeps the first step visible for new users.

## Why This Works

- Removes six small icon buttons from the sidebar header.
- Large icon-and-label tiles are easier to see and tap than small icon-only buttons.
- Context menus keep folder-specific actions close to the folder row.
- The **+** panel keeps main create actions visible instead of hiding them only behind right-click.
- No duplicate **Reindex vault** action.
- Reindex stays in its existing user popup.

## Accessibility

- Every tile and menu item needs a text label.
- Support keyboard opening of context menus and the **+** panel.
- Support Escape to close menus and return focus to the trigger.
- Keep visible focus rings.
- Keep English and Greek strings in sync in `en.json` and `el.json`.

## Out of Scope

- No change to the top-row tabs or Calendar/Graph buttons.
- No change to existing note actions.
- No change to the user popup.
- No backend changes.
