"""Render the original cathedral score and sample-based effects for the web build."""
import argparse
from functools import lru_cache
import json
from pathlib import Path
import struct
import subprocess
import wave

import numpy as np
from scipy import signal

ROOT = Path(__file__).resolve().parents[1]
RATE = 32000
BEAT = .5
PPQ = 480
HARMONY = [
    (38, (50, 57, 65, 69)), (34, (50, 58, 65, 72)),
    (43, (50, 55, 58, 69)), (33, (49, 55, 57, 70)),
    (38, (50, 57, 64, 65)), (36, (48, 55, 62, 67)),
    (39, (51, 58, 62, 67)), (33, (49, 55, 58, 64)),
    (38, (50, 57, 65, 74)), (34, (50, 58, 65, 69)),
    (43, (50, 55, 58, 74)), (41, (48, 53, 57, 72)),
    (39, (51, 58, 65, 67)), (43, (50, 55, 58, 69)),
    (33, (49, 57, 62, 70)), (33, (49, 55, 58, 64)),
]
THEME = [
    [(0, 69, 1.75), (2, 72, .85), (3, 74, .87)],
    [(0, 77, 1.38), (1.5, 76, .42), (2, 72, 1.72)],
    [(0, 70, 1.40), (1.5, 69, .44), (2, 67, 1.62)],
    [(0, 70, .83), (1, 69, .90), (2, 73, 1.72)],
    [(0, 74, 2.64), (3, 69, .82)],
    [(0, 72, 1.75), (2, 67, 1.64)],
    [(0, 67, .85), (1, 70, .85), (2, 74, 1.65)],
    [(0, 73, 2.59), (3, 76, .75)],
    [(0, 77, 1.78), (2, 81, .76), (3, 84, .86)],
    [(0, 82, 1.47), (1.5, 81, .38), (2, 77, 1.70)],
    [(0, 79, 2.65), (3, 74, .82)],
    [(0, 81, 1.63), (2, 77, 1.65)],
    [(0, 79, 1.68), (2, 77, .87), (3, 74, .8)],
    [(0, 82, 1.65), (2, 81, .86), (3, 77, .8)],
    [(0, 76, 2.65), (3, 74, .78)],
    [(0, 73, 2.56), (3, 69, .78)],
]


class Score:
    def __init__(self):
        self.events = [(0, bytes.fromhex('ff510307a120'))]
        self.channels = 0

    def instrument(self, program, volume=84, pan=64, room=58):
        ch = self.channels
        if ch == 9:
            ch += 1
        self.channels = ch+1
        self.events.append((0, bytes([0xc0+ch, program])))
        for control, value in [(7,volume), (10,pan), (91,room), (93,12)]:
            self.control(ch,0,control,value)
        return ch

    def control(self, ch, at, key, value):
        self.events.append((round(at*PPQ), bytes([0xb0+ch, key, value])))

    def note(self, ch, at, duration, key, strength):
        self.events.append((round(at*PPQ), bytes([0x90+ch,key,strength])))
        self.events.append((round((at+duration)*PPQ), bytes([0x80+ch,key,0])))

    def chord(self, ch, at, duration, keys, strength, spread=0):
        for i,key in enumerate(keys):
            self.note(ch,at+i*spread,duration,key,strength-i*2)

    def save(self, path, end):
        def varlen(n):
            parts = [n & 127]
            while n > 127:
                n >>= 7
                parts.append(128 | (n & 127))
            return bytes(reversed(parts))
        track = bytearray()
        previous = 0
        for time,data in sorted(self.events,key=lambda event:event[0]):
            track.extend(varlen(time-previous)+data)
            previous = time
        track.extend(varlen(max(0,round(end*PPQ)-previous))+bytes.fromhex('ff2f00'))
        path.write_bytes(b'MThd'+struct.pack('>IHHH',6,0,1,PPQ)+b'MTrk'+struct.pack('>I',len(track))+track)


def cycle(name):
    score = Score()
    if name == 'menu':
        low = score.instrument(42,84,49,66)
        organ = score.instrument(19,63,71,71)
        keys = score.instrument(0,77,53,65)
        bell = score.instrument(14,65,70,96)
        mist = score.instrument(89,50,70,78)
    if name == 'guardian':
        low = score.instrument(48,92,46)
        strings = score.instrument(48,84,77)
        horn = score.instrument(60,74,62,66)
        organ = score.instrument(19,63,67)
        mallet = score.instrument(14,59,76,83)
    if name == 'infernal':
        low = score.instrument(52,88,48,77)
        harmony = score.instrument(53,72,75,81)
        timpani = score.instrument(47,91,48,47)
        drum = score.instrument(116,92,66,51)
        strings = score.instrument(44,72,70)
    if name == 'wrath':
        high = score.instrument(52,92,66,83)
        lower = score.instrument(52,75,49,82)
        brass = score.instrument(61,78,57,61)
        organ = score.instrument(19,68,73,72)
        strings = score.instrument(48,76,77,71)
        timpani = score.instrument(47,91,54,68)
        bell = score.instrument(14,56,77,91)

    for rep in range(3):
        for i,(bass,chord) in enumerate(HARMONY):
            bar = 64*rep+4*i
            accent = [0,3,2,6][i%4]
            if name == 'menu':
                score.note(low,bar+.03,3.6,bass,51+accent)
                score.chord(organ,bar+.07,3.58,chord[:3],43+accent,.08)
                score.note(mist,bar+.12,3.7,chord[2],45)
                if i%2 == 0:
                    for at,key,duration in THEME[i][:2]:
                        score.note(keys,bar+at+.12,duration,key-12,55+accent)
                    score.note(keys,bar+2.74,1.10,chord[1],44)
                if i in (0,6,11,15):
                    score.note(bell,bar+.11,2.5,(50,55,53,45)[(0,6,11,15).index(i)],46)
            elif name == 'guardian':
                score.note(low,bar,1.33,bass,82+accent)
                score.note(low,bar+1.5,.43,bass+12,65)
                score.note(low,bar+2.5,1.27,bass,75)
                score.chord(organ,bar+.03,3.63,(bass-12,*chord[:2]),62+accent)
                pattern = [0,1,2,1,0,2,3,1] if i%4 in (0,2) else [0,2,1,3,1,2,0,1]
                for n,c in enumerate(pattern):
                    score.note(strings,bar+n*.5+.013*(n%2),.34 if n%2 else .43,chord[c],67+(10 if n%3==0 else 0)+accent)
                for at,key,duration in THEME[i]:
                    score.note(horn,bar+at,duration,key-(12 if i<8 else 24),72+accent)
                if i in (0,4,8,12,15):
                    score.note(mallet,bar+.03,2.4,chord[0],55+accent)
            elif name == 'infernal':
                score.chord(low,bar+.09,1.51,(bass+12,chord[1]),73+accent,.05)
                score.chord(harmony,bar+1.82,1.69,(chord[1],chord[2]),72+accent,.09)
                score.note(low,bar+2.31,1.16,chord[0],72+accent)
                for at,voice,velocity in [(0,0,98),(1.5,1,75),(2.49,0,87),(3.49,1,70)]:
                    score.note(drum,bar+at,.30,36+voice*7,velocity+accent)
                for at in ([0,2.5] if i%4<3 else [0,1.5,2.5,3,3.5]):
                    score.note(timpani,bar+at,.33,bass+12,78+accent+(12 if at==0 else 0))
                score.chord(strings,bar+.04,3.70,chord[1:],64+accent,.07)
            else:
                for at,key,duration in THEME[i]:
                    score.note(high,bar+at+.018,duration,key,90+accent)
                score.chord(lower,bar+.07,3.53,(chord[0],chord[2]),80+accent,.036)
                score.chord(organ,bar+.015,3.65,(bass-12,bass,*chord[1:]),61+accent,.01)
                for at,duration in [(0,.78),(1.5,.40),(2,.72),(3.25,.48)]:
                    score.chord(brass,bar+at,duration,chord[:3],74+accent,.023)
                    score.note(timpani,bar+at,.31,bass+12,86+accent)
                score.chord(strings,bar+.10,3.50,(chord[2]+12,chord[3]),75+accent,.045)
                if i%4==0 or i==15:
                    score.note(bell,bar+.04,2.5,chord[0],61+accent)
    return score


def stinger(name):
    score = Score()
    bass = score.instrument(42,91,45,62)
    organ = score.instrument(19,77,68,65)
    strings = score.instrument(48,89,75,69)
    horn = score.instrument(60,82,56,67)
    choir = score.instrument(52,87,65,77)
    timpani = score.instrument(47,90,51,62)
    bell = score.instrument(14,68,74,91)
    if name == 'entrance':
        harmonies = [(0,38,(45,57,62,65)),(3,39,(46,58,63,67)),(5,33,(45,57,61,70)),(6.5,38,(45,57,62,65))]
        phrase = [(1.0,57,1.4),(2.5,60,.40),(3,62,1.44),(5,61,1.12),(6.50,62,1.44)]
    elif name == 'victory':
        harmonies = [(0,38,(54,57,62,69)),(3,43,(55,59,62,71)),(6,45,(57,61,64,73)),(8,38,(54,57,62,69))]
        phrase = [(0,69,1.45),(1.5,72,.43),(2,74,.88),(3,78,1.43),(4.5,76,.50),(5,74,.85),(6,76,1.67),(8,74,2.90)]
    else:
        harmonies = [(0,38,(50,57,62,65)),(2.6,39,(51,58,62,67)),(5,38,(50,57,60,65))]
        phrase = [(0,69,1.50),(1.5,65,1.00),(2.6,63,2.02),(5,62,1.95)]
    for i,(at,root,tones) in enumerate(harmonies):
        until = harmonies[i+1][0] if i+1<len(harmonies) else (11.8 if name=='victory' else 8.3)
        duration = until-at-.13
        score.note(bass,at+.02,duration,root,66 if name=='defeat' else 83)
        score.chord(organ,at+.03,duration,(root-12,*tones[:3]),63 if name=='defeat' else 77,.04)
        score.chord(strings,at+.09,duration,tones,62 if name=='defeat' else 80,.04)
        score.chord(choir,at+.15,duration,tones[1:],51 if name=='defeat' else 83,.05)
        if name!='defeat' and i!=1:
            score.note(timpani,at,.64,root+12,96)
        if i==0 or (name=='victory' and i==3):
            score.note(bell,at+.015,duration,root+12,61 if name=='defeat' else 77)
    solo = bass if name=='defeat' else horn
    for at,key,duration in phrase:
        score.note(solo,at+.025,duration,key-12 if name=='defeat' else key,68 if name=='defeat' else 89)
    return score


def filter_band(samples, low=45, high=11500):
    sos = signal.butter(2,[low,high],btype='bandpass',fs=RATE,output='sos')
    return signal.sosfilt(sos,samples,axis=0).astype(np.float32)


def wav(path, samples):
    data = np.array(np.clip(samples,-.999,.999)*32767,dtype='<i2')
    with wave.open(str(path),'wb') as out:
        out.setparams((1 if data.ndim==1 else data.shape[1],2,RATE,0,'NONE','not compressed'))
        out.writeframes(data.tobytes())


def normalize(samples, target, peak):
    rms = float(np.sqrt(np.mean(samples*samples)))
    maximum = float(np.max(np.abs(samples)))
    return samples * min(target/max(rms,1e-6),peak/max(maximum,1e-6))


class Renderer:
    def __init__(self, inputs, fluidsynth, ffmpeg):
        self.inputs = inputs
        self.fluidsynth = fluidsynth
        self.ffmpeg = ffmpeg
        self.dest = ROOT/'assets/audio'
        self.dest.mkdir(exist_ok=True)
        self.work = inputs/'work'
        self.work.mkdir(exist_ok=True)

    def decode(self, path, channels=1):
        data = subprocess.check_output([self.ffmpeg,'-hide_banner','-loglevel','error','-i',str(path),
                                        '-ar',str(RATE),'-ac',str(channels),'-f','f32le','-'])
        samples = np.frombuffer(data,dtype='<f4').copy()
        return samples if channels==1 else samples.reshape(-1,channels)

    def encode(self, name, samples, bitrate='88k'):
        source = self.work/(name+'-mix.wav')
        wav(source,samples)
        subprocess.run([self.ffmpeg,'-y','-hide_banner','-loglevel','error','-i',str(source),
                        '-c:a','libmp3lame','-b:a',bitrate,'-map_metadata','-1',str(self.dest/(name+'.mp3'))],check=True)

    def render(self, name, score, end):
        midi = self.work/(name+'.mid')
        sample = self.work/(name+'.wav')
        score.save(midi,end)
        subprocess.run([self.fluidsynth,'-ni','-g','.58','-r',str(RATE),'-F',str(sample),
                        '-o','synth.reverb.room-size=0.73','-o','synth.reverb.level=0.56','-o','synth.reverb.damp=0.37',
                        str(self.inputs/'GeneralUser-GS.sf2'),str(midi)],check=True,stdout=subprocess.DEVNULL)
        return self.decode(sample,2)

    def music(self):
        for name,level in [('menu',.075),('guardian',.099),('infernal',.090),('wrath',.091)]:
            samples = self.render(name,cycle(name),192)
            loop = filter_band(samples[32*RATE:64*RATE],31,11900)
            if name in ('infernal','wrath'):
                loop = .82*loop+recorded_choir(self,name)
            # Preserve the downbeat and close the codec/filter seam over 12 ms.
            blend = np.linspace(0,1,384)[:,None]
            loop[-384:] = loop[-384:]*(1-blend)+loop[:1]*blend
            self.encode(name,normalize(loop,level,.62))
        for name,seconds in [('entrance',5.0),('defeat',5.7),('victory',7.35)]:
            samples = self.render(name,stinger(name),seconds/BEAT)[:round(seconds*RATE)]
            samples = fade(filter_band(samples,31,11900),.013,.42)
            self.encode(name,normalize(samples,.115,.68))

    @lru_cache(maxsize=None)
    def sample(self, name):
        paths = [path for path in self.inputs.glob(name+'.*') if path.suffix.lower() in ('.wav','.mp3','.ogg','.flac')]
        if len(paths)!=1:
            raise FileNotFoundError(f'Expected one source file for {name} in {self.inputs}')
        return self.decode(paths[0])


def fade(samples, head, tail):
    window = np.ones(len(samples),dtype=np.float32)
    a = min(len(samples),round(head*RATE))
    b = min(len(samples),round(tail*RATE))
    if a: window[:a] *= np.linspace(0,1,a)
    if b: window[-b:] *= np.linspace(1,0,b)
    return samples*window.reshape(-1,*(1 for _ in range(samples.ndim-1)))


def resized(samples, ratio):
    indices = np.arange(0,len(samples)-1,ratio)
    return np.interp(indices,np.arange(len(samples)),samples).astype(np.float32)


def voiced_parts(samples):
    rough = filter_band(samples,75,5000)
    window = round(.63*RATE)
    parts = []
    for start in range(0,len(rough)-window,round(.25*RATE)):
        snippet = rough[start:start+window]
        rms = float(np.sqrt(np.mean(snippet*snippet)))
        if rms < .012:
            continue
        center = snippet[window//4:window*3//4]
        ac = signal.correlate(center,center,method='fft')[len(center)-1:]
        ac = ac/ac[0]
        peaks,_ = signal.find_peaks(ac[:340])
        candidates = [int(i) for i in peaks if 47<=i<=329 and ac[i]>.58]
        if not candidates:
            continue
        best = max(ac[i] for i in candidates)
        lag = next(i for i in candidates if ac[i]>best-.085)
        correction = .5*(ac[lag-1]-ac[lag+1])/(ac[lag-1]-2*ac[lag]+ac[lag+1])
        pitch = 69+12*np.log2(RATE/(lag+correction)/440)
        parts.append((pitch,float(ac[lag]),snippet))
    if not parts:
        raise ValueError('No sustained vowel in choir recording')
    return parts


def recorded_choir(renderer, phase):
    female = phase=='wrath'
    names = ['f1','f2','f5'] if female else ['m1','m2','m5']
    singers = [voiced_parts(renderer.sample(alias)) for alias in names]
    choir = np.zeros((32*RATE,2),dtype=np.float32)

    @lru_cache(maxsize=None)
    def voice(index, key):
        pitch, _, phrase = min(singers[index],key=lambda part:abs(part[0]-key)+2*(1-part[1]))
        shifted = resized(phrase,2**((key-pitch+[.032,-.022,.01][index])/12))
        overlap = min(round(.065*RATE),len(shifted)//3)
        loop = shifted[:-overlap].copy()
        mix = np.linspace(0,1,overlap)
        loop[:overlap] = shifted[-overlap:]*(1-mix)+loop[:overlap]*mix
        return normalize(loop,.11,.50)

    def sing(index, key, time, duration, volume):
        loop = voice(index,key)
        offset = round(time*RATE)
        length = min(len(choir)-offset,round(duration*RATE))
        pieces = np.tile(loop,length//len(loop)+1)[:length]
        clip = volume*fade(pieces,.17,.22)
        pan = [(1.0,.49),(.52,1.0),(.76,.76)][index]
        choir[offset:offset+length] += clip[:,None]*pan
        for delay,reflection in [(46,(pan[1]*.12,pan[0]*.12)),(103,(.10,.076)),(167,(.059,.086))]:
            echo = offset+round(delay*RATE/1000)
            end = min(len(choir),echo+length)
            if end>echo:
                choir[echo:end] += clip[:end-echo,None]*reflection

    for i,(bass,chord) in enumerate(HARMONY):
        bar = i*2
        if female:
            for beat,key,length in THEME[i]:
                if key>79: key -= 12
                sing(0,key,bar+beat*BEAT+.028,length*BEAT+.16,.42)
                sing(1,key,bar+beat*BEAT+.067,length*BEAT+.14,.37)
            sing(2,chord[2],bar+.22,1.40,.27)
        else:
            for voice_index,key in enumerate((bass+12,chord[1],chord[2]-12)):
                sing(voice_index,key,bar+.055+voice_index*.039,1.62+voice_index*.045,[.37,.39,.29][voice_index])
    return filter_band(choir,95,8800)


def arrange(parts, seconds):
    output = np.zeros(round(seconds*RATE),dtype=np.float32)
    for at, samples in parts:
        index = round(at*RATE)
        length = min(len(output)-index,len(samples))
        output[index:index+length] += samples[:length]
    return output


def render_effects(renderer):
    def sample(name, gain=1, pitch=1, length=1, low=60, high=11000, reverse=False, skip=0):
        raw = renderer.sample(name)
        if skip:
            raw = raw[round(skip*RATE):]
        else:
            audible = np.flatnonzero(np.abs(raw)>max(.002,float(np.max(np.abs(raw)))*.025))
            if len(audible):
                raw = raw[max(0,int(audible[0])-round(.0035*RATE)):]
        clip = filter_band(resized(raw,pitch)[:round(length*RATE)],low,high)
        clip = normalize(clip,.18,.72)
        if reverse:
            clip = clip[::-1]
        return gain*fade(clip,.005,min(.14,length*.27))

    def sword(i, **opts): return sample('sword'+str(i),**opts)
    def steel(i, **opts): return sample('clash'+str(i),**opts)
    def step(i, **opts): return sample('step'+str(i),**opts)
    def drum(**opts): return sample('skin',**opts)
    def flame(**opts): return sample('fire-shot',**opts)
    def crackle(**opts): return sample('fire-crackle',**opts)
    def roar(**opts): return sample('roar',**opts)
    def bell(**opts): return sample('bell',**opts)

    written = {}
    ribbon = []
    frames = 0

    def cue(name, length, volume, *variants):
        nonlocal frames
        written[name] = []
        for parts in variants:
            samples = arrange(parts,length)
            samples = fade(normalize(samples,.15,.83),.002,.019)
            written[name].append([round(frames/RATE,6),round(len(samples)/RATE,6),volume])
            silence = np.zeros(round(.085*RATE),dtype=np.float32)
            ribbon.extend((samples,silence))
            frames += len(samples)+len(silence)

    cue('step',.31,.32,*([(0,step(i,gain=.84,length=.24,high=4400)),
                         (.025,steel(i,gain=.10,pitch=1.45,length=.13,low=700,high=4600))] for i in [1,2,3]))
    cue('run',.31,.39,*([(0,step(i,gain=1,length=.24,low=125,high=5600)),
                         (.032,step(2,gain=.23,pitch=.84,length=.20))] for i in [2,1,3]))
    cue('armoredStep',.50,.49,*([(0,step(i,gain=.53,pitch=.72,length=.34,high=4800)),
                                (.02,drum(gain=.44,pitch=.64,length=.36,high=660)),
                                (.042,steel(i+3,gain=.24,pitch=.80,length=.32,low=290,high=6500))] for i in [1,2,3]))
    cue('jump',.35,.47,[(0,step(1,gain=.90,pitch=1.24,length=.18)),(.034,sword(7,gain=.57,pitch=1.27,length=.24,low=610,high=5200))])
    cue('doubleJump',.45,.50,[(0,sword(4,gain=.62,pitch=1.49,length=.24,high=7100)),(.046,sword(9,gain=.60,pitch=1.32,length=.30)),
                              (.09,bell(gain=.09,pitch=2.46,length=.24,low=750))])
    cue('land',.49,.53,*([(0,step(i,gain=1,pitch=.79,length=.29)),(.015,drum(gain=.38,pitch=.70,length=.42,high=520)),
                          (.038,steel(i+2,gain=.14,length=.30,low=700,high=6700))] for i in [1,3]))
    cue('dash',.50,.57,[(0,sword(2,gain=.93,pitch=.8,length=.39,high=6700)),(.035,flame(gain=.22,pitch=1.45,length=.34,low=240,high=3300))],
        [(0,sword(5,gain=1,pitch=.82,length=.4)),(.017,step(3,gain=.45,pitch=1.22,length=.28))])
    cue('light',.37,.58,*([(0,sword(i,pitch=1.16,length=.29,low=280,high=10000))] for i in [1,4,8]))
    cue('heavy',.62,.69,*([(0,sword(i,gain=.90,pitch=.66,length=.54)),(.018,drum(gain=.29,pitch=.72,length=.42,high=1300)),
                           (.055,steel(2,gain=.14,pitch=.86,length=.34,low=175,high=8000))] for i in [2,6]))
    cue('miss',.26,.29,*([(0,sword(i,pitch=1.44,length=.15,low=900,high=4900))] for i in [5,10]))
    cue('hit',.49,.72,*([(0,steel(i,gain=.92,pitch=1.04,length=.36,high=9300)),(.009,drum(gain=.44,pitch=.79,length=.43,high=820))] for i in [1,4,7]))
    cue('hurt',.53,.76,*([(0,step(i,gain=.70,pitch=.68,length=.41,high=4050)),(.009,drum(gain=.79,pitch=.98,length=.39,high=870)),
                          (.053,roar(gain=.22,pitch=1.29,length=.41,low=320,high=2350,skip=.29))] for i in [2,3]))
    cue('block',.48,.67,*([(0,steel(i,gain=.86,pitch=.77,length=.32,high=4750)),(.018,drum(gain=.36,pitch=.7,length=.39,high=550))] for i in [2,5]))
    cue('armorBlock',.48,.65,*([(0,steel(i,pitch=.82,length=.40,low=310,high=6900)),
                                (.052,steel(i+1,gain=.22,pitch=1.10,length=.32,low=950))] for i in [3,6]))
    cue('failedParry',.34,.42,*([(0,sword(i,gain=.65,pitch=1.22,length=.23,low=580,high=4700)),
                                (.08,steel(1,gain=.18,pitch=1.33,length=.17,low=900,high=4400))] for i in [6,10]))
    cue('parry',1.18,.91,*([(0,steel(i,gain=.89,pitch=1.18,length=.41,low=290,high=11200)),
                           (.007,drum(gain=.82,pitch=.66,length=.62,low=44,high=1320)),
                           (.015,bell(gain=.38,pitch=1.67,length=1.14,low=780,high=9800)),
                           (.038,steel(9,gain=.22,pitch=1.52,length=.63,low=1200,high=11000))] for i in [8,10]))
    cue('greatsword',.64,.77,*([(0,sword(i,gain=.94,pitch=.59,length=.60,low=115)),
                               (.055,flame(gain=.17,pitch=.82,length=.51,low=150,high=2600))] for i in [2,7]))
    cue('burningBlade',.73,.74,*([(0,sword(i,gain=.74,pitch=.69,length=.56)),(.017,flame(gain=.53,pitch=.95,length=.65,high=8620)),
                                 (.083,crackle(gain=.30,pitch=.75,length=.53,low=410))] for i in [3,8]))
    cue('stagger',.49,.35,[(0,steel(6,gain=.73,pitch=.63,length=.37)),(.075,step(2,gain=.61,pitch=.69,length=.34))])
    cue('posture',.98,.80,[(0,steel(7,gain=.89,pitch=.64,length=.59)),(.048,steel(3,gain=.40,pitch=.71,length=.50)),
                           (.035,drum(gain=.93,pitch=.65,length=.80)),(.091,bell(gain=.21,pitch=.83,length=.84,low=240))])
    cue('critical',1.05,.81,[(0,steel(10,gain=.68,pitch=.71,length=.50)),(.027,drum(gain=1,pitch=.56,length=.82,high=930)),
                            (.119,roar(gain=.36,pitch=.92,length=.86,high=4200))])
    cue('anticipate',.53,.50,*([(0,sword(i,gain=.73,pitch=.70,length=.39,low=360,high=6000,reverse=True)),
                                (.075,steel(2,gain=.27,pitch=.64,length=.38,high=4800))] for i in [9,10]))
    cue('anticipateHeavy',.73,.53,[(0,roar(gain=.35,pitch=.92,length=.70,low=160,high=1700)),(.028,sword(3,gain=.49,pitch=.60,length=.66,reverse=True))])
    cue('slam',1.27,.82,[(0,drum(gain=1,pitch=.55,length=1.20,high=580)),(.018,step(3,gain=.63,pitch=.64,length=.61)),
                         (.09,steel(5,gain=.41,pitch=.58,length=.80,high=5000))])
    cue('ignite',.80,.63,*([(0,flame(gain=.71,pitch=p,length=.61,low=220,high=8500,reverse=True)),
                            (.12,crackle(gain=.58,pitch=.90,length=.60,low=550,high=11700))] for p in [.81,1.09]))
    cue('meteorTell',1.13,.60,[(0,bell(gain=.33,pitch=.68,length=1.1,low=280,reverse=True)),(.21,flame(gain=.88,pitch=.53,length=.89,high=3700,reverse=True))])
    cue('flameWave',1.51,.76,[(0,flame(gain=.86,pitch=.68,length=1.41,low=145)),(.047,drum(gain=.60,pitch=.62,length=1.13,high=550)),
                              (.15,crackle(gain=.49,pitch=.77,length=1.28,low=380))])
    cue('fireball',.84,.60,*([(0,flame(gain=1,pitch=p,length=.72,low=340)),(.056,sword(6,gain=.36,pitch=1.27,length=.47))] for p in [1.0,1.15,1.29]))
    cue('explosion',1.32,.80,*([(0,drum(gain=.90,pitch=p,length=1.18)),(.013,flame(gain=.88,pitch=.60,length=1.28,low=105)),
                                 (.035,crackle(gain=.46,pitch=.67,length=1.19,low=420))] for p in [.54,.69]))
    cue('meteor',1.46,.86,[(0,drum(gain=1,pitch=.48,length=1.39,high=780)),(.019,flame(gain=.73,pitch=.52,length=1.38,low=135)),
                           (.077,steel(8,gain=.48,pitch=.57,length=.88,low=230,high=4800)),(.135,step(3,gain=.29,pitch=.61,length=.45))])
    cue('floorFire',1.72,.68,[(0,flame(gain=.82,pitch=.69,length=1.65,low=230)),(.044,crackle(gain=.86,pitch=.71,length=1.60,low=420)),
                              (.20,roar(gain=.20,pitch=.60,length=1.44,high=1050))])
    cue('phaseRoar',1.74,.76,[(0,roar(gain=.93,pitch=.81,length=1.69,low=90,high=9300)),(.023,drum(gain=.45,pitch=.53,length=1.48)),
                              (.095,bell(gain=.22,pitch=.88,length=1.52,low=260))])
    cue('wrathRoar',2.24,.85,[(0,roar(gain=.97,pitch=.58,length=2.10)),(.14,roar(gain=.44,pitch=.87,length=1.74,high=3600,skip=.20)),
                             (.028,drum(gain=.87,pitch=.52,length=1.36)),(.15,flame(gain=.32,pitch=.63,length=1.75))])
    cue('flask',.54,.52,[(0,sword(5,gain=.52,pitch=1.4,length=.20,low=950,high=7200)),(.055,crackle(gain=.16,pitch=1.22,length=.43,low=1150)),
                         (.14,bell(gain=.21,pitch=2.21,length=.31,low=770,high=6400))])
    cue('heal',1.4,.59,[(0,bell(gain=.52,pitch=1.68,length=1.29,low=440)),(.13,bell(gain=.48,pitch=2.00,length=1.15,low=630)),
                        (.29,bell(gain=.40,pitch=2.52,length=1.09,low=720))])
    cue('death',1.21,.76,[(0,step(2,gain=.82,pitch=.63,length=.57)),(.12,drum(gain=.58,pitch=.56,length=.93,high=720)),
                          (.21,steel(4,gain=.47,pitch=.64,length=.66,high=4000))])
    cue('bossDefeat',2.0,.76,[(0,roar(gain=.72,pitch=.66,length=1.90,low=170)),(.18,drum(gain=.84,pitch=.47,length=1.68)),
                              (.28,steel(9,gain=.58,pitch=.62,length=1.39,high=6350))])
    cue('levelUp',1.76,.68,[(0,bell(gain=.52,pitch=1.41,length=1.66,low=410)),(.11,bell(gain=.57,pitch=1.78,length=1.56,low=570)),
                            (.25,bell(gain=.68,pitch=2.12,length=1.44,low=710)),(.43,bell(gain=.50,pitch=2.82,length=1.26,low=920))])
    renderer.encode('effects',np.concatenate(ribbon),'64k')
    manifest = '\n'.join('  '+key+':'+json.dumps(value,separators=(',',':'))+',' for key,value in written.items())
    (ROOT/'game/audio-cues.js').write_text('// Generated by scripts/render-audio.py.\nexport const cues = {\n'+manifest+'\n};\n',encoding='utf8',newline='\n')

    length = 32*RATE
    ambience = np.zeros((length,2),dtype=np.float32)
    for name, level, low, high in [('wind',.046,75,3500),('stone-air',.025,41,500),('fire-crackle',.022,360,6500)]:
        source = next(renderer.inputs.glob(name+'.*'))
        track = renderer.decode(source,2)
        cross = min(round(.47*RATE),len(track)//3)
        motif = track[:len(track)-cross].copy()
        blend = np.linspace(0,1,cross)[:,None]
        motif[:cross] = track[-cross:]*(1-blend)+motif[:cross]*blend
        offset = min(round(4.25*RATE),len(motif)//3)
        cut = np.tile(motif,(round((length+offset)/len(motif))+2,1))[offset:offset+length]
        cut = filter_band(cut,low,high)
        ambience += normalize(cut,level,level*4.5)
    for second,pitch,volume in [(4.7,.70,.57),(15,.87,.45),(25.5,.63,.49)]:
        distant = bell(gain=volume,pitch=pitch,length=4.0,low=145,high=2600)*.45
        offset = round(second*RATE)
        ambience[offset:offset+len(distant)] += distant[:,None]*np.array([.79,1.04])
    # Match the loop endpoints while keeping the ambience fully audible through the join.
    window = np.linspace(0,1,round(.75*RATE))[:,None]
    ambience[-len(window):] = ambience[-len(window):]*(1-window)+ambience[:1]*window
    renderer.encode('cathedral',normalize(ambience,.067,.37),'72k')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs',type=Path)
    parser.add_argument('fluidsynth')
    parser.add_argument('ffmpeg')
    parser.add_argument('--only',choices=['music','effects'])
    args = parser.parse_args()
    renderer = Renderer(args.inputs.resolve(),args.fluidsynth,args.ffmpeg)
    if args.only!='effects':
        renderer.music()
    if args.only!='music':
        render_effects(renderer)


if __name__=='__main__':
    main()
