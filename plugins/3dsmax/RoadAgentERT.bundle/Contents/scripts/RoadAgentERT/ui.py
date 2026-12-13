"""The Road Agent ERT window (Qt), docked in 3ds Max.

The floors stack as they stand in the building: the top floor first, the ground floor last, just
above the footer. Each floor opens to its three groups (Objects, Walls, Interiors), each filled
from the viewport selection (and Movable: objects that can be picked up in Road Agent). Bake floor / Bake all ask which maps to bake, then bake; Download
saves the floor's .ert file for Road Agent's Baked ERT section.

host: an object with the methods of max_host.MaxHost (a stand-in is used for previews and tests).
"""
import inspect
import os
import shutil
import time

try:
    from PySide6 import QtCore, QtGui, QtWidgets
except ImportError:  # 3ds Max 2022-2024
    from PySide2 import QtCore, QtGui, QtWidgets

from .model import DETAIL, GROUP_LABELS, GROUPS, MAX_FLOORS, QUALITY, Project, duplicate_names, map_size
from .renderers import LEGACY, MAP_HINTS, MAP_LABELS, MAPS, needs

MAIN_MAPS = ('light', 'ambient_occlusion')
MATERIAL_MAPS = tuple(m for m in MAPS if m not in MAIN_MAPS and m not in LEGACY)

Qt = QtCore.Qt
HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(os.path.dirname(os.path.dirname(HERE)), 'fonts')

# Road Agent's family colours on 3ds Max's own dark neutrals
C = {
    'ground': '#363636', 'surface': '#3e3e3e', 'raised': '#484848', 'field': '#2a2a2a', 'line': '#565656', 'line_soft': '#444444',
    'ink': '#e8e8ec', 'muted': '#a9abb3', 'faint': '#8d8f98',
    'indigo': '#6366f1', 'indigo_ink': '#a5b4fc', 'focus': '#818cf8', 'cyan': '#22d3ee', 'coral': '#f87171', 'amber': '#fbbf24',
    'coral_text': '#fca5a5',      # coral words: 4.5:1 or more on the cards (the marker keeps #f87171)
    'amber_line': '#8e732d',      # amber 55 % towards the ground (as guard_contrast derives it)
}
TEXT_ON = {   # each colour used for words, and the surfaces it is drawn on
    'ink': ('ground', 'surface', 'raised', 'field'), 'muted': ('ground', 'surface', 'field'),
    'indigo_ink': ('ground', 'surface'), 'amber': ('ground', 'surface'), 'coral_text': ('ground', 'surface'),
}


def luminance(colour):
    c = QtGui.QColor(colour)
    channel = lambda v: v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    return .2126 * channel(c.redF()) + .7152 * channel(c.greenF()) + .0722 * channel(c.blueF())


def contrast(a, b):
    la, lb = sorted((luminance(a), luminance(b)))
    return (lb + .05) / (la + .05)


def legible(colour, grounds, target=4.5):
    """The colour, stepped towards white (on dark grounds) or black (on light ones) until it reads at
    target:1 or more on every ground it is drawn on."""
    c = QtGui.QColor(colour)
    dark = luminance(grounds[0]) < .18
    goal = QtGui.QColor('#ffffff' if dark else '#000000')
    for k in range(0, 101, 2):
        candidate = mix(c, goal, k / 100.0)
        if min(contrast(candidate, g) for g in grounds) >= target:
            return candidate
    return goal.name()


def guard_contrast():
    """Every word colour at 4.5:1 or more on its surfaces, whatever palette 3ds Max hands over."""
    for key, grounds in TEXT_ON.items():
        C[key] = legible(C[key], [C[g] for g in grounds])
    C['amber_line'] = mix(QtGui.QColor(C['amber']), QtGui.QColor(C['ground']), .55)


def mix(a, b, k):
    """a blended k of the way towards b (secondary text: the ink faded towards the ground)."""
    return QtGui.QColor(int(a.red() + (b.red() - a.red()) * k), int(a.green() + (b.green() - a.green()) * k), int(a.blue() + (b.blue() - a.blue()) * k)).name()


def adopt_host_palette(palette):
    """The neutrals from 3ds Max's own palette (its dark or light theme); the Road Agent accents stay."""
    window = palette.color(QtGui.QPalette.Window)
    base = palette.color(QtGui.QPalette.Base)
    text = palette.color(QtGui.QPalette.WindowText)
    dark = window.lightnessF() < .5
    step = lambda c, k: c.lighter(int(100 + k)) if dark else QtGui.QColor(mix(c, QtGui.QColor('#ffffff'), k / 160.0))
    C.update(ground=window.name(), surface=step(window, 12).name(), raised=step(window, 28).name(), field=base.name(),
             line=(step(window, 52) if dark else window.darker(135)).name(), line_soft=(step(window, 26) if dark else window.darker(115)).name(), ink=text.name(),
             muted=mix(text, window, .38), faint=mix(text, window, .55))
    if not dark:
        # a light theme: the accents' darker steps (the guard below takes them further where needed)
        C.update(indigo_ink='#4338ca', focus='#4f46e5', cyan='#0e7490', coral='#dc2626', coral_text='#b91c1c', amber='#b45309')
    guard_contrast()


GRADIENT = 'qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 #4f46e5, stop:0.55 #2563eb, stop:1 #0e7490)'
GRADIENT_HOVER = 'qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 #5b52f0, stop:0.55 #3170f0, stop:1 #13859f)'
FAMILY = 'IBM Plex Sans'

STYLE = """
#ertRoot, #ertDialog { background: %(ground)s; }
QLabel, QCheckBox, QSpinBox, QLineEdit { color: %(ink)s; }
#ertRoot QScrollArea, #ertRoot #stack { background: transparent; border: none; }
#ertTitle { font-size: 13px; font-weight: 600; }
#ertRenderer { color: %(muted)s; font-size: 11px; padding: 2px 8px; border: 1px solid %(line)s; border-radius: 9px; }
#ertRenderer[warn="true"] { color: %(amber)s; border-color: %(amber_line)s; }
#muted, QLabel[role="muted"] { color: %(muted)s; font-size: 11px; }
QLabel[role="label"] { color: %(muted)s; }
#floorName { font-size: 12px; font-weight: 500; }
#floorMeta { color: %(muted)s; font-size: 11px; }
#floorMeta[state="baking"] { color: %(indigo_ink)s; }
#floorMeta[state="baked"] { color: %(ink)s; }
#floorMeta[state="failed"] { color: %(coral_text)s; }
#floorWarn { color: %(amber)s; font-size: 11px; }
#floorCard { background: %(surface)s; border: 1px solid %(line_soft)s; border-radius: 8px; }
#floorCard[open="true"] { border-color: %(line)s; }
#groupRow { background: transparent; border-top: 1px solid %(line_soft)s; }
#groupName { font-weight: 500; }
#objectRow QLabel { color: %(muted)s; font-size: 11px; }
QPushButton { background: %(raised)s; border: 1px solid %(line)s; border-radius: 6px; padding: 4px 10px; min-height: 18px; color: %(ink)s; }
QPushButton:hover { border-color: %(indigo_ink)s; }
QPushButton:pressed { background: %(field)s; }
QPushButton:focus { outline: none; border: 2px solid %(focus)s; padding: 3px 9px; }
QPushButton:disabled { color: %(faint)s; background: %(surface)s; border: 1px solid %(line_soft)s; }
QPushButton[kind="primary"] { background: %(gradient)s; border: 1px solid #4f46e5; color: white; font-weight: 600; padding: 6px 16px; }
QPushButton[kind="primary"]:hover { background: %(gradient_hover)s; }
QPushButton[kind="primary"]:disabled { background: %(surface)s; border: 1px solid %(line_soft)s; color: %(faint)s; }
QPushButton[kind="primary"][waiting="true"]:disabled { background: rgba(99,102,241,.12); border: 1px solid %(indigo_ink)s; color: %(indigo_ink)s; }
QPushButton[kind="small"] { padding: 2px 8px; font-size: 11px; min-height: 16px; }
QPushButton[kind="small"]:focus { padding: 1px 7px; }
QToolButton { background: transparent; border: 1px solid transparent; border-radius: 6px; padding: 2px; }
QToolButton:hover { background: %(raised)s; border-color: %(line)s; }
QToolButton:focus { border: 2px solid %(focus)s; }
QToolButton:disabled { background: transparent; }
QPushButton[seg="true"] { border-radius: 0; padding: 4px 12px; background: %(field)s; color: %(muted)s; }
QPushButton[seg="true"]:checked { background: %(raised)s; color: %(ink)s; border-color: %(indigo_ink)s; }
QPushButton[seg="first"] { border-top-right-radius: 0; border-bottom-right-radius: 0; }
#rename { background: %(field)s; border: 1px solid %(focus)s; border-radius: 4px; padding: 1px 4px; selection-background-color: %(indigo)s; }
QCheckBox { spacing: 8px; }
QCheckBox::indicator { width: 14px; height: 14px; border: 1px solid %(line)s; border-radius: 4px; background: %(field)s; }
QCheckBox::indicator:hover { border-color: %(indigo_ink)s; }
QCheckBox::indicator:checked { background: %(indigo)s; border-color: %(indigo)s; image: url(%(check)s); }
QCheckBox::indicator:disabled { background: %(surface)s; border-color: %(line_soft)s; }
QCheckBox:disabled { color: %(faint)s; }
QCheckBox:focus { outline: none; }
QScrollBar:vertical { background: transparent; width: 8px; margin: 2px; }
QScrollBar::handle:vertical { background: %(line)s; border-radius: 3px; min-height: 24px; }
QScrollBar::handle:vertical:hover { background: %(faint)s; }
QScrollBar::add-line, QScrollBar::sub-line, QScrollBar::add-page, QScrollBar::sub-page { background: none; height: 0; }
QToolTip { background: %(field)s; color: %(ink)s; border: 1px solid %(line)s; border-radius: 6px; padding: 6px 8px; font-size: 11px; }
#ertDialog { background: %(ground)s; }
#mapRow { border-bottom: 1px solid %(line_soft)s; }
#mapHint { color: %(muted)s; font-size: 11px; }
#mapHint[blocked="true"] { color: %(amber)s; }
#scanWarn { color: %(amber)s; font-size: 11px; }
#scanText { color: %(muted)s; font-size: 11px; }
#footer { border-top: 1px solid %(line_soft)s; }
#progressText { color: %(indigo_ink)s; font-size: 11px; }
#statusText { color: %(muted)s; font-size: 11px; }
#statusText[bad="true"] { color: %(coral_text)s; }
#statusText[warn="true"] { color: %(amber)s; }
"""


def load_fonts():
    """IBM Plex Sans, shipped with the plugin (the Road Agent family's face)."""
    if not os.path.isdir(FONTS):
        return
    db = QtGui.QFontDatabase
    for name in sorted(os.listdir(FONTS)):
        if name.lower().endswith('.ttf'):
            db.addApplicationFont(os.path.join(FONTS, name))


# ------------------------------------------------------------ drawn icons (one stroke, 1.6 px)
def _pixmap(size, draw, colour):
    ratio = 2.0
    pm = QtGui.QPixmap(int(size * ratio), int(size * ratio))
    pm.fill(Qt.transparent)
    pm.setDevicePixelRatio(ratio)
    p = QtGui.QPainter(pm)
    p.setRenderHint(QtGui.QPainter.Antialiasing)
    pen = QtGui.QPen(QtGui.QColor(colour), 1.6, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin)
    p.setPen(pen)
    p.setBrush(Qt.NoBrush)
    draw(p, size)
    p.end()
    return pm


def icon(kind, colour=None, size=16, disabled=None):
    def draw(p, s):
        if kind == 'chevron-right':
            p.drawPolyline(QtGui.QPolygonF([QtCore.QPointF(s * .40, s * .28), QtCore.QPointF(s * .64, s * .5), QtCore.QPointF(s * .40, s * .72)]))
        elif kind == 'chevron-down':
            p.drawPolyline(QtGui.QPolygonF([QtCore.QPointF(s * .28, s * .40), QtCore.QPointF(s * .5, s * .64), QtCore.QPointF(s * .72, s * .40)]))
        elif kind == 'plus':
            p.drawLine(QtCore.QPointF(s * .5, s * .26), QtCore.QPointF(s * .5, s * .74))
            p.drawLine(QtCore.QPointF(s * .26, s * .5), QtCore.QPointF(s * .74, s * .5))
        elif kind == 'minus':
            p.drawLine(QtCore.QPointF(s * .26, s * .5), QtCore.QPointF(s * .74, s * .5))
        elif kind == 'download':
            p.drawLine(QtCore.QPointF(s * .5, s * .18), QtCore.QPointF(s * .5, s * .62))
            p.drawPolyline(QtGui.QPolygonF([QtCore.QPointF(s * .30, s * .44), QtCore.QPointF(s * .5, s * .64), QtCore.QPointF(s * .70, s * .44)]))
            p.drawPolyline(QtGui.QPolygonF([QtCore.QPointF(s * .2, s * .66), QtCore.QPointF(s * .2, s * .8), QtCore.QPointF(s * .8, s * .8), QtCore.QPointF(s * .8, s * .66)]))
        elif kind == 'close':
            p.drawLine(QtCore.QPointF(s * .32, s * .32), QtCore.QPointF(s * .68, s * .68))
            p.drawLine(QtCore.QPointF(s * .68, s * .32), QtCore.QPointF(s * .32, s * .68))
        elif kind == 'check':
            pen = p.pen(); pen.setWidthF(2.0); p.setPen(pen)
            p.drawPolyline(QtGui.QPolygonF([QtCore.QPointF(s * .24, s * .52), QtCore.QPointF(s * .43, s * .70), QtCore.QPointF(s * .76, s * .32)]))
        elif kind == 'select':   # a pointer: select in the viewport
            p.drawPolygon(QtGui.QPolygonF([QtCore.QPointF(s * .28, s * .18), QtCore.QPointF(s * .28, s * .80), QtCore.QPointF(s * .44, s * .64),
                                           QtCore.QPointF(s * .56, s * .86), QtCore.QPointF(s * .66, s * .81), QtCore.QPointF(s * .55, s * .59), QtCore.QPointF(s * .76, s * .58)]))
    ic = QtGui.QIcon()
    ic.addPixmap(_pixmap(size, draw, colour or C['ink']), QtGui.QIcon.Normal)
    ic.addPixmap(_pixmap(size, draw, disabled or C['faint']), QtGui.QIcon.Disabled)
    return ic


def check_image():
    """The tick inside a checked box, as a file Qt's style sheet can use."""
    import tempfile
    path = os.path.join(tempfile.gettempdir(), 'RoadAgentERT-check.png')
    if not os.path.exists(path):
        try:
            icon('check', '#ffffff', 14).pixmap(28, 28).save(path)
        except Exception:
            return ''
    return path.replace('\\', '/')


def stylesheet():
    return STYLE % dict(C, gradient=GRADIENT, gradient_hover=GRADIENT_HOVER, family=FAMILY, check=check_image())


def theme(widget):
    """The window's face and colours: IBM Plex Sans 12 px, ink on 3ds Max's dark neutrals."""
    font = QtGui.QFont(FAMILY)
    font.setPixelSize(12)
    font.setStyleStrategy(QtGui.QFont.PreferAntialias)
    widget.setFont(font)
    palette = widget.palette()
    for role in (QtGui.QPalette.WindowText, QtGui.QPalette.Text, QtGui.QPalette.ButtonText):
        palette.setColor(role, QtGui.QColor(C['ink']))
    palette.setColor(QtGui.QPalette.Window, QtGui.QColor(C['ground']))
    palette.setColor(QtGui.QPalette.Base, QtGui.QColor(C['field']))
    palette.setColor(QtGui.QPalette.Highlight, QtGui.QColor(C['indigo']))
    palette.setColor(QtGui.QPalette.HighlightedText, QtGui.QColor('#ffffff'))
    palette.setColor(QtGui.QPalette.ToolTipBase, QtGui.QColor(C['field']))
    palette.setColor(QtGui.QPalette.ToolTipText, QtGui.QColor(C['ink']))
    widget.setPalette(palette)
    widget.setStyleSheet(stylesheet())


def tool(kind, tip, colour=None, size=16):
    b = QtWidgets.QToolButton()
    b.setIcon(icon(kind, colour))
    b.setIconSize(QtCore.QSize(size, size))
    b.setToolTip(tip)
    b.setAccessibleName(tip)
    b.setCursor(Qt.PointingHandCursor)
    b.setFixedSize(size + 10, size + 10)
    return b


def button(text, kind=None, tip=''):
    b = QtWidgets.QPushButton(text)
    if kind:
        b.setProperty('kind', kind)
    if tip:
        b.setToolTip(tip)
    b.setCursor(Qt.PointingHandCursor)
    return b


def label(text, name=None, role=None):
    w = QtWidgets.QLabel(text)
    if name:
        w.setObjectName(name)
    if role:
        w.setProperty('role', role)
    return w


def gone(widget):
    widget.hide()
    widget.setParent(None)
    widget.deleteLater()


def shrinkable(widget):
    """A label that gives way when the panel is narrow (its full text in the tooltip)."""
    widget.setMinimumWidth(1)
    widget.setSizePolicy(QtWidgets.QSizePolicy.Ignored, QtWidgets.QSizePolicy.Preferred)
    return widget


def restyle(widget):
    try:
        s = widget.style()
        if s is not None:
            s.unpolish(widget)
        s = widget.style()
        if s is not None:
            s.polish(widget)
    except RuntimeError:
        widget.setStyleSheet(widget.styleSheet())
    widget.update()


def when(stamp):
    return time.strftime('%H:%M', time.localtime(stamp)) if time.localtime(stamp)[:3] == time.localtime()[:3] else time.strftime('%d %b %H:%M', time.localtime(stamp))


# ------------------------------------------------------------ the floor stepper
class Stepper(QtWidgets.QWidget):
    changed = QtCore.Signal(int)

    def __init__(self, value=1, low=1, high=MAX_FLOORS):
        super().__init__()
        self.low, self.high = low, high
        lay = QtWidgets.QHBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(4)
        self.minus = tool('minus', 'One floor less (from the top)')
        self.plus = tool('plus', 'One floor more (on top)')
        self.field = QtWidgets.QLineEdit(str(value))
        self.field.setValidator(QtGui.QIntValidator(low, high, self.field))
        self.field.setAlignment(Qt.AlignCenter)
        self.field.setFixedWidth(48)
        self.field.setAccessibleName('Number of floors')
        self.field.setStyleSheet('QLineEdit { background: %(field)s; color: %(ink)s; border: 1px solid %(line)s; border-radius: 6px; padding: 3px; } QLineEdit:focus { border: 2px solid %(focus)s; padding: 2px; }' % C)
        lay.addWidget(self.minus)
        lay.addWidget(self.field)
        lay.addWidget(self.plus)
        self.minus.clicked.connect(lambda: self.set(self.value() - 1))
        self.plus.clicked.connect(lambda: self.set(self.value() + 1))
        self.field.editingFinished.connect(lambda: self.set(self.value()))
        self._sync()

    def set(self, value, emit=True):
        value = max(self.low, min(self.high, value))
        self.field.setText(str(value))
        self._sync()
        if emit:
            self.changed.emit(value)

    def value(self):
        try:
            return max(self.low, min(self.high, int(self.field.text())))
        except ValueError:
            return self.low

    def _sync(self):
        self.minus.setEnabled(self.value() > self.low)
        self.plus.setEnabled(self.value() < self.high)


# ------------------------------------------------------------ the elevation rail
GUTTER = 28


class SectionStack(QtWidgets.QWidget):
    """The floors and the building's section line beside them: one line from the top floor's level
    marker (the architect's datum: a small triangle on a short line) down past every floor to the
    hatched ground under the ground floor. While a floor bakes, its piece of the line (from its
    marker to the floor below) fills with the bake's gradient."""

    def __init__(self, window):
        super().__init__()
        self.window = window
        self.setObjectName('stack')

    def paintEvent(self, _):
        cards = [c for c in self.window.cards if c.isVisible()]
        if not cards:
            return
        p = QtGui.QPainter(self)
        p.setRenderHint(QtGui.QPainter.Antialiasing)
        x = GUTTER / 2.0
        marks = [c.y() + c.head_centre() for c in cards]
        ground = cards[-1].geometry().bottom() + 8.0
        p.setPen(QtGui.QPen(QtGui.QColor(C['line']), 1.4))
        p.drawLine(QtCore.QPointF(x, marks[0]), QtCore.QPointF(x, ground))
        for i, card in enumerate(cards):
            f = card.floor
            if f.state != 'baking':
                continue
            below = marks[i + 1] if i + 1 < len(marks) else ground
            grad = QtGui.QLinearGradient(0, marks[i], 0, below)
            grad.setColorAt(0, QtGui.QColor('#4f46e5'))
            grad.setColorAt(.55, QtGui.QColor('#2563eb'))
            grad.setColorAt(1, QtGui.QColor('#0e7490'))
            p.setPen(QtGui.QPen(QtGui.QBrush(grad), 2.6, Qt.SolidLine, Qt.RoundCap))
            p.drawLine(QtCore.QPointF(x, marks[i]), QtCore.QPointF(x, marks[i] + (below - marks[i]) * max(.04, f.progress)))
        # the ground: a line with the section's hatching under it
        p.setPen(QtGui.QPen(QtGui.QColor(C['muted']), 1.4))
        p.drawLine(QtCore.QPointF(x - 10, ground), QtCore.QPointF(x + 10, ground))
        p.setPen(QtGui.QPen(QtGui.QColor(C['line']), 1.0))
        for k in range(5):
            hx = x - 9 + k * 4.5
            p.drawLine(QtCore.QPointF(hx, ground + 1), QtCore.QPointF(hx - 3.5, ground + 5))
        for y, card in zip(marks, cards):
            state = card.floor.state
            stopped = state == 'failed' and card.floor.message == 'stopped'
            colour = C['faint'] if stopped or state == 'empty' else {'baked': C['cyan'], 'failed': C['coral'], 'baking': C['indigo_ink']}.get(state, C['indigo_ink'])
            p.setPen(QtGui.QPen(QtGui.QColor(colour), 1.4))
            p.drawLine(QtCore.QPointF(x - 7, y), QtCore.QPointF(x + 7, y))
            p.setBrush(QtGui.QColor(colour) if state in ('baked', 'baking') else QtGui.QColor(C['ground']))
            p.drawPolygon(QtGui.QPolygonF([QtCore.QPointF(x - 4.5, y - 7), QtCore.QPointF(x + 4.5, y - 7), QtCore.QPointF(x, y - .8)]))
        p.end()


# ------------------------------------------------------------ one floor
class GroupRow(QtWidgets.QWidget):
    def __init__(self, card, group):
        super().__init__()
        self.card, self.group = card, group
        self.setObjectName('groupRow')
        self.setAttribute(Qt.WA_StyledBackground, True)
        outer = QtWidgets.QVBoxLayout(self)
        outer.setContentsMargins(0, 6, 0, 4)
        outer.setSpacing(2)
        row = QtWidgets.QHBoxLayout()
        row.setSpacing(6)
        self.toggle = tool('chevron-right', 'Show the objects of ' + GROUP_LABELS[group], C['muted'], 12)
        self.toggle.setFixedSize(20, 20)
        self.name = label(GROUP_LABELS[group], 'groupName')
        self.count = label('', 'muted')
        self.add = button('Add selected', 'small', 'Add the objects selected in the viewport to %s of this floor. An object is in one place only: added here, it leaves any other group or floor.' % GROUP_LABELS[group]
                          + (' Movable objects are baked apart: the room without their shadow, and each one with a soft shadow of its own that moves with it in Road Agent.' if group == 'movables' else ''))
        self.add.setAccessibleName('Add selected to ' + GROUP_LABELS[group])
        row.addWidget(self.toggle)
        row.addWidget(self.name)
        row.addWidget(self.count)
        row.addStretch(1)
        row.addWidget(self.add)
        outer.addLayout(row)
        self.list = QtWidgets.QWidget()
        self.list_layout = QtWidgets.QVBoxLayout(self.list)
        self.list_layout.setContentsMargins(26, 0, 0, 2)
        self.list_layout.setSpacing(0)
        self.list.hidden_by_user = True
        self.list.setVisible(False)
        outer.addWidget(self.list)
        self.toggle.clicked.connect(self.flip)
        self.add.clicked.connect(lambda: card.window.add_selected(card.floor, group))

    def flip(self):
        show = not self.list.isVisible()
        self.list.setVisible(show)
        self.toggle.setIcon(icon('chevron-down' if show else 'chevron-right', C['muted']))

    def refresh(self):
        refs = self.card.floor.groups[self.group]
        self.count.setText(str(len(refs)) if refs else 'empty')
        self.toggle.setEnabled(bool(refs))
        if not refs and self.list.isVisible():
            self.flip()
        while self.list_layout.count():
            item = self.list_layout.takeAt(0)
            if item.widget():
                gone(item.widget())
        for ref in refs[:400]:
            line = QtWidgets.QWidget()
            line.setObjectName('objectRow')
            lay = QtWidgets.QHBoxLayout(line)
            lay.setContentsMargins(0, 0, 0, 0)
            lay.setSpacing(4)
            name = shrinkable(label(ref.name))
            twice = sum(1 for _, r in self.card.floor.objects() if r.name == ref.name) > 1
            name.setToolTip(ref.name + (' · this name is used twice on this floor; Road Agent finds objects by name, so rename one in 3ds Max' if twice else ''))
            if twice:
                name.setStyleSheet('color: %s;' % C['amber'])
            lay.addWidget(name, 1)
            pick = tool('select', 'Select %s in the viewport' % ref.name, C['muted'], 12)
            drop = tool('close', 'Take %s off this floor (it stays in the scene)' % ref.name, C['muted'], 12)
            for b in (pick, drop):
                b.setFixedSize(20, 20)
                lay.addWidget(b)
            pick.clicked.connect(lambda _=False, r=ref: self.card.window.host.select([r]))
            drop.clicked.connect(lambda _=False, r=ref: self.card.window.remove(self.card.floor, self.group, r))
            self.list_layout.addWidget(line)
        if len(refs) > 400:
            self.list_layout.addWidget(label('and %d more' % (len(refs) - 400), role='muted'))


class FloorCard(QtWidgets.QFrame):
    def __init__(self, window, floor, is_top):
        super().__init__()
        self.window, self.floor, self.is_top = window, floor, is_top
        self.setObjectName('floorCard')
        lay = QtWidgets.QHBoxLayout(self)
        lay.setContentsMargins(6, 0, 8, 0)
        lay.setSpacing(0)
        col = QtWidgets.QVBoxLayout()
        col.setContentsMargins(0, 0, 0, 0)
        col.setSpacing(0)
        lay.addLayout(col, 1)
        head = QtWidgets.QHBoxLayout()
        head.setContentsMargins(0, 6, 0, 6)
        head.setSpacing(6)
        self.toggle = tool('chevron-right', 'Open ' + floor.name, C['muted'], 14)
        self.toggle.setFixedSize(22, 22)
        titles = QtWidgets.QVBoxLayout()
        titles.setSpacing(1)
        self.name = label(floor.name, 'floorName')
        self.name.setToolTip('Double-click to rename')
        self.edit = QtWidgets.QLineEdit()
        self.edit.setVisible(False)
        self.edit.setAccessibleName('Floor name')
        self.edit.setObjectName('rename')
        self.meta = label('', 'floorMeta')
        shrinkable(self.name)
        shrinkable(self.meta)
        self.warn = label('', 'floorWarn')
        self.warn.setVisible(False)
        titles.addWidget(self.name)
        titles.addWidget(self.edit)
        titles.addWidget(self.meta)
        titles.addWidget(self.warn)
        self.bake = button('Bake floor', 'small')
        self.download = tool('download', 'Download this floor\'s .ert file', C['indigo_ink'])
        head.addWidget(self.toggle)
        head.addLayout(titles, 1)
        head.addWidget(self.bake)
        head.addWidget(self.download)
        col.addLayout(head)
        self.body = QtWidgets.QWidget()
        body = QtWidgets.QVBoxLayout(self.body)
        body.setContentsMargins(0, 0, 0, 6)
        body.setSpacing(0)
        self.groups = [GroupRow(self, g) for g in GROUPS]
        for g in self.groups:
            body.addWidget(g)
        self.body.setVisible(False)
        col.addWidget(self.body)
        self.toggle.clicked.connect(self.flip)
        self.bake.clicked.connect(lambda: window.bake([self.floor]))
        self.download.clicked.connect(lambda: window.download(self.floor))
        self.name.mouseDoubleClickEvent = lambda e: self.rename()
        self.edit.editingFinished.connect(self.renamed)
        self.refresh()

    def head_centre(self):
        return self.toggle.mapTo(self, QtCore.QPoint(0, self.toggle.height() // 2)).y()

    def flip(self, show=None):
        show = (not self.body.isVisible()) if show is None else show
        self.body.setVisible(show)
        self.toggle.setIcon(icon('chevron-down' if show else 'chevron-right', C['muted']))
        self.toggle.setToolTip(('Close ' if show else 'Open ') + self.floor.name)
        self.setProperty('open', 'true' if show else 'false')
        restyle(self)

    def rename(self):
        self.edit.setText(self.floor.name)
        self.name.setVisible(False)
        self.edit.setVisible(True)
        self.edit.setFocus()
        self.edit.selectAll()

    def renamed(self):
        text = self.edit.text().strip()
        if text and text != self.floor.name:
            self.floor.name = text[:100]
            self.floor.stale()
            self.window.save()
        self.edit.setVisible(False)
        self.name.setVisible(True)
        self.refresh()

    def refresh(self):
        f = self.floor
        self.name.setText(f.name)
        count = f.count
        objects = '%d object%s' % (count, '' if count == 1 else 's') if count else 'No objects yet'
        state = f.state
        stopped = state == 'failed' and f.message == 'stopped'
        text = {
            'empty': objects,
            'ready': objects + ' · Not baked',
            'baking': f.message or 'Baking…',
            'baked': objects + ' · Baked ' + when(f.baked_at) if f.baked_at else objects + ' · Baked',
            'failed': objects + (' · Stopped' if stopped else ' · Bake failed'),
        }[state]
        self.meta.setText(text)
        self.meta.setToolTip(f.message if state == 'failed' and not stopped else text)
        self.meta.setProperty('state', 'ready' if stopped else state)
        restyle(self.meta)
        dups = duplicate_names(self.window.project).get(f.number)
        self.warn.setVisible(bool(dups) and state != 'baking')
        if dups:
            self.warn.setText('%d duplicate name%s' % (len(dups), '' if len(dups) == 1 else 's'))
            self.warn.setToolTip('Road Agent finds each object by its name, so each name must be used once on a floor. Rename in 3ds Max: ' + ', '.join(dups[:12]))
        busy = self.window.busy
        blocked = self.window.blocked
        self.bake.setEnabled(count > 0 and not busy and not blocked)
        self.bake.setToolTip(blocked or ('Add objects to this floor first' if not count else 'Bake the light on this floor\'s objects (you choose the maps first)'))
        self.download.setEnabled(state == 'baked' and not busy)
        self.download.setToolTip('Download this floor\'s .ert file' if state == 'baked' else 'Bake this floor first, then download its .ert file')
        for g in self.groups:
            g.refresh()
            g.add.setEnabled(not busy)
        self.window.stack.update()


# ------------------------------------------------------------ the bake options
class BakeDialog(QtWidgets.QDialog):
    WIDTH = 440

    def __init__(self, parent, host, floors, maps, detail, quality='good', background=True):
        super().__init__(parent)
        self.setObjectName('ertDialog')
        self.setWindowTitle('Bake maps')
        self.setAttribute(Qt.WA_StyledBackground, True)
        theme(self)
        self.setFixedWidth(self.WIDTH)
        fam, renderer = host.renderer()
        allowed = host.available_maps()
        lay = QtWidgets.QVBoxLayout(self)
        lay.setContentsMargins(16, 14, 16, 14)
        lay.setSpacing(10)
        title = label('Bake maps', 'ertTitle')
        what = floors[0].name if len(floors) == 1 else 'All %d floors with objects' % len(floors)
        objects = sum(f.count for f in floors)
        sub = label('%s · %s · %d object%s' % (renderer or 'Renderer', what, objects, '' if objects == 1 else 's'), 'muted')
        lay.addWidget(title)
        lay.addWidget(sub)
        self.checks = {}
        box = QtWidgets.QWidget()
        rows = QtWidgets.QVBoxLayout(box)
        rows.setContentsMargins(0, 4, 0, 0)
        rows.setSpacing(0)
        for kind in MAIN_MAPS:
            row = QtWidgets.QWidget()
            row.setObjectName('mapRow')
            row.setAttribute(Qt.WA_StyledBackground, True)
            r = QtWidgets.QVBoxLayout(row)
            r.setContentsMargins(0, 7, 0, 7)
            r.setSpacing(2)
            check = self._check(kind, allowed, fam, maps)
            reason = allowed.get(kind)
            hint = QtWidgets.QLabel(reason or MAP_HINTS[kind])
            hint.setObjectName('mapHint')
            hint.setProperty('blocked', 'true' if reason else 'false')
            hint.setWordWrap(True)
            hint.setContentsMargins(22, 0, 0, 0)
            hint.setFixedWidth(self.WIDTH - 32)
            hint.setMinimumHeight(hint.heightForWidth(self.WIDTH - 32) + 4)
            r.addWidget(check)
            r.addWidget(hint)
            rows.addWidget(row)
        for title_text, kinds in (('Material maps', MATERIAL_MAPS), ('Older maps (8 bit, lamps not switchable)', LEGACY)):
            rows.addSpacing(8)
            rows.addWidget(label(title_text, role='label'))
            grid = QtWidgets.QGridLayout()
            grid.setContentsMargins(0, 4, 0, 4)
            grid.setHorizontalSpacing(12)
            grid.setVerticalSpacing(4)
            for i, kind in enumerate(kinds):
                grid.addWidget(self._check(kind, allowed, fam, maps), i // 3, i % 3)
            rows.addLayout(grid)
        lay.addWidget(box)
        detail_row = QtWidgets.QHBoxLayout()
        detail_row.setSpacing(0)
        self.detail_buttons = self._segments(detail_row, 'Detail', DETAIL, detail)
        lay.addLayout(detail_row)
        quality_row = QtWidgets.QHBoxLayout()
        quality_row.setSpacing(0)
        self.quality_buttons = self._segments(quality_row, 'Quality', QUALITY, quality)
        lay.addLayout(quality_row)
        self.note = label('', 'muted')
        self.note.setWordWrap(True)
        lay.addWidget(self.note)
        program = getattr(host, 'batch_program', lambda: '')()
        self.background = QtWidgets.QCheckBox('Bake in the background')
        self.background.setChecked(bool(program) and background)
        self.background.setEnabled(bool(program))
        self.background.setToolTip('Saves a copy of the scene and bakes it in 3ds Max\'s batch program, without a window: you keep working here, and a crash there can\'t lose this scene. A stopped bake goes on from the last finished render.'
                                   if program else 'This 3ds Max has no batch program (3dsmaxbatch.exe): the bake runs here.')
        lay.addWidget(self.background)
        # what the scene holds: units, lamps and the lights that belong to none (to confirm)
        scan = getattr(host, 'scan_floor', None)
        self.scans = []
        if scan:
            for f in floors:
                try:
                    self.scans.append((f, scan(f)))
                except Exception as error:
                    self.scans.append((f, {'error': str(error)}))
        if self.scans:
            lay.addWidget(self._summary())
        lay.addSpacing(4)
        buttons = QtWidgets.QHBoxLayout()
        buttons.addStretch(1)
        cancel = button('Cancel')
        self.ok = button('Bake', 'primary')
        self.ok.setDefault(True)
        buttons.addWidget(cancel)
        buttons.addWidget(self.ok)
        lay.addLayout(buttons)
        cancel.clicked.connect(self.reject)
        self.ok.clicked.connect(self.accept)
        self.floors = floors
        self.sync()

    def _check(self, kind, allowed, fam, maps):
        check = QtWidgets.QCheckBox(MAP_LABELS[kind])
        reason = allowed.get(kind)
        check.setEnabled(reason is None)
        check.setChecked(reason is None and kind in maps)
        check.setToolTip(reason + ' ' + needs(fam, kind) if reason else MAP_HINTS.get(kind, ''))
        self.checks[kind] = check
        check.toggled.connect(self.sync)
        return check

    def _segments(self, row, title, table, chosen):
        name = label(title, role='label')
        name.setFixedWidth(54)
        row.addWidget(name)
        row.addSpacing(12)
        out = {}
        group = QtWidgets.QButtonGroup(self)
        for i, (key, d) in enumerate(table.items()):
            b = QtWidgets.QPushButton(d['label'])
            b.setCheckable(True)
            b.setProperty('seg', 'true')
            b.setCursor(Qt.PointingHandCursor)
            b.setChecked(key == chosen)
            radius = 'border-top-left-radius:6px;border-bottom-left-radius:6px;' if i == 0 else 'border-top-right-radius:6px;border-bottom-right-radius:6px;' if i == len(table) - 1 else ''
            if radius:
                b.setStyleSheet('QPushButton{%s}' % radius)
            group.addButton(b)
            row.addWidget(b)
            out[key] = b
            b.toggled.connect(self.sync)
        row.addStretch(1)
        return out

    def _summary(self):
        box = QtWidgets.QWidget()
        lay = QtWidgets.QVBoxLayout(box)
        lay.setContentsMargins(0, 4, 0, 0)
        lay.setSpacing(3)
        lay.addWidget(label('In the scene', role='label'))
        lines, warns = [], []
        for f, s in self.scans:
            if s.get('error'):
                warns.append('%s: %s' % (f.name, s['error']))
                continue
            movable = sum(1 for i in s['items'] if i.get('movable'))
            lines.append('%s: %d unit%s · %d lamp%s · %d movable' % (f.name, len(s['units']), '' if len(s['units']) == 1 else 's', len(s['lamps']), '' if len(s['lamps']) == 1 else 's', movable))
            how = {'child': 'child of it', 'group': 'grouped with it', 'name': 'named after it'}
            for lamp in s['lamps'][:12]:
                lines.append('    %s ← %s (%s)' % (lamp['name'], ', '.join(lamp.get('light_names', [])[:3]), how.get(lamp['how'], lamp['how'])))
            if len(s['lamps']) > 12:
                lines.append('    and %d more lamps' % (len(s['lamps']) - 12))
            warns.extend('%s: %s' % (f.name, w) for w in s['warnings'][:8])
        text = label('\n'.join(lines), 'scanText')
        text.setWordWrap(True)
        text.setToolTip('Each lamp gets a light layer of its own, switched in Road Agent. A light belongs to a lamp when it is a child of one of the floor\'s objects, in a group with it, or named after it.')
        lay.addWidget(text)
        if warns:
            w = label('\n'.join(warns[:10]) + ('\n…' if len(warns) > 10 else ''), 'scanWarn')
            w.setWordWrap(True)
            w.setToolTip('\n'.join(warns))
            lay.addWidget(w)
        self.warnings = warns
        return box

    def chosen(self):
        maps = [k for k, c in self.checks.items() if c.isChecked() and c.isEnabled()]
        detail = next(k for k, b in self.detail_buttons.items() if b.isChecked())
        quality = next(k for k, b in self.quality_buttons.items() if b.isChecked())
        return maps, detail, quality, self.background.isChecked()

    def sync(self):
        maps, detail, quality, _ = self.chosen()
        d, q = DETAIL[detail], QUALITY[quality]
        self.note.setText(('%d px per metre of surface, maps up to %d px (lamp layers half that). Each render: up to %d passes or %g minutes.' % (d['per_metre'], d['largest'], q['passes'], q['minutes'])) if maps else 'Choose at least one map to bake.')
        self.ok.setEnabled(bool(maps))
        self.ok.setText('Bake %d map%s' % (len(maps), '' if len(maps) == 1 else 's') if maps else 'Bake')


# ------------------------------------------------------------ the window
class ERTWindow(QtWidgets.QWidget):
    def __init__(self, host, parent=None):
        super().__init__(parent)
        load_fonts()
        self.host = host
        self.busy = False
        self.stopping = False
        self.blocked = ''
        self.setObjectName('ertRoot')
        self.setAttribute(Qt.WA_StyledBackground, True)
        theme(self)
        self.setMinimumWidth(330)
        self.project = Project.from_json(host.load_state()) if host.load_state() else Project()
        root = QtWidgets.QVBoxLayout(self)
        root.setContentsMargins(12, 12, 12, 10)
        root.setSpacing(10)
        head = QtWidgets.QHBoxLayout()
        head.addWidget(label('Road Agent ERT', 'ertTitle'))
        head.addStretch(1)
        self.renderer = label('', 'ertRenderer')
        head.addWidget(self.renderer)
        root.addLayout(head)
        floors_row = QtWidgets.QHBoxLayout()
        floors_row.addWidget(label('Floors', role='label'))
        floors_row.addSpacing(8)
        self.stepper = Stepper(len(self.project.floors))
        self.stepper.setToolTip('How many floors the building has. More floors are added on top.')
        floors_row.addWidget(self.stepper)
        floors_row.addStretch(1)
        root.addLayout(floors_row)
        self.scroll = QtWidgets.QScrollArea()
        self.scroll.setWidgetResizable(True)
        self.scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.stack = SectionStack(self)
        self.stack_layout = QtWidgets.QVBoxLayout(self.stack)
        self.stack_layout.setContentsMargins(GUTTER, 0, 2, 16)
        self.stack_layout.setSpacing(6)
        self.scroll.setWidget(self.stack)
        self.stack.setMinimumWidth(1)
        root.addWidget(self.scroll, 1)
        footer = QtWidgets.QWidget()
        footer.setObjectName('footer')
        f = QtWidgets.QVBoxLayout(footer)
        f.setContentsMargins(0, 10, 0, 0)
        f.setSpacing(8)
        self.progress_row = QtWidgets.QWidget()
        pr = QtWidgets.QVBoxLayout(self.progress_row)
        pr.setContentsMargins(0, 0, 0, 0)
        pr.setSpacing(5)
        line = QtWidgets.QHBoxLayout()
        self.progress_text = label('', 'progressText')
        self.stop = button('Stop', 'small', 'Stop after the object being baked now')
        line.addWidget(self.progress_text, 1)
        line.addWidget(self.stop)
        pr.addLayout(line)
        self.bar = QtWidgets.QProgressBar()
        self.bar.setTextVisible(False)
        self.bar.setFixedHeight(4)
        self.bar.setStyleSheet('QProgressBar { background: %s; border: none; border-radius: 2px; } QProgressBar::chunk { background: %s; border-radius: 2px; }' % (C['field'], GRADIENT))
        pr.addWidget(self.bar)
        self.progress_row.setVisible(False)
        f.addWidget(self.progress_row)
        self.status = label('', 'statusText')
        self.status.setWordWrap(True)
        self.status.setVisible(False)
        f.addWidget(self.status)
        actions = QtWidgets.QHBoxLayout()
        self.download_all = button('Download all', None, 'Save the .ert file of every baked floor into one folder')
        self.bake_all = button('Bake all', 'primary', 'Bake every floor that has objects, one after another (you choose the maps first)')
        actions.addWidget(self.download_all)
        actions.addStretch(1)
        actions.addWidget(self.bake_all)
        f.addLayout(actions)
        root.addWidget(footer)
        self.stepper.changed.connect(self.set_floors)
        self.bake_all.clicked.connect(lambda: self.bake([x for x in self.project.floors if x.count]))
        self.download_all.clicked.connect(self.download_everything)
        self.stop.clicked.connect(self.ask_stop)
        self.cards = []
        self.rebuild()
        self.refresh_renderer()
        self.setFocusPolicy(Qt.StrongFocus)
        self.setFocus()

    # ---------------------------------------------------------------- building the stack
    def rebuild(self, keep_open=()):
        while self.stack_layout.count():
            item = self.stack_layout.takeAt(0)
            if item.widget():
                gone(item.widget())
        floors = list(reversed(self.project.floors))       # top floor first, as in the building
        self.cards = []
        self.stack_layout.addStretch(1)                       # the floors stand on the footer
        for i, floor in enumerate(floors):
            card = FloorCard(self, floor, i == 0)
            self.stack_layout.addWidget(card)
            self.cards.append(card)
            if floor.number in keep_open or (len(floors) == 1 and not floor.count):
                card.flip(True)
        self.refresh()
        opened = [c for c in self.cards if c.body.isVisible()]
        QtCore.QTimer.singleShot(0, lambda: self.scroll.ensureWidgetVisible(opened[-1], 0, 8) if opened else self.scroll.verticalScrollBar().setValue(self.scroll.verticalScrollBar().maximum()))

    def refresh(self):
        for card in self.cards:
            card.refresh()
        baked = [f for f in self.project.floors if f.state == 'baked']
        bakeable = [f for f in self.project.floors if f.count]
        self.bake_all.setEnabled(bool(bakeable) and not self.busy and not self.blocked)
        self.bake_all.setProperty('waiting', 'true' if self.busy else 'false')
        restyle(self.bake_all)
        self.bake_all.setToolTip(self.blocked or 'Bake every floor that has objects, one after another (you choose the maps first)')
        self.bake_all.setText('Bake all' if len(bakeable) != 1 else 'Bake 1 floor')
        self.download_all.setEnabled(bool(baked) and not self.busy)
        self.stepper.setEnabled(not self.busy)

    def refresh_renderer(self):
        family, name = self.host.renderer()
        allowed = self.host.available_maps()
        self.blocked = next(iter(allowed.values())) if all(v is not None for v in allowed.values()) else ''
        self.renderer.setText(name or 'No renderer')
        self.renderer.setProperty('warn', 'true' if self.blocked else 'false')
        self.renderer.setToolTip(self.blocked or 'Bakes with the current renderer, its lights and materials')
        restyle(self.renderer)
        if self.blocked:
            self.say(self.blocked, warn=True)
        elif self.status.property('renderer'):
            self.say('')
        self.status.setProperty('renderer', bool(self.blocked))
        self.refresh()

    def open_floors(self):
        return {c.floor.number for c in self.cards if c.body.isVisible()}

    def save(self):
        try:
            self.host.save_state(self.project.to_json())
        except Exception as error:
            self.say('The floors could not be saved in the scene: %s' % error, bad=True)

    def say(self, text, bad=False, warn=False):
        if not bad and not warn and self.blocked:
            text = self.blocked
            warn = True
        self.status.setText(text)
        self.status.setProperty('bad', 'true' if bad else 'false')
        self.status.setProperty('warn', 'true' if warn else 'false')
        restyle(self.status)
        self.status.setVisible(bool(text))

    def reload(self):
        """Another scene was opened: its floors."""
        text = self.host.load_state()
        self.project = Project.from_json(text) if text else Project()
        self.stepper.set(len(self.project.floors), emit=False)
        self.say('')
        self.rebuild()
        self.refresh_renderer()

    # ---------------------------------------------------------------- floors and objects
    def set_floors(self, count):
        count, doomed = self.project.set_count(count)
        if doomed:
            names = ', '.join(f.name for f in doomed)
            objects = sum(f.count for f in doomed)
            answer = QtWidgets.QMessageBox.question(self, 'Fewer floors', 'Take off %s? %d object%s leave the list; they stay in the scene.' % (names, objects, '' if objects == 1 else 's'),
                                                    QtWidgets.QMessageBox.Yes | QtWidgets.QMessageBox.Cancel, QtWidgets.QMessageBox.Cancel)
            if answer != QtWidgets.QMessageBox.Yes:
                self.stepper.set(len(self.project.floors), emit=False)
                return
        keep = self.open_floors()
        self.project.apply_count(count)
        self.stepper.set(count, emit=False)
        self.save()
        self.rebuild(keep)

    def add_selected(self, floor, group):
        refs = self.host.selection()
        if not refs:
            self.say('Select objects in the viewport first, then Add selected.', bad=True)
            return
        moved = [r for r in refs if self.project.where(r)[0] is not None and self.project.where(r) != (floor, group)]
        added = floor.add(group, refs, self.project)
        self.save()
        keep = self.open_floors() | {floor.number}
        self.rebuild(keep)
        card = next(c for c in self.cards if c.floor is floor)
        row = card.groups[GROUPS.index(group)]
        if not row.list.isVisible() and floor.groups[group]:
            row.flip()
        note = '%d object%s added to %s · %s' % (added, '' if added == 1 else 's', floor.name, GROUP_LABELS[group])
        self.say(note + (' (%d moved from elsewhere)' % len(moved) if moved else ''))

    def remove(self, floor, group, ref):
        floor.remove(group, ref)
        self.save()
        self.rebuild(self.open_floors())

    # ---------------------------------------------------------------- baking
    def ask_stop(self):
        self.stopping = True
        self.stop.setEnabled(False)
        self.progress_text.setText('Stopping after this render…')
        if getattr(self, 'job', None):
            self.host.stop_background(self.job)

    def bake_background(self, floors, maps, detail, quality):
        """Starts the bake in 3ds Max's batch program and follows it (progress.json, every second)."""
        try:
            self.job = self.host.start_background(floors, maps, detail, quality)
        except Exception as error:
            self.say('The background bake could not start: %s' % error, bad=True)
            return
        self.job_floors = floors
        self.busy, self.stopping = True, False
        for f in floors:
            f.busy, f.failed, f.progress, f.message = True, False, 0.0, 'Waiting for the background bake…'
        self.say('Baking in the background on a copy of the scene: you can keep working.')
        self.progress_row.setVisible(True)
        self.stop.setEnabled(True)
        self.progress_text.setText('Starting 3ds Max in the background…')
        self.bar.setMaximum(1000)
        self.bar.setValue(0)
        self.refresh()
        self.started = time.time()
        self.timer = QtCore.QTimer(self)
        self.timer.timeout.connect(self.follow)
        self.timer.start(1000)

    def follow(self):
        state = self.host.job_state(self.job)
        floors = self.job_floors
        by_number = {f.number: f for f in floors}
        for number, result in (state.get('floors') or {}).items():
            f = by_number.get(int(number))
            if f is None or not f.busy:
                continue
            f.busy = False
            if result.get('path'):
                f.ert_path, f.baked_at, f.message, f.failed = result['path'], time.time(), '', False
            else:
                f.failed, f.message = True, result.get('error') or 'Bake failed'
        current = by_number.get(state.get('floor'))
        if current is not None and current.busy:
            done, total = state.get('done', 0), max(1, state.get('total', 1))
            current.progress = done / float(total)
            current.message = 'Baking %d of %d · %s' % (min(done + 1, total), total, state.get('text') or '') if state.get('text') else 'Baking…'
            k = floors.index(current)
            self.progress_text.setText('%d of %d floors · %s · %s' % (k + 1, len(floors), current.name, state.get('text') or ''))
            self.bar.setValue(int(1000 * (k + done / float(total)) / len(floors)))
        finished = state.get('state') in ('done', 'stopped')
        dead = not state.get('alive') and time.time() - self.started > 20
        if finished or dead:
            self.timer.stop()
            self.job = None
            lost = [f for f in floors if f.busy]
            for f in lost:
                f.busy = False
                f.failed = True
                f.message = 'stopped' if state.get('state') == 'stopped' or self.stopping else 'The background bake ended without finishing this floor (3ds Max\'s batch program closed). Bake again: it goes on from the last finished render.'
            self.busy = False
            self.progress_row.setVisible(False)
            self.save()
            baked = [f for f in floors if f.state == 'baked']
            failed = [f for f in floors if f.failed and f.message != 'stopped']
            if self.stopping or state.get('state') == 'stopped':
                self.say('Stopped. Bake again to go on from the last finished render.')
            elif failed:
                self.say('%d floor%s could not be baked; point at its line for why.' % (len(failed), '' if len(failed) == 1 else 's'), bad=True)
            elif baked:
                self.say('%d floor%s baked. Download, then upload each file in Road Agent: 3D tab, Baked ERT.' % (len(baked), '' if len(baked) == 1 else 's'))
        self.refresh()

    def bake(self, floors):
        floors = [f for f in floors if f.count]
        if not floors or self.busy:
            return
        gone = self.project.prune(self.host.alive)
        if gone:
            self.save()
            self.rebuild(self.open_floors())
            floors = [f for f in floors if f.count]
            if not floors:
                self.say('Those objects are no longer in the scene.', bad=True)
                return
        dialog = BakeDialog(self, self.host, floors, self.project.maps, self.project.detail, self.project.quality, self.project.background)
        if dialog.exec() != QtWidgets.QDialog.Accepted:
            return
        maps, detail, quality, background = dialog.chosen()
        self.project.maps, self.project.detail, self.project.quality, self.project.background = maps, detail, quality, background
        self.save()
        if background:
            return self.bake_background(floors, maps, detail, quality)
        self.busy, self.stopping = True, False
        self.say('')
        self.progress_row.setVisible(True)
        self.stop.setEnabled(True)
        total = sum(f.count for f in floors)
        done_before = 0
        floors_total = len(floors)
        finished, failed = 0, 0
        try:
            for k, floor in enumerate(floors, 1):
                floor.busy, floor.failed, floor.progress, floor.message = True, False, 0.0, ''
                self.refresh()

                def report(done, count, name, floor=floor, base=done_before, k=k):
                    floor.progress = done / float(max(1, count))
                    floor.message = 'Baking %d of %d · %s' % (min(done + 1, count), count, name) if name else 'Writing the .ert file…'
                    self.progress_text.setText(('%d of %d floors · %s' % (k, floors_total, floor.name)) if name else '%s · writing its .ert file' % floor.name)
                    self.bar.setValue(int(1000 * (base + done) / float(max(1, total))))
                    self.bar.setMaximum(1000)
                    self.refresh()
                    QtWidgets.QApplication.processEvents()

                try:
                    extra = {'quality': quality} if 'quality' in inspect.signature(self.host.bake_floor).parameters else {}
                    path, skipped = self.host.bake_floor(floor, maps, detail, report, lambda: self.stopping, **extra)
                    floor.busy = False
                    floor.ert_path, floor.baked_at, floor.message = path, time.time(), ''
                    finished += 1
                    if skipped:
                        self.say('%s: %d object%s skipped (not geometry or missing): %s' % (floor.name, len(skipped), '' if len(skipped) == 1 else 's', ', '.join(skipped[:6])), bad=True)
                except Exception as error:
                    floor.busy = False
                    if type(error).__name__ == 'Cancelled':
                        floor.message = 'stopped'
                        floor.failed = True
                        break
                    floor.failed, floor.message = True, str(error) or type(error).__name__
                    failed += 1
                finally:
                    floor.busy = False
                    done_before += floor.count
                    self.save()
                if self.stopping:
                    break
        finally:
            self.busy = False
            self.progress_row.setVisible(False)
            self.refresh()
        if self.stopping:
            self.say('Stopped. Floors baked before the stop keep their files.')
        elif failed:
            self.say('%d floor%s could not be baked; point at its line for why.' % (failed, '' if failed == 1 else 's'), bad=True)
        elif finished and not self.status.isVisible():
            self.say('%d floor%s baked. Download, then upload each file in Road Agent: 3D tab, Baked ERT.' % (finished, '' if finished == 1 else 's'))

    # ---------------------------------------------------------------- downloading
    def file_name(self, floor):
        scene = os.path.splitext(self.host.scene_name())[0]
        return '%s - %s.ert' % (scene, floor.name)

    def download(self, floor):
        if floor.state != 'baked' or not os.path.exists(floor.ert_path):
            floor.stale()
            self.refresh()
            self.say('%s\'s bake is no longer on this computer. Bake it again.' % floor.name, bad=True)
            return
        target, _ = QtWidgets.QFileDialog.getSaveFileName(self, 'Download %s' % floor.name, self.file_name(floor), 'Road Agent baked light (*.ert)')
        if not target:
            return
        if not target.lower().endswith('.ert'):
            target += '.ert'
        shutil.copyfile(floor.ert_path, target)
        self.say('Saved %s' % os.path.basename(target))

    def download_everything(self):
        baked = [f for f in self.project.floors if f.state == 'baked' and os.path.exists(f.ert_path)]
        if not baked:
            return
        folder = QtWidgets.QFileDialog.getExistingDirectory(self, 'Download the baked floors into')
        if not folder:
            return
        for f in baked:
            shutil.copyfile(f.ert_path, os.path.join(folder, self.file_name(f)))
        self.say('%d file%s saved to %s' % (len(baked), '' if len(baked) == 1 else 's', folder))


# ------------------------------------------------------------ in 3ds Max
_dock = None


def show():
    """Opens (or brings back) the window, docked on the right of 3ds Max."""
    global _dock
    from qtmax import GetQMaxMainWindow
    from .max_host import MaxHost
    main = GetQMaxMainWindow()
    adopt_host_palette(main.palette())
    if _dock is not None:
        _dock.show()
        _dock.raise_()
        return _dock
    host = MaxHost()
    window = ERTWindow(host)
    dock = QtWidgets.QDockWidget('Road Agent ERT', main)
    dock.setObjectName('RoadAgentERTDock')
    dock.setWidget(window)
    dock.setAllowedAreas(Qt.LeftDockWidgetArea | Qt.RightDockWidgetArea)
    main.addDockWidget(Qt.RightDockWidgetArea, dock)
    off = host.on_scene_change(lambda *a: window.reload(), lambda *a: window.refresh_renderer())
    dock.destroyed.connect(lambda *_: off())
    dock.show()
    _dock = dock
    return dock
