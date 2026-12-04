// English interface text. Same keys as zh.js (checked by a test).
// check.* / scene.* / fact.* / err.* (snake_case) translate the [key, params] that the drawing engine, the condition
// checks, the server and the phone plugin return next to their Chinese original (the Chinese interface shows the original).
const SOLID = { cylinder: 'cylinder', cone: 'cone', sphere: 'sphere' };
const SHAPE = { 正方形: 'square', 矩形: 'rectangle', 长方形: 'rectangle', 平行四边形: 'parallelogram', 菱形: 'rhombus' };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const pts = (list, h) => h.list(list.map(([x, y]) => `(${h.fmt(x)}, ${h.fmt(y)})`));

export default {
  // ---- Name ----
  'app.name': 'MathViz',
  'app.sub': 'Math problem visualizer',
  'app.title': 'MathViz · Math problem visualizer',

  // ---- Top bar ----
  'model.status': 'Local model status',
  'model.label': 'Local model',
  'model.choose': 'Choose a local model',
  'model.connecting': 'Connecting to the local model…',
  'model.notConnected': 'Local model not connected',
  'model.noVision': ' (no image support)',
  'model.titleOllama': 'Local model (Ollama {version})',
  'settings.title': 'Settings',
  'help.title': 'How to use',

  // ---- Input ----
  'input.aria': 'Enter a problem',
  'mode.photo': 'Photo / image',
  'mode.text': 'Type a problem',
  'drop.title': 'Take a photo of a problem or choose an image',
  'drop.sub': 'You can also drag an image here or paste a screenshot',
  'btn.camera': 'Take photo',
  'btn.pick': 'Choose image',
  'img.rotate': 'Rotate',
  'img.rotateTitle': 'Rotate 90°',
  'img.clearCrop': 'Clear selection',
  'img.replace': 'Change image',
  'img.tip': 'If the image has several problems, drag on it to select the one to read',
  'hint.placeholder': 'Note (optional), e.g. only read problem 2',
  'symbols.aria': 'Common symbols',
  'symbols.latex': 'Insert a LaTeX formula',
  'text.placeholder': 'Type or paste a problem, e.g. Find the minimum of f(x)=x²-2ax+3 on [0,2].\nLaTeX works too: $\\frac{x^2}{4}+\\frac{y^2}{3}=1$',
  'run.photo': 'Read and visualize',
  'run.text': 'Analyze and visualize',
  'btn.stop': 'Stop',
  'examples.label': 'Examples',
  'examples.note': '(no model needed — click to see)',
  'privacy.default': 'With the default settings everything runs on your own machine: photos and problem text go only to the local model on the computer running this project and are never uploaded to the cloud.',
  'privacy.device': 'The model runs on this device: photos and problem text never leave it.',
  'privacy.remote': 'Note: the model server is configured at <b>{host}</b>, so photos and problem text are sent to that machine.',
  'privacy.otherMachine': 'another machine',

  // ---- Before any result ----
  'empty.title': 'Turn math problems into figures you can play with',
  'empty.body': 'Take a photo of a problem or type it in. A local model reads the problem, works out what is given, and draws function graphs, geometry figures and solids that you can drag and adjust.',
  'empty.f1': '<b>Photo recognition</b>: crop and rotate; formulas become LaTeX automatically',
  'empty.f2': '<b>Interactive</b>: drag points and sliders and watch the figure change',
  'empty.f3': '<b>Solid geometry</b>: rotate freely; hidden edges are drawn dashed automatically',

  // ---- Progress ----
  'step.ocr': 'Read the problem',
  'step.analyze': 'Analyze and draw',
  'step.check': 'Check the conditions',
  'step.translate': 'Translate the explanation',
  'translate.kept': ({ n }) => `${plural(n, 'part', 'parts')} kept in Chinese`,
  'translate.failed': 'not translated; showing Chinese',
  'step.stopped': 'Stopped',
  'step.failed': 'Failed',
  'unit.seconds': '{s} s',
  'ocr.chars': ({ n }) => plural(n, 'char', 'chars'),
  'ocr.retrying': 'incomplete, reading again',
  'ocr.runaway': 'output went off track, stopped',
  'ocr.reading': 'Reading…',
  'analyze.cmds': ({ n }) => `${plural(n, 'drawing command', 'drawing commands')} so far`,
  'analyze.speed': ' · {n} tokens/s',
  'analyze.badFormat': 'wrong output format',
  'progress.sum': 'conditions {sat}/{total}',
  'progress.cmdErrors': ({ n }) => plural(n, 'command error', 'command errors'),
  'progress.added': ({ n }) => `${n} added by the program`,
  'progress.calls': ({ n }) => plural(n, 'model call', 'model calls'),
  'progress.seeBelow': ' — details below the figure',
  'progress.repairing': 'asking the model to fix what the check found',
  'progress.regenerating': 'regenerating (version {n})',

  // ---- Result cards ----
  'card.problem': 'Problem',
  'btn.edit': 'Edit',
  'btn.reanalyze': 'Re-analyze',
  'btn.cancel': 'Cancel',
  'card.figure': 'Figure',
  'card.analysis': 'Analysis',
  'card.knowns': 'Given',
  'card.goal': 'Find',
  'card.layout': 'How the figure was built',
  'card.none': '(none)',
  'card.commands': 'Drawing commands',
  'card.commandsNote': 'Edit them here, then redraw',
  'btn.redraw': 'Redraw',
  'btn.syntax': 'Command reference',
  'card.solution': 'Worked solution',
  'solve.generate': 'Generate solution',
  'solve.show': 'Show solution',
  'solve.stop': 'Stop',
  'solve.regenerate': 'Regenerate',
  'solve.note': 'Generated by a local model — for reference only; please check it.',
  'solve.stopped': 'Stopped.',
  'solve.empty': 'The model gave no answer this time. Press “Regenerate” to try again.',
  'solve.emptyThoughts': 'The model gave no answer this time (it only produced its thinking). Press “Regenerate” to try again.',
  'solve.showThinking': 'Show the thinking',
  'btn.close': 'Close',

  // ---- Figure ----
  'fig.generating': 'Drawing…',
  'fig.nothing': 'No drawable figure was produced for this problem. You can add commands under “Drawing commands” below.',
  'fig.error': 'Drawing error: {msg}',
  'tip.tableSliders': 'Drag the sliders and the numbers in the table follow.',
  'tip.3dTouch': 'Drag with one finger to rotate, pinch to zoom, double-tap to reset the view.',
  'tip.3dMouse': 'Drag to rotate, scroll to zoom, double-click to reset the view.',
  'tip.drag': 'Blue points can be dragged. ',
  'tip.2dTouch': 'Pinch to zoom, drag with two fingers to pan.',
  'tip.2dMouse': 'Scroll to zoom, drag an empty spot to pan.',
  'formulas.title': 'Formulas as the program read them',
  'facts.na': 'cannot check: {detail}',
  'facts.added': 'Parts stated in the problem that the model drew wrong were drawn by the program from the problem: {list}',
  'facts.allOk': 'all satisfied',
  'facts.someBad': ({ n }) => `${plural(n, 'condition', 'conditions')} not met — you can fix them under “Drawing commands”`,
  'tool.front': 'Front',
  'tool.frontTitle': 'Front view (looking from the front)',
  'tool.side': 'Side',
  'tool.sideTitle': 'Side view (looking from the left)',
  'tool.top': 'Top',
  'tool.topTitle': 'Top view (looking down)',
  'tool.spin': 'Spin',
  'tool.zoomIn': 'Zoom in',
  'tool.zoomOut': 'Zoom out',
  'tool.reset': 'Reset',
  'tool.resetTitle': 'Restore the original figure and view',
  'slider.play': 'Play animation',
  'sep.comma': ', ',
  'sep.semicolon': '; ',
  'cmdErr.line': 'Line {line} “{src}”: {msg}',
  'word.yes': 'yes',
  'word.no': 'no',
  'word.otherwise': 'otherwise',

  // ---- Problem types ----
  'cat.function': 'Functions',
  'cat.plane': 'Plane geometry',
  'cat.analytic': 'Analytic geometry',
  'cat.solid': 'Solid geometry',
  'cat.equation': 'Equations',
  'cat.inequality': 'Inequalities',
  'cat.sequence': 'Sequences',
  'cat.trig': 'Trigonometry',
  'cat.vector': 'Vectors',
  'cat.probability': 'Probability & statistics',
  'cat.word': 'Word problem',
  'cat.other': 'Other',

  // ---- Settings ----
  'settings.lang': 'Language',
  'settings.langAuto': 'Same as system',
  'settings.langHelp': 'Used for the interface and for worked solutions. The analysis and figure labels written by the model are translated into English after the figure is drawn (see the next setting).',
  'settings.translate': 'Translate what the model writes',
  'settings.translateOn': 'Translate (a few seconds more after drawing)',
  'settings.translateOff': 'Don’t translate (show the model’s Chinese)',
  'settings.translateHelp': 'Drawing and checking still use the Chinese written by the model, so translating never changes the figure. The program checks the translation (formulas and numbers must match the original, and no untranslated Chinese may be left); any part that fails stays in Chinese. With the phone’s built-in model, translation into Japanese is off by default (the small model’s Japanese often uses wrong terms).',
  'settings.engine': 'Where the model runs',
  'settings.engineServer': 'Connect to a server (the model runs on a computer)',
  'settings.engineDevice': 'This device (the model runs here; experimental)',
  'settings.ocrLang': 'Problem language',
  'settings.ocrAuto': 'Auto (if the previous problem was Japanese, check it was not translated into Chinese)',
  'settings.ocrJa': 'Japanese (check every problem for translation into Chinese)',
  'settings.ocrZh': 'Chinese (no check)',
  'settings.ocrHelp': 'Used only when reading photos, to tell whether the result was translated; nothing else depends on it. If you keep working on Japanese problems, choose “Japanese”.',
  'settings.server': 'Server address',
  'settings.serverPlaceholder': 'Leave empty to use the server of this page, e.g. http://192.168.1.5:3000',
  'settings.serverHelp': 'Start the server on your computer with <code>npm run lan</code>, then enter the “phone access” address shown in the terminal. In the web version, leave this empty.',
  'perf.title': 'Performance (last 12 requests)',
  'perf.empty': 'No data yet. After one recognition or analysis, this shows how long loading, prefill and generation took.',
  'perf.ocr': 'Read',
  'perf.analyze': 'Analyze',
  'perf.repair': 'Fix',
  'perf.translate': 'Translate',
  'perf.request': 'Request',
  'perf.load': 'Load',
  'perf.prompt': 'Prefill',
  'perf.generate': 'Generate',
  'perf.io': 'In/out',
  'perf.cached': 'Cached',
  'perf.total': 'Total',
  'btn.clear': 'Clear',
  'btn.test': 'Test connection',
  'btn.save': 'Save',
  'btn.shoot': 'Capture',
  'engine.helpNative': 'Uses the small model built into the app. No computer or internet connection needed.',
  'engine.helpDebug': 'This is not the phone app: the Ollama on this computer is called directly to stand in for the on-device model (for debugging).',
  'engine.helpServer': 'Photos and problem text are sent to the server running on your computer.',
  'server.current': 'Current: {url}',
  'server.currentSame': 'Current: same as this page ({origin})',
  'server.testing': 'Connecting…',
  'server.ok': ({ n, model }) => `Connected: ${plural(n, 'local model', 'local models')}, default ${model}`,
  'server.okWarn': ' ({w})',
  'server.noModel': 'Connected to the server, but the server has no local model: {error}',

  // ---- Banner when the model is not connected ----
  'health.needServer': 'First enter the address of the server on your computer under “Settings”.',
  'banner.notConnectedServer': '<b>Not connected to the server yet.</b> ',
  'banner.notConnectedModel': '<b>Not connected to a local model yet.</b> ',
  'banner.tryExamples': 'Meanwhile, click an example to see the visualizations.',
  'banner.openSettings': 'Open settings',
  'banner.installSteps': 'See the setup steps',
  'banner.noModels': '<b>Ollama is running, but no model has been downloaded yet.</b> Run <code>ollama pull {model}</code> in a terminal, then reload the page.',
  'banner.noVision': '<b>None of the local models can read images.</b> “Type a problem” works as usual; to read photos, download a vision model, for example <code>ollama pull qwen3.5:4b-q4_K_M</code>.',

  // ---- Problems the page finds itself ----
  'err.noImage': 'Take a photo or choose an image of the problem first.',
  'err.noText': 'Type the problem first.',
  'err.ocrEmpty': 'No problem text was recognized. Try a clearer photo, or select the problem on the image and try again.',
  'err.solveNoModel': 'Not connected to a local model, so no solution can be generated.',
  'err.afterDownload': 'Reload the page when the download has finished.',

  // ---- Notes on the recognized text ----
  'ocrWarn.tooLittle': 'Very little text was recognized. Try a clearer photo, or press “Edit” to complete it.',
  'ocrWarn.incomplete': 'The recognized text may break off in the middle of a formula. Press “Edit” to check and complete it.',
  'ocrWarn.translatedJa': 'The recognized text seems to have been translated into Chinese, even after reading it again automatically. Press “Edit” to compare it with the original, or take a new photo.',
  'ocrWarn.translatedAuto': 'The recognized text has no kana. If the original problem is Japanese it may have been translated into Chinese — press “Edit” to compare it with the original. If the problem is Chinese, ignore this note.',
  'ocrWarn.figureMissing': 'The problem refers to a figure, but the recognized text has no description of it. Press “Edit” to add one, or read the photo again.',

  // ---- Startup message in the terminal (server.js) ----
  'console.started': '\n  MathViz · Math problem visualizer is running',
  'console.local': '  On this computer: http://localhost:{port}',
  'console.lan': '  Phone access (same Wi-Fi): http://{addr}:{port}',
  'console.lanWarn': '  Note: in LAN mode any device on the same network can use this server. Only turn it on in networks you trust.',
  'console.model': '  Local model: {provider} @ {endpoint}, default model {model}',
  'console.remote': '  Note: the model server is not on this computer; photos and problem text are sent to that address.',
  'console.stop': '  Press Ctrl+C to stop.\n',

  // ---- Help ----
  'syntax.title': 'Drawing command reference',
  'help.md': `### First run
1. Install [Ollama](https://ollama.com) (a tool for running large models locally) and open it.
2. Download a vision model in a terminal (about 3.3 GB): \`ollama pull qwen3.5:4b-q4_K_M\`
3. Run \`npm start\` in the project folder and open http://localhost:3000 in your browser.

### How to use it
- **Photo / image**: take a photo, choose an image, drag one in or paste a screenshot. If an image has several problems, drag on the preview to select the one to read; if the photo is sideways, press “Rotate”.
- **Type a problem**: type or paste the problem. Formulas can use symbols such as x², √ and π, or LaTeX.
- If the recognized text is wrong, press “Edit” at the top right of the problem, fix it, then press “Re-analyze”.
- If the figure is not right, edit the drawing commands directly and press “Redraw”.

### Checking the conditions
The program finds lengths, angles, perpendicular and parallel lines, midpoints, coordinates, equations and systems of inequalities in the problem text, and checks them one by one on the finished figure. The results are shown below the figure.
- If a command has an error or a condition is not met, the specific problems are sent back to the model for one fix; if that is still not enough, the figure is regenerated (up to 3 versions) and the version that fits the problem best is kept.
- Equations, systems of inequalities and parallelogram vertices stated in the problem are drawn by the program itself when the model gets them wrong.
- Only conditions written out explicitly in the problem are checked, so “all satisfied” does not guarantee a perfect figure.
- Conditions are currently read mainly from Chinese wording (such as “D为BC的中点”) and from symbols (AB = 5, DE ⊥ AC, …). For Japanese and English problems, often only the conditions written with symbols are checked.

### Taking photos with a phone
Run \`npm run lan\`, connect the phone to the same Wi-Fi, and open the “phone access” address shown in the terminal to take and upload photos directly. In the packaged phone app, enter this address under “Settings” at the top right.

### Where the model runs
Under “Settings” at the top right you can choose **Connect to a server** (the model runs on a computer; the default) or **This device** (the model runs here: in a desktop browser this calls Ollama directly, in the phone app it uses the model on the phone).

### Switching models
Use the menu at the top right to switch between downloaded models. With more memory you can use a larger model (such as \`qwen3.5:9b\`): figures get more accurate but a little slower.

### Language
Under “Settings” you can choose the interface language (Chinese, Japanese or English). Worked solutions are written in this language too. The model was trained in Chinese, so drawing and checking use the Chinese it writes; after the figure is drawn, the analysis (given, find, how the figure was built, what to look for) and the labels in the figure are translated into English. The progress list gets an extra “Translate” step, which takes a few more seconds. The program checks the translation (formulas and numbers must match the original, and no untranslated Chinese may be left), and any part that fails stays in Chinese. You can turn translation off under “Settings”. With the phone’s built-in model, translation into Japanese is off by default (the small model’s Japanese often uses wrong terms); you can turn it on under “Settings”.

### Problem language
If the recognized text is too short, breaks off in the middle of a formula or repeats whole lines, the photo is read once more with a different instruction and the better result is kept — whatever the setting. Japanese problems are also checked for having been translated into Chinese: with “Japanese” every problem is checked, with “Auto” only when the previous problem was Japanese. For Chinese or English problems, “Auto” or “Chinese” is fine. If a yellow note appears below the recognized text, check it first with “Edit” at the top right of the problem.`,

  'syntax.md': `One command per line, written much like GeoGebra.

- **Points**: \`A = (2, 3)\`, \`M = Midpoint(A, B)\`, \`H = Foot(P, Line(A, B))\`, \`P = Intersect(a, b, 1)\`, \`P = Point(c, (1, 2))\` (a moving point you can drag)
- **Lines**: \`Segment(A, B)\`, \`Line(A, B)\`, \`Ray(A, B)\`, \`Vector(A, B)\`, \`Perpendicular(P, l)\`, \`Parallel(P, l)\`, \`l: y = 2x + 1\`
- **Circles and curves**: \`c = Circle(O, 2)\`, \`Arc(O, A, B)\`, \`f(x) = x^2 - 2x\`, \`g(x) = Function(x^2, 0, 2)\`, \`E: x^2/4 + y^2/3 = 1\`
- **Key points of a function** (computed by the program): \`Root(f, 1)\` the first zero, \`Extremum(f, 1)\` the first extremum, \`Vertex(f)\` the vertex of a parabola, \`Intersect(f, xAxis, 1)\` an intersection with the x-axis
- **Functions of two variables**: \`f(x, y) = 2x + y\`; evaluate at a point with \`f(B)\` (for example the objective in linear programming)
- **Polygons**: \`Polygon(A, B, C)\`
- **Annotations**: \`Angle(B, A, C) "α"\`, \`Text("AB = {Distance(A, B)}", (1, 3))\`, \`Brace(A, B, "360 km")\`
- **Tables** (probability and statistics): \`Table(Title)\` starts a table, then one \`Row(Gender, Short-sighted, Not)\` per line (the first row is the header; text needs no quotes). In \`Row(Boys, 0.6*0.3, 0.6*0.7)\` the numbers are computed by the program; anything written with a division shows as a fraction (such as \`1/8\`), and values with slider parameters follow the slider
- **Parameters**: \`a = Slider(-2, 4, 1)\` (minimum, maximum, start); the play button on the right animates it
- **View**: \`ShowAxes(false)\`, \`ZoomIn(xmin, ymin, xmax, ymax)\`
- **Solids**: \`A = (1, 0, 2)\`, \`Sphere(O, r)\`, \`Cylinder(A, B, r)\`, \`Cone(A, B, r)\`
- **Tags** (at the end of a line): \`#aux\` auxiliary line, \`#hl\` highlight, \`#result\` result, \`#eq1\` \`#eq2\` equal-length marks, \`#open\` hollow point, \`#fixed\` not draggable, \`#hidden\` computed but not shown

Expressions inside \`{ }\` are computed live, for example \`Text("Area = {Area(Polygon(A, B, C))}", (0, 5))\`.`,

  // ======== Text returned by the program (the [key, params] next to the Chinese original) ========

  // ---- Condition check results (checks.js) ----
  'check.missingPoints': ({ names }, h) => (names.length === 1 ? `point ${names[0]} is missing` : `points ${h.list(names)} are missing`),
  'check.mode3d': 'the figure is 3D',
  'check.mode2d': 'the figure is 2D',
  'check.tableRows': ({ n }) => `the table has ${plural(n, 'row', 'rows')}`,
  'check.noTable': 'no table in the figure',
  'check.count': '{n}',
  'check.figDist': 'in the figure {seg} = {d}',
  'check.figLens': ({ items }, h) => `in the figure ${items.map(([g, l]) => `${g} = ${l}`).join(h.sep)}`,
  'check.figAngle': 'in the figure ∠{name} = {d}°',
  'check.figBetween': 'angle in the figure: {d}°',
  'check.onLine': 'on the line',
  'check.notOnLine': '{p} is not on line {line}',
  'check.isMidpoint': 'is the midpoint',
  'check.midOff': '{m} is {d} away from the midpoint of {seg}',
  'check.figPoint': 'in the figure {p}({coords})',
  'check.drawn': 'drawn',
  'check.figRadius': 'radius in the figure: {r}',
  'check.noCircleAt': 'no circle centered at {c} in the figure',
  'check.noSuchCircle': 'no such circle in the figure',
  'check.onCircle': 'on the circle',
  'check.notOnCircle': '{p} is not on the circle',
  'check.noSolid': ({ kind }) => `no ${SOLID[kind] || kind} in the figure`,
  'check.figSolid': ({ r, h }) => `in the figure radius ${r}${h !== null && h !== undefined ? `, height ${h}` : ''}`,
  'check.hasSlider': 'has a slider',
  'check.noSlider': 'the moving point is not controlled by a slider',
  'check.noTableCells': 'no table',
  'check.cellsMissing': ({ values }, h) => `the table does not contain ${h.list(values)}`,
  'check.cellsOk': 'the numbers in the table are right',
  'check.hasPoint': 'the point is there',
  'check.noPoint': 'no such point in the figure',
  'check.eqUnparsable': 'the equation cannot be read',
  'check.onCurve': '{p} is on the curve',
  'check.notOnCurve': '{p} is not on the curve',
  'check.hasRegular': 'the regular polygon is there',
  'check.noRegular': ({ n }) => `${plural(n, 'polygon', 'polygons')}, none matching`,
  'check.plainOk': 'no unrelated figures',
  'check.plainBad': ({ n }) => `${plural(n, 'figure', 'figures')} drawn`,
  'check.any': ({ parts }, h) => parts.map((p) => h.say('check', p, '')).join(h.semi),
  'check.fnCount': ({ n }) => (n === 1 ? '1 function/line' : `${n} functions/lines`),
  'check.ratio': '{n}/{m}',
  'check.unknownType': 'unknown check type',
  'check.checkError': 'check failed: {msg}',
  'check.noParam': 'parameter {name} is not in the figure',
  'check.eqNoGraph': 'this equation has no graph to draw',
  'check.noCurve': 'this curve is not in the figure',
  'check.noRegion': 'no region drawn in the figure',
  'check.ineqUnparsable': 'the inequalities cannot be read',
  'check.regionMismatch': 'the region in the figure does not match the inequalities ({pct}% overlap)',

  // ---- Self-check (the ui that selfcheck.js returns). The Chinese screen shows the Chinese text from selfcheck.js ----
  'selfcheck.emptyTemplate': 'the text {{expr}} shows up empty',
  'selfcheck.noValue': 'the text {{expr}} shows “{shown}”',
  'selfcheck.reversedInterval': 'in the interval {text} the left end is greater than the right end',
  'selfcheck.specialOffGraph': 'the point labeled “{label}” ({x}, {y}) is not on the graph of the function',
  'selfcheck.zeroNotZero': 'the point labeled “{label}” does not have y = 0',
  'selfcheck.notExtremum': ({ label, x, y, kind }) => `the point labeled “${label}” (${x}, ${y}) is not a local ${kind === 'max' ? 'maximum' : 'minimum'}`,
  'selfcheck.textPointMissing': 'the explanation mentions {text}, but the figure has no such point',
  'selfcheck.textFnValue': 'the explanation says {f}({x}) = {written}, but the function in the figure gives {actual}',
  'selfcheck.namedValue': 'the explanation says {name} = {written}, but the figure computes {actual}',
  'selfcheck.zeroSegment': 'segment {name} has length 0',
  'selfcheck.polygonDup': 'polygon {name} has two coinciding vertices',
  'selfcheck.signWrong': ({ name, axis, sign, value }) => `the problem requires the ${axis}-coordinate of ${name} to be ${sign === 'pos' ? 'positive' : 'negative'}, but it is ${value} in the figure`,
  'selfcheck.unresolved': 'a {…} in the text could not be computed and is shown as “{text}”',

  // ---- How conditions are written (symbolic ones such as AB = 5 are the same in every language, see i18n.js) ----
  'fact.collinear': (c) => `${c.pts[1]} lies on line ${c.pts[0]}${c.pts[2]}`,
  'fact.midpoint': (c) => `${c.m} is the midpoint of ${c.of.join('')}`,
  'fact.circle': (c, h) => (c.center ? `circle ${c.center} has radius ${h.fmt(c.r)}` : `a circle of radius ${h.fmt(c.r)}`),
  'fact.onCircle': (c) => `${c.p} lies on circle ${c.center}`,
  'fact.solid': (c, h) => `${SOLID[c.kind] || c.kind}${c.r !== undefined ? `: radius ${h.fmt(c.r)}` : ''}${c.h !== undefined ? `, height ${h.fmt(c.h)}` : ''}`,
  'fact.moving': (c) => `moving point ${c.p} (controlled by a slider)`,
  'fact.region': (c) => `the region given by ${c.desc || c.src}`,
  'fact.mode': (c) => (c.value === '3d' ? 'drawn as a 3D figure' : 'drawn as a 2D figure'),
  'fact.kind': (c) => (c.kind === 'slider' ? 'a slider for the changing quantity' : c.kind === 'row' ? 'a table' : `at least ${c.min || 1} × ${c.kind}`),
  'fact.cells': (c, h) => `the table contains ${h.list(c.values)}`,
  'fact.fn': (c, h) => `a graph through ${pts(c.at, h)}`,
  'fact.through': (c, h) => `curves through ${pts(c.pts, h)}`,
  'fact.point': (c, h) => `a point at (${c.at.map((v) => h.fmt(v)).join(', ')})`,
  'fact.onCurve': (c) => `${c.p} lies on ${c.src}`,
  'fact.shape': (c, h) => `a regular ${c.n}-gon${c.side !== undefined ? ` (side ${h.fmt(c.side)})` : ''}`,
  'fact.plain': 'no unrelated figures',
  'fact.any': (c, h) => c.of.map(h.fact).join(' or '),
  'fact.tableCases': 'list the cases in a table',
  'fact.curveEq': ({ name, eq, domain }) => `${name ? `${name}: ` : ''}${eq}${domain ? ` (${domain})` : ''}`,
  'fact.regionOf': ({ ineqs }) => `the region given by ${ineqs.join(', ')}`,
  'fact.addedVertex': ({ shape, poly, v }) => `vertex ${v} of ${SHAPE[shape] || shape} ${poly}`,

  // ---- Drawing command errors (scene.js / expr.js) ----
  'scene.unterminatedString': 'a string is missing its closing quote',
  'scene.badChar': 'unrecognized character “{c}”',
  'scene.missingToken': 'missing “{v}”',
  'scene.missingComma': 'missing comma or closing parenthesis between arguments',
  'scene.incomplete': 'incomplete expression',
  'scene.unexpected': 'unexpected symbol “{v}”',
  'scene.extra': 'unexpected extra text “{v}”',
  'scene.noTransform': 'this kind of object cannot be transformed yet',
  'scene.maxCoords': 'a point has at most 3 coordinates',
  'scene.noEquals': 'an equals sign is not allowed here',
  'scene.badExpr': 'expression not understood',
  'scene.undefinedName': 'undefined name “{name}”',
  'scene.ifArgs': 'If needs at least 2 arguments',
  'scene.functionExpr': 'Function is missing an expression',
  'scene.curveFormat': 'Curve should be written Curve(x(t), y(t), t, start, end)',
  'scene.sliderInline': 'Slider can only be written as “name = Slider(min, max, start)”',
  'scene.ownLine': '{name} must be on a line of its own',
  'scene.oneArg': '{name} takes exactly 1 argument',
  'scene.unknownCommand': 'unknown command “{name}”',
  'scene.regionArgs': 'Region arguments must be inequalities, e.g. x + y <= 4',
  'scene.duplicateName': 'the name “{name}” is already defined',
  'scene.reservedName': '“{name}” is a reserved word; use another name',
  'scene.zoomFormat': 'ZoomIn should be written ZoomIn(xmin, ymin, xmax, ymax)',
  'scene.sliderName': 'a slider needs a name, e.g. a = Slider(-2, 4, 1)',
  'scene.sliderFormat': 'Slider should be written Slider(min, max, start)',
  'scene.whatToDraw': 'cannot tell what this command should draw',
  'scene.internal': 'error: {msg}',

  // ---- Errors from the server, the phone plugin and the drawing pipeline ----
  'err.busy': 'The local model is busy with other requests (at most {max} at a time). Please try again shortly.',
  'err.no_image': 'No valid image received (JPG / PNG / WebP, up to 20 MB)',
  'err.empty_text': 'The problem text is empty',
  'err.bad_params': 'Some parameters are missing',
  'err.unreachable_ollama': 'Can’t connect to the local model server Ollama ({host}). Open the Ollama app, or run ollama serve in a terminal.',
  'err.unreachable_openai': 'Can’t connect to the local model server ({host}). Check that LM Studio, llama.cpp or a similar server is running.',
  'err.timeout_first': 'The local model did not start answering within {s} seconds (it may still be loading, or the computer is busy). Please try again shortly.',
  'err.timeout_idle': 'The local model stopped producing output for more than {s} seconds, so the request was stopped.',
  'err.timeout_total': 'This request did not finish within {s} seconds and was stopped. Try a faster model or raise LLM_TIMEOUT.',
  'err.model_missing': 'Model “{model}” was not found locally. Download it first: ollama pull {model}',
  'err.no_vision': 'Model “{model}” cannot read images. Switch to a vision model (for example qwen3.5:4b).',
  'err.llm_status': 'The local model returned an error ({status}): {msg}',
  'err.llm_error': 'Local model error: {msg}',
  'err.http_status': 'Request failed ({status})',
  'err.server_status': 'The server returned an error ({status})',
  'err.server_unreachable_base': 'Can’t reach the server at {base}. Check that it is running on the computer (npm run lan), that the phone and the computer are on the same Wi-Fi, and that the address and port are right.',
  'err.server_unreachable_local': 'Can’t reach this project’s server. Check that npm start is running.',
  'err.server_newer': 'The server is newer than this page. Reload the page or update the app.',
  'err.device_not_ready': 'The on-device model is not ready yet',
  'err.ollama_no_models': 'Ollama has no models yet',
  'err.device_status': 'On-device model error ({status})',
  'err.no_result': 'The local model did not return a usable analysis. Try again, or switch to a larger model.',
  'err.image_unreadable': 'This image can’t be read',
  'err.no_models': 'There are no model files on the phone yet. Put a model into the app’s Documents folder (the models folder) as described.',
  'err.image_invalid': 'Invalid image data',
  'err.load_model': 'The model file can’t be loaded ({name}); it may be incomplete, or memory may be short',
  'err.load_context': 'Could not create the model context; memory may be short',
  'err.load_lora': 'The LoRA file {file} can’t be loaded (it may not match the model)',
  'err.load_mmproj': 'The vision projector file can’t be loaded',
  'err.not_loaded': 'The model is not loaded',
  'err.no_mmproj': 'The vision projector mmproj.gguf was not found, so for now problems can only be typed in',
  'err.no_model': 'There are no model files on the phone yet. Put a model into the app’s Documents folder: {dir}',
  'err.image_read': 'The image can’t be read (JPG and PNG are supported)',
  'err.image_process': 'Image processing failed',
  'err.image_process_rc': 'Image processing failed ({rc})',
  'err.too_long_image': 'The problem or image is too large for the model’s context length',
  'err.too_long': 'The problem is too long for the model’s context length',
  'err.bad_grammar': 'The output-format grammar is invalid',
  'err.decode_image': 'Error while processing the image and problem',
  'err.decode_prompt': 'Error while processing the problem',
  'err.decode_generate': 'Error while generating',
  'err.decode_system': 'Error while processing the system prompt',
  'err.cancelled': 'Cancelled',
};
