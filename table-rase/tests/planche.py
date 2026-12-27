# Assemble des captures en une planche : python3 tests/planche.py sortie colonnes noms...
import sys, os
from PIL import Image
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '.tmp', ''); o, c, *n = sys.argv[1:]; c = int(c); I = [Image.open(D + x + '.png').convert('RGB') for x in n]; R = [I[i:i + c] for i in range(0, len(I), c)]
s = Image.new('RGB', (max(sum(i.width + 8 for i in r) for r in R), sum(max(i.height for i in r) + 8 for r in R)), 'white'); y = 0
for r in R:
    x = 0
    for i in r: s.paste(i, (x, y)); x += i.width + 8
    y += max(i.height for i in r) + 8
s.save(D + o + '.png')
