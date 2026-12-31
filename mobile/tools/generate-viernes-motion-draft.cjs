'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-noviembre-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const recipePath = path.join(directory, 'viernes.authoring.json');
const round = value => Math.round(value * 100000) / 100000 || 0;

function smoothstep(amount) {
  const t = Math.max(0, Math.min(1, amount));
  return t * t * (3 - 2 * t);
}

/** Expand side-to-side forearm pendulum keyframes around a nearly stationary elbow. */
function expandLateralArcKeyframes(recipe) {
  const {forearmXyRadius, wristZ, palmMedialBiasZ} = recipe.arcPivot;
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
    // Negative medial across-axis turns palm toward +z ("con la palma hacia atrás"), biased slightly inward.
    const rightAcross = [round(-Math.cos(handTilt)), round(-Math.sin(handTilt)), palmMedialBiasZ];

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

/** Builds the deterministic authored v2 motion document for VIERNES from its recipe. */
function buildMotion(recipe) {
  const frames = buildFrames({...recipe, keyframes: expandLateralArcKeyframes(recipe)});
  const palmScale = recipe.handPose.palmScale === undefined ? 0.9 : recipe.handPose.palmScale;

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 132 (PDF page 184), VIERNES, and Diccionario LSC SignWriting 2023 p. 140 (PDF p. 154); awaiting owner visual review and Deaf-led regional review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'viernes.authoring.json',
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
  fs.writeFileSync(path.join(directory, 'viernes.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`VIERNES: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion};
