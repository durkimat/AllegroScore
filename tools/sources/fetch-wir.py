# Downloads the OpenScore Lieder songs that have a human analysis in When in Rome, as NNN.mxl + NNN.txt, for the chord-detector check only (read, never redistributed).
import json, os, time, urllib.parse, urllib.request
D = os.path.expanduser('~/.cache/allegro-sources/wir')
paths = {x['path'] for x in json.load(open(D + '/tree.json'))['tree']}
dirs = sorted(p.rsplit('/', 1)[0] for p in paths if p.startswith('Corpus/OpenScore-LiederCorpus/') and p.endswith('/analysis.txt'))
dirs = [d for d in dirs if d + '/score.mxl' in paths]
index = []
for i, d in enumerate(dirs):
    for src, ext in (('score.mxl', 'mxl'), ('analysis.txt', 'txt')):
        out = f'{D}/{i:03d}.{ext}'
        if os.path.exists(out) and os.path.getsize(out) > 0: continue
        url = 'https://raw.githubusercontent.com/MarkGotham/When-in-Rome/master/' + urllib.parse.quote(f'{d}/{src}')
        for attempt in range(3):
            try:
                data = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'corpus-check'}), timeout=60).read()
                open(out, 'wb').write(data); break
            except Exception as e:
                if attempt == 2: print('FAIL', url, e)
                time.sleep(3)
        time.sleep(0.2)
    index.append(f'{i:03d} {d.split("Lieder", 1)[1]}')
open(D + '/index.list', 'w').write('\n'.join(index) + '\n')
print(len(dirs), 'songs')
