'use strict';

const fs = require('node:fs');
const path = require('node:path');

const directory = path.resolve(__dirname, '../assets/motions/drafts/courtesy');
const round = value => Math.round(value * 100000) / 100000;

function normalize(vector) {
  const length = Math.hypot(...vector);
  return length > 1e-8 ? vector.map(value => value / length) : [0, 1, 0];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function buildAnalyticOpenHand(wrist, direction, side, acrossDirection) {
  const forward = normalize(direction);
  const dot = acrossDirection.reduce((sum, value, axis) => sum + value * forward[axis], 0);
  const across = normalize(acrossDirection.map((value, axis) => value - dot * forward[axis]));
  const point = (u, v) => wrist.map((value, axis) => round(value + across[axis] * u + forward[axis] * v));
  const thumbSign = side === 'left' ? -1 : 1;
  const points = [
    [...wrist],
    point(0.025 * thumbSign, 0.015),
    point(0.05 * thumbSign, 0.03),
    point(0.07 * thumbSign, 0.045),
    point(0.085 * thumbSign, 0.06),
  ];
  [0.035, 0.012, -0.012, -0.035].forEach((u, index) => {
    const length = [0.16, 0.18, 0.165, 0.14][index];
    [0.2, 0.52, 0.8, 1].forEach(t => points.push(point(u * thumbSign, length * t)));
  });
  return points;
}

/**
 * Builds 21 right-hand landmarks in configuration '1' (extended index,
 * middle/ring/pinky curled toward the palm, thumb folded cleanly over them).
 */
function buildRightOneHand(wrist, direction, acrossDirection, fistBlend, thumbFoldBlend = fistBlend) {
  const forward = normalize(direction);
  const dot = acrossDirection.reduce((sum, value, axis) => sum + value * forward[axis], 0);
  const across = normalize(acrossDirection.map((value, axis) => value - dot * forward[axis]));
  // For the right hand, cross(-across, forward) = cross(forward, across) is dorsal (-Z), so -dorsal = palm.
  const palm = normalize(cross(forward, across).map(value => -value));
  const point = (u, v, w = 0) => wrist.map((value, axis) => round(
    value + across[axis] * u + forward[axis] * v + palm[axis] * w,
  ));

  const thumb = [
    point(0.024, 0.016, 0.004 * thumbFoldBlend),
    point(0.044 - 0.014 * thumbFoldBlend, 0.032 + 0.006 * thumbFoldBlend, 0.018 * thumbFoldBlend),
    point(0.056 - 0.042 * thumbFoldBlend, 0.044 + 0.014 * thumbFoldBlend, 0.028 * thumbFoldBlend),
    point(0.062 - 0.066 * thumbFoldBlend, 0.054 + 0.012 * thumbFoldBlend, 0.026 * thumbFoldBlend),
  ];

  const indexCoords = [
    [0.035, 0.032, 0],
    [0.035, 0.083, 0],
    [0.035, 0.128, 0],
    [0.035, 0.16, 0],
  ].map(([u, v, w]) => point(u, v, w));

  const closedFinger = (u, mcpV, lenScale) => [
    point(u, mcpV, 0),
    point(u, mcpV + 0.052 * lenScale * (1 - 0.72 * fistBlend), 0.028 * fistBlend),
    point(u, mcpV + 0.095 * lenScale * (1 - 0.92 * fistBlend), 0.026 * fistBlend),
    point(u, mcpV + 0.128 * lenScale * (1 - 0.96 * fistBlend), 0.014 * fistBlend),
  ];

  return [
    [...wrist],
    ...thumb,
    ...indexCoords,
    ...closedFinger(0.012, 0.036, 1.05),
    ...closedFinger(-0.012, 0.033, 0.96),
    ...closedFinger(-0.035, 0.028, 0.82),
  ];
}

function computeTangents(keys, getter) {
  return keys.map((key, index) => {
    if (index === 0 || index === keys.length - 1 || key.tangentMode === 'zero') {
      return getter(key).map(() => 0);
    }
    const prev = keys[index - 1];
    const next = keys[index + 1];
    const span = Math.max(1, next.ms - prev.ms);
    const prevValue = getter(prev);
    const nextValue = getter(next);
    return nextValue.map((value, axis) => (value - prevValue[axis]) / span);
  });
}

function evalHermite(p0, p1, m0, m1, dt, s) {
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  return p0.map((value, axis) => round(
    h00 * value + h10 * dt * m0[axis] + h01 * p1[axis] + h11 * dt * m1[axis],
  ));
}

function buildFrames(recipe) {
  const frames = [];
  const {
    closeStartMs = 67,
    closeEndMs = 400,
    releaseStartMs = 933,
    releaseEndMs = 1266,
  } = recipe.handShapeTiming ?? {};
  const keys = recipe.keyframes;
  const totalFrames = Math.round((recipe.durationMs * recipe.fps) / 1000);
  const fields = [
    'rightWrist', 'rightElbow', 'leftWrist', 'leftElbow',
    'rightDirection', 'leftDirection', 'rightAcross', 'leftAcross',
  ];
  const tangents = Object.fromEntries(
    fields.map(field => [field, computeTangents(keys, key => key[field])]),
  );
  const headTangents = computeTangents(keys, key => [key.headPitch ?? 0]);

  const startFrame = Math.max(0, recipe.frameWindow?.startFrame ?? 0);
  const endFrame = Math.min(totalFrames, recipe.frameWindow?.endFrame ?? totalFrames);
  for (let index = startFrame; index <= endFrame; index++) {
    const ms = (index * 1000) / recipe.fps;
    let segmentIndex = 0;
    for (let i = 0; i < keys.length - 1; i++) {
      if (ms >= keys[i].ms) segmentIndex = i;
    }
    const a = keys[segmentIndex];
    const b = keys[Math.min(keys.length - 1, segmentIndex + 1)];
    const dt = b.ms - a.ms;
    const s = dt <= 0 ? 0 : Math.min(1, Math.max(0, (ms - a.ms) / dt));

    const pose = {};
    fields.forEach(field => {
      const value = dt <= 0
        ? a[field]
        : evalHermite(
          a[field],
          b[field],
          tangents[field][segmentIndex],
          tangents[field][Math.min(keys.length - 1, segmentIndex + 1)],
          dt,
          s,
        );
      pose[field] = field.endsWith('Direction') || field.endsWith('Across')
        ? normalize(value)
        : value;
    });

    const headPitch = dt <= 0
      ? (a.headPitch ?? 0)
      : evalHermite(
        [a.headPitch ?? 0],
        [b.headPitch ?? 0],
        headTangents[segmentIndex],
        headTangents[Math.min(keys.length - 1, segmentIndex + 1)],
        dt,
        s,
      )[0];

    const bodyHands = Array.from({length: 75}, () => [0, 0, 0]);
    bodyHands[11] = [0.71, 0.68, 0];
    bodyHands[12] = [0.29, 0.68, 0];
    bodyHands[23] = [0.59, 1.15, 0];
    bodyHands[24] = [0.41, 1.15, 0];
    bodyHands[13] = pose.leftElbow;
    bodyHands[14] = pose.rightElbow;
    bodyHands[15] = pose.leftWrist;
    bodyHands[16] = pose.rightWrist;

    const fistBlend = ms <= closeStartMs
      ? 0
      : ms >= closeEndMs && ms <= releaseStartMs
        ? 1
        : ms < closeEndMs
          ? (ms - closeStartMs) / (closeEndMs - closeStartMs)
          : Math.max(0, 1 - (ms - releaseStartMs) / (releaseEndMs - releaseStartMs));

    buildAnalyticOpenHand(pose.leftWrist, pose.leftDirection, 'left', pose.leftAcross)
      .forEach((point, i) => { bodyHands[33 + i] = point; });
    buildRightOneHand(
      pose.rightWrist,
      pose.rightDirection,
      pose.rightAcross,
      fistBlend,
      recipe.thumbFoldBlend ?? fistBlend,
    )
      .forEach((point, i) => { bodyHands[54 + i] = point; });

    frames.push({
      bodyHands,
      face: Array.from({length: 468}, () => [0, 0, 0]),
      headOrientation: {yaw: 0, pitch: round(headPitch), roll: 0},
    });
  }
  return frames;
}

function fingerCurl(bend, scale) {
  const clampUnit = value => Math.min(1, round(value));
  return [
    clampUnit(0.95 * scale * bend),
    clampUnit(1.0 * scale * bend),
    clampUnit(0.95 * scale * bend),
  ];
}

function handPose(indexBend, fistBend, thumbBend, forearmAxialRollDegrees) {
  return {
    fist: 0,
    ...(forearmAxialRollDegrees !== undefined ? {forearmAxialRollDegrees} : {}),
    fingerJoints: {
      thumb: [round(0.45 * thumbBend), round(0.88 * thumbBend), round(0.9 * thumbBend)],
      index: [round(indexBend), round(indexBend), round(indexBend)],
      middle: fingerCurl(fistBend, 1),
      ring: fingerCurl(fistBend, 1),
      pinky: fingerCurl(fistBend, 1),
    },
  };
}

function relaxedLeftHandPose() {
  return {
    fist: 0,
    fingerJoints: {
      thumb: [0.12, 0.25, 0.25],
      index: [0.22, 0.28, 0.22],
      middle: [0.26, 0.34, 0.26],
      ring: [0.3, 0.38, 0.3],
      pinky: [0.34, 0.42, 0.34],
    },
  };
}

function shiftHandKeyframes(recipe) {
  const startFrame = Math.max(0, recipe.frameWindow?.startFrame ?? 0);
  const endFrame = recipe.frameWindow?.endFrame ?? Math.round((recipe.durationMs * recipe.fps) / 1000);
  if (startFrame === 0 && !recipe.frameWindow) {
    return recipe.handKeyframes;
  }
  const keys = recipe.handKeyframes;
  const lerp = (a, b, t) => round(a + (b - a) * t);
  const sampleAt = targetFrame => {
    let nextIdx = keys.findIndex(k => k.frame >= targetFrame);
    if (nextIdx <= 0) return keys[0];
    const prev = keys[nextIdx - 1];
    const next = keys[nextIdx];
    const span = Math.max(1, next.transitionFrames ?? (next.frame - prev.frame));
    const transStart = next.frame - span;
    const t = targetFrame <= transStart ? 0 : Math.min(1, (targetFrame - transStart) / span);
    return {
      frame: 0,
      transitionFrames: 1,
      smile: lerp(prev.smile, next.smile, t),
      eyeWidening: lerp(prev.eyeWidening ?? 0, next.eyeWidening ?? 0, t),
      indexBend: lerp(prev.indexBend, next.indexBend, t),
      fistBend: lerp(prev.fistBend, next.fistBend, t),
      thumbBend: lerp(prev.thumbBend, next.thumbBend, t),
      forearmAxialRollDegrees: lerp(prev.forearmAxialRollDegrees ?? 0, next.forearmAxialRollDegrees ?? 0, t),
    };
  };
  const shifted = [sampleAt(startFrame)];
  for (const key of keys) {
    if (key.frame > startFrame && key.frame <= endFrame) {
      shifted.push({
        ...key,
        frame: key.frame - startFrame,
        transitionFrames: Math.min(key.transitionFrames ?? 1, key.frame - startFrame),
      });
    }
  }
  return shifted;
}

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  const handKeyframes = shiftHandKeyframes(recipe);
  const startMs = Math.round(((recipe.frameWindow?.startFrame ?? 0) * 1000) / recipe.fps);
  const endMs = Math.round(((recipe.frameWindow?.endFrame ?? Math.round((recipe.durationMs * recipe.fps) / 1000)) * 1000) / recipe.fps);
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR page 15 (PDF page 67) / awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'yo.authoring.json',
      referencePage: 15,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: Math.max(0, 367 - startMs), toMs: Math.max(0, endMs - startMs)}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 0.88,
      rigRightPalmScaleMax: 0.88,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: handKeyframes.map(({
        frame,
        transitionFrames,
        smile,
        eyeWidening,
        indexBend,
        fistBend,
        thumbBend,
        forearmAxialRollDegrees,
      }) => ({
        frame,
        transitionFrames,
        smile,
        ...(eyeWidening !== undefined ? {eyeWidening} : {}),
        left: relaxedLeftHandPose(),
        right: handPose(indexBend, fistBend, thumbBend, forearmAxialRollDegrees),
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'yo.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'yo.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`YO: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion, buildFrames, handPose, relaxedLeftHandPose};
