"""Assemble the browser-playable offline release from an esbuild IIFE bundle."""
import argparse
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT=Path(__file__).resolve().parents[1]
FILES=[
    'LICENSE','assets/crest.svg','assets/cathedral.webp','assets/wanderer-poses.png',
    'assets/sovereign-poses.png','assets/benchmark.json','docs/benchmark-decisions.jsonl.gz',
    'output/pdf/souls-boss-user-guide.pdf',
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
    html=html.replace('<script type="module" src="game/app.js"></script>',
        '<script type="application/json" id="offline-benchmark">'+data+'</script>\n<script>\n'+bundle+'\n</script>')
    args.output.parent.mkdir(parents=True,exist_ok=True)
    with ZipFile(args.output,'w',compression=ZIP_DEFLATED) as archive:
        archive.writestr('PLAY.html',html)
        archive.writestr('START HERE.txt','SOULS BOSS by Ahmed Aljaradi\r\n\r\nExtract all files and open PLAY.html in a desktop browser.\r\n')
        for path in FILES:
            archive.write(ROOT/path,path)


if __name__=='__main__':
    main()
