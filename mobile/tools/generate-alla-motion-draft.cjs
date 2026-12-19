'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-el-motion-draft.cjs');
const {handPose, relaxedLeftHandPose} = require('./generate-yo-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/conversation');
const round = value => Math.round(value * 100000) / 100000;

function headYawAt(keyframes, ms) {
  let endIndex = keyframes.findIndex(keyframe => keyframe.ms >= ms);
  if (endIndex < 0) return keyframes[keyframes.length - 1]?.headYaw ?? 0;
  if (endIndex === 0) return keyframes[0]?.headYaw ?? 0;

  const start = keyframes[endIndex - 1];
  const end = keyframes[endIndex];
  const span = Math.max(1, end.ms - start.ms);
  const linear = Math.max(0, Math.min(1, (ms - start.ms) / span));
  const smooth = linear * linear * (3 - 2 * linear);
  const from = start.headYaw ?? 0;
  const to = end.headYaw ?? 0;
  return round(from + (to - from) * smooth);
}

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  frames.forEach((frame, index) => {
    const ms = (index * 1000) / recipe.fps;
    frame.headOrientation = {
      ...frame.headOrientation,
      yaw: headYawAt(recipe.keyframes, ms),
    };
  });

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 127 (PDF page 179), ALLÁ; based on the existing ÉL hand style and owner direction. Awaiting owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'alla.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      ownerVisualReference: recipe.ownerVisualReference,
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
      rigRightPalmScaleMin: 0.88,
      rigRightPalmScaleMax: 0.88,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(({
        frame,
        transitionFrames,
        smile,
        mouthPucker,
        mouthOpening,
        eyeWidening,
        indexBend,
        fistBend,
        thumbBend,
      }) => ({
        frame,
        transitionFrames,
        smile,
        mouthPucker,
        mouthOpening,
        eyeWidening,
        left: relaxedLeftHandPose(),
        right: handPose(indexBend, fistBend, thumbBend),
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'alla.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'alla.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`ALLÁ: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
