import re,json,sys
sys.path.insert(0,'kattenvoer/tools')
from prijswaakhond import *
for u in ['https://www.animalcenter.nl/royal-canin-kattenvoer-sterilised-37-10-kg-1','https://www.avodierenruiter.nl/royal-canin-kattenvoer-sterilised-37-10-kg','https://www.dier-enzo.com/kat/droogvoer/royal-canin-kattenvoer-sterilised-37-10-kg','https://www.zooveel.nl/royal-canin-kattenvoer-sterilised-37-10-kg','https://www.bitiba.nl/shop/katten/kattenvoer_droog/royal_canin/royal_canin/398263']:
    print('#####',u)
    try: h=haal(u)
    except Exception as e: print(e); continue
    for m in list(re.finditer(r'(?i)op voorraad|label-(no-)?stock|out-of-stock',h))[:8]: print('  C',re.sub(r'\s+',' ',h[max(0,m.start()-160):m.end()+120]))
    if 'bitiba' in u:
        for b in re.findall(r'<script[^>]*ld\+json[^>]*>(.*?)</script>',h,re.S|re.I):
            for n,o in aanbod(json.loads(b,strict=False)): print('  P',n,json.dumps(o)[:500])
