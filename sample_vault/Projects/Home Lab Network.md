---
title: Home Lab Network
status: active
priority: medium
updated: 2026-12-30
tags:
  - project
  - networking
  - homelab
---

# Home Lab Network

Reference layout for local subnets, DNS records, and container networking.

## Subnets & VLANs

| VLAN | Subnet | Purpose | Internet |
| :--- | :--- | :--- | :--- |
| `10` | `10.10.10.0/24` | Trusted laptops & phones | Allowed |
| `20` | `10.10.20.0/24` | Servers & [[Projects/Home Assistant Setup|Home Assistant]] | Allowed |
| `30` | `10.10.30.0/24` | IoT sensors & smart plugs | Blocked |
| `40` | `10.10.40.0/24` | Guest Wi-Fi | Allowed (isolated) |

> [!warning] IoT Isolation
> Keep VLAN `30` isolated from trusted hosts. Allow only established/related return traffic from VLAN `20` so Home Assistant can poll local devices.

## Checklist

- [x] Reserve static DHCP leases for main server and APs
- [x] Enable local DNS records for internal services
- [ ] Configure WireGuard remote access profile
- [ ] Label patch panel ports and add notes to [[Areas/Home Maintenance|Home Maintenance]]

## Connected Notes

- [[Projects/Home Assistant Setup|Home Assistant Setup]]
- [[Guides/Docker Backup Routine|Docker Backup Routine]]
- [[Daily/2026-12-30]]
