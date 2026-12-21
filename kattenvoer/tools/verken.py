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
def ctx(h,p,a,z,mx=3):
    for i,m in enumerate(re.finditer(p,h)):
        if i>=mx: break
        print('  C',re.sub(r'\s+',' ',h[max(0,m.start()-a):m.end()+z]))
L={l['winkel']+str(l['kg']):l['url'] for l in json.load(open('kattenvoer/prijzen/links.json'))['links']}
X={'faunadiertotaal.nl10':(r'76[,.]95|op voorraad',300,300),'animalcenter.nl10':(r'78[,.]95|(?i:op voorraad)',300,300),'willemsedierenvoeders.nl10':(r'(?i)af te halen|op voorraad',200,200),
'zooplus.nl12':(r'97[,.]19|3182550773928',500,500),'zooplus.nl10':(r'"80\.99"|80[.,]99',300,300),'petsplace.nl12':(r'81[.,]95|"12 ?kg|10 ?kg"',300,400),
'welkoop.nl10':(r'69[.,]66',500,300),'medpets.nl12':(r'85[.,]95|10\+2',300,300),'de-welpenhoeve.nl10':(r'73[.,]00|(?i:in stock|beschikbaar)',200,200),'bitiba.nl10':(r'80[.,]99',300,300),
'brekz.nl10':(r'86[.,]59',200,300),'royalcanin.com/nl10':(r'(?i)"size":"?10|8[,.]42',300,400),'intratuin.nl10':(r'84[.,]99|old-price',200,200),'petfooddiscount.nl12':(r'(?i)op voorraad',200,200),'hornbach.nl10':(r'<body',0,1500)}
for k,(p,a,z) in X.items():
    print('\n#####',k)
    try: h=get(L[k])
    except Exception as e: print(e); continue
    for m in re.findall(r'<script[^>]*ld\+json[^>]*>(.*?)</script>',h,re.S|re.I):
        try: walk(json.loads(m,strict=False))
        except Exception as e: print('  LDfout',e,m[:80])
    ctx(h,p,a,z)
