'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-buenos-dias-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/courtesy');

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  // The reference uses one hand; keep the uncaptured supporting hand inactive.
  frames.forEach(frame => {
    for (let point = 33; point < 54; point++) frame.bodyHands[point] = [0, 0, 0];
  });
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {
      status: 'draft',
      scope: 'Owner still and INSOR printed page 488 (PDF page 540); awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'con-gusto.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      visualReference: recipe.visualReference,
      speechAliases: recipe.speechAliases,
      strokes: recipe.strokes,
    },
    avatarProfile: recipe.avatarProfile,
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'con-gusto.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'con-gusto.motion.json'), JSON.stringify(motion) + '\n');
  console.log(`CON GUSTO: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion};
