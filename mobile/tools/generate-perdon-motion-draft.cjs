'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames: buildHermiteFrames} = require('./generate-querer-motion-draft.cjs');
const {buildFlatFiveHand} = require('./generate-llegar-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/courtesy');
const round = value => Math.round(value * 100000) / 100000;

function interpolateField(recipe, ms, field) {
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
  const va = a[field] || 0;
  const vb = b[field] || 0;
  return round(va + (vb - va) * eased);
}

function buildFrames(recipe) {
  const frames = buildHermiteFrames(recipe);
  frames.forEach((frame, index) => {
    const ms = (index * 1000) / recipe.fps;
    frame.headOrientation.roll = interpolateField(recipe, ms, 'headRoll');
    frame.headOrientation.yaw = interpolateField(recipe, ms, 'headYaw');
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
      scope: 'INSOR printed page 491 (PDF page 543), PEDIR-PERDÓN; awaiting owner visual and linguistic review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'perdon.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referenceSection: recipe.referenceSection,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      speechAliases: recipe.speechAliases,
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
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'perdon.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'perdon.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`PERDÓN: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion, buildFrames};
