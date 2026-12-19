'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-mama-motion-draft.cjs');
const {authoredHand} = require('./generate-aprender-motion-draft.cjs');
const {relaxedLeftHandPose} = require('./generate-yo-motion-draft.cjs');

const drafts = path.resolve(__dirname, '../assets/motions/drafts');
const directory = path.join(drafts, 'conversation');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const round = value => Math.round(value * 100000) / 100000;
const subtract = (a, b) => a.map((value, axis) => value - b[axis]);
const cross = ([ax, ay, az], [bx, by, bz]) => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
const unit = vector => {
  const length = Math.hypot(...vector);
  return vector.map(value => value / length);
};

function indexExtensionAt(keys, frame) {
  const nextIndex = keys.findIndex(key => key.frame > frame);
  if (nextIndex === -1) return keys.at(-1).extension;
  const previous = keys[nextIndex - 1];
  const next = keys[nextIndex];
  const t = (frame - previous.frame) / (next.frame - previous.frame);
  return previous.extension + (next.extension - previous.extension) * t * t * (3 - 2 * t);
}

function buildMotion(recipe) {
  const {rightHandRigCalibration: calibration} = readJson(path.join(drafts, recipe.foldCalibrationRecipe));
  const {thumbTarget, fingerJointAngles, raisedIndexJointAngles} = recipe.handshape;
  const indexLengths = calibration.chains[1].lengths;
  const fistShape = {curl: 1, gather: 0, pinch: 1, fingerJointAngles};
  const frames = buildFrames(recipe);
  for (const [frame, {bodyHands}] of frames.entries()) {
    const openHand = bodyHands.slice(54);
    const fist = authoredHand(openHand, 'right', fistShape, thumbTarget, calibration);
    const extension = indexExtensionAt(recipe.indexKeyframes, frame);
    const forward = unit(subtract(openHand[8], openHand[5]));
    const palm = unit(cross(subtract(openHand[5], openHand[17]), forward));
    let angle = 0;
    indexLengths.forEach((length, joint) => {
      const flexion = fingerJointAngles[joint] + (raisedIndexJointAngles[joint] - fingerJointAngles[joint]) * extension;
      angle += flexion * Math.PI / 180;
      fist[6 + joint] = fist[5 + joint].map((value, axis) => round(value + length * (
        forward[axis] * Math.cos(angle) + palm[axis] * Math.sin(angle)
      )));
    });
    bodyHands.splice(54, 21, ...fist);
  }

  const toMs = frame => Math.round(frame * 1000 / recipe.fps);
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 118 (PDF page 170), ENTENDER, and owner-provided stills and instructions for the repeated index motion. Avatar preview awaits owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'entender.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      speechAliases: recipe.releaseMetadata.speechAliases,
      ownerVisualReference: recipe.ownerVisualReference,
      strokes: recipe.indexKeyframes.flatMap((key, index, keys) => {
        const previous = keys[index - 1];
        return previous?.extension === 0 && key.extension === 1
          ? [{fromMs: toMs(previous.frame), toMs: toMs(key.frame)}] : [];
      }),
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightPalmScaleMin: 0.88,
      rigRightPalmScaleMax: 0.88,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: [{
        frame: 0,
        transitionFrames: 0,
        right: {fist: 0},
        left: relaxedLeftHandPose(),
      }],
    },
    frames,
  };
}

if (require.main === module) {
  const motion = buildMotion(readJson(path.join(directory, 'entender.authoring.json')));
  fs.writeFileSync(path.join(directory, 'entender.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`ENTENDER: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
