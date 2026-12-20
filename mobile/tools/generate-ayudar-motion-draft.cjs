'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-querer-motion-draft.cjs');
const directory = path.resolve(__dirname, '../assets/motions/drafts/courtesy');

function interpolateKeyframeScalar(keyframes, fps, frameIndex, field) {
  const ms = (frameIndex * 1000) / fps;
  let segmentIndex = 0;
  for (let i = 0; i < keyframes.length - 1; i++) {
    if (ms >= keyframes[i].ms) segmentIndex = i;
  }
  const a = keyframes[segmentIndex];
  const b = keyframes[Math.min(keyframes.length - 1, segmentIndex + 1)];
  const dt = b.ms - a.ms;
  const s = dt <= 0 ? 0 : Math.min(1, Math.max(0, (ms - a.ms) / dt));
  const smooth = s * s * (3 - 2 * s);
  const start = a[field] ?? 0;
  const end = b[field] ?? 0;
  return Math.round((start + (end - start) * smooth) * 100000) / 100000;
}

function buildMotion(recipe, recipeFile = 'ayudar.authoring.json') {
  const frames = buildFrames(recipe);
  const {startFrame, endFrame, startScale = 1, endScale} = recipe.approachScale;
  const hasHeadExtras = recipe.keyframes.some(key => key.headRoll !== undefined || key.headYaw !== undefined);
  frames.forEach((frame, frameIndex) => {
    const t = Math.max(0, Math.min(1, (frameIndex - startFrame) / (endFrame - startFrame)));
    const scale = startScale + (endScale - startScale) * t * t * (3 - 2 * t);
    for (const start of [33, 54]) {
      const wrist = frame.bodyHands[start];
      for (let index = start + 1; index < start + 21; index++) {
        frame.bodyHands[index] = frame.bodyHands[index].map((value, axis) => (
          Math.round((wrist[axis] + (value - wrist[axis]) * scale) * 100000) / 100000
        ));
      }
    }
    if (hasHeadExtras) {
      frame.headOrientation = {
        ...frame.headOrientation,
        yaw: interpolateKeyframeScalar(recipe.keyframes, recipe.fps, frameIndex, 'headYaw'),
        roll: interpolateKeyframeScalar(recipe.keyframes, recipe.fps, frameIndex, 'headRoll'),
      };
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
      source: 'procedural-keyframes', recipe: recipeFile,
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
