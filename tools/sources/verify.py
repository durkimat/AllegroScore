import json,glob,re,os,subprocess
B=os.path.expanduser('~/.cache/allegro-sources')
def words(t): return re.findall(r"[a-z0-9']+",t.lower())
N=9
src={}
for f in glob.glob(B+'/omt/*.txt')+[B+'/rubin/rubin.txt']:
    w=words(open(f).read())
    for i in range(len(w)-N+1): src.setdefault(' '.join(w[i:i+N]),os.path.basename(f))
def strings(o):
    if isinstance(o,str): yield o
    elif isinstance(o,list):
        for x in o: yield from strings(x)
    elif isinstance(o,dict):
        for k,v in o.items():
            if k not in('sources','notation','effect'): yield from strings(v)
changed=[l[3:] for l in subprocess.check_output(['git','status','--short'],text=True).splitlines() if '/library/' in l]
newsrc=0;bad=[];copies=[];noread=[];stats={'changed':len(changed),'gained_source':0,'edited_no_source':0}
for f in changed:
    d=json.load(open(f)); old=json.loads(subprocess.check_output(['git','show','HEAD:'+f],text=True))
    oe=[s for s in old['sources'] if s['kind']!='original']; ne=[s for s in d['sources'] if s['kind']!='original']
    if ne and not oe: stats['gained_source']+=1
    else: stats['edited_no_source']+=1
    for s in ne:
        for slug in re.findall(r'openmusictheory/chapter/([a-z0-9-]+)',s.get('url','')+' '+s['citation']):
            if not os.path.exists(f'{B}/omt/{slug}.txt'): bad.append((d['id'],slug))
    oldtext=' '.join(words(' '.join(strings(old))))
    for t in list(strings(d))+[s['citation'] for s in ne]:
        w=words(t)
        for i in range(len(w)-N+1):
            g=' '.join(w[i:i+N])
            if g in src and g not in oldtext and 'cited as' not in g:
                copies.append((d['id'],g,src[g])); break
print(stats)
print('cited chapters missing locally:',bad)
print('9-word overlaps with a source:',len(copies))
for c in copies: print(' ',c)
