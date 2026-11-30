(function (root) {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function rect(x, y, w, h, fill, attrs = {}) {
    const el = document.createElementNS(SVG_NS, 'rect');
    el.setAttribute('x', String(x));
    el.setAttribute('y', String(y));
    el.setAttribute('width', String(w));
    el.setAttribute('height', String(h));
    el.setAttribute('fill', fill);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function addBlocks(parent, blocks) {
    for (const [x, y, w, h, fill, attrs] of blocks) {
      parent.appendChild(rect(x, y, w, h, fill, attrs));
    }
  }

  function addOutlinedRect(parent, x, y, w, h, fill, outline = '#1b1410') {
    parent.appendChild(rect(x, y, w, h, outline));
    if (w > 2 && h > 2) {
      parent.appendChild(rect(x + 1, y + 1, w - 2, h - 2, fill));
    }
  }

  function renderGatoScene(container) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 192 144');
    svg.setAttribute('width', '144');
    svg.setAttribute('height', '108');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('class', 'gato-svg');

    const O = '#1b1410';
    const FUR_MID = '#d98236';
    const FUR_DARK = '#b86322';
    const FUR_LIGHT = '#f0ad5e';
    const FUR_HI = '#f7c583';
    const FUR_STRIPE = '#994916';
    const CREAM = '#fff1cc';
    const CREAM_SHADE = '#ebd7aa';
    const CHEEK = '#f28482';
    const EAR_IN = '#f3b888';

    const CHAIR_DARK = '#211e1c';
    const CHAIR_MID = '#37312d';
    const CHAIR_HI = '#4e453f';
    const CHAIR_RIM = '#635851';

    const HP_DARK = '#25291e';
    const HP_PAD = '#1e2119';
    const HP_PAD_HI = '#34392b';
    const HP_MID = '#4c523e';
    const HP_SAGE = '#6c7557';
    const HP_LIGHT = '#8e9972';
    const HP_SPEC = '#b4bf96';
    const HP_METAL = '#8a8d86';

    const CRT_LIGHT = 'var(--crt-light, #e3d6af)';
    const CRT_HI = 'var(--crt-hi, #f0e7ca)';
    const CRT_MID = 'var(--crt-mid, #b8a77d)';
    const CRT_DARK = 'var(--crt-dark, #6e6045)';
    const CRT_REAR = 'var(--crt-rear, #968766)';
    const CRT_GLASS = '#000000';

    const DESK_TOP = 'var(--desk-top, #7d482d)';
    const DESK_HI = 'var(--desk-hi, #96593a)';
    const DESK_GRAIN = 'var(--desk-grain, #6c3b23)';
    const DESK_DARK = 'var(--desk-dark, #5b301b)';
    const DESK_FRONT = 'var(--desk-front, #4d2817)';
    const DESK_FRONT_HI = 'var(--desk-front-hi, #663822)';

    // 1. Soft stepped drop shadow under angled desk
    addBlocks(svg, [
      [8, 134, 30, 2, 'rgba(15, 10, 8, 0.24)'],
      [38, 133, 30, 2, 'rgba(15, 10, 8, 0.24)'],
      [68, 132, 30, 2, 'rgba(15, 10, 8, 0.24)'],
      [98, 131, 30, 2, 'rgba(15, 10, 8, 0.24)'],
      [128, 130, 44, 2, 'rgba(15, 10, 8, 0.22)']
    ]);

    // 2. Detailed Office Chair Backrest behind Gato (x=5..33, y=50..98)
    addBlocks(svg, [
      // Rounded silhouette outline
      [7, 50, 24, 48, O],
      [5, 52, 28, 44, O],
      // Main cushion & frame
      [8, 51, 22, 46, CHAIR_DARK],
      [6, 53, 26, 42, CHAIR_DARK],
      [9, 53, 20, 40, CHAIR_MID],
      // Left cushion bolster & top highlight
      [9, 53, 5, 38, CHAIR_HI],
      [10, 54, 2, 28, CHAIR_RIM],
      // Subtle vertical backrest stitching seams
      [16, 56, 1, 32, CHAIR_DARK],
      [23, 56, 1, 32, CHAIR_DARK],
      [17, 57, 1, 26, CHAIR_HI]
    ]);

    // 3. Balanced Chibi Gato with Subtle Cat Silhouette Features (ears, soft rounded cheeks, curled tail)
    const tailGroup = document.createElementNS(SVG_NS, 'g');
    tailGroup.setAttribute('class', 'gato-tail');
    addBlocks(tailGroup, [
      // Curled striped cat tail peeking beside chair backrest (x=18..29, y=70..95)
      [22, 87, 8, 8, O],
      [19, 81, 7, 10, O],
      [18, 73, 6, 10, O],
      [20, 70, 6, 6, O],
      [23, 88, 6, 6, FUR_MID],
      [20, 82, 5, 8, FUR_MID],
      [19, 74, 4, 8, FUR_LIGHT],
      [21, 71, 4, 4, FUR_LIGHT],
      [21, 71, 3, 2, CREAM], // cream tail tip
      [20, 77, 3, 2, FUR_STRIPE],
      [21, 84, 3, 2, FUR_STRIPE]
    ]);
    svg.appendChild(tailGroup);

    addBlocks(svg, [
      // Far-side shoulder hint reaching toward keyboard
      [58, 72, 11, 20, O],
      [59, 73, 9, 18, FUR_DARK],

      // Cozy chibi torso with softly rounded shoulders & lower hip
      [30, 65, 37, 4, O],
      [28, 67, 41, 6, O],
      [27, 71, 43, 24, O],
      [29, 93, 39, 6, O],

      // Torso fill & shading
      [31, 66, 35, 4, FUR_MID],
      [29, 68, 39, 5, FUR_MID],
      [28, 72, 41, 22, FUR_MID],
      [30, 93, 37, 4, FUR_MID],
      [29, 68, 8, 25, FUR_LIGHT],
      [30, 70, 4, 20, FUR_HI],
      // Back tabby stripes
      [34, 74, 7, 2, FUR_STRIPE],
      [33, 80, 8, 2, FUR_STRIPE],
      [35, 86, 6, 2, FUR_STRIPE],
      // Soft cream chest bib
      [53, 68, 13, 4, CREAM],
      [52, 71, 15, 22, CREAM],
      [53, 92, 13, 5, CREAM],
      [51, 72, 2, 20, CREAM_SHADE],
      [64, 72, 2, 20, CREAM_SHADE]
    ]);

    // Softly Tapered Chibi Cat Ears (triangular tips, framed cleanly inside headband)
    const earsGroup = document.createElementNS(SVG_NS, 'g');
    earsGroup.setAttribute('class', 'gato-ears');
    addBlocks(earsGroup, [
      // Left ear
      [37, 17, 4, 3, O],
      [35, 19, 8, 4, O],
      [34, 22, 11, 7, O],
      [38, 19, 2, 2, FUR_LIGHT],
      [36, 21, 6, 4, FUR_MID],
      [35, 24, 9, 5, FUR_MID],
      [36, 22, 2, 6, FUR_LIGHT],
      [39, 22, 3, 6, EAR_IN],
      [40, 24, 2, 4, CHEEK],

      // Right ear
      [62, 17, 4, 3, O],
      [60, 19, 8, 4, O],
      [58, 22, 11, 7, O],
      [63, 19, 2, 2, FUR_LIGHT],
      [61, 21, 6, 4, FUR_MID],
      [59, 24, 9, 5, FUR_MID],
      [60, 22, 3, 6, EAR_IN],
      [61, 24, 2, 4, CHEEK]
    ]);
    svg.appendChild(earsGroup);

    addBlocks(svg, [
      // Headphone Arch (curved smoothly over chibi head & ears)
      [41, 10, 22, 2, O],
      [38, 11, 28, 2, O],
      [35, 13, 34, 4, O],
      [32, 16, 7, 20, O],
      [65, 16, 6, 16, O],
      // Outer matte sage band + top specular highlight
      [41, 12, 22, 3, HP_MID],
      [38, 13, 28, 3, HP_MID],
      [42, 12, 20, 1, HP_SPEC],
      [39, 13, 26, 1, HP_LIGHT],
      // Cushioned dark inner headband pad
      [42, 15, 20, 2, HP_PAD],
      [44, 15, 16, 1, HP_PAD_HI],
      // Side headband stems & metallic adjustment sliders
      [33, 17, 5, 16, HP_MID],
      [34, 18, 2, 12, HP_LIGHT],
      [33, 31, 5, 3, HP_METAL],
      [34, 32, 3, 1, '#c8ccc4'],
      [66, 17, 4, 11, HP_DARK],
      [67, 18, 2, 8, HP_MID],

      // Chibi Cat Head (classic compact cute face with gently rounded crown, cheeks & jaw)
      [34, 27, 36, 4, O],
      [30, 29, 44, 5, O],
      [28, 32, 48, 26, O],
      [29, 56, 46, 6, O],
      [33, 60, 38, 6, O],

      // Head Fur Fill
      [35, 28, 34, 4, FUR_MID],
      [31, 30, 42, 5, FUR_MID],
      [29, 33, 46, 24, FUR_MID],
      [30, 56, 44, 5, FUR_MID],
      [34, 60, 36, 4, FUR_MID],

      // Forehead & crown light fur
      [33, 29, 34, 9, FUR_LIGHT],
      [37, 30, 24, 4, FUR_HI],
      // Subtle cheek highlight
      [29, 49, 3, 4, FUR_LIGHT],
      // Forehead tabby stripes
      [44, 28, 3, 6, FUR_STRIPE],
      [49, 28, 4, 8, FUR_STRIPE],
      [55, 28, 3, 6, FUR_STRIPE],

      // Classic Cute Chibi Cream Muzzle (flat-front cozy face, softly rounded bottom)
      [73, 46, 6, 14, O],
      [75, 48, 5, 10, O],
      [59, 44, 14, 5, CREAM],
      [54, 48, 24, 12, CREAM],
      [56, 59, 18, 4, CREAM_SHADE],

      // Expressive glossy eye with catchlight & subtle brow
      [61, 38, 8, 8, O],
      [62, 37, 6, 1, FUR_DARK],
      [62, 39, 6, 6, O],
      [63, 39, 3, 3, '#ffffff'],
      [66, 43, 1, 1, '#a8b8c8'],

      // Rosy blushed cheeks, tiny nose, :3 mouth & crisp 1px whiskers
      [52, 50, 6, 4, CHEEK],
      [53, 51, 2, 1, '#fca9a7'],
      [74, 50, 4, 4, CHEEK],
      [72, 48, 3, 2, O],
      [72, 48, 1, 1, '#5e2c26'],
      [67, 54, 4, 2, O],
      [71, 56, 4, 2, O],
      [75, 55, 2, 1, O],
      // Whiskers
      [80, 51, 4, 1, CREAM],
      [80, 54, 5, 1, CREAM_SHADE],
      [80, 57, 4, 1, CREAM],

      // Ultra-Detailed Studio Headphone Earcup (x=30..49, y=34..60)
      [31, 34, 16, 26, O],
      [29, 36, 20, 22, O],
      [32, 35, 14, 24, HP_PAD],
      [30, 37, 18, 20, HP_PAD],
      [45, 38, 3, 18, HP_PAD_HI],
      [32, 37, 13, 20, HP_DARK],
      [31, 39, 15, 16, HP_DARK],
      [33, 38, 11, 18, HP_MID],
      [32, 40, 13, 14, HP_MID],
      [33, 38, 10, 2, HP_LIGHT],
      [33, 38, 2, 15, HP_LIGHT],
      [34, 39, 4, 1, HP_SPEC],
      [36, 41, 7, 12, HP_DARK],
      [35, 43, 9, 8, HP_DARK],
      [37, 42, 5, 10, HP_SAGE],
      [36, 44, 7, 6, HP_SAGE],
      [37, 42, 4, 1, HP_SPEC],
      [38, 45, 3, 1, HP_DARK],
      [38, 47, 3, 1, HP_DARK],
      [38, 49, 3, 1, HP_DARK],
      [37, 51, 2, 1, '#9be07c'],
      // Swivel yoke bracket & cable
      [35, 33, 5, 4, HP_METAL],
      [36, 34, 3, 2, '#c8ccc4'],
      [36, 60, 2, 4, O],
      [34, 63, 2, 3, O],

      // Far-side Earcup peeking around right cheek
      [74, 37, 6, 12, O],
      [75, 38, 5, 10, HP_PAD],
      [76, 39, 3, 8, HP_MID],
      [77, 40, 1, 5, HP_LIGHT]
    ]);

    // 4. Smoothly Stepped 3/4 Diagonal Desk Facing Gato (x=6..182, y=88..134)
    // Smooth 1px-level diagonal bevels across the entire front & sides so there are no bumpy notches
    addBlocks(svg, [
      // Back-to-front tabletop silhouette (3/4 oblique perspective angled smoothly toward Gato)
      [42, 88, 140, 3, O],
      [37, 90, 145, 3, O],
      [32, 92, 149, 3, O],
      [27, 94, 153, 4, O],
      [22, 97, 157, 4, O],
      [17, 100, 161, 4, O],
      [12, 103, 165, 5, O],
      [8, 107, 168, 6, O],
      [6, 112, 168, 12, O],

      // Warm wood tabletop surface with subtle 1px plank grain
      [43, 89, 138, 2, DESK_DARK],
      [38, 91, 143, 2, DESK_TOP],
      [33, 93, 147, 2, DESK_HI],
      [28, 95, 151, 3, DESK_TOP],
      [23, 98, 155, 3, DESK_HI],
      [18, 101, 159, 3, DESK_TOP],
      [13, 104, 163, 4, DESK_HI],
      [9, 108, 166, 5, DESK_TOP],
      [7, 113, 166, 10, DESK_HI],

      // Subtle 1px horizontal/angled wood grain lines for texture
      [18, 106, 26, 1, DESK_GRAIN],
      [130, 102, 34, 1, DESK_GRAIN],
      [92, 115, 42, 1, DESK_GRAIN],
      [18, 119, 28, 1, DESK_GRAIN],
      [120, 120, 44, 1, DESK_GRAIN],

      // Smoothly stepped diagonal front edge rising gently 1px per ~28px from y=124 to y=119
      [6, 124, 30, 10, O],
      [35, 123, 30, 10, O],
      [64, 122, 30, 10, O],
      [93, 121, 30, 10, O],
      [122, 120, 26, 10, O],
      [147, 119, 27, 10, O],

      // Smooth front lip highlight + wood apron face
      [8, 125, 27, 1, DESK_FRONT_HI],
      [35, 124, 29, 1, DESK_FRONT_HI],
      [64, 123, 29, 1, DESK_FRONT_HI],
      [93, 122, 29, 1, DESK_FRONT_HI],
      [122, 121, 25, 1, DESK_FRONT_HI],
      [147, 120, 25, 1, DESK_FRONT_HI],

      [8, 126, 27, 6, DESK_FRONT],
      [35, 125, 29, 6, DESK_FRONT],
      [64, 124, 29, 6, DESK_FRONT],
      [93, 123, 29, 6, DESK_FRONT],
      [122, 122, 25, 6, DESK_FRONT],
      [147, 121, 25, 6, DESK_FRONT],

      // Clean mitered right-side corner & thickness edge (no overhanging notches)
      [172, 116, 4, 11, O],
      [174, 112, 4, 11, O],
      [176, 108, 4, 11, O],
      [178, 104, 4, 10, O],
      [172, 117, 2, 9, DESK_DARK],
      [174, 113, 2, 9, DESK_DARK],
      [176, 109, 2, 9, DESK_DARK],
      [178, 105, 2, 8, DESK_DARK]
    ]);

    // 5. Larger Detailed 2000s CRT Monitor (x=85..190, y=2..102) with Pure AMOLED Black Screen
    addBlocks(svg, [
      // Swivel/tilt pedestal & base on desk
      [122, 90, 32, 8, O],
      [124, 92, 28, 4, CRT_DARK],
      [126, 92, 24, 2, CRT_REAR],
      [114, 96, 48, 6, O],
      [116, 98, 44, 2, CRT_MID],
      [116, 98, 28, 1, CRT_LIGHT],

      // Tapered 2000s CRT rear housing ("backside hump") on right
      [168, 9, 15, 76, O],
      [170, 11, 11, 72, CRT_REAR],
      [170, 11, 9, 5, CRT_MID],
      [170, 77, 11, 6, CRT_DARK],
      // Rearmost CRT neck taper
      [181, 21, 9, 52, O],
      [182, 23, 6, 48, CRT_DARK],
      [182, 23, 4, 4, CRT_REAR],
      // Classic rear ventilation louver slots (crisp 1px-spaced slots)
      [173, 20, 6, 2, O],
      [173, 25, 6, 2, O],
      [173, 30, 6, 2, O],
      [173, 35, 6, 2, O],
      [173, 40, 6, 2, O],

      // Diagonal-perspective front bezel (x=88..170, y=2..92)
      [88, 2, 82, 90, O],
      [90, 4, 78, 86, CRT_MID],
      // Crisp stepped top & left bezel highlights + bottom/right shadows
      [90, 4, 48, 3, CRT_LIGHT],
      [138, 5, 28, 2, CRT_LIGHT],
      [92, 4, 34, 1, CRT_HI],
      [90, 4, 3, 84, CRT_LIGHT],
      [165, 6, 3, 83, CRT_DARK],
      [92, 87, 75, 3, CRT_DARK],

      // Left bezel thickness edge facing Gato
      [85, 5, 4, 84, O],
      [87, 7, 2, 80, CRT_REAR],
      [87, 7, 1, 76, CRT_MID],

      // Recessed inner screen frame + Pure AMOLED Black CRT Glass (x=94..166, y=8..82 -> 72x74px)
      [92, 6, 76, 78, O],
      [93, 7, 74, 76, '#141414'],
      [94, 8, 72, 74, CRT_GLASS],

      // Front panel monitor controls: recessed buttons, tiny brand badge & glowing power LED
      [97, 84, 5, 2, CRT_DARK],
      [104, 84, 5, 2, CRT_DARK],
      [126, 84, 10, 2, CRT_REAR],
      [156, 83, 6, 4, '#568c40'],
      [157, 84, 4, 2, '#8cd16d'],
      [158, 84, 2, 1, '#c8f7b0']
    ]);

    // Alarm flash layer covering CRT glass
    const alarmOverlay = document.createElementNS(SVG_NS, 'rect');
    alarmOverlay.setAttribute('id', 'alarm-pit');
    alarmOverlay.setAttribute('x', '94');
    alarmOverlay.setAttribute('y', '8');
    alarmOverlay.setAttribute('width', '72');
    alarmOverlay.setAttribute('height', '74');
    alarmOverlay.setAttribute('fill', '#c38a42');
    alarmOverlay.setAttribute('opacity', '0');
    svg.appendChild(alarmOverlay);

    // 6. Angled Mechanical Keyboard Closer to & Facing Gato (x=62..108, y=88..108)
    // Slanted `\` so the front/spacebar edge faces down-left toward Gato and the back/Esc edge faces up-right toward the monitor!
    addBlocks(svg, [
      // Keyboard cord curving cleanly from back-right of keyboard to monitor
      [94, 87, 3, 2, O],
      [97, 86, 5, 2, O],
      [102, 85, 6, 2, O],

      // Angled 3D chassis (`\` slant facing Gato on the left)
      [62, 88, 38, 4, O],
      [64, 91, 38, 4, O],
      [66, 94, 38, 4, O],
      [68, 97, 38, 4, O],
      [70, 100, 38, 7, O],

      // Beige chassis & lower 3D front lip facing Gato
      [64, 89, 34, 3, CRT_MID],
      [66, 92, 34, 3, CRT_MID],
      [68, 95, 34, 3, CRT_MID],
      [70, 98, 34, 3, CRT_LIGHT],
      [71, 101, 35, 3, CRT_LIGHT],
      [71, 104, 35, 2, CRT_DARK], // Front lip shadow facing Gato/viewer

      // Recessed keywell
      [65, 90, 32, 3, '#4f4532'],
      [67, 93, 32, 3, '#4f4532'],
      [69, 96, 33, 3, '#4f4532'],
      [71, 99, 33, 3, '#4f4532'],

      // Row 1 (Back row toward monitor: Esc + F-keys)
      [66, 90, 3, 2, CHEEK], // Accent Esc key
      [70, 90, 3, 2, CREAM],
      [74, 90, 3, 2, CREAM],
      [78, 90, 3, 2, CREAM],
      [82, 90, 3, 2, CREAM],
      [86, 90, 3, 2, CREAM],
      [90, 90, 6, 2, CRT_LIGHT],

      // Row 2 (Number/QWERTY row)
      [68, 93, 4, 2, CRT_LIGHT],
      [73, 93, 3, 2, CREAM],
      [77, 93, 3, 2, CREAM],
      [81, 93, 3, 2, CREAM],
      [85, 93, 3, 2, CREAM],
      [89, 93, 3, 2, CREAM],
      [93, 93, 5, 2, CRT_LIGHT],

      // Row 3 (Home row + Accent Enter key)
      [70, 96, 4, 2, CRT_LIGHT],
      [75, 96, 3, 2, CREAM],
      [79, 96, 3, 2, CREAM],
      [83, 96, 3, 2, CREAM],
      [87, 96, 3, 2, CREAM],
      [91, 96, 8, 2, FUR_LIGHT], // Accent Enter key cleanly inside keywell

      // Row 4 (Front edge closest to Gato: Modifiers + Wide Spacebar!)
      [72, 99, 4, 2, CRT_LIGHT],
      [77, 99, 3, 2, CREAM],
      [81, 99, 13, 2, CREAM], // Wide Spacebar facing Gato!
      [95, 99, 3, 2, CREAM],
      [99, 99, 4, 2, CRT_LIGHT],

      // Gato's left arm & paw resting smoothly on the front-left corner of the keyboard
      [58, 76, 9, 16, O],
      [59, 77, 7, 14, FUR_MID],
      [60, 78, 3, 11, FUR_LIGHT]
    ]);

    const pawGroup = document.createElementNS(SVG_NS, 'g');
    pawGroup.setAttribute('class', 'gato-paw');
    addBlocks(pawGroup, [
      [59, 89, 9, 8, O],
      [60, 90, 7, 6, CREAM],
      [64, 93, 1, 3, FUR_MID],
      [61, 94, 5, 2, CREAM_SHADE]
    ]);
    svg.appendChild(pawGroup);

    // 7. Detailed Mouse on Gato's Right-Hand Side (x=48..76, y=110..126) + Right Arm & Paw
    addBlocks(svg, [
      // Mouse cord curving smoothly toward monitor/keyboard back
      [75, 114, 5, 2, O],
      [79, 113, 6, 2, O],
      [84, 111, 7, 2, O],

      // Ergonomic rounded mouse shell (26x16px)
      [50, 110, 24, 16, O],
      [48, 113, 28, 10, O],
      [51, 111, 22, 14, CRT_LIGHT],
      [49, 114, 26, 8, CRT_LIGHT],
      [51, 111, 16, 2, CRT_HI],   // Top highlight
      [50, 122, 24, 3, CRT_MID],  // Lower 3D mouse side
      [51, 124, 22, 1, CRT_DARK],

      // Detailed click buttons & grooved scroll wheel
      [62, 111, 2, 10, O],         // Vertical button split
      [64, 111, 9, 5, CREAM],      // Right/upper click button
      [65, 112, 6, 2, CRT_HI],
      [64, 118, 9, 4, CRT_MID],    // Left/lower click button
      [61, 115, 4, 4, '#24211f'],  // Grooved scroll wheel
      [62, 116, 2, 1, '#5a534d'],
      [60, 116, 14, 2, O],         // Center horizontal button seam

      // Gato's right arm curving smoothly from shoulder down onto mouse paw
      [40, 72, 11, 5, O],
      [38, 75, 13, 37, O],
      [41, 73, 9, 4, FUR_LIGHT],
      [39, 76, 11, 35, FUR_LIGHT],
      [40, 77, 4, 31, FUR_HI],
      [45, 76, 4, 33, FUR_MID],
      [41, 86, 4, 2, FUR_STRIPE],
      [41, 94, 4, 2, FUR_STRIPE],
      // Rounded right paw on mouse
      [45, 106, 11, 3, O],
      [43, 108, 14, 9, O],
      [46, 107, 9, 3, CREAM],
      [44, 109, 12, 7, CREAM],
      [46, 108, 6, 2, '#ffffff'],
      [51, 112, 2, 4, FUR_MID], // paw toe divider
      [46, 114, 8, 2, CREAM_SHADE]
    ]);

    // 8. Detailed Steaming Tea/Coffee Mug in Front-Left Foreground (x=7..31, y=97..126)
    addBlocks(svg, [
      // Curved D-handle on left
      [7, 105, 5, 11, O],
      [8, 107, 3, 7, CRT_MID],
      [9, 108, 2, 5, DESK_TOP], // hollow inside handle!
      // Mug body with cylindrical shading
      [11, 97, 20, 29, O],
      [12, 98, 18, 27, CRT_LIGHT],
      [13, 100, 3, 22, CRT_HI],
      [23, 102, 7, 23, CRT_MID],
      [27, 104, 3, 20, CRT_DARK],
      [12, 123, 18, 2, CRT_DARK],
      // Rich coffee surface + highlight rim
      [12, 98, 18, 5, '#3b1d12'],
      [14, 99, 13, 2, '#5e3222'],
      [15, 99, 5, 1, '#854d38']
    ]);

    const steam = document.createElementNS(SVG_NS, 'g');
    steam.setAttribute('class', 'coffee-steam');
    addBlocks(steam, [
      // Left curling plume (rising cleanly over dark chair cushion left of tail)
      [13, 92, 3, 5, 'rgba(255, 250, 238, 0.90)'],
      [12, 87, 3, 5, 'rgba(255, 250, 238, 0.80)'],
      [14, 82, 3, 5, 'rgba(255, 250, 238, 0.68)'],
      [13, 77, 2, 5, 'rgba(255, 250, 238, 0.52)'],
      [14, 73, 2, 3, 'rgba(255, 250, 238, 0.34)'],
      // Right curling plume
      [18, 93, 2, 4, 'rgba(255, 250, 238, 0.85)'],
      [17, 88, 2, 5, 'rgba(255, 250, 238, 0.72)'],
      [18, 84, 2, 4, 'rgba(255, 250, 238, 0.56)'],
      [17, 80, 2, 3, 'rgba(255, 250, 238, 0.38)']
    ]);
    svg.appendChild(steam);

    container.appendChild(svg);

    return {
      svg,
      alarmOverlay,
      setWedgeFraction() {},
      setMood(state, isPaused = false, isBreak = false) {
        svg.classList.toggle('is-focusing', state === 'timer' && !isPaused && !isBreak);
        svg.classList.toggle('is-break', state === 'timer' && !isPaused && Boolean(isBreak));
        svg.classList.toggle('is-paused', state === 'timer' && Boolean(isPaused));
        svg.classList.toggle('is-alarm', state === 'alarm');
      },
      setAlarmColor(colorOrNull) {
        if (!colorOrNull) {
          alarmOverlay.setAttribute('opacity', '0');
        } else {
          alarmOverlay.setAttribute('fill', colorOrNull);
          alarmOverlay.setAttribute('opacity', '0.9');
        }
      }
    };
  }

  root.GatoSvg = {
    renderGatoScene
  };
})(window);
