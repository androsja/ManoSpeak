'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames: buildBodyFrames} = require('./generate-buenos-dias-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const round = value => Math.round(value * 100000) / 100000;

function oneHand(wrist, side, shape) {
  const radialSign = side === 'right' ? 1 : -1;
  const tilt = shape.forwardTiltDegrees * Math.PI / 180;
  // Tilt the forward axis slightly down so the parallel indices remain
  // readable from the frontal camera, without moving either wrist target.
  const point = (radial, forward, palm = 0) => [
    round(wrist[0] + radial * radialSign),
    round(wrist[1] + forward * Math.sin(tilt) + palm * Math.cos(tilt)),
    round(wrist[2] - forward * Math.cos(tilt) + palm * Math.sin(tilt)),
  ];
  const hand = [[...wrist], ...shape.thumb.map(coords => point(...coords))];
  shape.fingers.forEach(({radial, base, lengths, flexionDegrees}) => {
    let forward = base;
    let palm = 0;
    hand.push(point(radial, forward, palm));
    let bend = 0;
    lengths.forEach((length, joint) => {
      bend += flexionDegrees[joint] * Math.PI / 180;
      forward += length * Math.cos(bend);
      palm += length * Math.sin(bend);
      hand.push(point(radial, forward, palm));
    });
  });
  return hand;
}

function buildMotion(recipe) {
  const frames = buildBodyFrames(recipe);
  for (const {bodyHands} of frames) {
    for (const [side, offset, wrist] of [['left', 33, 15], ['right', 54, 16]]) {
      oneHand(bodyHands[wrist], side, recipe.handShape)
        .forEach((point, index) => { bodyHands[offset + index] = point; });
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
      scope: 'INSOR printed page 208 (PDF page 260), HERMANO; awaiting owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'hermano.authoring.json',
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: recipe.strokes,
      contactReferences: recipe.contactReferences,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigLeftForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: recipe.handShape.palmScale,
      rigRightPalmScaleMax: recipe.handShape.palmScale,
      rigLeftPalmScaleMin: recipe.handShape.palmScale,
      rigLeftPalmScaleMax: recipe.handShape.palmScale,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(({frame, transitionFrames, smile}) => ({
        frame,
        transitionFrames,
        smile,
        left: {fist: 0, fingerJoints: recipe.handShape.rigFingerJoints},
        right: {fist: 0, fingerJoints: recipe.handShape.rigFingerJoints},
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'hermano.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'hermano.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`HERMANO: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
