"""Checks Bambu Studio 3MF exports (bambu-3mf-export skill, section 7).

Usage: python3 tools/check_bambu_3mf.py <folder>
Each <name>.3mf needs a sibling <name>.json: {"printer": "p1s", "lh": 0.1}.
Checks entries, Bambu metadata, filament/flush/tower array lengths, part ids,
face counts, watertight parts, plate bounds, prime tower and no-print-corner
clearance against the real triangles, and colour changes on the layer grid.
"""
import zipfile, json, sys, math, glob, os, re
import xml.etree.ElementTree as ET
import numpy as np
NS = {'m': 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02'}
PROF = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'bambu') + '/'
def tri_in_rect(P, r):
    # does triangle (3x2) overlap rect r=(x0,y0,x1,y1)? (SAT, approx via bbox+centre tests sufficient for reporting)
    x0,y0 = P.min(0); x1,y1 = P.max(0)
    if x1 <= r[0] or x0 >= r[2] or y1 <= r[1] or y0 >= r[3]: return False
    # sample rect grid points inside triangle, or triangle verts inside rect
    if any(r[0] < p[0] < r[2] and r[1] < p[1] < r[3] for p in P): return True
    a,b,c = P
    d = (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
    if abs(d) < 1e-12: return False
    for u in np.linspace(r[0], r[2], 12):
        for v in np.linspace(r[1], r[3], 12):
            l1 = ((b[0]-u)*(c[1]-v)-(b[1]-v)*(c[0]-u))/d; l2 = ((c[0]-u)*(a[1]-v)-(c[1]-v)*(a[0]-u))/d
            if l1 > 1e-9 and l2 > 1e-9 and 1-l1-l2 > 1e-9: return True
    return False
ok = True
def fail(msg):
    global ok; ok = False; print('   FAIL', msg)
for f in sorted(glob.glob(sys.argv[1] + '/*.3mf')):
    meta = json.load(open(f[:-4] + '.json'))
    prof = json.load(open(PROF + meta['printer'] + '.json'))
    z = zipfile.ZipFile(f)
    names = set(z.namelist())
    need = {'[Content_Types].xml','_rels/.rels','3D/3dmodel.model','Metadata/model_settings.config','Metadata/project_settings.config','Metadata/custom_gcode_per_layer.xml'}
    print('==', os.path.basename(f))
    if names != need: fail(f'entries {names ^ need}')
    root = ET.fromstring(z.read('3D/3dmodel.model'))
    app = [m.text for m in root.findall('m:metadata', NS) if m.get('name') == 'Application']
    if not app or not app[0].startswith('BambuStudio-'): fail('Application')
    if root.get('unit') != 'millimeter': fail('unit')
    objs = {int(o.get('id')): o for o in root.find('m:resources', NS).findall('m:object', NS)}
    meshes = {}
    for i, o in objs.items():
        m = o.find('m:mesh', NS)
        if m is not None:
            V = np.array([[float(v.get(k)) for k in 'xyz'] for v in m.find('m:vertices', NS)])
            T = np.array([[int(t.get(k)) for k in ('v1','v2','v3')] for t in m.find('m:triangles', NS)])
            if not np.isfinite(V).all(): fail(f'nan in {i}')
            if T.max() >= len(V) or T.min() < 0: fail(f'bad index {i}')
            # manifold check: each directed edge once, reverse exists
            e = np.concatenate([T[:,[0,1]], T[:,[1,2]], T[:,[2,0]]])
            keys = e[:,0].astype(np.int64)*10_000_000 + e[:,1]
            rkeys = e[:,1].astype(np.int64)*10_000_000 + e[:,0]
            u, cnt = np.unique(keys, return_counts=True)
            bad = (cnt != 1).sum() + (~np.isin(rkeys, u)).sum()
            # signed volume
            a,b,c = V[T[:,0]],V[T[:,1]],V[T[:,2]]
            vol = np.einsum('ij,ij->i', a, np.cross(b,c)).sum()/6
            meshes[i] = (V, T, bad, vol)
    items = root.find('m:build', NS).findall('m:item', NS)
    cfg = ET.fromstring(z.read('Metadata/model_settings.config'))
    ps = json.loads(z.read('Metadata/project_settings.config'))
    n = len(ps['filament_colour'])
    one = prof['config']
    for k in prof['perFilament']:
        if len(ps[k]) != len(one[k]) * n: fail(f'perFilament {k} {len(ps[k])} != {len(one[k])}*{n}')
    nozz = len(ps['nozzle_diameter'])
    if len(ps['flush_volumes_matrix']) != nozz*n*n: fail('flush matrix')
    if len(ps['flush_volumes_vector']) != 2*n: fail('flush vector')
    if ps['filament_self_index'] != [str(i+1) for i in range(n)]: fail('self index')
    if len(ps['different_settings_to_system']) != n+2 or len(ps['inherits_group']) != n+2: fail('n+2 arrays')
    if ps['printer_model'] != one['printer_model'] or ps['printable_area'] != one['printable_area']: fail('printer')
    if abs(float(ps['layer_height']) - meta['lh']) > 1e-9: fail('layer height')
    plates = cfg.findall('plate')
    if len(ps['wipe_tower_x']) != len(plates) or len(ps['wipe_tower_y']) != len(plates): fail('tower arrays')
    bed = [float(v) for v in one['printable_area'][2].split('x')]
    excl = [[float(v) for v in p.split('x')] for p in one.get('bed_exclude_area', [])]
    excl = (min(p[0] for p in excl), min(p[1] for p in excl), max(p[0] for p in excl), max(p[1] for p in excl)) if len(excl) >= 3 else None
    cols = math.ceil(math.sqrt(len(plates)))
    cg = ET.fromstring(z.read('Metadata/custom_gcode_per_layer.xml'))
    cg_plates = {int(p.find('plate_info').get('id')): p for p in cg.findall('plate')}
    tw = float(ps['prime_tower_width']); brim = max(0, float(ps.get('prime_tower_brim_width', 0)))
    print(f'   filaments {n}: {ps["filament_colour"]}; layer {ps["layer_height"]}; infill {ps["sparse_infill_density"]}; diff "{ps["different_settings_to_system"][0]}"')
    for pi, pl in enumerate(plates):
        md = {m.get('key'): m.get('value') for m in pl.findall('metadata')}
        oid = int({m.get('key'): m.get('value') for m in pl.find('model_instance').findall('metadata')}['object_id'])
        it = [i for i in items if int(i.get('objectid')) == oid]
        if len(it) != 1: fail('plate object not a build item'); continue
        t = [float(v) for v in it[0].get('transform').split()]
        ocfg = [o for o in cfg.findall('object') if int(o.get('id')) == oid][0]
        comps = [int(c.get('objectid')) for c in objs[oid].find('m:components', NS)]
        parts = ocfg.findall('part')
        if sorted(int(p.get('id')) for p in parts) != sorted(comps): fail('parts != components')
        for p in parts:
            pid = int(p.get('id'))
            ex = int([m for m in p.findall('metadata') if m.get('key') == 'extruder'][0].get('value'))
            if ex > n: fail('extruder > n')
            if int(p.find('mesh_stat').get('face_count')) != len(meshes[pid][1]): fail('face_count')
        ox, oy = (pi % cols) * bed[0] * 1.2, -(pi // cols) * bed[1] * 1.2
        allV = np.concatenate([meshes[c][0] for c in comps]) + [t[9], t[10], t[11]] - [ox, oy, 0]
        lo, hi = allV.min(0), allV.max(0)
        if abs(lo[2]) > 1e-6: fail(f'min z {lo[2]}')
        if lo[0] < 0 or lo[1] < 0 or hi[0] > bed[0] or hi[1] > bed[1]: fail(f'outside bed {lo} {hi}')
        nm = sum(meshes[c][2] for c in comps); negvol = [c for c in comps if meshes[c][3] <= 0]
        if nm: fail(f'{nm} non-manifold edges'); 
        if negvol: fail(f'negative volume parts {negvol}')
        # exclusion + tower overlap with actual triangles
        tx, ty = float(ps['wipe_tower_x'][pi]), float(ps['wipe_tower_y'][pi])
        tower = (tx - brim, ty - brim, tx + tw + brim, ty + tw + brim)
        hit_t = hit_e = 0
        for c in comps:
            V, T = meshes[c][0][:, :2] + [t[9]-ox, t[10]-oy], meshes[c][1]
            P = V[T]
            mn, mx = P.min(1), P.max(1)
            for rect, name in ((tower, 't'), (excl, 'e')):
                if rect is None: continue
                cand = np.where((mx[:,0] > rect[0]) & (mn[:,0] < rect[2]) & (mx[:,1] > rect[1]) & (mn[:,1] < rect[3]))[0]
                h = sum(tri_in_rect(P[k], rect) for k in cand)
                if name == 't': hit_t += h
                else: hit_e += h
        if tower[0] < 0 or tower[1] < 0 or tower[2] > bed[0] or tower[3] > bed[1]: fail('tower outside bed')
        if excl and tower[0] < excl[2] and tower[2] > excl[0] and tower[1] < excl[3] and tower[3] > excl[1]: fail('tower in exclusion')
        if hit_t: fail(f'tower overlaps model ({hit_t} tris)')
        if hit_e: fail(f'model in no-print area ({hit_e} tris)')
        # colour changes on the layer grid, extruder within range, above art base
        layers = cg_plates[pi + 1].findall('layer')
        for L in layers:
            zz = float(L.get('top_z')); k = (zz - 0.2) / meta['lh']
            if abs(k - round(k)) > 1e-6: fail(f'swap z {zz} not on layer grid')
            if int(L.get('extruder')) > n or L.get('type') != '2': fail('swap extruder/type')
        if cg_plates[pi+1].find('mode').get('value') != 'MultiAsSingle': fail('mode')
        print(f'   plate {pi+1} "{md["plater_name"]}": {len(parts)} parts, XY {lo[0]:.1f}..{hi[0]:.1f} x {lo[1]:.1f}..{hi[1]:.1f}, Z {lo[2]:.2f}..{hi[2]:.2f}; tower ({tx:.0f},{ty:.0f}) w{tw:g} clear; swaps ' + ', '.join(f'{L.get("top_z")}->F{L.get("extruder")}' for L in layers))
print('ALL CHECKS PASSED' if ok else 'SOME CHECKS FAILED')
