'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-mama-motion-draft.cjs');
const {authoredHand} = require('./generate-aprender-motion-draft.cjs');
const {relaxedLeftHandPose} = require('./generate-yo-motion-draft.cjs');

const drafts = path.resolve(__dirname, '../assets/motions/drafts');
const directory = path.join(drafts, 'conversation');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const round = value => Math.round(value * 100000) / 100000;
const lerp3 = (a, b, t) => a.map((value, axis) => value + (b[axis] - value) * t);

function scalarAtFrame(keys, frame, field) {
  const nextIndex = keys.findIndex(key => key.frame > frame);
  if (nextIndex === -1) return keys.at(-1)[field];
  if (nextIndex === 0) return keys[0][field];
  const previous = keys[nextIndex - 1];
  const next = keys[nextIndex];
  const span = Math.max(1, next.frame - previous.frame);
  const t = Math.max(0, Math.min(1, (frame - previous.frame) / span));
  const eased = t * t * (3 - 2 * t);
  return previous[field] + (next[field] - previous[field]) * eased;
}

function buildNoRightHand(openHand, calibration, handshape, closure) {
  // Fold ring and pinky neatly into the palm using the calibrated model lengths.
  const folded = authoredHand(
    openHand,
    'right',
    {curl: 1, gather: 0, pinch: 0, fingerJointAngles: handshape.foldedFingerJointAngles},
    [0, 0, 0],
    calibration,
  );

  // Solve thumb, index, and middle via authoredHand so phalanx segment lengths
  // stay exact while the three fingertips open into a V and pinch shut.
  const {openTargets, closedTargets} = handshape;
  const thumbTarget = lerp3(openTargets.thumb, closedTargets.thumb, closure);
  const indexTarget = lerp3(openTargets.index, closedTargets.index, closure);
  const middleTarget = lerp3(openTargets.middle, closedTargets.middle, closure);
  const active = authoredHand(
    openHand,
    'right',
    {curl: 0, gather: 0, pinch: 1},
    [0, 0, 0],
    calibration,
    [thumbTarget, indexTarget, middleTarget, [0, 0.08, 0.06], [0, 0.08, 0.06]]
  );

  return [...active.slice(0, 13), ...folded.slice(13)];
}

function buildMotion(recipe) {
  const {rightHandRigCalibration: calibration} = readJson(path.join(drafts, recipe.calibrationRecipe));
  const frames = buildFrames(recipe);

  frames.forEach((frame, index) => {
    const closure = scalarAtFrame(recipe.closureKeyframes, index, 'closure');
    const yaw = scalarAtFrame(recipe.headYawKeyframes, index, 'yaw');
    const hand = buildNoRightHand(frame.bodyHands.slice(54), calibration, recipe.handshape, closure);
    frame.bodyHands.splice(54, 21, ...hand);
    frame.headOrientation = {yaw: round(yaw), pitch: 0, roll: 0};
  });

  const toMs = frame => Math.round((frame * 1000) / recipe.fps);
  const strokes = [];
  for (let i = 1; i < recipe.closureKeyframes.length; i += 1) {
    const prev = recipe.closureKeyframes[i - 1];
    const curr = recipe.closureKeyframes[i];
    if (prev.closure === 0 && curr.closure === 1) {
      strokes.push({fromMs: toMs(prev.frame), toMs: toMs(curr.frame)});
    }
  }

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 452 (PDF page 504), NO (acepción 1 y 3), and SignWriting 2023 p. 89 (PDF p. 103). Avatar pinch motion and head shake await owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'no.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      secondaryReference: recipe.secondaryReference,
      secondaryReferencePage: recipe.secondaryReferencePage,
      secondaryReferencePdfPage: recipe.secondaryReferencePdfPage,
      ownerVisualReference: recipe.ownerVisualReference,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 1.18,
      rigRightPalmScaleMax: 1.18,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.facialKeyframes.map(keyframe => ({
        ...keyframe,
        right: {fist: 0},
        left: relaxedLeftHandPose(),
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const motion = buildMotion(readJson(path.join(directory, 'no.authoring.json')));
  fs.writeFileSync(path.join(directory, 'no.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`NO: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
