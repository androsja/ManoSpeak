'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const directory = path.join(root, 'mobile/assets/motions/drafts/conversation');
const leftElbow = 13;
const leftWrist = 15;
const leftHandStart = 33;

function sadFace(source, cornerDrop) {
  const [leftX, leftY] = source[33];
  const [rightX, rightY] = source[263];
  const downX = leftY - rightY;
  const downY = rightX - leftX;
  const centerX = (source[13][0] + source[14][0]) / 2;
  const centerY = (source[13][1] + source[14][1]) / 2;
  const scaleSquared = downX ** 2 + downY ** 2;
  return source.map(([x, y, z], index) => {
    if (index !== 61 && index !== 291) return [x, y, z];
    const baseline = ((x - centerX) * downX + (y - centerY) * downY) / scaleSquared;
    return [x + (cornerDrop - baseline) * downX, y + (cornerDrop - baseline) * downY, z];
  });
}

function buildMotion(recipe) {
  const {bodyHands: pose, face: capturedFace} = JSON.parse(
    fs.readFileSync(path.join(root, recipe.sourcePose), 'utf8'),
  );
  const [handX, handY] = pose[leftHandStart];
  const {fps, durationMs, stroke, expression} = recipe;
  const roll = recipe.handRollDegrees * Math.PI / 180;
  const cosine = Math.cos(roll);
  const sine = Math.sin(roll);
  const frames = Array.from({length: Math.round(durationMs * fps / 1000) + 1}, (_, frame) => {
    const ms = frame * 1000 / fps;
    const t = Math.min(1, Math.max(0, (ms - stroke.fromMs) / (stroke.toMs - stroke.fromMs)));
    const progress = t * t * (3 - 2 * t);
    const drop = recipe.wristLowering + stroke.wristDrop * progress;
    const bodyHands = pose.map(([x, y, z], index) => {
      if (index === leftElbow) return [x, y + recipe.elbowLowering + stroke.elbowDrop * progress, z];
      if (index === leftWrist) return [x, y + drop, z];
      if (index >= leftHandStart && index < leftHandStart + 21) {
        const dx = x - handX;
        const dy = y - handY;
        return [handX + dx * cosine - dy * sine, handY + dx * sine + dy * cosine + drop, z];
      }
      return [x, y, z];
    });
    const frown = Math.sin(Math.PI * t) ** 2;
    const face = sadFace(capturedFace, expression.mouthCornerDrop * frown);
    return {bodyHands, face, headOrientation: {yaw: 0, pitch: 0, roll: 0}};
  });
  return {
    version: 2,
    fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: 'A closed hand faces palm forward with the extended thumb pointing down, then makes one short downward stroke with raised inner brows and lowered mouth corners.',
    publicationReview: {status: 'draft'},
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'mal.authoring.json',
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      strokes: [{fromMs: stroke.fromMs, toMs: stroke.toMs}],
    },
    avatarProfile: {
      activeHand: 'left',
      forceTwoHands: false,
      contactAnchor: 'none',
      rigLeftHandShape: 'thumb-up',
      rigLeftPalmScaleMin: 1,
      rigLeftPalmScaleMax: 1,
      rigLeftForearmFollowUpperArmRoll: true,
      rigLeftForearmAxialRollDegrees: recipe.forearmRollDegrees,
      rigHandKeyframes: [
        {frame: 0, browRaise: expression.innerBrowRaise * 0.5},
        {frame: Math.round((stroke.fromMs + stroke.toMs) * fps / 2000),
          transitionFrames: 10, browRaise: expression.innerBrowRaise},
      ],
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'mal.authoring.json'), 'utf8'));
  fs.writeFileSync(path.join(directory, 'mal.motion.json'), JSON.stringify(buildMotion(recipe)) + '\n');
}

module.exports = {buildMotion};
