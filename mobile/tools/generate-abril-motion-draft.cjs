'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-querer-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const recipePath = path.join(directory, 'abril.authoring.json');

const round = value => Math.round(value * 100000) / 100000;

function normalize(vector) {
  const length = Math.hypot(...vector);
  return length > 1e-8 ? vector.map(value => value / length) : [0, 1, 0];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function distance(a, b) {
  return Math.hypot(...a.map((value, axis) => value - b[axis]));
}

function bendMiddleFingerInPalmPlane(bodyHands, handStart, side, angleRadians) {
  const wrist = bodyHands[handStart];
  const indexMcp = bodyHands[handStart + 5];
  const middleMcp = bodyHands[handStart + 9];
  const pinkyMcp = bodyHands[handStart + 17];
  const forward = normalize(middleMcp.map((value, axis) => value - wrist[axis]));
  const lateral = pinkyMcp.map((value, axis) => value - indexMcp[axis]);
  const palmNormal = normalize(side === 'right' ? cross(forward, lateral) : cross(lateral, forward));
  const cos = Math.cos(angleRadians);
  const sin = Math.sin(angleRadians);
  const direction = normalize(forward.map((value, axis) => value * cos + palmNormal[axis] * sin));

  for (let joint = 1; joint <= 3; joint += 1) {
    const landmark = handStart + 9 + joint;
    const length = distance(middleMcp, bodyHands[landmark]);
    bodyHands[landmark] = middleMcp.map((value, axis) => round(value + direction[axis] * length));
  }
}

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  const transitionFrames = recipe.tapTransitionFrames ?? 5;
  const maxBendRadians = ((recipe.tapBendDegrees ?? 85) * Math.PI) / 180;
  const taps = recipe.taps.map(tap => ({
    ...tap,
    frame: Math.round((tap.ms * recipe.fps) / 1000),
  }));

  frames.forEach(({bodyHands}, frame) => {
    taps.forEach(tap => {
      const delta = Math.abs(tap.frame - frame);
      if (delta >= transitionFrames) return;
      const progress = 1 - delta / transitionFrames;
      const eased = progress * progress * (3 - 2 * progress);
      const handStart = tap.activeHand === 'right' ? 54 : 33;
      bendMiddleFingerInPalmPlane(bodyHands, handStart, tap.activeHand, maxBendRadians * eased);
    });
  });

  const openHand = {
    fist: 0,
    fingerFanAll: true,
    fingerSplayDegrees: 8,
  };
  const totalFrames = frames.length - 1;

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 136 (PDF page 188), ABRIL, and owner 2026-12-18 reference stills; awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'abril.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referenceSection: recipe.referenceSection,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      signWritingReference: recipe.signWritingReference,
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
      rigLeftForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 1,
      rigRightPalmScaleMax: 1,
      rigLeftPalmScaleMin: 1,
      rigLeftPalmScaleMax: 1,
      rigLeftFingerFanAll: true,
      rigRightFingerFanAll: true,
      rigLeftFingerSplayDegrees: 8,
      rigRightFingerSplayDegrees: 8,
      contactAnchor: 'none',
      rigHandKeyframes: [
        {frame: 0, transitionFrames: 0, smile: 0.15, left: openHand, right: openHand},
        {frame: totalFrames, transitionFrames: 0, smile: 0.15, left: openHand, right: openHand},
      ],
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(recipePath, 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'abril.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`ABRIL: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion};
