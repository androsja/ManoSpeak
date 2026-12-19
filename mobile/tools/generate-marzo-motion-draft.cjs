'use strict';

const fs = require('node:fs');
const path = require('node:path');
const THREE = require('three');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const round = value => Math.round(value * 100000) / 100000 || 0;
const roundPoint = point => point.map(round);

function smoothstep(amount) {
  const t = Math.max(0, Math.min(1, amount));
  return t * t * (3 - 2 * t);
}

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

function lerp3(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function handBasis(forwardInput, acrossInput) {
  const forward = normalize(forwardInput);
  const dot = acrossInput[0] * forward[0] + acrossInput[1] * forward[1] + acrossInput[2] * forward[2];
  const across = normalize([
    acrossInput[0] - dot * forward[0],
    acrossInput[1] - dot * forward[1],
    acrossInput[2] - dot * forward[2],
  ]);
  const palm = normalize(cross(across, forward));
  return {across, forward, palm};
}

function basisQuaternion(basis) {
  const matrix = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(...basis.across),
    new THREE.Vector3(...basis.forward),
    new THREE.Vector3(...basis.palm)
  );
  return new THREE.Quaternion().setFromRotationMatrix(matrix);
}

function interpolateBasis(basisA, basisB, t) {
  const q = basisQuaternion(basisA).clone().slerp(basisQuaternion(basisB), t);
  const across = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  const forward = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  return handBasis([forward.x, forward.y, forward.z], [across.x, across.y, across.z]);
}

function createGlbRig(sourceModel) {
  const bytes = fs.readFileSync(path.resolve(__dirname, '../..', sourceModel));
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
    if (!result) throw new Error(`Missing MARZO hand source bone: ${name}`);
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
  const restQuaternions = new Map();
  fingers.forEach(finger => {
    [1, 2, 3].forEach(joint => {
      const name = `DEF-${finger}.0${joint}.R`;
      restQuaternions.set(name, bone(name).quaternion.clone());
    });
  });

  return function sampleOffsets(handPose, curlBlend) {
    const palmScale = handPose.palmScale === undefined ? 1 : handPose.palmScale;
    fingers.forEach(finger => {
      const key = finger === 'thumb' ? 'thumb' : finger.slice(2);
      const restJoints = handPose.restRotationsDegrees[key];
      const targetJoints = handPose.jointRotationsDegrees[key];
      [1, 2, 3].forEach((joint, idx) => {
        const name = `DEF-${finger}.0${joint}.R`;
        const b = bone(name);
        const angles = restJoints[idx].map((r, axis) => (
          r + (targetJoints[idx][axis] - r) * curlBlend
        ));
        const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(
          ...angles.map(THREE.MathUtils.degToRad),
          'XYZ'
        ));
        b.quaternion.copy(restQuaternions.get(name)).multiply(rotation);
      });
    });
    root.updateMatrixWorld(true);
    const project = point => {
      const delta = point.clone().sub(wrist);
      return [
        delta.dot(lateral) * scale * palmScale,
        -delta.dot(forward) * scale * palmScale,
        -delta.dot(normal) * scale * palmScale,
      ];
    };
    return [[0, 0, 0]].concat(fingers.flatMap(finger => [
      ...[1, 2, 3].map(joint => project(position(bone(`DEF-${finger}.0${joint}.R`)))),
      project(bone(`DEF-${finger}.03.R`).localToWorld(tips.get(finger).clone())),
    ]));
  };
}

function relaxedLeftHand(leftWrist) {
  const hand = [roundPoint(leftWrist)];
  hand.push(
    roundPoint([leftWrist[0] + 0.018, leftWrist[1] + 0.012, leftWrist[2]]),
    roundPoint([leftWrist[0] + 0.032, leftWrist[1] + 0.026, leftWrist[2]]),
    roundPoint([leftWrist[0] + 0.043, leftWrist[1] + 0.042, leftWrist[2]]),
    roundPoint([leftWrist[0] + 0.05, leftWrist[1] + 0.058, leftWrist[2]])
  );
  [-0.034, -0.012, 0.012, 0.034].forEach((offset, index) => {
    const length = [0.1, 0.12, 0.11, 0.09][index];
    hand.push(
      roundPoint([leftWrist[0] + offset, leftWrist[1] + 0.015, leftWrist[2]]),
      roundPoint([leftWrist[0] + offset, leftWrist[1] + length * 0.4, leftWrist[2]]),
      roundPoint([leftWrist[0] + offset, leftWrist[1] + length * 0.72, leftWrist[2]]),
      roundPoint([leftWrist[0] + offset, leftWrist[1] + length, leftWrist[2]])
    );
  });
  return hand;
}

function buildFrames(recipe) {
  const sampleOffsets = createGlbRig(recipe.handPose.sourceModel);
  const keys = recipe.keyframes;
  const totalFrames = Math.round((recipe.durationMs * recipe.fps) / 1000);
  const leftWrist = recipe.restPose.leftWrist;
  const leftElbow = recipe.restPose.leftElbow;
  const leftHand = relaxedLeftHand(leftWrist);
  const zeroFace = Array.from({length: 468}, () => [0, 0, 0]);
  const frames = [];

  for (let index = 0; index <= totalFrames; index += 1) {
    const ms = (index * 1000) / recipe.fps;
    let segment = 0;
    for (let i = 0; i < keys.length - 1; i += 1) {
      if (ms >= keys[i].ms) segment = i;
    }
    const a = keys[segment];
    const b = keys[Math.min(keys.length - 1, segment + 1)];
    const dt = b.ms - a.ms;
    const t = dt <= 0 ? 0 : smoothstep((ms - a.ms) / dt);

    const rightWrist = roundPoint(lerp3(a.rightWrist, b.rightWrist, t));
    const rightElbow = roundPoint(lerp3(a.rightElbow, b.rightElbow, t));
    const basisA = handBasis(a.rightDirection, a.rightAcross);
    const basisB = handBasis(b.rightDirection, b.rightAcross);
    const basis = interpolateBasis(basisA, basisB, t);
    const curlBlend = a.curl + (b.curl - a.curl) * t;
    const localOffsets = sampleOffsets(recipe.handPose, curlBlend);

    const bodyHands = Array.from({length: 75}, () => [0, 0, 0]);
    bodyHands[11] = [0.71, 0.68, 0];
    bodyHands[12] = [0.29, 0.68, 0];
    bodyHands[13] = leftElbow;
    bodyHands[14] = rightElbow;
    bodyHands[15] = leftWrist;
    bodyHands[16] = rightWrist;
    bodyHands[23] = [0.59, 1.15, 0];
    bodyHands[24] = [0.41, 1.15, 0];

    leftHand.forEach((point, landmark) => {
      bodyHands[33 + landmark] = point;
    });
    localOffsets.forEach(([x, y, z], landmark) => {
      // Transform local GLB offsets (x=across, y=-forward, z=-palm) into body space.
      const dx = basis.across[0] * x + basis.forward[0] * (-y) + basis.palm[0] * (-z);
      const dy = basis.across[1] * x + basis.forward[1] * (-y) + basis.palm[1] * (-z);
      const dz = basis.across[2] * x + basis.forward[2] * (-y) + basis.palm[2] * (-z);
      bodyHands[54 + landmark] = roundPoint([
        rightWrist[0] + dx,
        rightWrist[1] + dy,
        rightWrist[2] + dz,
      ]);
    });

    frames.push({
      bodyHands,
      face: zeroFace,
      headOrientation: {yaw: 0, pitch: 0, roll: 0},
    });
  }

  return frames;
}

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  const palmScale = recipe.handPose.palmScale === undefined ? 1 : recipe.handPose.palmScale;
  const lastFrame = frames.length - 1;
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 136 (PDF page 188), Annex 3 Z (printed page 573 / PDF page 625), and SignWriting 2023 p.81 (PDF p.95); awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'marzo.authoring.json',
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.pdfPage,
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
      rigRightForearmFollowUpperArmRoll: true,
      contactAnchor: 'none',
      rigRightPalmScaleMin: palmScale,
      rigRightPalmScaleMax: palmScale,
      rigHandKeyframes: [
        {frame: 0, transitionFrames: 0, smile: 0.06, right: {fist: 0, thumbExtension: 1}, left: {fist: 0}},
        {frame: 13, transitionFrames: 8, smile: 0.12, right: {fist: 0, thumbExtension: 1}, left: {fist: 0}},
        {frame: 54, transitionFrames: 4, smile: 0.12, right: {fist: 0, thumbExtension: 1}, left: {fist: 0}},
        {frame: lastFrame, transitionFrames: 10, smile: 0.06, right: {fist: 0, thumbExtension: 1}, left: {fist: 0}},
      ],
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'marzo.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'marzo.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`MARZO: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion, buildFrames};
