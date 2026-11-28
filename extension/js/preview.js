/**
 * SE Caption Generator - Live Animation Preview
 *
 * Plays the Animate tab settings on a small stage inside the panel.
 * The timing math mirrors the expressions written into After Effects
 * (hostscript.jsx: seUnitExpression / seLoopExpression / seAddSyncAnimation),
 * so what you see here is what AE renders (random orders use a different seed).
 */

(function (window) {
    'use strict';

    // ---------- math shared with the AE expressions ----------
    function ease(EZ, x) {
        if (EZ === "linear") return x;
        if (EZ === "step") return x > 0 ? 1 : 0;
        if (EZ === "inout") return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
        if (EZ === "overshoot") { var c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); }
        if (EZ === "elastic") { if (x <= 0) return 0; if (x >= 1) return 1; return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * (2 * Math.PI / 3)) + 1; }
        if (EZ === "bounce") {
            var n1 = 7.5625, d1 = 2.75;
            if (x < 1 / d1) return n1 * x * x;
            if (x < 2 / d1) { x -= 1.5 / d1; return n1 * x * x + 0.75; }
            if (x < 2.5 / d1) { x -= 2.25 / d1; return n1 * x * x + 0.9375; }
            x -= 2.625 / d1; return n1 * x * x + 0.984375;
        }
        return 1 - Math.pow(1 - x, 3);
    }

    function hash(n) {
        var x = Math.sin(n * 12.9898) * 43758.5453;
        return x - Math.floor(x);
    }

    function orderPos(order, i, n, seed) {
        if (order === "reverse") return n - 1 - i;
        if (order === "center") return Math.abs(i - (n - 1) / 2) * 2;
        if (order === "edges") return (n - 1) - Math.abs(i - (n - 1) / 2) * 2;
        if (order === "random") return Math.floor(hash(seed * 1000 + i + 1) * n);
        return i;
    }

    // Amount (0..100, can overshoot) for an In / Out unit animation
    function unitAmount(phase, cfg, i, n, t, L, fps) {
        var D = cfg.dur, OV = cfg.overlap, EZ = cfg.style === "typewriter" ? "step" : cfg.easing;
        var k = orderPos(cfg.order, i, n, cfg.seed);
        var u = n > 1 ? D / (1 + (n - 1) * (1 - OV)) : D;
        var s = n > 1 ? (D - u) / (n - 1) : 0;
        var p = phase === "in" ? (t - k * s) / u : (t - (L - D) - k * s) / u;
        p = Math.max(0, Math.min(1, p));
        if (cfg.style === "scramble") {
            if (phase === "in") return p >= 1 ? 0 : (p <= 0 ? 100 : 15 + 85 * hash(i * 31 + Math.floor(t * fps / 2)));
            return p <= 0 ? 0 : (p >= 1 ? 100 : 15 + 85 * hash(i * 31 + Math.floor(t * fps / 2)));
        }
        if (EZ === "step") return phase === "in" ? (p > 0 ? 0 : 100) : (p > 0 ? 100 : 0);
        return phase === "in" ? 100 * (1 - ease(EZ, p)) : 100 * (1 - ease(EZ, 1 - p));
    }

    function loopAmount(style, speed, i, t, fps) {
        var SPD = Math.max(0.05, speed || 1), PHS = 0.55;
        switch (style) {
            case "wave": return [100 * Math.sin(2 * Math.PI * SPD * t - i * PHS)];
            case "float": return [100 * Math.sin(Math.PI * SPD * t)];
            case "pulse": return [50 + 50 * Math.sin(2 * Math.PI * SPD * t - i * PHS)];
            case "swing": return [100 * Math.sin(2 * Math.PI * SPD * t * 0.7 - i * PHS)];
            case "shake":
                var f = Math.floor(t * fps / Math.max(1, Math.round(2 / SPD)));
                return [hash((i + 1) * 17 + f) * 200 - 100, hash((i + 1) * 29 + f) * 200 - 100];
            case "flicker": return [hash((i + 1) * 23 + Math.floor(t * fps / 2)) > 0.82 ? 100 : 0];
        }
        return [0];
    }

    // Hidden-state property values of each style (same table as AE)
    function styleProps(style, d, isOut) {
        switch (style) {
            case "fade": return { opacity: 0 };
            case "slide_up": return { opacity: 0, pos: [0, isOut ? -d : d] };
            case "slide_down": return { opacity: 0, pos: [0, isOut ? d : -d] };
            case "slide_left": return { opacity: 0, pos: [isOut ? -d : d, 0] };
            case "slide_right": return { opacity: 0, pos: [isOut ? d : -d, 0] };
            case "drop": return { opacity: 0, pos: [0, isOut ? d * 1.5 : -d * 1.5] };
            case "rise_blur": return { opacity: 0, pos: [0, isOut ? -d : d], blur: 30 };
            case "pop": return { opacity: 0, scale: [0, 0] };
            case "zoom": return { opacity: 0, scale: [250, 250] };
            case "stretch": return { opacity: 0, scale: [100, 0] };
            case "flip": return { opacity: 0, scale: [0, 100] };
            case "blur": return { opacity: 0, blur: 40 };
            case "rotate": return { opacity: 0, rot: isOut ? 45 : -45, pos: [0, d * 0.5] };
            case "skew": return { opacity: 0, skew: isOut ? -40 : 40, pos: [isOut ? -d * 0.5 : d * 0.5, 0] };
            case "spread": return { opacity: 0, track: 60 };
            case "typewriter": return { opacity: 0 };
            case "scramble": return { opacity: 0, offset: 30 };
        }
        return null;
    }

    function loopProps(style, I) {
        switch (style) {
            case "wave": return { pos: [0, -(I || 8)] };
            case "float": return { pos: [0, -(I || 6)] };
            case "pulse": return { scale: [100 + (I || 8), 100 + (I || 8)] };
            case "shake": return { pos: [I || 3, I || 3], perAxis: true };
            case "flicker": return { opacity: Math.max(0, 100 - (I || 70)) };
            case "swing": return { rot: I || 6 };
        }
        return null;
    }

    function hexToRgb(h) {
        var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h || "");
        return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [255, 255, 255];
    }

    // ---------- preview player ----------
    var Preview = {
        stage: null,
        textEl: null,
        source: null,       // { text, duration, words: [[s,e],...] relative to layer in, synced }
        cfg: null,          // anim settings (state.settings.anim shape)
        baseColor: [255, 255, 255],
        units: null,
        raf: null,
        t0: 0,
        playing: true,
        fps: 30,
        distScale: 0.35,    // AE px -> preview px (caption ~70px in AE vs ~24px here)

        init: function (stageEl, textEl) {
            this.stage = stageEl;
            this.textEl = textEl;
        },

        setSource: function (src) {
            this.source = src;
            this.build();
            this.restart();
        },

        setConfig: function (cfg) {
            this.cfg = cfg;
            this.restart();
        },

        setStyle: function (style) {
            style = style || {};
            this.baseColor = hexToRgb(style.fillColor || "#FFFFFF");
            if (this.textEl) {
                this.textEl.style.fontFamily = style.fontFamily ? ("'" + style.fontFamily + "', -apple-system, sans-serif") : "";
                this.textEl.style.webkitTextStroke = (style.applyStroke !== false && style.strokeWidth) ? ("1px " + (style.strokeColor || "#000")) : "0";
            }
        },

        // Split into lines > words > characters (spaces count as characters, like AE)
        build: function () {
            if (!this.textEl) return;
            var text = (this.source && this.source.text) ? String(this.source.text) : "Your caption text";
            var lines = text.split(/\r\n|\r|\n/);
            this.textEl.innerHTML = "";
            var u = { lines: [], words: [], chars: [], all: this.textEl };
            for (var l = 0; l < lines.length; l++) {
                var lineEl = document.createElement('div');
                lineEl.className = "pv-line";
                u.lines.push(lineEl);
                var parts = lines[l].split(/(\s+)/);
                for (var p = 0; p < parts.length; p++) {
                    var part = parts[p];
                    if (!part) continue;
                    if (/^\s+$/.test(part)) {
                        for (var sp = 0; sp < part.length; sp++) {
                            var spc = document.createElement('span');
                            spc.className = "pv-char pv-space";
                            spc.innerHTML = "&nbsp;";
                            lineEl.appendChild(spc);
                            u.chars.push({ el: spc, ch: " " });
                        }
                        continue;
                    }
                    var wEl = document.createElement('span');
                    wEl.className = "pv-word";
                    var chars = Array.from ? Array.from(part) : part.split('');
                    for (var c = 0; c < chars.length; c++) {
                        var cEl = document.createElement('span');
                        cEl.className = "pv-char";
                        cEl.textContent = chars[c];
                        wEl.appendChild(cEl);
                        u.chars.push({ el: cEl, ch: chars[c] });
                    }
                    lineEl.appendChild(wEl);
                    u.words.push(wEl);
                }
                // AE counts the line break as a character too
                if (l < lines.length - 1) u.chars.push({ el: null, ch: "\r" });
                this.textEl.appendChild(lineEl);
            }
            this.units = u;
        },

        restart: function () {
            this.t0 = (window.performance ? performance.now() : Date.now());
            if (!this.raf && this.playing) this.loop();
        },

        togglePlay: function () {
            this.playing = !this.playing;
            if (this.playing) this.restart();
            return this.playing;
        },

        stop: function () {
            if (this.raf) { if (this._timer) clearTimeout(this.raf); else cancelAnimationFrame(this.raf); }
            this.raf = null;
        },

        loop: function () {
            var self = this;
            var visible = !!(self.stage && self.stage.offsetParent !== null);
            if (!visible) {
                // Animate tab not shown: check back occasionally instead of every frame
                this.raf = setTimeout(function () { self.raf = null; if (self.playing) self.loop(); }, 400);
                this._timer = true;
                return;
            }
            this._timer = false;
            this.raf = requestAnimationFrame(function () {
                self.raf = null;
                if (!self.playing) return;
                self.render();
                self.loop();
            });
        },

        // Build the animator list in AE stack order: emphasis, in, out, loop, sync
        animators: function (L) {
            var a = this.cfg || {};
            var list = [];
            var pct = function (v) { return Math.max(0, Math.min(0.95, (Number(v) || 0) / 100)); };
            var d = (Number(a.distance) || 40) * this.distScale;
            var fps = this.fps;
            var inD = (a.inStyle && a.inStyle !== "none") ? Math.max(1, Number(a.inFrames) || 10) / fps : 0;
            var outD = (a.outStyle && a.outStyle !== "none") ? Math.max(1, Number(a.outFrames) || 6) / fps : 0;
            if (inD + outD > L * 0.95 && inD + outD > 0) { var k = (L * 0.95) / (inD + outD); inD *= k; outD *= k; }

            if (a.emphEnabled) list.push({ kind: "emph", by: "word" });
            if (inD > 0) list.push({ kind: "in", by: a.inBy || "word", props: styleProps(a.inStyle, d, false), cfg: { style: a.inStyle, dur: inD, overlap: (a.inBy === "all") ? 1 : (a.inStyle === "typewriter" ? 0 : pct(a.inOverlap)), order: a.inBy === "all" ? "forward" : (a.inOrder || "forward"), easing: a.inEasing || "smooth", seed: 11 } });
            if (outD > 0) list.push({ kind: "out", by: a.outBy || "all", props: styleProps(a.outStyle, d, true), cfg: { style: a.outStyle, dur: outD, overlap: (a.outBy === "all") ? 1 : (a.outStyle === "typewriter" ? 0 : pct(a.outOverlap)), order: a.outBy === "all" ? "forward" : (a.outOrder || "forward"), easing: a.outEasing || "smooth", seed: 97 } });
            if (a.loopStyle && a.loopStyle !== "none") {
                var I = Number(a.loopIntensity) || 0;
                var lp = loopProps(a.loopStyle, I);
                if (lp && lp.pos) lp.pos = [lp.pos[0] * this.distScale * 2, lp.pos[1] * this.distScale * 2];
                list.push({ kind: "loop", by: a.loopStyle === "float" ? "all" : (a.loopBy || "char"), props: lp, style: a.loopStyle, speed: Number(a.loopSpeed) || 1 });
            }
            if (a.syncMode && a.syncMode !== "none") list.push({ kind: "sync", by: "word", mode: a.syncMode });
            return list;
        },

        render: function () {
            if (!this.units || !this.textEl) return;
            var src = this.source || {};
            var L = Math.max(0.3, Number(src.duration) || 2.5);
            var pause = 0.7;
            var now = (window.performance ? performance.now() : Date.now());
            var t = ((now - this.t0) / 1000) % (L + pause);
            var visible = t < L;
            var a = this.cfg || {};
            var u = this.units;
            var fps = this.fps;

            // reset accumulators
            var levels = { char: u.chars, word: u.words, line: u.lines };
            var acc = function () { return { op: 1, x: 0, y: 0, sx: 1, sy: 1, rot: 0, skew: 0, blur: 0, track: 0, col: null, off: 0 }; };
            var state = { char: u.chars.map(acc), word: u.words.map(acc), line: u.lines.map(acc), all: [acc()] };

            var words = u.words.length;
            var times = (src.words && src.words.length === words) ? src.words : null;
            if (!times) {
                times = [];
                for (var w = 0; w < words; w++) times.push([w * L / words, (w + 1) * L / words]);
            }
            var hl = hexToRgb(a.syncColor || "#5B8CFF");
            var emphColor = hexToRgb(a.emphColor || "#FFD400");
            var emphHits = this._emphasisHits();

            var list = this.animators(L);
            for (var ai = 0; ai < list.length; ai++) {
                var an = list[ai];
                var by = an.by === "all" ? "all" : an.by;
                var arr = state[by];
                var n = (by === "all") ? (u.chars.length || 1) : arr.length;
                // "all" (whole layer) uses the first character's amount for the whole block
                var count = (by === "all") ? 1 : arr.length;
                for (var i = 0; i < count; i++) {
                    var amt;
                    if (an.kind === "in" || an.kind === "out") {
                        amt = [unitAmount(an.kind, an.cfg, i, n, t, L, fps)];
                        this._apply(arr[i], an.props, amt);
                    } else if (an.kind === "loop") {
                        amt = loopAmount(an.style, an.speed, i, t, fps);
                        this._apply(arr[i], an.props, amt, an.props && an.props.perAxis);
                    } else if (an.kind === "emph") {
                        if (emphHits[i]) {
                            arr[i].col = emphColor;
                            var sc = Number(a.emphScale) || 100;
                            if (sc !== 100) { arr[i].sx *= sc / 100; arr[i].sy *= sc / 100; }
                        }
                    } else if (an.kind === "sync") {
                        this._applySync(arr[i], an.mode, i, times, t, hl, a);
                    }
                }
            }

            // write styles
            var self = this;
            var put = function (el, s, isChar) {
                if (!el) return;
                var tf = "";
                if (s.x || s.y) tf += "translate(" + s.x.toFixed(2) + "px," + s.y.toFixed(2) + "px) ";
                if (s.rot) tf += "rotate(" + s.rot.toFixed(2) + "deg) ";
                if (s.skew) tf += "skewX(" + (-s.skew).toFixed(2) + "deg) ";
                if (s.sx !== 1 || s.sy !== 1) tf += "scale(" + Math.max(0, s.sx).toFixed(3) + "," + Math.max(0, s.sy).toFixed(3) + ")";
                el.style.transform = tf;
                el.style.opacity = Math.max(0, Math.min(1, s.op)).toFixed(3);
                el.style.filter = s.blur > 0.05 ? "blur(" + (s.blur * self.distScale * 0.25).toFixed(2) + "px)" : "";
                el.style.marginRight = s.track ? (s.track / 1000).toFixed(3) + "em" : "";
                el.style.color = s.col ? "rgb(" + s.col.map(Math.round).join(",") + ")" : "";
            };
            for (var ci = 0; ci < u.chars.length; ci++) {
                var ch = u.chars[ci];
                if (!ch.el) continue;
                var cs = state.char[ci];
                put(ch.el, cs, true);
                if (cs.off && /[A-Za-z0-9]/.test(ch.ch)) {
                    var code = ch.ch.charCodeAt(0);
                    var base = /[a-z]/.test(ch.ch) ? 97 : (/[A-Z]/.test(ch.ch) ? 65 : 48);
                    var span = /[0-9]/.test(ch.ch) ? 10 : 26;
                    ch.el.textContent = String.fromCharCode(base + ((code - base + Math.round(cs.off)) % span + span) % span);
                } else if (ch.el.textContent !== ch.ch && ch.ch !== " ") {
                    ch.el.textContent = ch.ch;
                }
            }
            for (var wi = 0; wi < u.words.length; wi++) put(u.words[wi], state.word[wi]);
            for (var li = 0; li < u.lines.length; li++) put(u.lines[li], state.line[li]);
            put(u.all, state.all[0]);
            this.textEl.style.visibility = visible ? "visible" : "hidden";
            if (this.onTime) this.onTime(Math.min(t, L), L);
        },

        _apply: function (s, props, amt, perAxis) {
            if (!props) return;
            var f = amt[0] / 100;
            var fy = perAxis && amt.length > 1 ? amt[1] / 100 : f;
            if (props.opacity !== undefined) s.op *= Math.max(0, Math.min(1, (100 + (props.opacity - 100) * f) / 100));
            if (props.pos) { s.x += props.pos[0] * f; s.y += props.pos[1] * fy; }
            if (props.scale) { s.sx *= (100 + (props.scale[0] - 100) * f) / 100; s.sy *= (100 + (props.scale[1] - 100) * f) / 100; }
            if (props.rot) s.rot += props.rot * f;
            if (props.skew) s.skew += props.skew * f;
            if (props.blur) s.blur += Math.max(0, props.blur * f);
            if (props.track) s.track += props.track * f;
            if (props.offset) s.off += props.offset * f;
        },

        _applySync: function (s, mode, i, T, t, hl, a) {
            if (i >= T.length) return;
            var st = T[i][0], en = T[i][1], f = 0;
            if (mode === "karaoke") {
                var d = Math.max(0.04, Math.min(0.15, en - st));
                f = Math.max(0, Math.min(1, (t - st) / d));
                s.col = this._mix(s.col || this.baseColor, hl, f);
                return;
            }
            if (mode === "reveal") {
                var props = styleProps(a.revealStyle || "fade", (Number(a.distance) || 40) * 0.6 * this.distScale, false) || { opacity: 0 };
                var ez = (a.revealStyle === "pop") ? "overshoot" : "smooth";
                var p = Math.max(0, Math.min(1, (t - st) / 0.18));
                this._apply(s, props, [100 * (1 - ease(ez, p))]);
                return;
            }
            if (i + 1 < T.length) { var nx = T[i + 1][0]; en = (nx - en < 0.12) ? nx : Math.min(en, nx); }
            if (t >= st && t < en) f = Math.min(1, (t - st) / 0.05, (en - t) / 0.05);
            if (f <= 0) return;
            if (mode === "highlight" || mode === "highlight_pop") s.col = this._mix(s.col || this.baseColor, hl, f);
            if (mode === "pop" || mode === "highlight_pop") {
                var pop = (Number(a.syncPop) || 115) / 100;
                s.sx *= 1 + (pop - 1) * f;
                s.sy *= 1 + (pop - 1) * f;
            }
        },

        _mix: function (c1, c2, f) {
            return [c1[0] + (c2[0] - c1[0]) * f, c1[1] + (c2[1] - c1[1]) * f, c1[2] + (c2[2] - c1[2]) * f];
        },

        _emphasisHits: function () {
            var a = this.cfg || {};
            var hits = {};
            if (!a.emphEnabled || !this.units) return hits;
            var items = String(a.emphWords || "").toLowerCase().split(/[,\n;]+/).map(function (x) { return x.trim(); }).filter(Boolean);
            for (var w = 0; w < this.units.words.length; w++) {
                var core = this.units.words[w].textContent.toLowerCase().replace(/^[^\wঀ-৿ऀ-ॿ]+|[^\wঀ-৿ऀ-ॿ]+$/g, "");
                var match = !!(a.emphNumbers && /\d/.test(core));
                for (var k = 0; k < items.length && !match; k++) {
                    var it = items[k];
                    match = (it.charAt(it.length - 1) === "*") ? (core.indexOf(it.slice(0, -1)) === 0 && core.length > 0) : core === it;
                }
                if (match) hits[w] = true;
            }
            return hits;
        }
    };

    window.SE_AnimPreview = Preview;
    window.SE_AnimMath = { ease: ease, unitAmount: unitAmount, loopAmount: loopAmount };

})(window);
