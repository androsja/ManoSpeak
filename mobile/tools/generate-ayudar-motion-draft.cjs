'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-querer-motion-draft.cjs');
const directory = path.resolve(__dirname, '../assets/motions/drafts/courtesy');

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  const {startFrame, endFrame, endScale} = recipe.approachScale;
  frames.forEach((frame, frameIndex) => {
    const t = Math.max(0, Math.min(1, (frameIndex - startFrame) / (endFrame - startFrame)));
    const scale = 1 + (endScale - 1) * t * t * (3 - 2 * t);
    for (const start of [33, 54]) {
      const wrist = frame.bodyHands[start];
      for (let index = start + 1; index < start + 21; index++) {
        frame.bodyHands[index] = frame.bodyHands[index].map((value, axis) => (
          Math.round((wrist[axis] + (value - wrist[axis]) * scale) * 100000) / 100000
        ));
      }
    }
  });
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {status: 'draft', scope: 'INSOR printed page 243, PDF page 295; owner visual review pending.'},
    authoring: {
      source: 'procedural-keyframes', recipe: 'ayudar.authoring.json',
      referenceCitation: recipe.referenceCitation, referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage, ownerVisualReference: recipe.ownerVisualReference,
      strokes: recipe.strokes,
    },
    avatarProfile: recipe.avatarProfile,
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'ayudar.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'ayudar.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`AYUDAR: ${motion.frames.length} authored frames; draft only.`);
}
module.exports = {buildMotion};
