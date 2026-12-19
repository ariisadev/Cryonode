<p align="center">
  <img src="./public/logo.svg" alt="Frostline logo" width="100">
</p>

# Frostline

**Buddy check-ins and distress alerts for days on the mountain.**

Frostline is an experimental browser app built for **Hackstead: Winterfest**. Skiers and snowboarders can link with a buddy, exchange brief status messages, and send distress alerts to peers in a shared demo room. Precise location sharing is optional.

![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=61DAFB)
![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![WebRTC](https://img.shields.io/badge/WebRTC-data_channels-0F172A)
![PWA](https://img.shields.io/badge/PWA-Workbox-5A0FC8?logo=pwa&logoColor=white)

> **Safety disclaimer.** Frostline is an experimental hackathon prototype. Contact official emergency or mountain rescue services in an emergency. Frostline does not contact those services and cannot guarantee connectivity or delivery.

## Contents

- [The problem](#the-problem)
- [Our solution](#our-solution)
- [Features](#features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [PWA support](#pwa-support)
- [Privacy and security](#privacy-and-security)
- [Project status](#project-status)
- [Roadmap](#roadmap)

## The problem

Groups can separate on different runs, and cold, gloves, or uneven mobile coverage can make typing and coordinating difficult. In a stressful situation, a buddy needs to know what happened, whether a location is available, and whether their device actually received the message.

## Our solution

Frostline gives buddies brief status codes, a compact control layout, and optional GPS sharing. A separate demo Dispatch View receives shared distress alerts and linked-buddy telemetry. The app uses online signaling to establish connections.

## Features

| Feature | What works in the current implementation |
| --- | --- |
| Buddy connections | Enter another device’s session buddy ID to establish a PeerJS link. |
| GPS and breadcrumbs | The app watches browser geolocation, reports unavailable or expired fixes, and expires a fix after 60 seconds. With consent and Auto-Ping enabled, a linked buddy can receive a fresh fix on a two-minute interval and when the page returns to view. |
| SOS and status buttons | Send SOS, medical help, stranded/low battery, or safe/found statuses. The three distress codes also go to currently connected peers in the shared room. |
| Demo Dispatch View | See shared-room distress alerts, linked-buddy telemetry, and a count of connected room peers. Dispatch identity is unverified. There is no participant roster or alert history shared across devices. |
| Delivery acknowledgements | Outgoing messages show Pending, Sent, Acknowledged, or Failed. Without an acknowledgement, the sender times out after 15 seconds. An acknowledgement confirms receipt by a peer application. It does not show that a person saw the alert or that rescue is coming. |
| Privacy controls | GPS sharing is off by default, applies to the linked buddy after opt-in, and clears when the link changes. Shared-room alerts omit precise coordinates. |
| PWA installation | The production build includes an install manifest, branded icons, and a service worker that precaches the app shell. |

## How it works

1. **Buddy link.** PeerJS registers an `FL-` ID with five randomly generated digits, such as `FL-04217`, with the default PeerServer. The app retries if the ID is already in use. The ID is a connection address, and anyone who knows or guesses it can attempt to connect.
2. **Shared distress room.** Trystero’s Nostr strategy uses online relays for discovery and signaling. Connected peers exchange app packets over WebRTC. Peers in Dispatch View can receive and acknowledge room alerts without manually linking every sender.
3. **Delivery and location.** The app validates incoming packets and matches acknowledgements by message ID and expected transport peer. A linked buddy can receive fresh coordinates if sharing is enabled. Shared-room dispatch and distress packets carry no coordinates.

The current implementation has no multi-hop forwarding, offline discovery, or durable alert queue. Signal availability, network restrictions, and browser behavior can affect connectivity.

## Tech stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, JavaScript, CSS |
| Development and build | Vite, npm lockfile, ESLint |
| Peer networking | WebRTC, PeerJS, Trystero with Nostr signaling |
| Device location | Browser Geolocation API |
| PWA | Vite PWA plugin and Workbox |

## Getting started

Use Git, npm, and Node.js 24 LTS. The build and lint checks were run with Node.js 26.15.0. Use a modern browser with WebRTC support and allow location access if you want to test GPS.

```bash
git clone https://github.com/holyarii/Frostline.git
cd Frostline
npm ci
npm run dev
```

Open the URL Vite prints. The landing page is at `/` and the app is at `/app`. For GPS and service-worker checks, use localhost or a trusted HTTPS origin. A plain HTTP LAN address on a second device does not provide the same secure-context access.

```bash
npm run lint
npm run build
npm run preview
```

The production build writes static files to `dist/`. Use the preview URL to check the generated PWA.

## PWA support

On a supported browser, open `/app` from the production build and use **Install App** or **Add to Home Screen** when offered. After an online visit completes service-worker registration and precaching, the cached interface is designed to reopen without a connection. The cache contains static assets. It does not provide offline peer discovery, SOS delivery, or message forwarding.

## Privacy and security

- **Location consent.** Precision GPS requires explicit consent for the linked buddy. Auto-Ping is opt-in. The shared demo room receives distress status without coordinates. Treat shared-room messages as visible to participating peers.
- **Packet validation.** The app checks message type, allowed role and status combinations, identifier format, text length, and coordinate bounds. Validation does not establish sender identity or prove that reported data is true.
- **Dispatch identity.** Anyone using the prototype can open Dispatch View. The room has no authenticated dispatcher role, so labels and acknowledgements should never be treated as proof of official rescue involvement.
- **History and connectivity.** The app keeps a bounded in-memory feed. It does not persist alerts across reloads or queue alerts for later delivery.

## Project status

| Status | Coverage |
| --- | --- |
| Implemented | Buddy links, GPS consent and freshness, shared distress alerts, unverified Dispatch View, delivery acknowledgements, and generated PWA assets. |
| Verified locally | Production build and ESLint. Focused checks covered packet validation, GPS expiry, and generated PWA files. No automated test script is configured. |
| Needs real-device testing | Peer delivery and timeout behavior across networks, GPS permission changes, mobile background behavior, installation, and offline app-shell reload. Offline peer communication has not been verified. |

## Roadmap

- Test buddy pairing and SOS delivery on physical devices across different networks.
- Evaluate clipboard and QR pairing with longer internal buddy IDs.
- Explore invite-scoped resort sessions with participant presence, last-seen timestamps, active alerts, and consent-based location sharing.
- Design verifiable dispatcher roles and retention rules before sharing sensitive data more broadly.
- Investigate local signaling and multi-hop mesh networking. Measure their behavior under real connectivity loss before making field-use claims.
