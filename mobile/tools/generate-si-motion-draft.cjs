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
const cross = ([ax, ay, az], [bx, by, bz]) => [
  ay * bz - az * by,
  az * bx - ax * bz,
  ax * by - ay * bx,
];
const normalize = vector => {
  const length = Math.hypot(...vector);
  return length > 1e-8 ? vector.map(value => value / length) : [0, -1, 0];
};

function buildMotion(recipe) {
  const {rightHandRigCalibration: calibration} = readJson(path.join(drafts, recipe.calibrationRecipe));
  const {basePose, nodKeyframes, handshape} = recipe;
  const baseForward = normalize(basePose.rightDirection);
  const baseAcross = normalize(basePose.rightAcross);
  // Right hand palm normal points along -cross(forward, across).
  const basePalm = normalize(cross(baseForward, baseAcross).map(value => -value));

  const keyframes = nodKeyframes.map(key => {
    const theta = (key.flexDegrees * Math.PI) / 180;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const rightDirection = normalize(
      baseForward.map((value, axis) => value * cos + basePalm[axis] * sin)
    ).map(round);
    const rightWrist = [
      basePose.rightWrist[0],
      round(basePose.rightWrist[1] + (key.wristDrop ?? 0)),
      basePose.rightWrist[2],
    ];
    return {
      ms: key.ms,
      label: key.label,
      rightWrist,
      rightElbow: basePose.rightElbow,
      rightDirection,
      rightAcross: baseAcross.map(round),
      leftWrist: basePose.leftWrist,
      leftElbow: basePose.leftElbow,
      leftDirection: basePose.leftDirection,
      leftAcross: basePose.leftAcross,
      headPitch: key.headPitch ?? 0,
      tangentMode: 'zero',
    };
  });

  const frames = buildFrames({...recipe, keyframes});
  const shape = {curl: 1, gather: 0, pinch: 1, fingerJointAngles: handshape.fingerJointAngles};
  for (const {bodyHands} of frames) {
    const fist = authoredHand(bodyHands.slice(54), 'right', shape, handshape.thumbTarget, calibration);
    bodyHands.splice(54, 21, ...fist);
  }

  const strokes = [];
  for (let index = 1; index < nodKeyframes.length; index += 1) {
    const prev = nodKeyframes[index - 1];
    const curr = nodKeyframes[index];
    if (curr.flexDegrees > prev.flexDegrees) {
      strokes.push({fromMs: prev.ms, toMs: curr.ms});
    }
  }

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 458 (PDF page 510), SÍ. Avatar fist flexion and synchronized head nod await owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'si.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'fist',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 1.08,
      rigRightPalmScaleMax: 1.08,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.facialKeyframes.map(keyframe => ({
        ...keyframe,
        right: {fist: 0},
        left: relaxedLeftHandPose(),
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const motion = buildMotion(readJson(path.join(directory, 'si.authoring.json')));
  fs.writeFileSync(path.join(directory, 'si.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`SÍ: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
