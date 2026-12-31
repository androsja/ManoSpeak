'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildMotion: buildIndexHandsMotion} = require('./generate-mes-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');

// SEMANA uses the same two-handed configuration 1 builder as MES.
function buildMotion(recipe) {
  const motion = buildIndexHandsMotion(recipe);
  return {
    ...motion,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 152 (PDF page 204), SEMANA; awaiting owner visual review and Deaf-led regional review.',
    },
    authoring: {...motion.authoring, recipe: 'semana.authoring.json'},
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'semana.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'semana.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`SEMANA: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion};
