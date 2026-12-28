# My Diet

A personal iPhone app for calorie counting, meal planning and staying on track. Built with Expo (React Native). Everything is stored on the phone; there's no account and no server.

## What it does

| Tab | |
|---|---|
| **Today** | Calories left (ring), a big **Burned − Eaten = Deficit** box (green while you're within target, red once you go over), protein/carbs/fat bars, breakfast/lunch/dinner/snacks. Planned foods show up with a checkbox: tap it when you eat the food and it's logged. Each meal has a **⏭️ Skip** button (also on the meal notification): a skipped meal gets no more reminders, counts as done on the checklist, and isn't graded. Its planned calories and protein come off that day's report card targets, so eating less isn't marked as a miss. **Undo skip** brings it back. Also water glasses and daily habits. Starts with a **“Did you do it?”** checklist of everything due today (weigh-in, each planned meal, grocery checks, your own reminders); ticking an item stops its remaining alerts for the day. Burned is resting burn from the formula with that day's weigh-in + that day's steps × weight × 0.0004; today's is "so far". Each day's report card shows the deficit too. |
| **Plan** | One fixed Monday–Sunday week that repeats every week: set breakfast, lunch, dinner and snacks for each weekday once. Copy a day to other days (e.g. Monday → all weekdays). Ticking foods off happens on Today, per date. Tap a planned food to **edit** it in place: change the amount in its own unit (eggs, servings, g, mL, cups), with calories and protein updating as you go, rename it, or move it to another meal. Tap **+ Today** on any planned food (from any day) to log it straight to today's diary under the same meal; tap **✓ Today** again to undo. |
| **Foods** | All your saved foods and recipes in one place: search, filter to foods or recipes, and tap one to **edit** or delete it. Editing a food or recipe updates it everywhere it's in your weekly plan; food you already logged keeps the numbers it had. In a recipe, tap an ingredient to change its amount (the calories follow: 800 g → 600 g scales them) or type its numbers in. |
| **Shop** | Grocery list of **tomorrow's** planned food (foods merged, with servings counted); it moves on a day every day, and ‹ › looks at other days. Check items off and add your own extras. Pantry staples (water, salt, pepper, spices, seasonings, cooking spray) stay off the list under **🏠 At home**; tap **🏠 Have it** on anything else you keep at home, or **+ Add to list** to bring one back. |
| **Reps** | Daily reps proof from Strengthside: add a screenshot of today's reps each morning and one showing them finished. The AI reads each one (exercises, done vs goal), rejects other days' and already-used screenshots, and the 💪 phone locks wait on them. |
| **Reminders** | Make your own notifications for anything: your text, any number of times a day, chosen days (or a one-time date), "every few hours" helper, on/off switches and a "send me a test" button. Meal and grocery reminder settings live here too. |
| **Report card** | **Daily report card** (A–F for calories, protein, no fast food, no candy/desserts, water, steps, weigh-in, last night's bedtime, creatine, the 15 workout, daily reps, habits and the to-do list, plus an overall grade). Fast food = logged with Snap a meal or Fast food / eating out as fast food or takeout; candy/desserts = flagged by the AI or by the food's name (protein bars and shakes don't count). A day with nothing logged doesn't pass either rule. Also a **history** of every past report card: a **month calendar** with each day's grade (and the month's average), or a list grouped by week with weekly averages. Tap any day to open its report card. Today is graded on pace and locks in at 10 PM. Also streaks, the weight chart, a **weight calendar** (each day's weigh-in on a month grid, green when down from the last one and red when up; tap a day to log, change or delete its weight) and weigh-ins. |
| **Me** | Calorie target (Mifflin-St Jeor + step-based active calories − weekly loss pace, or your own number), Apple Health connection, steps vs Apple burn comparison, water goal, habits, AI key, automatic daily backups (last 30 kept, restore any day, save a copy to Files / iCloud Drive). |
| **Work** | Your one work website inside My Diet, so it opens even while the phone is locked. Only that site loads; links elsewhere are blocked (Google / Microsoft / Apple sign-in pages allowed). A new address waits until tomorrow once Phone locks is on. |

### Apple Health
Connect on the Me tab. The app reads steps, Active Energy, Resting Energy and sleep (Apple's energy figures are shown for comparison only), and never writes anything. With at least 3 days of steps, your daily burn becomes the 7-day average of each day's resting burn (Mifflin-St Jeor formula from that day's weigh-in, your height and age; Apple's Resting Energy isn't used, it reads ~15% high) + **active calories from steps**: that day's steps × that day's weight (kg) × 0.0004. Days without a weigh-in use your last one before it (walking burns ~0.5 cal per kg per km above resting, and 1 km ≈ 1,300 steps). That assumes flat ground, so it's a floor. Apple's Active Energy isn't used for the target because it's far less accurate than its step count. The **Burn: steps vs Apple** card on the Me tab shows both totals side by side for today (so far) and as a 7-day average, with the difference in calories and %, plus a day-by-day table. Days with a workout are flagged, since steps miss lifting, cycling and the like. HealthKit needs the installed app (TestFlight). In Expo Go and the web preview the button explains that.

### Recipes
On the Foods tab, **🍳 + New recipe**: name it, add ingredients from the food database (by the piece, grams, ounces, or **tbsp / tsp / cup**, using per-ingredient weights such as 13.6 g per tbsp of oil), set how many servings it makes, and type the instructions one step per line. It saves as a food with per-serving nutrition, shows up in Add food search (🍳), and can go in your weekly plan. On the Today and Plan tabs, tap a recipe to see its ingredients and numbered steps (with **✓ Mark eaten** on Today). The shopping list lists a planned recipe's ingredients instead of the recipe, and the grocery nudges say "ingredients for …".

### Protein
Your protein target is at least **150 g a day** (change it on the Me tab under "Protein: at least"). Carbs and fat share the rest of your calories. The Plan tab shows each day's planned calories, protein, carbs and fat at the top, plus protein per meal, and tells you how many grams short you are.

### Food database
"Add food" searches about 6,500 built-in foods (calories, protein, carbs and fat per 100 g) plus your own saved foods. It works offline. Foods you count (eggs, fruit, slices of bread or toast, bagels, tortillas, bacon strips, potatoes and so on, about 380 in all) are logged by the piece with a **− 1 +** counter, e.g. 1 large egg = 50 g = 78 cal. Everything you weigh (ground beef, chicken, rice, pasta) takes grams or ounces. Portion sizes are USDA household measures, in `src/portions.ts`. Turn on "Save this amount" to make it a one-tap favourite.

**Barcode scanning**: tap **▥ Scan** in "Add food" and point the camera at a package. The product is looked up in [Open Food Facts](https://world.openfoodfacts.org) (free, open, good Canada/US coverage; ODbL licence). The serving size from the label is filled in for you. Scanned products are remembered, so the next scan is instant and works offline. If a product isn't in Open Food Facts, enter the label numbers once and the app links them to that barcode. You can also type the barcode number if the camera won't focus.

Data: USDA FoodData Central SR Legacy (public domain), packaged as the [TempoLife food dataset](https://tempolife.app) (CC-BY-4.0). `scripts/build-foods.py` regenerates `src/data/foods.json`.

### Reminders
- **Your own reminders**: anything you want, e.g. "💧 Drink water" every 2 hours from 9 to 9, or "⚖️ Weigh in" Mondays at 7.
- **Meal reminders**: at each meal time (adjustable) you get a notification listing what's planned, e.g. "🥗 Lunch time — On your plan: Chicken salad, Apple". Meals you've already ticked off are skipped.
- **“✅ Did it” buttons**: meal, grocery and custom alerts have a button that ticks the item off (it opens the app for a moment, which keeps it reliable even if the app was closed). The weigh-in alert has **⚖️ Log weight**: type your weight right in the notification.
- **Water**: a flat daily goal (default 1 gallon / 128 oz, change it on the Me tab), split into 5 reminders of about 26 oz at 8 AM, 11 AM, 2 PM, 5 PM and 8 PM (times adjustable). Each reminder repeats every 15 minutes for 45 minutes until that portion is logged (reminder 3 is satisfied once you've logged 3 portions that day). Tap **💧 Drank it** on an alert to log that amount; once you hit the goal the rest stop for the day. Follow-ups can be set to off, 15, 30, 45 or 60 minutes.
- **Workouts** (Me tab): weekly sessions like Sunday and Thursday soccer, for reminders and the Today checklist. Their calories are **not** added to your burn: burn is resting + steps only, so it's a conservative floor (rowing, ski erg, lifting etc. aren't counted).
- **Report card alert**: every evening at 9:30 PM (adjustable): tap it to open today's report card.
- **Bedtime** (your target, default 10:30 PM): a wind-down alert 30 min before, then a bedtime alert and "Still up?" every 15 min for 45 min until you tap **🛏️ I'm in bed** (on the alert or the Today checklist, evenings only). If your watch tracks sleep, Apple Health fills in nights you forget to tap and adds hours slept. Any sleep under 2 hours counts as a nap and is left out, so an early-evening doze on the couch isn't mistaken for bedtime. Last night's bedtime is graded on the report card (10 min grace, then down about a grade per 7–8 min late) and has a Bed on time streak.
- **Weigh-in reminder**: every 10 minutes from 7:00 to 10:00 AM until you log today's weight (on the Today checklist, the Report card tab, or right in the alert; tap the alert to jump there). Window and interval (5/10/15/30 min) are adjustable. Uses 19 of iPhone's ~64 alert slots (37 at every 5 min), so meal alerts are planned a few days ahead and topped up each time you open the app.
- **Grocery checks**: every day at 11:00 AM ("Got everything for today?") and 5:00 PM ("Ready for tomorrow?"), listing the foods planned for that day so you can grab anything missing. Both times are adjustable; days with nothing planned (fasting days) are skipped. These repeat weekly from your plan, so they keep coming every day even if you don't open the app.

Reminders are local notifications. Your own repeating reminders keep going on their own. Meal and grocery reminders are scheduled 7 days ahead each time you change the plan or open the app, so open it at least once a week to keep those going. iPhone allows about 64 scheduled alerts per app, and the Reminders tab shows how many you're using.


### AI recipe scanning
- One-time setup: on the **Me** tab, under **🤖 AI scanning**, paste an API key from console.anthropic.com → API Keys. The key is kept in the iPhone Keychain and sent only to Anthropic.
- On the **Foods** tab, go to **🍳 + New recipe** → **📷 Scan recipe photo**, then take a photo or pick a photo/screenshot of a recipe.
- Claude (claude-opus-5-5) reads the name, servings, ingredients with amounts, and steps. Each ingredient is matched to the food database for its nutrition. Ingredients marked ⚠️ had no database match, or Claude's estimate disagreed with the database; check those.
- If Opus declines a photo, the API retries it on a fallback model (server-side fallbacks).
- About 3–5¢ per photo, billed to your Console credit.
- **Meal photos:** on the **Today** tab, tap **📸 Snap a meal** (or 📸 next to a meal's + Add food). Items are logged as one-offs: never saved to My foods or offered as recent foods. Pick where the food is from (eaten-out food is estimated on the high side on purpose), then take a photo, choose a photo or **screenshot** (a menu, a nutrition label, or a nutrition table from a chat or website: its numbers are used as given), or just **describe it** ("200 g raw 96/4 ground turkey"). Say which part you ate if the image shows more ("just the turkey"). Then answer Claude's follow-up questions to refine the estimate. Each item is logged separately. About 5–10¢ per estimate.
- **Nutrition labels:** in **Enter manually** (Add food) or **+ New food** (Me tab), tap **📷 Scan nutrition label**. It fills in the name (if visible), serving size, calories, protein, carbs and fat for one serving. About 1–2¢ per photo.

### Budget
The **Budget** tab tracks spending from your card and bank apps. Everything stays on the phone.
- **Accounts:** add each account (name, which app it's in, credit card or bank account). Each has its own screen and upload.
- **Upload:** screenshot the account's transaction list and upload it. Claude reads each screenshot (one per call, shrunk to 2000 px; the images aren't kept). Rows are checked: a valid date, an amount rounded to cents, a merchant name; unknown categories become Other.
- **Duplicates:** each transaction gets an id from date, amount, merchant and account, and ids already saved are skipped (your category stays). Two identical purchases in the same screenshot both count. A pending charge that later posts (even for a different amount, like a tip) replaces the pending one.
- **Undo:** ↶ Undo at the top of the Budget tab takes back the last change (accept, category, Personal/Business, remove, upload), up to 30 steps while the app is open.
- **Category editor:** Budget → Categories: add, rename, reorder and delete categories and set each budget. A rename updates its transactions, rules and budget; a delete moves them to Other.
- **Categories and rules:** change a transaction's category (or add your own); tap **Always** to make a rule for merchants like it. Rules apply to new uploads and to the ones already saved.
- **Balance check:** Claude also reads the account balance shown in the screenshot, and My Diet compares it with a starting balance plus every saved transaction since. A gap means something is missing.
- **Review:** new transactions land in "To review" on the main page; check the category and tap Accept. Similar merchants (store numbers and locations ignored) are grouped, with one category and one Accept for the group. Budget results show once the list is clear.
- **Month check:** each account's month is checked for stretches with no transactions (a missing start, end or middle), which usually means a skipped screenshot.
- **Personal / Business / Lourdes / New Street:** every transaction is marked Personal, Business, or one of the two rentals before it can be accepted (ones accepted earlier come back to review). Accounts and rules can set it automatically, and a rule remembers the choice you make on a transaction it matches. Results and budgets are separate for each.
- **Income:** two built-in categories, Business income and Personal income. Money coming into a bank account starts as one of them (an RBC bank account defaults to Business income; change it on the account screen). You still accept each one. Income and Payment are not spending; results show income next to spending.
- **Budgets:** a monthly budget per category (Personal and Business); bars turn amber at 85% and red when over. "Payment" (payments to the card) isn't spending.
- **Lock (Toronto time):** every account uploaded today → open (an account is due from the day it was added). Otherwise from 6:30 pm the whole app shows only the upload screen (and Screen Time locks the phone), and a missed day locks from the next morning. Tests: `npx tsx --test scripts/budgetLock.test.mjs scripts/budget.test.mjs`.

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

### Option B: Install it as a real app with TestFlight (no Mac needed)
A GitHub Actions workflow (`.github/workflows/ios-testflight.yml`) builds the app on a GitHub-hosted Mac, signs it with your Apple Developer account and uploads it to TestFlight. The one-time setup takes about 15 minutes in your phone's browser. Follow **[docs/TESTFLIGHT.md](docs/TESTFLIGHT.md)**.

## Development
```bash
npx tsc --noEmit   # typecheck
npx eslint .       # lint
```
Code layout: `App.tsx` (tabs, first-run setup, reminder sync) · `src/screens/*` · `src/components/*` · `src/calc.ts` (targets, units, dates) · `src/streaks.ts` · `src/shopping.ts` · `src/reminders.ts` · `src/store.tsx` (on-device storage).

## Instant updates
Pushing to the app branch publishes the JavaScript to EAS Update (`.github/workflows/ota-update.yml`, needs the `EXPO_TOKEN` secret). The app checks on launch and on return to the foreground, then offers to restart. The runtime version uses the `fingerprint` policy, so updates that need new native code wait for a TestFlight build. Setup: docs/TESTFLIGHT.md, step 7.

## Phone locks (Screen Time)

Reminders tab → **🔒 Phone locks** (needs a TestFlight build that includes it). Allow Screen Time, choose **Every app** (pick the apps that always stay open, and add My Diet there) or **Apps I pick**, then turn on what unlocks them:
- **💧 Water:** at each water reminder time (plus 0, 15, 30 or 60 min of grace) your apps lock until that portion is logged.
- **⚖️ Weigh-in:** apps lock at the end of the weigh-in window until today's weight is logged.
- **💪 Morning reps screenshot:** apps lock from the start of the weigh-in window until today's reps screenshot is added on the Reps tab.
- **💪 Reps finished:** apps lock from 5 PM (adjustable) until a screenshot shows today's reps done.
- **💊 Creatine:** apps lock at 10 AM and 7 PM (set in the Creatine card) until that 5 g dose is ticked off on Today or with ✅ Did it on its reminder.
- **🌙 Bedtime:** everything but your Always open apps locks from 10:30 PM to 6:00 AM (adjustable). Nothing unlocks it early.

**Can't loosen on impulse:** once Phone locks is on, anything that makes the locks easier (turning a lock off, a later lock or weigh-in time, fewer or later water times, a lower water goal, more Always open apps, fewer apps to lock) is refused while a lock is on and otherwise starts tomorrow. Stricter changes apply right away. For a hard lock, have someone else set a Screen Time passcode (Settings → Screen Time → Lock Screen Time Settings) and block deleting apps (Content & Privacy Restrictions → App Store Purchases → Deleting Apps → Don't Allow).

Locked apps show a "Drink water first" screen; its button sends a notification that opens My Diet. Logging the task unlocks right away; locks clear at 23:59. It runs on Apple's Screen Time (Family Controls), so phone calls and Settings always work and you can switch it off in Settings → Screen Time. Code: `src/locks.ts`, `src/components/PhoneLocksCard.tsx`, the extension targets in `targets/`.

