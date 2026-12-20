'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames, buildHandLandmarks} = require('./generate-enero-motion-draft.cjs');

const DIRECTORY = path.resolve(__dirname, '../assets/motions/drafts/numbers');
const RECIPE_PATH = path.join(DIRECTORY, 'cero.authoring.json');
const OUTPUT_PATH = path.join(DIRECTORY, 'cero.motion.json');

function round(value) {
  return Math.round(value * 100000) / 100000;
}

function smoothstep(amount) {
  const t = Math.max(0, Math.min(1, amount));
  return t * t * (3 - 2 * t);
}

function buildMotion(recipe) {
  const baseFrames = buildFrames(recipe);
  const openLandmarks = buildHandLandmarks(recipe.openHandPose);
  const closedLandmarks = buildHandLandmarks(recipe.handPose);
  const morphDurationMs = recipe.morphDurationMs ?? 400;
  const morphFrames = Math.round((morphDurationMs * recipe.fps) / 1000);

  const frames = baseFrames.map((frame, index) => {
    const ms = (index * 1000) / recipe.fps;
    const progress = smoothstep(morphDurationMs <= 0 ? 1 : ms / morphDurationMs);
    const bodyHands = frame.bodyHands.map(point => [...point]);
    const wrist = bodyHands[16];
    for (let landmark = 0; landmark < 21; landmark += 1) {
      const start = openLandmarks[landmark];
      const end = closedLandmarks[landmark];
      bodyHands[54 + landmark] = [0, 1, 2].map(axis => (
        round(wrist[axis] + start[axis] + (end[axis] - start[axis]) * progress)
      ));
    }
    return {...frame, bodyHands};
  });

  const rightHandPose = (wristYaw, forearmAxialRollDegrees) => ({
    fist: 0,
    depthOffset: recipe.motion.handDepthOffset,
    forearmAxialRollDegrees,
    wristPitch: 0,
    wristYaw,
    wristRoll: 0,
  });

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {
      status: 'draft',
      scope: 'Calderón & León Corredor (2016), PDF page 96. The avatar motion awaits owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'cero.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      speechAliases: recipe.speechAliases,
      strokes: [{fromMs: 0, toMs: morphDurationMs}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      contactAnchor: 'none',
      rigRightPalmScaleMin: recipe.handPose.palmScale,
      rigRightPalmScaleMax: recipe.handPose.palmScale,
      rigHandKeyframes: [
        {
          frame: 0,
          transitionFrames: 0,
          right: rightHandPose(0, 0),
          left: {fist: 0},
        },
        {
          frame: morphFrames,
          transitionFrames: morphFrames,
          right: rightHandPose(recipe.motion.wristYawDegrees, recipe.motion.forearmRollDegrees),
          left: {fist: 0},
        },
      ],
    },
    semantic: {
      schema: 'vozual.number-motion-draft',
      status: 'draft',
      language: recipe.language,
      gloss: recipe.gloss,
      number: recipe.number,
      speechAliases: recipe.speechAliases,
      source: {
        title: recipe.referenceCitation,
        pages: String(recipe.referencePage),
        url: recipe.referenceUrl,
      },
      handshape: {
        thumb: 'curved-o',
        index: 'curved-o',
        middle: 'curved-o',
        ring: 'curved-o',
        pinky: 'curved-o',
      },
      locationPresentationNote: 'The active right hand is posed beside the lower face/upper chest with model-proportioned landmarks that transition from an open hand into the O shape; this is a constructed avatar draft, not regional performance evidence.',
      realizationNote: 'Constructed avatar draft from the cited LSC numeral description; not a recorded regional performance.',
      timingNote: 'Prototype transition and hold duration for renderer review; not source timing evidence.',
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(RECIPE_PATH, 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(motion)}\n`);
  console.log(`CERO: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
