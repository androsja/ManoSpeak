'use strict';

const fs = require('node:fs');
const path = require('node:path');

const directory = path.resolve(__dirname, '../assets/motions/drafts/food');
const round = value => Math.round(value * 100000) / 100000;

function normalize(vector) {
  const length = Math.hypot(...vector);
  return length > 1e-8 ? vector.map(value => value / length) : [0, 1, 0];
}

function interpolate(from, to, amount) {
  return from.map((value, axis) => round(value + (to[axis] - value) * amount));
}

function poseAt(keys, ms) {
  let segment = keys.length - 2;
  for (let index = 0; index < keys.length - 1; index++) {
    if (ms <= keys[index + 1].ms) {
      segment = index;
      break;
    }
  }
  const from = keys[segment];
  const to = keys[segment + 1];
  const linear = Math.min(1, Math.max(0, (ms - from.ms) / (to.ms - from.ms)));
  const amount = linear * linear * (3 - 2 * linear);
  const fields = [
    'rightWrist', 'rightElbow', 'leftWrist', 'leftElbow',
    'rightDirection', 'rightAcross', 'leftDirection', 'leftAcross',
  ];
  const pose = {};
  fields.forEach(field => { pose[field] = interpolate(from[field], to[field], amount); });
  pose.rightDirection = normalize(pose.rightDirection);
  pose.rightAcross = normalize(pose.rightAcross);
  pose.leftDirection = normalize(pose.leftDirection);
  pose.leftAcross = normalize(pose.leftAcross);
  pose.headPitch = round((from.headPitch ?? 0) + ((to.headPitch ?? 0) - (from.headPitch ?? 0)) * amount);
  pose.thumbDrop = round((from.thumbDrop ?? 0.17)
    + ((to.thumbDrop ?? 0.17) - (from.thumbDrop ?? 0.17)) * amount);
  pose.thumbReach = round((from.thumbReach ?? 0.11)
    + ((to.thumbReach ?? 0.11) - (from.thumbReach ?? 0.11)) * amount);
  return pose;
}

function analyticHand(wrist, direction, acrossHint) {
  const forward = normalize(direction);
  const dot = acrossHint.reduce((sum, value, axis) => sum + value * forward[axis], 0);
  const across = normalize(acrossHint.map((value, axis) => value - dot * forward[axis]));
  const point = (u, v) => wrist.map((value, axis) => round(value + across[axis] * u + forward[axis] * v));
  const points = [[...wrist]];

  [[0.055, 0.015], [0.045, 0.03], [0.03, 0.045], [0.014, 0.06]]
    .forEach(([u, v]) => points.push(point(u, v)));

  const offsets = [0.035, 0.012, -0.012, -0.035];
  const lengths = [0.18, 0.19, 0.17, 0.145];
  offsets.forEach((offset, fingerIndex) => {
    [0.2, 0.48, 0.76, 1].forEach(progress => {
      points.push(point(offset, lengths[fingerIndex] * progress));
    });
  });
  return points;
}

function handPose(baseBend, thumbExtension, thumbCurl) {
  return {
    fist: 0,
    thumbExtension,
    fingers: {thumb: thumbCurl},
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
  const frames = [];
  for (let index = 0; index <= totalFrames; index++) {
    const ms = (index * 1000) / recipe.fps;
    const pose = poseAt(recipe.keyframes, ms);
    const bodyHands = Array.from({length: 75}, () => [0, 0, 0]);
    bodyHands[11] = [0.71, 0.68, 0];
    bodyHands[12] = [0.29, 0.68, 0];
    bodyHands[23] = [0.59, 1.15, 0];
    bodyHands[24] = [0.41, 1.15, 0];
    bodyHands[13] = pose.leftElbow;
    bodyHands[14] = pose.rightElbow;
    bodyHands[15] = pose.leftWrist;
    bodyHands[16] = pose.rightWrist;

    analyticHand(pose.leftWrist, pose.leftDirection, pose.leftAcross)
      .forEach((point, pointIndex) => { bodyHands[33 + pointIndex] = point; });
    // The resting thumb meets the four gathered fingertips from below.
    [0.25, 0.5, 0.75, 1].forEach((ratio, joint) => {
      bodyHands[34 + joint] = [
        round(pose.leftWrist[0] - recipe.supportThumbReach * ratio),
        round(pose.leftWrist[1] + recipe.supportThumbDrop * ratio),
        round(pose.leftWrist[2] + 0.01 * ratio),
      ];
    });
    analyticHand(pose.rightWrist, pose.rightDirection, pose.rightAcross)
      .forEach((point, pointIndex) => { bodyHands[54 + pointIndex] = point; });
    // Rotate the thumb toward the support fingers while keeping its length stable.
    [0.18, 0.35, 0.59, 0.82].forEach((ratio, joint) => {
      bodyHands[55 + joint] = [
        round(pose.rightWrist[0] + pose.thumbReach * ratio),
        round(pose.rightWrist[1] + pose.thumbDrop * ratio),
        pose.rightWrist[2],
      ];
    });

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
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR Diccionario básico de la lengua de señas colombiana, printed page 70 (PDF page 122), plus owner-provided reference frames; awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'pan.authoring.json',
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceFile: recipe.referenceFile,
      referenceUrl: recipe.reference,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: 0, toMs: 170}, {fromMs: 433, toMs: 700}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightPalmScaleMin: 0.9,
      rigRightPalmScaleMax: 0.9,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(({frame, transitionFrames, baseBend, thumbExtension = 1, thumbCurl = 0, smile}) => ({
        frame,
        transitionFrames,
        smile,
        left: {fist: 0, fingerBeak: recipe.supportBeak, thumbExtension: 0.95},
        right: handPose(baseBend, thumbExtension, thumbCurl),
      })),
    },
    frames: buildFrames(recipe),
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'pan.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'pan.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`PAN: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion, buildFrames};
