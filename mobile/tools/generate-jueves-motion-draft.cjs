'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-noviembre-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const recipePath = path.join(directory, 'jueves.authoring.json');
const radians = degrees => (degrees * Math.PI) / 180;
const dot = (a, b) => a.reduce((sum, value, axis) => sum + value * b[axis], 0);

// Cubic Hermite: the hand flows through the J without stopping; "stop" keys have zero velocity.
function sampleChannel(keys, ms, read) {
  let index = 0;
  while (index < keys.length - 2 && ms >= keys[index + 1].ms) index += 1;
  const from = keys[index];
  const to = keys[index + 1];
  const span = to.ms - from.ms;
  const t = Math.max(0, Math.min(1, (ms - from.ms) / span));
  const slope = key => (keys[key].stop
    ? 0
    : (read(keys[key + 1]) - read(keys[key - 1])) / (keys[key + 1].ms - keys[key - 1].ms));
  return (2 * t * t * t - 3 * t * t + 1) * read(from)
    + (t * t * t - 2 * t * t + t) * span * slope(index)
    + (3 * t * t - 2 * t * t * t) * read(to)
    + (t * t * t - t * t) * span * slope(index + 1);
}

/** Place the elbow so both arm segments keep a constant length, on the side of the hint. */
function solveElbow({shoulder, elbowHint, upperArm, forearm}, wrist) {
  const reach = wrist.map((value, axis) => value - shoulder[axis]);
  const distance = Math.hypot(...reach);
  const axisUnit = reach.map(value => value / distance);
  const along = (upperArm * upperArm - forearm * forearm + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, upperArm * upperArm - along * along));
  const hint = elbowHint.map((value, axis) => value - shoulder[axis]);
  const projection = dot(hint, axisUnit);
  const side = hint.map((value, axis) => value - projection * axisUnit[axis]);
  const sideLength = Math.hypot(...side);
  return shoulder.map((value, axis) => value + along * axisUnit[axis] + (height * side[axis]) / sideLength);
}

function denseKeyframes(recipe) {
  const total = Math.round((recipe.durationMs * recipe.fps) / 1000);
  return Array.from({length: total + 1}, (_, frame) => {
    const ms = (frame * 1000) / recipe.fps;
    const sample = read => sampleChannel(recipe.timeline, ms, read);
    const triple = channel => [0, 1, 2].map(axis => sample(key => key[channel][axis]));
    const rightWrist = triple('rightWrist');
    // 0 degrees faces the palm to the viewer; positive values supinate it toward the midline.
    const turn = radians(sample(key => key.supinationDegrees));
    return {
      ms,
      rightWrist,
      rightElbow: solveElbow(recipe.arm, rightWrist),
      rightDirection: triple('rightDirection'),
      rightAcross: [Math.cos(turn), 0, Math.sin(turn)],
      curl: Math.max(0, Math.min(1, sample(key => key.pinkyHook))),
    };
  });
}

function buildMotion(recipe) {
  const {palmScale} = recipe.handPose;
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 132 (PDF page 184), JUEVES, and Diccionario LSC SignWriting 2023 p. 70 (PDF p. 84), and owner 8-frame demonstration (2026-12-31); awaiting owner visual review and Deaf-led regional review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'jueves.authoring.json',
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceSection: recipe.referenceSection,
      referenceCitation: recipe.referenceCitation,
      referenceUrl: recipe.referenceUrl,
      signWritingReference: recipe.signWritingReference,
      handshapeReference: recipe.handshapeReference,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: recipe.strokes,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: palmScale,
      rigRightPalmScaleMax: palmScale,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(keyframe => Object.assign({}, keyframe, {
        right: {fist: 0},
        left: {fist: 0},
      })),
    },
    frames: buildFrames(Object.assign({}, recipe, {keyframes: denseKeyframes(recipe)})),
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(recipePath, 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'jueves.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`JUEVES: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion, sampleChannel, solveElbow};
