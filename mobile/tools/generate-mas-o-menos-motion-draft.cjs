'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-como-estas-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/conversation');
const recipeName = 'mas-o-menos.authoring.json';
const ease = progress => progress * progress * (3 - 2 * progress);

function buildMotion(recipe) {
  const toMs = frame => frame * 1000 / recipe.fps;
  const keyframes = recipe.keyframes.map(({frame}) => ({
    ms: toMs(frame),
    ...recipe.fixedPose,
    ...recipe.restingArm,
    rightAcross: recipe.rightAcross,
    tangentMode: 'zero',
  }));
  const {radians, settleFrame, releaseFrame} = recipe.headTilt;
  const armFrames = buildFrames({...recipe, keyframes});
  const lastFrame = armFrames.length - 1;
  const axisLength = Math.hypot(...recipe.fixedPose.rightDirection);
  const axis = recipe.fixedPose.rightDirection.map(value => value / axisLength);
  const wrist = recipe.fixedPose.rightWrist;
  let segment = 0;
  const frames = armFrames.map((frame, index) => {
    while (segment < recipe.keyframes.length - 2
      && index >= recipe.keyframes[segment + 1].frame) segment += 1;
    const from = recipe.keyframes[segment];
    const to = recipe.keyframes[segment + 1];
    const progress = ease(Math.min(1, (index - from.frame) / (to.frame - from.frame)));
    const degrees = from.axialRollDegrees + (to.axialRollDegrees - from.axialRollDegrees) * progress;
    const radiansAroundAxis = degrees * Math.PI / 180;
    const cosine = Math.cos(radiansAroundAxis);
    const sine = Math.sin(radiansAroundAxis);
    // Rotate the hand rigidly about the wrist-to-fingers axis. The arm stays fixed.
    const bodyHands = frame.bodyHands.map((point, landmark) => {
      if (landmark <= 54) return point;
      const offset = point.map((value, dimension) => value - wrist[dimension]);
      const dot = axis.reduce((sum, value, dimension) => sum + value * offset[dimension], 0);
      const cross = [
        axis[1] * offset[2] - axis[2] * offset[1],
        axis[2] * offset[0] - axis[0] * offset[2],
        axis[0] * offset[1] - axis[1] * offset[0],
      ];
      return point.map((_, dimension) => wrist[dimension]
        + offset[dimension] * cosine
        + cross[dimension] * sine
        + axis[dimension] * dot * (1 - cosine));
    });
    const fadeIn = ease(Math.min(1, index / settleFrame));
    const fadeOut = ease(Math.min(1, (lastFrame - index) / (lastFrame - releaseFrame)));
    return {
      ...frame,
      bodyHands,
      headOrientation: {...frame.headOrientation, roll: radians * fadeIn * fadeOut},
    };
  });
  const strokes = recipe.keyframes.flatMap(({frame, axialRollDegrees}, index) => {
    const previous = recipe.keyframes[index - 1];
    return previous && Math.abs(axialRollDegrees - previous.axialRollDegrees) === 180
      ? [{fromMs: Math.round(toMs(previous.frame)), toMs: Math.round(toMs(frame))}]
      : [];
  });

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {status: 'draft'},
    authoring: {
      source: 'procedural-keyframes',
      recipe: recipeName,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      ownerReference: recipe.ownerReference,
      speechAliases: recipe.speechAliases,
      strokes,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      contactAnchor: 'none',
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, recipeName), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'mas-o-menos.motion.json'), `${JSON.stringify(motion)}\n`);
}

module.exports = {buildMotion};
