'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const directory = path.join(root, 'mobile/assets/motions/drafts/conversation');
const leftElbow = 13;
const leftWrist = 15;
const leftHandStart = 33;
const zeroFace = Array.from({length: 468}, () => [0, 0, 0]);

function buildMotion(recipe) {
  const source = JSON.parse(fs.readFileSync(path.join(root, recipe.sourcePose), 'utf8'));
  const {fps, durationMs, stroke, expression} = recipe;
  const {nod} = expression;
  const [handX, handY, handZ] = recipe.handOffset;
  const frames = Array.from({length: Math.round(durationMs * fps / 1000) + 1}, (_, frame) => {
    const time = frame * 1000 / fps;
    const t = Math.min(1, Math.max(0, (time - stroke.fromMs) / (stroke.toMs - stroke.fromMs)));
    const progress = t * t * (3 - 2 * t);
    const bodyHands = source.map(([x, y, z], landmark) => {
      if (landmark === leftElbow) return [x, y + stroke.elbowDrop * progress, z];
      if (landmark === leftWrist || (landmark >= leftHandStart && landmark < leftHandStart + 21)) {
        return [x + handX, y + handY + stroke.wristDrop * progress, z + handZ];
      }
      return [x, y, z];
    });
    const nodProgress = Math.min(1, Math.max(0, (time - nod.fromMs) / (nod.toMs - nod.fromMs)));
    const pitch = nod.pitchRadians * Math.sin(Math.PI * nodProgress) ** 2;
    return {bodyHands, face: zeroFace, headOrientation: {yaw: 0, pitch, roll: 0}};
  });

  return {
    version: 2,
    fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: 'A closed hand with the thumb up and its pad facing forward. The hand makes one short downward movement accompanied by a broad smile and a slight nod.',
    publicationReview: {status: 'draft'},
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'bien.authoring.json',
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      visualReference: recipe.visualReference,
      strokes: [{fromMs: stroke.fromMs, toMs: stroke.toMs}],
    },
    avatarProfile: {
      activeHand: 'left',
      forceTwoHands: false,
      contactAnchor: 'none',
      rigLeftHandShape: 'thumb-up',
      rigLeftPalmScaleMin: 1,
      rigLeftPalmScaleMax: 1,
      rigLeftForearmFollowUpperArmRoll: true,
      rigLeftForearmMinimumScreenLength: 0.42,
      rigHandKeyframes: expression.smileKeyframes,
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'bien.authoring.json'), 'utf8'));
  fs.writeFileSync(path.join(directory, 'bien.motion.json'), JSON.stringify(buildMotion(recipe)) + '\n');
}

module.exports = {buildMotion};
