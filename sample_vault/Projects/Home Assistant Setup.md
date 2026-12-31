---
title: Home Assistant Setup
status: active
priority: high
updated: 2026-12-31
port: 8090
tags:
  - project
  - home-assistant
  - homelab
---

# Home Assistant Setup

Core notes for running self-hosted services alongside Home Assistant OS.

> [!important] Direct Port Access
> Add-ons expose direct host ports on the LAN instead of relying on Ingress, keeping deep URLs and bookmarks reliable across devices.

## Service Topology

```mermaid
flowchart LR
  U["Browser / Mobile"] --> HA["Home Assistant :8123"]
  U --> RH["Rhyolite :8090"]
  U --> DNS["Local DNS :53"]
  RH --> V[("/share/vaults")]
  HA --> MQTT["Mosquitto :1883"]
  MQTT --> SB["Solar Inverter"]
```

## Configuration Summary

| Service | Port | Notes |
| :--- | :--- | :--- |
| Home Assistant | `8123` | Primary automation hub |
| Rhyolite | `8090` | Plain-file vault editor |
| Mosquitto | `1883` | MQTT broker for sensors |
| Local DNS | `53` | Rewrites for `.lan` hosts |

## Open Tasks

- [x] Mount `/share/obsidian` as `vault_dir` so desktop and web notes stay in sync
- [x] Verify nightly backups include `.rhyolite/settings.json`
- [ ] Add uptime monitor for `http://homeassistant.local:8090/api/health`
- [ ] Document VLAN firewall rule in [[Projects/Home Lab Network|Home Lab Network]]

## Related Notes

- [[Welcome]]
- [[Projects/Solar Battery Automation|Solar Battery Automation]]
- [[Guides/Docker Backup Routine|Docker Backup Routine]]
- See the Markdown Cheatsheet for quick callout and diagram syntax.
