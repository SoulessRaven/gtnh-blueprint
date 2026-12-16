#!/usr/bin/env python3
"""Which sides of each GregTech machine a power cable joins, read from the mod jars.

    python3 -I scripts/extract-energy-sides.py <mods folder> [machines.json] [out.json]

Needs `unzip` and `javap` (a JDK). Reads the class of every GregTech machine in
the dump's machines.json (default ../data/machines-2.9.2/machines.json), finds
the class in the jars and walks up its superclasses with javap, and writes
{class: rule} (default ../data/machines-2.9.2/energy-sides.json).

The rule comes from MTECable.canConnect: a cable joins a GregTech machine on a
side when the machine takes power in there (BaseMetaTileEntity.isEnergyInputSide:
isElectric && isEnetInput && isInputFacing) or sends it out there
(isEnergyOutputSide: isElectric && isEnetOutput && isOutputFacing). Rules, all
relative to the machine's front:
  all       every side (transformers, buffers, hulls, distributors)
  front     the front only (generators, energy and dynamo hatches)
  back      the back only
  notfront  every side but the front
  notmain   every side but the screen side, mMainFacing (basic machines)
  flat      the sides that are neither front, back, top nor bottom (RTG, naquadah reactor)
  none      no side (buses, fluid hatches, controllers, steam machines)
Methods javap shows as something other than a constant or a test against the
front/back facing are listed in MANUAL, each read by hand from the bytecode.
"""
import glob, json, os, re, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
MODS = sys.argv[1]
MACHINES = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, '../../data/machines-2.9.2/machines.json')
OUT = sys.argv[3] if len(sys.argv) > 3 else os.path.join(HERE, '../../data/machines-2.9.2/energy-sides.json')
FD = 'net.minecraftforge.common.util.ForgeDirection'

# Classes whose isInputFacing/isOutputFacing javap shows in a form the pattern
# below does not read; each worked out from its bytecode (GT 5.09.54.277).
MANUAL = {
    # isInputFacing = side != mMainFacing; no output.
    'gregtech.api.metatileentity.implementations.MTEBasicMachine': 'notmain',
    # Input wherever it does not output (isInputFacing = !isOutputFacing).
    'gregtech.api.metatileentity.implementations.MTEBuffer': 'all',
    'gregtech.api.metatileentity.implementations.MTEBasicHull': 'all',
    'gtPlusPlus.xmod.gregtech.common.tileentities.automation.MTEElectricAutoWorkbench': 'all',
    # Input on the front or all but the front (by mode); output on the rest.
    'gregtech.api.metatileentity.implementations.MTETransformer': 'all',
    # Input on the front and on sides set to 0 items, output on the others.
    'gregtech.common.tileentities.automation.MTEItemDistributor': 'all',
    # Output: offsetY == 0, not front, not back.
    'gtPlusPlus.xmod.gregtech.common.tileentities.generators.MTERTGenerator': 'flat',
    'gregtech.common.tileentities.generators.MTENaquadahReactor': 'flat',
    # Input on the back, output on all but the front and back.
    'tectech.thing.metaTileEntity.single.MTEBuckConverter': 'notfront',
    # Input on the front or all but the front (by mode), output wherever it does not input.
    'com.science.gtnl.common.machine.hatch.EnergyTransferNode': 'all',
}
# Whole machines read by hand where the walk above cannot decide.
MANUAL_CLASS = {
    'tectech.thing.metaTileEntity.single.MTEDebugPowerGenerator': 'notfront',
}

idx = {}
for j in glob.glob(os.path.join(MODS, '*.jar')):
    r = subprocess.run(['unzip', '-Z1', j], capture_output=True, text=True)
    for line in r.stdout.split('\n'):
        if line.endswith('.class') and not line.startswith('META-INF'):
            idx.setdefault(line, j)

tmp = tempfile.mkdtemp(prefix='energy-sides-')
cache = {}
def load(full):
    if full in cache: return cache[full]
    path = full.replace('.', '/') + '.class'
    j = idx.get(path)
    if not j:
        cache[full] = None
        return None
    subprocess.run(['unzip', '-o', '-q', j, path, '-d', tmp])
    out = subprocess.run(['javap', '-p', '-c', os.path.join(tmp, path)], capture_output=True, text=True).stdout
    head = next((l for l in out.split('\n') if re.match(r'(public |abstract |final )*class ', l)), '')
    while '<' in head: head = re.sub(r'<[^<>]*>', '', head)  # generics, innermost first
    sup = re.search(r' extends ([\w.$]+)', head)
    meths = {}
    for m in re.finditer(r'\n  (?:public|protected)[^\n(]* (\w+)\(([^)]*)\);\n    Code:\n(.*?)(?=\n\n|\n}\n)', out, re.S):
        meths[(m.group(1), m.group(2))] = m.group(3)
    cache[full] = (sup.group(1) if sup else None, meths)
    return cache[full]

def find(full, name, args):
    """(body, defining class) of the method as the class sees it."""
    cur = full
    for _ in range(30):
        if not cur: return None, None
        c = load(cur)
        if not c: return None, None
        sup, meths = c
        if (name, args) in meths: return meths[(name, args)], cur
        cur = sup
    return None, None

def flat(body): return re.sub(r'\s+', ' ', body or '')
def boolean(body):
    b = flat(body)
    if re.fullmatch(r' ?0: iconst_1 1: ireturn ?', b): return True
    if re.fullmatch(r' ?0: iconst_0 1: ireturn ?', b): return False
    return None
def sides(body):
    b = flat(body)
    if re.fullmatch(r' ?0: iconst_1 1: ireturn ?', b): return 'all'
    if re.fullmatch(r' ?0: iconst_0 1: ireturn ?', b): return 'none'
    if len(re.findall(r'invoke', b)) <= 2:
        for face, name in (('getFrontFacing', 'front'), ('getBackFacing', 'back')):
            if face in b:
                if 'if_acmpne' in b: return name
                if 'if_acmpeq' in b: return 'not' + name
    return None

def union(a, b):
    s = {a, b} - {'none'}
    if not s: return 'none'
    if len(s) == 1: return s.pop()
    if 'all' in s or s in ({'front', 'notfront'}, {'back', 'notback'}): return 'all'
    if s == {'front', 'notback'} or s == {'back', 'notfront'}: return 'not' + ('back' if 'front' in s else 'front')
    raise ValueError(s)

def rule(full):
    if full in MANUAL_CLASS: return MANUAL_CLASS[full]
    electric = boolean(find(full, 'isElectric', '')[0])
    if electric is False: return 'none'
    parts = []
    for enet, facing in (('isEnetInput', 'isInputFacing'), ('isEnetOutput', 'isOutputFacing')):
        e = boolean(find(full, enet, '')[0])
        body, where = find(full, facing, FD)
        if e is False or body is None and e is None:
            parts.append('none'); continue
        side = MANUAL.get(where) if where in MANUAL else sides(body)
        if side is None or electric is None or e is None:
            return None
        parts.append(side)
    if any(p in ('notmain', 'flat') for p in parts):
        other = [p for p in parts if p not in ('notmain', 'flat')]
        if other and other[0] != 'none' and other[0] not in ('notmain', 'flat'): return None
        return next(p for p in parts if p in ('notmain', 'flat'))
    return union(*parts)

machines = json.load(open(MACHINES))
classes = sorted({e['class'] for e in machines if e['key'].startswith('gregtech:') and e.get('class')})
out, unknown = {}, []
for c in classes:
    r = rule(c)
    if r is None: unknown.append(c)
    else: out[c] = r
json.dump(out, open(OUT, 'w'), indent=1, sort_keys=True)
from collections import Counter
print('classes', len(classes), dict(Counter(out.values())))
if unknown: print('not decided (left as every side):', *unknown, sep='\n  ')
