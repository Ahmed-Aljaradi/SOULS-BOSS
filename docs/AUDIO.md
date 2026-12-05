# SOULS BOSS audio

The original score uses a 16-bar D-minor battle form at 120 BPM. Guardian introduces the strings, horns, and organ. Infernal Sovereign adds lower recorded choir voices, a war drum, and timpani. Abyssal Wrath adds higher recorded choir voices, brass, and more percussion. All three layers start at the same sample position. Phase changes fade layers in over the running arrangement. The cathedral menu cue, entrance, defeat, and victory have separate arrangements.

The game preloads the compressed combat sprite and begins playback on the first pointer or keyboard interaction. Music, effects, and cathedral ambience each have a gain control under Master Volume. Mute preserves slider values. Pause lowers the ongoing score and ambience while gameplay waits. Resume returns the mix to its normal level at the current position. A perfect parry fires a recorded blade strike, a low impact, and a bell resonance on the same event as the golden sparks and hitstop. The music briefly ducks under that cue.

On defeat, the battle mix recedes during the fall. The YOU DIED title triggers a low impact and descending bell tail, followed by the defeat theme. Background ambience uses wind and soft fire, and movement cues use footfalls and low percussion.

The nine MP3 files are decoded into Web Audio buffers. The mixed foley, room reflections, and stereo placement prioritize hearing an attack's wind-up and contact over the background. A voice limit holds gain and work steady when several hazards trigger together. The offline packager embeds audio in PLAY.html so local-file playback can unlock and decode it without a server.

## Sources and rendering

Attribution and license terms are shipped with both the web build and offline package. The distributed sounds are mixed outputs and the development-only SoundFont is not bundled. [Audio credits](../assets/audio/CREDITS.txt)

The render script uses Python with NumPy and SciPy, FluidSynth 2.5.2, and FFmpeg with libmp3lame. Pass a source folder followed by the FluidSynth and FFmpeg executables to reproduce the output. The sources should be named as follows.

| Names in source folder | Source material |
| --- | --- |
| GeneralUser-GS.sf2 | GeneralUser GS 2.0.3, commit 684543d5e5efaef08d02be50dcda8d552478fa60 |
| f1.wav, f2.wav, f5.wav, m1.wav, m2.wav, m5.wav | Corresponding long straight A vowels in the VocalSet source subset |
| sword1–10.ogg, clash1–10.ogg | StarNinjas attack and clash packs, preserving each source number |
| step1.ogg, step2.ogg, step3.ogg | stone01.ogg, gravel.ogg, and wood01.ogg, respectively, from TinyWorlds |
| fire-crackle.ogg, wind.ogg | Fire Crackling and Wind Loop |
| fire-shot.mp3, roar.wav | LEGIT Audio Fire Staff 20 and CC0 Deep Monster Roar |
| skin.wav, bell.ogg | VSCO 2 CE Timpani1_Hit_v1_rr2_Sum.wav and VCSL Legacy Tubular Bells chimes_D2.ogg |

`python scripts/render-audio.py <source-folder> <fluidsynth> <ffmpeg>`
