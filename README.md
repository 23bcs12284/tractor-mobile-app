# Tractor Manager — React Native CLI Mobile App

Independent, bare **React Native Community CLI** mobile application for managing tractor agricultural services, farmer records, work history, partial & bulk payments, PDF bills/receipts, offline-first SQLite synchronization, and Hindi/Hinglish/English voice input.

---

## Architecture

- **Framework**: React Native `0.89.1` (Community CLI, TypeScript, Hermes, New Architecture) — **zero Expo runtime dependencies**
- **Navigation**: `@react-navigation/native`, `@react-navigation/native-stack`, `@react-navigation/bottom-tabs`
- **State & Networking**: `@tanstack/react-query`, `axios`, `react-hook-form`, `zod`, `decimal.js`
- **Offline-First Storage & Sync**:
  - `react-native-sqlite-storage` (`src/offline/database.ts`) for local farmers, work entries, payments, settings, and pending sync queue
  - `@react-native-community/netinfo` (`src/offline/network.ts`) for online/offline detection
  - `src/offline/syncService.ts` & `src/offline/repository.ts` for idempotent synchronization and conflict handling
- **Security & Config**:
  - `react-native-keychain` (`src/utils/storage.ts`) for encrypted JWT access & refresh token storage
  - `react-native-config` (`src/config/env.ts`, `.env`) for environment-based API URL configuration
- **Voice Assistant**:
  - `@react-native-voice/voice` (`src/services/voiceService.ts`) with Android `RECORD_AUDIO` permission and online AI interpretation via backend `/api/voice/interpret`
  - Mandatory user confirmation before saving any voice-extracted data
- **PDF & Sharing**:
  - `react-native-print` (`src/utils/pdf.ts`) for bills, receipts, and farmer statements
  - `react-native-fs` + `react-native-share` for CSV/JSON export and WhatsApp sharing

---

## Prerequisites

- **Node.js** `>= 20`
- **Java / OpenJDK** `17` or `21` (for Android Gradle builds)
- **Android SDK** (`ANDROID_HOME` configured, e.g. `~/Library/Android/sdk`)
- **Xcode & CocoaPods** (macOS only, for iOS builds)
- **Tractor Management Backend** running locally or remotely (Express + PostgreSQL)

---

## Environment Setup

1. Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

2. Edit `.env` with your backend API URL:

```env
# Physical Android phone on local Wi-Fi (replace with your Mac's local IP)
API_URL=http://192.168.1.13:4000/api

# Android Emulator alternative:
# API_URL=http://10.0.2.2:4000/api

# iOS Simulator / local machine alternative:
# API_URL=http://localhost:4000/api

APP_ENV=development
```

> **Note:** After changing `.env`, restart Metro with cache reset (`npx react-native start --reset-cache`) and rebuild Android/iOS so `react-native-config` picks up the updated native build config. Never commit `.env` to Git.

---

## Installation & Development Commands

```bash
# Install JavaScript dependencies
npm install

# Start Metro bundler
npm start

# Run on Android device or emulator
npm run android

# Run on iOS simulator (requires CocoaPods: cd ios && pod install && cd ..)
npm run ios

# Run TypeScript check
npx tsc --noEmit

# Run Jest unit tests
npm test
```

---

## Building Android APK

```bash
cd android
./gradlew assembleDebug
```

The debug APK will be generated at:
`android/app/build/outputs/apk/debug/app-debug.apk`

For release builds, configure signing in `android/app/build.gradle` and run:

```bash
cd android
./gradlew assembleRelease
```

---

## iOS Setup

On macOS with CocoaPods installed:

```bash
cd ios
pod install
cd ..
npm run ios
```

---

## Key Features

- **Simplified Add Work**: Select Farmer, Work Type (`Rotavator` / `Cultivator`), Field Condition (`Sukha` / `Kado`), and duration in minutes. Total amount is calculated automatically from Settings rates using `decimal.js`: `(Rate ÷ 60) × Minutes`.
- **Payment Ledger & Bulk Allocation**: Record partial payments, allocate a single payment across multiple outstanding work entries atomically, and support payment reversals.
- **Offline-First Mode**: Create/edit farmers and work entries offline in SQLite; pending records sync automatically when connectivity returns.
- **Voice Assistant (Online)**: Speak naturally in Hindi, Hinglish, or English (e.g., *"Ramesh ke khet mein rotavator se sukha jutai 30 minute kiya"*), review extracted fields, edit if needed, and confirm before saving. Offline mode gracefully disables voice recognition and keeps manual entry fully functional.
- **PDF Bills, Receipts & WhatsApp Share**: Generate formatted INR bills/statements and share summaries via WhatsApp.
