'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildMotion: buildAyudarMotion} = require('./generate-ayudar-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/courtesy');

/**
 * Generates the directional AYÚDAME motion draft reusing the AYUDAR procedural builder.
 */
function buildMotion(recipe) {
  const motion = buildAyudarMotion(recipe, 'ayudame.authoring.json');
  motion.publicationReview.scope = 'The owner visually approved this motion; generated output remains a draft until promoted.';
  return motion;
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'ayudame.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'ayudame.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`AYÚDAME: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion};
