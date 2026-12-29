'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-querer-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const recipePath = path.join(directory, 'diciembre.authoring.json');

function subtract(a, b) {
  return a.map((value, axis) => value - b[axis]);
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize(vector) {
  const length = Math.hypot(...vector);
  return length > 1e-8 ? vector.map(value => value / length) : vector;
}

// Rotates the thumb joints around the wrist toward the index finger, in the plane of the hand,
// so the extended thumb sits closer to the other fingers while staying apart from them.
function adductThumb(bodyHands, wristIndex, thumbStart, indexStart, degrees) {
  if (!degrees) return bodyHands;
  const angle = (degrees * Math.PI) / 180;
  const wrist = bodyHands[wristIndex];
  const thumbTip = subtract(bodyHands[thumbStart + 3], wrist);
  const indexTip = subtract(bodyHands[indexStart + 3], wrist);
  const axis = normalize(cross(thumbTip, indexTip));
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const result = bodyHands.map(point => [...point]);
  for (let joint = 0; joint < 4; joint += 1) {
    const v = subtract(bodyHands[thumbStart + joint], wrist);
    const axisDot = axis.reduce((sum, value, axisIndex) => sum + value * v[axisIndex], 0);
    const rotated = v.map((value, axisIndex) => (
      value * cos + cross(axis, v)[axisIndex] * sin + axis[axisIndex] * axisDot * (1 - cos)
    ));
    result[thumbStart + joint] = rotated.map((value, axisIndex) => Math.round((value + wrist[axisIndex]) * 100000) / 100000);
  }
  return result;
}

function buildMotion(recipe) {
  const degrees = recipe.thumbAdductDegrees ?? 0;
  const frames = buildFrames(recipe).map(frame => ({
    ...frame,
    bodyHands: adductThumb(adductThumb(frame.bodyHands, 54, 55, 59, degrees), 33, 34, 38, degrees),
  }));
  const openHand = {
    fist: 0,
    fingerFanAll: false,
    fingerSplayDegrees: 0,
  };
  const totalFrames = frames.length - 1;

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 139 (PDF page 191), DICIEMBRE; awaiting owner visual review of palm orientation and turn direction.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'diciembre.authoring.json',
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
      rigRightForearmFollowUpperArmRoll: true,
      rigLeftForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 1,
      rigRightPalmScaleMax: 1,
      rigLeftPalmScaleMin: 1,
      rigLeftPalmScaleMax: 1,
      rigLeftFingerFanAll: false,
      rigRightFingerFanAll: false,
      rigLeftFingerSplayDegrees: 0,
      rigRightFingerSplayDegrees: 0,
      contactAnchor: 'none',
      rigHandKeyframes: [
        {frame: 0, transitionFrames: 0, smile: 0, left: openHand, right: openHand},
        {frame: totalFrames, transitionFrames: 0, smile: 0, left: openHand, right: openHand},
      ],
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(recipePath, 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'diciembre.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`DICIEMBRE: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion};
