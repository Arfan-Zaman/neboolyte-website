#!/bin/zsh
# Render a deck: ./render_deck.sh <deck.html> <slides> <out_dir> <name>  (slides with ids s1..sN)
# Writes <name>-slide-N.png (1080x1350) and, if N>1, <name>-LinkedIn.pdf built from the PNGs.
set -e
cd "${0:A:h}"
H=$1; N=$2; OUT=$3; NAME=$4; mkdir -p "$OUT"
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
W=${W:-1080}; HT=${HT:-1350}
for i in $(seq 1 $N); do
  "$C" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files --force-device-scale-factor=1 --window-size=$W,$HT --virtual-time-budget=3000 --screenshot="$OUT/$NAME-slide-$i.png" "file://$PWD/$H#s$i" 2>/dev/null
done
if [ $N -gt 1 ]; then
/opt/miniconda3/bin/python -I -c "
import sys
from PIL import Image
o,n,k=sys.argv[1],sys.argv[2],int(sys.argv[3])
ims=[Image.open(f'{o}/{n}-slide-{i}.png').convert('RGB') for i in range(1,k+1)]
ims[0].save(f'{o}/{n}-LinkedIn.pdf',save_all=True,append_images=ims[1:],resolution=72,quality=95)" "$OUT" "$NAME" $N
fi
echo "rendered $NAME ($N)"
