'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames: buildHermiteFrames} = require('./generate-querer-motion-draft.cjs');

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

// Build '1' handshape: index extended straight along forward, middle/ring/pinky curled, thumb folded across.
function buildIndexOneHand(wrist, direction, side, acrossDirection) {
  const forward = normalize(direction);
  const dot = acrossDirection.reduce((sum, value, axis) => sum + value * forward[axis], 0);
  const across = normalize(acrossDirection.map((value, axis) => value - dot * forward[axis]));
  const palmNormal = normalize(side === 'right' ? cross(across, forward) : cross(forward, across));

  const point = (u, v, n = 0) => wrist.map((value, axis) =>
    round(value + across[axis] * u + forward[axis] * v + palmNormal[axis] * n));

  // Thumb folded across over the curled middle finger
  const points = [
    [...wrist],
    point(0.02, 0.02, 0.01),
    point(0.022, 0.045, 0.025),
    point(0.008, 0.068, 0.036),
    point(-0.006, 0.082, 0.04),
  ];

  // Index finger extended straight along forward
  const indexMcp = point(0.028, 0.085, 0);
  points.push(indexMcp);
  [0.38, 0.7, 1].forEach(t => {
    points.push(point(0.028, 0.085 + 0.085 * t, 0));
  });

  // Middle, ring, pinky curled into the palm
  [0.009, -0.009, -0.028].forEach((u, idx) => {
    const scale = [1.0, 0.94, 0.82][idx];
    const mcp = point(u, 0.085, 0);
    const pip = point(u, 0.085 + 0.012 * scale, 0.036 * scale);
    const dip = point(u, 0.062 * scale, 0.038 * scale);
    const tip = point(u, 0.042 * scale, 0.018 * scale);
    points.push(mcp, pip, dip, tip);
  });

  return points;
}

function buildFrames(recipe) {
  const frames = buildHermiteFrames(recipe);
  for (const frame of frames) {
    const leftWrist = frame.bodyHands[33];
    const leftMiddleMcp = frame.bodyHands[42];
    const leftIndexMcp = frame.bodyHands[38];
    const leftPinkyMcp = frame.bodyHands[50];
    const leftDir = leftMiddleMcp.map((value, axis) => value - leftWrist[axis]);
    const leftAcross = leftIndexMcp.map((value, axis) => value - leftPinkyMcp[axis]);
    buildIndexOneHand(leftWrist, leftDir, 'left', leftAcross).forEach((p, idx) => {
      frame.bodyHands[33 + idx] = p;
    });

    const rightWrist = frame.bodyHands[54];
    const rightMiddleMcp = frame.bodyHands[63];
    const rightIndexMcp = frame.bodyHands[59];
    const rightPinkyMcp = frame.bodyHands[71];
    const rightDir = rightMiddleMcp.map((value, axis) => value - rightWrist[axis]);
    const rightAcross = rightIndexMcp.map((value, axis) => value - rightPinkyMcp[axis]);
    buildIndexOneHand(rightWrist, rightDir, 'right', rightAcross).forEach((p, idx) => {
      frame.bodyHands[54 + idx] = p;
    });
  }
  return frames;
}

function zeroHandPose() {
  return {
    fist: 0,
    fingerJoints: {
      thumb: [0, 0, 0],
      index: [0, 0, 0],
      middle: [0, 0, 0],
      ring: [0, 0, 0],
      pinky: [0, 0, 0],
    },
  };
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
      scope: 'INSOR printed page 5 (PDF page 57), ALGUNOS; awaiting owner visual and linguistic review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'algunos.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referenceSection: recipe.referenceSection,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: recipe.strokes,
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
      rigHandKeyframes: recipe.handKeyframes.map(({
        frame,
        transitionFrames,
        smile,
        mouthOpening,
        mouthPucker,
        eyeWidening,
        browRaise,
      }) => ({
        frame,
        transitionFrames,
        smile,
        mouthOpening,
        mouthPucker,
        eyeWidening,
        browRaise,
        left: zeroHandPose(),
        right: zeroHandPose(),
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'algunos.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'algunos.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`ALGUNOS: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion, buildFrames, buildIndexOneHand};
