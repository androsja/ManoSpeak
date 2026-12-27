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

// Build adducted flat '5' hand (4 fingers together and extended, thumb extended upward).
function buildFlatFiveHand(wrist, direction, acrossDirection) {
  const forward = normalize(direction);
  const dot = acrossDirection.reduce((sum, value, axis) => sum + value * forward[axis], 0);
  const across = normalize(acrossDirection.map((value, axis) => value - dot * forward[axis]));
  const palmNormal = normalize(cross(across, forward));

  const point = (u, v, n = 0) => wrist.map((value, axis) =>
    round(value + across[axis] * u + forward[axis] * v + palmNormal[axis] * n));

  const points = [
    [...wrist],
    point(0.026, 0.018),
    point(0.05, 0.042),
    point(0.072, 0.068),
    point(0.09, 0.094),
  ];

  [0.028, 0.009, -0.009, -0.028].forEach((u, fingerIndex) => {
    const length = [0.16, 0.175, 0.16, 0.135][fingerIndex];
    [0.2, 0.52, 0.8, 1].forEach(t => {
      points.push(point(u, length * t, 0));
    });
  });

  return points;
}

function interpolateHeadYaw(recipe, ms) {
  const keys = recipe.keyframes;
  let segmentIndex = 0;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (ms >= keys[i].ms) segmentIndex = i;
  }
  const a = keys[segmentIndex];
  const b = keys[Math.min(keys.length - 1, segmentIndex + 1)];
  const dt = b.ms - a.ms;
  const s = dt <= 0 ? 0 : Math.min(1, Math.max(0, (ms - a.ms) / dt));
  const eased = s * s * (3 - 2 * s);
  const ya = a.headYaw || 0;
  const yb = b.headYaw || 0;
  return round(ya + (yb - ya) * eased);
}

function buildFrames(recipe) {
  const frames = buildHermiteFrames(recipe);
  frames.forEach((frame, index) => {
    const ms = (index * 1000) / recipe.fps;
    frame.headOrientation.yaw = interpolateHeadYaw(recipe, ms);

    const leftWrist = frame.bodyHands[33];
    const leftMiddleMcp = frame.bodyHands[42];
    const leftIndexMcp = frame.bodyHands[38];
    const leftPinkyMcp = frame.bodyHands[50];
    const leftDir = leftMiddleMcp.map((value, axis) => value - leftWrist[axis]);
    // analyticHand mirrors u by -1 for the left hand, so pinky->index recovers the authored across axis.
    const leftAcross = leftPinkyMcp.map((value, axis) => value - leftIndexMcp[axis]);
    buildFlatFiveHand(leftWrist, leftDir, leftAcross).forEach((p, idx) => {
      frame.bodyHands[33 + idx] = p;
    });

    const rightWrist = frame.bodyHands[54];
    const rightMiddleMcp = frame.bodyHands[63];
    const rightIndexMcp = frame.bodyHands[59];
    const rightPinkyMcp = frame.bodyHands[71];
    const rightDir = rightMiddleMcp.map((value, axis) => value - rightWrist[axis]);
    const rightAcross = rightIndexMcp.map((value, axis) => value - rightPinkyMcp[axis]);
    buildFlatFiveHand(rightWrist, rightDir, rightAcross).forEach((p, idx) => {
      frame.bodyHands[54 + idx] = p;
    });
  });
  return frames;
}

function leftTacoHandPose() {
  return {
    fist: 0,
    fingerJoints: {
      thumb: [0.15, 0.2, 0.15],
      index: [0.45, 0.42, 0.32],
      middle: [0.45, 0.42, 0.32],
      ring: [0.45, 0.42, 0.32],
      pinky: [0.45, 0.42, 0.32],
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
      scope: 'Owner-provided 5-frame reference sequence (2026-12-25) for LLEGAR; awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'llegar.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referenceSection: recipe.referenceSection,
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
      rigInterHandContact: {
        movingSide: 'R',
        movingLandmarks: [5, 9, 13, 17],
        supportSide: 'L',
        supportLandmarks: [5, 9, 13, 17],
        preserveCapturedOffset: true,
        snap: 0.7,
        startFrame: 25,
        endFrame: 38,
        fadeFrames: 5,
        maximumCorrection: 0.08,
      },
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
        left: leftTacoHandPose(),
        right: {
          fist: 0,
          fingerJoints: {
            thumb: [0, 0, 0],
            index: [0, 0, 0],
            middle: [0, 0, 0],
            ring: [0, 0, 0],
            pinky: [0, 0, 0],
          },
        },
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'llegar.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'llegar.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`LLEGAR: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion, buildFrames, buildFlatFiveHand};
