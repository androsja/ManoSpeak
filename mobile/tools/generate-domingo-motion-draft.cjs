'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames, createGlbRig, handBasis} = require('./generate-noviembre-motion-draft.cjs');
const {solveElbow} = require('./generate-jueves-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const recipePath = path.join(directory, 'domingo.authoring.json');
const round = value => Math.round(value * 100000) / 100000 || 0;

function smoothstep(amount) {
  const t = Math.max(0, Math.min(1, amount));
  return t * t * (3 - 2 * t);
}

/** Expand forehead cross thumb targets into wrist and elbow keyframes preserving A-thumb contact. */
function expandCrossKeyframes(recipe) {
  const sampleLocalOffsets = createGlbRig(recipe.handPose.sourceModel);
  const thumbLocal = sampleLocalOffsets(recipe.handPose, 1)[4];
  const {rightDirection, rightAcross} = recipe.handOrientation;
  const basis = handBasis(rightDirection, rightAcross, 'right');
  const thumbOffset = [0, 1, 2].map(axis => (
    basis.across[axis] * thumbLocal[0]
    + basis.forward[axis] * thumbLocal[1]
    + basis.palm[axis] * thumbLocal[2]
  ));

  const keys = recipe.thumbKeyframes;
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

    const thumbTarget = [0, 1, 2].map(axis => a.thumbTip[axis] + (b.thumbTip[axis] - a.thumbTip[axis]) * t);
    thumbTarget[2] += (b.arcZ || 0) * Math.sin(Math.PI * t);

    const rightWrist = thumbTarget.map((value, axis) => round(value - thumbOffset[axis]));
    const rightElbow = solveElbow(recipe.arm, rightWrist).map(round);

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

/** Builds the deterministic authored v2 motion document for DOMINGO from its recipe. */
function buildMotion(recipe) {
  const frames = buildFrames({...recipe, keyframes: expandCrossKeyframes(recipe)});
  const palmScale = recipe.handPose.palmScale === undefined ? 0.9 : recipe.handPose.palmScale;

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 133 (PDF page 185), DOMINGO, and Diccionario LSC SignWriting 2023 p. 37 (PDF p. 51); awaiting owner visual review and Deaf-led regional review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'domingo.authoring.json',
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
  fs.writeFileSync(path.join(directory, 'domingo.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`DOMINGO: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion};
