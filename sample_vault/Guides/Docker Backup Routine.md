---
title: Docker Backup Routine
status: active
updated: 2026-12-30
tags:
  - guide
  - docker
  - backup
---

# Docker Backup Routine

Because Rhyolite stores plain Markdown files on disk, backing up your vault is straightforward.

> [!warning] Never Back Up Only One Copy
> Follow the **3-2-1 rule**: 3 copies of your data, on 2 different media, with 1 stored off-site.

## Example Backup Script

```bash
#!/usr/bin/env bash
set -euo pipefail

STAMP=$(date +%Y-%m-%d)
SRC="/data/vaults"
DEST="/backups/rhyolite-${STAMP}.tar.gz"

tar -czf "$DEST" -C "$SRC" .
find /backups -name "rhyolite-*.tar.gz" -mtime +30 -delete
echo "Backup written to $DEST"
```

## Schedule

| Job | Frequency | Retention |
| :--- | :--- | :--- |
| Local tarball snapshot | Daily at 02:30 | 30 days |
| Encrypted off-site sync | Weekly | 12 weeks |
| Restore drill | Quarterly | Verify in [[Areas/Home Maintenance|Home Maintenance]] |

## Checklist

- [x] Verify `.rhyolite/settings.json` is included in snapshots
- [ ] Run a test restore into a temporary vault folder
- [ ] Add backup status sensor to [[Projects/Home Assistant Setup|Home Assistant Setup]]

## Related

- [[Projects/Home Lab Network|Home Lab Network]]
- [[Areas/Home Maintenance|Home Maintenance]]
