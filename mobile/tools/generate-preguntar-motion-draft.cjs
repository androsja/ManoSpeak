'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  buildFrames,
  handPose,
  relaxedLeftHandPose,
} = require('./generate-yo-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/conversation');

function buildMotion(recipe) {
  const previewStartFrame = recipe.initialPoseFrame;
  const frames = buildFrames(recipe).slice(previewStartFrame);
  const contactEndFrame = recipe.contactEndFrame - previewStartFrame;
  const strokeEndFrame = recipe.strokeEndFrame - previewStartFrame;
  const toMs = frame => Math.round(frame * 1000 / recipe.fps);
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR and Instituto Caro y Cuervo, printed page 455 (PDF page 507). Owner visual and directional review pending.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'preguntar.authoring.json',
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      previewStartFrame,
      previewStartTimeMs: recipe.initialPoseSourceTimeMs ?? 0,
      speechAliases: recipe.releaseMetadata.speechAliases,
      directionalInterpretation: recipe.directionalInterpretation,
      strokes: [
        {fromMs: toMs(contactEndFrame), toMs: toMs(strokeEndFrame)},
      ],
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
      contactAnchor: 'chin',
      contactStartFrame: 0,
      contactEndFrame,
      rigContactLandmark: 8,
      rigContactUseAvatarAnchor: true,
      rigContactSnap: 1,
      rigContactFadeFrames: 2,
      rigHandKeyframes: recipe.handKeyframes
        .map(({frame, transitionFrames, indexJoints}) => {
          const right = handPose(0, 1, 0.8);
          right.fingerJoints.index = [...indexJoints];
          return {
            frame: frame - previewStartFrame,
            transitionFrames,
            left: relaxedLeftHandPose(),
            right,
          };
        }),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'preguntar.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'preguntar.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`PREGUNTAR: ${motion.frames.length} authored v2 JSON frames; draft only.`);
}

module.exports = {buildMotion};
