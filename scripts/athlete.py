"""Bake the clothed MakeHuman mesh and game-engine rig into a compact indexed skin."""
from collections import defaultdict
import gzip
import json
from pathlib import Path
import re
import struct
import urllib.request
import zipfile

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.artifacts' / 'human'
REV = '33c2ef9af463d4e3c245026dfb5e27902584102c'
BASE = f'https://raw.githubusercontent.com/makehumancommunity/mpfb2/{REV}/src/mpfb/data/'
PACK = 'https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip'
CLOTHES = ('clothes/male_casualsuit04', 'clothes/shoes02', 'eyes/low-poly')


def source():
    CACHE.mkdir(exist_ok=True, parents=True)
    files = [('3dobjs/base.obj', 'base.obj')]
    for name in ['rig', 'weights']:
        files.append((f'rigs/standard/{name}.game_engine.json', f'{name}.json'))
    for target in targets:
        files.append((f'targets/macrodetails/{target}.target.gz', f'{target}.target.gz'))
    for key, filename in files:
        if not (CACHE / filename).exists():
            urllib.request.urlretrieve(BASE + key, CACHE / filename)
    for item in CLOTHES:
        for suffix in ('.mhclo', '.obj'):
            filename = f'{item}/{Path(item).name}{suffix}'
            if (CACHE / filename).exists():
                continue
            archive = Path.home() / '.cache/axethrower/mh.zip'
            archive.parent.mkdir(parents=True, exist_ok=True)
            if not archive.exists():
                urllib.request.urlretrieve(PACK, archive)
            with zipfile.ZipFile(archive) as pack:
                pack.extract(filename, CACHE)


def obj(path):
    verts, groups, group = [], defaultdict(list), ''
    for line in path.read_text().splitlines():
        if line.startswith('v '):
            verts.append([float(x) for x in line.split()[1:4]])
        if line.startswith('g '):
            group = line.split()[1]
        if line.startswith('f '):
            ids = [int(x.split('/')[0]) - 1 for x in line.split()[1:]]
            if len(ids) == 3:
                ids.append(ids[-1])
            assert len(ids) == 4
            groups[group].append(ids)
    return np.array(verts), groups


targets = {
    'caucasian-male-young': 1/3,
    'african-male-young': 1/3,
    'asian-male-young': 1/3,
    'universal-male-young-maxmuscle-averageweight': .51,
}
source()
base, groups = obj(CACHE / 'base.obj')
for target, weight in targets.items():
    with gzip.open(CACHE / (target + '.target.gz')) as f:
        delta = np.loadtxt(f)
        if len(delta):
            base[delta[:, 0].astype(int)] += weight * delta[:, 1:]

rig = json.loads((CACHE / 'rig.json').read_text())
rig.pop('Root')
weights = json.loads((CACHE / 'weights.json').read_text())['weights']
skin = np.zeros((len(base), len(rig)))
for i, name in enumerate(rig):
    for v, w in weights[name]:
        skin[v, i] = w
hidden = set()


def garment(item):
    prefix = CACHE / item / Path(item).name
    markup = prefix.with_suffix('.mhclo').read_text()
    data, _, deleted = markup.partition('delete_verts')
    for start, end in re.findall(r'(\d+)(?:\s*-\s*(\d+))?', deleted):
        hidden.update(range(int(start), int(end or start) + 1))
    scale = np.ones(3)
    for axis, a, b, ref in re.findall(r'([xyz])_scale (\d+) (\d+) ([\d.]+)', data):
        k = 'xyz'.index(axis)
        scale[k] = abs(base[int(a), k] - base[int(b), k]) / float(ref)
    lines = data.split('verts 0')[-1].splitlines()
    points, joints = [], []
    for line in lines:
        if not line or not line[0].isdigit():
            continue
        if len(line.split()) == 1:
            points.append(base[int(line)])
            joints.append(skin[int(line)])
        else:
            row = np.array(line.split(), dtype=float)
            vs, coeff = row[:3].astype(int), row[3:6]
            points.append(coeff @ base[vs] + scale * row[6:9])
            joints.append(coeff @ skin[vs])
    verts, faces = obj(prefix.with_suffix('.obj'))
    assert len(points) == len(verts)
    return np.array(points), np.maximum(0, np.array(joints)), sum(faces.values(), [])


parts = [garment(item) for item in CLOTHES]
parts.insert(0, (base, skin, [q for q in groups['body'] if not hidden.issuperset(q)]))
vertices, influence, faces, material = [], [], [], []
for slot, (points, joints, quads) in enumerate(parts):
    used, index = np.unique(np.array(quads).ravel(), return_inverse=True)
    faces.extend(len(vertices) + index.reshape((-1, 4)))
    vertices.extend(points[used])
    influence.extend(joints[used])
    material.extend([slot] * len(quads))

vertices = np.array(vertices)
floor = np.min(vertices[:, 1])
unit = 1.805 / (np.max(vertices[:, 1]) - floor)
foot = np.mean(base[np.array(groups['joint-r-ankle']).ravel()], axis=0)


def world(coords):
    x, y, z = np.moveaxis(coords, -1, 0)
    return np.array([z - foot[2], y - floor, -x]).T * unit


def joint(body):
    ids = np.unique(np.array(groups[body['cube_name']]))
    return world(np.mean(base[ids], axis=0)).round(6).tolist()


def blend_shoulders(rest, joints):
    suit = np.unique(np.asarray(faces)[np.asarray(material) == 1])
    patch = suit[(rest[suit, 1] > 1.105) & (np.abs(rest[suit, 2]) < .39)]
    points = rest[patch]
    height = ((points[:, 1] - 1.137) / .143).clip(0, 1)
    sleeve = ((.34 - np.abs(points[:, 2])) / .12).clip(0, 1)
    falloff = (height * sleeve)[:, None]
    blend = falloff**2 * (3 - 2 * falloff)
    distance2 = np.sum((points[:, None, :] - points[None, :, :])**2, axis=-1)
    kernel = np.exp(-distance2 / (2 * .048**2))
    kernel /= kernel.sum(axis=1, keepdims=True)
    joints[patch] = joints[patch] * (1 - blend) + (kernel @ joints[patch]) * blend


bones = {name: [joint(b['head']), joint(b['tail'])] for name, b in rig.items()}
influence = np.array(influence)
blend_shoulders(world(vertices), influence)
assert np.min(np.sum(influence, axis=1)) > .01
idx = np.argsort(-influence, axis=1)[:, :4]
w = np.take_along_axis(influence, idx, axis=1)
weights = np.round(w * 255 / w.sum(axis=1, keepdims=True)).astype(int)
weights[:, 0] += 255 - weights.sum(axis=1)
header = json.dumps(bones, separators=(',', ':')).encode()
header += b' ' * (-len(header) % 4)
with (ROOT / 'assets' / 'athlete.bin').open('wb') as out:
    out.write(struct.pack('<III', len(header), len(vertices), len(faces)))
    out.write(header)
    out.write(world(vertices).astype('<f4').tobytes())
    out.write(idx.astype('uint8').tobytes())
    out.write(weights.astype('uint8').tobytes())
    out.write(np.array(faces, dtype='<u2').tobytes())
    out.write(np.array(material, dtype='uint8').tobytes())
print(len(vertices), 'vertices,', len(faces), 'quads,', len(bones), 'bones')
