'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-noviembre-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const recipePath = path.join(directory, 'lunes.authoring.json');
const round = value => Math.round(value * 100000) / 100000 || 0;

function smoothstep(amount) {
  const t = Math.max(0, Math.min(1, amount));
  return t * t * (3 - 2 * t);
}

/** Expand clock-hand arc keyframes into per-frame circular forearm poses around the elbow. */
function expandClockArcKeyframes(recipe) {
  const {forearmXyRadius, wristZ, palmForwardBiasX} = recipe.arcPivot;
  const keys = recipe.arcKeyframes;
  const totalFrames = Math.round((recipe.durationMs * recipe.fps) / 1000);
  const frameKeys = [];

  for (let frame = 0; frame <= totalFrames; frame += 1) {
    const ms = (frame * 1000) / recipe.fps;
    let segment = 0;
    for (let i = 0; i < keys.length - 1; i += 1) {
      if (ms >= keys[i].ms) segment = i;
    }
    const a = keys[segment];
    const b = keys[Math.min(keys.length - 1, segment + 1)];
    const dt = b.ms - a.ms;
    const t = dt <= 0 ? 0 : smoothstep((ms - a.ms) / dt);

    const forearmAngle = ((a.forearmAngleDegrees + (b.forearmAngleDegrees - a.forearmAngleDegrees) * t) * Math.PI) / 180;
    const handTilt = ((a.handTiltDegrees + (b.handTiltDegrees - a.handTiltDegrees) * t) * Math.PI) / 180;
    const rightElbow = a.rightElbow.map((value, axis) => round(value + (b.rightElbow[axis] - value) * t));
    const rightWrist = [
      round(rightElbow[0] + forearmXyRadius * Math.sin(forearmAngle)),
      round(rightElbow[1] - forearmXyRadius * Math.cos(forearmAngle)),
      wristZ,
    ];
    const rightDirection = [round(Math.sin(handTilt)), round(-Math.cos(handTilt)), 0];
    const rightAcross = [round(Math.cos(handTilt)), round(Math.sin(handTilt)), palmForwardBiasX];

    frameKeys.push({
      ms,
      rightWrist,
      rightElbow,
      rightDirection,
      rightAcross,
      curl: 1,
    });
  }
  return frameKeys;
}

function buildMotion(recipe) {
  const frames = buildFrames({...recipe, keyframes: expandClockArcKeyframes(recipe)});
  const palmScale = recipe.handPose.palmScale === undefined ? 0.9 : recipe.handPose.palmScale;

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 131 (PDF page 183), LUNES, and Diccionario LSC SignWriting 2023 p. 75 (PDF p. 89); awaiting owner visual review and Deaf-led regional review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'lunes.authoring.json',
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceSection: recipe.referenceSection,
      referenceCitation: recipe.referenceCitation,
      referenceUrl: recipe.referenceUrl,
      signWritingReference: recipe.signWritingReference,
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
      rigHandKeyframes: recipe.handKeyframes.map(({
        frame,
        transitionFrames,
        smile,
        mouthPucker,
        mouthOpening,
        eyeWidening,
        browRaise,
      }) => ({
        frame,
        transitionFrames,
        smile,
        mouthPucker,
        mouthOpening,
        eyeWidening,
        browRaise,
        right: {fist: 0},
        left: {fist: 0},
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(recipePath, 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'lunes.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`LUNES: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion, expandClockArcKeyframes};
