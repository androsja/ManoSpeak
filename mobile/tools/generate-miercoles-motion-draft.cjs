'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-noviembre-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const recipePath = path.join(directory, 'miercoles.authoring.json');

const channels = ['rightWrist', 'rightElbow', 'rightDirection', 'fingerDirection', 'spinLean', 'lift'];

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

// Cubic Hermite through the timeline, so the hand keeps moving through each pose instead of stopping.
function sampleTimeline({timeline, poses}, ms) {
  const last = timeline.length - 1;
  let index = 0;
  while (index < last - 1 && ms >= timeline[index + 1].ms) index += 1;
  const from = timeline[index];
  const to = timeline[index + 1];
  const span = to.ms - from.ms;
  const t = Math.max(0, Math.min(1, (ms - from.ms) / span));
  const point = (key, channel, axis) => (channel === 'lift'
    ? timeline[key].lift
    : poses[timeline[key].pose][channel][axis]);
  const slope = (key, channel, axis) => (key === 0 || key === last || timeline[key].pose === timeline[Math.min(last, key + 1)].pose
    ? 0
    : (point(key + 1, channel, axis) - point(key - 1, channel, axis)) / (timeline[key + 1].ms - timeline[key - 1].ms));
  return Object.fromEntries(channels.map(channel => [channel, [0, 1, 2].map(axis => (
    (2 * t ** 3 - 3 * t ** 2 + 1) * point(index, channel, axis)
    + (t ** 3 - 2 * t ** 2 + t) * span * slope(index, channel, axis)
    + (3 * t ** 2 - 2 * t ** 3) * point(index + 1, channel, axis)
    + (t ** 3 - t ** 2) * span * slope(index + 1, channel, axis)
  ))]));
}

function denseKeyframes(recipe) {
  const total = Math.round((recipe.durationMs * recipe.fps) / 1000);
  return Array.from({length: total + 1}, (_, index) => {
    const ms = (index * 1000) / recipe.fps;
    const {fingerDirection, spinLean, lift: [liftSample], ...pose} = sampleTimeline(recipe, ms);
    // Like a skirt that opens while spinning: lift raises the fingers and leans them off the circle center.
    const lift = Math.max(0, Math.min(1, liftSample));
    const leaning = fingerDirection.map((value, axis) => value + spinLean[axis] * lift);
    // The fingers bend toward the palm, so the palm must face the finger direction.
    return {ms, ...pose, rightAcross: cross(pose.rightDirection, leaning), curl: 1 - lift};
  });
}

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
      scope: 'INSOR printed page 132 (PDF page 184), MIÉRCOLES, and Diccionario LSC SignWriting 2023 p. 84 (PDF p. 98), and owner 11-frame demonstration (2026-12-30); awaiting owner visual review and Deaf-led regional review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'miercoles.authoring.json',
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
  fs.writeFileSync(path.join(directory, 'miercoles.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`MIÉRCOLES: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion};
