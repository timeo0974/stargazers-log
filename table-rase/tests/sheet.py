import sys
from PIL import Image
o, cols, *n = sys.argv[1:]; cols = int(cols); D='/home/user/stargazers-log/table-rase/.tmp/'
ims=[Image.open(D+x+'.png').convert('RGB') for x in n]; w,h=ims[0].size
s=Image.new('RGB',(w*cols,h*((len(ims)+cols-1)//cols)))
for i,m in enumerate(ims): s.paste(m,((i%cols)*w,(i//cols)*h))
s.save(D+o+'.png')
