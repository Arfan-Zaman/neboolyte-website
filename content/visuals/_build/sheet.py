import sys
from PIL import Image
d,n,k=sys.argv[1],sys.argv[2],int(sys.argv[3])
ims=[Image.open(f'{d}/{n}-slide-{i}.png').convert('RGB').resize((432,540)) for i in range(1,k+1)]
cols=min(4,k);rows=(k+cols-1)//cols
o=Image.new('RGB',(442*cols,550*rows),(40,40,40))
for j,im in enumerate(ims): o.paste(im,((j%cols)*442,(j//cols)*550))
o.save(sys.argv[4])
