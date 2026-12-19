'use strict';

const fs = require('node:fs');
const path = require('node:path');
const THREE = require('three');
const {buildFrames: buildBodyFrames} = require('./generate-mama-motion-draft.cjs');
const {relaxedLeftHandPose} = require('./generate-yo-motion-draft.cjs');

const drafts = path.resolve(__dirname, '../assets/motions/drafts');
const directory = path.join(drafts, 'family');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const round = value => Math.round(value * 100000) / 100000;
const lerp = (a, b, t) => a + (b - a) * t;
const cross = ([ax, ay, az], [bx, by, bz]) => [
  ay * bz - az * by,
  az * bx - ax * bz,
  ax * by - ay * bx,
];
const normalize = vector => {
  const length = Math.hypot(...vector);
  return length > 1e-8 ? vector.map(value => value / length) : [0, 1, 0];
};

function smoothstep(value) {
  const clamped = Math.max(0, Math.min(1, value));
  return clamped * clamped * (3 - 2 * clamped);
}

function buildGlbLHandOffsets(handPose) {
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
    if (!result) throw new Error(`Missing JULIO hand source bone: ${name}`);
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
    const endpoint = origin.clone().add(origin.clone().sub(position(distal.parent)));
    return [finger, distal.worldToLocal(endpoint)];
  }));

  Object.entries(handPose.jointRotationsDegrees).forEach(([finger, joints]) => {
    const prefix = finger === 'thumb' ? finger : `f_${finger}`;
    joints.forEach((angles, joint) => {
      const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        ...angles.map(THREE.MathUtils.degToRad),
        'XYZ',
      ));
      bone(`DEF-${prefix}.0${joint + 1}.R`).quaternion.multiply(rotation);
    });
  });
  root.updateMatrixWorld(true);

  const project = point => {
    const delta = point.clone().sub(wrist);
    return [delta.dot(lateral) * scale, delta.dot(forward) * scale, delta.dot(normal) * scale];
  };
  return [[0, 0, 0], ...fingers.flatMap(finger => [
    ...[1, 2, 3].map(joint => project(position(bone(`DEF-${finger}.0${joint}.R`)))),
    project(bone(`DEF-${finger}.03.R`).localToWorld(tips.get(finger).clone())),
  ])];
}

function placeRightHandOffsets(openHand, localOffsets, palmScale) {
  const wrist = openHand[0];
  const palmCenter = openHand[9].map((value, axis) => (value + openHand[13][axis]) * 0.5);
  const forward = normalize(palmCenter.map((value, axis) => value - wrist[axis]));
  const rawAcross = openHand[5].map((value, axis) => value - openHand[17][axis]);
  const dot = rawAcross.reduce((sum, value, axis) => sum + value * forward[axis], 0);
  const across = normalize(rawAcross.map((value, axis) => value - dot * forward[axis]));
  const palm = normalize(cross(across, forward));
  return localOffsets.map(([u, v, w]) => wrist.map((value, axis) => round(
    value + (across[axis] * u + forward[axis] * v + palm[axis] * w) * palmScale,
  )));
}

function buildMotion(recipe) {
  const localOffsets = buildGlbLHandOffsets(recipe.handPose);
  const keyframes = recipe.keyframes.map(keyframe => ({
    ...recipe.leftRest,
    ...keyframe,
  }));
  const frames = buildBodyFrames({...recipe, keyframes});
  const {startFrame, endFrame} = recipe.extensionTiming;
  const span = Math.max(1, endFrame - startFrame);

  frames.forEach(({bodyHands}, frameIndex) => {
    const progress = smoothstep((frameIndex - startFrame) / span);
    const palmScale = lerp(recipe.handPose.palmScaleMin, recipe.handPose.palmScaleMax, progress);
    const hand = placeRightHandOffsets(bodyHands.slice(54), localOffsets, palmScale);
    bodyHands.splice(54, 21, ...hand);
  });

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 137 (PDF page 189), JULIO, Annex 3 L configuration (printed page 573 / PDF page 625), and owner-supplied 2026-12-18 stills. Draft awaits owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'julio.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referenceSection: recipe.referenceSection,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.pdfPage ?? recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      handshapeReference: recipe.handshapeReference,
      ownerVisualReference: recipe.ownerVisualReference,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: 333, toMs: 800}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigForearmRollBeforeHand: true,
      rigRightPalmScaleMin: recipe.handPose.palmScaleMin,
      rigRightPalmScaleMax: recipe.handPose.palmScaleMax,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.facialKeyframes.map(({rightForearmAxialRollDegrees, ...keyframe}) => ({
        ...keyframe,
        right: {
          fist: 0,
          ...(rightForearmAxialRollDegrees === undefined
            ? {}
            : {forearmAxialRollDegrees: rightForearmAxialRollDegrees}),
        },
        left: relaxedLeftHandPose(),
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = readJson(path.join(directory, 'julio.authoring.json'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'julio.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`JULIO: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion, buildGlbLHandOffsets};
