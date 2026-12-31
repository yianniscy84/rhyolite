---
title: Images & Attachments
status: reference
updated: 2026-12-31
tags:
  - guide
  - attachments
  - images
---

# Images & Attachments

Rhyolite stores uploaded images and files directly inside `Attachments/` in your vault folder, keeping everything plain and portable.

> [!tip] Fast Uploads
> Paste or drag-and-drop any `.jpg`, `.png`, `.webp`, `.gif`, or other file into the editor to upload it automatically (25 MB limit).

## Obsidian Embed

Full-width embed (click the image to open the lightbox):

![[Attachments/rhyolite-sample.jpg]]

## Resized Embed

Pass a pixel width after `|`:

![[Attachments/rhyolite-sample.jpg|320]]

## Standard Markdown Relative Image

Standard relative paths also resolve automatically through `/api/attachment`:

![Rhyolite crystal sample](Attachments/rhyolite-sample.jpg)

## Supported Formats

- **Images:** `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg`, `.bmp`, `.avif`
- **Other files:** Appear in the left file tree under `Attachments/` and open in a new tab when clicked.
- **Live Preview:** Inline image thumbnails appear right inside the editor when the cursor is on another line.

## Related

- [[Welcome]]
- [[Guides/Markdown Cheatsheet|Markdown Cheatsheet]]
