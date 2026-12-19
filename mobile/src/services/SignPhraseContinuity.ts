import {MotionFrame, MotionPoint, SignMotion} from './CompactSignMotion';

export const PHRASE_CONTINUATION_GRACE_MS = 550;
export const PHRASE_COAST_TO_REST_RATIO = 0.32;

export type SignPlaybackRange = {
  continuationStartFrame: number;
  endFrame: number;
};

export type SignPlaybackRangeOptions = {
  trimTrailingReturn?: boolean;
};

export type MotionAuthoringStroke = {
  fromMs?: number;
  toMs?: number;
};

export type ContinuitySignMotion = SignMotion & {
  authoring?: {
    strokes?: readonly MotionAuthoringStroke[];
  };
};

export type PhraseArmBinding = {
  elbow: number;
  wrist: number;
  handStart?: number;
};

const HAND_WRIST_INDEXES = [33, 54];
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;
const LEFT_HIP = 23;
const RIGHT_HIP = 24;
const NEUTRAL_ZONE_RATIO = 0.5;
const NEUTRAL_ZONE_TOLERANCE = 0.015;
const MAX_CONTINUATION_PREFIX_RATIO = 0.4;
const COARTICULATION_RELEASE_RATIO = 0.38;
const COARTICULATION_STRENGTH = 0.82;

function valid(point: [number, number, number] | undefined): point is [number, number, number] {
  return Boolean(point && (point[0] !== 0 || point[1] !== 0 || point[2] !== 0));
}

function mean(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function neutralBoundaryY(frame: MotionFrame): number | undefined {
  const shoulderY = mean(
    [frame.bodyHands[LEFT_SHOULDER], frame.bodyHands[RIGHT_SHOULDER]]
      .filter(valid)
      .map(point => point[1]),
  );
  const hipY = mean(
    [frame.bodyHands[LEFT_HIP], frame.bodyHands[RIGHT_HIP]]
      .filter(valid)
      .map(point => point[1]),
  );
  if (shoulderY === undefined || hipY === undefined || hipY <= shoulderY) return undefined;
  return shoulderY + (hipY - shoulderY) * NEUTRAL_ZONE_RATIO;
}

function capturedHandY(frame: MotionFrame): number | undefined {
  const heights = HAND_WRIST_INDEXES.map(index => frame.bodyHands[index])
    .filter(valid)
    .map(point => point[1]);
  return heights.length > 0 ? Math.min(...heights) : undefined;
}

function continuationStartFrame(motion: SignMotion): number {
  const firstFrame = motion.frames[0];
  const firstHandY = capturedHandY(firstFrame);
  const firstBoundaryY = neutralBoundaryY(firstFrame);
  if (firstHandY === undefined || firstBoundaryY === undefined || firstHandY <= firstBoundaryY) {
    return 0;
  }

  // A recording may begin with the signer lifting both hands from their lap.
  // During a phrase that preparation is replaced by a direct transition from
  // the preceding sign. A sign that remains in the lower signing space is not
  // trimmed because that position may be linguistically meaningful.
  const searchEnd = Math.min(
    motion.frames.length - 1,
    Math.max(1, Math.floor(motion.frames.length * MAX_CONTINUATION_PREFIX_RATIO)),
  );
  for (let index = 1; index <= searchEnd; index += 1) {
    const handY = capturedHandY(motion.frames[index]);
    const boundaryY = neutralBoundaryY(motion.frames[index]);
    if (handY !== undefined && boundaryY !== undefined && handY <= boundaryY) return index;
  }
  return 0;
}

function activeFrameBeforeNeutralReturn(
  motion: SignMotion,
  startIndex: number,
  minimumIndex = 0,
): number {
  for (let index = startIndex; index >= minimumIndex; index -= 1) {
    const handY = capturedHandY(motion.frames[index]);
    const boundaryY = neutralBoundaryY(motion.frames[index]);
    if (
      handY !== undefined
      && boundaryY !== undefined
      && handY < boundaryY - NEUTRAL_ZONE_TOLERANCE
    ) return index;
  }
  return startIndex + 1;
}

function lastStrokeFrame(motion: ContinuitySignMotion): number | undefined {
  const strokes = motion.authoring?.strokes;
  if (!Array.isArray(strokes) || strokes.length === 0 || !Number.isFinite(motion.fps) || motion.fps <= 0) {
    return undefined;
  }
  const lastToMs = strokes.reduce<number | undefined>((max, stroke) => (
    typeof stroke?.toMs === 'number' && Number.isFinite(stroke.toMs) && stroke.toMs > 0
      ? (max === undefined ? stroke.toMs : Math.max(max, stroke.toMs))
      : max
  ), undefined);
  return lastToMs === undefined ? undefined : Math.round((lastToMs * motion.fps) / 1000);
}

function playbackEndFrame(
  motion: ContinuitySignMotion,
  continuationStart: number,
  trimTrailingReturn: boolean,
): number {
  const lastIndex = motion.frames.length - 1;
  let lastCapturedIndex = lastIndex;
  while (lastCapturedIndex > 0 && capturedHandY(motion.frames[lastCapturedIndex]) === undefined) {
    lastCapturedIndex -= 1;
  }

  let endFrame = lastCapturedIndex;
  if (lastCapturedIndex < lastIndex) {
    const finalHandY = capturedHandY(motion.frames[lastCapturedIndex]);
    const finalBoundaryY = neutralBoundaryY(motion.frames[lastCapturedIndex]);
    if (
      finalHandY !== undefined
      && finalBoundaryY !== undefined
      && finalHandY >= finalBoundaryY - NEUTRAL_ZONE_TOLERANCE
    ) {
      // Some captures finish with the hand dropping into the neutral zone and
      // then losing tracking. Stop on the preceding visible signing pose; IDLE is
      // responsible for the final return after the complete phrase.
      endFrame = activeFrameBeforeNeutralReturn(motion, lastCapturedIndex - 1);
    }
  }

  if (!trimTrailingReturn) return endFrame;

  // Stroke timestamps describe the primary movement, not necessarily the end
  // of the sign. A sign can hold or add a meaningful final pose after its last
  // stroke, so never use that metadata as a playback cutoff. Trim only a
  // captured return into neutral space; this keeps the full articulation while
  // still removing an unnecessary drop to rest between queued signs.
  const endHandY = capturedHandY(motion.frames[endFrame]);
  const endBoundaryY = neutralBoundaryY(motion.frames[endFrame]);
  const strokeEnd = lastStrokeFrame(motion);
  if (strokeEnd !== undefined) {
    const strokePoseY = capturedHandY(motion.frames[Math.min(strokeEnd, endFrame)]);
    // Authored stroke metadata marks the completed sign movement. If the hand
    // holds that pose afterward, the neutral-zone test must not mistake the
    // intended final pose for a return to rest (for example, HOY).
    if (strokePoseY !== undefined && endHandY !== undefined && Math.abs(endHandY - strokePoseY) <= 0.035) {
      return endFrame;
    }
  }
  if (
    endHandY !== undefined
    && endBoundaryY !== undefined
    && endHandY >= endBoundaryY - NEUTRAL_ZONE_TOLERANCE
  ) {
    return activeFrameBeforeNeutralReturn(
      motion,
      endFrame - 1,
      Math.max(continuationStart, strokeEnd ?? continuationStart),
    );
  }
  return endFrame;
}

export function signPlaybackRange(
  motion: ContinuitySignMotion,
  options?: SignPlaybackRangeOptions,
): SignPlaybackRange {
  const continuationStart = continuationStartFrame(motion);
  const endFrame = playbackEndFrame(
    motion,
    continuationStart,
    Boolean(options?.trimTrailingReturn),
  );
  return {
    continuationStartFrame: Math.min(continuationStart, endFrame),
    endFrame,
  };
}

function anchorIndex(frame: MotionFrame, binding: PhraseArmBinding): number | undefined {
  if (binding.handStart !== undefined && valid(frame.bodyHands[binding.handStart])) {
    return binding.handStart;
  }
  return valid(frame.bodyHands[binding.wrist]) ? binding.wrist : undefined;
}

/**
 * Creates presentation-only frames that start near the preceding hand pose
 * and converge to the untouched capture during the beginning of the sign.
 * Relative finger geometry, timestamps and every source frame remain intact.
 */
export function coarticulateSignMotion(
  motion: SignMotion,
  precedingFrame: MotionFrame,
  startFrame: number,
  endFrame: number,
  precedingBindings: readonly PhraseArmBinding[],
  targetBindings: readonly PhraseArmBinding[],
): SignMotion {
  // Coarticulation is safe only when both signs use the same anatomical hands.
  // Translating one arm of a two-handed sign to match a preceding one-handed
  // sign makes its first pose asymmetric and can change the sign itself.
  const precedingHandPattern = precedingBindings.map(binding => binding.handStart !== undefined);
  const targetHandPattern = targetBindings.map(binding => binding.handStart !== undefined);
  if (
    precedingHandPattern.length !== targetHandPattern.length
    || precedingHandPattern.some((isPresent, index) => isPresent !== targetHandPattern[index])
  ) return motion;

  const safeStart = Math.min(endFrame, Math.max(0, startFrame));
  const releaseFrames = Math.max(
    2,
    Math.round(Math.max(1, endFrame - safeStart) * COARTICULATION_RELEASE_RATIO),
  );
  const targetStartFrame = motion.frames[safeStart];
  const offsets = targetBindings.map((targetBinding, armIndex) => {
    const precedingBinding = precedingBindings[armIndex];
    if (!precedingBinding) return undefined;
    const fromIndex = anchorIndex(precedingFrame, precedingBinding);
    const toIndex = anchorIndex(targetStartFrame, targetBinding);
    if (fromIndex === undefined || toIndex === undefined) return undefined;
    const from = precedingFrame.bodyHands[fromIndex];
    const to = targetStartFrame.bodyHands[toIndex];
    return [
      (from[0] - to[0]) * COARTICULATION_STRENGTH,
      (from[1] - to[1]) * COARTICULATION_STRENGTH,
    ] as const;
  });

  if (offsets.every(offset => offset === undefined)) return motion;

  return {
    fps: motion.fps,
    frames: motion.frames.map((frame, frameIndex) => {
      if (frameIndex < safeStart || frameIndex > safeStart + releaseFrames) return frame;
      const linearProgress = Math.min(1, (frameIndex - safeStart) / releaseFrames);
      const smoothProgress = linearProgress * linearProgress * (3 - 2 * linearProgress);
      const influence = 1 - smoothProgress;
      const bodyHands = frame.bodyHands.map(point => [...point] as MotionPoint);

      targetBindings.forEach((binding, armIndex) => {
        const offset = offsets[armIndex];
        if (!offset) return;
        const translate = (index: number, weight: number) => {
          const point = bodyHands[index];
          if (!valid(point)) return;
          bodyHands[index] = [
            point[0] + offset[0] * influence * weight,
            point[1] + offset[1] * influence * weight,
            point[2],
          ];
        };
        translate(binding.elbow, 0.45);
        translate(binding.wrist, 0.82);
        if (binding.handStart !== undefined) {
          for (let handIndex = 0; handIndex < 21; handIndex += 1) {
            translate(binding.handStart + handIndex, 1);
          }
        }
      });
      return {
        bodyHands,
        face: frame.face,
        headOrientation: frame.headOrientation,
      };
    }),
  };
}
