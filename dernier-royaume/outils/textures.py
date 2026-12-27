"""Fabrique les matières du jeu (à relancer seulement pour changer une texture).
Usage : python3 -I outils/textures.py <dossier asset/ du paquet npm aframe-enviropacks 0.10.0> [matières…]
Les photos sont des relevés photogrammétriques CC0 (Poly Haven / ambientCG). Pavés, moellons et chaume n'existaient pas
dans une source libre accessible : leur dessin est calculé ici, et leur grain vient des photos.
Sortie, 512 px par matière : X.webp (couleur neutre, à teinter) et X_r.webp (gris, 2x2 : normale x, normale y / hauteur, rugosité)."""
import os, sys
import numpy as np
from PIL import Image, ImageDraw
SRC = sys.argv[1]; ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ICI, 'ressources', 'matieres'); os.makedirs(OUT, exist_ok=True)
n = 1024; rng = np.random.default_rng(11)
lire = lambda f, t=n: np.asarray(Image.open(os.path.join(SRC, f)).convert('RGB').resize((t, t), Image.LANCZOS), np.float32) / 255
gris = lambda f, t=n: lire(f, t).mean(2)
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-9, None) ** (1 / 2.4) - .055)
liss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
fy, fx = np.meshgrid(np.fft.fftfreq(n), np.fft.fftfreq(n), indexing='ij')
def flou(a, s): # flou gaussien qui boucle sur les bords ; s = rayon, ou (y, x)
    sy, sx = s if isinstance(s, tuple) else (s, s); g = np.exp(-2 * np.pi ** 2 * ((fy * sy) ** 2 + (fx * sx) ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * (g if a.ndim == 2 else g[..., None]), axes=(0, 1))).astype(np.float32)
def bruit(s): b = flou(rng.standard_normal((n, n)).astype(np.float32), s); return (b - b.mean()) / b.std()
def normale(h, prof, taille): # h de 0 à 1, prof et taille en mètres
    k = prof * n / taille / 2; return -(np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
def hauteur(nx, ny): # hauteur retrouvée à partir d'une carte de normales (intégration de Poisson)
    sx, sy = 2j * np.pi * fx, 2j * np.pi * fy; d = np.abs(sx) ** 2 + np.abs(sy) ** 2; d[0, 0] = 1; H = -(np.conj(sx) * np.fft.fft2(nx) - np.conj(sy) * np.fft.fft2(ny)) / d; H[0, 0] = 0; return np.real(np.fft.ifft2(H)).astype(np.float32)
def etaler(h): a, b = np.percentile(h, [1, 99]); return np.clip((h - a) / (b - a), 0, 1)
def neutre(c, plat=.6, s=90, garde=.45): # retire la teinte moyenne et les grandes taches qui trahiraient la répétition
    c = lin(c); m = c.mean((0, 1)); c = c / (m * (1 - garde) + m.mean() * garde) ; b = flou(c.mean(2), s); return c / (1 + (b / b.mean() - 1) * plat)[..., None]
def ecrire(nom, c, nx, ny, h, r):
    red = lambda a: np.asarray(Image.fromarray(a.astype(np.float32)).resize((512, 512), Image.BOX))
    c = c / c.mean() * .42; Image.fromarray((np.clip(srgb(np.stack([red(c[..., i]) for i in range(3)], 2)), 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{nom}.webp', quality=78, method=6)
    q = np.block([[red(nx) * .5 + .5, red(ny) * .5 + .5], [red(h), red(r)]]); Image.fromarray((np.clip(q, 0, 1) * 255 + .5).astype(np.uint8), 'L').save(f'{OUT}/{nom}_r.webp', quality=72, method=6)
    print(f'{nom:9} {os.path.getsize(f"{OUT}/{nom}.webp") >> 10:4} + {os.path.getsize(f"{OUT}/{nom}_r.webp") >> 10:4} Ko   normale {np.abs(nx).mean():.3f}  hauteur {h.mean():.2f}  rugosité {r.mean():.2f}')
doux = lambda c, s: c * s + c.mean(2, keepdims=True) * (1 - s) # calme les couleurs
def scan(nom, d, p, force=1, disp=None, plat=.6, garde=.45, ext='2k.jpg', rug=(1, 0), sat=1):
    N = lire(f'{d}/{p}_nor_{ext}') * 2 - 1; nx, ny = N[..., 0] - N[..., 0].mean(), N[..., 1] - N[..., 1].mean(); h = hauteur(nx, ny)
    if disp: # sens de l'axe vert : comparé à la vraie carte de hauteur
        D = gris(f'{d}/{p}_disp_{ext}'); c1, c2 = (np.corrcoef((q - flou(q, 40)).ravel(), (D - flou(D, 40)).ravel())[0, 1] for q in (hauteur(nx, ny), hauteur(nx, -ny))); print('  axe vert', round(float(c1), 2), round(float(c2), 2))
        if c2 > c1: ny = -ny
        h = D
    h = etaler(h - flou(h, 120)); ecrire(nom, doux(neutre(lire(f'{d}/{p}_diff_{ext}'), plat, garde=garde), sat), np.clip(nx * force, -1, 1), np.clip(ny * force, -1, 1), h, np.clip(gris(f'{d}/{p}_rough_{ext}') * rug[0] + rug[1], .05, 1))
# Vieux bois : une seule planche du relevé, repliée en miroir pour boucler ; le fil suit l'axe x
P = 'brown_planks_04_2k_jpg/brown_planks_04_'; T = 2048
def planche(f): q = lire(f, T)[1142:1318, 70:]; m, k = q.shape[1] - 240, np.linspace(0, 1, 240)[None, :, None]; q = np.concatenate([q[:, :240] * k + q[:, m:] * (1 - k), q[:, 240:m]], 1); q = np.concatenate([q, q[::-1]]); return np.stack([np.asarray(Image.fromarray(q[..., i]).resize((n, n), Image.LANCZOS)) for i in range(3)], 2)
def bois():
    c, N, r = planche(P + 'diff_2k.jpg'), planche(P + 'nor_2k.jpg') * 2 - 1, planche(P + 'rough_2k.jpg').mean(2); ny = N[..., 1] - N[..., 1].mean(); ny[n // 2:] *= -1; nx = N[..., 0] - N[..., 0].mean(); l = lin(c).mean(2); fil = l - flou(l, (9, 40)); fil /= fil.std(); fente = liss(1.5, 3, flou(rng.standard_normal((n, n)).astype(np.float32), (1.6, 90)) / flou(rng.standard_normal((n, n)).astype(np.float32), (1.6, 90)).std())
    h = etaler(flou(fil, .8)) * (1 - fente); gx, gy = normale(flou(h, .7), .004, 1.0); ecrire('bois', doux(neutre(c, .85, 60, .2), .6) * (1 + .1 * np.clip(fil, -3, 3) - .62 * fente)[..., None], np.clip(nx + gx, -1, 1), np.clip(ny + gy * 2, -1, 1), h, np.clip(r * .5 + .45, 0, 1))
# Grain de pierre, décalé d'une pierre à l'autre pour que deux voisines ne se ressemblent pas
R = neutre(lire('rock_05_2k_jpg/rock_05_diff_2k.jpg'), .7, 60, .3); G = etaler(gris('rock_05_2k_jpg/rock_05_disp_2k.jpg')); G = G - flou(G, 30); E = neutre(lire('forrest_ground_03_2k_jpg/forrest_ground_03_diff_2k.jpg'), .7, 60, .3); Y, X = np.mgrid[0:n, 0:n]
grain = lambda t, i: t[(Y + (i * 211) % n) % n, (X + (i * 389) % n) % n]
def pierres(nom, ident, bord, prof, taille, pal, joint, bomb): # bord : distance au joint, en mètres
    k = ident.max() + 1; al = lambda a, b: (rng.random(k) * (b - a) + a).astype(np.float32)[ident]; ox, oy = al(-1, 1), al(-1, 1); u, v = bruit(26), bruit(5); corps = liss(.004, bomb, bord + v * .0016); cx = np.cos(X / n * 12.6 + ident) * .5; h = corps * (al(.72, 1) + .06 * u * .5) + corps * grain(G, ident) * .34 + corps * .05 * (ox * np.sin(Y / n * 6.28 * 4) + oy * np.cos(X / n * 6.28 * 4)); h = etaler(h * .9 + (1 - corps) * (.05 + .03 * v))
    pal = np.array(pal, np.float32); w = al(0, 1)[..., None]; c = (pal[0] * (1 - w) + pal[1] * w) * al(.74, 1.2)[..., None] * (.35 + .65 * grain(R, ident)) * (.72 + .28 * liss(0, .03, bord))[..., None]; J = np.array(joint, np.float32) * E * (.85 + .1 * u)[..., None]; m = liss(.002, .012, bord + v * .002)[..., None]; c = J * (1 - m) + c * m
    nx, ny = normale(flou(h, 1.1), prof, taille); L = 1 / np.sqrt(nx ** 2 + ny ** 2 + 1); ecrire(nom, c, nx * L, ny * L, h, np.clip(.94 - .16 * corps * al(.4, 1) + .05 * v, .4, 1))
def paves(): # cellules de Voronoï qui bouclent
    T, K = 2.6, 11; j = (np.stack(np.meshgrid(np.arange(K), np.arange(K)), 2) + .5 + (rng.random((K, K, 2)) - .5) * .62) / K; j[::2, :, 0] += .5 / K; pt = np.concatenate([j.reshape(-1, 2) + [a, b] for a in (-1, 0, 1) for b in (-1, 0, 1)]); idt = np.tile(np.arange(K * K), 9); g = (pt > -.2).all(1) & (pt < 1.2).all(1); pt, idt = pt[g].astype(np.float32), idt[g]; px, py = (X + bruit(22) * 7) / n, (Y + bruit(22) * 7) / n
    d = np.stack([(px - a) ** 2 + (py - b) ** 2 for a, b in pt]); o = np.argpartition(d, 1, 0)[:2]; d2 = np.take_along_axis(d, o, 0); s = d2[0] > d2[1]; o0, o1 = np.where(s, o[1], o[0]), np.where(s, o[0], o[1]); A, B = pt[o0], pt[o1]; bord = ((B[..., 0] - A[..., 0]) * ((A[..., 0] + B[..., 0]) / 2 - px) + (B[..., 1] - A[..., 1]) * ((A[..., 1] + B[..., 1]) / 2 - py)) / np.hypot(B[..., 0] - A[..., 0], B[..., 1] - A[..., 1]) * T
    pierres('paves', idt[o0], bord, .06, T, [(1, .97, .92), (.82, .86, .92)], (.42, .36, .28), .055)
def moellons(): # assises irrégulières
    T = 2.; H = rng.random(10) * .11 + .13; H *= T / H.sum(); yb = np.concatenate([[0], np.cumsum(H)]); py = ((Y / n * T + bruit(46) * .016 + bruit(12) * .003) % T); px = ((X / n * T + bruit(46) * .018 + bruit(12) * .003) % T); rang = np.clip(np.searchsorted(yb, py, 'right') - 1, 0, 9); ident = np.zeros((n, n), int); bord = np.ones((n, n), np.float32); base = 0
    for i in range(10):
        w = rng.random(rng.integers(5, 8)) * .3 + .2; w *= T / w.sum(); xb = np.concatenate([[0], np.cumsum(w)]); m = rang == i; q = (px[m] + rng.random() * T) % T; k = np.clip(np.searchsorted(xb, q, 'right') - 1, 0, len(w) - 1); a, b = np.minimum(q - xb[k], xb[k + 1] - q), np.minimum(py[m] - yb[i], yb[i + 1] - py[m]); r = .035; ident[m] = base + k; bord[m] = np.where((a < r) & (b < r), r - np.hypot(r - a, r - b), np.minimum(a, b)); base += len(w)
    pierres('moellons', ident, bord - .004, .06, T, [(1, .96, .88), (.85, .86, .88)], (1.15, 1.02, .82), .03)
def chaume(): # milliers de brins couchés dans le sens de la pente
    c, h = Image.new('L', (n, n), 40), Image.new('L', (n, n), 0); dc, dh = ImageDraw.Draw(c), ImageDraw.Draw(h); N = 9000
    for i in range(N):
        x, y, L, a = rng.random() * n, rng.random() * n, 130 + rng.random() * 330, rng.normal() * .075; k = i / N; t = int(70 + 150 * k * (.45 + .55 * rng.random()) + rng.random() * 34); z = int(255 * (.25 + .75 * k) * (.75 + .25 * rng.random())); w = int(rng.integers(2, 6)); ex, ey = x + np.sin(a) * L, y + np.cos(a) * L
        for ox in (-n, 0, n):
            for oy in (-n, 0, n):
                if max(x, ex) + ox < -9 or min(x, ex) + ox > n + 9 or ey + oy < 0 or y + oy > n: continue
                dc.line((x + ox, y + oy, ex + ox, ey + oy), t, w); dh.line((x + ox, y + oy, ex + ox, ey + oy), z, w)
    c, h = np.asarray(c, np.float32) / 255, np.asarray(h, np.float32) / 255; h = flou(h, .9); nx, ny = normale(h, .02, 1.); L = 1 / np.sqrt(nx ** 2 + ny ** 2 + 1); g = bruit(40); c = np.clip(c + (c - flou(c, 6)) * .9, .02, 1); t = np.stack([c ** 1.5, c ** 1.65, c ** 2.], 2) * (1 + .1 * g)[..., None]; ecrire('chaume', t / t.mean((0, 1)), nx * L, ny * L, etaler(h), np.full((n, n), .93, np.float32))
TOUT = {
    'pierre': lambda: scan('pierre', 'rock_05_2k_jpg', 'rock_05', 1.1, True, sat=.8), 'mousse': lambda: scan('mousse', 'mossy_rock_2k_jpg', 'mossy_rock', 1.1, True, garde=.7, sat=.55),
    'ecorce': lambda: scan('ecorce', 'bark_brown_02_2k_jpg', 'bark_brown_02', 1.2, True, plat=.9, garde=.4, sat=.45), 'terre': lambda: scan('terre', 'forrest_ground_03_2k_jpg', 'forrest_ground_03', 1.3),
    'herbe': lambda: scan('herbe', 'aerial_grass_rock_2k_jpg', 'aerial_grass_rock', 1.2, garde=.4, sat=.5), 'crepi': lambda: scan('crepi', 'sandstone_cracks_2k_jpg', 'sandstone_cracks', .9, garde=.25), 'bois': bois, 'paves': paves, 'moellons': moellons, 'chaume': chaume }
if __name__ == '__main__': # une matière par processus
    from multiprocessing import Pool
    def faire(k): globals()['rng'] = np.random.default_rng(11); TOUT[k]()
    with Pool(min(4, os.cpu_count() or 1)) as p: p.map(faire, sys.argv[2:] or TOUT, 1)
