/*
 * AM Temperamentum: how the page behaves.
 *
 * The page works without any library: every control sets the final state at once.
 * Anime.js is loaded afterwards and adds the motion. It never loads for people who asked for less motion.
 */
(() => {
  'use strict';

  const CDN = 'https://cdn.jsdelivr.net/npm/animejs@5.1.0/dist/bundles/anime.umd.min.js';
  const CDN_HASH = 'sha384-iPkoX31NHApkZUo1M77l5rNrymIkzvnQjSznutsIvMYvMGwEC/ZpycN6St1yfny5';
  const LOCAL = 'js/vendor/anime.umd.min.js';          // the same file, for when the CDN is out of reach
  const FONT = '"AM Temperamentum"';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const clamp = (min, x, max) => Math.min(max, Math.max(min, x));
  const comma = (x, digits) => x.toFixed(digits).replace('.', ',').replace('-', '−');
  const press = (buttons, chosen) => buttons.forEach((b) => b.setAttribute('aria-pressed', b === chosen));

  const root = document.documentElement;
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const roomForTwoLines = matchMedia('(min-width: 600px)');
  let anime = null;                                   // the library, once it is here
  const moving = () => anime !== null && !quiet.matches;

  // A timeout that does not run out while the tab is in the background. Returns a function that cancels it.
  const after = (ms, then) => {
    let id = 0;
    const arm = (wait) => { id = setTimeout(() => (document.hidden ? arm(600) : then()), wait); };
    arm(ms);
    return () => clearTimeout(id);
  };

  // Calls back when `share` of an element comes into view and when it leaves the screen altogether.
  const watch = (element, share, { enter, less, gone }) => {
    new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= share) enter?.();
      else if (entry.isIntersecting) less?.();
      else { less?.(); gone?.(); }
    }, { threshold: [0, share] }).observe(element);
  };


  /* ---------- Moods ----------
     Colours live in the style sheet. Here is the temper: how the big word and the strings move.
       rest       weight of letter i (0...12) of the big word at rest
       k, c, d    stiffness, coupling with the neighbours, damping of a letter
       lag        delay between letters when the mood changes, s
       hz, ring   pitch and decay of a string; amp: how far it swings */

  const MOODS = {
    melancholic: { rest: (i) => 300 + 500 * (i / 12) ** 1.05,           k: 9,   c: 62,  d: 1.1, lag: .06,  hz: 3.2, ring: 1.1, amp: 1 },
    phlegmatic:  { rest: () => 450,                                     k: 30,  c: 40,  d: 9,   lag: .085, hz: 2.2, ring: 3.2, amp: .6 },
    sanguine:    { rest: (i) => 550 - 250 * Math.cos(i * Math.PI / 3),  k: 60,  c: 320, d: 2.2, lag: .045, hz: 6,   ring: 1.6, amp: 1.2 },
    choleric:    { rest: () => 800,                                     k: 150, c: 420, d: 4.2, lag: .014, hz: 9,   ring: 2.2, amp: 1.5 }
  };
  const mood = () => MOODS[root.dataset.mood];

  const setMood = (name) => {
    if (name === root.dataset.mood) return;
    root.dataset.mood = name;
    $$('button[data-mood]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mood === name));
    $('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--ground').trim();
    word.retune();
    strings.pluck(1, .8, 1);
    strings.pluck(0, .3, 1);
  };


  /* ---------- Strings ----------
     Every line between two sections is a string. Crossing it with the pointer plucks it at that place. */

  const strings = (() => {
    const lines = $$('.string').map((svg) => ({ svg, path: $('path', svg), sound: null }));
    const FLAT = 'M0 .5H1000', HARMONICS = 7, STEPS = 72;

    // The shape of a string plucked at `at` (0...1), `t` seconds later: a sum of its first harmonics.
    const shape = ({ hz, ring }, at, swing, t) => {
      const part = [];
      for (let n = 1; n <= HARMONICS; n++) {
        part[n] = 2 * Math.sin(n * Math.PI * at) / (n * n * Math.PI ** 2 * at * (1 - at))
          * Math.cos(2 * Math.PI * hz * n * t) * Math.exp(-ring * t * (1 + .35 * (n - 1)));
      }
      let d = 'M0 .5';
      for (let s = 1; s <= STEPS; s++) {
        let y = 0;
        for (let n = 1; n <= HARMONICS; n++) y += part[n] * Math.sin(n * Math.PI * s / STEPS);
        d += `L${(s / STEPS * 1000).toFixed(1)} ${(y * swing + .5).toFixed(2)}`;
      }
      return d;
    };

    const pluck = (index, at, force) => {
      const line = lines[index], m = mood();
      if (!moving() || !line) return;
      const swing = 24 * m.amp * force;
      at = clamp(.03, at, .97);
      line.sound?.pause();
      line.sound = anime.createTimer({
        duration: Math.log(swing / .3) / m.ring * 1000,          // until the swing is under a third of a pixel
        onUpdate: (timer) => line.path.setAttribute('d', shape(m, at, swing, timer.currentTime / 1000)),
        onComplete: () => line.path.setAttribute('d', FLAT)
      });
    };
    const still = () => lines.forEach((line) => { line.sound?.pause(); line.path.setAttribute('d', FLAT); });

    let last = null;
    addEventListener('pointermove', ({ clientX: x, clientY: y }) => {
      const was = last;
      last = { x, y };
      if (!was || !moving()) return;
      lines.forEach(({ svg }, i) => {
        const box = svg.getBoundingClientRect();
        if ((was.y - box.top) * (y - box.top) < 0) pluck(i, (x - box.left) / box.width, Math.min(1, .35 + Math.abs(y - was.y) / 60));
      });
    }, { passive: true });

    // Each of the lower strings sounds once when it first comes into view.
    lines.slice(2).forEach(({ svg }, i) => {
      const eye = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting && moving()) { eye.disconnect(); pluck(i + 2, .3, .9); }
      }, { rootMargin: '-12% 0px' });
      eye.observe(svg);
    });

    return { pluck, still };
  })();


  /* ---------- The big word ----------
     Thirteen letters on springs, tied to their neighbours. The pointer pushes them towards the opposite weight.
     Every line keeps its measure: what the weights take or give, the space between the letters returns.
     Advances and kerning are measured from the font itself. The side bearings of the letters that begin or end
     a line are listed, because browsers round them. All in thousandths of em, Light to ExtraBold. */

  const word = (() => {
    const box = $('.word');
    const letters = $$('.word__letter', box).map((el, i) => ({ el, i, char: el.textContent, w: mood().rest(i), rest: mood().rest(i), v: 0 }));
    const MASTERS = [300, 400, 500, 600, 700, 800];
    const LEFT = { T: [33, 26, 25, 24, 22, 20], p: [82, 76, 70, 64, 57, 50], m: [82, 76, 70, 64, 57, 50], t: [23, 27, 22, 15, 10, 2] };
    const RIGHT = { a: [79, 73, 67, 60, 54, 47], n: [77, 67, 62, 56, 51, 45], m: [76, 68, 62, 56, 51, 44] };
    let table = null, aim = null, loop = null, change = null;

    const measure = () => {
      const pen = document.createElement('canvas').getContext('2d');
      const widths = (text) => MASTERS.map((w) => { pen.font = `${w} 1000px ${FONT}`; return pen.measureText(text).width; });
      const advance = {}, kern = {};
      letters.forEach(({ char }, i) => {
        advance[char] = widths(char);
        if (i) {
          const pair = letters[i - 1].char + char;
          kern[pair] = widths(pair).map((w, n) => w - advance[pair[0]][n] - advance[char][n]);
        }
      });
      table = { advance, kern };
      paint();
    };
    // A value between the masters.
    const at = (row, w) => {
      const x = clamp(0, (w - 300) / 100, 5), i = Math.min(4, Math.floor(x));
      return row[i] + (row[i + 1] - row[i]) * (x - i);
    };

    const rows = () => (roomForTwoLines.matches
      ? $$('.word__line', box).map((el) => [el, '--wide'])
      : $$('.word__part', box).map((el) => [el, '--tall'])
    ).map(([el, name]) => ({ measure: +el.style.getPropertyValue(name) * 1000, set: letters.filter((l) => el.contains(l.el)) }));

    const paint = () => {
      letters.forEach((l) => { l.el.style.fontWeight = l.w.toFixed(1); });
      if (!table) return;
      for (const { measure: full, set } of rows()) {
        const first = set[0], end = set[set.length - 1], start = at(LEFT[first.char], first.w);
        const kerns = set.slice(1).map((l, i) => at(table.kern[set[i].char + l.char], (set[i].w + l.w) / 2));
        const ink = set.reduce((sum, l) => sum + at(table.advance[l.char], l.w), 0) - start - at(RIGHT[end.char], end.w) + kerns.reduce((a, b) => a + b, 0);
        const gap = (full - ink) / (set.length - 1);
        set.forEach((l, i) => { l.el.style.marginLeft = `${((i ? kerns[i - 1] + gap : -start) / 1000).toFixed(4)}em`; });
      }
    };

    const settle = () => { letters.forEach((l) => { l.rest = mood().rest(l.i); l.w = l.rest; l.v = 0; }); paint(); };
    const opposite = (l) => (l.rest > 550 ? 300 : 800);

    const step = (dt) => {
      const m = mood(), h = dt / 4;
      for (let pass = 0; pass < 4; pass++) {
        const off = letters.map((l) => l.w - l.rest);
        letters.forEach((l, i) => {
          const before = off[i - 1] ?? off[i], next = off[i + 1] ?? off[i], push = aim ? aim[i] : 0;
          const force = m.c * (before + next - 2 * off[i]) - m.k * off[i] - m.d * l.v + 420 * push * (opposite(l) - l.w) - 14 * push * l.v;
          l.v += force * h;
        });
        letters.forEach((l) => {
          l.w += l.v * h;
          if (l.w < 300 || l.w > 800) { l.w = clamp(300, l.w, 800); l.v *= -.3; }
        });
      }
      const calm = !aim && (!change || change.completed) && letters.every((l) => Math.abs(l.v) < 1.5 && Math.abs(l.w - l.rest) < 1.5);
      if (calm) { loop.pause(); settle(); } else paint();
    };
    const wake = () => {
      loop ??= anime.createTimer({ autoplay: false, onUpdate: (timer) => step(Math.min(.04, timer.deltaTime / 1000)) });
      if (loop.paused) loop.play();
    };

    // How near the pointer is to every letter, 0...1.
    const touch = ({ clientX, clientY }) => {
      aim = letters.map((l) => {
        const r = l.el.getBoundingClientRect();
        const dx = (clientX - (r.left + r.right) / 2) / (r.height * .5), dy = (clientY - (r.top + r.height * .56)) / (r.height * .55);
        return Math.exp(-dx * dx - dy * dy);
      });
      if (moving()) { wake(); return; }
      letters.forEach((l, i) => { l.w = l.rest + (opposite(l) - l.rest) * aim[i]; });
      paint();
    };
    const leave = () => { aim = null; if (moving()) wake(); else settle(); };

    box.addEventListener('pointermove', touch);
    box.addEventListener('pointerdown', touch);
    box.addEventListener('pointerleave', leave);
    roomForTwoLines.addEventListener('change', paint);

    return {
      measure,
      // The new temper runs through the word from left to right; the springs follow it.
      retune: () => {
        if (!moving()) { settle(); return; }
        change?.pause();
        change = anime.animate(letters, { rest: (l) => mood().rest(l.i), duration: 520, ease: 'outExpo', delay: anime.stagger(mood().lag * 1000) });
        wake();
      },
      kick: () => { letters[0].v = 4200; letters[12].v = -5200; wake(); },
      still: () => { loop?.pause(); change?.pause(); aim = null; settle(); }
    };
  })();


  /* ---------- The circle ---------- */

  const circle = (() => {
    const slider = $('#temper'), figure = $('.circle__figure');
    const X = 311, Y = -265, ROUND = .5522847;             // centre of the letter; the handle of a true circle
    const say = { width: $('#n-width'), contrast: $('#n-contrast'), square: $('#n-square') };

    const oval = ({ w, h, kx, ky }) => {
      const a = kx * w, b = ky * h, l = X - w, r = X + w, t = Y - h, d = Y + h;
      return `M${X} ${t}C${X + a} ${t} ${r} ${Y - b} ${r} ${Y}C${r} ${Y + b} ${X + a} ${d} ${X} ${d}C${X - a} ${d} ${l} ${Y + b} ${l} ${Y}C${l} ${Y - b} ${X - a} ${t} ${X} ${t}Z`;
    };
    // 0 is drawn with compasses, 1 is the letter of the font, more is too much.
    const ring = (t) => {
      const mix = (a, b) => a + (b - a) * t;
      const outer = { w: mix(277, 263), h: 277, kx: mix(ROUND, 157 / 263), ky: mix(ROUND, 167 / 277) };
      const inner = { w: mix(193, 179), h: mix(193, 203), kx: mix(ROUND, 122 / 179), ky: mix(ROUND, 113 / 203) };
      return { outer, inner, d: oval(outer) + oval(inner) };
    };

    const make = (name, attributes) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', name);
      for (const key in attributes) el.setAttribute(key, attributes[key]);
      return el;
    };
    $$('.circle__fan').forEach((fan) => { for (let t = 0; t <= 3; t += .5) fan.append(make('path', { d: ring(t).d })); });
    const points = $('.circle__points');
    const ends = Array.from({ length: 8 }, () => points.appendChild(make('circle', { r: 4.5 })));
    const nodes = Array.from({ length: 4 }, () => points.appendChild(make('rect', { width: 11, height: 11 })));

    const draw = (t) => {
      const { outer, inner, d } = ring(t), arms = [], tips = [];
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const a = [X + sx * outer.kx * outer.w, Y + sy * outer.h], b = [X + sx * outer.w, Y + sy * outer.ky * outer.h];
        arms.push(`M${X} ${a[1]}L${a}M${b[0]} ${Y}L${b}`);
        tips.push(a, b);
      }
      $('.circle__shape', figure).setAttribute('d', d);
      $('.circle__arms', figure).setAttribute('d', arms.join(''));
      ends.forEach((el, i) => { el.setAttribute('cx', tips[i][0]); el.setAttribute('cy', tips[i][1]); });
      [[X, Y - outer.h], [X, Y + outer.h], [X - outer.w, Y], [X + outer.w, Y]].forEach(([x, y], i) => { nodes[i].setAttribute('x', x - 5.5); nodes[i].setAttribute('y', y - 5.5); });
      say.width.textContent = comma(outer.w / outer.h, 2);
      say.contrast.textContent = comma((outer.h - inner.h) / (outer.w - inner.w), 2);
      say.square.textContent = comma(.5 + .375 * (outer.kx + outer.ky) / 2, 3);
      slider.setAttribute('aria-valuetext', t < .05 ? 'циркуль' : Math.abs(t - 1) < .05 ? 'шрифт' : comma(t, 1));
    };

    let intro = null, touched = false;
    slider.addEventListener('input', () => { touched = true; intro?.pause(); draw(+slider.value); });
    draw(+slider.value);

    return {
      // Once: the circle of the compasses is corrected into the letter before the reader's eyes.
      intro: () => {
        const box = figure.getBoundingClientRect();
        if (touched || box.top < innerHeight * .7) return;
        const state = { t: 0 }, show = () => { slider.value = state.t; draw(state.t); };
        show();
        watch(figure, .6, { enter: () => {
          if (intro || touched) return;
          intro = anime.animate(state, { t: 1, delay: 350, duration: 1100, ease: anime.spring({ bounce: .35, duration: 700 }), onUpdate: show, onComplete: show });
        } });
      }
    };
  })();


  /* ---------- Six weights ---------- */

  (() => {
    const letters = $$('.nest__letter'), keys = $$('.key'), field = $('.stage__field');
    let follow = null;
    const weigh = (weight, duration) => {
      if (moving()) {
        follow ??= anime.createAnimatable(letters, { fontWeight: { duration: 350, ease: 'out(3)' } });
        follow.fontWeight(weight, duration);
      } else letters.forEach((el) => { el.style.fontWeight = weight; });
      press(keys, keys[Math.round(weight / 100) - 3]);
    };
    field.addEventListener('pointermove', (e) => {
      const box = field.getBoundingClientRect(), x = (e.clientX - box.left) / box.width;
      weigh(300 + 500 * clamp(0, x * 1.12 - .06, 1), 90);
    });
    keys.forEach((key) => ['click', 'pointerenter', 'focus'].forEach((type) => key.addEventListener(type, () => weigh(+key.dataset.weight, 350))));
  })();


  /* ---------- Type your own ---------- */

  const tester = (() => {
    const section = $('.tester'), text = $('#t-text'), samples = $$('[data-text]', section);
    const weight = $('#t-weight'), size = $('#t-size'), track = $('#t-track');
    const show = (input, value) => { $(`output[for="${input.id}"]`).textContent = value; };
    let sized = false;                                    // until the slider is touched the size follows the page

    const grow = () => { text.style.height = 'auto'; text.style.height = `${Math.max(text.scrollHeight, 250)}px`; };
    const apply = () => {
      size.max = roomForTwoLines.matches ? 240 : 120;
      if (!sized) size.value = Math.round(clamp(44, root.clientWidth * .058, 132));
      const px = +size.value;
      Object.assign(text.style, { fontWeight: weight.value, fontSize: `${px}px`, lineHeight: px < 40 ? 1.45 : px < 80 ? 1.2 : 1.08, letterSpacing: `${track.value / 1000}em` });
      show(weight, weight.value);
      show(size, px);
      show(track, comma(track.value / 1000, 3));
      grow();
    };

    [weight, size, track].forEach((input) => input.addEventListener('input', () => { sized ||= input === size; apply(); }));
    text.addEventListener('input', () => { press(samples, null); grow(); });
    samples.forEach((button) => button.addEventListener('click', () => {
      text.value = button.dataset.text;
      text.lang = button.lang;
      press(samples, button);
      grow();
    }));
    $('#flip').addEventListener('click', () => section.classList.toggle('flip'));
    let width = 0;
    new ResizeObserver(() => { if (width !== section.clientWidth) { width = section.clientWidth; apply(); } }).observe(section);
    return { grow };
  })();


  /* ---------- Details ----------
     The contour of a letter is drawn first, then its construction lines, then the place in question is filled. */

  const details = {
    intro: () => {
      const waiting = $$('.panel').filter((panel) => panel.getBoundingClientRect().top > innerHeight);
      const draw = (panel, delay) => {
        const contours = $$('.contour', panel), drafts = $$('.draft', panel), solid = $$('.solid, .bite', panel);
        const lines = anime.svg.createDrawable(contours), plan = anime.svg.createDrawable(drafts);
        anime.utils.set(solid, { opacity: 0 });
        panel.classList.remove('is-blank');
        anime.createTimeline({
          delay,
          // Dashes are measured in pixels of the screen: take them off, or they would break after a resize.
          onComplete: () => [...contours, ...drafts].forEach((el) => ['pathLength', 'stroke-dasharray', 'stroke-dashoffset'].forEach((name) => el.removeAttribute(name)))
        })
          .add(lines, { draw: ['0 0', '0 1'], duration: 1100, ease: 'inOut(2)' })
          .add(plan, { draw: ['0 0', '0 1'], duration: 600, ease: 'out(3)' }, 650)
          .add(solid, { opacity: 1, duration: 220, ease: 'linear' }, 950);
      };
      const eye = new IntersectionObserver((entries) => {
        entries.filter((entry) => entry.isIntersecting).forEach((entry, i) => { eye.unobserve(entry.target); draw(entry.target, i * 140); });
      }, { threshold: .35 });
      waiting.forEach((panel) => { panel.classList.add('is-blank'); eye.observe(panel); });
    }
  };


  /* ---------- Poster ----------
     The letters go like keys: the old phrase is pressed down from left to right, the new one jumps up behind it. */

  const poster = (() => {
    const title = $('.title'), phrases = $$('.phrase', title);
    const SAY = ['Хорошо темперированный клавир', 'Очень хулиганистый друг'];
    const TILT = [-14, 9, 16, -8, 12, -17];
    let turned = false, cancel = null, play = null, sets = null;

    // Splits a word into letters that stand exactly where kerning and tracking had put them.
    const split = (part) => {
      const text = part.firstChild, em = parseFloat(getComputedStyle(part).fontSize), from = part.getBoundingClientRect(), range = document.createRange();
      const places = [...text.data].map((char, i) => { range.setStart(text, i); range.setEnd(text, i + 1); return { char, x: range.getBoundingClientRect().left - from.left }; });
      const letters = places.map(({ char }) => Object.assign(document.createElement('span'), { className: 'phrase__letter', textContent: char }));
      part.replaceChildren(...letters);
      const widths = letters.map((el) => el.getBoundingClientRect().width);
      letters.forEach((el, i) => { el.style.marginLeft = `${((places[i].x - (i ? places[i - 1].x + widths[i - 1] : 0)) / em).toFixed(4)}em`; });
      const last = letters.length - 1;
      letters[last].style.marginRight = `${((from.width - places[last].x - widths[last]) / em).toFixed(4)}em`;
      return letters;
    };
    const prepare = () => {
      if (sets) return;
      sets = phrases.map((phrase) => {
        const box = phrase.getBoundingClientRect(), rows = new Set();
        return $$('.phrase__part', phrase).flatMap((part) => split(part).map((el) => ({ el, part }))).map(({ el, part }, i) => {
          const place = el.getBoundingClientRect();
          rows.add(Math.round(place.top));
          return { el, i, weight: +getComputedStyle(part).fontWeight, wait: ((place.left - box.left) / box.width * .55 + (rows.size - 1) * .14) * 1000 };
        });
      });
      reveal();
      title.classList.add('is-split');
    };
    const reveal = () => sets.forEach((set, n) => set.forEach(({ el }) => { el.style.opacity = +(n === +turned); }));

    const turn = (on) => {
      if (on === turned) return;
      turned = on;
      $('.hidden', title).textContent = SAY[+on];         // what a screen reader says
      title.classList.toggle('is-turned', on);
      play?.revert();
      play = null;
      if (!sets) return;
      const [one, two] = sets;
      if (!on || !moving()) { reveal(); return; }
      const of = (set, read) => (el, i) => read(set[i]);
      play = anime.createTimeline()
        .add(one.map((l) => l.el), { opacity: [1, 0], translateY: ['0em', '.16em'], fontWeight: [of(one, (l) => l.weight), 300], duration: 160, delay: of(one, (l) => l.wait), ease: 'in(2)' }, 0)
        .add(two.map((l) => l.el), { opacity: { from: 0, to: 1, duration: 120, ease: 'linear' }, translateY: { from: '-.3em', to: '0em' }, rotate: { from: (el, i) => TILT[i % TILT.length], to: 0 }, fontWeight: { from: 300, to: of(two, (l) => l.weight), ease: 'out(3)', duration: 550 }, delay: of(two, (l) => l.wait + 160), ease: anime.spring({ bounce: .5, duration: 420 }) }, 0);
    };

    watch(title, .8, {
      enter: () => { if (!turned) { cancel?.(); cancel = after(2200, () => turn(true)); } },
      less: () => { cancel?.(); cancel = null; },
      gone: () => turn(false)                             // the joke is ready for the next visit
    });
    return { prepare };
  })();


  /* ---------- Small sizes, alternates ---------- */

  (() => {
    const panes = $('.panes'), sizes = $$('[data-size]');
    sizes.forEach((button) => button.addEventListener('click', () => { panes.style.fontSize = `${button.dataset.size}px`; press(sizes, button); }));
    $$('.cell').forEach((cell) => cell.addEventListener('click', () => cell.setAttribute('aria-pressed', cell.getAttribute('aria-pressed') !== 'true')));
  })();


  /* ---------- All glyphs ---------- */

  (() => {
    const table = $('#table'), glyph = $('.loupe__glyph'), field = $('.loupe__field'), faces = $$('.face');
    const pen = document.createElement('canvas').getContext('2d');
    const advance = (char, weight) => { pen.font = `${weight} 1000px ${FONT}`; return Math.round(pen.measureText(char).width); };
    let cells = [], char = 'Ж', weight = 400;

    [.756, .72, .53, 0, -.214].forEach((y) => { const line = document.createElement('i'); line.style.setProperty('--y', y); field.prepend(line); });

    const show = () => {
      const widest = Math.max(advance(char, 300), advance(char, 800), 1);
      field.style.setProperty('--em', (88 * Math.min(1, 1040 / widest)).toFixed(2));
      glyph.textContent = char;
      faces.forEach((face) => { const sample = $('.face__glyph', face); sample.textContent = char; sample.style.fontSize = `${Math.min(30, 36000 / widest).toFixed(1)}px`; });
      $('#g-code').textContent = `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;
      $('#g-width').textContent = advance(char, weight);
      cells.forEach((cell) => { const on = cell.textContent === char; cell.setAttribute('aria-pressed', on); cell.tabIndex = on ? 0 : -1; });
    };
    const pick = (cell) => { if (cell && cell.textContent !== char) { char = cell.textContent; show(); } };

    const groups = GLYPHS.map(({ name, first, set }, i) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', className: 'chip', textContent: `${name} ${[...set].length}` });
      button.setAttribute('aria-pressed', i === 0);
      button.addEventListener('click', () => { press(groups, button); open(set, first); });
      return button;
    });
    const open = (set, first) => {
      cells = [...set].map((c) => Object.assign(document.createElement('button'), { type: 'button', className: 'glyph', textContent: c }));
      table.replaceChildren(...cells);
      char = first;
      show();
    };
    $('#groups').append(...groups);

    ['pointerover', 'click'].forEach((type) => table.addEventListener(type, (e) => pick(e.target.closest('.glyph'))));
    // The arrow keys walk the table.
    table.addEventListener('keydown', (e) => {
      const columns = getComputedStyle(table).gridTemplateColumns.split(' ').length;
      const next = cells[cells.indexOf(document.activeElement) + ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[e.key] ?? NaN)];
      if (!next) return;
      e.preventDefault();
      pick(next);
      next.focus();
    });

    faces.forEach((face) => face.addEventListener('click', () => {
      weight = +face.dataset.weight;
      press(faces, face);
      table.style.fontWeight = weight;
      $('#g-width').textContent = advance(char, weight);
      if (moving()) anime.animate(glyph, { fontWeight: weight, duration: 350, ease: 'out(3)' });
      else glyph.style.fontWeight = weight;
    }));

    open(GLYPHS[0].set, GLYPHS[0].first);
    document.fonts.ready.then(show);
  })();


  /* ---------- The end, in six languages ----------
     A word fades to Light, the next one swells to ExtraBold. Choosing a language stops the round. */

  const ending = (() => {
    const words = $$('.last span'), tongues = $$('#tongues button');
    let now = 0, cancel = null, held = false;
    const say = (index) => {
      if (index === now) return;
      const old = words[now], next = words[index];
      now = index;
      press(tongues, tongues[index]);
      words.forEach((el, i) => { el.classList.toggle('is-on', i === index); if (i === index) el.removeAttribute('aria-hidden'); else el.setAttribute('aria-hidden', 'true'); });
      if (!moving()) { words.forEach((el) => { el.style.opacity = el.style.fontWeight = ''; }); return; }
      anime.animate(old, { opacity: { to: 0, ease: 'linear' }, fontWeight: 300, duration: 350, ease: 'in(2)' });
      anime.animate(next, { opacity: { from: 0, to: 1, duration: 400, ease: 'linear' }, fontWeight: { from: 300, to: 800, duration: 900, ease: 'out(3)' }, delay: 300 });
    };
    const round = (ms) => { cancel = after(ms, () => { say((now + 1) % words.length); round(2600); }); };
    const stop = () => { cancel?.(); cancel = null; };

    tongues.forEach((button, i) => button.addEventListener('click', () => { held = true; stop(); say(i); }));
    watch($('.ending'), .5, { enter: () => { if (!held && !cancel && !quiet.matches) round(1800); }, less: stop });
    return { stop };
  })();


  /* ---------- Start ---------- */

  $$('button[data-mood]').forEach((button) => button.addEventListener('click', () => setMood(button.dataset.mood)));

  const font = document.fonts.load(`400 16px ${FONT}`).then(() => { word.measure(); tester.grow(); }, () => {});

  const load = (src, more = {}) => new Promise((resolve, reject) => {
    document.head.append(Object.assign(document.createElement('script'), more, { src, onload: resolve, onerror: reject }));
  });
  const library = async () => {
    const late = new Promise((_, reject) => { setTimeout(reject, 3000); });
    try { await Promise.race([load(CDN, { integrity: CDN_HASH, crossOrigin: 'anonymous' }), late]); }
    catch { if (!window.anime) await load(LOCAL).catch(() => {}); }
    return window.anime ?? null;                        // without the library the page simply stays still
  };

  let started = false;
  const start = async () => {
    if (started || quiet.matches) return;
    started = true;
    const [lib] = await Promise.all([library(), font]);
    if (!lib) return;
    anime = lib;
    poster.prepare();
    circle.intro();
    details.intro();
    if (scrollY < innerHeight) { word.kick(); strings.pluck(1, .12, 1); }
  };
  quiet.addEventListener('change', () => { if (quiet.matches) { strings.still(); word.still(); ending.stop(); } else start(); });
  start();
})();
