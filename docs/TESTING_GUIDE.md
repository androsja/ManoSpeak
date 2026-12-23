# Testing Guide — Vozual

## 1. Machine Learning Testing (`ml/`)
ML tests focus on landmark coordinate extraction, normalization logic, and model shape contracts. We use `pytest` as our testing framework.

### Mocking Landmark Coordinates
To test normalizers and coordinate transformers, we mock joint coordinates rather than loading full media files.
Example mock coordinate test in `ml/tests/test_normalizer.py`:
```python
import numpy as np
import pytest
from src.normalizers import PoseNormalizer

def test_translation_invariance():
    # Construct a dummy skeleton with shoulders and hands
    # Shoulder Left: [0.5, 0.5, 0.0], Shoulder Right: [-0.5, 0.5, 0.0]
    # Hand Left: [0.2, 0.2, 0.0]
    pose_landmarks = np.array([
        [0.5, 0.5, 0.0],   # Shoulder L (Idx 11)
        [-0.5, 0.5, 0.0],  # Shoulder R (Idx 12)
        [0.2, 0.2, 0.0]    # Hand L (Idx 15)
    ])
    
    normalizer = PoseNormalizer()
    normalized = normalizer.normalize(pose_landmarks)
    
    # torax center should be at [0.0, 0.5, 0.0] after translation centering
    assert np.allclose(normalized[0] + normalized[1], 0.0)
```

### Run ML Tests
```bash
cd ml
poetry run pytest
```

## 2. Mobile Testing (`mobile/`)
Mobile tests assert component layouts, translation state triggers, and the text-to-speech bridge. We use Jest and `@testing-library/react-native`.

### Testing Sliding Window Buffer
Example unit test for the coordinate frame buffer in `mobile/src/services/__tests__/FrameBuffer.test.ts`:
```typescript
import { FrameBuffer } from '../FrameBuffer';

describe('FrameBuffer Sliding Window', () => {
  it('should maintain a fixed size window and discard old frames', () => {
    const buffer = new FrameBuffer(30); // 30 frames window size
    
    // Fill buffer with 35 dummy coordinate vectors
    for (let i = 0; i < 35; i++) {
      buffer.push(new Float32Array(543 * 3).fill(i));
    }
    
    expect(buffer.length).toBe(30);
    expect(buffer.get(0)[0]).toBe(5); // Oldest frame in buffer should be index 5
  });
});
```

This test verifies bounded storage only. A 30-frame buffer is not a sign-duration,
segmentation, or recognition requirement. Recognition tests must preserve variable
duration and use the scenarios and held-out gates in `EVALUATION_PROTOCOL.md`.

### Recognition Acceptance

Automated tests cover deterministic decoding, blank runs, repeated signs, unknown
motion, chunk boundaries, and duplicate TTS commits. Dataset acceptance additionally
requires signer/source/session-disjoint manifests and cannot be replaced by unit tests.

### Run Mobile Tests
```bash
npm --prefix mobile test -- --runInBand
npm --prefix mobile run typecheck
npm --prefix mobile run lint
```

## 3. Firebase Notification Testing

Notification changes cross the Functions and mobile modules. Run both module
gates from the repository root:

```bash
npm --prefix functions run check
npm --prefix mobile test -- --runInBand
npm --prefix mobile run typecheck
npm --prefix mobile run lint
```

`functions run check` checks source syntax, runs the Functions unit tests, and
starts the Firestore Emulator for notification security-rule tests. It does
not deploy Functions, rules, indexes, App Check providers, or Cloud Scheduler.
The mobile Jest suite covers notification preference validation, explicit
permission/consent outcomes, FCM auto-init enable/disable,
callable registration/removal, token rotation and local token cleanup,
message-tap validation, inbox deduplication and local read state, offline
fallback, event validation, and English/Spanish UI. TypeScript and ESLint cover
the app integration.

When the native toolchains are available, run the Android and iOS simulator
build gates as well:

```bash
(cd mobile/android && ./gradlew :app:assembleDebug)
(cd mobile/ios && xcodebuild -quiet -workspace Vozual.xcworkspace -scheme Vozual -sdk iphonesimulator -configuration Debug -derivedDataPath /tmp/vozual-notifications-final CODE_SIGNING_ALLOWED=NO build)
```

The iOS command passed with the available ARM64 simulator architecture during
the 2026-12-23 final notification validation. Use
`xcodebuild -showdestinations` to select a simulator destination on another
machine if its Xcode version or simulator architecture requires one.

The completed local gates passed on 2026-12-23: the Functions check passed
its unit and Firestore Emulator rules tests; mobile Jest passed 154 suites
(1,157 tests passed, 1 skipped), and typecheck/lint passed. Android debug and
the generic iOS simulator build passed after the inbox and preferences UI was
added. ESLint reported 81 warnings and 0 errors. These results do not prove Firebase
Console setup, APNs delivery, production App Check, a deployed scheduler, or
receipt on a physical/store-installed app.
Test real push only with controlled installations and owner-approved
credentials; never use a production audience as a test target.
