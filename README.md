# Smart Manhole Monitor

**IoT & Web-GIS Based Smart Manhole and Toxic Gas Monitoring System for Worker Safety**

> **Convention:** Avishkar 2026–27 &nbsp;|&nbsp; **Category:** Engineering & Technology &nbsp;|&nbsp; **Level:** PG  
> **Study Area:** Solapur Municipal Corporation &nbsp;|&nbsp; **Spatial Reference:** `EPSG:3857`

---

## Overview

Unmonitored underground drainage systems expose sanitation workers to hazardous sewer gases and cause severe urban waterlogging during blockages or intense rainfall. Traditional point-based SMS alerts provide limited situational awareness for municipal teams.

**Smart Manhole Monitor** integrates a low-cost, solar-powered **ESP32 IoT node** with a modular **Web-GIS Command Dashboard**, a procedural **3D Hardware Digital Twin**, and a **2D Hydraulic & Gas Flow Simulator**—supporting continuous real-time monitoring, spatial hazard mapping, and preemptive worker safety alerts.

---

## Objectives

* Support sanitation worker safety through preemptive toxic gas and flood warnings prior to manhole entry.
* Detect drainage blockages and rising water levels continuously to help mitigate urban waterlogging.
* Replace isolated alerts with city-wide spatial mapping, risk visualization, and emergency coordination tools.
* Combine affordable IoT sensing hardware, cloud telemetry, and open Web-GIS technologies into one unified platform.

---

## Platform Modules

The dashboard uses a unified shell with three lazy-loaded modules synchronized via browser `postMessage` events:

| Module | Path | Description |
| :--- | :--- | :--- |
| **GIS Command Map** | `index.html` | Interactive Leaflet Web-GIS map covering the drainage and utility layer catalog (manholes, sewer lines, storm drains, basemaps, search, Locate Live Node), Worker Safety Clearance directive card, last-30-readings trend chart, and Alert History with CSV export & printable inspection report. |
| **3D Hardware Twin** | `twin/index.html` | Procedural Three.js cutaway assembly of the road section, precast concrete manhole shaft, RCC sewer pipe, and solar-powered circular manhole-lid IoT module. Features **X-Ray Housing**, **Exploded View**, **Ultrasonic Beam**, **Road & Cover** toggles, and **Click-to-Inspect** component specs/GPIO details. |
| **Flow Simulator** | `simulator/index.html` | Interactive 2D municipal street and sewer cross-section illustrating water level rise and toxic gas buildup with **Play/Pause**, **Overflow**, **Mega Flood**, **Speed**, **Labels**, **Fullscreen**, and **Day/Night** controls. |

Clicking any manhole popup on the GIS map lets you jump directly to **`Inspect in 3D`** or **`Open Simulator`** with node context synced from the main shell.

---

## System Architecture & Data Flow

```text
IoT & Sensors (ESP32 + HC-SR04 + MQ-135 + Solar Power)
        │
        ▼  2-second sensing loop
Data Acquisition & Edge Threshold Check
        │
        ▼  Wi-Fi JSON push (every 2s)
Cloud Database (Firebase Realtime Database)
        │
        ▼  Read-only GET polling from main shell
Web-GIS Dashboard + 3D Hardware Twin + Flow Simulator
        │
        ▼  Synchronized alerts
Local Buzzer / Status LEDs + Worker Safety Clearance Directive
```

* **Single-point polling:** Live telemetry polling runs inside the parent dashboard shell (`index.html`) in read-only (`GET`) mode and is broadcast to active iframes, reducing redundant requests when multiple views or clients are open.
* **Honest connection state:** If the cloud telemetry endpoint is unreachable, the status indicator switches cleanly to demo/offline fallback rather than reporting stale data as live.

---

## Hardware & Pin Configuration

| Component | Model / Role | Pin / Interface |
| :--- | :--- | :--- |
| **Microcontroller** | ESP32 (Dual-core Wi-Fi / BLE) | Wi-Fi JSON Telemetry (~2 s loop) |
| **Water Level Sensor** | HC-SR04 Ultrasonic Transducer | `TRIG`: GPIO `26` &nbsp;\|&nbsp; `ECHO`: GPIO `25` |
| **Gas Sensor** | MQ-135 Gas Sensor Module | `AO`: GPIO `34` (raw ADC `0–4095`) |
| **Audible Alert** | 5V Active Buzzer | GPIO `14` (10 s replay delay) |
| **Visual Indicators** | 3-Tier Status LEDs | Green: GPIO `33` &nbsp;\|&nbsp; Yellow: GPIO `32` &nbsp;\|&nbsp; Red: GPIO `27` |
| **Power Assembly** | Circular road-stud style solar panel, charge controller & dual `18650` Li-ion cells | Enclosure top surface & internal bay *(modeled in 3D Twin)* |

---

## 3-Tier Safety Alert & Worker Clearance Logic

| Status | Water Distance (`HC-SR04`) | Gas Reading (`MQ-135`) | Operational Directive |
| :--- | :--- | :--- | :--- |
| **Safe (Green)** | `> 30 cm` | `< 1000 ADC` | `ENTRY SAFE — Standard PPE` |
| **Caution / Warning (Yellow)** | `20–30 cm` | `< 1000 ADC` | `CAUTION — Continuous Ventilation & Gas Monitor Required` |
| **Danger / Critical (Red)** | `10–20 cm` *(Danger)* / `<= 10 cm` *(Critical, blinking)* | `>= 1000 ADC` *(Gas Danger, blinking)* | `ENTRY PROHIBITED — Toxic Gas / Flood Hazard. Evacuate & Dispatch Crew` |

> **Calibration Note (Prototype vs. Field Scale):** Bench prototype telemetry reports ultrasonic distance in **`cm`** and gas readings in raw **ADC units (`0–4095`)**. The 2D hydraulic simulator presents field-scale reference depth (`m`) and estimated gas hazard indicators solely for visualization.

---

## Repository Structure

```text
IoTWebGISBasedSmartDrainageDashboard/
├── index.html          # Main dashboard shell & GIS Command Map
├── twin/               # Procedural Three.js 3D Hardware Twin
├── simulator/          # 2D Hydraulic & Gas Flow Simulator
├── css/                # Engineering UI stylesheets
├── js/                 # Dashboard logic, layer controls & telemetry sync
├── data/               # Spatial layers (drainage, utilities & manhole network)
├── legend/             # Map symbology assets
├── webfonts/           # UI icon fonts
└── LICENSE             # Project license
```

*Note on CAD source protection:* Native CAD/3D authoring files (`.dwg`, `.lsp`, `.py`, `.glb`, `.stl`) are intentionally excluded from this repository. The web 3D twin is generated procedurally in Three.js, so no downloadable CAD solid geometry is published.

---

## Running Locally

Because the platform uses ES modules (Three.js) and cross-frame `postMessage` synchronization, serve the folder over HTTP instead of opening `index.html` directly via `file:///`:

1. **VS Code Live Server:** Open the repository folder in VS Code, right-click `index.html`, and choose **Open with Live Server**.
2. **Or via Python:**
   ```bash
   python -m http.server 8000
   ```
   Then visit `http://localhost:8000/`.

*(An internet connection is used for basemap tiles, CDN libraries such as Three.js, and live Firebase telemetry; fallback handling is provided for offline states.)*

---

## Tech Stack

* **Frontend & Web-GIS:** HTML5, CSS3, JavaScript, Leaflet (`qgis2web` exported layers), EPSG:3857
* **3D Visualization:** Three.js (procedural geometry, OrbitControls, Raycaster click-to-inspect)
* **Hardware & Prototyping:** ESP32, HC-SR04, MQ-135, AutoCAD Map 3D 2022, Blender
* **Cloud Telemetry:** Firebase Realtime Database (JSON, read-only `GET` access from dashboard)

---

## License

Licensed under the **MIT License** — see [`LICENSE`](LICENSE) for details.