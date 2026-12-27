'use strict';

const fs = require('node:fs');
const path = require('node:path');

const directory = path.resolve(__dirname, '../assets/motions/drafts/conversation');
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

function interpolate(from, to, amount) {
  return from.map((value, axis) => round(value + (to[axis] - value) * amount));
}

// One continuous gesture over `strokeDurationMs` (gentle ease at both ends and
// constant speed in between), followed by an optional hold at the final beak.
function flowTime(ms, strokeDurationMs) {
  if (ms >= strokeDurationMs) return ms;
  const linear = Math.min(1, Math.max(0, ms / strokeDurationMs));
  const smooth = linear * linear * (3 - 2 * linear);
  return (linear * 0.7 + smooth * 0.3) * strokeDurationMs;
}

function poseAt(keys, ms, strokeDurationMs) {
  const time = flowTime(ms, strokeDurationMs);
  let segment = keys.length - 2;
  for (let index = 0; index < keys.length - 1; index++) {
    if (time <= keys[index + 1].ms) {
      segment = index;
      break;
    }
  }
  const from = keys[segment];
  const to = keys[segment + 1];
  const amount = Math.min(1, Math.max(0, (time - from.ms) / (to.ms - from.ms)));
  const fields = [
    'rightWrist', 'rightElbow', 'leftWrist', 'leftElbow',
    'rightDirection', 'rightAcross', 'leftDirection', 'leftAcross',
  ];
  const pose = {};
  fields.forEach(field => { pose[field] = interpolate(from[field], to[field], amount); });
  ['rightDirection', 'rightAcross', 'leftDirection', 'leftAcross']
    .forEach(field => { pose[field] = normalize(pose[field]); });
  ['headPitch', 'rightFan', 'rightBeak'].forEach(field => {
    pose[field] = round((from[field] ?? 0) + ((to[field] ?? 0) - (from[field] ?? 0)) * amount);
  });
  return pose;
}

const THUMB_OPEN = [
  [0.055, 0.025, 0],
  [0.095, 0.055, 0],
  [0.125, 0.078, 0],
  [0.15, 0.095, 0],
];
const THUMB_BEAK = [
  [0.024, 0.025, 0.011],
  [0.016, 0.071, 0.058],
  [0.009, 0.094, 0.081],
  [0.003, 0.115, 0.1026],
];

// 3D hand in `(across, forward, palmNormal)`. `fan` spreads the fingers, `beak`
// flexes the fingers at the knuckles and opposes the thumb underneath so the
// thumb tip meets the four gathered fingertips. `across` points to the thumb side.
function analyticHand(wrist, direction, acrossHint, fan, beak) {
  const forward = normalize(direction);
  const dot = acrossHint.reduce((sum, value, axis) => sum + value * forward[axis], 0);
  const across = normalize(acrossHint.map((value, axis) => value - dot * forward[axis]));
  const palm = normalize(cross(across, forward));
  const point = (u, v, w = 0) => wrist.map((value, axis) => round(
    value + across[axis] * u + forward[axis] * v + palm[axis] * w,
  ));
  const points = [[...wrist]];

  THUMB_OPEN.forEach(([u, v, w], joint) => {
    const [bu, bv, bw] = THUMB_BEAK[joint];
    points.push(point(
      u + (bu - u) * beak,
      v + (bv - v) * beak,
      w + (bw - w) * beak,
    ));
  });

  const offsets = [0.035, 0.012, -0.012, -0.035];
  const tipOffsets = [0.005, 0.0015, -0.0015, -0.005];
  const openAlong = [
    [0.098, 0.143, 0.173, 0.203],
    [0.10, 0.148, 0.181, 0.213],
    [0.096, 0.14, 0.17, 0.198],
    [0.09, 0.124, 0.144, 0.164],
  ];
  const beakAlong = [0.098, 0.1119, 0.115, 0.115];
  const beakPalm = [0, 0.0428, 0.0726, 0.1026];
  const beakLateralScale = [1, 0.72, 0.32, 0];

  offsets.forEach((offset, fingerIndex) => {
    [0.2, 0.48, 0.76, 1].forEach((progress, joint) => {
      const spread = 1 + fan * 2.5 * progress;
      const openLateral = offset * spread;
      const openV = openAlong[fingerIndex][joint];
      const closedLateral = joint === 3
        ? tipOffsets[fingerIndex]
        : offset * beakLateralScale[joint];
      const closedV = joint === 0 ? openV : beakAlong[joint];
      const closedW = beakPalm[joint];
      points.push(point(
        openLateral + (closedLateral - openLateral) * beak,
        openV + (closedV - openV) * beak,
        closedW * beak,
      ));
    });
  });
  return points;
}

function handPose(baseBend, thumbExtension, fingerBeak, pinch = 0) {
  return {
    fist: 0,
    pinch,
    fingerBeak,
    thumbExtension,
    fingers: {thumb: 0},
    fingerJoints: {
      index: [0, baseBend, baseBend],
      middle: [0, baseBend, baseBend],
      ring: [0, baseBend, baseBend],
      pinky: [0, baseBend, baseBend],
    },
  };
}

function buildFrames(recipe) {
  const totalFrames = Math.round((recipe.durationMs * recipe.fps) / 1000);
  const strokeDurationMs = recipe.strokeDurationMs ?? recipe.durationMs;
  const frames = [];
  for (let index = 0; index <= totalFrames; index++) {
    const ms = (index * 1000) / recipe.fps;
    const pose = poseAt(recipe.keyframes, ms, strokeDurationMs);
    const bodyHands = Array.from({length: 75}, () => [0, 0, 0]);
    bodyHands[11] = [0.71, 0.68, 0];
    bodyHands[12] = [0.29, 0.68, 0];
    bodyHands[23] = [0.59, 1.15, 0];
    bodyHands[24] = [0.41, 1.15, 0];
    bodyHands[13] = pose.leftElbow;
    bodyHands[14] = pose.rightElbow;
    bodyHands[15] = pose.leftWrist;
    bodyHands[16] = pose.rightWrist;

    analyticHand(pose.leftWrist, pose.leftDirection, pose.leftAcross, 0, 0)
      .forEach((point, pointIndex) => { bodyHands[33 + pointIndex] = point; });
    analyticHand(pose.rightWrist, pose.rightDirection, pose.rightAcross, pose.rightFan, pose.rightBeak)
      .forEach((point, pointIndex) => { bodyHands[54 + pointIndex] = point; });

    frames.push({
      bodyHands,
      face: Array.from({length: 468}, () => [0, 0, 0]),
      headOrientation: {yaw: 0, pitch: pose.headPitch, roll: 0},
    });
  }
  return frames;
}

function buildMotion(recipe) {
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.referenceCitation,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR Diccionario básico de la lengua de señas colombiana, TODOS entry, PDF page 65, and the owner-provided description; awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'todos.noaprobado.authoring.json',
      referencePdfPage: recipe.referencePdfPage,
      referenceFile: recipe.referenceFile,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: 0, toMs: recipe.strokeDurationMs ?? recipe.durationMs}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightPalmScaleMin: 0.9,
      rigRightPalmScaleMax: 0.9,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(({frame, transitionFrames, baseBend, thumbExtension = 1, fingerBeak, pinch = 0, smile}) => ({
        frame,
        transitionFrames,
        smile,
        left: handPose(recipe.leftRelaxedBend, 0.5, 0),
        right: handPose(baseBend, thumbExtension, fingerBeak, pinch),
      })),
    },
    frames: buildFrames(recipe),
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'todos.noaprobado.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'todos.noaprobado.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`TODOS (no aprobado): ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion, buildFrames};
