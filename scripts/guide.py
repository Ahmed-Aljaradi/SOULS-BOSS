"""Render the SOULS BOSS user guide from gameplay media and the cached benchmark."""
from io import BytesIO
from pathlib import Path
from PIL import Image
import json
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas
from reportlab.lib.utils import simpleSplit

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "output/pdf/souls-boss-user-guide.pdf"
DATA = json.loads((ROOT / "assets/benchmark.json").read_text(encoding="utf-8"))
W, H = 612, 792
GOLD = "#d8b88d"
INK = "#131521"
PAPER = "#f0e6d8"
MUTED = "#bdb3bd"
EDGE = "#544850"
LEFT = 44
RIGHT = W - LEFT
PLAY = "https://ahmed-aljaradi.github.io/souls-boss/"
REPO = "https://github.com/Ahmed-Aljaradi/souls-boss"
DEST.parent.mkdir(parents=True, exist_ok=True)
pdf = canvas.Canvas(str(DEST), pagesize=(W, H), pageCompression=1, invariant=1)
pdf.setTitle("SOULS BOSS | User Guide")
pdf.setAuthor("Ahmed Aljaradi")
pdf.setSubject("Gameplay, controls, adaptive learning, evaluation, and installation")


def text(x, y, value, size=11, face="Helvetica", color=PAPER):
    pdf.setFont(face, size)
    pdf.setFillColor(HexColor(color))
    pdf.drawString(x, y, value)


def line(x, y, end, color=EDGE):
    pdf.setStrokeColor(HexColor(color))
    pdf.setLineWidth(.55)
    pdf.line(x, y, end, y)


def block(x, y, value, width=RIGHT - LEFT, size=11, leading=17, color=MUTED):
    for row in simpleSplit(value, "Helvetica", size, width):
        text(x, y, row, size, color=color)
        y -= leading
    return y


def section(y, name):
    text(LEFT, y, name, 22, "Times-Roman")
    return y - 24


def link(x, y, label, url, size=11):
    text(x, y, label, size, "Helvetica-Bold", GOLD)
    pdf.linkURL(url, (x, y - 3, x + stringWidth(label, "Helvetica-Bold", size), y + size), relative=0)


def chrome(page, label):
    pdf.setFillColor(HexColor(INK))
    pdf.rect(0, 0, W, H, stroke=0, fill=1)
    pdf.setStrokeColor(HexColor(EDGE))
    pdf.rect(19, 19, W - 38, H - 38, stroke=1, fill=0)
    line(LEFT, 725, RIGHT)
    line(LEFT, 65, RIGHT)
    text(LEFT, 742, "SOULS BOSS", 12, "Times-Roman", GOLD)
    text(436, 742, label, 9.5, "Helvetica", MUTED)
    text(LEFT, 44, "Ahmed Aljaradi", 10, color=MUTED)
    text(545, 44, f"0{page} / 03", 9, color=GOLD)


chrome(1, "PLAYER GUIDE")
text(LEFT, 675, "THE HOLLOW SOVEREIGN", 10, "Helvetica-Bold", GOLD)
text(LEFT - 4, 596, "SOULS BOSS", 76, "Times-Roman")
text(LEFT, 560, "Every victory makes you stronger.", 19, "Times-Italic", GOLD)
text(LEFT, 536, "Every battle teaches your enemy.", 19, "Times-Italic", GOLD)
photograph = BytesIO()
with Image.open(ROOT / "output/playwright/arena.png") as source:
    source.convert("RGB").save(photograph, format="JPEG", quality=92, optimize=True)
photograph.seek(0)
image = ImageReader(photograph)
iw, ih = image.getSize()
view_width = RIGHT - LEFT
view_height = view_width * ih / iw
pdf.drawImage(image, LEFT, 179, width=view_width, height=view_height)
pdf.setStrokeColor(HexColor(EDGE))
pdf.rect(LEFT, 179, view_width, view_height, stroke=1, fill=0)
text(LEFT, 161, "The Wanderer duels the Hollow Sovereign in the ruined cathedral.", 9, color=MUTED)
link(LEFT, 116, "PLAY SOULS BOSS", PLAY)
link(260, 116, "VIEW THE SOURCE", REPO)
pdf.showPage()

chrome(2, "PLAY AND INSTALL")
text(LEFT, 672, "Enter the cathedral", 47, "Times-Roman")
block(LEFT, 635, "Read the Sovereign's wind-up, evade the strike, and punish the recovery. Three healing charges and a shared stamina pool reward patient timing.")
y = section(567, "Controls")
keys = [
    ("A / D", "Move"), ("Space", "Jump and double jump"),
    ("J / Left mouse", "Light attack and three-hit combo"), ("K", "Heavy attack"),
    ("Left Shift", "Directional dash"), ("L / Right mouse", "Hold to block. Tap just before impact to parry."),
    ("Q", "Heal when injured"), ("Escape / ? / R", "Pause / show controls / retry after defeat"),
]
for key, action in keys:
    text(LEFT, y, key, 10.5, "Helvetica-Bold", GOLD)
    text(202, y, action, 10.5)
    line(LEFT, y - 7, RIGHT)
    y -= 24

y = section(336, "Parry, posture, and platforms")
y = block(LEFT, y, "A perfect parry prevents the hit, deals 14 boss HP damage, and builds 38 posture. When posture breaks, attack at close range for one critical counter. Evade dashed amber hazards. Burning Sword and Flame Counter can still be parried.")
y = block(LEFT, y - 7, "Hold Space to jump higher, and tap again to double jump. Press Down + Space to drop through a platform. Aim an aerial strike with Up or Down. Jump to a platform during Hellfire Floor.")
y = section(175, "Local installation")
block(LEFT, y, "Open the latest game on GitHub Pages or run npm start from a checkout with Node.js 22 or newer. For offline play, extract the earlier v1.1.0 ZIP and open PLAY.html.")
link(LEFT, 88, "OPEN GITHUB REPOSITORY", REPO, 9.5)
pdf.showPage()

chrome(3, "RESEARCH")
text(LEFT, 671, "A boss that learns", 47, "Times-Roman")
y = block(LEFT, 637, "A contextual epsilon-greedy bandit selects among the tactics available at the current range and phase. It scores each tactic using observed attacks, dodges, jumps, guards, movement, distance, reaction timing, and healing. It also observes platform use, airborne time, ground time, and repeated attacks. It explores on 16 percent of decisions.")
y = block(LEFT, y - 10, "After a tactic, the model updates its weights using a reward from actual damage dealt minus 0.72 times damage received, with a small penalty on whiffs. The reward is bounded to [-1, 1]. Settings can reset the local model.")

text(LEFT, 490, "Seeded benchmark", 25, "Times-Roman")
protocol = DATA["protocol"]
block(LEFT, 464, f"{protocol['seeds']} seeds, {protocol['rounds']} bouts per seed and style, and five scripted opponents. All policies ran at level {protocol['level']} under the same 60 Hz combat rules and {protocol['limit']}-second simulated bout cap.")
cols = [LEFT, 150, 238, 332, 435]
for x, label in zip(cols, ["Policy", "Boss wins", "Player wins", "Boss win rate", "Mean time"]):
    text(x, 403, label, 10, "Helvetica-Bold", GOLD)
line(LEFT, 392, RIGHT)
for i, policy in enumerate(("fixed", "random", "adaptive")):
    stats = DATA["results"][policy]["all"]
    y = 372 - i * 24
    values = [policy.capitalize(), f"{stats['bossWins']} / {stats['n']}",
              f"{stats['playerWins']} / {stats['n']}", f"{100*stats['bossWins']/stats['n']:.1f}%",
              f"{stats['duration']:.1f} s"]
    for x, value in zip(cols, values):
        text(x, y, value, 10.5)
    line(LEFT, y - 9, RIGHT)
adaptive = DATA["results"]["adaptive"]
switch = adaptive["styles"]["switching"]
fixed_switch = DATA["results"]["fixed"]["styles"]["switching"]["bossWins"]
random_switch = DATA["results"]["random"]["styles"]["switching"]["bossWins"]
block(LEFT, 285, f"The adaptive boss made {adaptive['all']['updates']:,} updates and won most often overall. Against the switching opponent, it won {switch['bossWins']}/{switch['n']}, compared with fixed ({fixed_switch}/96) and random ({random_switch}/96). All bouts resolved before the time limit.")
text(LEFT, 211, "Interpreting the measurements", 22, "Times-Roman")
block(LEFT, 187, "The benchmark ranks these policies against scripted agents in one arena. It does not establish how human players will fare. In the Research Lab, compare the reward curve and sample counts after a style switch. The local view only includes completed human fights on this device.")
link(LEFT, 102, "REPRODUCE THE EXPERIMENT", REPO + "/blob/main/docs/RESEARCH.md", 9.5)
pdf.showPage()
pdf.save()
print(DEST)
