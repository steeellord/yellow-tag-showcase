# Yellow Tag

**Ride-sharing and fare-splitting for VIT Vellore students.** Find people heading the same way — airport, railway station, Bengaluru, Pondicherry — share a taxi, auto, car or bike, and split the fare automatically.

Yellow Tag is two clients on **one shared backend**:

- a **native iOS app** written in SwiftUI, and
- a **website** (Next.js) at [drovanova.in](https://www.drovanova.in) that also serves the REST API the iOS app talks to.

Both read and write the same Postgres database (Supabase) and share the same Clerk accounts, so a ride posted on the phone shows up on the website instantly and vice versa.

<p align="center">
  <img src="screenshots/01-yellow-tag-home-map.png" width="24%" alt="Explore: map of live rides with real road routes">
  <img src="screenshots/02-yellow-tag-trips.png" width="24%" alt="Trips: ride tickets for hosting and joined rides">
  <img src="screenshots/03-yellow-tag-profile.png" width="24%" alt="Profile with avatar and perks">
</p>
<p align="center">
  <img src="screenshots/04-yellow-tag-website-home.png" width="74%" alt="Yellow Tag website home page">
</p>

> Screenshots use demo accounts and demo rides; no real user data is shown.

## Status

**Finished and device-tested, not yet on the App Store.** The iOS app runs on a real iPhone (signed with a free personal team) and the website is live at [www.drovanova.in](https://www.drovanova.in). App Store / TestFlight release and true server push notifications are waiting on a paid Apple Developer Program membership — the server-side APNs sender is already written and is a no-op until its keys are configured.

## Features

**Finding a ride**
- Live map of open rides, each drawn along its real road route (MapKit directions on iOS, Leaflet on the web)
- Ride cards with route colour, departure time, price per head and seats left
- Date and time filter, search, and popular campus destinations
- Ride detail sheet with host profile, seat picker and "Request seat"

**Hosting a ride**
- 4-step host flow: route → date & time → vehicle & seats → fare, with an automatic fare suggestion
- Remembers your last choices and offers "post again" for repeat trips
- Edit or cancel a ride; riders are notified with the updated fare

**Trips & riders**
- Ticket-style trip cards: Hosting, Joined and Requests (received / sent)
- Approve or decline requests; approved riders get an OTP for boarding
- Fare is re-split automatically when people join or leave

**Chat & notifications**
- One group chat per ride for the host and approved riders, with system notices for joins, leaves, edits and fare changes
- Direct messages, in-app banners, sounds synced with CoreHaptics patterns
- Local reminders (30 min before departure, pending requests) and light daily nudges; APNs push ready on the server

**Safety & trust**
- Safety Center (shake the phone to open it), report a user or ride, block users
- Server-side rate limits on posting, joining, messaging, reports and pings
- Row-level security on every table; account deletion (App Store requirement)

**Profile**
- Collectible avatars unlocked by riding and hosting, perks, light and dark mode
- Admin console for moderation and broadcast notices

## Tech stack

| Layer | Technology |
| --- | --- |
| iOS app | Swift, SwiftUI (iOS 26, Liquid Glass), MapKit, CoreHaptics, UserNotifications, URLSession, Keychain |
| Website | Next.js 15 (App Router), React, TypeScript, Tailwind CSS 4, Leaflet / React-Leaflet |
| API | Next.js route handlers on Vercel (serverless, Seoul region for low latency to India) |
| Database | PostgreSQL on Supabase, accessed through Prisma ORM |
| Auth | Clerk (Google sign-in; the iOS app uses Clerk's Frontend API directly) |
| Push | Apple Push Notification service (token-based `.p8` auth) |

```
iOS app (SwiftUI) ──┐
                    ├──► Next.js API on Vercel ──► Prisma ──► Supabase Postgres
Website (Next.js) ──┘            │
                                 └──► Clerk (auth) · APNs (push)
```

## Repository layout

```
ios/          Xcode project (YellowTag.xcodeproj) and SwiftUI sources
web/          Next.js website + REST API, Prisma schema and migrations
screenshots/  Images used in this README
```

## Running it yourself

**Website / API**

```bash
cd web
cp .env.example .env.local   # add your own Supabase and Clerk keys
npm install
npx prisma migrate deploy
npm run dev
```

**iOS app**

1. Open `ios/YellowTag.xcodeproj` in Xcode 26 or later.
2. In *Signing & Capabilities*, choose your own development team.
3. In `ios/YellowTag/YellowTagAPI.swift`, set your Clerk publishable key and point the base URL at your own deployment.
4. Run the `YellowTag` scheme. Debug builds accept the launch argument `-YTDemo` to load demo data without signing in.

## About this repository

This is a portfolio showcase copy of a private project, published without its git history. All keys, credentials, database files, admin tooling and personal data have been removed or replaced with placeholders (see `web/.env.example`). It is shared for viewing; no open-source license is granted.

## Credits

Avatar artwork uses [DiceBear](https://www.dicebear.com) styles: Notionists, Lorelei and Glass (CC0 1.0); Micah by Micah Lanier, Adventurer by Lisa Wischofsky and Personas by Draftbit (CC BY 4.0). The "Signature" avatars, logo and sounds are original.
