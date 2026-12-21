import json,re,urllib.request,gzip
UA='KattenvoerPrijswaakhond/1.0 (+https://github.com/Jlmree/Sandbox)'
def get(u):
    r=urllib.request.Request(u,headers={'User-Agent':UA,'Accept':'text/html,*/*;q=0.8','Accept-Language':'nl-NL,nl','Accept-Encoding':'gzip'})
    with urllib.request.urlopen(r,timeout=30) as f:
        b=f.read(); return (gzip.decompress(b) if f.headers.get('Content-Encoding')=='gzip' else b).decode('utf-8','replace')
def walk(o,n=''):
    if isinstance(o,list):
        for x in o: walk(x,n)
    elif isinstance(o,dict):
        n=o.get('name') if isinstance(o.get('name'),str) else n
        if 'price' in o: print('  P',n,'|',{k:o.get(k) for k in('price','sku','gtin13','availability','priceValidUntil','@type','priceType','url') if o.get(k)})
        for k,v in o.items(): walk(v,n)
def ctx(h,p,a,z,mx=6):
    for i,m in enumerate(re.finditer(p,h)):
        if i>=mx: break
        print('  C',re.sub(r'\s+',' ',h[max(0,m.start()-a):m.end()+z]))
L={'welkoop':'https://www.welkoop.nl/royal-canin-sterilised-37-kattenvoer-10kg_1167317','zooplus12':'https://www.zooplus.nl/shop/katten/kattenvoer_droog/royal_canin','zooplus10':'https://www.zooplus.nl/shop/katten/kattenvoer_droog/royal_canin/royal_canin/50376','bcc12':'https://www.bcc.nl/product/10-2-kg-gratis-12-kg-royal-canin-droogvoer-katten-sterilised-37-10-kg-2-kg','vergelijk10':'https://www.vergelijk.nl/katten_voer/royal_canin/10_2kg_sterilised_37_kattenvoer_droog_25640872/'}
X={'welkoop':(r'81[.,]95|69[.,]66(?!\d)|15 ?%',250,350),'zooplus12':(r'97[,.]19|3182550773928',500,500),'zooplus10':(r'80[.,]99',300,300),'bcc12':(r'88[.,]99|91[.,]86',500,300),'vergelijk10':(r'81[.,]19|83[.,]99',500,300)}
for k,(p,a,z) in X.items():
    print('\n#####',k)
    try: h=get(L[k])
    except Exception as e: print(e); continue
    for m in re.findall(r'<script[^>]*ld\+json[^>]*>(.*?)</script>',h,re.S|re.I):
        try: walk(json.loads(m,strict=False))
        except Exception as e: print('  LDfout',e,m[:80])
    ctx(h,p,a,z)
