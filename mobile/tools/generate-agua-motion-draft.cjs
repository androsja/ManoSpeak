'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-buenos-dias-motion-draft.cjs');
const directory = path.resolve(__dirname, '../assets/motions/drafts/courtesy');

function grindAroundThumb(frames, rotation) {
  const {axis, startFrame, endFrame, oscillations, amplitudeDegrees, pivotLandmark} = rotation;
  if (axis !== 'forearm' || !Number.isInteger(startFrame) || !Number.isInteger(endFrame)
    || endFrame <= startFrame || !Number.isFinite(oscillations) || oscillations <= 0
    || !Number.isFinite(amplitudeDegrees) || amplitudeDegrees <= 0 || amplitudeDegrees > 30
    || !Number.isInteger(pivotLandmark) || pivotLandmark < 0 || pivotLandmark > 20) {
    throw new Error('AGUA rotation must define a bounded forearm grind around a hand landmark.');
  }
  const baseFrame = frames[startFrame];
  if (!baseFrame || !frames[endFrame]) {
    throw new Error('AGUA contact frames must fit inside the authored motion.');
  }
  const pivot = [...baseFrame.bodyHands[54 + pivotLandmark]];
  const baseHand = baseFrame.bodyHands.slice(54, 75).map(point => [...point]);
  const elbow = baseFrame.bodyHands[14];
  const wrist = baseFrame.bodyHands[16];
  const axisVector = wrist.map((value, index) => value - elbow[index]);
  const axisLength = Math.hypot(...axisVector);
  if (axisLength <= 1e-8) throw new Error('AGUA forearm axis must have non-zero length.');
  const axisUnit = axisVector.map(value => value / axisLength);

  for (let frameIndex = startFrame; frameIndex <= endFrame; frameIndex += 1) {
    const progress = (frameIndex - startFrame) / (endFrame - startFrame);
    const angle = Math.sin(Math.PI * 2 * oscillations * progress)
      * amplitudeDegrees * Math.PI / 180;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const bodyHands = frames[frameIndex].bodyHands;

    baseHand.forEach(([x, y, z], landmark) => {
      const relative = [x - pivot[0], y - pivot[1], z - pivot[2]];
      const cross = [
        axisUnit[1] * relative[2] - axisUnit[2] * relative[1],
        axisUnit[2] * relative[0] - axisUnit[0] * relative[2],
        axisUnit[0] * relative[1] - axisUnit[1] * relative[0],
      ];
      const dot = axisUnit.reduce((sum, value, index) => sum + value * relative[index], 0);
      bodyHands[54 + landmark] = [
        ...relative.map((value, index) => Number((pivot[index]
          + value * cosine
          + cross[index] * sine
          + axisUnit[index] * dot * (1 - cosine)).toFixed(5))),
      ];
    });
    bodyHands[16] = [...bodyHands[54]];
  }
}

function buildMotion(recipe) {
  const keyframes = recipe.keyframes.map(pose => ({
    ms: pose.ms,
    rightWrist: pose.wrist,
    rightElbow: pose.elbow,
    rightDirection: pose.direction ?? [0.24, -1, 0.05],
    rightAcross: pose.across ?? [-0.48, 0, 0.88],
    leftWrist: [0.74, 1.27, -0.16],
    leftElbow: [0.74, 0.97, -0.07],
    leftDirection: [0.02, 1, -0.12],
    headPitch: 0,
  }));
  const frames = buildFrames({...recipe, keyframes});
  for (const {bodyHands} of frames) {
    // Keep the A thumb close to the index side and pointing past the fist.
    const wrist = bodyHands[54];
    const forward = bodyHands[66].map((value, axis) => (value - wrist[axis]) / 0.18);
    const lateral = bodyHands[59].map((value, axis) => (value - bodyHands[71][axis] - 0.004 * forward[axis]) / 0.07);
    const thumb = [[0.024, 0.015], [0.043, 0.047], [0.045, 0.082], [0.043, 0.112]];
    thumb.forEach(([across, along], index) => {
      bodyHands[55 + index] = wrist.map((value, axis) => Number((value + lateral[axis] * across + forward[axis] * along).toFixed(5)));
    });
  }
  if (recipe.rotation) grindAroundThumb(frames, recipe.rotation);
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {status: 'draft', scope: 'INSOR page 58; awaiting owner visual review.'},
    authoring: {source: 'procedural-keyframes', recipe: 'agua.authoring.json', referencePage: 58, speechAliases: ['agua']},
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'thumb-up',
      rigRightPalmScaleMin: 0.84,
      rigRightPalmScaleMax: 0.84,
      contactAnchor: 'chin',
      rigContactWindows: recipe.contactWindows,
      rigContactLandmark: 4,
      rigContactUseAvatarAnchor: true,
      rigContactSnap: 1,
      rigContactFadeFrames: 3,
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'agua.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'agua.motion.json'), JSON.stringify(motion) + '\n');
  console.log(`AGUA: ${motion.frames.length} authored frames; local draft.`);
}
module.exports = {buildMotion};
