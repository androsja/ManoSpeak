'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-noviembre-motion-draft.cjs');
const {solveElbow} = require('./generate-jueves-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const recipePath = path.join(directory, 'martes.authoring.json');

function smoothstep(amount) {
  const t = Math.max(0, Math.min(1, amount));
  return t * t * (3 - 2 * t);
}

function lerpTriple(a, b, t) {
  return [0, 1, 2].map(axis => a[axis] + (b[axis] - a[axis]) * t);
}

/** Expand MARTES keyframes per frame so solveElbow preserves exact constant arm lengths. */
function denseKeyframes(recipe) {
  const keys = recipe.keyframes;
  const totalFrames = Math.round((recipe.durationMs * recipe.fps) / 1000);
  return Array.from({length: totalFrames + 1}, (_, frame) => {
    const ms = (frame * 1000) / recipe.fps;
    let segment = 0;
    for (let i = 0; i < keys.length - 1; i += 1) {
      if (ms >= keys[i].ms) segment = i;
    }
    const a = keys[segment];
    const b = keys[Math.min(keys.length - 1, segment + 1)];
    const dt = b.ms - a.ms;
    const t = dt <= 0 ? 0 : smoothstep((ms - a.ms) / dt);
    const rightWrist = lerpTriple(a.rightWrist, b.rightWrist, t);
    return {
      ms,
      rightWrist,
      rightElbow: solveElbow(recipe.arm, rightWrist),
      rightDirection: lerpTriple(a.rightDirection, b.rightDirection, t),
      rightAcross: lerpTriple(a.rightAcross, b.rightAcross, t),
      curl: a.curl + (b.curl - a.curl) * t,
    };
  });
}

/** Builds the deterministic authored v2 motion document for MARTES from its recipe. */
function buildMotion(recipe) {
  const frames = buildFrames({...recipe, keyframes: denseKeyframes(recipe)});
  const palmScale = recipe.handPose.palmScale === undefined ? 0.9 : recipe.handPose.palmScale;

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 131 (PDF page 183), MARTES, Diccionario LSC SignWriting 2023 p. 81 (PDF p. 95), and owner 6-frame demonstration (2026-12-31), which supersedes the photograph for hand location, orientation, and vertical up-and-down movement; awaiting owner visual review and Deaf-led regional review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'martes.authoring.json',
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
  fs.writeFileSync(path.join(directory, 'martes.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`MARTES: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion, denseKeyframes};
