# My Diet

A personal iPhone app for calorie counting, meal planning and staying on track. Built with Expo (React Native). Everything is stored on the phone; there's no account and no server.

## What it does

| Tab | |
|---|---|
| **Today** | Calories left (ring), protein/carbs/fat bars, breakfast/lunch/dinner/snacks. Planned foods show up with a checkbox: tap it when you eat the food and it's logged. Also water glasses and daily habits. |
| **Plan** | Monday–Sunday week calendar. Fill in breakfast, lunch, dinner and snacks for each day. Shows planned calories against your target. You can copy last week's plan. |
| **Shop** | Grocery list built from the week's plan (foods merged, with servings counted). Check items off and add your own extras. |
| **Progress** | Streaks (on target, followed plan, logged food, water goal, all habits) with current run, best run and the last 14 days. Weight log with a trend chart and a goal date. |
| **Me** | Calorie target (Mifflin-St Jeor + activity − weekly loss pace, or your own number), water goal, reminder times, habits, saved foods, backup export. |

### Reminders
- **Meal reminders**: at each meal time (adjustable) you get a notification listing what's planned, e.g. "🥗 Lunch time — On your plan: Chicken salad, Apple". Meals you've already ticked off are skipped.
- **Grocery reminder**: once a week on the day and time you choose, listing what's still unchecked on the shopping list. A Saturday or Sunday trip shops for the coming week.

Reminders are local notifications. The app schedules the next 7 days each time you change the plan or open the app, so open it at least once a week to keep them going.

## Running it on your iPhone

### Option A: Expo Go (free, fastest)
1. Install **Expo Go** from the App Store on your iPhone.
2. On a computer with Node.js 20+: 
   ```bash
   git clone <this repo> && cd diet-app
   npm install
   npx expo start
   ```
3. Scan the QR code with the iPhone camera. The app opens in Expo Go.

The computer has to be running `npx expo start` while you open the app this way. That makes it good for trying the app out, not for daily use.

### Option B: Install it as a real app (recommended for daily use)
You need an **Apple Developer account** ($99 USD/yr) to install your own app on your iPhone permanently. You don't need a Mac: Expo's cloud builds it.

```bash
npm install -g eas-cli
eas login                      # free Expo account
eas build -p ios --profile production   # Expo walks you through Apple sign-in & certificates
eas submit -p ios              # uploads to App Store Connect
```
Then open **TestFlight** on your iPhone and install it. It stays private to you, with no App Store review for personal TestFlight use. Before your first build, change `ios.bundleIdentifier` in `app.json` (`com.personal.mydiet`) to something unique to you.

## Development
```bash
npx tsc --noEmit   # typecheck
```
Code layout: `App.tsx` (tabs, first-run setup, reminder sync) · `src/screens/*` · `src/components/*` · `src/calc.ts` (targets, units, dates) · `src/streaks.ts` · `src/shopping.ts` · `src/reminders.ts` · `src/store.tsx` (on-device storage).
