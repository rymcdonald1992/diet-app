# Getting My Diet onto your iPhone (no Mac needed)

GitHub builds the app on one of its Macs and uploads it to TestFlight. You do the one-time setup below in your phone's browser. Use **Safari**, and for Apple's and GitHub's sites tap **aA → Request Desktop Website** when a page is cramped.

Allow about 15 minutes. You need your paid Apple Developer account.

---

## 1. Register the app's ID with Apple
1. Go to **developer.apple.com/account** → **Certificates, IDs & Profiles** → **Identifiers** → **+**.
2. Choose **App IDs** → **App** → Continue.
3. **Description:** `My Diet`. **Bundle ID:** choose **Explicit** and enter something unique to you, e.g. `com.yourname.mydiet` (lowercase, no spaces). **Write it down.**
4. Under **Capabilities**, tick **HealthKit** (needed for Apple Health). Leave the rest unticked → Continue → Register.
   - Already registered it without HealthKit? Open the identifier, tick **HealthKit**, and tap **Save**.

While you're there, note your **Team ID**. It's under **Membership details** on the account page (10 characters, like `A1B2C3D4E5`).

## 2. Create the app in App Store Connect
1. Go to **appstoreconnect.apple.com** → **Apps** → **+** → **New App**.
2. **Platform:** iOS. **Name:** anything not already taken on the App Store, e.g. `My Diet RM` (only you will see it). **Language:** English. **Bundle ID:** pick the one from step 1. **SKU:** `mydiet1`. **User access:** Full Access.
3. Tap **Create**. You don't need to fill in anything else, because it never goes on the public App Store.

## 3. Make an API key (lets GitHub upload builds for you)
1. In App Store Connect → **Users and Access** → **Integrations** tab → **App Store Connect API** → **Team Keys**. The first time, you may need to tap **Request Access** and accept.
2. Tap **+** (Generate API Key). **Name:** `GitHub`. **Access:** **Admin**. Admin is needed so Xcode can create the signing certificate for you.
3. Note the **Issuer ID** (top of the page) and the **Key ID** (in the list).
4. Tap **Download API Key**. ⚠️ You can only download it once. It saves `AuthKey_XXXXXXXXXX.p8` to the Files app.
5. You'll need the file's text. In **Files → Downloads**, long-press the file → **Rename** → change `.p8` to `.txt`. Open it, then select all and copy. It starts with `-----BEGIN PRIVATE KEY-----`.

## 4. Put the values into GitHub
Go to **github.com/rymcdonald1992/diet-app** → **Settings** → **Secrets and variables** → **Actions**.

**Secrets** tab → **New repository secret**, four times:

| Name | Value |
|---|---|
| `ASC_KEY_ID` | Key ID from step 3 |
| `ASC_ISSUER_ID` | Issuer ID from step 3 |
| `ASC_KEY_P8` | the whole text of the key file, BEGIN/END lines included |
| `APPLE_TEAM_ID` | Team ID from step 1 |

**Variables** tab → **New repository variable**:

| Name | Value |
|---|---|
| `IOS_BUNDLE_ID` | the bundle ID from step 1, e.g. `com.yourname.mydiet` |

Then delete the key file from Files. GitHub keeps it encrypted and nobody can read it back, not even you.

## 5. Build
1. In the GitHub app or website: **Actions** → **iOS → TestFlight** → **Run workflow** → **Run workflow**.
2. It takes about 20–30 minutes. A green ✅ means it was uploaded. If it's a red ❌, send Claude the link to the failed run.

## 6. Install on your iPhone
1. Install **TestFlight** from the App Store.
2. In App Store Connect → your app → **TestFlight** tab → **Internal Testing** → **+** → create a group (e.g. "Me"), add yourself, and turn on **automatic distribution**.
3. Apple processes each build for 5–15 minutes. Then TestFlight on your iPhone shows **My Diet**. Tap **Install**.

---

### Later
- **New version:** run the workflow again. TestFlight offers the update and your data is kept.
- **Every 90 days** TestFlight builds expire. Run the workflow again before then.
- **Free build minutes:** a private repo gets 2,000 GitHub minutes a month, and Mac minutes count 10×, so you get roughly 6–8 builds a month for free.

## 7. Instant updates (optional, recommended)
Most app changes (screens, logic, reminders) can reach your phone in about 2–3 minutes, with no TestFlight build.

1. Make a free account at **expo.dev/signup**.
2. Go to **expo.dev → Account settings → Access tokens → Create token**. Name it `GitHub`, and copy the token.
3. In GitHub: **Settings → Secrets and variables → Actions → New repository secret**. **Name:** `EXPO_TOKEN`. **Secret:** paste the token.
4. The first **Instant update** run links the app to a new Expo project and commits that link. Then run one more TestFlight build, so the installed app knows where to look for updates.

After that, every change pushed to the app branch publishes an instant update. The app checks when you open it, downloads the update, and asks to **Restart now**. The **Me** tab footer shows which app code you're running.

Changes to native code (a new native library, permission or Apple capability) can't be sent instantly. Those need a TestFlight build. An instant update made for new native code only goes to builds that have that native code, so it can't break the installed app.
