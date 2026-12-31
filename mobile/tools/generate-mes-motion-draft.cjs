'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-querer-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const round = value => Math.round(value * 100000) / 100000;

// Places handshape 1 at the wrist. Each hand supplies an orthonormal basis:
// forward (extended index), radial (thumb side) and palm (palm normal).
function placeHand(wrist, basis, shape) {
  const point = (radial, forward, palm = 0) => wrist.map((value, axis) => round(
    value + radial * basis.radial[axis] + forward * basis.forward[axis] + palm * basis.palm[axis],
  ));
  const hand = [[...wrist], ...shape.thumb.map(coords => point(...coords))];
  shape.fingers.forEach(({radial, base, lengths, flexionDegrees}) => {
    let forward = base;
    let palm = 0;
    let bend = 0;
    hand.push(point(radial, forward, palm));
    lengths.forEach((length, joint) => {
      bend += (flexionDegrees[joint] * Math.PI) / 180;
      forward += length * Math.cos(bend);
      palm += length * Math.sin(bend);
      hand.push(point(radial, forward, palm));
    });
  });
  return hand;
}

function buildMotion(recipe) {
  const {handShape, handBasis} = recipe;
  const frames = buildFrames(recipe);
  frames.forEach(({bodyHands}) => {
    [['left', 33, 15], ['right', 54, 16]].forEach(([side, offset, wrist]) => {
      placeHand(bodyHands[wrist], handBasis[side], handShape)
        .forEach((point, index) => { bodyHands[offset + index] = point; });
    });
  });
  const hand = {fist: 0, fingerJoints: handShape.rigFingerJoints};

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 148 (PDF page 200), MES, and owner reference stills; awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'mes.authoring.json',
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
      rigRightPalmScaleMin: handShape.palmScale,
      rigRightPalmScaleMax: handShape.palmScale,
      rigLeftPalmScaleMin: handShape.palmScale,
      rigLeftPalmScaleMax: handShape.palmScale,
      contactAnchor: 'none',
      rigHandKeyframes: [0, frames.length - 1].map(frame => ({
        frame, transitionFrames: 0, smile: 0, left: hand, right: hand,
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'mes.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'mes.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`MES: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion};
