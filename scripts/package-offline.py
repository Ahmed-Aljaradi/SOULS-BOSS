"""Assemble the browser-playable offline release from an esbuild IIFE bundle."""
import argparse
from base64 import b64encode
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT=Path(__file__).resolve().parents[1]
FILES=[
    'LICENSE','assets/crest.svg','assets/cathedral.webp','assets/wanderer-poses.png',
    'assets/sovereign-poses.png','assets/wanderer-action-poses.png','assets/sovereign-action-poses.png',
    'assets/fire-effects.png',
    'assets/opening-veyr.webp','assets/opening-vow.webp','assets/opening-sovereign.webp','assets/opening-wanderer.webp',
    'assets/benchmark.json','docs/benchmark-decisions.jsonl.gz',
    'output/pdf/souls-boss-user-guide.pdf','docs/AUDIO.md','assets/audio/CREDITS.txt',
]


def read(path):
    return (ROOT/path).read_text(encoding='utf-8')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('bundle',type=Path)
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    bundle=args.bundle.read_text(encoding='utf-8')
    if '</script' in bundle.lower():
        raise ValueError('The JavaScript bundle contains an HTML script terminator')
    data=json.dumps(json.loads(read('assets/benchmark.json')),ensure_ascii=True).replace('<','\\u003c')
    html=read('index.html').replace('<link rel="stylesheet" href="style.css">','<style>\n'+read('style.css')+'\n</style>')
    html=html.replace('  <link rel="preload" href="assets/audio/effects.mp3?v=3" as="fetch" crossorigin>\n','')
    audio = json.dumps({path.stem:b64encode(path.read_bytes()).decode('ascii')
                        for path in sorted((ROOT/'assets/audio').glob('*.mp3'))})
    html=html.replace('<script type="module" src="game/app.js"></script>',
        '<script type="application/json" id="offline-benchmark">'+data+'</script>\n'+
        '<script type="application/json" id="offline-audio">'+audio+'</script>\n<script>\n'+bundle+'\n</script>')
    args.output.parent.mkdir(parents=True,exist_ok=True)
    with ZipFile(args.output,'w',compression=ZIP_DEFLATED) as archive:
        archive.writestr('PLAY.html',html)
        archive.writestr('START HERE.txt','SOULS BOSS by Ahmed Aljaradi\r\n\r\nExtract all files and open PLAY.html in a desktop browser.\r\n')
        for path in FILES:
            archive.write(ROOT/path,path)


if __name__=='__main__':
    main()
