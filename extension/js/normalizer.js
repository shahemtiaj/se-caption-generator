/**
 * SE Caption Generator - Transcript Normalizer
 *
 * Converts whisper.cpp full-JSON output into the internal transcript:
 *   { language, duration, usedDtw, segments: [{ start, end, text, words: [{ word, start, end, p }] }] }
 *
 * Accuracy rules:
 *  - Word TEXT always comes from the segment text (complete, valid Unicode). Token text
 *    can split Bangla / Hindi / Arabic / CJK characters into partial bytes ("�").
 *  - Word TIMING comes from the tokens: DTW times when available (precise),
 *    otherwise token offsets, otherwise interpolation by word length.
 *  - Non-speech segments ([Music], (laughs), ♪) and repeated hallucination loops are dropped.
 *  - Word durations are tightened so captions don't hang on screen after speech.
 */

(function (window) {
    'use strict';

    var SPECIAL_TOKEN = /^\[_.*_\]$|^<\|.*\|>$|\[_TT_\d+\]/i;
    var PUNCT_ONLY = /^[,.!?:;'"\)\]\}।॥،؟、。！？…”’-]+$/;
    var NON_SPEECH_SEGMENT = /^[\s\-]*(\[[^\]]*\]|\([^\)]*\)|（[^）]*）|[♪♫♬♭♯*#]+)[\s.\-]*$/;
    // Typical Whisper hallucinations on silence/music (only removed when low-confidence)
    var HALLUCINATION_PHRASES = [
        "thank you for watching", "thanks for watching", "please subscribe", "like and subscribe",
        "subtitles by the amara.org community", "subtitles by", "transcribed by", "translated by",
        "thank you very much for watching", "see you in the next video", "you"
    ];

    function cleanText(t) {
        return String(t || '').replace(/\[_.*?_\]/g, '').replace(/<\|.*?\|>/g, '').replace(/\s+/g, ' ').trim();
    }

    function normKey(t) {
        return cleanText(t).toLowerCase().replace(/[^\w\sঀ-৿ऀ-ॿ؀-ۿ]/g, '').replace(/\s+/g, ' ').trim();
    }

    var Normalizer = {
        parseTimeToSeconds: function (timeVal) {
            if (typeof timeVal === 'number') return timeVal / 1000.0;
            if (typeof timeVal !== 'string') return 0;
            var str = timeVal.replace(',', '.').trim();
            var parts = str.split(':');
            if (parts.length === 3) {
                return (parseFloat(parts[0]) || 0) * 3600 + (parseFloat(parts[1]) || 0) * 60 + (parseFloat(parts[2]) || 0);
            }
            return parseFloat(str) || 0;
        },

        /**
         * Group tokens into words (a leading space starts a new word) and keep timing info.
         * Returns [{ text, start, end, dtw, p }]
         */
        groupTokens: function (tokens, segStart, segEnd) {
            var groups = [];
            var cur = null;
            for (var i = 0; i < (tokens || []).length; i++) {
                var tk = tokens[i];
                var raw = tk.text || '';
                var trimmed = raw.trim();
                if (!trimmed || SPECIAL_TOKEN.test(trimmed)) continue;

                var tStart = (tk.offsets && typeof tk.offsets.from === 'number') ? tk.offsets.from / 1000 : segStart;
                var tEnd = (tk.offsets && typeof tk.offsets.to === 'number') ? tk.offsets.to / 1000 : segEnd;
                var dtw = (typeof tk.t_dtw === 'number' && tk.t_dtw >= 0) ? tk.t_dtw / 100 : null;
                var p = (typeof tk.p === 'number') ? tk.p : null;

                var startsWord = raw.charAt(0) === ' ';
                var punct = PUNCT_ONLY.test(trimmed);

                if (!cur || (startsWord && !punct)) {
                    if (cur) groups.push(cur);
                    cur = { text: trimmed, start: tStart, end: tEnd, dtw: dtw, pSum: p || 0, pN: p !== null ? 1 : 0 };
                } else {
                    cur.text += trimmed;
                    cur.end = tEnd;
                    if (p !== null) { cur.pSum += p; cur.pN++; }
                }
            }
            if (cur) groups.push(cur);
            for (var g = 0; g < groups.length; g++) {
                groups[g].p = groups[g].pN ? groups[g].pSum / groups[g].pN : null;
            }
            return groups;
        },

        interpolateWordsFromText: function (text, segStart, segEnd) {
            var rawWords = cleanText(text).split(' ').filter(function (w) { return w.length > 0; });
            if (!rawWords.length) return [];
            var totalChars = 0;
            for (var i = 0; i < rawWords.length; i++) totalChars += rawWords[i].length + 1;
            var segDuration = Math.max(0.1, segEnd - segStart);
            var words = [];
            var t = segStart;
            for (var w = 0; w < rawWords.length; w++) {
                var d = segDuration * ((rawWords[w].length + 1) / totalChars);
                words.push({ word: rawWords[w], start: t, end: t + d, p: null });
                t += d;
            }
            return words;
        },

        /**
         * Build words for one segment: text from the segment, timing from tokens.
         */
        buildSegmentWords: function (seg, text, segStart, segEnd) {
            var textWords = text.split(' ').filter(function (w) { return w.length > 0; });
            var groups = this.groupTokens(seg.tokens, segStart, segEnd);
            if (!groups.length) return { words: this.interpolateWordsFromText(text, segStart, segEnd), dtw: false };

            // Text: prefer the segment's own words when the counts line up
            var useTextWords = textWords.length === groups.length;
            var tokenTextBroken = false;
            for (var b = 0; b < groups.length; b++) {
                if (groups[b].text.indexOf('�') !== -1) { tokenTextBroken = true; break; }
            }
            if (!useTextWords && tokenTextBroken) {
                // Counts differ AND token text is unusable: interpolate inside the token time span
                return { words: this.interpolateWordsFromText(text, groups[0].start, groups[groups.length - 1].end), dtw: false };
            }

            // Timing: DTW when every word has a sane, increasing DTW time
            var dtwOk = true;
            for (var d = 0; d < groups.length; d++) {
                var t = groups[d].dtw;
                if (t === null || t < segStart - 1.0 || t > segEnd + 1.0 || (d > 0 && t + 0.001 < groups[d - 1].dtw)) {
                    dtwOk = false;
                    break;
                }
            }

            var words = [];
            for (var i = 0; i < groups.length; i++) {
                var gStart, gEnd;
                if (dtwOk) {
                    gStart = groups[i].dtw;
                    gEnd = (i + 1 < groups.length) ? groups[i + 1].dtw : Math.max(gStart + 0.2, Math.min(segEnd, groups[i].end));
                } else {
                    gStart = groups[i].start;
                    gEnd = groups[i].end;
                }
                words.push({
                    word: useTextWords ? textWords[i] : groups[i].text,
                    start: Math.max(segStart - (dtwOk ? 0.5 : 0), gStart),
                    end: Math.min(segEnd + (dtwOk ? 0.5 : 0), Math.max(gStart + 0.05, gEnd)),
                    p: groups[i].p
                });
            }
            return { words: words, dtw: dtwOk };
        },

        /**
         * Keep word timing realistic:
         *  - a word can't last longer than its spoken length (long ends hang captions on screen)
         *  - first word after silence: pull a too-early start forward (offset timing only)
         *  - strictly increasing, minimum 60 ms
         */
        tightenWordTimings: function (words, usedDtw) {
            for (var i = 0; i < words.length; i++) {
                var w = words[i];
                var chars = Array.from ? Array.from(w.word).length : w.word.length;
                var maxDur = Math.min(1.6, 0.35 + 0.075 * chars);
                if (w.end - w.start > maxDur) {
                    var prevEnd = i > 0 ? words[i - 1].end : -1;
                    var gapBefore = w.start - prevEnd;
                    if (!usedDtw && (i === 0 || gapBefore > 0.3)) {
                        w.start = w.end - maxDur;          // speech actually began later
                    } else {
                        w.end = w.start + maxDur;          // word finished earlier
                    }
                }
                if (i > 0 && w.start < words[i - 1].start + 0.01) w.start = words[i - 1].start + 0.01;
                if (i > 0 && words[i - 1].end > w.start) words[i - 1].end = Math.max(words[i - 1].start + 0.06, w.start);
                if (w.end < w.start + 0.06) w.end = w.start + 0.06;
                w.start = parseFloat(w.start.toFixed(3));
                w.end = parseFloat(w.end.toFixed(3));
            }
            return words;
        },

        _avgP: function (words) {
            var s = 0, n = 0;
            for (var i = 0; i < words.length; i++) if (typeof words[i].p === 'number') { s += words[i].p; n++; }
            return n ? s / n : null;
        },

        normalize: function (raw, options) {
            options = options || {};
            if (!raw) return { language: "auto", duration: 0, segments: [] };

            var lang = (raw.result && raw.result.language) || (raw.params && raw.params.language) || "auto";
            var rawSegments = raw.transcription || raw.segments || [];
            var segments = [];
            var maxEnd = 0;
            var dtwCount = 0;
            var lastKey = "", repeatRun = 0;
            var dropped = { nonSpeech: 0, repeats: 0, hallucinations: 0 };

            for (var i = 0; i < rawSegments.length; i++) {
                var s = rawSegments[i];
                var text = cleanText(s.text);
                if (!text) continue;

                if (NON_SPEECH_SEGMENT.test(text)) { dropped.nonSpeech++; continue; }

                var startSec = 0, endSec = 0;
                if (s.offsets && typeof s.offsets.from === 'number') {
                    startSec = s.offsets.from / 1000;
                    endSec = s.offsets.to / 1000;
                } else if (s.timestamps) {
                    startSec = this.parseTimeToSeconds(s.timestamps.from);
                    endSec = this.parseTimeToSeconds(s.timestamps.to);
                } else if (typeof s.start === 'number') {
                    startSec = s.start;
                    endSec = s.end;
                }
                if (endSec <= startSec) endSec = startSec + 0.5;

                // Repeat loops: the same sentence 3+ times in a row is a decoding loop
                var key = normKey(text);
                if (key && key === lastKey) {
                    repeatRun++;
                    if (repeatRun >= 2) { dropped.repeats++; continue; }
                } else {
                    repeatRun = 0;
                }
                lastKey = key;

                var built = this.buildSegmentWords(s, text, startSec, endSec);
                var words = built.words;
                if (!words.length) continue;
                if (built.dtw) dtwCount++;

                // Low-confidence stock phrases ("Thanks for watching") are hallucinations
                var avgP = this._avgP(words);
                if (HALLUCINATION_PHRASES.indexOf(key) !== -1 && avgP !== null && avgP < 0.45) {
                    dropped.hallucinations++;
                    continue;
                }

                if (endSec > maxEnd) maxEnd = endSec;
                segments.push({
                    id: segments.length,
                    start: parseFloat(startSec.toFixed(3)),
                    end: parseFloat(endSec.toFixed(3)),
                    text: text,
                    words: words,
                    dtw: built.dtw,
                    confidence: avgP
                });
            }

            // Tighten timing across the whole transcript (segments are chronological)
            var all = [];
            for (var a = 0; a < segments.length; a++) all = all.concat(segments[a].words);
            this.tightenWordTimings(all, dtwCount > 0 && dtwCount === segments.length);

            // Optional sync offset (seconds) - applied to every word
            var off = Number(options.offsetSec) || 0;
            if (off) {
                for (var o = 0; o < all.length; o++) {
                    all[o].start = Math.max(0, parseFloat((all[o].start + off).toFixed(3)));
                    all[o].end = Math.max(all[o].start + 0.06, parseFloat((all[o].end + off).toFixed(3)));
                }
            }

            return {
                language: lang,
                duration: parseFloat(maxEnd.toFixed(3)),
                usedDtw: dtwCount > 0,
                dropped: dropped,
                segments: segments
            };
        },

        /**
         * Map transcript times through a linear function: t' = t * scale + offset.
         * Used to place audio extracted from a trimmed / stretched layer on the comp timeline.
         */
        remapTimes: function (transcript, scale, offset) {
            var sc = (typeof scale === 'number' && isFinite(scale) && scale !== 0) ? scale : 1;
            var of = Number(offset) || 0;
            if (sc === 1 && of === 0) return transcript;
            var segs = transcript.segments || [];
            for (var i = 0; i < segs.length; i++) {
                segs[i].start = parseFloat((segs[i].start * sc + of).toFixed(3));
                segs[i].end = parseFloat((segs[i].end * sc + of).toFixed(3));
                var ws = segs[i].words || [];
                for (var w = 0; w < ws.length; w++) {
                    ws[w].start = parseFloat((ws[w].start * sc + of).toFixed(3));
                    ws[w].end = parseFloat((ws[w].end * sc + of).toFixed(3));
                }
            }
            transcript.duration = parseFloat((transcript.duration * sc + of).toFixed(3));
            return transcript;
        }
    };

    window.SE_Normalizer = Normalizer;

})(window);
