# Firebase A/B Testing & Retention Guide — Vozual

Vozual already ships `@react-native-firebase/remote-config` (`AppAccessConfigService.ts`) and `@react-native-firebase/analytics` (`AnalyticsService.ts`), so retention experiments run without publishing a new store binary.

## 1. Remote Config Parameters

| Key | Type | Default | What it controls |
| :--- | :--- | :--- | :--- |
| `initial_mode_tab` | string | `"learn"` | Starting tab (`"learn"`, `"speak"`, or `"listen"`). Invalid values fall back to `"learn"`. |
| `welcome_hook_enabled` | boolean | `true` | Shows or skips the 30-second first-run avatar greeting (`WelcomeHookModal`). |
| `daily_challenge_first` | boolean | `true` | Places the Daily Challenge card above (`true`) or below (`false`) the quick tools on `LearnHomeScreen`. |

## 2. Target Analytics Events (Privacy-Safe)

| Event | Key parameters | Good for measuring |
| :--- | :--- | :--- |
| `lesson_completed` | `unit_id`, `sign_count`, `streak_days`, `built_phrase`, `real_speed` | First-session learning activation & completion |
| `daily_challenge_completed` | `streak_days`, `sign_count` | Daily habit & return engagement |
| `mode_selected` | `mode`, `source` | Tab adoption (`learn` / `speak` / `listen`) |
| `welcome_hook_action` | `action` (`select_mode` / `skip`) | Onboarding hook conversion |

No speech transcripts, phrases, glosses, emails, or UIDs are ever logged (`BLOCKED_PARAM_KEYS` in `AnalyticsService.ts`).

## 3. How to Create an Experiment in Firebase Console

1. Open **Firebase Console → Engage → A/B Testing → Create experiment → Remote Config**.
2. Choose the target app (Android / iOS) and set the exposure percentage (for example, 50% / 50%).
3. Select one primary goal metric:
   - **Retention** (built-in Firebase 1-day / 7-day retention) or
   - **Event**: `lesson_completed` or `daily_challenge_completed`.
4. Add variants for the Remote Config key (e.g. `welcome_hook_enabled`: Control `true` vs. Variant A `false`, or `initial_mode_tab`: Control `"learn"` vs. Variant A `"speak"`).
5. Start the experiment and monitor statistical significance before rolling out the winner to 100% in Remote Config.
