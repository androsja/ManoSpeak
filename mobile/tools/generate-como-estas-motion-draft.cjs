'use strict';

const fs = require('node:fs');
const path = require('node:path');

const directory = path.resolve(__dirname, '../assets/motions/drafts/courtesy');
const round = value => Math.round(value * 100000) / 100000 || 0;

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

function analyticOpenFiveHand(wrist, direction, side, acrossDirection) {
  const forward = normalize(direction);
  const dot = acrossDirection.reduce((sum, value, axis) => sum + value * forward[axis], 0);
  const across = normalize(acrossDirection.map((value, axis) => value - dot * forward[axis]));
  const palm = normalize(cross(forward, across).map(value => -value));
  const thumbSign = side === 'left' ? -1 : 1;
  const point = (u, v, w = 0) => wrist.map((value, axis) => round(
    value + across[axis] * (u * thumbSign) + forward[axis] * v + palm[axis] * w
  ));

  const points = [
    [...wrist],
    point(0.024, 0.018, 0.002),
    point(0.044, 0.042, 0.006),
    point(0.060, 0.068, 0.010),
    point(0.070, 0.092, 0.012),
  ];

  const baseOffsets = [0.035, 0.012, -0.012, -0.035];
  const fanOffsets = [0.032, 0.011, -0.011, -0.032];
  const lengths = [0.16, 0.18, 0.165, 0.14];
  baseOffsets.forEach((baseU, index) => {
    const length = lengths[index];
    const fan = fanOffsets[index];
    [0.2, 0.52, 0.8, 1].forEach(t => {
      const u = baseU + fan * (t - 0.2);
      points.push(point(u, length * t, 0));
    });
  });

  return points;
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
    h00 * value + h10 * dt * m0[axis] + h01 * p1[axis] + h11 * dt * m1[axis]
  ));
}

function buildFrames(recipe) {
  const frames = [];
  const keys = recipe.keyframes;
  const totalFrames = Math.round((recipe.durationMs * recipe.fps) / 1000);
  const fields = [
    'rightWrist', 'rightElbow', 'leftWrist', 'leftElbow',
    'rightDirection', 'leftDirection', 'rightAcross', 'leftAcross',
  ];
  const tangents = Object.fromEntries(
    fields.map(field => [field, computeTangents(keys, key => key[field])])
  );
  const scalarTangents = field => computeTangents(keys, key => [key[field] || 0]);
  const headTangents = scalarTangents('headPitch');
  const shoulderTangents = scalarTangents('shoulderLift');

  for (let index = 0; index <= totalFrames; index += 1) {
    const ms = (index * 1000) / recipe.fps;
    let segmentIndex = 0;
    for (let i = 0; i < keys.length - 1; i += 1) {
      if (ms >= keys[i].ms) segmentIndex = i;
    }
    const a = keys[segmentIndex];
    const b = keys[Math.min(keys.length - 1, segmentIndex + 1)];
    const dt = b.ms - a.ms;
    const s = dt <= 0 ? 0 : Math.min(1, Math.max(0, (ms - a.ms) / dt));
    const nextSegmentIndex = Math.min(keys.length - 1, segmentIndex + 1);

    const pose = {};
    fields.forEach(field => {
      const value = dt <= 0
        ? a[field]
        : evalHermite(
          a[field],
          b[field],
          tangents[field][segmentIndex],
          tangents[field][nextSegmentIndex],
          dt,
          s
        );
      pose[field] = field.endsWith('Direction') || field.endsWith('Across')
        ? normalize(value)
        : value;
    });

    const headPitch = dt <= 0
      ? (a.headPitch || 0)
      : evalHermite([a.headPitch || 0], [b.headPitch || 0], headTangents[segmentIndex], headTangents[nextSegmentIndex], dt, s)[0];
    const shoulderLift = dt <= 0
      ? (a.shoulderLift || 0)
      : evalHermite([a.shoulderLift || 0], [b.shoulderLift || 0], shoulderTangents[segmentIndex], shoulderTangents[nextSegmentIndex], dt, s)[0];

    const bodyHands = Array.from({length: 75}, () => [0, 0, 0]);
    bodyHands[11] = [0.71, round(0.68 - shoulderLift), 0];
    bodyHands[12] = [0.29, round(0.68 - shoulderLift), 0];
    bodyHands[23] = [0.59, 1.15, 0];
    bodyHands[24] = [0.41, 1.15, 0];
    bodyHands[13] = pose.leftElbow;
    bodyHands[14] = pose.rightElbow;
    bodyHands[15] = pose.leftWrist;
    bodyHands[16] = pose.rightWrist;

    analyticOpenFiveHand(pose.leftWrist, pose.leftDirection, 'left', pose.leftAcross)
      .forEach((point, i) => { bodyHands[33 + i] = point; });
    analyticOpenFiveHand(pose.rightWrist, pose.rightDirection, 'right', pose.rightAcross)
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
  const clampUnit = value => Math.min(1, Math.max(0, round(value)));
  return [
    clampUnit(0.45 * scale * bend),
    clampUnit(0.85 * scale * bend),
    clampUnit(0.75 * scale * bend),
  ];
}

function handPose(bend, thumbBend, forearmAxialRollDegrees) {
  const clampUnit = value => Math.min(1, Math.max(0, round(value)));
  const pose = {
    fist: 0,
    fingerJoints: {
      thumb: [
        clampUnit(0.32 * thumbBend),
        clampUnit(0.72 * thumbBend),
        clampUnit(0.68 * thumbBend),
      ],
      index: fingerCurl(bend, 0.9),
      middle: fingerCurl(bend, 0.98),
      ring: fingerCurl(bend, 1.06),
      pinky: fingerCurl(bend, 1.14),
    },
  };
  if (forearmAxialRollDegrees !== undefined) {
    pose.forearmAxialRollDegrees = forearmAxialRollDegrees;
  }
  return pose;
}

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 488, PDF page 540; awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'como-estas.authoring.json',
      referencePage: 488,
      referencePdfPage: 540,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{
        fromMs: recipe.keyframes.length > 1 ? recipe.keyframes[1].ms : 0,
        toMs: recipe.durationMs,
      }],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigLeftForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 0.9,
      rigRightPalmScaleMax: 0.9,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(({
        frame,
        transitionFrames,
        browRaise,
        smile,
        eyeWidening,
        bend,
        thumbBend,
        forearmAxialRollDegrees,
      }) => {
        const entry = {
          frame,
          transitionFrames,
          browRaise,
          smile,
          left: handPose(bend, thumbBend, forearmAxialRollDegrees),
          right: handPose(bend, thumbBend, forearmAxialRollDegrees),
        };
        if (eyeWidening !== undefined) {
          entry.eyeWidening = eyeWidening;
        }
        return entry;
      }),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'como-estas.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'como-estas.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`COMO ESTAS: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion, buildFrames, handPose};
