/**
 * SE Caption Generator - Caption Review List
 *
 * Shows the generated captions before any After Effects layer is created,
 * so the user can fix text, merge, split or delete captions.
 * Data operations are pure functions on the quantized caption objects
 * produced by SE_TimingEngine.quantizeCaptions().
 */

(function (window) {
    'use strict';

    function clone(o) { return JSON.parse(JSON.stringify(o)); }

    function tokens(text) {
        return String(text || '').split(/\s+/).filter(function (t) { return t.length > 0; });
    }

    var Review = {
        caps: [],
        history: [],
        ctx: null,
        _bound: false,

        // -----------------------------------------------------------
        // Data operations
        // -----------------------------------------------------------

        _refreshTiming: function (cap, fps) {
            cap.durationFrames = cap.endFrame - cap.startFrame;
            cap.startSec = cap.startFrame / fps;
            cap.endSec = cap.endFrame / fps;
            var words = cap.words || [];
            for (var i = 0; i < words.length; i++) {
                var w = words[i];
                w.startFrame = Math.max(cap.startFrame, Math.min(cap.endFrame - 1, w.startFrame));
                w.endFrame = Math.max(w.startFrame + 1, Math.min(cap.endFrame, w.endFrame));
                w.startSec = w.startFrame / fps;
                w.endSec = w.endFrame / fps;
            }
        },

        _distributeWords: function (cap, toks, fps) {
            var s = cap.startFrame;
            var span = Math.max(1, cap.endFrame - cap.startFrame);
            var n = toks.length;
            var out = [];
            for (var i = 0; i < n; i++) {
                var ws = s + Math.floor(i * span / n);
                var we = Math.max(ws + 1, s + Math.floor((i + 1) * span / n));
                out.push({ word: toks[i], startFrame: ws, endFrame: Math.min(cap.endFrame, we), startSec: ws / fps, endSec: we / fps });
            }
            return out;
        },

        /** User typed new text. Keep word timings when the word count is unchanged. */
        applyTextEdit: function (cap, newText, fps) {
            var lines = String(newText || '').replace(/\r\n?/g, '\n').split('\n');
            var clean = [];
            for (var l = 0; l < lines.length; l++) {
                var line = lines[l].replace(/[ \t]+/g, ' ').trim();
                if (line) clean.push(line);
            }
            var text = clean.join('\n');
            var toks = tokens(text);
            var words = cap.words || [];

            if (toks.length === words.length) {
                words = words.map(function (w, i) {
                    var c = clone(w);
                    c.word = toks[i];
                    return c;
                });
            } else {
                words = this._distributeWords(cap, toks, fps);
            }
            cap.text = text;
            cap.textPlain = toks.join(' ');
            cap.words = words;
            cap.edited = true;
            return cap;
        },

        merge: function (caps, i, layoutOpts, fps) {
            if (i < 0 || i >= caps.length - 1) return false;
            var a = caps[i], b = caps[i + 1];
            var merged = clone(a);
            merged.words = (a.words || []).concat(clone(b.words || []));
            if (!merged.emoji && b.emoji) {
                merged.emoji = clone(b.emoji);
                merged.emoji.wordIndex = (merged.emoji.wordIndex || 0) + (a.words || []).length;
            }
            merged.endFrame = Math.max(a.endFrame, b.endFrame);
            merged.text = this._layout(merged.words, layoutOpts) || (a.text + ' ' + b.text);
            merged.textPlain = tokens(merged.text).join(' ');
            this._refreshTiming(merged, fps);
            caps.splice(i, 2, merged);
            return true;
        },

        /** Split at the text cursor (word boundary). Cursor at start/end -> split in the middle. */
        split: function (caps, i, caretPos, layoutOpts, fps) {
            var cap = caps[i];
            if (!cap) return false;
            var words = cap.words || [];
            if (words.length < 2 || (cap.endFrame - cap.startFrame) < 2) return false;

            var idx = (typeof caretPos === 'number') ? tokens(String(cap.text).slice(0, caretPos)).length : 0;
            if (idx <= 0 || idx >= words.length) idx = Math.ceil(words.length / 2);

            var boundary = words[idx].startFrame;
            boundary = Math.max(cap.startFrame + 1, Math.min(cap.endFrame - 1, boundary));

            var first = clone(cap), second = clone(cap);
            first.words = clone(words.slice(0, idx));
            second.words = clone(words.slice(idx));
            if (cap.emoji) {
                if ((cap.emoji.wordIndex || 0) >= idx) { first.emoji = null; second.emoji.wordIndex = cap.emoji.wordIndex - idx; }
                else second.emoji = null;
            }
            first.endFrame = boundary;
            second.startFrame = boundary;
            first.text = this._layout(first.words, layoutOpts);
            second.text = this._layout(second.words, layoutOpts);
            first.textPlain = tokens(first.text).join(' ');
            second.textPlain = tokens(second.text).join(' ');
            this._refreshTiming(first, fps);
            this._refreshTiming(second, fps);
            caps.splice(i, 1, first, second);
            return true;
        },

        remove: function (caps, i) {
            if (i < 0 || i >= caps.length) return false;
            caps.splice(i, 1);
            return true;
        },

        reindex: function (caps) {
            for (var i = 0; i < caps.length; i++) caps[i].index = i + 1;
            return caps;
        },

        _layout: function (words, layoutOpts) {
            if (window.SE_SegmentationEngine && window.SE_SegmentationEngine.relayout) {
                return window.SE_SegmentationEngine.relayout(words, layoutOpts || {});
            }
            return words.map(function (w) { return w.word; }).join(' ');
        },

        formatTimecode: function (frame, fps) {
            var f = Math.max(0, Math.round(frame));
            var fr = Math.max(1, Math.round(fps));
            var totalSec = Math.floor(f / fr);
            var ff = f % fr;
            var hh = Math.floor(totalSec / 3600);
            var mm = Math.floor(totalSec / 60) % 60;
            var ss = totalSec % 60;
            function p(n) { return (n < 10 ? '0' : '') + n; }
            // Same format as the After Effects timeline: 0:00:01:14
            return hh + ':' + p(mm) + ':' + p(ss) + ':' + p(ff);
        },

        // -----------------------------------------------------------
        // UI
        // -----------------------------------------------------------

        /**
         * ctx: { fps, layoutOpts, onConfirm(captions), onCancel(), onJump(seconds) }
         */
        open: function (captions, ctx) {
            this.caps = clone(captions || []);
            this.history = [];
            this.ctx = ctx || {};
            this._bindOnce();
            this.render();
            var modal = document.getElementById('review-modal');
            if (modal) modal.classList.add('active');
        },

        close: function () {
            this.closeEmojiPicker();
            var modal = document.getElementById('review-modal');
            if (modal) modal.classList.remove('active');
        },

        isOpen: function () {
            var modal = document.getElementById('review-modal');
            return !!(modal && modal.classList.contains('active'));
        },

        _snapshot: function () {
            this.history.push(clone(this.caps));
            if (this.history.length > 50) this.history.shift();
        },

        _bindOnce: function () {
            if (this._bound) return;
            this._bound = true;
            var self = this;
            var byId = function (id) { return document.getElementById(id); };

            byId('review-cancel-btn').addEventListener('click', function () {
                self.close();
                if (self.ctx.onCancel) self.ctx.onCancel();
            });
            byId('review-confirm-btn').addEventListener('click', function () {
                var finalCaps = self.caps.filter(function (c) { return c.text && String(c.text).trim().length > 0; });
                if (!finalCaps.length) return;
                self.close();
                if (self.ctx.onConfirm) self.ctx.onConfirm(self.reindex(finalCaps));
            });
            byId('review-undo-btn').addEventListener('click', function () {
                if (!self.history.length) return;
                self.caps = self.history.pop();
                self.render();
            });

            // Event delegation for list items
            var list = byId('review-list');
            list.addEventListener('input', function (e) {
                var t = e.target;
                if (!t.classList.contains('review-text')) return;
                var i = parseInt(t.getAttribute('data-i'), 10);
                if (!self.caps[i]) return;
                if (!t._snapshotTaken) { self._snapshot(); t._snapshotTaken = true; }
                self.applyTextEdit(self.caps[i], t.value, self.ctx.fps || 30);
                t.rows = Math.max(1, Math.min(4, t.value.split('\n').length));
                var meta = list.querySelector('.review-info[data-i="' + i + '"]');
                if (meta) meta.textContent = self._infoText(self.caps[i]);
            });
            list.addEventListener('click', function (e) {
                var btn = e.target.closest ? e.target.closest('button') : e.target;
                if (!btn || !btn.getAttribute('data-act')) return;
                var i = parseInt(btn.getAttribute('data-i'), 10);
                var act = btn.getAttribute('data-act');
                var fps = self.ctx.fps || 30;

                if (act === 'jump') {
                    if (self.ctx.onJump && self.caps[i]) self.ctx.onJump(self.caps[i].startFrame / fps);
                    return;
                }
                if (act === 'emoji') {
                    self.openEmojiPicker(btn, i);
                    return;
                }
                self._snapshot();
                var changed = false;
                if (act === 'merge') {
                    changed = self.merge(self.caps, i, self.ctx.layoutOpts, fps);
                } else if (act === 'split') {
                    var ta = list.querySelector('.review-text[data-i="' + i + '"]');
                    var caret = ta ? ta.selectionStart : null;
                    if (ta && caret === ta.value.length) caret = null; // cursor at end -> middle split
                    changed = self.split(self.caps, i, caret, self.ctx.layoutOpts, fps);
                } else if (act === 'delete') {
                    changed = self.remove(self.caps, i);
                }
                if (!changed) self.history.pop();
                self.render();
            });
        },

        _infoText: function (cap) {
            var fps = (this.ctx && this.ctx.fps) || 30;
            var secs = ((cap.endFrame - cap.startFrame) / fps).toFixed(1);
            var lines = String(cap.text || '').split('\n').length;
            var chars = window.SE_SegmentationEngine ? window.SE_SegmentationEngine.textLength(String(cap.text || '').replace(/\n/g, ' ')) : String(cap.text || '').length;
            return secs + 's · ' + lines + (lines === 1 ? ' line' : ' lines') + ' · ' + chars + ' chars';
        },

        // -----------------------------------------------------------
        // Emoji picker
        // -----------------------------------------------------------
        openEmojiPicker: function (anchor, i) {
            var self = this, E = window.SE_Emoji;
            var box = document.getElementById('emoji-picker');
            if (!box || !E || !this.caps[i]) return;
            var cap = this.caps[i];
            var cands = E.candidatesFor(cap.words || [], this.ctx.emojiCustom);
            var suggested = cands.map(function (c) { return c.glyph; });
            ['🔥', '💰', '😂', '❤️', '💡', '🚀', '✅', '👀', '💪', '🎯', '🤯', '😱'].forEach(function (g) {
                if (suggested.length < 18 && suggested.indexOf(g) < 0) suggested.push(g);
            });
            var grid = document.getElementById('emoji-picker-grid');
            var label = document.getElementById('emoji-picker-label');
            var search = document.getElementById('emoji-picker-search');

            var choose = function (g) {
                self._snapshot();
                var wi = 0;
                for (var c = 0; c < cands.length; c++) if (cands[c].glyph === g) { wi = cands[c].wordIndex; break; }
                if (!wi && cap.emoji && cap.emoji.wordIndex) wi = cap.emoji.wordIndex;
                cap.emoji = g ? { glyph: g, wordIndex: wi } : null;
                self.closeEmojiPicker();
                self.render();
            };
            var fill = function (glyphs, title) {
                label.textContent = title;
                grid.innerHTML = glyphs.length ? '' : '<div class="hint">No emoji found.</div>';
                glyphs.forEach(function (g) {
                    var b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'emoji-cell' + (cap.emoji && cap.emoji.glyph === g ? ' active' : '');
                    b.innerHTML = E.Assets.previewHtml(g, 26);
                    b.addEventListener('click', function () { choose(g); });
                    grid.appendChild(b);
                });
            };
            fill(suggested, 'Suggested for this caption');
            search.value = '';
            search.oninput = function () {
                var q = search.value.trim();
                if (!q) fill(suggested, 'Suggested for this caption');
                else fill(E.search(q, 48), 'Results');
            };
            document.getElementById('emoji-picker-none').onclick = function () { choose(null); };
            document.getElementById('emoji-picker-close').onclick = function () { self.closeEmojiPicker(); };

            // Place under the chip, kept inside the panel
            box.style.display = 'block';
            var r = anchor.getBoundingClientRect();
            var w = box.offsetWidth, h = box.offsetHeight;
            var left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w));
            var top = r.bottom + 6;
            if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
            box.style.left = left + 'px';
            box.style.top = top + 'px';
            setTimeout(function () { try { search.focus(); } catch (e) {} }, 30);
        },

        closeEmojiPicker: function () {
            var box = document.getElementById('emoji-picker');
            if (box) box.style.display = 'none';
        },

        render: function () {
            var list = document.getElementById('review-list');
            if (!list) return;
            var fps = (this.ctx && this.ctx.fps) || 30;
            list.innerHTML = '';
            var count = document.getElementById('review-count');
            if (count) count.textContent = this.caps.length + (this.caps.length === 1 ? ' caption' : ' captions');
            var undo = document.getElementById('review-undo-btn');
            if (undo) undo.disabled = this.history.length === 0;

            for (var i = 0; i < this.caps.length; i++) {
                var cap = this.caps[i];
                var item = document.createElement('div');
                item.className = 'review-item';

                var meta = document.createElement('div');
                meta.className = 'review-meta';
                var time = document.createElement('button');
                time.className = 'review-time';
                time.setAttribute('data-act', 'jump');
                time.setAttribute('data-i', i);
                time.title = 'Move the After Effects time indicator here';
                time.textContent = (i + 1) + '.  ' + this.formatTimecode(cap.startFrame, fps) + ' → ' + this.formatTimecode(cap.endFrame, fps);
                var info = document.createElement('span');
                info.className = 'review-info';
                info.setAttribute('data-i', i);
                info.textContent = this._infoText(cap);
                meta.appendChild(time);
                meta.appendChild(info);
                if (this.ctx && this.ctx.emoji && window.SE_Emoji) {
                    var chip = document.createElement('button');
                    chip.className = 'review-emoji' + (cap.emoji ? '' : ' is-empty');
                    chip.setAttribute('data-act', 'emoji');
                    chip.setAttribute('data-i', i);
                    chip.title = cap.emoji ? 'Change or remove this emoji' : 'Add an emoji';
                    chip.innerHTML = cap.emoji ? window.SE_Emoji.Assets.previewHtml(cap.emoji.glyph, 20) : '+';
                    meta.appendChild(chip);
                }

                var ta = document.createElement('textarea');
                ta.className = 'review-text';
                ta.setAttribute('data-i', i);
                ta.value = cap.text || '';
                ta.rows = Math.max(1, Math.min(4, String(cap.text || '').split('\n').length));
                ta.spellcheck = false;

                var actions = document.createElement('div');
                actions.className = 'review-actions';
                var defs = [
                    ['split', 'Split', 'Split at the text cursor (or in the middle)'],
                    ['merge', 'Merge ↓', 'Merge with the next caption'],
                    ['delete', 'Delete', 'Remove this caption']
                ];
                for (var d = 0; d < defs.length; d++) {
                    if (defs[d][0] === 'merge' && i === this.caps.length - 1) continue;
                    var b = document.createElement('button');
                    b.className = 'review-btn' + (defs[d][0] === 'delete' ? ' review-btn-danger' : '');
                    b.setAttribute('data-act', defs[d][0]);
                    b.setAttribute('data-i', i);
                    b.title = defs[d][2];
                    b.textContent = defs[d][1];
                    actions.appendChild(b);
                }

                item.appendChild(meta);
                item.appendChild(ta);
                item.appendChild(actions);
                list.appendChild(item);
            }
        }
    };

    window.SE_Review = Review;

})(window);
