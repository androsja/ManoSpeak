# Interface and Design System — Vozual

## Brand Assets

App branding lives in `mobile/assets/images/vozual/`. The permanent VOZUAL Plus
subscription icon, upload export, original master, and provenance are indexed in
[`mobile/assets/images/vozual/plus/README.md`](../mobile/assets/images/vozual/plus/README.md).
Reuse these stored assets; regenerate or replace them only when the owner
explicitly requests a design change, retaining previous versions.

## 1. Visual Interface Architecture
Sign translation apps require a clear camera viewing space so that signers can monitor their own posture and ensure their hands stay within MediaPipe's tracking bounding boxes.

### UI Guidelines
- **Camera Viewport:** A central, unobstructed preview area. A subtle, low-opacity guide skeleton is overlaid on the user to provide visual feedback that landmarks are tracking successfully.
- **Translation Overlay:** Displays translated Spanish words at the bottom of the screen with a high contrast background (e.g., pure white text on semi-transparent dark gray `#121212` backgrounds).
- **Aesthetic System:** Sleek, modern dark mode. We avoid busy background patterns or neon decorations that might cause visual fatigue or interfere with hand tracking recognition.

## 2. Text-to-Speech (TTS) Synthesis System
To represent the signer with natural sounding spoken voices, the app implements fine-grained modulation parameters:

### Speech Controls
- **Dialect Selectors:** In Colombia, LSC features dialectal variations between departments. The app supports regional Colombian Spanish accents (Andean, Caribbean, Paisa) to match the user's origin.
- **Speech Rate Speed:** Configurable between $0.75x$ and $1.5x$ speed, allowing users to match the translation timing to their natural signing speed.
- **Pitch and Tone Modulation:** Custom sliders to alter voice pitch (low, medium, high), matching the signer's identity and gender preferences.

## 3. Audio Execution Architecture
- **Pre-Synthesis Loading:** ONNX voice models are pre-loaded in memory during application startup to eliminate first-sentence delay (first-sentence synthesis latency must stay below 80ms).
- **Buffer Queues:** Spoken audio fragments are synthesized and queued sequentially. If a translation is updated dynamically via sliding window refinements, the engine cancels outdated phrases instantly to prevent acoustic overlapping.

## 4. Settings and Subscription Discovery

- Open Settings from the avatar toolbar whether or not the user has signed in. Use two main tabs: **VOZUAL Plus** and **Settings**. Keep account management inside Settings, with a clear route to it instead of a third top-level tab.
- Put a prominent VOZUAL Plus plan-and-access card at the top. Show the active access state, the one confirmed Plus benefit, and a clear next action when the current store supports billing.
- On Android, a signed-out visitor's Plus action opens the account screen, where Google sign-in is visible. Explain that sign-in links the purchase, does not start a subscription, and is optional for free use. After sign-in, return to the Plus plans; Google Play then shows localized prices and confirms payment.
- Keep the Plus journey in the Plus tab from entry through account linking to plan selection. The access-time shortcut should open that tab rather than bypassing it. Keep a secondary sign-in entry under Settings > Account and privacy.
- Show the active free-access policy beside the Plus action. When the daily quota is enabled, read its minutes from Remote Config; when it is disabled, say free use currently has no minute limit. Never imply that paid Plus is needed for features currently available for free.
- Read the trial duration and free daily allowance from Remote Config wherever they are shown. Distinguish signed-out daily use, a new VOZUAL account's initial trial, daily free use after the trial, and verified Plus. Google and Apple sign-in receive the same account-trial policy. The backend saves the original account creation time; the client calculates the configured trial expiry. Do not describe this account trial as a store subscription offer or an automatic paid conversion.
- Provide the shared illustrated time guide from account activation, the Plus tab, and the plan sheet. Pair the small character illustrations with explicit text; never rely on drawings or color alone. In Settings, open the guide as a separate scrollable panel with a back action so the main Plus card remains compact and larger text can remain readable. Do not stack another native modal over Settings on iOS.
- Explain that trial days pass from VOZUAL account creation, reinstallation does not restart the same account's trial, active listening includes silence, stopping listening pauses usage, and the free daily balance resets at midnight without accumulating unused time. Creating an account or ending its trial must never be presented as a charge or an automatic subscription. When quota flags are off, the guide must describe the currently unlimited free access; local test timing must be labeled separately.
- Keep account and privacy controls under the Settings tab, on a clearly labeled account page with a back action. Show one compact panel at a time instead of a long vertical settings list, so every section is discoverable without a scrollbar. Size the sheet to its current panel. Account deletion must stay directly reachable from the account page.
- Read prices from the active store. On Android, let Google Play present plan-change timing, renewal terms and any charge before confirmation. Do not show a purchase action on a platform without a billing provider.
- Keep tab labels visible, expose the selected tab to screen readers, use at least 44 dp controls, and make content fit without a vertical scrollbar on the supported screen sizes.
