export const openingSeenKey = 'souls-boss-intro-seen-v1';
export const openingDuration = 40;

const scenes = [
  {at:0, image:'veyr', name:'The Kingdom of Veyr', captionAt:.6, captionEnd:7.57,
    en:'Once, the kingdom of Veyr kept a flame beneath its cathedral. Its bells promised another dawn.',
    ar:'كانت مملكة ڤير تحفظ شعلةً تحت كاتدرائيتها. وكانت أجراسها تبشّر بفجرٍ جديد.'},
  {at:7.8, image:'vow', name:'The King’s Vow', captionAt:8.15, captionEnd:15.61,
    en:'When the flame began to die, the king descended alone. He swore to keep it burning, whatever the cost.',
    ar:'حين بدأت الشعلة تخبو، نزل الملك وحده. وأقسم أن يبقيها مشتعلة مهما كان الثمن.'},
  {at:15.8, image:'sovereign', name:'The Hollow Sovereign', captionAt:16.15, captionEnd:23.23,
    en:'It took his name. Then his kingdom. When the bells fell silent, only the Hollow Sovereign remained.',
    ar:'سلبته اسمه، ثم مملكته. وحين صمتت الأجراس، لم يبقَ سوى الملك الأجوف.'},
  {at:23.65, image:'wanderer', name:'The Wanderer', captionAt:24, captionEnd:30.42,
    en:'Years later, a lone wanderer followed a dying bell through the ashes, to the cathedral door.',
    ar:'بعد سنين، سار جوّال وحيد عبر الرماد على صدى جرسٍ خافت، حتى بلغ باب الكاتدرائية.'},
  {at:31.55, name:'The Ruined Cathedral', captionAt:32, captionEnd:38.96,
    en:'Inside, the old king raised his sword. The wanderer drew theirs. And the bells answered.',
    ar:'في الداخل رفع الملك سيفه، واستلّ الجوّال نصله. فردّت الأجراس.'}
];

export class OpeningCinematic {
  constructor(root, sound) {
    this.root = root;
    this.sound = sound;
    this.layers = [...root.querySelectorAll('.opening-still')];
    this.caption = root.querySelector('.opening-caption');
    this.title = root.querySelector('.opening-title');
    this.languageButton = root.querySelector('[data-opening-language]');
    this.skip = root.querySelector('[data-opening-skip]');
    this.moves = new Map();
    this.language = 'ar';
    this.languageButton.addEventListener('click',()=>{
      this.language = this.language==='ar' ? 'en' : 'ar';
      this.languageButton.textContent = this.language==='ar' ? 'English' : 'العربية';
      this.setCaption(this.currentCaption);
    });
    this.skip.addEventListener('click',()=>this.finish());
  }

  async play(reduced, onFinish) {
    this.onFinish = onFinish;
    this.reduced = reduced;
    this.sceneIndex = -1;
    this.revealArena = false;
    this.startedAt = null;
    this.root.classList.toggle('opening-reduced',reduced);
    this.root.classList.remove('opening-live','opening-outro');
    this.root.hidden = false;
    this.title.textContent = 'SOULS BOSS';
    this.setCaption(null);
    this.skip.focus();
    const images = scenes.slice(0,-1).map(({image})=>{
      const frame = new Image();
      frame.src = 'assets/opening-'+image+'.webp';
      return frame;
    });
    const prepare = Promise.all([
      this.sound.prepareOpening(),
      ...images.map(image=>image.decode().catch(()=>{}))
    ]);
    let startAudio;
    try {
      [startAudio] = await Promise.race([
        prepare,
        new Promise(resolve=>{ this.loadTimer = setTimeout(()=>resolve([]),4500); })
      ]);
    } finally {
      clearTimeout(this.loadTimer);
    }
    if (this.onFinish !== onFinish) return;
    this.clock = startAudio?.();
    this.startedAt = performance.now();
    this.update(this.startedAt);
  }

  setCaption(cue) {
    this.currentCaption = cue;
    this.caption.lang = this.language;
    this.caption.dir = this.language==='ar' ? 'rtl' : 'ltr';
    this.caption.textContent = cue?.[this.language] ?? '';
  }

  update(now) {
    if (this.startedAt===null) return;
    const elapsed = this.clock ? this.clock.elapsed() : (now-this.startedAt)/1000;
    if (elapsed>=openingDuration) {
      this.finish();
      return;
    }
    const index = scenes.findLastIndex(scene=>scene.at<=elapsed);
    if (index<0) return;
    const scene = scenes[index];
    if (index!==this.sceneIndex) {
      this.sceneIndex = index;
      this.revealArena = !scene.image;
      this.root.classList.toggle('opening-live',this.revealArena);
      this.title.textContent = scene.name;
      this.title.hidden = false;
      for (const [slot,layer] of this.layers.entries()) {
        const active = Boolean(scene.image) && slot===index%2;
        if (active) {
          layer.style.backgroundImage = 'url("assets/opening-'+scene.image+'.webp")';
          this.moves.get(layer)?.cancel();
          if (!this.reduced) {
            const push = ['scale(1.015) translateX(-.2%)','scale(1.08) translateX(.85%)'];
            const pull = ['scale(1.08) translateX(-.7%)','scale(1.015) translateX(.2%)'];
            const poses = index%2 ? pull : push;
            this.moves.set(layer,layer.animate(poses.map(transform=>({transform})),{duration:9000,fill:'both'}));
          }
        }
        layer.classList.toggle('opening-current',active);
      }
    }
    // Fade the last title and letterbox away as the battle HUD takes over.
    if (this.revealArena && elapsed>=38.9) {
      this.title.hidden = true;
      this.root.classList.add('opening-outro');
    }
    const cue = elapsed>=scene.captionAt && elapsed<scene.captionEnd ? scene : null;
    if (cue!==this.currentCaption) this.setCaption(cue);
  }

  finish() {
    if (!this.onFinish) return;
    const done = this.onFinish;
    this.onFinish = null;
    this.startedAt = null;
    clearTimeout(this.loadTimer);
    this.clock?.stop();
    this.clock = null;
    this.root.hidden = true;
    this.root.classList.remove('opening-live','opening-outro');
    for (const layer of this.layers) {
      this.moves.get(layer)?.cancel();
      layer.classList.remove('opening-current');
      layer.style.removeProperty('background-image');
    }
    this.moves.clear();
    this.setCaption(null);
    done();
  }
}
