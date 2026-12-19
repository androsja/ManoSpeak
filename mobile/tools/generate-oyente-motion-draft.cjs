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
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => a.map((value, axis) => lerp(value, b[axis], t));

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

function rotateLateralAndExtend(openHand, calibration, handshape, pinchMorph, threeMorph) {
  const wrist = openHand[0];
  const normalize = v => {
    const len = Math.hypot(...v);
    return len > 1e-8 ? v.map(x => x / len) : [0, 1, 0];
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const forward = normalize(openHand[5].map((value, axis) => (value + openHand[17][axis]) / 2 - wrist[axis]));
  const across = normalize(openHand[5].map((value, axis) => (value - openHand[17][axis] - forward[axis] * 0.004) / 0.07));
  const palm = cross(forward, across).map(value => -value);
  const point = (u, v, w) => wrist.map((value, axis) => round(value + across[axis] * u + forward[axis] * v + palm[axis] * w));

  // Solve thumb + index using exact calibrated segment solver between '1' and 'F' pinch.
  const thumbTarget = lerp3(handshape.thumbStartTarget, handshape.pinchTargets.thumb, pinchMorph);
  const indexTarget = lerp3(handshape.indexStartTarget, handshape.pinchTargets.index, pinchMorph);
  const pinchSolved = authoredHand(
    openHand,
    'right',
    {curl: 0, gather: 0, pinch: 1},
    [0, 0, 0],
    calibration,
    [thumbTarget, indexTarget, [0, 0.21, 0], [0, 0.20, 0], [0, 0.165, 0]],
  );

  // Morph middle, ring, and pinky smoothly from curled ('1') to extended/fanned ('F')
  // while keeping calibrated phalanx segment lengths constant.
  const threeJointAngles = handshape.foldedThreeJointAngles.map((foldedDeg, joint) => (
    lerp(foldedDeg, handshape.extendedThreeJointAngles[joint], threeMorph)
  ));

  const otherThreePoints = [2, 3, 4].flatMap((fingerIndex, slotIndex) => {
    const {root, lengths} = calibration.chains[fingerIndex];
    const splayRadians = ((handshape.extendedThreeSplayDegrees?.[slotIndex] ?? 0) * threeMorph * Math.PI) / 180;
    const pts = [[...root]];
    let bend = 0;
    lengths.forEach((length, joint) => {
      bend += (threeJointAngles[joint] * Math.PI) / 180;
      const forwardLen = length * Math.cos(bend);
      const depthLen = length * Math.sin(bend);
      const lateralLen = -Math.sin(splayRadians) * forwardLen;
      const alignedForward = Math.cos(splayRadians) * forwardLen;
      const prev = pts[joint];
      pts.push([prev[0] + lateralLen, prev[1] + alignedForward, prev[2] + depthLen]);
    });
    return pts.map(coords => point(...coords));
  });

  return [...pinchSolved.slice(0, 9), ...otherThreePoints];
}

function buildMotion(recipe) {
  const {rightHandRigCalibration: calibration} = readJson(path.join(drafts, recipe.calibrationRecipe));
  const frames = buildFrames(recipe);
  const threeKeys = recipe.threeMorphKeyframes ?? recipe.morphKeyframes;

  frames.forEach((frame, index) => {
    const pinchMorph = scalarAtFrame(recipe.morphKeyframes, index, 'morph');
    const threeMorph = scalarAtFrame(threeKeys, index, 'morph');
    const hand = rotateLateralAndExtend(
      frame.bodyHands.slice(54),
      calibration,
      recipe.handshape,
      pinchMorph,
      threeMorph,
    );
    frame.bodyHands.splice(54, 21, ...hand);
  });

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 469 (PDF page 521), OYENTE, SignWriting 2023 page 96 (PDF page 110), and owner-supplied 4-still video sequence (2026-12-17). Draft awaits owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'oyente.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      secondaryReference: recipe.secondaryReference,
      secondaryReferencePage: recipe.secondaryReferencePage,
      secondaryReferencePdfPage: recipe.secondaryReferencePdfPage,
      ownerVisualReference: recipe.ownerVisualReference,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: 200, toMs: recipe.keyframes.at(-2)?.ms ?? recipe.durationMs}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigForearmRollBeforeHand: true,
      rigRightPalmScaleMin: 1.05,
      rigRightPalmScaleMax: 1.05,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.facialKeyframes.map(({rightForearmAxialRollDegrees, ...keyframe}) => ({
        ...keyframe,
        right: {
          fist: 0,
          ...(rightForearmAxialRollDegrees === undefined
            ? {}
            : {forearmAxialRollDegrees: rightForearmAxialRollDegrees}),
        },
        left: relaxedLeftHandPose(),
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const motion = buildMotion(readJson(path.join(directory, 'oyente.authoring.json')));
  fs.writeFileSync(path.join(directory, 'oyente.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`OYENTE: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
