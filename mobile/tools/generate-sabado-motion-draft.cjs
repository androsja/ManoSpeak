'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-noviembre-motion-draft.cjs');
const {sampleChannel, solveElbow} = require('./generate-jueves-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const recipePath = path.join(directory, 'sabado.authoring.json');

/** The arm stays still; only the middle-thumb pinch opens and closes. */
function denseKeyframes(recipe) {
  const total = Math.round((recipe.durationMs * recipe.fps) / 1000);
  const rightElbow = solveElbow(recipe.arm, recipe.wristPose.rightWrist);
  return Array.from({length: total + 1}, (_, frame) => {
    const ms = (frame * 1000) / recipe.fps;
    const curl = Math.max(0, Math.min(1, sampleChannel(recipe.timeline, ms, key => key.pinch)));
    return Object.assign({ms, rightElbow, curl}, recipe.wristPose);
  });
}

function buildMotion(recipe) {
  const {palmScale} = recipe.handPose;
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 133 (PDF page 185), SÁBADO, and Diccionario LSC SignWriting 2023 p. 124 (PDF p. 138), and owner 7-frame demonstration (2026-12-31), which supersedes both for handshape, location and movement; awaiting owner visual review and Deaf-led regional review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'sabado.authoring.json',
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceSection: recipe.referenceSection,
      referenceCitation: recipe.referenceCitation,
      referenceUrl: recipe.referenceUrl,
      signWritingReference: recipe.signWritingReference,
      ownerReference: recipe.ownerReference,
      handshapeReference: recipe.handshapeReference,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: recipe.strokes,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: palmScale,
      rigRightPalmScaleMax: palmScale,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(keyframe => Object.assign({}, keyframe, {
        right: {fist: 0},
        left: {fist: 0},
      })),
    },
    frames: buildFrames(Object.assign({}, recipe, {keyframes: denseKeyframes(recipe)})),
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(recipePath, 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'sabado.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`SÁBADO: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion};
