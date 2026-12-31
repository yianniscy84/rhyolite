---
title: Solar Battery Automation
status: planning
priority: medium
updated: 2026-12-29
tags:
  - project
  - energy
  - home-assistant
---

# Solar Battery Automation

Automation design for shifting household load into daytime solar peaks and protecting battery state of charge overnight.

## Reserve Calculation

Minimum usable evening reserve based on average overnight load $P_{\text{load}}$, duration $t$, and inverter efficiency $\eta$:

$$
E_{\text{reserve}} = \frac{P_{\text{load}} \cdot t}{\eta}
$$

For example, with $P_{\text{load}} = 0.65\text{ kW}$, $t = 8\text{ h}$, and $\eta = 0.92$:

$$
E_{\text{reserve}} = \frac{0.65 \times 8}{0.92} \approx 5.65\text{ kWh}
$$

## Decision Flow

```mermaid
flowchart TD
  S["Solar Surplus > 1.5 kW"] --> B{"Battery SoC < 90%?"}
  B -- Yes --> C["Charge Battery"]
  B -- No --> H["Run Water Heater / EV"]
  N["Evening Peak Tariff"] --> R{"SoC > Reserve?"}
  R -- Yes --> D["Discharge to House"]
  R -- No --> G["Import from Grid"]
```

## Tasks

- [x] Expose inverter telemetry via MQTT in [[Projects/Home Assistant Setup|Home Assistant Setup]]
- [ ] Calibrate evening baseline load across 7 days
- [ ] Add notification when SoC drops below 20%
- [ ] Review automation YAML during next [[Daily/2026-12-31|daily review]]

## Links

- [[Projects/Home Assistant Setup|Home Assistant Setup]]
- [[Areas/Home Maintenance|Home Maintenance]]
- [[Daily/2026-12-29]]
