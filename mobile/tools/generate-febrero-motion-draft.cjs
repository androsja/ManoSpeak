'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames: buildBaseFrames} = require('./generate-enero-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const round = value => Math.round(value * 100000) / 100000;

function smoothstep(amount) {
  const t = Math.max(0, Math.min(1, amount));
  return t * t * (3 - 2 * t);
}

function interpolateTiltDegrees(keyframes, ms) {
  let segment = 0;
  for (let i = 0; i < keyframes.length - 1; i += 1) {
    if (ms >= keyframes[i].ms) segment = i;
  }
  const a = keyframes[segment];
  const b = keyframes[Math.min(keyframes.length - 1, segment + 1)];
  const dt = b.ms - a.ms;
  const t = dt <= 0 ? 0 : smoothstep((ms - a.ms) / dt);
  const startTilt = a.tiltDegrees === undefined ? 0 : a.tiltDegrees;
  const endTilt = b.tiltDegrees === undefined ? 0 : b.tiltDegrees;
  return startTilt + (endTilt - startTilt) * t;
}

function rotateInFrontalPlane(offset, degrees) {
  if (Math.abs(degrees) < 1e-6) return offset;
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  // Positive tilt leans the upright hand slightly inward (+x) in normalized body space.
  return [
    offset[0] * cos - offset[1] * sin,
    offset[0] * sin + offset[1] * cos,
    offset[2],
  ];
}

function buildFrames(recipe) {
  const baseFrames = buildBaseFrames(recipe);
  const zeroOffsets = baseFrames[0].bodyHands.slice(54, 75).map((point, index) => (
    index === 0 ? [0, 0, 0] : point.map((value, axis) => value - baseFrames[0].bodyHands[16][axis])
  ));

  return baseFrames.map((frame, index) => {
    const ms = (index * 1000) / recipe.fps;
    const tiltDegrees = interpolateTiltDegrees(recipe.keyframes, ms);
    const wrist = frame.bodyHands[16];
    const bodyHands = frame.bodyHands.map(point => [...point]);
    zeroOffsets.forEach((offset, landmark) => {
      const rotated = rotateInFrontalPlane(offset, tiltDegrees);
      bodyHands[54 + landmark] = wrist.map((value, axis) => round(value + rotated[axis]));
    });
    return Object.assign({}, frame, {bodyHands});
  });
}

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  const holdFrame = Math.round((recipe.motion.initialHoldMs * recipe.fps) / 1000);
  const finalFrame = frames.length - 1;
  const neutralRight = {
    fist: 0,
    depthOffset: recipe.motion.handDepthOffset,
    thumbExtension: recipe.motion.thumbExtension,
    forearmAxialRollDegrees: 0,
    wristPitch: 0,
    wristYaw: 0,
    wristRoll: 0,
  };

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 135 (PDF page 187), Annex 3 F (printed page 573 / PDF page 625), and owner-supplied 2026-12-02 stills; awaiting owner visual and linguistic review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'febrero.authoring.json',
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.pdfPage,
      referenceSection: recipe.referenceSection,
      referenceCitation: recipe.referenceCitation,
      referenceUrl: recipe.referenceUrl,
      visualReference: recipe.visualReference,
      handshapeReference: recipe.handshapeReference,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: recipe.motion.initialHoldMs, toMs: recipe.durationMs - 200}],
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
        {frame: 0, transitionFrames: 0, right: neutralRight, left: {fist: 0}},
        {frame: holdFrame, transitionFrames: 3, right: neutralRight, left: {fist: 0}},
        {frame: finalFrame, transitionFrames: 3, right: neutralRight, left: {fist: 0}},
      ],
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'febrero.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'febrero.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`FEBRERO: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion, buildFrames};
