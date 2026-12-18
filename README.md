# My Diet

A personal iPhone app for calorie counting, meal planning and staying on track. Built with Expo (React Native). Everything is stored on the phone; there's no account and no server.

## What it does

| Tab | |
|---|---|
| **Today** | Calories left (ring), protein/carbs/fat bars, breakfast/lunch/dinner/snacks. Planned foods show up with a checkbox: tap it when you eat the food and it's logged. Also water glasses and daily habits. |
| **Plan** | Monday–Sunday week calendar. Fill in breakfast, lunch, dinner and snacks for each day. Shows planned calories against your target. You can copy last week's plan. |
| **Shop** | Grocery list built from the week's plan (foods merged, with servings counted). Check items off and add your own extras. |
| **Reminders** | Make your own notifications for anything: your text, any number of times a day, chosen days (or a one-time date), "every few hours" helper, on/off switches and a "send me a test" button. Meal and grocery reminder settings live here too. |
| **Progress** | Streaks (on target, followed plan, logged food, water goal, all habits) with current run, best run and the last 14 days. Weight log with a trend chart and a goal date. |
| **Me** | Calorie target (Mifflin-St Jeor + activity − weekly loss pace, or your own number), water goal, habits, saved foods, backup export. |

### Food database
"Add food" searches about 6,500 built-in foods (calories, protein, carbs and fat per 100 g) plus your own saved foods. It works offline. Pick a food, enter grams or ounces, and it does the math. Turn on "Save this amount" to make it a one-tap favourite.

**Barcode scanning**: tap **▥ Scan** in "Add food" and point the camera at a package. The product is looked up in [Open Food Facts](https://world.openfoodfacts.org) (free, open, good Canada/US coverage; ODbL licence). The serving size from the label is filled in for you. Scanned products are remembered, so the next scan is instant and works offline. If a product isn't in Open Food Facts, enter the label numbers once and the app links them to that barcode. You can also type the barcode number if the camera won't focus.

Data: USDA FoodData Central SR Legacy (public domain), packaged as the [TempoLife food dataset](https://tempolife.app) (CC-BY-4.0). `scripts/build-foods.py` regenerates `src/data/foods.json`.

### Reminders
- **Your own reminders**: anything you want, e.g. "💧 Drink water" every 2 hours from 9 to 9, or "⚖️ Weigh in" Mondays at 7.
- **Meal reminders**: at each meal time (adjustable) you get a notification listing what's planned, e.g. "🥗 Lunch time — On your plan: Chicken salad, Apple". Meals you've already ticked off are skipped.
- **Grocery reminder**: once a week on the day and time you choose, listing what's still unchecked on the shopping list. A Saturday or Sunday trip shops for the coming week.

Reminders are local notifications. Your own repeating reminders keep going on their own. Meal and grocery reminders are scheduled 7 days ahead each time you change the plan or open the app, so open it at least once a week to keep those going. iPhone allows about 64 scheduled alerts per app, and the Reminders tab shows how many you're using.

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
