'use strict';

const fs = require('node:fs');
const path = require('node:path');
const THREE = require('three');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const round = value => Math.round(value * 100000) / 100000;

function interpolate(a, b, amount) {
  const t = amount * amount * (3 - 2 * amount);
  return a.map((value, axis) => round(value + (b[axis] - value) * t));
}

function buildHandLandmarks(handPose) {
  // Only the GLB node hierarchy is needed for authoring; meshes and textures
  // are never loaded. The published JSON contains the resulting landmarks.
  const bytes = fs.readFileSync(path.resolve(__dirname, '../..', handPose.sourceModel));
  const document = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
  const nodes = document.nodes.map(node => {
    const object = new THREE.Object3D();
    object.name = node.name || '';
    if (node.matrix) {
      object.matrix.fromArray(node.matrix);
      object.matrix.decompose(object.position, object.quaternion, object.scale);
    } else {
      if (node.translation) object.position.fromArray(node.translation);
      if (node.rotation) object.quaternion.fromArray(node.rotation);
      if (node.scale) object.scale.fromArray(node.scale);
    }
    return object;
  });
  document.nodes.forEach((node, index) => {
    (node.children || []).forEach(child => nodes[index].add(nodes[child]));
  });
  const root = new THREE.Group();
  document.scenes[document.scene || 0].nodes.forEach(index => root.add(nodes[index]));
  root.updateMatrixWorld(true);
  const bone = name => {
    const result = nodes.find(node => node.name === name);
    if (!result) throw new Error(`Missing ENERO hand source bone: ${name}`);
    return result;
  };
  const position = object => object.getWorldPosition(new THREE.Vector3());
  const wrist = position(bone('DEF-hand.R'));
  const fingers = ['thumb', 'f_index', 'f_middle', 'f_ring', 'f_pinky'];
  const metacarpals = fingers.slice(1).map(finger => position(bone(`DEF-${finger}.01.R`)));
  const forward = metacarpals.reduce((sum, point) => sum.add(point), new THREE.Vector3())
    .multiplyScalar(0.25).sub(wrist).normalize();
  const lateral = metacarpals[0].clone().sub(metacarpals[3]);
  lateral.addScaledVector(forward, -lateral.dot(forward)).normalize();
  const normal = lateral.clone().cross(forward).normalize();
  const scale = 0.42 / position(bone('DEF-upper_arm.L')).distanceTo(position(bone('DEF-upper_arm.R')));
  const tips = new Map(fingers.map(finger => {
    const distal = bone(`DEF-${finger}.03.R`);
    const origin = position(distal);
    // Match the runtime's endpoint for a terminal deform bone.
    const endpoint = origin.clone().add(origin.clone().sub(position(distal.parent)));
    return [finger, distal.worldToLocal(endpoint)];
  }));
  Object.entries(handPose.jointRotationsDegrees).forEach(([finger, joints]) => {
    const prefix = finger === 'thumb' ? finger : `f_${finger}`;
    joints.forEach((angles, joint) => {
      const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        ...angles.map(THREE.MathUtils.degToRad), 'XYZ',
      ));
      bone(`DEF-${prefix}.0${joint + 1}.R`).quaternion.multiply(rotation);
    });
  });
  root.updateMatrixWorld(true);
  const project = point => {
    const delta = point.clone().sub(wrist);
    return [delta.dot(lateral) * scale, -delta.dot(forward) * scale, -delta.dot(normal) * scale]
      .map(value => Math.round(value * 1000000) / 1000000);
  };
  return [[0, 0, 0], ...fingers.flatMap(finger => [
    ...[1, 2, 3].map(joint => project(position(bone(`DEF-${finger}.0${joint}.R`)))),
    project(bone(`DEF-${finger}.03.R`).localToWorld(tips.get(finger).clone())),
  ])];
}

function buildFrames(recipe) {
  const total = recipe.durationMs * recipe.fps / 1000;
  const handLandmarks = buildHandLandmarks(recipe.handPose);
  const frames = [];
  for (let frame = 0; frame <= total; frame++) {
    const ms = frame * 1000 / recipe.fps;
    let segment = recipe.keyframes.findIndex(key => key.ms >= ms);
    if (segment < 0) segment = recipe.keyframes.length - 1;
    const a = recipe.keyframes[Math.max(0, segment - 1)];
    const b = recipe.keyframes[segment];
    const amount = a.ms === b.ms ? 0 : (ms - a.ms) / (b.ms - a.ms);
    const wrist = interpolate(a.rightWrist, b.rightWrist, amount);
    const elbow = interpolate(a.rightElbow, b.rightElbow, amount);
    const leftWrist = recipe.restPose.leftWrist;
    const leftElbow = recipe.restPose.leftElbow;
    const points = Array.from({length: 75}, () => [0, 0, 0]);
    points[11] = [0.71, 0.68, 0]; points[12] = [0.29, 0.68, 0];
    points[23] = [0.59, 1.15, 0]; points[24] = [0.41, 1.15, 0];
    points[13] = leftElbow; points[14] = elbow;
    points[15] = leftWrist; points[16] = wrist;
    const relaxedHand = [leftWrist];
    relaxedHand.push(
      [leftWrist[0] + 0.018, leftWrist[1] + 0.012, leftWrist[2]],
      [leftWrist[0] + 0.032, leftWrist[1] + 0.026, leftWrist[2]],
      [leftWrist[0] + 0.043, leftWrist[1] + 0.042, leftWrist[2]],
      [leftWrist[0] + 0.05, leftWrist[1] + 0.058, leftWrist[2]],
    );
    [-0.034, -0.012, 0.012, 0.034].forEach((offset, index) => {
      const length = [0.1, 0.12, 0.11, 0.09][index];
      relaxedHand.push(
        [leftWrist[0] + offset, leftWrist[1] + 0.015, leftWrist[2]],
        [leftWrist[0] + offset, leftWrist[1] + length * 0.4, leftWrist[2]],
        [leftWrist[0] + offset, leftWrist[1] + length * 0.72, leftWrist[2]],
        [leftWrist[0] + offset, leftWrist[1] + length, leftWrist[2]],
      );
    });
    relaxedHand.forEach((point, index) => { points[33 + index] = point; });
    // Bake the E directly from a model-proportioned hand. Partial rig curls
    // must not be blended over an unrelated flat landmark template.
    handLandmarks.forEach((offset, index) => {
      points[54 + index] = wrist.map((value, axis) => round(value + offset[axis]));
    });
    frames.push({bodyHands: points, face: Array.from({length: 468}, () => [0, 0, 0]),
      headOrientation: {yaw: 0, pitch: 0, roll: 0}});
  }
  return frames;
}

function buildMotion(recipe) {
  const wristYaw = recipe.motion.wristYawDegrees;
  const forearmRoll = recipe.motion.forearmRollDegrees;
  const holdFrame = Math.round(recipe.motion.initialHoldMs * recipe.fps / 1000);
  const rollKeys = [[0, 0, 0], [holdFrame, 0, 0],
    ...Array.from({length: recipe.motion.oscillationCount * 2}, (_, index) => {
      const sign = index % 2 === 0 ? 1 : -1;
      return [holdFrame + (index + 1) * 4, wristYaw * sign, forearmRoll * sign];
    }), [34, 0, 0], [36, 0, 0]];
  const rightHandPose = (wristYawDegrees, forearmAxialRollDegrees) => ({fist: 0,
    depthOffset: recipe.motion.handDepthOffset,
    thumbExtension: recipe.motion.thumbExtension, forearmAxialRollDegrees,
    wristPitch: 0, wristYaw: wristYawDegrees, wristRoll: 0});
  return {
    version: 2, fps: recipe.fps, layout: 'pose33_left21_right21_face468',
    description: recipe.description, reference: recipe.reference,
    publicationReview: {status: 'draft', scope: 'INSOR, Tiempo — Meses del año — ENERO, printed page 135 (PDF page 187); awaiting owner visual and linguistic review.'},
    authoring: {source: 'procedural-keyframes', recipe: 'enero.authoring.json', referencePage: recipe.referencePage,
      referencePdfPage: recipe.pdfPage, referenceSection: recipe.referenceSection,
      referenceCitation: recipe.referenceCitation, handshapeReference: recipe.handshapeReference,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: recipe.motion.initialHoldMs, toMs: 1000}]},
    avatarProfile: {activeHand: 'right', forceTwoHands: false, rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured', contactAnchor: 'none',
      rigRightPalmScaleMin: recipe.handPose.palmScale, rigRightPalmScaleMax: recipe.handPose.palmScale,
      rigHandKeyframes: rollKeys.map(([frame, yaw, forearmRotation]) => ({frame, transitionFrames: 3,
        right: rightHandPose(yaw, forearmRotation), left: {fist: 0}}))},
    frames: buildFrames(recipe),
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'enero.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'enero.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`ENERO: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion, buildFrames, buildHandLandmarks};
