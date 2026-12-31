"""Check pilot presence in rendered PNGs. Run before encoding. Requires Pillow."""
from PIL import Image
from pathlib import Path
import sys
root=Path(sys.argv[1])
for folder in sorted(root.glob('0*')):
    files=sorted(folder.glob('f*.png'))
    assert len(files)==192
    coverage=[]
    for j in list(range(0,192,8))+[191]:
        with Image.open(files[j]) as im:
            assert im.size==(1280,720)
            hist={v:k for k,v in im.convert('RGB').getcolors(1280*720)}
            coverage.append([hist.get((23,43,55),0),hist.get((210,250,50),0)])
    assert min(a for a,b in coverage)>650 and min(b for a,b in coverage)>60,(folder,coverage)
    print(folder.name,len(coverage),min(a for a,b in coverage),min(b for a,b in coverage))
