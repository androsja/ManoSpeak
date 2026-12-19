'use strict';

const fs = require('node:fs');
const path = require('node:path');

const motions = path.resolve(__dirname, '../assets/motions');
const directory = path.join(motions, 'drafts/family');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function buildMotion(recipe) {
  const base = readJson(path.join(motions, recipe.baseMotion));
  const handshape = readJson(path.join(motions, recipe.handshapeMotion));
  const {transitionFrames, holdFrames, rightElbow, rightWrist} = recipe.ending;
  const start = base.frames.at(-1);
  const pose = handshape.frames.at(-1);
  const target = [...start.bodyHands];
  for (const landmark of [13, 15]) target[landmark] = pose.bodyHands[landmark];
  target[14] = rightElbow;
  target[16] = rightWrist;
  target.splice(33, 21, ...pose.bodyHands.slice(33, 54));
  const originalWrist = pose.bodyHands[54];
  target.splice(54, 21, ...pose.bodyHands.slice(54).map(point =>
    point.map((value, axis) => rightWrist[axis] + value - originalWrist[axis])));

  const frames = [...base.frames];
  for (let frame = 1; frame <= transitionFrames + holdFrames; frame += 1) {
    const fraction = Math.min(1, frame / transitionFrames);
    const progress = fraction * fraction * (3 - 2 * fraction);
    frames.push({
      ...start,
      bodyHands: start.bodyHands.map((point, index) => point.map((value, axis) => {
        const position = value + (target[index][axis] - value) * progress;
        return Math.round(position * 100000) / 100000;
      })),
    });
  }

  const finalFrame = base.frames.length - 1 + transitionFrames;
  const {left, right} = handshape.avatarProfile.rigHandKeyframes.at(-1);
  const finalKey = {frame: finalFrame, transitionFrames, smile: 0.1, left, right};
  return {
    version: base.version,
    fps: base.fps,
    layout: base.layout,
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 208 (PDF page 260) for the base movement and the owner-provided HERMANA still for the final A. Awaiting owner visual approval.',
    },
    authoring: {
      ...base.authoring,
      recipe: 'hermana.authoring.json',
      referenceCitation: recipe.sourceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      ownerVisualReference: recipe.ownerVisualReference,
      speechAliases: recipe.releaseMetadata.speechAliases,
    },
    avatarProfile: {
      ...base.avatarProfile,
      rigHandKeyframes: [
        ...base.avatarProfile.rigHandKeyframes,
        finalKey,
        {...finalKey, frame: frames.length - 1, transitionFrames: 0},
      ],
    },
    frames,
  };
}

if (require.main === module) {
  const motion = buildMotion(readJson(path.join(directory, 'hermana.authoring.json')));
  fs.writeFileSync(path.join(directory, 'hermana.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`HERMANA: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
