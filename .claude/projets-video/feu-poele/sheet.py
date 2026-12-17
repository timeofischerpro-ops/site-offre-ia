import sys
from PIL import Image
out=sys.argv[1]; fs=sys.argv[2:]
ims=[Image.open(f'{f}.png').convert('RGB').resize((324,576)) for f in fs]
cols=min(5,len(ims)); rows=(len(ims)+cols-1)//cols
W=Image.new('RGB',(324*cols,576*rows))
for i,im in enumerate(ims): W.paste(im,((i%cols)*324,(i//cols)*576))
W.save(out)
