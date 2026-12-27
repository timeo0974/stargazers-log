"""Prépare les ressources libres (à lancer une seule fois, ou pour ajouter un modèle).
Usage : python3 -I outils/preparer.py <dossier files/ de @nice2dev/assets-3d-games> <dossier public/ de game-sound-effects>
Garde seulement les modèles et animations listés, retire matières et images des GLB, convertit les atlas en WebP."""
import json, struct, sys, os, shutil, glob
from PIL import Image
SRC, SONS = sys.argv[1], sys.argv[2]
ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ICI, 'ressources')
MODELES = {
 'kaykit-adventurers': 'ranger rogue rogue-hooded mage knight engineer barbarian',
 'kaykit-dungeon': 'chest trunk-large-a trunk-medium-b table-long table-medium table-long-tablecloth table-round-medium table-small chair stool stool-round bench bed-a-single bed-b-double bed-floor bar-straight-a bar-straight-b bar-straight-c bar-innercorner bartop-a-large bartop-b-medium barrel-large barrel-small barrel-small-stack keg crate-large crate-small crates-stacked box-large box-small shelf-large shelf-small shelf-small-books shelf-small-candles shelves bookcase-double bookcase-single torch-mounted torch-lit candle-lit candle-triple candle-thin-lit key key-gold keyring-hanging plate-food-a plate-food-b plate plate-stack bottle-a-brown bottle-a-green bottle-b-green bottle-c-brown bottle-a-labeled-brown banner-red banner-blue banner-shield-blue banner-thin-blue coin-stack-small coin-stack-medium coin bucket book-brown book-tan sword-shield pillar rubble-half',
 'kaykit-hexagon': 'building-well building-windmill building-castle building-church building-tower-a building-destroyed cart cart-merchant horse-a horse-c horse-e horse-saddle haybale sack crate-long-a crate-long-b crate-long-c fence-wood-straight fence-wood-straight-gate fence-stone-straight trough-long bucket-water bucket-arrows wheelbarrow ladder weaponrack cloud-big cloud-small resource-lumber resource-stone wall-straight-gate wall-straight boat target anchor waterlily-a waterplant-a waterplant-b waterplant-c mountain-a mountain-b mountain-c tent hammer shovel flag',
 'kaykit-forest': 'tree-1-a tree-1-b tree-1-c tree-4-a tree-4-b tree-5-a tree-5-b tree-5-c tree-5-e tree-7-a tree-7-b tree-7-c tree-bare-1-a tree-bare-2-a bush-1-a bush-1-c bush-1-e bush-1-f bush-1-g bush-3-a grass-1-c-singlesided grass-1-d-singlesided grass-2-c-singlesided grass-2-d-singlesided rock-3-a rock-3-c rock-3-f rock-3-j rock-3-n rock-1-a rock-1-e rock-5-d rock-6-a',
 'kaykit-resources': 'food-flour food-apple-red food-apple-green food-cheese food-barrel-fish food-basket-a-berries food-crate-large-apples food-crate-small-berries textiles-a textiles-b textiles-stack-large wood-log-stack wood-planks-stack-medium wood-log-a iron-bars iron-bars-stack-medium stone-bricks-stack-medium containers-crate-medium-wood gems-sack money-pile-small food-pile-medium pallet-wood',
}
ARMES = 'sword spear shield hammer axe'.split()
CLIPS = {'general': 'Idle_A Idle_B Interact PickUp Use_Item', 'movement-basic': 'Walking_A Walking_B Walking_C Running_A Running_B Jump_Idle Jump_Start Jump_Land', 'simulation': 'Sit_Chair_Idle Sit_Floor_Idle Lie_Down Lie_Idle Lie_StandUp Waving Cheering', 'tools': 'Hammering Working_A Working_B Holding_A Holding_B', 'combat-melee': 'Melee_Blocking Melee_2H_Idle'}
ATLAS = {'dungeon': 'kaykit-dungeon/dungeon_texture.png', 'hexagon': 'kaykit-hexagon/hexagons_medieval.png', 'hexagon_automne': 'kaykit-hexagon/hexagons_medieval_Fall.png', 'forest': 'kaykit-forest/forest_texture.png', 'resources': 'kaykit-resources/resource_bits_texture.png'}
PERSO = 'ranger rogue rogue_alt_A rogue_alt_B rogue_alt_C mage mage_alt_A mage_alt_B mage_alt_C knight knight_alt_A knight_alt_B engineer engineer_alt_A engineer_alt_B barbarian barbarian_alt_A barbarian_alt_B'.split()
SFX = 'bird-1 bird-2 bird-3 bird-4 bird-5 crow-1 owl-1 owl-2 crickets-1 crickets-2 wind-1 wind-3 water_flow-1 water_flow-2 campfire-1 campfire-2 crowd-1 hammer-1 hammer-2 hammer-3 horse-1 doorOpen_1 doorOpen_2 doorClose_1 doorClose_3 creak1 creak2 metalLatch unlock-1 unlock-2 doorClose_000 handleCoins handleCoins2 handleSmallLeather cloth1 cloth3 dropLeather bookFlip1 bookOpen bookClose bell-1 bell-2 bell-3 impactWood_light_001 rain-1 thunder-1 impactPlank_medium_000 impactPlank_medium_002 impactWood_heavy_000 impactWood_heavy_002 impactWood_medium_000 impactWood_medium_001 glass_001 glass_004 impactGlass_medium_000 metalPot1 wolf_howl-1 eat-1 splash-1 splash-2 splash-3 splash-4 splash-5'.split() + [f'footstep_{m}_00{i}' for m in ('grass', 'wood', 'concrete', 'snow') for i in range(5)] + [f'footstep0{i}' for i in range(5)]

def lire(f):
    b = open(f, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]
    return json.loads(b[20:20 + n]), b[28 + n:]
def refaire(j, bin_, clips=None):
    for k in ('materials', 'textures', 'images', 'samplers', 'extras'): j.pop(k, None)
    j['asset'] = {'version': '2.0'}
    if clips is not None: j['animations'] = [a for a in j.get('animations', []) if a['name'] in clips]
    vus = {}; acc, bv, data = [], [], bytearray()
    def garde(i):
        if i in vus: return vus[i]
        a = dict(j['accessors'][i]); v = dict(j['bufferViews'][a['bufferView']]); o = v.get('byteOffset', 0)
        while len(data) % 4: data.append(0)
        # Copie la vue entière, décalage de l'accesseur compris : simple et sûr (vues entrelacées).
        clef = ('v', a['bufferView'])
        if clef not in vus:
            vus[clef] = len(bv); d = len(data); data.extend(bin_[o:o + v['byteLength']]); v['byteOffset'] = d; v['buffer'] = 0; bv.append(v)
        a['bufferView'] = vus[clef]; vus[i] = len(acc); acc.append(a); return vus[i]
    for m in j.get('meshes', []):
        for p in m['primitives']:
            p.pop('material', None); p['attributes'] = {k: garde(v) for k, v in p['attributes'].items() if k not in ('TANGENT', 'TEXCOORD_1', 'COLOR_0')}
            if 'indices' in p: p['indices'] = garde(p['indices'])
    for s in j.get('skins', []):
        if 'inverseBindMatrices' in s: s['inverseBindMatrices'] = garde(s['inverseBindMatrices'])
    for a in j.get('animations', []):
        for s in a['samplers']: s['input'] = garde(s['input']); s['output'] = garde(s['output'])
    if not j.get('animations'): j.pop('animations', None)
    while len(data) % 4: data.append(0)
    j['accessors'], j['bufferViews'], j['buffers'] = acc, bv, [{'byteLength': len(data)}]
    t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
    return struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(t) + 8 + len(data)) + struct.pack('<II', len(t), 0x4E4F534A) + t + struct.pack('<II', len(data), 0x004E4942) + bytes(data)
def ecrit(nom, contenu):
    f = os.path.join(OUT, 'modeles', nom + '.glb'); os.makedirs(os.path.dirname(f), exist_ok=True); open(f, 'wb').write(contenu)

shutil.rmtree(os.path.join(OUT, 'modeles'), ignore_errors=True); shutil.rmtree(os.path.join(OUT, 'textures'), ignore_errors=True); os.makedirs(os.path.join(OUT, 'textures')); os.makedirs(os.path.join(OUT, 'sons'), exist_ok=True)
for s, noms in MODELES.items():
    for n in noms.split(): ecrit(s.split('-')[1] + '/' + n, refaire(*lire(f'{SRC}/{s}/{n}.glb')))
dispo = {os.path.basename(f)[:-4] for f in glob.glob(f'{SRC}/kaykit-weapons/*.glb')}
print('armes disponibles :', ' '.join(sorted(d for d in dispo if any(a in d for a in ARMES))))
for n in ('sword-a', 'spear-a', 'shield-a', 'hammer-a'):
    if n in dispo: ecrit('weapons/' + n, refaire(*lire(f'{SRC}/kaykit-weapons/{n}.glb')))
print('atlas armes :', [os.path.basename(f) for f in glob.glob(f'{SRC}/kaykit-weapons/*.png')])
for r, c in CLIPS.items(): ecrit('anims/' + r, refaire(*lire(f'{SRC}/kaykit-animations/rig-medium-{r}.glb'), set(c.split())))
def tex(src, nom, t=None):
    im = Image.open(src).convert('RGB'); im = im.resize((t, t), Image.LANCZOS) if t and im.width > t else im
    im.save(os.path.join(OUT, 'textures', nom + '.webp'), quality=92, method=6)
for n, f in ATLAS.items(): tex(f'{SRC}/{f}', n)
for f in glob.glob(f'{SRC}/kaykit-weapons/*.png')[:1]: tex(f, 'weapons')
for p in PERSO: b, _, a = p.partition('_alt_'); tex(f'{SRC}/kaykit-adventurers/{b}_texture' + (f'_alt_{a}' if a else '') + '.png', p, 512)
tous = {os.path.basename(f): f for f in glob.glob(SONS + '/**/*.mp3', recursive=True)}
for s in SFX:
    if s + '.mp3' in tous: shutil.copy(tous[s + '.mp3'], os.path.join(OUT, 'sons', s + '.mp3'))
    else: print('son absent :', s)
